import {build} from 'esbuild';
import {reactFlowFit} from './react-flow-fit.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const lock=JSON.parse(await readFile('package-lock.json','utf8')),manifest=JSON.parse(await readFile('package.json','utf8'));
if(lock.version!==manifest.version||lock.packages[''].version!==manifest.version)throw Error('Root package/lock version mismatch; run npm ci');
const workerPlugin={name:'diagramengine-elk-worker',setup(b){b.onResolve({filter:/^elk-worker-source$/},()=>({path:'elk-worker-source',namespace:'diagramengine'}));b.onLoad({filter:/.*/,namespace:'diagramengine'},async()=>({contents:'export default '+JSON.stringify(await readFile('node_modules/elkjs/lib/elk-worker.min.js','utf8')),loader:'js'}));}};
const result=await build({plugins:[workerPlugin,reactFlowFit],entryPoints:['js/runtime.jsx'],bundle:true,format:'iife',globalName:'DiagramEngineRuntime',target:['es2022'],minify:true,legalComments:'eof',write:false,define:{'process.env.NODE_ENV':'"production"'}});
const kernel=await build({entryPoints:['js/kernel.js'],bundle:true,platform:'node',format:'esm',target:['node18'],minify:true,legalComments:'eof',write:false});
const css=(await Promise.all(['node_modules/@xyflow/react/dist/style.css','js/style.css','js/motion-editor.css']
 .map(path=>readFile(path,'utf8')))).join('\n');
let notices='DiagramEngine third-party software notices\n\n';
for(const name of ['@dagrejs/graphlib-dot','@dagrejs/graphlib-dot/node_modules/@dagrejs/graphlib','fast-xml-parser','fflate','fast-xml-builder','@nodable/entities','is-unsafe','path-expression-matcher','strnum','anynum','xml-naming','elkjs','@xyflow/react','@xyflow/system','@dagrejs/dagre','@dagrejs/graphlib','react','react-dom','scheduler','classcat','use-sync-external-store','zustand','d3-selection','d3-zoom','d3-drag','d3-dispatch','d3-interpolate','d3-color','d3-transition','d3-timer','d3-ease']){try{const pkg=JSON.parse(await readFile('node_modules/'+name+'/package.json','utf8'));if(lock.packages['node_modules/'+name]?.version!==pkg.version)throw Error('Installed/locked dependency mismatch: '+name+'; run npm ci');let license;for(const file of ['LICENSE','LICENSE.md','LICENSE.txt']){try{license=await readFile('node_modules/'+name+'/'+file,'utf8');break;}catch{}}if(!license&&name==='@nodable/entities')license=await readFile('tools/licenses/nodable-val-parsers-LICENSE.txt','utf8');if(!license)throw Error('Missing license '+name);notices+=name+' '+pkg.version+'\n'+license+'\n\n';}catch(e){throw e;}}
const sceneRuntime=(await Promise.all(['r1.js','r2.js','r3.js','r4.js','r5.js'].map(name=>readFile('js/scene3d/runtime/'+name,'utf8')))).join('\n');
const sceneCss=await readFile('js/scene3d/runtime/style.css','utf8');
const sceneShell=await readFile('js/scene3d/runtime/shell.html','utf8');
const sceneSchema=await readFile('scene3d.schema.json','utf8');
for(const dest of ['inst/assets','python/diagramengine/assets']){await mkdir(dest,{recursive:true});await writeFile(dest+'/runtime.js',result.outputFiles[0].text);await writeFile(dest+'/kernel.mjs',kernel.outputFiles[0].text);await writeFile(dest+'/style.css',css);await writeFile(dest+'/schema.json',await readFile('schema.json'));await writeFile(dest+'/THIRD-PARTY-NOTICES.txt',notices);await writeFile(dest+'/scene3d-runtime.js',sceneRuntime);await writeFile(dest+'/scene3d.css',sceneCss);await writeFile(dest+'/scene3d-shell.html',sceneShell);await writeFile(dest+'/scene3d.schema.json',sceneSchema);}
console.log('Built paired runtime, stylesheet, schema, scene3d assets and third-party notices.');
