import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {studioLiveAuthoring} from './fixtures/studio-live-authoring.mjs';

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

// Two synthetic captions are wider than the previous 44-unit corridors.
// A detached layout trial must show both arrowheads without lowering fit.
const stages=['Collection','Verification','Normalization','Release'].flatMap((label,i)=>{
 const parent='c'+i,group=newNode(parent,label,i*480,0,'group');
 Object.assign(group.NodeParams,{width:400,height:300});
 return [group,...['recv','send'].map((suffix,j)=>{
  const node=newNode(parent+'-'+suffix,label+' '+suffix,j*180+15,70);
  node.NodeParams.parent=parent;
  return node;
 })];
});
const transitions=[['c0-send','c1-recv'],['c0-recv','c1-send'],['c1-send','c2-recv'],
 ['c2-send','c3-recv'],['c2-recv','c3-send']].map(([a,b],i)=>newEdge('link-'+i,a,b));
const grouped=validate({...native,id:'typed-groups',nodes:stages,edges:transitions});
const groupedBook=composePublication(grouped,{width:960,height:600,minimum_label:16,max_pages:40});
const summary=groupedBook.pages[0],summaryMetrics=summary.metadata.publicationMetrics;
assert.deepEqual(groupedBook.pages.at(-1),grouped);
assert.deepEqual(summary.edges.map(({source,target,label,EdgeParams,metadata})=>
 [source,target,label,EdgeParams.direction,metadata.source_connections]),[
 ['c0','c1','2 links','directed',['link-0','link-1']],
 ['c1','c2','1 link','directed',['link-2']],
 ['c2','c3','2 links','directed',['link-3','link-4']],
]);
assert.equal(summaryMetrics.coveredSummaryArrows,0);
assert.ok(summaryMetrics.fit>=18);
assert.equal(summaryMetrics.crossings,0);
assert.equal(summaryMetrics.collisions,0);
const shapes=new Map(summary.nodes.map(node=>[node.id,node.NodeParams]));
for(const edge of summary.edges.filter(edge=>edge.label==='2 links')){
 const a=shapes.get(edge.source),b=shapes.get(edge.target);
 const [left,right]=a.x<b.x?[a,b]:[b,a];
 assert.equal(left.y,right.y);
 const gap=right.x-left.x-left.width;
 const arrow=edge.EdgeParams.arrow_size*edge.EdgeStyleParams.width;
 assert.ok(gap>engine.labelMeasure(edge.label,edge.EdgeStyleParams.font_size).width+2*arrow);
}
console.log('Typed routing, deterministic publication, preserved geometry and clear summary arrowheads passed');

// Reconstruct the frozen Orbit contract independently of model execution.
const slug=label=>label.toLowerCase().replace(/\W+/g,"-");
function workflowSource(id,title,groups,links,shapeId=slug) {
 const nodes=groups.flatMap(({name,contents},groupIndex)=>{
  const parent='group-'+groupIndex;
  const group=newNode(parent,name,groupIndex*840,0,'group');
  Object.assign(group.NodeParams,{width:800,height:480});
  return [group,...contents.map((label,i)=>{
   const node=newNode(shapeId(label),label,i%3*224,Math.floor(i/3)*158);
   node.NodeParams.parent=parent;
   return node;
  })];
 });
 const edges=links.map(([from,to],i)=>{
  const edge=newEdge(i+1,shapeId(from),shapeId(to));
  edge.EdgeParams.routing='orthogonal';
  return edge;
 });
 return validate({...native,id,title,nodes,edges});
}
function routeGeometry(page) {
 const world=engine.positions(page),context=engine.routeContext(page);
 return page.edges.map(edge=>{
  const from=engine.key(edge.source),to=engine.key(edge.target);
  const [,,,route]=engine.edgePath(edge,...engine.edgePorts(edge,context.index.get(from),world.get(from),
   context.index.get(to),world.get(to),page.LayoutParams),false,context);
  const length=route.points.reduce((sum,p,i)=>{
   const last=route.points[i-1];
   return last?sum+Math.abs(p.x-last.x)+Math.abs(p.y-last.y):sum;
  },0);
  return {id:edge.id,length,bends:route.points.length-2};
 });
}
const detail=(book,title)=>book.pages.find(page=>page.title===title&&page.metadata.publication?.kind==='detail');
const records=page=>page.edges.map(({id,source,target,label,metadata,EdgeParams})=>
 [id,source,target,label,metadata,EdgeParams.direction]);
const orbit=studioLiveAuthoring.find(item=>item.id==='orbit-science-100');
const orbitSource=workflowSource('orbit','Orbit survey',orbit.groups,orbit.links);
const orbitPrior=clone(orbitSource),orbitBook=composePublication(orbitSource,frame);
const support=detail(orbitBook,'Support'),routesSupport=routeGeometry(support);
assert.equal(support.nodes.length,9);
assert.equal(support.edges.length,9);
assert.deepEqual(routesSupport.slice(0,8).map(route=>route.bends),Array(8).fill(0));
assert.ok(routesSupport.reduce((n,route)=>n+route.length,0)<800);
assert.equal(support.metadata.publicationMetrics.crossings,0);
assert.equal(support.metadata.publicationMetrics.sharedPairs,0);
assert.equal(support.metadata.publicationMetrics.collisions,0);
assert.ok(support.metadata.publicationMetrics.fit>=29.8);
assert.deepEqual(records(support),records({edges:orbitSource.edges.filter(edge=>
 support.nodes.some(node=>node.id===edge.source)&&support.nodes.some(node=>node.id===edge.target))}));
assert.deepEqual(orbitBook.pages.at(-1),orbitPrior);
assert.deepEqual(orbitSource,orbitPrior);
assert.ok(Object.is(orbitBook.pages.at(-1).metadata.signedZero,-0));
const reviewedOrbit=clone(orbitBook);
detail(reviewedOrbit,'Support').nodes[0].NodeStyleParams.color='#112233';
const refreshedOrbit=composePublication(orbitSource,frame,reviewedOrbit);
assert.deepEqual(detail(refreshedOrbit,'Support').nodes,detail(reviewedOrbit,'Support').nodes);
assert.ok(refreshedOrbit.pages[0].metadata.publicationIndex.reusedPages.includes(support.id));

// Held-out workflow in a narrower frame, with unequal labels and distinct
// numeric and string identities. Keep a simple program fixture for replay.
const lab=['Sample ingress','Acceptance','Fraction prep','Instrument queue',
 'Run controls','Validate conclusion','Archive record','Release'];
const identity=label=>label===lab[0]?1:label===lab[1]?'1':slug(label);
const labLinks=lab.slice(1).map((label,i)=>[lab[i],label]);
const labSource=workflowSource('lab','External sample process',[
 {name:'Quality procedure',contents:lab},
 {name:'Intake records',contents:['Connect analyzer','Open case']},
],[...labLinks,['Open case',lab[0]]],identity);
const labFrame={width:1200,height:720,minimum_label:16,max_pages:40};
const labBook=composePublication(labSource,labFrame),labDetail=detail(labBook,'Quality procedure');
const labRoutes=routeGeometry(labDetail);
assert.equal(labDetail.nodes.length,8);
assert.deepEqual(labDetail.nodes.slice(0,2).map(node=>node.id),[1,'1']);
assert.deepEqual(labRoutes.map(route=>route.bends),Array(7).fill(0));
assert.equal(labDetail.metadata.publicationMetrics.sharedPairs,0);
assert.equal(labDetail.metadata.publicationMetrics.crossings,0);
assert.ok(labDetail.metadata.publicationMetrics.fit>=16);
assert.deepEqual(labBook.pages.at(-1),labSource);

// Explicit native ports remain on their authored side and no workflow
// projection is layered over manually pinned connections.
const pinned=clone(labSource);
pinned.nodes.find(node=>node.id===1).ports=[{...defaults('Port'),id:'checked',side:'top'}];
pinned.edges[0].EdgeParams.source_port='checked';
pinned.edges[0].EdgeParams.waypoints=[[18,-120],[390,-120]];
const pinnedBook=composePublication(validate(pinned),labFrame),pinnedDetail=detail(pinnedBook,'Quality procedure');
assert.equal(pinnedDetail.metadata.publicationWorkflow,undefined);
assert.equal(pinnedDetail.edges[0].EdgeParams.source_port,'checked');
assert.deepEqual(pinnedBook.pages.at(-1),pinned);
console.log(JSON.stringify({orbitDetail:routesSupport,heldOutDetail:labRoutes,sourcePreserved:true}));
