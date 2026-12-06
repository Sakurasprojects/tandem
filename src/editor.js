import {createElement,Files,Search,Users,Keyboard,FolderOpen,FilePlus,RefreshCw,Save,Ellipsis,X,Folder,ChevronRight,ChevronDown,ArrowUpRight,PanelsTopLeft,Copy,Link2,Unplug,FileCode2,Check,Plus,ArrowLeft} from 'lucide';
import {BufferDoc,language} from './buffer';
import {settingsPanel} from './mcp-settings';
import {initIsrael} from './israel';
import {Link,base64,bytes} from './link';
import {Signal,newInvite,isInvite} from './signal';
import {Settings2, Plug, Terminal, SquareCode, Sparkles, Monitor} from 'lucide';
const api=window.tandem, $=id=>document.getElementById(id);
const icons={'files':Files,'search':Search,'users':Users,'keyboard':Keyboard,'folder-open':FolderOpen,'file-plus':FilePlus,'refresh-cw':RefreshCw,'save':Save,'ellipsis':Ellipsis,'x':X,'folder':Folder,'right':ChevronRight,'down':ChevronDown,'arrow':ArrowUpRight,'welcome':PanelsTopLeft,'copy':Copy,'link':Link2,'unplug':Unplug,'file':FileCode2,'check':Check,'plus':Plus,'back':ArrowLeft};
Object.assign(icons,{settings:Settings2,plug:Plug,terminal:Terminal,code:SquareCode,spark:Sparkles,monitor:Monitor});
function icon(name){const el=createElement(icons[name]||FileCode2);el.setAttribute('aria-hidden','true');return el.outerHTML;}
document.querySelectorAll('[data-icon]').forEach(n=>n.outerHTML=icon(n.dataset.icon));
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const basename=p=>p.split(/[\\/]/).pop();
const mark=p=>{const l=language(p);return '<span class="fileMark" style="color:'+l.color+'">'+esc(l.mark)+'</span>';};
function message(e){return String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'').replace(/^Error: /,'');}
function toast(text,ms=4600){const n=document.createElement('div');n.className='toast';n.textContent=text;$('toasts').append(n);setTimeout(()=>n.remove(),ms);}
function guarded(fn){return (...args)=>Promise.resolve().then(()=>fn(...args)).catch(e=>{if($('dialog').open && $('err'))$('err').textContent=message(e);else toast(message(e));});}
function bind(id,fn){$(id).onclick=guarded(fn);}
function makeSpace(name='',files=[]){return {name,files,docs:new Map(),loading:new Map(),tabs:[],active:null,expanded:new Set(),intent:0};}
let local=makeSpace(),space=local,guestSpace=null,view=null,displayed=null,room=null,recents=[],relaySettings=null;
const pending=new Map();
const dialog=$('dialog');
function close(){dialog.close();}
bind('closeDialog',close);
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
function modal(title,symbol,content){
  dialog.dataset.room='';
  $('dialogTitle').textContent=title;$('dialogIcon').innerHTML='<div class="dialogStamp">'+icon(symbol)+'</div>';
  $('dialogBody').innerHTML=content+'<div role="alert" class="error" id="err"></div>';
  if(!dialog.open)dialog.showModal();
  const focusable=$('dialogBody').querySelector('[autofocus], input:not([type=checkbox]), textarea:not([readonly]), .primary');
  if(focusable && !focusable.closest('details:not([open])'))focusable.focus();
}
const btn=(id,label,primary=false)=>'<button class="'+(primary?'primary':'secondary')+'" id="'+id+'">'+label+'</button>';
const actions=(...buttons)=>'<div class="buttons">'+buttons.join('')+'</div>';
const field=(label,id,value='',placeholder='')=>'<label class="fields"><span>'+label+'</span><input id="'+id+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'"></label>';
const area=(label,id,readonly=false)=>'<label class="fields"><span>'+label+'</span><textarea id="'+id+'" '+(readonly?'readonly':'')+' spellcheck="false" rows="3"></textarea></label>';
const waitButton=async(id,label,fn)=>{const b=$(id);if(!b||b.disabled)return;b.disabled=true;const original=b.textContent;b.textContent=label;try{await fn();}finally{b.disabled=false;b.textContent=original;}};
function isGuest(){return space===guestSpace && !!guestSpace;}
function live(){return room?.phase==='live';}
function status(){
  const anyDirty=[...local.docs.values()].some(d=>d.dirty) || (!!guestSpace && [...guestSpace.docs.values()].some(d=>d.dirty));
  api.status(anyDirty,!!room).catch(()=>{});
  const label=live()?'Live with '+(room.peer||'friend'):room?.phase==='offline'?'Session ended':room?.phase==='stuck'?'Couldn’t connect':room?.phase==='reconnecting'?(room.everLive?'Reconnecting to '+(room.peer||'friend')+'…':'Connecting…'):room?.phase==='connecting'?'Connecting…':room?'Waiting for your friend':'Local workspace';
  $('connection').innerHTML='<b class="dot '+(live()?'live':room?'waiting':'')+'"></b>'+esc(label);
  $('sessionBtn').querySelector('span').textContent=live()?'Live session':room?'Session details':'Collaborate';
  peerInfo();
}
function dropView(){
  if(!view)return;
  displayed.position=view.state.selection.main.head;displayed.scroll=view.scrollDOM.scrollTop;
  displayed.awareness.setLocalStateField('cursor',null);view.destroy();view=null;displayed=null;
}
function reset(s){s.intent++;for(const doc of s.docs.values())doc.destroy();s.docs.clear();}
function redraw(){loadingFile(null);paintTabs();paintTree();paintHome();paintView();status();}
function paintTabs(){
  const tabs=$('tabs');tabs.replaceChildren();
  for(const name of [null,...space.tabs]){
    const tab=document.createElement('div');tab.className='tab'+(space.active===name?' active':'');tab.tabIndex=0;
    tab.title=name||'Welcome';tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(name===space.active));
    tab.innerHTML=(name?mark(name):icon('welcome'))+'<span class="filename">'+esc(name?basename(name):'Welcome')+'</span>'+peerBadge(name);
    tab.onclick=()=>activate(name);tab.onkeydown=e=>{if(e.target===tab && ['Enter',' '].includes(e.key)){e.preventDefault();activate(name);}};
    if(name){const b=document.createElement('button');b.className='close';b.title='Close tab';b.setAttribute('aria-label','Close '+name);
      b.innerHTML=space.docs.get(name)?.dirty?'<span class="dirty">●</span>':'×';b.onclick=e=>{e.stopPropagation();guarded(()=>closeTab(name))();};tab.append(b);}
    tabs.append(tab);
  }
  $('saveBtn').disabled=!space.active || isGuest();$('moreBtn').disabled=!space.active;
}
function paintTree(){
  $('projectTitle').textContent=space.name||'Workspace';$('newBtn').disabled=!space.name||isGuest();$('openBtn').disabled=isGuest();
  $('sideFoot').hidden=!space.name||isGuest();$('tree').replaceChildren();
  $('rootName').innerHTML=space.name?'<div class="rootRow">'+icon('folder-open')+'<b>'+esc(space.name)+'</b></div>':'<div class="sideEmpty">Open a folder to browse your project files.</div>';
  if(!space.name)return;
  const root={dirs:new Map(),files:[]};
  for(const path of space.files){
    let n=root,parts=path.split('/');
    for(const dir of parts.slice(0,-1)){if(!n.dirs.has(dir))n.dirs.set(dir,{dirs:new Map(),files:[]});n=n.dirs.get(dir);}
    n.files.push(path);
  }
  const frag=document.createDocumentFragment();
  function row(label,depth,html,fn,active=false,badge=''){
    const b=document.createElement('button');b.className='treeRow'+(active?' active':'');b.title=label;b.style.paddingLeft=(13+depth*13)+'px';
    b.innerHTML=html+'<span class="filename">'+esc(basename(label))+'</span>'+badge;b.onclick=guarded(fn);frag.append(b);
  }
  function visit(n,prefix,depth){
    for(const key of [...n.dirs.keys()].sort()){const path=prefix+key,open=space.expanded.has(path);row(path,depth,icon(open?'down':'right')+icon(open?'folder-open':'folder'),()=>{open?space.expanded.delete(path):space.expanded.add(path);paintTree();});if(open)visit(n.dirs.get(key),path+'/',depth+1);}
    for(const path of n.files.sort())row(path,depth,mark(path),()=>openFile(path),space.active===path,peerBadge(path));
  }
  visit(root,'',0);$('tree').append(frag);
  if(!space.files.length)$('tree').innerHTML='<div class="sideEmpty">No text files in this folder yet.</div>';
}
const art='<div class="art" aria-hidden="true"><svg viewBox="0 0 210 140" fill="none"><g transform="translate(2 2)"><path d="m28 64 27-16 46 37-27 17z" fill="#bba9fa"/><path d="m28 64 46 38v13L28 77z" fill="#7e6aab"/><path d="m74 102 27-17v13l-27 17z" fill="#59476d"/><path d="m78 42 27-17 46 38-27 17z" fill="#d9c8ff"/><path d="m78 42 46 38v13L78 55z" fill="#a08ac0"/><path d="m124 80 27-17v13l-27 17z" fill="#77608b"/></g><path d="m160 96 4 14 3-5 5-2z" fill="#93dac1"/><path d="m47 23 3 12 3-4 4-2z" fill="#d6b1f5"/></svg></div>';
const shortcuts=[['Quick open','Ctrl + P'],['Find in file','Ctrl + F'],['Save file','Ctrl + S'],['New file','Ctrl + N'],['Open folder','Ctrl + O'],['Save all','Ctrl + Shift + S']];
const keyRows=(n)=>shortcuts.slice(0,n).map(([label,key])=>'<div class="keyrow"><span>'+label+'</span><kbd>'+key+'</kbd></div>').join('');
const card=(id,sym,title,detail)=>'<button class="card" id="'+id+'"><span class="cardIcon">'+icon(sym)+'</span><span><strong>'+title+'</strong><small>'+detail+'</small></span>'+icon('arrow')+'</button>';
function paintHome(){
  const home=$('home');home.hidden=!!space.active;if(home.hidden)return;
  const recent=(!space.name && recents.length)?'<section class="recents"><h3>Recent folders</h3>'+recents.map((r,i)=>'<button class="recentRow" data-recent="'+i+'">'+icon('folder')+'<strong>'+esc(basename(r))+'</strong><small>'+esc(r)+'</small></button>').join('')+'</section>':'';
  home.innerHTML='<div class="welcome"><div class="hero">'+art+'<h1>'+esc(space.name||'Welcome to Tandem')+'</h1><p>'+(space.name?'Choose a file from the explorer to start editing.':'Open a project folder or join a friend’s live coding session.')+'</p></div><div class="actionCards">'+
    (space.name?card('homeOpen','search','Find a file','Browse this project'):card('homeOpen','folder-open','Open folder','Work on a local project'))+
    (space.name?card('homeJoin','users',room?'Session details':'Share your project',room?'Manage the connection':'Invite a friend to edit'):card('homeJoin','link','Join a session','Connect with an invite'))+'</div>'+recent+'<h3>Keyboard shortcuts</h3>'+keyRows(3)+'</div>';
  bind('homeOpen',()=>space.name?quick():choose());bind('homeJoin',()=>room||space.name?collaborate():joinDialog());
  home.querySelectorAll('[data-recent]').forEach(b=>b.onclick=guarded(()=>choose(recents[+b.dataset.recent])));
}
function paintView(){
  const doc=space.docs.get(space.active);
  $('editor').hidden=!doc;$('crumb').textContent=doc?space.name+'   ›   '+space.active.split('/').join('   ›   '):'';
  if(doc===displayed && view)return;
  dropView();
  if(!doc){$('cursor').textContent='';$('lang').textContent='';return;}
  displayed=doc;$('lang').textContent=language(doc.path).name;
  view=doc.attach($('editor'),state=>{drawPointer();const pos=state.selection.main.head,line=state.doc.lineAt(pos);$('cursor').textContent='Ln '+line.number+', Col '+(pos-line.from+1);});view.scrollDOM.addEventListener('scroll',drawPointer);view.focus();drawPointer();
}
function loadingFile(name){
  $('editor').inert=!!name;$('home').inert=!!name;
  const overlay=$('fileLoading');
  if(overlay){overlay.hidden=!name;overlay.textContent=name?'Opening '+basename(name)+'…':'';}
}
function activate(name){space.intent++;loadingFile(null);space.active=name;redraw();sendFocus();$('tabs').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});}
async function closeTab(name){
  const doc=space.docs.get(name);
  if(!isGuest() && doc.dirty){if(!await api.confirm('Save changes before closing?',name,'Save and close'))return;await saveFile(name);if(doc.dirty)return;}
  space.tabs=space.tabs.filter(p=>p!==name);
  if(space.active===name)activate(space.tabs.at(-1)||null);else paintTabs();
  if(!isGuest() && !room?.shared?.has(name) && !doc.dirty){space.docs.delete(name);doc.destroy();}
}
function newDoc(s,path,initial){
  const doc=new BufferDoc(path,initial,{
    dirty:()=>{paintTabs();status();},
    edit:update=>{if(live() && room.subscribed.has(path) && space===s)room.link.send({kind:'edit',path,data:base64(update)});},
    presence:update=>{if(live() && room.subscribed.has(path) && space===s)room.link.send({kind:'presence',path,data:base64(update)});}
  });
  doc.user(room?.name||'You',s===guestSpace);s.docs.set(path,doc);return doc;
}
async function loadDoc(s,path){
  if(s.docs.has(path))return s.docs.get(path);
  if(s.loading.has(path))return s.loading.get(path);
  let load;
  if(s===guestSpace){
    if(!live())throw Error('Reconnect to open another shared file.');
    load=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(path);reject(Error('The host did not send this file.'));},20000);
      pending.set(path,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
      room.link.send({kind:'open',path});
    });
  }else load=api.read(path).then(value=>{if(s!==local)throw Error('Project switched.');return newDoc(s,path,value);});
  s.loading.set(path,load);try{return await load;}finally{s.loading.delete(path);}
}
async function openFile(path){
  const s=space,intent=++s.intent;
  loadingFile(s.docs.has(path)?null:path);
  try{await loadDoc(s,path);}finally{if(s===space && s.intent===intent)loadingFile(null);}
  if(s!==space || intent!==s.intent)return;
  if(!s.tabs.includes(path))s.tabs.push(path);
  const parts=path.split('/');for(let i=1;i<parts.length;i++)s.expanded.add(parts.slice(0,i).join('/'));
  activate(path);
}
async function choose(recent){
  if(isGuest()){toast('Leave the shared workspace to open a local folder.');return;}
  if((room || [...local.docs.values()].some(d=>d.dirty)) && !await api.confirm('Switch project folders?','Switching ends the current session and discards unsaved edits.','Switch folder'))return;
  const picked=typeof recent==='string'?await api.reopen(recent):await api.choose();
  if(!picked)return;
  close();dropView();leave(false);reset(local);local=makeSpace(picked.name,picked.files);space=local;recents=await api.recent();redraw();
  if(picked.truncated)toast('Showing the first 10,000 files. Open a smaller folder to see more.');
}
async function saveFile(name=space.active){
  if(!name)return;
  if(isGuest()){await hostRequest('save',name);toast('The host saved '+basename(name)+'.');return;}
  const doc=space.docs.get(name),value=doc.text.toString();await api.save(name,value);
  doc.saved=value;doc.dirty=doc.text.toString()!==value;
  if(live() && room.subscribed.has(name))room.link.send({kind:'saved',path:name,value});
  paintTabs();status();
}
async function saveAll(){if(isGuest())return saveFile();let n=0;for(const [p,d] of local.docs)if(d.dirty){await saveFile(p);n++;}toast(n?'Saved '+n+' file'+(n===1?'':'s')+'.':'All changes are saved.');}
async function refresh(){
  if(!local.name||isGuest())return;const listing=await api.list();local.files=listing.files;paintTree();
  // Whole-project sessions share files added later, too.
  if(room?.role==='host' && room.whole){const before=room.shared.size;for(const f of local.files)room.shared.add(f);if(room.shared.size!==before && live())room.link.send({kind:'files',files:[...room.shared]});}
}
function newFile(){
  if(!isGuest() && !local.name){toast('Open a local project folder to create a file.');return;}
  modal('New file','file-plus','<p>Enter a file name. You can include an existing subfolder.</p>'+field('File name','newName','','src/example.js')+actions(btn('createFile','Create file',true)));
  bind('createFile',async()=>{const p=$('newName').value.trim().replace(/\\/g,'/');if(isGuest())await hostRequest('create',p);else{await api.create(p);await refresh();}close();await openFile(p);});$('newName').onkeydown=e=>{if(e.key==='Enter')$('createFile').click();};
}
function quick(){
  if(!space.name){toast('Open a project or join a session to find files.');return;}
  modal('Quick open','search',field('File name or path','query','','Search files…')+'<div class="fileList" id="matches"></div>');
  const draw=()=>{const term=$('query').value.toLowerCase(),list=space.files.filter(p=>p.toLowerCase().includes(term)).slice(0,150);
    $('matches').innerHTML=list.length?list.map((p,i)=>'<button class="quickItem" data-i="'+i+'">'+mark(p)+esc(p)+'</button>').join(''):'<div class="sideEmpty">No matching files.</div>';
    $('matches').querySelectorAll('button').forEach(b=>b.onclick=guarded(async()=>{close();await openFile(list[+b.dataset.i]);}));};
  $('query').oninput=draw;$('query').onkeydown=e=>{if(e.key==='Enter')$('matches').querySelector('button')?.click();if(e.key==='ArrowDown')$('matches').querySelector('button')?.focus();};draw();
}
function fileActions(){
  if(!space.active)return;modal('File actions','file','<p>'+esc(space.active)+'</p>'+actions(btn('copyFile','Save a copy'),...(!isGuest()?[btn('allFiles','Save all',true)]:[])));
  bind('copyFile',async()=>{if(await api.saveCopy(space.active,space.docs.get(space.active).text.toString())){close();toast('Saved a copy.');}});
  if($('allFiles'))bind('allFiles',async()=>{await saveAll();close();});
}
// ---- Sessions: one invite code, encrypted signalling, automatic reconnect ----
try{relaySettings=JSON.parse(localStorage.getItem('turn-relay')||'null');}catch{relaySettings=null;}
function relayForm(){
  return '<details><summary>Connection settings (VPN / strict networks)</summary><p>VPNs and strict networks can block direct connections. A relay fixes that, and only <b>one</b> of you needs it. Free option: sign up at metered.ca, open TURN Server → your app, and copy the credentials API link (it ends in ?apiKey=…). It is saved on this computer.</p>'+
    field('Relay API link (metered.ca)','turnApi',relaySettings?.api||'','https://yourapp.metered.live/api/v1/turn/credentials?apiKey=…')+
    '<p class="note">Or enter a TURN server directly:</p>'+
    field('TURN server','turnUrl',relaySettings?.urls||'','turns:relay.example.com:443?transport=tcp')+
    field('Relay username','turnUser',relaySettings?.username||'')+
    '<label class="fields"><span>Relay password</span><input id="turnPass" type="password" autocomplete="off" placeholder="'+(relaySettings?.credential?'Saved':'')+'"></label></details>';
}
function readRelay(){
  if(!$('turnUrl'))return;
  const url=$('turnUrl').value.trim(),apiLink=$('turnApi').value.trim();
  if(!url && !apiLink){relaySettings=null;localStorage.removeItem('turn-relay');return;}
  if(url && !/^turns?:[a-z0-9.\-[\]:]+(?:\?transport=(?:udp|tcp))?$/i.test(url))throw Error('Use a TURN URL beginning with turn: or turns:.');
  if(apiLink && !/^https:\/\/[a-z0-9-]+\.metered\.live\/api\/v1\/turn\/credentials\?apiKey=[A-Za-z0-9_-]+$/.test(apiLink))throw Error('Paste the Metered credentials API link, like https://yourapp.metered.live/api/v1/turn/credentials?apiKey=…');
  relaySettings={api:apiLink||undefined,urls:url||undefined,username:$('turnUser').value,credential:$('turnPass').value||relaySettings?.credential||''};
  localStorage.setItem('turn-relay',JSON.stringify(relaySettings));
}
// Relay servers for this session: a TURN server entered directly and/or fresh credentials from Metered.
async function relayServers(){
  const list=relaySettings?.urls?[{urls:relaySettings.urls,username:relaySettings.username,credential:relaySettings.credential}]:[];
  if(relaySettings?.api){
    try{
      const res=await fetch(relaySettings.api,{cache:'no-store'});
      if(!res.ok)throw Error('HTTP '+res.status);
      const data=await res.json();
      if(Array.isArray(data))list.push(...data.filter(x=>x && (typeof x.urls==='string' || Array.isArray(x.urls))).slice(0,8));
    }catch(e){toast('Could not load your relay from Metered ('+message(e)+'). Check the relay link in Connection settings.',9000);}
  }
  return list;
}
function shareDialog(){
  const selected=new Set(local.active?[local.active]:[]);
  modal('Share project files','users','<p>Choose the files your friend can open and edit. You’ll save changes to your project.</p>'+field('Your name','yourName',localStorage.getItem('display-name')||'Host')+field('Find files','filter','','Filter by name or path')+
    '<label class="chooseAll"><input id="all" type="checkbox">Select all matching files</label><div class="fileList" id="shareList"></div><div class="note" id="count"></div>'+relayForm()+actions(btn('invite','Create invite',true)));
  function visible(){const term=$('filter').value.toLowerCase();return local.files.filter(p=>p.toLowerCase().includes(term));}
  function count(){const matches=visible();$('count').textContent=selected.size+' selected';$('invite').disabled=!selected.size;$('all').checked=!!matches.length && matches.every(p=>selected.has(p));}
  function draw(){const matches=visible();$('shareList').innerHTML=matches.slice(0,200).map((p,i)=>'<label class="checkRow"><input type="checkbox" data-index="'+i+'" '+(selected.has(p)?'checked':'')+'>'+mark(p)+esc(p)+'</label>').join('') || '<div class="sideEmpty">No matching files.</div>';
    if(matches.length>200)$('shareList').insertAdjacentHTML('beforeend','<div class="sideEmpty">Filter to see more files.</div>');
    $('shareList').querySelectorAll('input').forEach(b=>b.onchange=()=>{const p=matches[+b.dataset.index];b.checked?selected.add(p):selected.delete(p);count();});count();}
  $('filter').oninput=draw;$('all').onchange=()=>{const check=$('all').checked;for(const p of visible())check?selected.add(p):selected.delete(p);draw();};
  draw();
  bind('invite',()=>waitButton('invite','Creating invite…',()=>{readRelay();return startHost(selected);}));
}
function joinDialog(prefill=''){
  modal('Join a session','link','<p>Paste the invite your friend sent you. No reply code needed — Tandem connects by itself.</p>'+field('Your name','yourName',localStorage.getItem('display-name')||'Guest')+area('Invite code','inviteInput')+relayForm()+actions(btn('joinNow','Join',true)));
  bind('joinNow',()=>waitButton('joinNow','Joining…',()=>{readRelay();return startGuest($('inviteInput').value.trim());}));
  if(prefill){$('inviteInput').value=prefill;lastClip=prefill;$('joinNow').click();}
}
async function startHost(selected,whole=false){
  const invite=newInvite(),r=createRoom('host',selected,invite);r.whole=whole;
  try{r.relays=await relayServers();await r.signal.start();}catch(e){if(room===r)leave(false);throw e;}
  if(room!==r)return;r.phase='waiting';status();
  await api.copy(invite);lastClip=invite;
  toast('Invite copied. Paste it to your friend — Tandem connects as soon as they open it.');
  roomDialog();
}
async function startGuest(invite){
  if(/^tandem1\./.test(invite))throw Error('That invite was made by an old version of Tandem (1.1). Both of you need the newest Tandem: run update.bat, or download it from github.com/Sakurasprojects/tandem.');
  if(!isInvite(invite))throw Error('Paste a Tandem invite code.');
  const r=createRoom('guest',new Set(),invite);
  try{r.relays=await relayServers();await r.signal.start();}catch(e){if(room===r)leave(false);throw e;}
  if(room!==r)return;r.phase='connecting';status();roomDialog();
  scheduleRetry(r,0);
}
async function collaborate(){
  if(room)return roomDialog();
  const clip=await api.paste().catch(()=>'');
  if(clip && clip!==lastClip && isInvite(clip))return joinDialog(clip);
  if(clip && clip!==lastClip && /^tandem1\./.test(clip)){lastClip=clip;toast('That invite was made by an old version of Tandem (1.1). Both of you need the newest Tandem: run update.bat, or download it from github.com/Sakurasprojects/tandem.');}
  modal('Collaborate','users','<p>Share your whole project in one click. Send your friend the invite — they copy it and press Collaborate, and you’re connected. If the connection drops, Tandem reconnects by itself.</p>'+
    field('Your name','yourName',localStorage.getItem('display-name')||(local.name?'Host':'Guest'))+
    actions(btn('join','Join a session'),...(local.name?[btn('pick','Choose files…')]:[]),btn('host',local.name?'Share whole project':'Open folder to share',true)));
  bind('join',()=>joinDialog());
  if($('pick'))bind('pick',shareDialog);
  bind('host',()=>waitButton('host','Creating invite…',async()=>{if(!local.name){await choose();if(!local.name)return;collaborate();return;}await startHost(new Set(local.files),true);}));
}
function createRoom(role,shared,invite){
  if(room)throw Error('End the current session first.');
  const name=(($('yourName')?.value||'').trim() || localStorage.getItem('display-name') || (role==='host'?'Host':'Guest')).slice(0,32);localStorage.setItem('display-name',name);
  const r={role,shared,subscribed:new Set(),name,phase:'starting',peer:'',code:invite,attempt:null,link:null,everLive:false,early:new Map(),fails:0};
  r.signal=new Signal(invite,m=>room===r?signalIn(r,m):undefined);
  r.signal.onLimit=()=>{if(room!==r || r.limitShown)return;r.limitShown=true;
    toast('The free connection service (ntfy.sh) allows 250 messages a day per internet address, and yours is used up. VPN addresses are shared with other people, so try turning the VPN off, or try again tomorrow.',15000);};
  room=r;status();return r;
}
function newLink(r,attempt){
  r.link?.close();r.attempt=attempt;
  const link=new Link({
    candidate:()=>{},
    connected:()=>{if(room===r && r.link===link)onLive(r);},
    received:packet=>{if(room===r && r.link===link)packetIn(r,packet).catch(e=>{if(room===r)link.fail(message(e));});},
    ended:()=>{if(room===r && r.link===link)onDrop(r);}
  },r.relays||[]);
  r.link=link;
  for(const c of r.early.get(attempt)||[])link.addIce(c);
  r.early.clear();
  return link;
}
async function signalIn(r,m){
  if(m.t==='bye'){endedByPeer(r);return;}
  if(m.t==='old'){if(!r.oldShown){r.oldShown=true;toast('Your friend is running an older Tandem. Both of you need the newest version: run update.bat or download it from github.com/Sakurasprojects/tandem.',15000);}return;}
  if(m.t==='giveup' && r.role==='host'){toast((r.peer||'Your friend')+' could not connect. A VPN or strict network is probably blocking the direct route; one of you needs a relay (Collaborate → Connection settings).',15000);r.link?.close();return;}
  if(r.role==='host'){
    if(m.t==='join'){
      r.peer=String(m.name||r.peer||'Friend').slice(0,32);
      if(r.phase==='live'){r.link?.close();onDrop(r,true);}
      const a=crypto.randomUUID(),link=newLink(r,a);
      try{const sdp=await link.offer();if(r.link===link)await r.signal.send({t:'offer',a,sdp});}catch{}
      status();return;
    }
    if(m.t==='answer' && m.a===r.attempt){await r.link.accept(m.sdp).catch(()=>{});return;}
    if(m.t==='ice' && m.a===r.attempt){await r.link.addIce(m.c);return;}
  }else{
    if(m.t==='offer' && typeof m.a==='string' && m.a!==r.attempt){
      if(r.phase==='live'){r.link?.close();onDrop(r,true);}
      const link=newLink(r,m.a);scheduleRetry(r,40000);
      try{const sdp=await link.answer(m.sdp);if(r.link===link)await r.signal.send({t:'answer',a:m.a,sdp});}catch{}
      return;
    }
    if(m.t==='ice' && typeof m.a==='string'){
      if(m.a===r.attempt)await r.link?.addIce(m.c);
      else{const list=r.early.get(m.a)||[];if(list.length<60)list.push(m.c);r.early.set(m.a,list);}
    }
  }
}
// The guest drives retries; the host answers each join with a fresh connection attempt.
function scheduleRetry(r,ms){
  clearTimeout(r.retry);
  if(r.role!=='guest')return;
  r.retry=setTimeout(()=>{
    if(room!==r || r.phase==='live' || r.phase==='offline')return;
    if(r.phase==='stuck')return;
    if(!r.link || r.link.closed)r.signal.send({t:'join',name:r.name}).catch(()=>{});
    scheduleRetry(r,40000);
  },ms);
}
function onLive(r){
  const resumed=r.everLive;r.everLive=true;r.phase='live';r.fails=0;clearTimeout(r.retry);
  r.link.send({kind:'hello',name:r.name});
  if(r.role==='host')r.link.send({kind:'manifest',project:local.name,files:[...r.shared],active:local.active});
  const docs=(r.role==='guest'?guestSpace?.docs:local.docs)||new Map();
  for(const doc of docs.values())doc.user(r.name,r.role==='guest');
  // Merge edits either side made while disconnected; Yjs updates are idempotent.
  if(resumed && r.role==='guest')for(const [path,doc] of docs)r.link.send({kind:'resync',path,data:base64(doc.snapshot())});
  if(dialog.open && dialog.dataset.room==='1')close();
  status();sendFocus();toast(resumed?'Reconnected — edits are synced.':'Live session connected.');
}
function onDrop(r,quiet=false){
  if(room!==r || r.phase==='offline')return;
  const wasLive=r.phase==='live';
  r.phase='reconnecting';
  for(const doc of [...local.docs.values(),...(guestSpace?.docs.values()||[])])doc.clearPeer();
  for(const p of pending.values())p.reject(Error('Reconnecting to your friend…'));pending.clear();
  r.peerFocus=null;r.pointer=null;drawPointer();paintTabs();paintTree();status();
  if(wasLive && !quiet)toast('Connection dropped. Reconnecting automatically — keep editing.');
  if(quiet){if(dialog.open && dialog.dataset.room==='1')roomDialog();return;}
  const fails=wasLive?(r.fails=0):++r.fails;
  // A first connection that keeps failing usually means no direct route: stop and say why.
  if(!r.everLive && r.role==='guest' && fails>=4){
    r.phase='stuck';clearTimeout(r.retry);r.link?.close();r.link=null;
    r.signal.send({t:'giveup'}).catch(()=>{});status();roomDialog();return;
  }
  if(dialog.open && dialog.dataset.room==='1')roomDialog();
  scheduleRetry(r,wasLive?800:Math.min(3000*2**Math.max(0,fails-1),30000));
}
function endedByPeer(r){
  if(room!==r)return;
  r.phase='offline';r.reason=(r.peer||'Your friend')+' ended the session.';
  clearTimeout(r.retry);r.link?.close();r.signal.close();
  for(const doc of [...local.docs.values(),...(guestSpace?.docs.values()||[])])doc.clearPeer();
  for(const p of pending.values())p.reject(Error(r.reason));pending.clear();
  r.peerFocus=null;r.pointer=null;drawPointer();paintTabs();paintTree();
  status();toast(r.reason);if(dialog.open)roomDialog();
}
async function packetIn(r,m){
  if(!m || typeof m!=='object')return;
  if(m.kind==='bye'){endedByPeer(r);return;}
  if(m.kind==='hello'){r.peer=String(m.name||'Friend').slice(0,32);status();return;}
  if(m.kind==='manifest' && r.role==='guest'){
    if(guestSpace)return; // Reconnected: keep the open workspace and its tabs.
    if(!Array.isArray(m.files) || m.files.length>10000 || !m.files.length || m.files.some(p=>typeof p!=='string'||p.length>2000||!p||p.split('/').length>180))throw Error('Invalid shared file list.');
    dropView();r.shared=new Set(m.files);guestSpace=makeSpace(String(m.project||'Shared project').slice(0,150),[...r.shared]);space=guestSpace;
    redraw();guarded(()=>openFile(r.shared.has(m.active)?m.active:m.files[0]))();return;
  }
  if(m.kind==='files' && r.role==='guest' && guestSpace && Array.isArray(m.files) && m.files.length<=10000 && m.files.every(x=>typeof x==='string' && x && x.length<=2000)){
    r.shared=new Set(m.files);guestSpace.files=[...r.shared];paintTree();return;}
  if(m.kind==='request' && r.role==='host'){hostHandle(r,m);return;}
  if(m.kind==='reply' && r.role==='guest'){const job=hostJobs.get(m.id);if(job){hostJobs.delete(m.id);clearTimeout(job.timer);m.ok?job.resolve(m):job.reject(Error(String(m.error||'The host refused.')));}return;}
  if(m.kind==='focus'){r.peerFocus=typeof m.path==='string' && r.shared.has(m.path)?m.path:null;paintTabs();paintTree();peerInfo();return;}
  if(m.kind==='pointer'){r.pointer=m;r.pointerAt=Date.now();drawPointer();return;}
  if(typeof m.path!=='string' || !r.shared.has(m.path))return;
  const path=m.path;
  if(m.kind==='resync' && typeof m.data==='string'){
    if(r.role==='host'){
      const doc=await loadDoc(local,path);if(room!==r || !live())return;
      doc.apply(bytes(m.data));r.subscribed.add(path);
      r.link.send({kind:'resync',path,data:base64(doc.snapshot()),saved:doc.saved});doc.user(r.name,false);
    }else{
      const doc=guestSpace?.docs.get(path);if(!doc)return;
      doc.apply(bytes(m.data));r.subscribed.add(path);
      if(typeof m.saved==='string'){doc.saved=m.saved;doc.dirty=doc.text.toString()!==m.saved;paintTabs();status();}
    }
    return;
  }
  if(m.kind==='open' && r.role==='host'){
    try{const doc=await loadDoc(local,path);
      if(room!==r || !live())return;
      r.subscribed.add(path);r.link.send({kind:'snapshot',path,data:base64(doc.snapshot()),saved:doc.saved});
      doc.user(r.name,false);
    }catch(e){if(room===r)r.link.send({kind:'fileError',path,reason:message(e).replace(/([a-z]:\\)[^']+/ig,'local file')});}
    return;
  }
  if(m.kind==='fileError' && r.role==='guest'){pending.get(path)?.reject(Error(String(m.reason||'File unavailable.')));pending.delete(path);return;}
  if(m.kind==='snapshot' && r.role==='guest' && pending.has(path) && !guestSpace.docs.has(path)){
    const doc=newDoc(guestSpace,path,bytes(m.data));doc.saved=typeof m.saved==='string'?m.saved:doc.text.toString();doc.dirty=doc.text.toString()!==doc.saved;
    r.subscribed.add(path);doc.user(r.name,true);pending.get(path).resolve(doc);pending.delete(path);status();return;
  }
  if(!r.subscribed.has(path))return;
  const doc=(r.role==='guest'?guestSpace:local)?.docs.get(path);if(!doc)return;
  if(m.kind==='edit')doc.apply(bytes(m.data));
  else if(m.kind==='presence')doc.presence(bytes(m.data));
  else if(m.kind==='saved' && r.role==='guest' && typeof m.value==='string'){doc.saved=m.value;doc.dirty=doc.text.toString()!==m.value;paintTabs();status();}
}
function roomDialog(){
  const r=room;if(!r)return collaborate();
  const exitLabel=r.phase==='offline'?'Close session':r.role==='host'?'End session':'Leave session';
  const inviteBox=()=>area('Invite code','outCode',true)+'<button class="textBtn" id="copyCode">'+icon('copy')+'Copy invite</button>';
  if(r.phase==='live'){
    modal('Live session','users','<p>Editing '+esc(space.name||'the project')+' together. The host saves edits to disk.</p><div class="pills"><span class="pill">'+esc(r.name)+' (you)</span><span class="pill peer">'+esc(r.peer||'Friend')+'</span></div><div class="note">'+r.shared.size+' shared file'+(r.shared.size===1?'':'s')+'. If the connection drops, Tandem reconnects by itself.</div>'+actions(btn('endRoom',exitLabel),btn('doneRoom','Back to editor',true)));
    bind('doneRoom',close);
  }else if(r.phase==='stuck'){
    modal('Couldn’t connect','unplug','<p>Tandem reached your friend’s app but could not open a direct connection. This almost always means a VPN or strict network (school, work, phone hotspot) is blocking it.</p><p><b>Fix:</b> one of you adds a free relay below, or turns the VPN off for Tandem, then press Try again. The same invite still works.</p>'+relayForm()+actions(btn('endRoom','Cancel session'),btn('retryNow','Try again',true)));
    bind('retryNow',()=>waitButton('retryNow','Retrying…',async()=>{readRelay();r.relays=await relayServers();r.fails=0;r.phase=r.everLive?'reconnecting':'connecting';status();roomDialog();scheduleRetry(r,0);}));
  }else if(r.phase==='offline'){
    modal('Session ended','unplug','<p>'+esc(r.reason||'The session has ended.')+'</p><p>'+(r.role==='guest'?'Open buffers are still available. Use File actions → Save a copy to keep your work.':'Your project and edits are still open.')+'</p>'+actions(btn('endRoom',exitLabel),btn('doneRoom','Back to editor',true)));bind('doneRoom',close);
  }else{
    const host=r.role==='host',again=r.everLive;
    const title=host&&!again&&r.phase==='waiting'?'Invite your friend':again?'Reconnecting…':'Connecting…';
    const text=host&&!again&&r.phase==='waiting'?'The invite is on your clipboard. Paste it to your friend — Tandem connects as soon as they open it. The same invite keeps working for this whole session, even if they restart Tandem.':
      again?'The connection dropped. Tandem is reconnecting automatically and will merge any edits made in the meantime. Keep editing.':
      host?'Your friend opened the invite. Connecting…':'Reaching '+esc(r.peer||'the host')+'… This can take a few seconds on a VPN.';
    modal(title,'link','<p>'+text+'</p>'+(host?inviteBox():'')+relayForm()+actions(btn('endRoom',again?exitLabel:'Cancel session'),btn('retryNow','Save settings & retry'),btn('doneRoom','Back to editor',true)));
    if(host){$('outCode').value=r.code;bind('copyCode',async()=>{await api.copy(r.code);lastClip=r.code;$('copyCode').innerHTML=icon('check')+'Copied';});}
    bind('doneRoom',close);
    bind('retryNow',()=>waitButton('retryNow','Retrying…',async()=>{readRelay();r.relays=await relayServers();if(r.role==='guest'){r.fails=0;r.link?.close();r.link=null;scheduleRetry(r,0);}toast('Settings saved. Retrying…');}));
  }
  dialog.dataset.room='1';
  bind('endRoom',async()=>{
    if((r.phase==='live' || (r.role==='guest' && guestSpace)) && !await api.confirm(exitLabel+'?',r.role==='guest'?'This closes shared buffers. Save a copy first if you need your own files.':'Your friend will be disconnected. Your local edits stay open.',exitLabel))return;
    leave();close();
  });
}
function leave(draw=true){
  const r=room;if(!r)return;room=null;clearTimeout(r.retry);
  r.link?.send({kind:'bye'});
  if(r.phase!=='offline')r.signal.send({t:'bye'}).catch(()=>{}).finally(()=>r.signal.close());else r.signal.close();
  setTimeout(()=>r.link?.close(),300);
  r.pointer=null;drawPointer();peerInfo();
  for(const req of pending.values())req.reject(Error('Session ended.'));pending.clear();
  if(guestSpace){dropView();reset(guestSpace);guestSpace=null;space=local;}
  for(const doc of local.docs.values()){doc.clearPeer();doc.user('You',false);}
  if(draw)redraw();else status();
}
// ---- Guest requests: the host's Tandem creates and saves files on the guest's behalf ----
const hostJobs=new Map();
function hostRequest(action,path){
  if(!live() || room.role!=='guest')throw Error('Connect to the host first.');
  const id=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{hostJobs.delete(id);reject(Error('The host did not answer. They may need to press Allow in their Tandem window.'));},60000);
    hostJobs.set(id,{resolve,reject,timer});
    room.link.send({kind:'request',id,action,path});
  });
}
async function hostHandle(r,m){
  const reply=(ok,extra)=>{if(room===r && live())r.link.send({kind:'reply',id:m.id,ok,...extra});};
  try{
    if(typeof m.id!=='string' || m.id.length>64 || typeof m.path!=='string' || !['create','save'].includes(m.action))throw Error('Invalid request.');
    const path=m.path.replace(/\\/g,'/');
    if(m.action==='save' && !r.shared.has(path))throw Error('That file is not shared.');
    if(!r.guestWrite){
      if(!r.asking)r.asking=api.confirm('Allow '+(r.peer||'your friend')+' to create and save files?','For the rest of this session, they and their AI tools can add files to '+(local.name||'your project')+' and save shared files to your disk. They still cannot delete anything.','Allow').then(ok=>{r.guestWrite=ok;r.asking=null;return ok;});
      if(!await r.asking && !r.guestWrite)throw Error('The host declined file changes.');
    }
    if(m.action==='create'){
      await api.create(path);await refresh();r.shared.add(path);
      if(live())r.link.send({kind:'files',files:[...r.shared]});
      toast((r.peer||'Your friend')+' created '+basename(path)+'.');
    }else{
      if(!local.docs.has(path))throw Error('The host does not have this file open.');
      await saveFile(path);
      toast((r.peer||'Your friend')+' saved '+basename(path)+'.');
    }
    reply(true,{path});
  }catch(e){reply(false,{error:message(e)});}
}
// ---- Live presence: what the other person is editing and where their mouse is ----
let lastClip='',pointerSent=0,pointerTimer=null;
const peerColor=()=>room?.role==='host'?'#79cbb8':'#b8a2f1';
function peerBadge(path){
  if(!path || !live() || room.peerFocus!==path)return '';
  return '<span class="peerBadge" style="--peer:'+peerColor()+'" title="'+esc(room.peer||'Friend')+' is here">'+esc((room.peer||'Friend').slice(0,1).toUpperCase())+'</span>';
}
function sendFocus(){if(live())room.link.send({kind:'focus',path:space.active&&room.shared.has(space.active)?space.active:null});}
function peerInfo(){
  const n=$('peerInfo');if(!n)return;
  const p=live()?room.peerFocus:null;
  n.hidden=!live();
  if(!live())return;
  n.style.setProperty('--peer',peerColor());
  n.innerHTML='<b class="dot" style="background:var(--peer)"></b>'+esc(room.peer||'Friend')+(p?' is editing <u>'+esc(basename(p))+'</u>':' is on the welcome page');
  n.title=p?'Click to jump to '+p:'';
  n.onclick=p?guarded(()=>openFile(p)):null;
}
function drawPointer(){
  let el=$('peerPointer');
  const m=live()?room.pointer:null;
  if(!m || m.hide){if(el)el.hidden=true;return;}
  if(!el){el=document.createElement('div');el.id='peerPointer';el.innerHTML='<svg viewBox="0 0 16 22"><path d="M1 1v17l4.5-4.2 3 6.7 3-1.4-3-6.6H15z" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg><span></span>';document.body.append(el);}
  el.style.setProperty('--peer',peerColor());el.querySelector('span').textContent=room.peer||'Friend';
  let x,y;
  if(typeof m.path==='string'){
    // Anchor to the same character in the same file, so different window sizes still line up.
    if(m.path!==space.active || !view || displayed?.path!==m.path || !(m.pos>=0) || m.pos>view.state.doc.length){el.hidden=true;return;}
    const c=view.coordsAtPos(m.pos),box=view.scrollDOM.getBoundingClientRect();
    if(!c){el.hidden=true;return;}
    x=c.left+(+m.dx||0);y=c.top+(+m.dy||0);
    if(y<box.top-4 || y>box.bottom || x<box.left-60 || x>box.right){el.hidden=true;return;}
  }else{x=(+m.fx||0)*innerWidth;y=(+m.fy||0)*innerHeight;}
  el.hidden=false;el.classList.toggle('idle',Date.now()-room.pointerAt>6000);
  el.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
  clearTimeout(pointerTimer);pointerTimer=setTimeout(drawPointer,6100);
}
window.addEventListener('mousemove',e=>{
  if(!live())return;
  const now=performance.now();if(now-pointerSent<33)return;pointerSent=now;
  const packet={kind:'pointer',fx:+(e.clientX/innerWidth).toFixed(4),fy:+(e.clientY/innerHeight).toFixed(4)};
  if(view && displayed && room.shared.has(displayed.path) && view.scrollDOM.contains(e.target)){
    const pos=view.posAtCoords({x:e.clientX,y:e.clientY},false),c=pos==null?null:view.coordsAtPos(pos);
    if(c)Object.assign(packet,{path:displayed.path,pos,dx:Math.round(e.clientX-c.left),dy:Math.round(e.clientY-c.top)});
  }
  room.link.send(packet);
},{passive:true});
document.documentElement.addEventListener('mouseleave',()=>{if(live())room.link.send({kind:'pointer',hide:true});});
window.addEventListener('resize',drawPointer);
// Clipboard handoff: the host connects as soon as a reply is copied; anyone can join by copying an invite.
async function checkClipboard(){
  const clip=await api.paste().catch(()=>'');
  if(!clip || clip===lastClip || room || dialog.open || !isInvite(clip))return;
  lastClip=clip;joinDialog();$('inviteInput').value=clip;toast('Invite found on your clipboard. Press Join.');
}
window.addEventListener('focus',()=>checkClipboard());
bind('explorerBtn',()=>{$('sidebar').hidden=!$('sidebar').hidden;$('explorerBtn').classList.toggle('selected',!$('sidebar').hidden);});
bind('quickBtn',quick);bind('sessionBtn',collaborate);bind('peopleBtn',collaborate);
bind('settingsBtn',settingsPanel({api,modal,icon,esc,message,$}));
const clientNames={codex:'Codex',opencode:'OpenCode',claude:'Claude Code',desktop:'Claude Desktop',any:'An AI app'};
const revisionOf=doc=>doc.bufferId+'-'+doc.editCount;
function checkText(value){if(value.includes('\0') || new TextEncoder().encode(value).length>2*1024*1024)throw Error('The result must be a UTF-8 text file of 2 MB or smaller.');}
function setAll(doc,value){
  doc.undo.stopCapturing();
  doc.doc.transact(()=>{if(doc.text.length)doc.text.delete(0,doc.text.length);if(value.length)doc.text.insert(0,value);},'mcp');
  doc.undo.stopCapturing();
}
async function mcpTool(client,tool,args){
  const who=clientNames[client]||'An AI client';
  if(typeof args.path==='string')args.path=args.path.replace(/\\/g,'/').replace(/^\.\//,'');
  if(tool==='list_open_files')return {workspace:space.name||null,active:space.active,files:space.tabs.map(path=>({path,unsaved:!!space.docs.get(path)?.dirty}))};
  if(tool==='list_project_files'){
    if(!space.name)throw Error('No project is open in Tandem.');
    const q=(args.query||'').toLowerCase(),list=space.files.filter(p=>p.toLowerCase().includes(q));
    return {workspace:space.name,total:list.length,files:list.slice(0,2000),truncated:list.length>2000};
  }
  if(tool==='open_file'){
    if(!space.files.includes(args.path))throw Error('No such text file in this project. Use list_project_files.');
    await openFile(args.path);
    const doc=space.docs.get(args.path);if(!doc)throw Error('The file could not be opened.');
    return {path:args.path,revision:revisionOf(doc),text:doc.text.toString()};
  }
  if(tool==='create_file'){
    const content=(args.text||'').replace(/\r\n?/g,'\n');checkText(content);
    if(isGuest())await hostRequest('create',args.path);
    else{if(!local.name)throw Error('Open a project folder in Tandem first.');await api.create(args.path);await refresh();}
    await openFile(args.path);
    const doc=space.docs.get(args.path);if(!doc)throw Error('The file was created but could not be opened.');
    if(content)setAll(doc,content);
    toast(who+' created '+basename(args.path)+'.');
    return {path:args.path,revision:revisionOf(doc),unsaved:doc.dirty};
  }
  if(!space.tabs.includes(args.path))throw Error('Open this file first with open_file.');
  if(tool==='save_file'){
    await saveFile(args.path);
    const doc=space.docs.get(args.path);
    toast(who+' saved '+basename(args.path)+'.');
    return {path:args.path,saved:!doc.dirty,revision:revisionOf(doc)};
  }
  const doc=space.docs.get(args.path),value=doc.text.toString(),revision=revisionOf(doc);
  if(tool==='read_open_file')return {path:args.path,revision,text:value};
  if(tool==='write_file'){
    if(args.revision!==revision)throw Error('This tab changed. Read the file again before editing.');
    const next=args.text.replace(/\r\n?/g,'\n');checkText(next);
    if(next!==value){setAll(doc,next);toast(who+' rewrote '+basename(args.path)+'.');}
    return {path:args.path,revision:revisionOf(doc),unsaved:doc.dirty};
  }
  if(tool!=='replace_text')throw Error('Unknown editor tool.');
  if(args.revision!==revision)throw Error('This tab changed. Read the file again before editing.');
  const old=args.oldText.replace(/\r\n?/g,'\n'),next=args.newText.replace(/\r\n?/g,'\n');
  const at=value.indexOf(old);
  if(at<0 || (old==='' && value!=='') || (old && value.indexOf(old,at+1)!==-1))throw Error('oldText must match exactly once. Include more surrounding text.');
  const updated=value.slice(0,at)+next+value.slice(at+old.length);
  if(updated.includes('\0') || new TextEncoder().encode(updated).length>2*1024*1024)throw Error('The result must be a UTF-8 text file of 2 MB or smaller.');
  if(old!==next){
    doc.undo.stopCapturing();
    doc.doc.transact(()=>{if(old.length)doc.text.delete(at,old.length);if(next.length)doc.text.insert(at,next);},'mcp');
    doc.undo.stopCapturing();
    toast(who+' edited '+basename(args.path)+'.');
  }
  return {path:args.path,revision:doc.bufferId+'-'+doc.editCount,unsaved:doc.dirty};
}
api.onMcpCall(({request,client,tool,args})=>{
  Promise.resolve().then(()=>mcpTool(client,tool,args))
    .then(result=>api.mcpReply(request,true,result),e=>api.mcpReply(request,false,message(e)));
});
bind('keysBtn',()=>modal('Keyboard shortcuts','keyboard',keyRows(shortcuts.length)));
bind('openBtn',()=>choose());bind('newBtn',newFile);bind('saveBtn',async()=>{await saveFile();toast('File saved.');});bind('moreBtn',fileActions);bind('refreshBtn',refresh);
window.addEventListener('keydown',e=>{
  if(!e.ctrlKey || dialog.open)return;
  const key=e.key.toLowerCase(), tasks={o:()=>choose(),p:quick,n:newFile,s:()=>e.shiftKey?saveAll():saveFile(),w:()=>space.active && closeTab(space.active)};
  if(tasks[key]){e.preventDefault();guarded(tasks[key])();}
},true);
api.recent().then(list=>{recents=list;redraw();}).catch(e=>toast(message(e)));
initIsrael();
api.onVersion(({current,latest})=>{
  $('appVersion').textContent='v'+current+(latest?' · update '+latest+' available':'');
  $('appVersion').classList.toggle('updateReady',!!latest);
  if(latest)toast('Tandem '+latest+' is available. Run update.bat next to Tandem.exe, or download it from github.com/Sakurasprojects/tandem.',12000);
});
api.onMcpAuto(results=>{
  const names={opencode:'OpenCode',codex:'Codex',claude:'Claude Code',desktop:'Claude Desktop'};
  const on=Object.keys(results).filter(id=>results[id]==='enabled').map(id=>names[id]);
  if(on.length)toast('Tandem connected itself to '+on.join(', ')+'. Restart those apps to use it. Manage in Settings.');
});


