const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const jsonc=require('jsonc-parser');
const toml=require('smol-toml');
const serverName='tandem_editor';
const ids=['opencode','codex','claude','desktop'];
const begin='# Tandem MCP connection (managed by Tandem)';
const end='# End Tandem MCP connection';

async function readOptional(file){
  try{return await fs.readFile(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function exists(file){try{await fs.access(file);return true;}catch{return false;}}
async function atomic(file,value,previous){
  await fs.mkdir(path.dirname(file),{recursive:true});
  const tmp=file+'.tandem-'+crypto.randomUUID()+'.tmp';
  try{
    await fs.writeFile(tmp,value,{flag:'wx',mode:0o600});
    if(previous!==undefined && await readOptional(file)!==previous)throw Error('Settings changed in another app. Try again.');
    await fs.rename(tmp,file);
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{});}
}
function jsonObject(text,comments){
  const errors=[];
  const data=jsonc.parse(text,errors,{allowTrailingComma:comments,disallowComments:!comments});
  if(errors.length || !data || typeof data!=='object' || Array.isArray(data))throw Error('The client configuration could not be parsed. Tandem left it intact.');
  return data;
}
function jsonEdit(text,keys,value){
  const edits=jsonc.modify(text,keys,value,{formattingOptions:{insertSpaces:true,tabSize:2,eol:text.includes('\r\n')?'\r\n':'\n'}});
  return jsonc.applyEdits(text,edits);
}
async function openCodeVersion(env,home){
  // Read an npm shim's package metadata, or query the native program in PATH.
  for(const entry of (env.PATH||env.Path||'').split(path.delimiter)){
    if(!entry)continue;
    const dir=entry.replace(/^"|"$/g,'');
    if(!path.isAbsolute(dir))continue;
    for(const pkg of [path.join(dir,'node_modules','opencode-ai','package.json'),path.resolve(dir,'..','opencode-ai','package.json')]){
      try{const v=JSON.parse(await fs.readFile(pkg,'utf8')).version;if(/^[12]\./.test(v))return +v[0];}catch{}
    }
    const exe=path.join(dir,'opencode.exe');
    if(await exists(exe)){
      try{const run=await promisify(execFile)(exe,['--version'],{cwd:home,timeout:3500,windowsHide:true,maxBuffer:16384});
        const m=run.stdout.match(/\b([12])\.\d+/);if(m)return +m[1];}catch{}
    }
  }
  return 0;
}
async function target(id,env=process.env,home=os.homedir(),version='auto'){
  if(id==='codex')return {file:path.join(env.CODEX_HOME||path.join(home,'.codex'),'config.toml'),format:'toml'};
  if(id==='claude')return {file:path.join(env.CLAUDE_CONFIG_DIR||home,'.claude.json'),format:'json'};
  if(id==='desktop'){
    const dirs=[path.join(env.LOCALAPPDATA||path.join(home,'AppData','Local'),'Claude-Data','claude_pzs8sxrjxfjjc'),
      path.join(env.LOCALAPPDATA||path.join(home,'AppData','Local'),'Packages','Claude_pzs8sxrjxfjjc','LocalCache','Roaming','Claude')];
    for(const dir of dirs)if(await exists(dir))return {file:path.join(dir,'claude_desktop_config.json'),format:'json'};
    return {file:path.join(env.APPDATA||path.join(home,'AppData','Roaming'),'Claude','claude_desktop_config.json'),format:'json'};
  }
  if(id!=='opencode')throw Error('Unknown MCP client.');
  const dir=path.join(env.XDG_CONFIG_HOME||path.join(home,'.config'),'opencode');
  let file=env.OPENCODE_CONFIG || path.join(dir,'opencode.json');
  if(!env.OPENCODE_CONFIG && await exists(path.join(dir,'opencode.jsonc')))file=path.join(dir,'opencode.jsonc');
  if(!path.isAbsolute(file))throw Error('OpenCode needs an absolute configuration path.');
  let major=Number(version);
  if(![1,2].includes(major)){
    const cfg=jsonObject((await readOptional(file))?.replace(/^\uFEFF/,'')||'{}',true);
    if(cfg.mcp?.servers)major=2;
    else if(Object.values(cfg.mcp||{}).some(s=>s && ['local','remote'].includes(s.type)))major=1;
    else major=await openCodeVersion(env,home)||1;
  }
  return {file,format:'oc'+major};
}
function entry(r,pipeName){
  const args=[pipeName,r.id], env={TANDEM_MCP_KEY:r.key};
  if(r.format.startsWith('oc'))return {type:'local',command:[r.helper,...args],environment:env,...(r.format==='oc2'?{protocol:'legacy'}:{enabled:true})};
  return {command:r.helper,args,env,...(r.id==='claude'?{type:'stdio'}:{})};
}
function jsonKeys(r){return [...(r.format==='oc2'?['mcp','servers']:r.format==='oc1'?['mcp']:['mcpServers']),serverName];}
function parseToml(text){
  try{return toml.parse(text);}catch{throw Error('Codex configuration is not valid TOML. Tandem left it intact.');}
}
function outcome(r,body,expected,on){
  if(r.format!=='toml'){
    const keys=jsonKeys(r), root=jsonObject(body,r.format.startsWith('oc'));
    let current=root;
    for(const key of keys){
      if(current===undefined)break;
      if(!current || typeof current!=='object' || Array.isArray(current))throw Error('The client configuration has an incompatible MCP section.');
      current=current[key];
    }
    if(current!==undefined && !isDeepStrictEqual(current,expected))throw Error('A different entry named tandem_editor already exists in this client.');
    if(on===Boolean(current))return {body,present:!!current};
    const updated=jsonEdit(body,keys,on?expected:undefined);
    jsonObject(updated,r.format.startsWith('oc'));
    return {body:updated,present:!!current};
  }
  const old=parseToml(body),current=old.mcp_servers?.[serverName];
  if(current && !isDeepStrictEqual(JSON.parse(JSON.stringify(current)),expected))throw Error('Codex already has a different tandem_editor entry.');
  if(on===Boolean(current))return {body,present:!!current};
  if(on){
    const nl=body.includes('\r\n')?'\r\n':'\n';
    const block=[begin,'[mcp_servers.'+serverName+']','command = '+JSON.stringify(expected.command),'args = '+JSON.stringify(expected.args),
      'env = { TANDEM_MCP_KEY = '+JSON.stringify(r.key)+' }',end,''].join(nl);
    const updated=body+(body.endsWith('\n')?'':'\n')+block;
    parseToml(updated);return {body:updated,present:false};
  }
  // Also recognize standard table form written by "codex mcp" after it reformats the file.
  const lines=body.match(/[^\n]*\n|[^\n]+$/g)||[];
  let skip=false;
  const kept=lines.filter(line=>{
    if(line.trim()===begin || line.trim()===end)return false;
    if(/^\s*\[/.test(line))skip=/^\s*\[\s*mcp_servers\s*\.\s*(?:tandem_editor|"tandem_editor"|'tandem_editor')(?:\s*\.\s*env)?\s*\]\s*(?:#.*)?$/.test(line.trim());
    return !skip;
  }).join('');
  delete old.mcp_servers[serverName];
  const next=parseToml(kept);
  for(const data of [next,old])if(data.mcp_servers && !Object.keys(data.mcp_servers).length)delete data.mcp_servers;
  if(!isDeepStrictEqual(next,old))throw Error('Codex reformatted the connection. Access is revoked; its customized entry was preserved.');
  return {body:kept,present:true};
}
async function change(r,pipeName,on,inspect=false){
  const raw=await readOptional(r.file), bom=raw?.startsWith('\uFEFF')?'\uFEFF':'';
  const body=raw===null?(r.format==='toml'?'':'{}\n'):raw.slice(bom.length);
  const result=outcome(r,body,entry(r,pipeName),on);
  if(!inspect && body!==result.body)await atomic(r.file,bom+result.body,raw);
  return result.present;
}
module.exports={target,change,ids,atomic,readOptional,entry};

