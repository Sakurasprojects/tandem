import {israelRow,bindIsrael} from './israel';
const presets={
  opencode:{label:'OpenCode',icon:'terminal'},
  codex:{label:'Codex',icon:'code'},
  claude:{label:'Claude Code',icon:'spark'},
  desktop:{label:'Claude Desktop',icon:'monitor'}
};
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
        const detail=connections?'Live editor tools are available.':enabled && registered?'Open or restart '+preset.label+' to connect.':enabled?'Restore this app’s Tandem entry.':'';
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
      '<details><summary>OpenCode compatibility</summary><label class="fields"><span>Configuration format</span><select id="ocVersion"><option value="auto">Detect automatically</option><option value="1">OpenCode 1.x</option><option value="2">OpenCode 2.x</option></select></label></details>'+
      '</section>'+israelRow());
    bindIsrael($);
    await render();
  };
}

