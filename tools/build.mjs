import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const lock=JSON.parse(await readFile('package-lock.json','utf8')),manifest=JSON.parse(await readFile('package.json','utf8'));
if(lock.version!==manifest.version||lock.packages[''].version!==manifest.version)throw Error('Root package/lock version mismatch; run npm ci');
const result=await build({entryPoints:['js/runtime.jsx'],bundle:true,format:'iife',globalName:'DiagramEngineRuntime',target:['es2022'],minify:true,legalComments:'eof',write:false,define:{'process.env.NODE_ENV':'"production"'}});
const css=await readFile('node_modules/@xyflow/react/dist/style.css','utf8')+'\n'+await readFile('js/style.css','utf8');
let notices='DiagramEngine third-party software notices\n\n';
for(const name of ['@xyflow/react','@xyflow/system','@dagrejs/dagre','@dagrejs/graphlib','react','react-dom','scheduler','classcat','use-sync-external-store','zustand','d3-selection','d3-zoom','d3-drag','d3-dispatch','d3-interpolate','d3-color','d3-transition','d3-timer','d3-ease']){try{const pkg=JSON.parse(await readFile('node_modules/'+name+'/package.json','utf8'));if(lock.packages['node_modules/'+name]?.version!==pkg.version)throw Error('Installed/locked dependency mismatch: '+name+'; run npm ci');let license;for(const file of ['LICENSE','LICENSE.md','LICENSE.txt']){try{license=await readFile('node_modules/'+name+'/'+file,'utf8');break;}catch{}}if(!license)throw Error('Missing license '+name);notices+=name+' '+pkg.version+'\n'+license+'\n\n';}catch(e){throw e;}}
for(const dest of ['inst/assets','python/diagramengine/assets']){await mkdir(dest,{recursive:true});await writeFile(dest+'/runtime.js',result.outputFiles[0].text);await writeFile(dest+'/style.css',css);await writeFile(dest+'/schema.json',await readFile('schema.json'));await writeFile(dest+'/THIRD-PARTY-NOTICES.txt',notices);}
console.log('Built paired runtime, stylesheet, schema and third-party notices.');
