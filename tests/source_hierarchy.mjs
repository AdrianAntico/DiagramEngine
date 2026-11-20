import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const contents="export {defaults,newEdge,newNode,key,validate} from './js/model';export * from './js/source-hierarchy';export {composePublication,refineSourceDeliveryPage} from './js/publication';";
const bundle=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-source-hierarchy-')),modulePath=join(temp,'model.mjs');
await writeFile(modulePath,bundle.outputFiles[0].text);
let engine;
try {engine=await import(pathToFileURL(modulePath));}
finally {await rm(temp,{recursive:true});}

const {buildSourceIndex,decomposeSource,sourceHierarchyFingerprint,sourceDeliveryPlans,
 composePublication,refineSourceDeliveryPage,defaults,key,newNode,newEdge,validate}=engine;
const sorted=ids=>ids.toSorted((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
const node=(id,parent=null,metadata={})=>{
 const item=newNode(id,'Entity '+id,0,0);
 Object.assign(item.NodeParams,{parent});
 item.metadata=metadata;
 return item;
};
const group=(id,parent=null,metadata={})=>{
 const item=node(id,parent,metadata);
 item.NodeParams.shape='group';
 return item;
};
const edge=(id,a,b,direction='directed',metadata={})=>{
 const item=newEdge(id,a,b);
 item.EdgeParams.direction=direction;
 item.metadata=metadata;
 return item;
};
const diagram=(nodes,edges,metadata={})=>validate({
 format:'DiagramEngine',version:6,id:'technical-source',title:'Source overview',nodes,edges,metadata,
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,defaults(name)])),
});

function checkPartition(result,source){
 const ids=new Set(),leaves=[];
 function visit(part){
  assert.ok(!ids.has(part.id),part.id);
  ids.add(part.id);
  const set=new Set(part.nodeIds.map(key));
  const original=source.edges;
  const internal=original.filter(edge=>set.has(key(edge.source))&&set.has(key(edge.target))).map(edge=>edge.id);
  const boundary=original.filter(edge=>set.has(key(edge.source))!==set.has(key(edge.target))).map(edge=>edge.id);
  assert.deepEqual(part.relationships.internal,sorted(internal));
  assert.deepEqual(part.relationships.boundary,sorted(boundary));
  if(!part.children.length){leaves.push(part);return;}
  assert.deepEqual(sorted(part.children.flatMap(child=>child.nodeIds)),part.nodeIds);
  for(const child of part.children)visit(child);
 }
 visit(result.root);
 assert.deepEqual(sorted(leaves.flatMap(part=>part.nodeIds)),sorted(source.nodes.map(node=>node.id)));
 assert.equal(leaves.length,result.statistics.leaves);
 assert.equal(result.statistics.cutEdges+result.statistics.internalEdges,source.edges.length);
 return leaves;
}

const a=node(1,'go',{source_path:'srv/pool/config.ts',source_sha256:'configured',payload:Array(50).fill('omitted from the index')});
const b=node('1','program',{source_directory:'srv/router/gateway'});
const port={...defaults('Port'),id:'lease',direction:'output',offset:.25};
a.ports=[port];
const typed=edge(1,1,'1','directed',{kind:'javascript-module-declaration',declarations:[{kind:'reexport',start:0,end:13,value:-0}]});
typed.EdgeParams.source_port='lease';
const authored=diagram([
 group('area',null,{source_directory:'srv'}),
 group('go','area',{source_directory:'srv/pool'}),
 group('program','area',{source_directory:'srv/router'}),
 a,b,node('appendix',null,{source_path:'docs/readme.ts'}),
],[
 typed,edge('1','1',1,'directed',{evidence_status:'inferred'}),
 edge('g','go','program','undirected'),edge('loop','appendix','appendix'),
],{published:{ulp:1.0000000000000002,sign:-0},source:{kind:'test-source',sha256:'fixture'}});
const original=structuredClone(authored);
const index=buildSourceIndex(authored);

const delivery=sourceDeliveryPlans(authored);
assert.equal(delivery.candidates[0].strategy,'whole');
assert.ok(delivery.candidates.some(choice=>choice.strategy==='community'));
assert.equal(delivery.index.sourceFingerprint,index.sourceFingerprint);
for(const {strategy,plan} of delivery.candidates){
 assert.equal(plan.strategy,strategy);
 assert.equal(plan.sourceFingerprint,index.sourceFingerprint);
 checkPartition(plan,authored);
}
assert.deepEqual(sourceDeliveryPlans(authored),delivery);
const unpartitioned=sourceDeliveryPlans(diagram([node('only')],[]));
assert.deepEqual(unpartitioned.candidates.map(choice=>choice.strategy),['whole']);
assert.equal(unpartitioned.screened.length,4);

const baseline=diagram([node(1),node('1')],[edge('case',1,'1','directed',{value:1.0000000000000002})]);
const frame={width:900,height:550,minimum_label:16,max_pages:20};
const book=composePublication(baseline,frame);
const published=book.pages[0];
const result=refineSourceDeliveryPage(published,frame,{kind:'typography'});
assert.ok(result.changedIds.length);
assert.notEqual(result.page.metadata.publicationAppearance,published.metadata.publicationAppearance);
assert.equal(result.page.metadata.publicationLayout,published.metadata.publicationLayout);
assert.deepEqual(result.page.metadata.publication,published.metadata.publication);
assert.deepEqual(result.page.edges.map(({id,source,target,metadata})=>({id,source,target,metadata})),
 published.edges.map(({id,source,target,metadata})=>({id,source,target,metadata})));
assert.equal(refineSourceDeliveryPage(published,frame).reason,'There are no eligible connection captions');
assert.throws(()=>refineSourceDeliveryPage(baseline,frame),/derived source publication/);

assert.equal(index.sourceFingerprint,sourceHierarchyFingerprint(authored));
assert.deepEqual(index.statistics.relationshipBasis,{declared:1,inferred:1,native:2});
assert.deepEqual(index.entities.find(item=>item.id===1).interfaces,[{
 id:'lease',label:'',side:'right',offset:.25,direction:'output',value_type:'',max_connections:null,
}]);
assert.ok(!Object.hasOwn(index.entities.find(item=>item.id===1).source,'payload'));
assert.deepEqual(index.relationships.find(item=>item.id===1).provenance,
 {kind:'javascript-module-declaration',basis:'declared',declarationCount:1,declarationTypes:{reexport:1}});
assert.equal(index.relationships.find(item=>item.id===1).sourcePort,'lease');
assert.equal(index.relationships.find(item=>item.id==='1').provenance.basis,'inferred');
index.entities[0].interfaces.length=0;
index.provenance.source.kind='changed detached index';
assert.deepEqual(authored,original);

const aplan=decomposeSource(authored,{strategy:'authored',max_leaf_nodes:2,max_depth:4});
assert.equal(aplan.status,'decomposed');
assert.equal(aplan.strategy,'authored');
assert.equal(aplan.sourceFingerprint,sourceHierarchyFingerprint(authored));
assert.equal(aplan.root.children.find(part=>part.anchor?.value==='area').children.length,3);
assert.deepEqual(aplan.options,{strategy:'authored',max_leaf_nodes:2,max_depth:4});
checkPartition(aplan,authored);

const documentOrder={
 ...Object.fromEntries(Object.entries(authored).reverse()),
 metadata:Object.fromEntries(Object.entries(authored.metadata).reverse()),
};
assert.equal(sourceHierarchyFingerprint(documentOrder),aplan.sourceFingerprint);
assert.notEqual(sourceHierarchyFingerprint({...authored,metadata:{...authored.metadata,published:{ulp:1.0000000000000002,sign:0}}}),aplan.sourceFingerprint);
const reordered={...authored,nodes:authored.nodes.toReversed(),edges:authored.edges.toReversed()};
assert.deepEqual(decomposeSource(reordered,aplan.options).root,aplan.root);
assert.notEqual(sourceHierarchyFingerprint(reordered),aplan.sourceFingerprint);
assert.deepEqual(authored,original);

const prepared=diagram([
 node('direct',null,{source_path:'client/api.ts'}),
 node('schema',null,{source_path:'client/contracts/schema.ts'}),
 node('ui',null,{source_path:'client/ui/main.ts'}),
 node('tool',null,{source_path:'tools\\support\\index.ts'}),
 node('job',null,{source_path:'tools\\tasks\\run.ts'}),
 node('without-path'),
],[edge('from-api','direct','schema'),edge('use-tool','tool','job')]);
const splan=decomposeSource(prepared,{strategy:'source',max_leaf_nodes:2});
const sparts=checkPartition(splan,prepared);
assert.equal(splan.statistics.depth,2);
assert.ok(splan.root.children.some(part=>part.anchor?.value==='client'));
assert.ok(sparts.some(part=>part.anchor?.value==='tools/support'));
const refreshed={...prepared,nodes:[...prepared.nodes,node('new',null,{source_path:'client/ui/child.ts'})]};
const updated=decomposeSource(refreshed,splan.options);
assert.equal(updated.root.children.find(part=>part.anchor?.value==='tools').id,
 splan.root.children.find(part=>part.anchor?.value==='tools').id);

const cycle=[...Array(8)].map((_,i)=>node(i));
const dependencies=[...cycle.slice(0,6)].map(({id})=>edge('cycle-'+id,id,(id+1)%6));
dependencies.push(edge('out',5,6),edge('peer',6,7,'bidirectional'),edge('weak',7,0,'undirected'));
const cyclic=diagram(cycle,dependencies);
const explicit=decomposeSource(cyclic,{strategy:'scc',max_leaf_nodes:3,max_depth:2});
const fragments=checkPartition(explicit,cyclic);
assert.deepEqual(fragments.map(part=>part.nodeIds),[[0,1,2,3,4,5],[6,7]]);
assert.equal(explicit.statistics.overCapacityLeaves,1);
assert.equal(explicit.statistics.cutEdges,2);

const favorable=diagram(Array.from({length:18},(_,i)=>node(i)),[
 ...Array.from({length:18},(_,i)=>edge('ring-'+i,i,Math.floor(i/6)*6+(i+1)%6)),
 edge('bridge-1',0,6),edge('bridge-2',6,12),
]);
const adaptive=decomposeSource(favorable,{max_leaf_nodes:6});
checkPartition(adaptive,favorable);
assert.equal(adaptive.strategy,'scc');
assert.equal(adaptive.statistics.cutEdges,2);
assert.equal(adaptive.statistics.maxLeafNodes,6);

const allnodes=Array.from({length:12},(_,i)=>node(i));
const many=diagram(allnodes,allnodes.flatMap(({id},i)=>allnodes.slice(i+1).map(child=>edge('e-'+id+'-'+child.id,id,child.id))));
const held=decomposeSource(many,{max_leaf_nodes:4});
checkPartition(held,many);
assert.equal(held.status,'whole');
assert.match(held.candidates.find(candidate=>candidate.strategy==='community').reason,/Too many/);
assert.equal(decomposeSource(authored).status,'whole','A manageable source stays whole in adaptive mode');

const empty=diagram([],[]);
assert.deepEqual(decomposeSource(empty).root.nodeIds,[]);
assert.equal(decomposeSource(empty).statistics.maxLeafNodes,0);
for(const options of [{strategy:'random'},{max_leaf_nodes:76},{max_leaf_nodes:1},{max_depth:9},{max_depth:0},{extra:true}]){
 assert.throws(()=>decomposeSource(authored,options),/DIAGRAMENGINE/);
}
const bounded=decomposeSource(authored,{strategy:'authored',max_depth:1});
assert.equal(bounded.statistics.depth,1);
checkPartition(bounded,authored);

for(const path of process.argv.slice(2)){
 const data=JSON.parse(await readFile(path,'utf8'));
 const result=decomposeSource(data);
 checkPartition(result,data);
 console.log(path,result.strategy,result.statistics);
}
console.log('Typed source index, stable native receipts, recursive authored/source partitioning, protected SCCs, and adaptive holds PASS');
