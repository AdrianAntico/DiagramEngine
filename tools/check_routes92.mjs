import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const [baseline,input,output]=process.argv.slice(2).map(value=>path.resolve(value));
await mkdir(output,{recursive:true});
async function load(root,name){
 const result=await build({stdin:{contents:"export * from './js/model.js';",resolveDir:root},bundle:true,platform:'node',format:'esm',write:false});
 const file=path.join(output,name+'.mjs');
 await writeFile(file,result.outputFiles[0].text);
 return import(pathToFileURL(file).href);
}
const original=await load(baseline,'baseline'),current=await load(process.cwd(),'candidate');
const raw=await readFile(input,'utf8'),doc=current.parseSnapshot(raw);
const edges=process.argv[5]==='--all'?doc.edges:doc.edges.filter((_,i)=>i<64||i%97===0);
const paths=(model,d,context)=>{
 const world=model.positions(d);
 return edges.map(edge=>{
  const a=model.key(edge.source),b=model.key(edge.target);
  return model.edgePath(edge,model.port(context.index.get(a),world.get(a),edge.EdgeParams.source_port,'source',d.LayoutParams.direction),
    model.port(context.index.get(b),world.get(b),edge.EdgeParams.target_port,'target',d.LayoutParams.direction),a===b,context);
 });
};
const before=current.routeContext(doc);
assert.deepEqual(paths(current,doc,before),paths(original,doc,original.routeContext(doc)));
const first=doc.nodes.find(n=>n.NodeParams.shape==='group')??doc.nodes[0];
const after=current.moveOwnedNodes(doc,new Map([[current.key(first.id),{x:first.NodeParams.x+160,y:first.NodeParams.y+110}]]));
const next=current.routeContext(after,before),reused=next.cache.size;
assert(reused>0&&reused<edges.length);
const expected=paths(original,after,original.routeContext(after));
assert.deepEqual(paths(current,after,next),expected);
assert.deepEqual(paths(current,after,current.routeContext(after)),expected);
await writeFile(path.join(output,'ROUTE-PARITY.json'),JSON.stringify({edges:edges.length,reused,exactBeforeAndAfter:true,moved:first.id},null,2));
console.log(JSON.stringify({edges:edges.length,reused,exactBeforeAndAfter:true,moved:first.id}));
