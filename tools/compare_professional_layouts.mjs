// Execute the existing layout engines on frozen inputs, without changing the source diagrams.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {instance,graphvizVersion} from '@viz-js/viz';

const [corpus,output]=process.argv.slice(2);
if(!corpus||!output)throw Error('Use FROZEN_CORPUS NEW_EXTERNAL_RESULT_JSON');
const bundle=await build({stdin:{contents:"export {arrangeGraph} from './js/layout.js';import ELK from 'elkjs/lib/elk.bundled.js';export const solver=()=>new ELK();",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const module=resolve(output+'.mjs');await writeFile(module,bundle.outputFiles[0].text,{flag:'wx'});
const {arrangeGraph,solver}=await import(pathToFileURL(module)),viz=await instance(),rows=[];
const summary=values=>{const sorted=[...values].sort((a,b)=>a-b);return {samples:values,median:sorted[Math.floor(sorted.length/2)],p95:sorted[Math.ceil(sorted.length*.95)-1],worst:sorted.at(-1)};};
for(const folder of await readdir(corpus,{withFileTypes:true})){
 if(!folder.isDirectory())continue;
 const directory=join(corpus,folder.name),bytes=await readFile(join(directory,'diagram.json'));
 const native=JSON.parse(bytes),original=structuredClone(native),dot=await readFile(join(directory,'comparison.dot'),'utf8');
 const models={},measurements={};
 for(const engine of ['dagre','elk-layered']){
  const input=structuredClone(native);input.LayoutParams.algorithm=engine;
  models[engine]=await arrangeGraph(input,null,[],solver);
  const samples=[];
  for(let i=0;i<7;i++){const start=performance.now();await arrangeGraph(input,null,[],solver);samples.push(performance.now()-start);}
  measurements[engine]=summary(samples);
  assert.deepEqual(native,original);
  assert.deepEqual(models[engine].metadata,native.metadata);
  assert.deepEqual(models[engine].edges.map(e=>[e.id,e.source,e.target]),native.edges.map(e=>[e.id,e.source,e.target]));
 }
 const options={engine:'dot'},graph=viz.renderJSON(dot,options),samples=[];
 for(let i=0;i<7;i++){const start=performance.now();viz.renderJSON(dot,options);samples.push(performance.now()-start);}
 measurements.graphvizDot=summary(samples);
 const svg=viz.renderString(dot,{...options,format:'svg'});
 await writeFile(join(directory,'graphviz.svg'),svg,{flag:'wx'});
 await writeFile(join(directory,'graphviz.json'),JSON.stringify(graph,null,2),{flag:'wx'});
 const sourceNodes=native.nodes.filter(n=>n.NodeParams.shape!=='group');
 const vertices=(graph.objects??[]).filter(n=>!n.name.startsWith('cluster_'));
 assert.equal(vertices.length,sourceNodes.length);assert.equal(graph.edges.length,native.edges.length);
 assert.equal((graph.objects??[]).length-vertices.length,native.nodes.length-sourceNodes.length);
 rows.push({case:folder.name,sourceSha256:createHash('sha256').update(bytes).digest('hex'),vertices:vertices.length,groups:native.nodes.length-sourceNodes.length,connections:graph.edges.length,measurements});
}
await writeFile(output,JSON.stringify({graphvizVersion,scope:'Seven warm serial samples per engine after one warm-up. Native engines return validated DiagramEngine models; Graphviz parses DOT and returns Graphviz JSON. Different return contracts: no direct speed or productivity ranking.',rows},null,2),{flag:'wx'});
console.log(JSON.stringify(rows.map(({case:name,measurements})=>({name,medianMs:Object.fromEntries(Object.entries(measurements).map(([k,v])=>[k,v.median]))}))));
