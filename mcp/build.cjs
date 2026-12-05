const {execFileSync}=require('node:child_process');
const path=require('node:path');
const esbuild=require('esbuild');
const fs=require('node:fs');
const out=path.resolve('build');
fs.mkdirSync(out,{recursive:true});
const compiler=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
execFileSync(compiler,['/nologo','/optimize+','/target:exe','/platform:anycpu','/out:'+path.join(out,'TandemMcp.exe'),path.resolve('mcp','Bridge.cs')],{stdio:'inherit'});
esbuild.buildSync({entryPoints:['mcp/service.cjs'],bundle:true,platform:'node',target:'node22',minify:true,outfile:'build/mcp-service.cjs',legalComments:'eof',
  alias:{'jsonc-parser':'jsonc-parser/lib/esm/main.js'}});

