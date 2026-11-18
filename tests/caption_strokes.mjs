import {build} from 'esbuild';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const compiled=await build({stdin:{contents:"export * from './js/model';export * from './js/caption-review';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const folder=await mkdtemp(join(tmpdir(),'de-caption-strokes-')),file=join(folder,'model.mjs');await writeFile(file,compiled.outputFiles[0].text);const m=await import(pathToFileURL(file));
const d={format:'DiagramEngine',version:6,id:'caption-strokes',title:'Supplied crossing relationships',
 nodes:[m.newNode(1,'Prepared source',0,200),m.newNode('1','Prepared target',600,200)],
 edges:[m.newEdge(1,1,'1')],metadata:{zero:-0,ulp:1.0000000000000002},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))};
d.edges[0].label='Supplied payload';d.edges[0].EdgeParams.routing='orthogonal';
const footprints=new Map([[m.key(1),{width:140,height:26}]]);
const caption=m.captionGeometry(d,footprints).captions[0];
assert.equal(m.captionReview(d,{footprints}).problems.length,0,'Own route must not be a caption conflict');
const top=m.newNode('top','Independent source',caption.x+caption.width/2-90,-40),bottom=m.newNode('bottom','Independent target',caption.x+caption.width/2-90,500);
top.ports=[{...m.defaults('Port'),id:'down',side:'bottom'}];bottom.ports=[{...m.defaults('Port'),id:'up',side:'top'}];
d.nodes.push(top,bottom);const cross=m.newEdge('1','top','bottom','down','up');cross.EdgeParams.routing='orthogonal';cross.EdgeStyleParams.width=8;d.edges.push(cross);m.validate(d);
const original=structuredClone(d),review=m.captionReview(d,{footprints});
assert.deepEqual(review.problems.find(p=>p.id===1)?.connections,['1']);
const result=m.separateCaptions(d,[1],{footprints});
assert.equal(result.remaining,0);assert.equal(result.moved,1);assert.equal(result.routeReviewComplete,true);
assert.deepEqual(m.captionReview(result.document,{footprints}).problems,[]);
const restored=structuredClone(result.document);restored.edges[0].EdgeParams.label_offset_x=d.edges[0].EdgeParams.label_offset_x;restored.edges[0].EdgeParams.label_offset_y=d.edges[0].EdgeParams.label_offset_y;
assert.deepEqual(restored,original);assert.deepEqual(d,original);assert.ok(Object.is(result.document.metadata.zero,-0));
assert.deepEqual(m.separateCaptions(result.document,[1],{footprints}).document,result.document);
assert.equal(m.captionRouteObstacles(d,{limit:0}).complete,false);
assert.equal(m.captionRouteObstacles(d,{segmentLimit:0}).complete,false);
assert.equal(m.captionReview(d,{workLimit:1}).complete,false);
const capped=structuredClone(d);capped.edges=Array.from({length:501},(_,i)=>({...structuredClone(d.edges[0]),id:'bounded-'+i}));
const cappedRoutes=m.captionRouteObstacles(capped);assert.equal(cappedRoutes.count,501);assert.equal(cappedRoutes.assessed,500);assert.equal(cappedRoutes.complete,false);assert.ok(cappedRoutes.boxes.length<=10000);
const curved=structuredClone(d);curved.edges[1].EdgeParams.routing='curve';assert.equal(m.captionRouteObstacles(curved).count,1);
if(process.argv[2])await writeFile(process.argv[2],m.stringifyData(d));
console.log(JSON.stringify({unrelatedCorridorDetected:true,ownRouteExcluded:true,typedIds:true,targetedOffsetsOnly:true,sourceExact:true,idempotent:true,workBounds:true,curvesExcluded:true}));
