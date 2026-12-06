const {app,BrowserWindow,dialog,ipcMain,Menu,clipboard,session} = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const {Project,limit} = require('./project.cjs');
const {McpService} = require('./build/mcp-service.cjs');
const {randomUUID} = require('node:crypto');
let windowRef, project, recent = [], dirty = false, inSession = false;
if (process.platform === 'win32') app.setAppUserModelId('studio.tandem.workspace');
const recentFile = () => path.join(app.getPath('userData'),'folders.json');
async function openFolder(folder) {
  const next = await Project.open(folder), listing = await next.list();
  project = next;
  recent = [next.root, ...recent.filter(x=>x!==next.root)].slice(0,5);
  await fs.writeFile(recentFile(),JSON.stringify(recent)).catch(()=>{});
  return listing;
}
// First-run setup: register Tandem with every supported AI client that is installed.
// Runs once per profile; afterwards the Settings switches are the user's to change.
const exists = p => fs.access(p).then(()=>true,()=>false);
async function clientInstalled(id) {
  const env = process.env, home = require('node:os').homedir();
  const local = env.LOCALAPPDATA || path.join(home,'AppData','Local'), roaming = env.APPDATA || path.join(home,'AppData','Roaming');
  if (id==='codex') return exists(env.CODEX_HOME || path.join(home,'.codex'));
  if (id==='claude') return (await exists(path.join(env.CLAUDE_CONFIG_DIR||home,'.claude.json'))) || exists(path.join(home,'.claude'));
  if (id==='opencode') return env.OPENCODE_CONFIG ? exists(env.OPENCODE_CONFIG) : exists(path.join(env.XDG_CONFIG_HOME||path.join(home,'.config'),'opencode'));
  if (id==='desktop') {
    for (const d of [path.join(local,'Claude-Data','claude_pzs8sxrjxfjjc'),path.join(local,'Packages','Claude_pzs8sxrjxfjjc'),path.join(roaming,'Claude')])
      if (await exists(d)) return true;
  }
  return false;
}
async function autoConnect(mcp, win) {
  if (process.env.TANDEM_NO_AUTO_MCP==='1') return;
  const marker = path.join(app.getPath('userData'),'mcp-auto-setup.json');
  if (await exists(marker)) return;
  const results = {}, enabled = [];
  for (const id of ['opencode','codex','claude','desktop']) {
    if (!await clientInstalled(id)) { results[id]='not installed'; continue; }
    try { await mcp.set(id,true,'auto'); results[id]='enabled'; enabled.push(id); }
    catch (e) { results[id]='failed: '+e.message; }
  }
  await fs.writeFile(marker,JSON.stringify({at:new Date().toISOString(),results},null,2)).catch(()=>{});
  if (!win.isDestroyed() && win.webContents.isLoading()) await new Promise(r=>win.webContents.once('did-finish-load',r));
  if (!win.isDestroyed()) { win.webContents.send('tandem:mcp-status'); win.webContents.send('tandem:mcp-auto',results); }
}
// Compare this build with the newest GitHub release and tell the window.
const newer=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);}return false;};
async function checkVersion(win){
  let latest=null;
  try{
    const res=await fetch('https://api.github.com/repos/Sakurasprojects/tandem/releases/latest',{headers:{'User-Agent':'Tandem','Accept':'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
    if(res.ok){const tag=String((await res.json()).tag_name||'').replace(/^v/,'');if(/^\d+\.\d+\.\d+$/.test(tag) && newer(tag,app.getVersion()))latest=tag;}
  }catch{}
  if(!win.isDestroyed() && win.webContents.isLoading())await new Promise(r=>win.webContents.once('did-finish-load',r));
  if(!win.isDestroyed())win.webContents.send('tandem:version',{current:app.getVersion(),latest});
}
app.whenReady().then(async () => {
  try { const list = JSON.parse(await fs.readFile(recentFile(),'utf8')); if (Array.isArray(list)) recent = list.filter(x=>typeof x==='string').slice(0,5); } catch {}
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_w,_p,done)=>done(false));
  windowRef = new BrowserWindow({width:1250,height:800,minWidth:840,minHeight:560,backgroundColor:'#15161b',
    title:'Tandem',icon:path.join(__dirname,'build','icon.ico'),titleBarStyle:'hidden',
    titleBarOverlay:{color:'#1e1f26',symbolColor:'#c6c7d0',height:43},
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,autoplayPolicy:'no-user-gesture-required',backgroundThrottling:false}});
  const win = windowRef;
  const requests = new Map();
  const mcp = new McpService({
    profile:app.getPath('userData'),bridgeFile:path.join(__dirname,'build','TandemMcp.exe'),
    onStatus:()=>{if(!win.isDestroyed())win.webContents.send('tandem:mcp-status');},
    callEditor:(client,tool,args)=>new Promise((resolve,reject)=>{
      if(win.isDestroyed())return reject(Error('Open Tandem to use editor tools.'));
      const request=randomUUID();
      const timer=setTimeout(()=>{requests.delete(request);reject(Error('The editor did not respond.'));},30000);
      requests.set(request,{resolve,reject,timer});
      win.webContents.send('tandem:mcp-call',{request,client,tool,args});
    })
  });
  mcp.exclusive(()=>mcp.start()).then(()=>mcp.refresh().catch(()=>{})).then(()=>autoConnect(mcp,win)).catch(()=>{});
  checkVersion(win);
  win.on('closed',()=>{
    mcp.stop();
    for(const job of requests.values()){clearTimeout(job.timer);job.reject(Error('Editor closed.'));}
    requests.clear();
  });
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  win.on('close', e => {
    if ((dirty || inSession) && dialog.showMessageBoxSync(win, {type:'question',buttons:['Keep editing','Close Tandem'],defaultId:0,cancelId:0,
      message:dirty?'Close with unsaved edits?':'End this live session?',detail:dirty?'Unsaved edits will be lost on this computer.':'Your friend will be disconnected.'})===0) e.preventDefault();
  });
  const commands = {
    mcpList:()=>mcp.list(),mcpSetup:()=>mcp.setup(),mcpSet:(id,enabled,version)=>mcp.set(id,enabled,version),
    mcpReply:(id,ok,value)=>{
      const job=requests.get(id);if(!job)return;
      clearTimeout(job.timer);requests.delete(id);
      if(ok)job.resolve(value);else job.reject(Error(String(value)));
    },
    recent:()=>recent,
    choose: async () => { const r = await dialog.showOpenDialog(win,{properties:['openDirectory'],title:'Open project folder'}); return r.canceled ? null : openFolder(r.filePaths[0]); },
    reopen: folder => { if (!recent.includes(folder)) throw Error('Choose this folder again.'); return openFolder(folder); },
    list:()=>project.list(), read:name=>project.read(name), save:(name,value)=>project.save(name,value),
    create:name=>project.create(name),
    copy: text => { if (typeof text==='string' && text.length<500000) clipboard.writeText(text); },
    // Only Tandem session codes are returned, so the page never sees other clipboard contents.
    paste: () => { const t = clipboard.readText().trim(); return /^tandem[12]\./.test(t) && t.length<=90000 ? t : ''; },
    saveCopy: async (name,value) => {
      if (typeof value !== 'string' || Buffer.byteLength(value)>limit*4) throw Error('The buffer is too large to export.');
      const r = await dialog.showSaveDialog(win,{defaultPath:path.basename(String(name)),title:'Save a copy'});
      if (!r.canceled) await fs.writeFile(r.filePath,value,'utf8');
      return !r.canceled;
    },
    confirm:async (message,detail,action)=> (await dialog.showMessageBox(win,{type:'question',buttons:['Cancel',action],defaultId:0,cancelId:0,message,detail})).response===1,
    status:(hasEdits,sessionOpen)=>{dirty=!!hasEdits;inSession=!!sessionOpen;}
  };
  for (const [name,handler] of Object.entries(commands)) ipcMain.handle('tandem:'+name,async(e,...args)=>{
    if (e.senderFrame !== win.webContents.mainFrame) throw Error('Invalid window.');
    return handler(...args);
  });
  await win.loadFile(path.join(__dirname,'ui','index.html'));
});
app.on('window-all-closed',()=>app.quit());

