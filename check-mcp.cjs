const {_electron:electron}=require('playwright-core');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const jsonc=require('jsonc-parser'),toml=require('smol-toml');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,why){for(let i=0;i<120;i++){if(await fn())return;await delay(100);}throw Error(why);}
(async()=>{
  const qa=await fs.mkdtemp(path.resolve('..','mcp-qa-'));
  const profile=path.join(qa,'tandem'),project=path.join(qa,'project'),home=path.join(qa,'home');
  const env={...process.env,USERPROFILE:home,APPDATA:path.join(home,'Roaming'),LOCALAPPDATA:path.join(home,'Local'),
    CODEX_HOME:path.join(home,'codex'),XDG_CONFIG_HOME:path.join(home,'.config'),XDG_DATA_HOME:path.join(home,'data'),
    XDG_CACHE_HOME:path.join(home,'cache'),XDG_STATE_HOME:path.join(home,'state'),CLAUDE_CONFIG_DIR:path.join(home,'claude'),
    OPENCODE_CONFIG:path.join(home,'opencode.jsonc'),OPENCODE_DISABLE_AUTOUPDATE:'true',TANDEM_NO_AUTO_MCP:'1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'};
  const files={codex:path.join(env.CODEX_HOME,'config.toml'),claude:path.join(env.CLAUDE_CONFIG_DIR,'.claude.json'),
    desktop:path.join(env.APPDATA,'Claude','claude_desktop_config.json'),opencode:env.OPENCODE_CONFIG};
  const seed={codex:'# retain this comment\nmodel = "gpt-5"\n',claude:'{"projects":{}}\n',desktop:'{"preferences":{"theme":"dark"}}\n',
    opencode:'{\n // retain this comment\n "mcp": {},\n}\n'};
  for(const [id,file] of Object.entries(files)){await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,seed[id]);}
  await fs.mkdir(project);await fs.mkdir(profile);await fs.writeFile(path.join(project,'app.js'),'const color = "blue";\n');
  await fs.writeFile(path.join(project,'closed.txt'),'not an open tab');
  await fs.writeFile(path.join(profile,'folders.json'),JSON.stringify([project]));
  const exe=process.argv[2]?path.resolve(process.argv[2]):require('electron');
  let app,page;const clients=[];
  async function launch(){app=await electron.launch({executablePath:exe,env,args:[...(process.argv[2]?[]:['.']),'--user-data-dir='+profile]});
    page=await app.firstWindow();await page.locator('#settingsBtn').waitFor();
    await app.evaluate(({dialog})=>{dialog.showMessageBoxSync=()=>1;});}
  async function settings(){await page.locator('#settingsBtn').click();await page.locator('[data-id="codex"]').waitFor();}
  async function toggle(id,on){await page.locator('[data-id="'+id+'"]').click();await until(async()=>{
    const s=await page.locator('[data-id="'+id+'"]').getAttribute('aria-checked');
    return s===String(on);
  },'Toggle failed: '+id+' '+(await page.locator('#mcpFeedback').textContent()));}
  async function dial(cfg){
    const c=new Client({name:'tandem-verifier',version:'1'},{capabilities:{}});
    const t=new StdioClientTransport({command:cfg.command,args:cfg.args,env:{...env,...cfg.env},stderr:'pipe'});
    await c.connect(t);clients.push(c);return c;
  }
  async function tool(c,name,args={}){const res=await c.callTool({name,arguments:args});if(res.isError)throw Error(res.content[0].text);return JSON.parse(res.content[0].text);}
  try{
    await launch();await settings();
    assert.equal(await page.locator('[role="switch"][aria-checked="false"]').count(),4);
    for(const id of Object.keys(files))assert.equal(await fs.readFile(files[id],'utf8'),seed[id]);
    for(const id of Object.keys(files))await toggle(id,true);
    const get=async id=>{const data=await fs.readFile(files[id],'utf8');return id==='codex'?toml.parse(data).mcp_servers.tandem_editor:
      id==='opencode'?jsonc.parse(data).mcp.tandem_editor:JSON.parse(data).mcpServers.tandem_editor;};
    const configs={};for(const id of Object.keys(files)){let cfg=await get(id);
      if(id==='opencode')cfg={command:cfg.command[0],args:cfg.command.slice(1),env:cfg.environment};configs[id]=cfg;}
    // Restart the editor and use the exact command, arguments, and environment generated for each client.
    await app.close();await launch();await page.locator('.recentRow').click();await page.locator('.treeRow[title="app.js"]').click();
    await page.locator('.cm-content').press('Control+End');await page.keyboard.insertText('// unsaved');
    const connected={};for(const [id,cfg] of Object.entries(configs)){
      connected[id]=await dial(cfg);
      assert.equal((await connected[id].listTools()).tools.length,8);
      assert.match((await tool(connected[id],'read_open_file',{path:'app.js'})).text,/unsaved/);
    }
    const c=connected.codex;
    assert.deepEqual((await tool(c,'list_open_files')).files.map(f=>f.path),['app.js']);
    await assert.rejects(tool(c,'read_open_file',{path:'closed.txt'}),/Open this file/);
    const doc=await tool(c,'read_open_file',{path:'app.js'});
    const patch={path:'app.js',revision:doc.revision,oldText:'blue',newText:'green'};
    await tool(c,'replace_text',patch);
    assert.match(await page.locator('.cm-content').innerText(),/green/);
    await assert.rejects(tool(c,'replace_text',patch),/changed/);
    await page.locator('.cm-content').press('Control+z');
    assert.match((await tool(c,'read_open_file',{path:'app.js'})).text,/blue/);
    await settings();await until(async()=>await page.locator('.mcpIdentity .online').count()===4,'Clients did not show Connected');
    await page.screenshot({path:path.join(qa,'settings.png')});
    if(process.env.TANDEM_TEST_CLIENTS){
      const base=path.resolve(process.env.TANDEM_TEST_CLIENTS);
      const opts={env,cwd:project,timeout:45000,windowsHide:true,maxBuffer:2e6};
      const commands=[
        ['Codex','codex.exe',['mcp','get','tandem_editor','--json'],/TandemMcp/i],
        ['Claude Code',path.join(base,'@anthropic-ai','claude-code-win32-x64','claude.exe'),['mcp','get','tandem_editor'],/Connected/i],
        ['OpenCode',path.join(base,'opencode-windows-x64','bin','opencode.exe'),['mcp','list'],/connected/i]
      ];
      for(const [label,bin,args,expected] of commands){
        try{const r=await promisify(execFile)(bin,args,opts);assert.ok(expected.test(r.stdout+r.stderr));console.log('PASS real client: '+label);}
        catch(e){throw Error(label+' CLI registration/connection check failed ('+(e.code||e.name)+').');}
      }
    }
    for(const id of Object.keys(files))await toggle(id,false);
    await assert.rejects(c.listTools());
    for(const [id,file] of Object.entries(files)){
      const content=await fs.readFile(file,'utf8');assert.ok(!content.includes('TANDEM_MCP_KEY'));
      if(['codex','opencode'].includes(id))assert.match(content,/retain this comment/);
      if(id==='desktop')assert.equal(JSON.parse(content).preferences.theme,'dark');
    }
    console.log('PASS default switches, four registrations, persistence, real stdio handshakes, live tools, unsaved edits, undo, stale edit rejection, scope, status, revocation and cleanup. '+qa);
  }finally{for(const c of clients)await c.close().catch(()=>{});if(app)await app.close().catch(()=>{});}
})().catch(err=>{console.error(err.message);process.exitCode=1;});

