import {build} from 'esbuild';
import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const compiled=await build({stdin:{contents:"export * from './js/model.js';export {arrangeForSlide} from './js/slide-layout.js';export {composePublication} from './js/publication.js';export {reviewRoutes,routeOverlaps} from './js/route-review.js';export {captionGeometry} from './js/caption-review.js';import ELK from 'elkjs/lib/elk.bundled.js';export const solver=()=>new ELK();",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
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

// Relationship order, geometry and labels from the frozen pprof layout case.
const profileRecords=[
 ['File: [stackcollapse]\n\nShowing nodes accounting for 380, 90.48% of 420 total\n'+
  'Dropped 120 nodes (cum <= 2)\nShowing top 20 nodes out of 110\n\n'+
  'See https://git.io/JfYMW for how to read the graph',485,159],
 ['deflate\n62 (14.76%)\nof 384 (91.43%)',159,75],
 ['gzip\n0 of 409 (97.38%)',176,54],
 ['longest_match\n178 (42.38%)',141,54],
 ['fill_window\n41 (9.76%)\nof 102 (24.29%)',159,75],
 ['updcrc\n46 (10.95%)\nof 48 (11.43%)',150,75],
 ['file_read\n0 of 62 (14.76%)',167,54],
 ['entry_SYSCALL_64_after_hwframe\n0 of 34 (8.10%)',288,54],
 ['compress_block\n14 (3.33%)\nof 25 (5.95%)',150,75],
 ['send_bits\n13 (3.10%)\nof 16 (3.81%)',141,75],
 ['ct_tally\n13 (3.10%)',116,54],
 ['do_syscall_64\n0 of 33 (7.86%)',159,54],
 ['_start\n0 of 393 (93.57%)',176,54],
 ['zip\n0 of 386 (91.90%)',176,54],
 ['native_write_msr\n9 (2.14%)',167,54],
 ['treat_file\n0 of 389 (92.62%)',176,54],
 ['[unknown]\n0 of 10 (2.38%)',159,54],
 ['page_cache_ra_unbounded\n2 (0.48%)\nof 13 (3.10%)',227,75],
 ['asm_exc_page_fault\n1 (0.24%)\nof 5 (1.19%)',184,75],
 ['__x64_sys_read\n1 (0.24%)\nof 15 (3.57%)',150,75],
 ['flush_block\n0 of 27 (6.43%)',159,54],
];
const profileLinks=[
 [5,3,13,393],[18,13,16,389],[21,16,14,386],[19,14,2,384],[0,2,4,176],[1,2,5,102],[8,5,7,58],
 [9,7,6,48],[11,8,12,33],[3,2,21,26],[27,21,9,23],[17,12,20,14],[10,7,8,14],[26,20,18,13],
 [2,2,11,12],[13,9,10,11],[6,3,17,10],[16,12,15,9],[24,17,10,5],[4,3,8,4],[23,17,9,2],
 [22,17,4,2],[7,3,19,2],[15,10,19,2],[25,17,11,1],[12,8,20,1],[14,10,8,1],[20,14,21,1],
];
const profile=m.validate({...m.clone(source),id:'profile-reflow',title:'Instruction samples by call path',
 ThemeParams:{...m.defaults('ThemeParams'),mode:'paper',font_family:'Inter,system-ui,sans-serif'},
 nodes:profileRecords.map(([label,width,height],i)=>{
  const node=m.newNode('node-'+(i+1),label,i%3*220,Math.floor(i/3)*150);
  Object.assign(node.NodeParams,{width,height});
  Object.assign(node.NodeStyleParams,{font_size:15,font_family:'Arial',font_weight:600,radius:12,border_width:1.5});
  return node;
 }),
 edges:profileLinks.map(([id,from,to,samples])=>{
  const edge=m.newEdge(id,'node-'+from,'node-'+to);
  edge.label=' '+samples;
  Object.assign(edge.EdgeParams,{routing:'orthogonal',arrow_size:7});
  Object.assign(edge.EdgeStyleParams,{font_size:12,font_family:'Arial',width:1.5});
  return edge;
 }),
});
const profileBefore=m.stringifyData(profile);
const refined=await m.arrangeForSlide(profile,m.solver,{width:1440,height:900,reflow:true});
const profileReview=m.reviewRoutes(refined);
const fans=m.routeOverlaps(refined,profileReview.routes,{fans:true});
assert.ok(profileReview.intersections.complete&&profileReview.overlaps.complete&&fans.complete);
assert.ok(profileReview.intersections.pairs.length<=17);
const profileCrossings=profileReview.intersections.pairs.reduce((count,pair)=>count+pair.points.length,0);
assert.ok(profileCrossings<=15,'The previous fixed-frame layout had 19 unrelated crossing points');
const refinedChannels=refined.edges.filter(edge=>edge.EdgeParams.waypoints.length);
assert.ok(refinedChannels.length>0&&refinedChannels.length<=3);
assert.deepEqual(profileReview.overlaps.pairs,[]);
assert.ok(fans.pairs.length<=1&&fans.ink<=47.5);
assert.ok(profileReview.captions.complete&&profileReview.captions.problems.length===0);
assert.ok(profileReview.routes.every(route=>route.collisions===0));
const profileBoxes=[
 ...refined.nodes.map(node=>node.NodeParams),
 ...m.captionGeometry(refined).captions,
 ...profileReview.routes.flatMap(route=>[...route.path.matchAll(/[ML]\s*([-+.\d]+),([-+.\d]+)/g)]
  .map(([,x,y])=>({x:Number(x),y:Number(y),width:0,height:0}))),
];
const fittedProfileLabel=12*Math.min(1440/(Math.max(...profileBoxes.map(p=>p.x+p.width))-Math.min(...profileBoxes.map(p=>p.x))+80),
 900/(Math.max(...profileBoxes.map(p=>p.y+p.height))-Math.min(...profileBoxes.map(p=>p.y))+80));
assert.ok(fittedProfileLabel>=10.279595478881618,'The retained viewport fits captions at the established scale');
assert.deepEqual(refined.edges.map(({id,source,target,label,EdgeStyleParams})=>[id,source,target,label,EdgeStyleParams]),
 profile.edges.map(({id,source,target,label,EdgeStyleParams})=>[id,source,target,label,EdgeStyleParams]));
assert.equal(m.stringifyData(profile),profileBefore);
assert.ok(Object.is(refined.metadata.zero,-0));
console.log(JSON.stringify({profileReflow:true,clearCaptions:true,clearShapeRoutes:true,crossingPairs:profileReview.intersections.pairs.length,profileCrossings,crowdedPairs:fans.pairs.length,fittedProfileLabel}));

// Fixed-frame publication must offer linked larger text when a flat graph's
// nominal area fits but the actual path envelope cannot meet the requested size.
const profileBookFrame={width:1440,height:900,minimum_label:16,max_pages:30};
const profileBook=m.composePublication(profile,profileBookFrame);
const profileIndex=profileBook.pages[0].metadata.publicationIndex;
assert.ok(profileIndex.readabilitySplits.includes(profileBook.pages[0].id));
assert.equal(profileIndex.belowMinimum,undefined);
assert.ok(profileBook.pages.length>2);
assert.ok(profileBook.pages.slice(0,-1).every(({metadata})=>
 metadata.publicationMetrics.fit>=16&&!metadata.publicationMetrics.collisions&&
 !metadata.publicationMetrics.incomplete));
assert.deepEqual(profileBook.pages.at(-1),profile);
assert.equal(m.stringifyData(profile),profileBefore);
assert.deepEqual(profileIndex.nodes.map(({id})=>id),profile.nodes.map(({id})=>id));
assert.deepEqual(profileIndex.edges.map(({id})=>id),profile.edges.map(({id})=>id));
const pagesById=new Map(profileBook.pages.map(page=>[page.id,page]));
for(const {id,page} of profileIndex.edges) {
 const originalEdge=profile.edges.find(edge=>edge.id===id),native=pagesById.get(page).edges.find(edge=>edge.id===id);
 assert.deepEqual([native.source,native.target,native.label,native.metadata],
  [originalEdge.source,originalEdge.target,originalEdge.label,originalEdge.metadata]);
}
for(const page of profileBook.pages.slice(0,-1)) {
 for(const link of page.metadata.publication.links) assert.ok(pagesById.has(link.page));
}
// Reopening and refreshing the same frame must retain reviewed geometry and
// appearance. Changing the page limit introduces no silent typography claim.
const reviewedBook=m.clone(profileBook);
const reviewedDetail=reviewedBook.pages.find(page=>page.metadata.publication?.kind==='detail');
reviewedDetail.nodes[0].NodeStyleParams.color='#123456';
const renewed=m.composePublication(profile,profileBookFrame,reviewedBook);
assert.deepEqual(renewed.pages.map(page=>page.id),reviewedBook.pages.map(page=>page.id));
assert.deepEqual(renewed.pages.find(page=>page.id===reviewedDetail.id).nodes,reviewedDetail.nodes);
assert.ok(renewed.pages[0].metadata.publicationIndex.reusedPages.includes(reviewedDetail.id));
const tightBook=m.composePublication(profile,{...profileBookFrame,max_pages:4});
assert.equal(tightBook.pages.length,2);
assert.deepEqual(tightBook.pages.at(-1),profile);
const tightHeader=tightBook.pages[0].metadata.publicationIndex;
assert.equal(tightHeader.readabilitySplits,undefined);
assert.deepEqual(tightHeader.belowMinimum,[{page:tightBook.pages[0].id,
 fitted:tightBook.pages[0].metadata.publicationMetrics.fit,minimum:16}]);
assert.ok(tightHeader.belowMinimum[0].fitted<16);
// Publication can recompute derived geometry while preserving the native
// appendix and authored attachment site, even if the relationship moves page.
const pinnedProfile=m.clone(profile);
const pinnedEdge=pinnedProfile.edges[0],pinnedNode=pinnedProfile.nodes.find(node=>node.id===pinnedEdge.source);
pinnedNode.ports.push({...m.defaults('Port'),id:'authored-site',side:'right',offset:.375});
pinnedEdge.EdgeParams.source_port='authored-site';
pinnedEdge.EdgeParams.waypoints=[[224.25,-28],[307.5,-28]];
const pinnedProfileBefore=m.stringifyData(pinnedProfile);
const pinnedView=m.composePublication(pinnedProfile,{...profileBookFrame,width:900,height:1260});
assert.equal(m.stringifyData(pinnedProfile),pinnedProfileBefore);
assert.deepEqual(pinnedView.pages.at(-1),pinnedProfile);
const pinnedEntry=pinnedView.pages[0].metadata.publicationIndex.edges.find(({id})=>id===pinnedEdge.id);
const pinnedProjection=pinnedView.pages.find(({id})=>id===pinnedEntry.page).edges.find(({id})=>id===pinnedEdge.id);
assert.equal(pinnedProjection.EdgeParams.source_port,'authored-site');
console.log(JSON.stringify({linkedProfilePages:profileBook.pages.length,
 smallestFitted:Math.min(...profileBook.pages.slice(0,-1).map(page=>page.metadata.publicationMetrics.fit)),
 pageBudgetShortfall:tightHeader.belowMinimum[0],sourceExact:true,reviewedLayoutRetained:true}));
