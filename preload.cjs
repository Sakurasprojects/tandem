const {contextBridge,ipcRenderer} = require('electron');
const api = {};
for (const name of ['recent','choose','reopen','list','read','save','create','copy','paste','saveCopy','confirm','status','mcpList','mcpSet','mcpSetup','mcpReply'])
  api[name] = (...args) => ipcRenderer.invoke('tandem:'+name,...args);
api.onMcpCall=fn=>ipcRenderer.on('tandem:mcp-call',(_e,payload)=>fn(payload));
api.onVersion=fn=>ipcRenderer.on('tandem:version',(_e,info)=>fn(info));
api.onMcpAuto=fn=>ipcRenderer.on('tandem:mcp-auto',(_e,results)=>fn(results));
api.onMcpStatus=fn=>ipcRenderer.on('tandem:mcp-status',()=>fn());
contextBridge.exposeInMainWorld('tandem',api);

