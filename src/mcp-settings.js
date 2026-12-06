import {israelRow,bindIsrael} from './israel';
const presets={
  opencode:{label:'OpenCode',icon:'terminal'},
  codex:{label:'Codex',icon:'code'},
  claude:{label:'Claude Code',icon:'spark'},
  desktop:{label:'Claude Desktop',icon:'monitor'},
  any:{label:'Any other AI app',icon:'plug'}
};
// A message the user can paste into any AI app (CLI or desktop) so it adds Tandem to its own MCP settings.
function setupText(c){
  const json=JSON.stringify({mcpServers:{[c.name]:{command:c.command,args:c.args,env:c.env}}});
  return 'Add the Tandem code editor to your MCP servers so you can use its tools. '+
    'Edit whichever configuration file you load MCP servers from (for example your mcp.json, settings or config file), keep everything else in it unchanged, '+
    'and add a local stdio server named "'+c.name+'" with command '+JSON.stringify(c.command)+', arguments '+JSON.stringify(c.args)+
    ' and environment variable TANDEM_MCP_KEY='+c.env.TANDEM_MCP_KEY+'. '+
    'Use your own config format; in the common mcpServers format it is: '+json+' . '+
    'If your app has its own command for adding MCP servers, you may use that instead. Then tell me to restart you or reload MCP servers. '+
    'The key is private: do not share or log it.';
}
export function settingsPanel({api,modal,icon,esc,message,$}){
  let loading=0,busy=false;
  async function render(){
    const node=$('mcpRows');if(!node)return;
    const generation=++loading;
    try{
      const items=await api.mcpList();
      if(node!==$('mcpRows') || generation!==loading)return;
      node.innerHTML=items.map(row=>{
        const {id,enabled,connections,problem,registered}=row,preset=presets[id];
        const state=connections?'Connected':enabled && registered?'Configured':enabled?'Setup needs repair':'Off';
        const detail=connections?'Live editor tools are available.':id==='any'?(enabled?'Paste the setup line below into your AI app.':'Turn on, or copy the setup line below.'):enabled && registered?'Open or restart '+preset.label+' to connect.':enabled?'Restore this app’s Tandem entry.':'';
        return '<div class="mcpPreset"><span class="mcpGlyph">'+icon(preset.icon)+'</span><div class="mcpIdentity"><b>'+preset.label+'</b><small class="'+(connections?'online':'')+'">'+state+
          (detail?' · '+esc(detail):'')+'</small>'+(problem?'<small class="mcpIssue">'+esc(problem)+'</small>':'')+'</div>'+
          (enabled && !registered?'<button class="textBtn" data-repair="'+id+'">Repair</button>':'')+
          '<button class="mcpSwitch" role="switch" aria-label="'+preset.label+'" aria-checked="'+enabled+'" data-id="'+id+'"><span></span></button></div>';
      }).join('');
      for(const row of items){
        const toggle=node.querySelector('[data-id="'+row.id+'"]');
        toggle.onclick=()=>set(row.id,!row.enabled);
        const repair=node.querySelector('[data-repair="'+row.id+'"]');
        if(repair)repair.onclick=()=>set(row.id,true);
      }
      const op=items.find(r=>r.id==='opencode');
      $('ocVersion').disabled=op.enabled;
      if(op.enabled)$('ocVersion').value=op.version;
    }catch(e){if(node===$('mcpRows')){$('mcpFeedback').textContent=message(e);node.textContent='MCP settings are unavailable.';}}
  }
  async function set(id,enabled){
    if(busy)return;busy=true;
    const group=$('mcpRows'),feedback=$('mcpFeedback');
    group.inert=true;feedback.textContent='';
    try{
      await api.mcpSet(id,enabled,$('ocVersion').value);
      feedback.textContent=enabled?presets[id].label+' configured. Open it or start a fresh session.':presets[id].label+' access disabled.';
    }catch(e){feedback.textContent=message(e);}
    finally{busy=false;group.inert=false;await render();}
  }
  api.onMcpStatus(()=>{if($('dialog').open && $('mcpRows') && !busy)render();});
  return async()=>{
    modal('Settings','settings','<section class="mcpSection"><h3>'+icon('plug')+'MCP connections</h3>'+
      '<p>Enable an AI client to let it read and edit open tabs, including unsaved changes. You choose when to save.</p>'+
      '<div id="mcpRows" class="mcpRows">Loading connections…</div>'+
      '<div id="mcpFeedback" role="status" aria-live="polite"></div>'+
      '<div class="setupLine"><b>Add Tandem to any AI</b><p>Copy this line and send it to any AI app — CLI or desktop. It adds Tandem’s MCP server to its own settings by itself.</p>'+
      '<textarea id="setupText" readonly rows="3" placeholder="Press Copy setup line to create it."></textarea>'+
      '<button class="secondary" id="copySetup">'+icon('copy')+'Copy setup line</button><small>The line contains a private key for your Tandem. Only send it to your own AI apps.</small></div>'+
      '<details><summary>OpenCode compatibility</summary><label class="fields"><span>Configuration format</span><select id="ocVersion"><option value="auto">Detect automatically</option><option value="1">OpenCode 1.x</option><option value="2">OpenCode 2.x</option></select></label></details>'+
      '</section>'+israelRow());
    bindIsrael($);
    $('copySetup').onclick=async()=>{
      try{const text=setupText(await api.mcpSetup());$('setupText').value=text;await api.copy(text);
        $('copySetup').innerHTML=icon('check')+'Copied — paste it to your AI';$('mcpFeedback').textContent='';render();}
      catch(e){$('mcpFeedback').textContent=message(e);}
    };
    await render();
  };
}

