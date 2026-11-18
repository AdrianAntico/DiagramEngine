import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const compiled=await build({stdin:{contents:"export * from './js/model.js';export {arrangeForSlide} from './js/slide-layout.js';import ELK from 'elkjs/lib/elk.bundled.js';export const solver=()=>new ELK();",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const path=join(tmpdir(),'diagramengine-slide-frames-'+process.pid+'.mjs');await writeFile(path,compiled.outputFiles[0].text);
const m=await import(pathToFileURL(path));
const ids=[1,'1','step2','step3','step4','step5'];
const source={format:'DiagramEngine',version:6,id:'frame-case',title:'Prepared publication process',
 nodes:ids.map((id,i)=>m.newNode(id,'Prepared step '+i,i*350,100)),
 edges:ids.slice(1).map((id,i)=>{const edge=m.newEdge('edge'+i,ids[i],id);edge.label='Supplied reference '+i;edge.EdgeParams.routing='orthogonal';return edge;}),
 metadata:{zero:-0,ulp:1.0000000000000002},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))};
source.edges[0].EdgeParams.waypoints=[[220,600],[400,600]];
source.edges[0].EdgeParams.label_offset_y=35;
m.validate(source);const original=structuredClone(source),proposals=[];
for(const frame of [{width:1080,height:608},{width:794,height:1123},{width:800,height:800},{width:960,height:720}]){
 const draft=await m.arrangeForSlide(source,m.solver,{...frame,reflow:true});
 assert.deepEqual(source,original);
 const restored=structuredClone(draft);
 restored.LayoutParams=structuredClone(source.LayoutParams);
 restored.nodes.forEach((node,i)=>{for(const field of ['x','y','width','height'])node.NodeParams[field]=source.nodes[i].NodeParams[field];});
 restored.edges.forEach((edge,i)=>{for(const field of ['waypoints','label_offset_x','label_offset_y'])edge.EdgeParams[field]=structuredClone(source.edges[i].EdgeParams[field]);});
 assert.deepEqual(restored,source);
 assert.ok(Object.is(draft.metadata.zero,-0));
 proposals.push(draft);
}
assert.notDeepEqual(proposals[0].nodes,proposals[1].nodes,'Different target frames must be able to produce different arrangements');
const mixed=structuredClone(source);mixed.edges[0].EdgeParams.direction='undirected';mixed.edges[1].EdgeParams.direction='bidirectional';
const mixedDraft=await m.arrangeForSlide(mixed,m.solver,{reflow:true});
assert.deepEqual(mixedDraft.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.direction]),mixed.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.direction]));
for(const options of [{width:0},{height:Infinity},{reflow:'yes'}])await assert.rejects(()=>m.arrangeForSlide(source,m.solver,options),/viewing frame/);
await assert.rejects(()=>m.arrangeForSlide(source,()=>({layout:async()=>{throw Error('DIAGRAMENGINE: Compound layout was cancelled');},dispose(){}}),{reflow:true}),/cancelled/);
assert.deepEqual(source,original);
console.log(JSON.stringify({frames:4,reflowExplicit:true,typedIds:true,metadataExact:true,sourceUnchanged:true,onlyAuthorizedGeometry:true,differentArrangements:true,mixedDirections:true,cancellation:true,invalidFramesRefuse:true}));
