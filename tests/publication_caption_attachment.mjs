import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const compiled=await build({stdin:{contents:"export * from './js/model';export * from './js/caption-review';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-caption-attach-')),file=join(temp,'model.mjs');
await writeFile(file,compiled.outputFiles[0].text);const m=await import(pathToFileURL(file));await rm(temp,{recursive:true});
const nodes=[m.newNode(1,'Prepare',0,0),m.newNode('1','Publish',650,0),m.newNode('a','Collect',0,250),m.newNode('b','Retain',650,250)];
const edges=[m.newEdge(1,1,'1'),m.newEdge('1','a','b')];
for(const e of edges){e.EdgeParams.routing='orthogonal';e.label='Prepared observations';}
edges[0].EdgeParams.label_offset_y=130;
const d=m.validate({format:'DiagramEngine',version:6,id:'caption-association',title:'Publication',nodes,edges,metadata:{zero:-0},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))});
const original=m.clone(d),before=m.captionGeometry(d).captions;
assert.equal(m.separateCaptions(d).moved,0,'Ordinary separation keeps a clear authored caption');
const result=m.separateCaptions(d,null,{attachToRoute:true});
assert.equal(result.remaining,0);assert.equal(result.moved,1);
const after=m.captionGeometry(result.document).captions;
assert.ok(Math.abs(after[0].y-before[0].y)>100,'The isolated caption returns to the owning connector');
assert.deepEqual(after[1],before[1],'A caption already on its own wire stays put');
assert.deepEqual(m.captionReview(result.document).problems,[]);
assert.deepEqual(result.document.nodes,d.nodes);assert.deepEqual(result.document.edges[1],d.edges[1]);
assert.deepEqual(d,original);assert.ok(Object.is(result.document.metadata.zero,-0));
assert.equal(m.separateCaptions(result.document,null,{attachToRoute:true}).moved,0);
console.log('Detached label returned to connector; clear authored default, unaffected label, identities and numeric metadata preserved');

// The short line has just one clear horizontal slot. The label on a longer
// parallel wire already occupies it, but can slide along that wire.
const packed=m.clone(original);
const locations=[[0,0],[260,0],[-380,30],[640,30]];
packed.nodes.forEach((node,i)=>Object.assign(node.NodeParams,{x:locations[i][0],y:locations[i][1],width:120,height:36}));
const footprints=new Map(packed.edges.map(e=>[m.key(e.id),{width:112,height:28}]));
const frame={left:-250,right:650,top:0,bottom:220};
assert.deepEqual(m.captionReview(packed,{footprints}).problems,[]);
const pinnedNeighbor=m.separateCaptions(packed,[1],{footprints,routeFrame:frame});
assert.deepEqual(pinnedNeighbor.document,packed,'The short wire has no clear slot while its neighbor is pinned');
const joint=m.separateCaptions(packed,null,{footprints,routeFrame:frame});
assert.equal(joint.moved,2);
assert.equal(joint.document.edges[0].EdgeParams.label_offset_y,0);
assert.equal(joint.document.edges[1].EdgeParams.label_offset_y,0);
assert.notEqual(joint.document.edges[1].EdgeParams.label_offset_x,0,'Make room by sliding the already attached neighbor');
assert.deepEqual(m.captionReview(joint.document,{footprints}).problems,[]);
assert.deepEqual(joint.document.nodes,packed.nodes);
assert.deepEqual(joint.document.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.waypoints]),packed.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.waypoints]));
const jointCaptions=m.captionGeometry(joint.document,footprints).captions;
function routePoints(document){
 const {world,index}=m.captionGeometry(document,footprints),context=m.routeContext(document);
 return document.edges.map(edge=>{
  const source=index.get(m.key(edge.source)),target=index.get(m.key(edge.target));
  const ports=m.edgePorts(edge,source,world.get(m.key(source.id)),target,world.get(m.key(target.id)),document.LayoutParams);
  return m.edgePath(edge,...ports,false,context)[3].points;
 });
}
const routes=routePoints(joint.document);
assert.deepEqual(routes,routePoints(packed));
const [owningWire,adjacentWire]=routes;
assert.equal(m.routeCaptionGap(jointCaptions[0],adjacentWire),16,'Centering the plate also makes it easier to distinguish the neighboring wire');
assert.equal(m.separateCaptions(joint.document,null,{footprints,routeFrame:frame}).moved,0);
assert.ok(Object.is(joint.document.metadata.zero,-0));assert.equal(packed.edges[0].EdgeParams.label_offset_y,130);
console.log('Two competing labels clear both wires simultaneously with identical routes and signed zero');

const clippedFrame={...frame,top:10};
const clipped=m.separateCaptions(packed,null,{footprints,routeFrame:clippedFrame});
const clippedCaption=m.captionGeometry(clipped.document,footprints).captions[0];
assert.equal(clipped.moved,2);
assert.equal(clippedCaption.y,clippedFrame.top,'Use the available off-center placement when centering would clip');
assert.equal(m.routeCaptionGap(clippedCaption,owningWire),0);
assert.deepEqual(m.captionReview(clipped.document,{footprints}).problems,[]);
console.log('Frame boundary permits the nearest attached off-center plate when a centered plate would clip');

// A caption can cover its own direction marker even with no other wire nearby.
const short=m.clone(original);
short.nodes=short.nodes.slice(0,2);
short.edges=short.edges.slice(0,1);
short.edges[0].label='42';
short.edges[0].EdgeParams.label_offset_y=0;
short.nodes.forEach((n,i)=>Object.assign(n.NodeParams,{x:165*i,y:0,width:140,height:80}));
assert.equal(m.captionRouteObstacles(short).markers.length,1);
assert.deepEqual(m.captionReview(short,{includeMarkers:true}).problems[0].connections,[1]);
short.edges[0].EdgeParams.direction='bidirectional';
assert.equal(m.captionRouteObstacles(short).markers.length,2);
short.edges[0].EdgeParams.direction='undirected';
assert.equal(m.captionRouteObstacles(short).markers.length,0);
