// Bounded geometry experiment; browser and human quality require separate evidence.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const [corpus,baselineModule,output]=process.argv.slice(2);
if(!corpus||!baselineModule||!output)throw Error('Use CORPUS_DIRECTORY BASELINE_MODEL_MODULE NEW_OUTPUT_JSON');
const compiled=await build({stdin:{contents:"export {separateCaptions} from './js/model.js';export {captionReview} from './js/caption-review.js';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const module=resolve(output+'.mjs');await writeFile(module,compiled.outputFiles[0].text,{flag:'wx'});
const current=await import(pathToFileURL(module)),before=await import(pathToFileURL(resolve(baselineModule)));
const results=[];
for(const folder of await readdir(corpus,{withFileTypes:true})){
 if(!folder.isDirectory())continue;
 const source=JSON.parse(await readFile(join(corpus,folder.name,'diagram.json'),'utf8'));
 const original=structuredClone(source),runs=[];
 for(const [name,model]of [['baseline',before],['candidate',current]]){
  const start=performance.now(),result=model.separateCaptions(source),ms=performance.now()-start;
  assert.deepEqual(source,original);assert.deepEqual(result.document.nodes,source.nodes);
  assert.deepEqual(result.document.metadata,source.metadata);
  const delta=result.document.edges.map((edge,i)=>{
   const old=source.edges[i],next=structuredClone(edge);
   next.EdgeParams.label_offset_x=old.EdgeParams.label_offset_x;next.EdgeParams.label_offset_y=old.EdgeParams.label_offset_y;
   assert.deepEqual(next,old);
   return Math.hypot(edge.EdgeParams.label_offset_x-old.EdgeParams.label_offset_x,edge.EdgeParams.label_offset_y-old.EdgeParams.label_offset_y);
  });
  const review=current.captionReview(result.document);
  runs.push({name,moved:result.moved,remaining:result.remaining,conflictingCaptions:review.problems.length,reviewComplete:review.complete,totalDisplacement:delta.reduce((a,b)=>a+b,0),maxDisplacement:Math.max(0,...delta),milliseconds:ms});
 }
 results.push({case:folder.name,nodes:source.nodes.length,edges:source.edges.length,initialConflicts:current.captionReview(source).problems.length,runs});
}
await writeFile(output,JSON.stringify({scope:'One serial geometry sample per frozen case, estimated text footprints. Not browser/human performance.',results},null,2),{flag:'wx'});
console.log(JSON.stringify(results.map(({case:name,initialConflicts,runs})=>({name,initialConflicts,runs}))));
