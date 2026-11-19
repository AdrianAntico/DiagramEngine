import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const contents="export * from './js/model';export {routeOverlaps} from './js/route-review';export {composePublication} from './js/publication';";
const bundle=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-publication-crowding-')),modulePath=join(temp,'model.mjs');
await writeFile(modulePath,bundle.outputFiles[0].text);
let engine;
try {engine=await import(pathToFileURL(modulePath));}
finally {await rm(temp,{recursive:true});}

const {routeOverlaps,composePublication,defaults,newEdge,newNode,validate,clone}=engine;
const edges=[{id:1,source:'sensor',target:1},{id:'1',source:'sensor',target:'1'}];
const document={edges};
const routes=[{id:1,path:'M 0,0 L 12,0 L 100,0'},{id:'1',path:'M 0,0 L 18,0 L 88,0'}];
const original=structuredClone({document,routes});
assert.deepEqual(routeOverlaps(document,routes),{pairs:[],complete:true,unassessed:0});
assert.deepEqual(routeOverlaps(document,routes,{fans:true}),{pairs:[[1,'1']],complete:true,unassessed:0,ink:64});
assert.deepEqual(routeOverlaps(document,routes.toReversed(),{fans:true}),{pairs:[[1,'1']],complete:true,unassessed:0,ink:64});
const short=[routes[0],{id:'1',path:'M 0,0 L 24,0 L 24,60'}];
assert.equal(routeOverlaps(document,short,{fans:true}).ink,0);
const reversed=[{id:1,path:'M 100,0 L 18,0 L 0,0'},{id:'1',path:'M 88,0 L 0,0'}];
const incoming={edges:edges.map(edge=>({...edge,source:edge.target,target:edge.source}))};
assert.equal(routeOverlaps(incoming,reversed,{fans:true}).ink,64);
const separate={edges:[edges[0],{...edges[1],source:'peer'}]};
assert.equal(routeOverlaps(separate,routes,{fans:true}).ink,88,'Only the same attachment may share its terminal lead');
assert.deepEqual({document,routes},original);

const nodes=[1,'1',2,'2',3,'3',4,'4'].map((id,i)=>newNode(id,'Component '+id,i%3*230,Math.floor(i/3)*124));
const relations=[[1,2],['1',2],[2,3],[3,'3'],['2','1'],['3','4'],['4',1],[2,'4'],[3,4]].map(([a,b],i)=>{
 const edge=newEdge('link-'+i,a,b);
 edge.label='Link '+i;
 Object.assign(edge.EdgeParams,{routing:'orthogonal',waypoints:i===0?[[222,120]]:[]});
 return edge;
});
const native=validate({format:'DiagramEngine',version:6,id:'typed-workflow',title:'Typed workflow',nodes,edges:relations,metadata:{signedZero:-0},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,defaults(name)]))});
const saved=clone(native),frame={width:1440,height:900,minimum_label:16,max_pages:160};
const publication=composePublication(native,frame);
assert.deepEqual(publication,composePublication(native,frame),'Candidate selection must be deterministic');
assert.deepEqual(publication.pages.at(-1),saved);
assert.deepEqual(native,saved);
const overview=publication.pages[0];
assert.deepEqual(overview.nodes.map(node=>node.id),nodes.map(node=>node.id),'Visual ordering must retain canonical records');
assert.equal(overview.metadata.publicationMetrics.collisions,0);
assert.ok(overview.metadata.publicationMetrics.sharedInk>=0);
assert.ok(overview.metadata.publicationMetrics.detachedCaptions>=0);
assert.deepEqual(overview.edges.map(({id,source,target})=>[id,source,target]),relations.map(({id,source,target})=>[id,source,target]));
const previous=clone(publication);
delete previous.pages[0].metadata.publicationMetrics.sharedInk;
previous.pages[0].nodes[0].NodeParams.x+=37;
const refreshed=composePublication(native,frame,previous);
assert.equal(refreshed.pages[0].nodes[0].NodeParams.x,previous.pages[0].nodes[0].NodeParams.x,'Reviewed geometry survives diagnosis upgrades');
assert.ok(Number.isFinite(refreshed.pages[0].metadata.publicationMetrics.sharedInk));
assert.ok(refreshed.pages[0].metadata.publicationIndex.reusedPages.includes(overview.id));
console.log('Typed fan-in and fan-out ink, deterministic publication, reviewed geometry, exact source and record order passed');
