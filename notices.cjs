const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
  const builds=await Promise.all([['src/editor.js','browser'],['mcp/service.cjs','node']].map(([entry,platform])=>require('esbuild').build({entryPoints:[entry],platform,bundle:true,metafile:true,write:false})));
  const names=new Set(['@fontsource/dm-sans','@fontsource/ibm-plex-mono']);
  for(const {metafile} of builds)for(const name of Object.keys(metafile.inputs)){const m=name.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);if(m)names.add(m[1]);}
  const notices=[];
  for(const name of [...names].sort()){
    const root=path.join('node_modules',name);
    const files=(await fs.readdir(root)).filter(f=>/^(licen[sc]e|copying)(\.|$)/i.test(f));
    if(!files.length)throw Error('Missing license for '+name);
    for(const f of files)notices.push(name+'\n\n'+await fs.readFile(path.join(root,f),'utf8'));
  }
  await fs.writeFile('ui/THIRD-PARTY-NOTICES.txt',notices.join('\n\n-----------------\n\n'));
})();

