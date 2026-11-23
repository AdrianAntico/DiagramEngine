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

// The connected World Dynamics detail has eight directed stages. Its
// named terminals face predominantly down and up. Wide row-major packing
// kept the labels large but forced long return channels across the page.
const dynamicsNodes=[
 ["node-14","S8",47,75,[["frame-1","bottom",0.5106382978723404]]],
 ["node-15","S24",55,75,[["frame-1","bottom",0.32727272727272727],["frame-2","bottom",0.6727272727272727]]],
 ["node-17","S35",55,75,[["frame-1","bottom",0.6727272727272727],["frame-2","bottom",0.32727272727272727]]],
 ["node-19","T8",47,75,[["frame-1","top",0.5106382978723404]]],
 ["node-20","T24",55,75,[["frame-1","top",0.6727272727272727],["frame-2","top",0.32727272727272727]]],
 ["node-22","T35",55,75,[["frame-1","top",0.6727272727272727],["frame-2","top",0.32727272727272727]]],
 ["node-24","43",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.6595744680851063],["frame-3","bottom",0.3404255319148936]]],
 ["node-25","37",47,75,[["frame-1","bottom",0.8085106382978723],["frame-2","bottom",0.5957446808510638],["frame-3","bottom",0.40425531914893614],["frame-4","bottom",0.19148936170212766]]],
 ["node-29","25",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.3404255319148936],["frame-3","bottom",0.6595744680851063]]],
 ["node-30","9",42,50,[["frame-1","bottom",0.6666666666666666],["frame-2","bottom",0.3333333333333333]]],
 ["node-31","38",47,75,[["frame-1","top",0.3404255319148936],["frame-2","top",0.6595744680851063],["frame-3","bottom",0.5106382978723404]]],
 ["node-32","40",47,75,[["frame-1","top",0.3404255319148936],["frame-2","top",0.6595744680851063],["frame-3","bottom",0.5106382978723404]]],
 ["node-37","26",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-38","42",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-43","39",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-46","4",42,50,[["frame-1","top",0.6666666666666666],["frame-2","top",0.8333333333333334],["frame-3","top",0.16666666666666666],["frame-4","top",0.3333333333333333]]],
 ["node-49","21",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-50","41",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-53","27",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.5106382978723404]]],
 ["node-54","5",42,50,[["frame-1","bottom",0.7619047619047619],["frame-2","bottom",0.2619047619047619]]],
 ["node-55","22",47,75,[["frame-1","top",0.5106382978723404],["frame-2","bottom",0.6595744680851063],["frame-3","bottom",0.3404255319148936]]],
 ["node-59","6",42,50,[]],
 ["node-60","23",47,75,[["frame-1","top",0.2553191489361702],["frame-2","top",0.7446808510638298],["frame-3","top",0.5106382978723404],["frame-4","bottom",0.6595744680851063],["frame-5","bottom",0.3404255319148936]]],
 ["node-61","7",42,50,[]]
].map(([id,label,width,height,ports],i)=>{
 const node=newNode(id,label,i%6*120,Math.floor(i/6)*130);
 Object.assign(node.NodeParams,{parent:'model-group',width,height});
 node.ports=ports.map(([id,side,offset])=>({...defaults('Port'),id,side,offset}));
 return node;
});
const dynamicsRoot=newNode('model-group','World Dynamics route sample',0,0,'group');
Object.assign(dynamicsRoot.NodeParams,{width:800,height:600});
const interactions=[
 [0,"node-14","node-30","frame-1",null],
 [1,"node-15","node-29","frame-1","frame-1"],
 [2,"node-15","node-53","frame-2","frame-1"],
 [5,"node-17","node-24","frame-1","frame-1"],
 [29,"node-30","node-38","frame-1","frame-1"],
 [27,"node-29","node-37","frame-3","frame-1"],
 [56,"node-53","node-20","frame-2","frame-1"],
 [37,"node-38","node-46","frame-2","frame-1"],
 [36,"node-37","node-46","frame-2","frame-2"],
 [11,"node-25","node-31","frame-1","frame-1"],
 [12,"node-25","node-32","frame-2","frame-1"],
 [13,"node-25","node-43","frame-3","frame-1"],
 [14,"node-25","node-50","frame-4","frame-1"],
 [9,"node-24","node-31","frame-2","frame-2"],
 [10,"node-24","node-32","frame-3","frame-2"],
 [30,"node-31","node-46","frame-3",null],
 [48,"node-46","node-54",null,null],
 [57,"node-54","node-22",null,"frame-1"],
 [58,"node-54","node-59","frame-1",null],
 [59,"node-54","node-60","frame-2","frame-2"],
 [52,"node-49","node-55","frame-2","frame-1"],
 [65,"node-59","node-61",null,null],
 [60,"node-55","node-22","frame-2","frame-2"],
 [61,"node-55","node-60","frame-3","frame-3"],
 [68,"node-61","node-19",null,"frame-1"],
 [66,"node-60","node-20","frame-4","frame-2"]
].map(([id,from,to,source_port,target_port])=>{
 const edge=newEdge(id,from,to);
 Object.assign(edge.EdgeParams,{routing:'orthogonal',source_port,target_port});
 return edge;
});
interactions[0].EdgeParams.waypoints=[[19.5,-0]];
const dynamics=validate({...native,id:'dynamics-study',title:'World Dynamics publication',
 nodes:[dynamicsRoot,...dynamicsNodes],edges:interactions});
const dynamicsBefore=clone(dynamics),dynamicsFrame={width:1080,height:608,minimum_label:16,max_pages:40};
const dynamicsBook=composePublication(dynamics,dynamicsFrame),dynamicsDetail=detail(dynamicsBook,dynamicsRoot.label);
assert.equal(dynamicsBook.pages.length,3);
assert.equal(dynamicsDetail.nodes.length,24);
assert.equal(dynamicsDetail.edges.length,26);
assert.equal(dynamicsDetail.LayoutParams.direction,'TB');
assert.deepEqual(dynamicsDetail.edges.map(({EdgeParams:p})=>[p.source_port,p.target_port]),
 interactions.map(({EdgeParams:p})=>[p.source_port,p.target_port]));
assert.deepEqual(records(dynamicsDetail),records(dynamics));
assert.equal(dynamicsDetail.metadata.publicationMetrics.incomplete,false);
assert.equal(dynamicsDetail.metadata.publicationMetrics.collisions,0);
assert.ok(dynamicsDetail.metadata.publicationMetrics.fit>=21.1304347826087);
assert.ok(dynamicsDetail.metadata.publicationMetrics.crossings<=42);
assert.ok(dynamicsDetail.metadata.publicationMetrics.sharedPairs<=4);
assert.ok(routeGeometry(dynamicsDetail).reduce((sum,route)=>sum+route.length,0)<5600);
assert.deepEqual(dynamicsBook.pages.at(-1),dynamicsBefore);
assert.deepEqual(dynamics,dynamicsBefore);
const reviewedDynamics=clone(dynamicsBook);
detail(reviewedDynamics,dynamicsRoot.label).nodes[0].NodeStyleParams.color='#334455';
const retainedDynamics=composePublication(dynamics,dynamicsFrame,reviewedDynamics);
assert.deepEqual(detail(retainedDynamics,dynamicsRoot.label).nodes,detail(reviewedDynamics,dynamicsRoot.label).nodes);
assert.ok(retainedDynamics.pages[0].metadata.publicationIndex.reusedPages.includes(dynamicsDetail.id));
console.log(JSON.stringify({foldedWorldDynamics:dynamicsDetail.metadata.publicationMetrics,
 authoredPathAndReviewedStylePreserved:true}));
