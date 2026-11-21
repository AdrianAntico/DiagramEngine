import {build} from 'esbuild';
import {writeFile,readFile} from 'node:fs/promises';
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
source.nodes[2].ports=[{...m.defaults('Port'),id:'authored',side:'right',direction:'output',offset:.23,value_type:'records'}];
source.edges[2].EdgeParams.source_port='authored';
function restoreAttachments(result,baseline){
 const ports=new Map();
 result.nodes.forEach((node,i)=>{
  const authored=baseline.nodes[i].ports;
  assert.deepEqual(node.ports.slice(0,authored.length),authored);
  for(const p of node.ports.slice(authored.length)){
   assert.match(p.id,/^reflow-(left|right|top|bottom)(-\d+)?$/);
   assert.deepEqual(p,{...m.defaults('Port'),id:p.id,side:p.side});
   ports.set(m.key(node.id)+'/'+p.id,false);
  }
  node.ports=authored;
 });
 result.edges.forEach((edge,i)=>{
  for(const role of ['source','target']){
   const field=role+'_port',original=baseline.edges[i].EdgeParams[field],value=edge.EdgeParams[field];
   if(value!==original){
    assert.equal(original,null);
    const id=m.key(edge[role])+'/'+value;
    assert.ok(ports.has(id));
    ports.set(id,true);
    edge.EdgeParams[field]=original;
   }
  }
 });
 assert.ok([...ports.values()].every(Boolean));
 return ports.size;
}
m.validate(source);const original=structuredClone(source),proposals=[];
let automaticAttachments=0;
for(const frame of [{width:1080,height:608},{width:794,height:1123},{width:800,height:800},{width:960,height:720}]){
 const draft=await m.arrangeForSlide(source,m.solver,{...frame,reflow:true});
 assert.deepEqual(source,original);
 const restored=structuredClone(draft);
 automaticAttachments+=restoreAttachments(restored,source);
 for(const field of ['algorithm','direction','fit_groups'])restored.LayoutParams[field]=source.LayoutParams[field];
 restored.nodes.forEach((node,i)=>{for(const field of ['x','y','width','height'])node.NodeParams[field]=source.nodes[i].NodeParams[field];});
 restored.edges.forEach((edge,i)=>{for(const field of ['waypoints','label_offset_x','label_offset_y'])edge.EdgeParams[field]=structuredClone(source.edges[i].EdgeParams[field]);});
 assert.deepEqual(restored,source);
 assert.ok(Object.is(draft.metadata.zero,-0));
 proposals.push(draft);
}
assert.ok(automaticAttachments>0);
assert.equal(proposals[0].edges[0].EdgeParams.source_port,null);
assert.equal(proposals[0].edges[0].EdgeParams.target_port,null);
assert.notDeepEqual(proposals[0].nodes,proposals[1].nodes,'Different target frames must be able to produce different arrangements');
const mixed=structuredClone(source);mixed.edges[0].EdgeParams.direction='undirected';mixed.edges[1].EdgeParams.direction='bidirectional';
const mixedDraft=await m.arrangeForSlide(mixed,m.solver,{reflow:true});
assert.deepEqual(mixedDraft.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.direction]),mixed.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.direction]));
for(const options of [{width:0},{height:Infinity},{reflow:'yes'}])await assert.rejects(()=>m.arrangeForSlide(source,m.solver,options),/viewing frame/);
await assert.rejects(()=>m.arrangeForSlide(source,()=>({layout:async()=>{throw Error('DIAGRAMENGINE: Compound layout was cancelled');},dispose(){}}),{reflow:true}),/cancelled/);
assert.deepEqual(source,original);
console.log(JSON.stringify({frames:4,reflowExplicit:true,typedIds:true,metadataExact:true,sourceUnchanged:true,onlyAuthorizedGeometry:true,differentArrangements:true,mixedDirections:true,cancellation:true,invalidFramesRefuse:true}));

// Preserve the compact nested proposal while the final pass clears corridors.
const nested=m.validate(m.parseData(await readFile('tests/fixtures/publication-nested.json','utf8')));
const nestedBefore=structuredClone(nested),proposal=await m.arrangeForSlide(nested,m.solver,{width:794,height:1123,reflow:true});
const world=m.positions(proposal),context=m.routeContext(proposal);let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
const include=(x,y,w=0,h=0)=>{left=Math.min(left,x-40);top=Math.min(top,y-40);right=Math.max(right,x+w+40);bottom=Math.max(bottom,y+h+40);};
for(const node of proposal.nodes){const at=world.get(m.key(node.id));include(at.x,at.y,node.NodeParams.width,node.NodeParams.height);}
for(const edge of proposal.edges){
 const a=context.index.get(m.key(edge.source)),b=context.index.get(m.key(edge.target));
 const [,x,y,route]=m.edgePath(edge,...m.edgePorts(edge,a,world.get(m.key(a.id)),b,world.get(m.key(b.id)),proposal.LayoutParams),false,context);
 assert.equal(route.collisions,0);for(const point of route.points)include(point.x,point.y);
 if(edge.label){const size=m.labelMeasure(edge.label,edge.EdgeStyleParams.font_size);include(x+edge.EdgeParams.label_offset_x-size.width/2,y+edge.EdgeParams.label_offset_y-size.height/2,size.width,size.height);}
}
const fitted=14*Math.min(794/(right-left),1123/(bottom-top));
// Node has approximate font metrics. The packaged driver checks actual fitted text against its optional minimum.
assert.deepEqual(nested,nestedBefore);assert.equal(m.separateCaptions(proposal).remaining,0);
console.log(JSON.stringify({nodeApproximateFittedPx:fitted,sourceExact:true,clearRoutes:true}));

// Typography changes are separately explicit, reuse native fields, and never shrink.
const typography=structuredClone(nested);
typography.metadata={...typography.metadata,zero:-0,ulp:1.0000000000000002};
typography.nodes[3].NodeStyleParams.font_size=30;
const typographyBefore=structuredClone(typography);
const large=await m.arrangeForSlide(typography,m.solver,{width:794,height:1123,reflow:true,minimumFontSize:24});
const restore=structuredClone(large);
restoreAttachments(restore,typography);
for(const field of ['algorithm','direction','fit_groups','header'])restore.LayoutParams[field]=typography.LayoutParams[field];
restore.nodes.forEach((node,i)=>{
 for(const field of ['x','y','width','height'])node.NodeParams[field]=typography.nodes[i].NodeParams[field];
 assert.ok(node.NodeStyleParams.font_size>=typography.nodes[i].NodeStyleParams.font_size);
 if(node.label)assert.ok(node.NodeStyleParams.font_size>=24);
 node.NodeStyleParams.font_size=typography.nodes[i].NodeStyleParams.font_size;
});
restore.edges.forEach((edge,i)=>{
 for(const field of ['waypoints','label_offset_x','label_offset_y'])edge.EdgeParams[field]=structuredClone(typography.edges[i].EdgeParams[field]);
 if(edge.label)assert.ok(edge.EdgeStyleParams.font_size>=24);
 edge.EdgeStyleParams.font_size=typography.edges[i].EdgeStyleParams.font_size;
});
assert.deepEqual(restore,typographyBefore);assert.deepEqual(typography,typographyBefore);
assert.ok(Object.is(large.metadata.zero,-0));assert.equal(large.metadata.ulp,1.0000000000000002);
assert.equal(m.separateCaptions(large).remaining,0);
for(const minimumFontSize of [NaN,Infinity,-1,5,101,'24'])await assert.rejects(()=>m.arrangeForSlide(nested,m.solver,{reflow:true,minimumFontSize}),/font size/);
await assert.rejects(()=>m.arrangeForSlide(nested,m.solver,{minimumFontSize:24}),/requires explicit content reflow/);
console.log(JSON.stringify({explicitTypography:true,neverShrink:true,otherStylesExact:true,nativeMetadataExact:true,defaultStillProtected:true}));

// A complete reflow can resize labels and move their neighboring groups.
const nodes=[
 ["north","Ingest",0,0,{shape:"group",width:220,height:118}],
 ["south","Review",0,134,{shape:"group",width:220,height:118}],
 [1,"Monitoring payload verification and retention",24,55,{parent:"north",width:124,height:38}],
 ["1","Review",24,55,{parent:"south",width:124,height:38}],
].map(([id,label,x,y,geometry])=>{
 const node=m.newNode(id,label,x,y);
 Object.assign(node.NodeParams,geometry);
 return node;
});
const transition=m.newEdge("transition",1,"1");
transition.EdgeParams.routing="orthogonal";
const clustered=m.validate({...m.clone(nested),nodes,edges:[transition]});
const clusteredBefore=structuredClone(clustered);
const inflated=m.clone(clustered);
inflated.nodes[2].NodeStyleParams.font_size=26;
assert.throws(()=>m.fitLabels(inflated),/Fit labels would overlap/);
const typographyReflow=await m.arrangeForSlide(clustered,m.solver,{reflow:true,minimumFontSize:26});
assert.deepEqual(clustered,clusteredBefore);
assert.deepEqual(typographyReflow.edges.map(({id,source,target})=>[id,source,target]),[["transition",1,"1"]]);
assert.ok(typographyReflow.nodes[2].NodeParams.height>clustered.nodes[2].NodeParams.height);
assert.ok(typographyReflow.nodes[2].NodeParams.y+typographyReflow.nodes[2].NodeParams.height<
          typographyReflow.nodes[0].NodeParams.height);

const panels=m.validate({...m.clone(source),edges:[]});
const arrangedPanels=await m.arrangeForSlide(panels,()=>{throw Error("Independent panels can be packed directly");},
  {width:800,height:800});
assert.ok(arrangedPanels.nodes.some((n,i)=>n.NodeParams.y!==panels.nodes[i].NodeParams.y));
assert.deepEqual(arrangedPanels.edges,[]);

const independent=structuredClone(source);
independent.edges.splice(2,1);
for(const node of independent.nodes.slice(3))node.NodeParams.x+=4000;
const independentBefore=structuredClone(independent);
const packed=await m.arrangeForSlide(independent,()=>{throw Error('Packing must retain routes rather than invoke a solver');});
assert.deepEqual(independent,independentBefore);
const delta=packed.nodes.map(({NodeParams:p},i)=>[p.x-independent.nodes[i].NodeParams.x,p.y-independent.nodes[i].NodeParams.y]);
assert.deepEqual(delta.slice(0,3),Array.from({length:3},()=>delta[0]));
assert.deepEqual(delta.slice(3),Array.from({length:3},()=>delta[3]));
assert.notDeepEqual(delta[0],delta[3]);
const reconstructed=structuredClone(packed);
reconstructed.nodes.forEach((node,i)=>{node.NodeParams=independent.nodes[i].NodeParams;});
reconstructed.edges.forEach((edge,i)=>{
 const original=independent.edges[i];
 const [dx,dy]=delta[independent.nodes.findIndex(node=>node.id===edge.source)];
 assert.deepEqual(edge.EdgeParams.waypoints,original.EdgeParams.waypoints.map(([x,y])=>[x+dx,y+dy]));
 edge.EdgeParams.waypoints=original.EdgeParams.waypoints;
});
assert.deepEqual(reconstructed,independent);
console.log(JSON.stringify({independentWorkflows:true,rigidTranslations:true,pinsAndCaptionsPreserved:true}));
