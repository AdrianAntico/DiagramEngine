// Bounded native-model corpus verification. Rendering is qualified separately.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,readdir,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Use EXISTING_NATIVE_CORPUS NEW_EXTERNAL_OUTPUT');
await mkdir(output); // Refuse overwriting earlier evidence.
const folder=await mkdtemp(join(tmpdir(),'de-publication-model-'));
const bundle=await build({stdin:{contents:"export * from './js/model.js';export {arrangeForSlide} from './js/slide-layout.js';import ELK from 'elkjs/lib/elk.bundled.js';export const solver=()=>new ELK();",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const moduleFile=join(folder,'model.mjs');await writeFile(moduleFile,bundle.outputFiles[0].text);
const m=await import(pathToFileURL(moduleFile)),results=[];
for(const entry of await readdir(input,{withFileTypes:true})){
 if(!entry.isDirectory())continue;
 const source=m.parseData(await readFile(join(input,entry.name,'diagram.json'),'utf8'));
 const original=structuredClone(source);
 for(const [name,frame] of Object.entries({wide:{width:1080,height:608},portrait:{width:794,height:1123}})){
  const started=performance.now();let draft,error;
  try{draft=await m.arrangeForSlide(source,m.solver,{...frame,reflow:true});}
  catch(e){error=e.message;}
  assert.deepEqual(source,original,'Proposal must not alter its source');
  if(draft){
   const restored=structuredClone(draft);for(const key of ['algorithm','direction','fit_groups'])restored.LayoutParams[key]=source.LayoutParams[key];
   restored.nodes.forEach((node,i)=>{for(const key of ['x','y','width','height'])node.NodeParams[key]=source.nodes[i].NodeParams[key];});
   restored.edges.forEach((edge,i)=>{for(const key of ['waypoints','label_offset_x','label_offset_y'])edge.EdgeParams[key]=structuredClone(source.edges[i].EdgeParams[key]);});
   assert.deepEqual(restored,source,'Only explicitly authorized layout geometry may differ');
   m.validate(draft);
   const world=m.positions(draft),context=m.routeContext(draft);
   for(const edge of draft.edges){
    const a=context.index.get(m.key(edge.source)),b=context.index.get(m.key(edge.target));
    const ports=m.edgePorts(edge,a,world.get(m.key(a.id)),b,world.get(m.key(b.id)),draft.LayoutParams);
    assert.equal(m.edgePath(edge,...ports,false,context)[3]?.collisions,0);
   }
   await writeFile(join(output,entry.name+'-'+name+'.json'),m.stringifyData(draft));
  }
  results.push({case:entry.name,frame:name,proposal:!!draft,refusal:error??null,modelElapsedMs:performance.now()-started,nodes:source.nodes.length,edges:source.edges.length,sourceExact:true,authorizedGeometryOnly:!!draft});
 }
}
await writeFile(join(output,'results.json'),JSON.stringify({input:resolve(input),results},null,2));
console.log(JSON.stringify(results));
