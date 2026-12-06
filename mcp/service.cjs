const net=require('node:net');
const path=require('node:path');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const {Server}=require('@modelcontextprotocol/sdk/server/index.js');
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js');
const {ListToolsRequestSchema,CallToolRequestSchema}=require('@modelcontextprotocol/sdk/types.js');
const {target,change,ids,atomic,readOptional}=require('./config.cjs');
const text={type:'string'};
const schema=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const toolList=[
  {name:'list_open_files',description:'List open tabs in the current Tandem workspace, including the active file and unsaved state.',inputSchema:schema({},[]),annotations:{readOnlyHint:true}},
  {name:'read_open_file',description:'Read the current text and revision of an open tab, including unsaved edits from collaborators.',inputSchema:schema({path:text},['path']),annotations:{readOnlyHint:true}},
  {name:'replace_text',description:'Replace one exact, unique piece of text in an open tab. Supply the revision from read_open_file. Empty oldText is allowed for an empty document. Edits are undoable and the user saves the file.',
    inputSchema:schema({path:text,revision:text,oldText:text,newText:text},['path','revision','oldText','newText']),annotations:{readOnlyHint:false,openWorldHint:false}},
  {name:'list_project_files',description:'List text files in the open Tandem project (or the shared files in a live session). Optional query filters by a case-insensitive substring of the path. Returns at most 2000 paths.',
    inputSchema:schema({query:text},[]),annotations:{readOnlyHint:true}},
  {name:'open_file',description:'Open a project file as a tab in Tandem so it can be read and edited. Returns its text and revision.',
    inputSchema:schema({path:text},['path']),annotations:{readOnlyHint:false,openWorldHint:false}},
  {name:'create_file',description:'Create a new text file in the open project (folders in the path must already exist), open it as a tab, and optionally fill it with text. In a live session as guest, the host is asked once to allow file changes.',
    inputSchema:schema({path:text,text},['path']),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},
  {name:'write_file',description:'Replace the entire text of an open tab. Supply the revision from read_open_file or open_file. Undoable; the change stays unsaved until save_file or the user saves.',
    inputSchema:schema({path:text,revision:text,text},['path','revision','text']),annotations:{readOnlyHint:false,openWorldHint:false}},
  {name:'save_file',description:'Save an open tab to disk. As a session guest, the file is saved on the host computer after the host allows file changes once per session.',
    inputSchema:schema({path:text},['path']),annotations:{readOnlyHint:false,openWorldHint:false}}
];
const keygen=()=>crypto.randomBytes(32).toString('hex');
// 'any' is a manual connection: the user pastes a setup line into any AI app, which adds Tandem itself.
const allIds=[...ids,'any'];
const manual=id=>id==='any';
class McpService{
  constructor({profile,bridgeFile,callEditor,onStatus}){
    this.profile=profile;this.bridgeFile=bridgeFile;this.callEditor=callEditor;this.onStatus=onStatus;
    this.pipeName='tandem-editor-'+crypto.createHash('sha256').update(path.resolve(profile).toLowerCase()).digest('hex').slice(0,32);
    this.stateFile=path.join(profile,'mcp-connections.json');
    this.records={};this.connections=new Map();this.queue=Promise.resolve();this.listener=null;
  }
  async start(){
    if(this.listener?.listening)return;
    const listener=net.createServer(socket=>this.authenticate(socket));
    await new Promise((resolve,reject)=>{
      listener.once('error',reject);listener.listen('\\\\.\\pipe\\'+this.pipeName,()=>{listener.off('error',reject);resolve();});
    }).catch(()=>{throw Error('Another Tandem window is using these MCP connections. Open its Settings, or close it and try again.');});
    try{
      const data=await readOptional(this.stateFile);
      const loaded=data===null?{}:JSON.parse(data);
      for(const id of allIds){const r=loaded[id];if(r && r.id===id && typeof r.key==='string' && (manual(id) || (typeof r.file==='string' && path.isAbsolute(r.file))))this.records[id]=r;}
      this.listener=listener;
    }catch{listener.close();throw Error('Tandem could not load its saved MCP settings.');}
    listener.on('error',()=>{});
  }
  async helper(){
    const data=await fs.readFile(this.bridgeFile);
    const digest=crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
    const destination=path.join(this.profile,'mcp','TandemMcp-'+digest+'.exe');
    const tools=path.join(this.profile,'mcp','tandem-tools.json'),list=JSON.stringify(toolList);
    if(await readOptional(tools)!==list)await atomic(tools,list);
    try{if((await fs.readFile(destination)).equals(data))return destination;}catch(e){if(e.code!=='ENOENT')throw e;}
    await atomic(destination,data);
    return destination;
  }
  persist(){return atomic(this.stateFile,JSON.stringify(this.records));}
  exclusive(fn){
    const run=this.queue.then(fn);this.queue=run.catch(()=>{});return run;
  }
  list(){return this.exclusive(async()=>{
    await this.start();
    const out=[];
    for(const id of allIds){
      const record=this.records[id];let registered=false,problem='';
      if(record && manual(id))registered=true;
      else if(record){try{registered=await change(record,this.pipeName,true,true);}catch(e){problem=e.message;}}
      out.push({id,enabled:!!record?.enabled,registered,problem,connections:[...this.connections.values()].filter(c=>c.id===id && c.initialized).length,
        version:record?.format==='oc2'?'2':record?.format==='oc1'?'1':'auto'});
    }
    return out;
  });}
  set(id,enabled,version){
    return this.exclusive(async()=>{
      if(!allIds.includes(id)||typeof enabled!=='boolean'||!['auto','1','2'].includes(version||'auto'))throw Error('Unknown MCP preset.');
      await this.start();let r=this.records[id];
      if(manual(id)){
        if(enabled){this.records[id]={id,format:'manual',key:r?.key||keygen(),helper:await this.helper(),enabled:true};}
        else if(r){delete this.records[id];for(const [socket,client] of this.connections)if(client.id===id)socket.destroy();}
        await this.persist();return;
      }
      if(enabled){
        if(!r){
          r={id,...await target(id,process.env,undefined,version),key:keygen(),helper:await this.helper(),enabled:false};
          // Check for a name collision before taking ownership of this preset.
          await change(r,this.pipeName,true,true);
          this.records[id]=r;
          try{await this.persist();}catch(e){delete this.records[id];throw e;}
        }else await this.helper();
        await change(r,this.pipeName,true);
        const prior=r.enabled;r.enabled=true;
        try{await this.persist();}catch(e){r.enabled=prior;throw e;}
      }else if(r){
        const prior=r.enabled;r.enabled=false;
        try{await this.persist();}catch(e){r.enabled=prior;throw e;}
        for(const [socket,client] of this.connections)if(client.id===id)socket.destroy();
        let problem;
        try{await change(r,this.pipeName,false);}catch(e){problem=e;}
        if(!problem){delete this.records[id];await this.persist();}
        if(problem)throw Error('Access revoked. '+problem.message);
      }
    });
  }
  // A new Tandem build can ship a new bridge (its file name carries a content hash).
  // Point every enabled client at the current bridge; clients pick it up on their next start.
  refresh(){
    return this.exclusive(async()=>{
      await this.start();
      const helper=await this.helper();let changed=false;
      for(const id of allIds){
        const r=this.records[id];
        if(!r?.enabled || r.helper===helper)continue;
        if(manual(id)){r.helper=helper;changed=true;continue;}
        try{await change(r,this.pipeName,false);}catch{}
        const next={...r,helper};
        try{await change(next,this.pipeName,true);this.records[id]=next;changed=true;}catch{}
      }
      if(changed)await this.persist();
      return changed;
    });
  }
  setup(){
    return this.exclusive(async()=>{
      await this.start();
      let r=this.records.any;
      const helper=await this.helper();
      if(!r?.enabled){r={id:'any',format:'manual',key:r?.key||keygen(),helper,enabled:true};this.records.any=r;await this.persist();}
      else if(r.helper!==helper){r.helper=helper;await this.persist();}
      return {name:'tandem_editor',command:r.helper,args:[this.pipeName,'any'],env:{TANDEM_MCP_KEY:r.key}};
    });
  }
  authenticate(socket){
    socket.on('error',()=>{});socket.setTimeout(5000,()=>socket.destroy());
    let partial='';
    const header=chunk=>{
      const newline=chunk.indexOf(10);
      partial+=chunk.subarray(0,newline<0?chunk.length:newline).toString('ascii');
      if(partial.length>128){socket.destroy();return;}
      if(newline<0)return;
      socket.off('data',header);socket.pause();
      const [id,key]=partial.split(' '),r=allIds.includes(id)?this.records[id]:null;
      if(!r?.enabled || typeof key!=='string' || key.length!==r.key.length || !crypto.timingSafeEqual(Buffer.from(key,'ascii'),Buffer.from(r.key,'ascii'))){socket.destroy();return;}
      socket.setTimeout(0);
      if(newline<chunk.length-1)socket.unshift(chunk.subarray(newline+1));
      this.attach(socket,id).catch(()=>socket.destroy());
    };
    socket.on('data',header);
  }
  async attach(socket,id){
    const server=new Server({name:'tandem-editor',version:'1.6.0'},{capabilities:{tools:{}},instructions:'Use Tandem tools to work in the live editor. Find files with list_project_files, open them with open_file, and read a tab before editing it. Prefer replace_text for small edits and write_file for full rewrites. Edits stay unsaved until save_file or the user saves.'});
    const client={id,initialized:false};this.connections.set(socket,client);
    server.oninitialized=()=>{client.initialized=true;this.onStatus();};
    server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:toolList}));
    server.setRequestHandler(CallToolRequestSchema,async req=>{
      try{
        if(!this.records[id]?.enabled || socket.destroyed)throw Error('Connection disabled.');
        const tool=toolList.find(t=>t.name===req.params.name),args=req.params.arguments||{};
        if(!tool || !tool.inputSchema.required.every(k=>typeof args[k]==='string') || Object.entries(args).some(([k,v])=>!Object.hasOwn(tool.inputSchema.properties,k)||typeof v!=='string'))throw Error('Invalid Tandem tool or arguments.');
        const value=await this.callEditor(id,tool.name,args);
        return {content:[{type:'text',text:JSON.stringify(value)}]};
      }catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}
    });
    const transport=new StdioServerTransport(socket,socket,{maxBufferSize:12*1024*1024});
    socket.once('close',()=>{this.connections.delete(socket);server.close().catch(()=>{});this.onStatus();});
    await server.connect(transport);
    socket.write(Buffer.from([6]));socket.resume();
  }
  stop(){for(const socket of this.connections.keys())socket.destroy();this.listener?.close();}
}
module.exports={McpService};

