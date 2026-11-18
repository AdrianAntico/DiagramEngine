import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const entry="export * from './js/model';export * from './js/route-review';export {arrangeForSlide} from './js/slide-layout';import ELK from 'elkjs/lib/elk.bundled.js';export const makeSolver=()=>new ELK();";
const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-publication-')),modulePath=join(temp,'model.mjs');
await writeFile(modulePath,bundle.outputFiles[0].text);const m=await import(pathToFileURL(modulePath));await rm(temp,{recursive:true});

const nodes=['Source batch','Schema check','Prepared rows','Transform step','Published table','Consumer'].map((label,id)=>{
 const n=m.newNode(id,label,id%3*310,Math.floor(id/3)*190);
 Object.assign(n.NodeParams,{width:230,height:100,shape:'roundrect'});return n;
});
const edges=[[0,1,'Supplied batch'],[1,2,'Schema report'],[2,3,'Accepted rows'],[3,4,'Prepared output'],
 [4,5,'Dataset reference'],[4,1,'Refused input'],[0,4,'Lineage reference']].map(([source,target,label],i)=>{
 const edge=m.newEdge('relationship-'+i,source,target);
 edge.label=label;edge.EdgeParams.routing='orthogonal';edge.EdgeStyleParams.font_size=17;return edge;
});
const d=m.validate({format:'DiagramEngine',version:6,id:'pipeline',title:'Prepared pipeline',nodes,edges,metadata:{zero:-0},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))});
const original=m.clone(d),next=await m.arrangeForSlide(d,m.makeSolver,{width:800,height:608,reflow:true});
assert.deepEqual(d,original);assert.ok(Object.is(next.metadata.zero,-0));
const world=m.positions(next),ctx=m.routeContext(next);
const routes=next.edges.map(e=>{
 const a=ctx.index.get(m.key(e.source)),b=ctx.index.get(m.key(e.target));
 const [path,,,geometry]=m.edgePath(e,...m.edgePorts(e,a,world.get(m.key(a.id)),b,world.get(m.key(b.id)),next.LayoutParams),false,ctx);
 assert.equal(geometry.collisions,0);return {id:e.id,path};
});
const crossings=m.routeCrossings(next,routes),overlaps=m.routeOverlaps(next,routes);
assert.ok(crossings.complete&&overlaps.complete);
const points=crossings.pairs.reduce((total,p)=>total+p.points.length,0);
console.log(JSON.stringify({points,overlaps:overlaps.pairs.length,sourceExact:true}));
assert.ok(points<=3,'Keep unrelated crossings below the scale-only proposal’s five crossings');
assert.equal(overlaps.pairs.length,0,'Independent edges must not share a visible channel in this proposal');
