import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const contents=[
 "export {defaults,newEdge,newNode,key,validate} from './js/model';",
 "export {decomposeSource,sourceRedesignPlans} from './js/source-hierarchy';",
 "export {verifySourceHierarchy} from './js/source-workspace';",
 "export {composeSourcePublication,refreshPublication} from './js/publication';",
].join('\n');
const bundle=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-source-redesign-')),modulePath=join(temp,'model.mjs');
await writeFile(modulePath,bundle.outputFiles[0].text);
let engine;
try {engine=await import(pathToFileURL(modulePath));}
finally {await rm(temp,{recursive:true});}

const {composeSourcePublication,decomposeSource,defaults,key,newEdge,newNode,refreshPublication,
 sourceRedesignPlans,validate,verifySourceHierarchy}=engine;
const node=(id,module)=>{
 const record=newNode(id,String(id));
 record.metadata={module};
 return record;
};
const relationship=(id,from,to,indirect)=>{
 const edge=newEdge(id,from,to);
 edge.label='3.0.0';
 edge.metadata={relationship:'require',declarations:[{directive:'require',indirect,zero:-0}]};
 return edge;
};
const diagram=(id,nodes,edges)=>validate({
 format:'DiagramEngine',version:6,id,title:'Dependency map',nodes,edges,metadata:{},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,defaults(name)])),
});
const hub='map';
const dependents=[1,'1',2,3,4,5,6,7,8,9,10,11];
const owner=node(hub,'org.example/map');
owner.ports=[{...defaults('Port'),id:'send',side:'right',direction:'output'}];
const children=dependents.map((id,i)=>{
 const child=node(id,i<6?'octo.example/sockets/pkg-'+i:'delta.org/storage/package-'+i);
 child.ports=[{...defaults('Port'),id:'receive',side:'left',direction:'input'}];
 return child;
});
const edges=dependents.map((id,i)=>{
 const edge=relationship(id,hub,id,i%2===0);
 Object.assign(edge.EdgeParams,{source_port:'send',target_port:'receive'});
 return edge;
});
const source=diagram('original',[owner,...children],edges);
const stored=structuredClone(source);
const options={max_leaf_nodes:4,max_depth:5};
const generated=sourceRedesignPlans(source,options);
assert.deepEqual(generated.candidates.map(candidate=>candidate.strategy),['dependency-scope','dependency-role']);
assert.deepEqual(sourceRedesignPlans(source,options),generated);
assert.deepEqual(source,stored);

const frame={width:1440,height:900,minimum_label:16,max_pages:90};
for(const {strategy,plan} of generated.candidates){
 assert.deepEqual(decomposeSource(source,plan.options).root,plan.root);
 const resolved=verifySourceHierarchy(source,plan);
 assert.equal(resolved.root.members.size,source.nodes.length);
 assert.equal(resolved.root.internal.length,source.edges.length);
 assert.deepEqual(plan.root.children.find(part=>part.anchor?.kind==='dependency-hub').nodeIds,[hub]);
 assert.ok(plan.root.children.every(part=>part.nodeIds.length<source.nodes.length));
 const book=composeSourcePublication(source,plan,frame);
 const indexed=book.pages[0].metadata.publicationIndex;
 assert.equal(indexed.sourceHierarchy.options.strategy,strategy);
 assert.deepEqual(book.pages.at(-1),source);
 assert.deepEqual(indexed.edges.map(({id})=>id),source.edges.map(({id})=>id));
 for(const original of source.edges){
  const homes=book.pages.slice(0,-1).flatMap(page=>page.edges.filter(edge=>key(edge.id)===key(original.id)));
  assert.equal(homes.length,1);
  assert.deepEqual(homes[0].metadata,original.metadata);
  assert.equal(homes[0].target,original.target);
  assert.equal(homes[0].EdgeParams.direction,original.EdgeParams.direction);
  assert.equal(homes[0].EdgeParams.source_port,original.EdgeParams.source_port);
  assert.equal(homes[0].EdgeParams.target_port,original.EdgeParams.target_port);
 }
 const revised=refreshPublication(book,source,null,null,[]);
 assert.equal(revised.status,'ready');
 assert.equal(revised.publication.pages[0].metadata.publicationIndex.sourceHierarchy.options.strategy,strategy);
 assert.ok(revised.publication.pages[0].metadata.publicationIndex.reusedPages.length>0);
}
assert.deepEqual(generated.candidates[1].plan.root.children.map(part=>part.label).sort(),
 ['Direct requirements','Indirect requirements',hub]);
assert.ok(generated.candidates[0].plan.root.children.some(part=>part.label==='octo.example'));
assert.equal(sourceRedesignPlans(diagram('small',[node('one','org.example/one')],[])).candidates.length,0);
assert.equal(sourceRedesignPlans(diagram('chain',dependents.map(id=>node(id,'test/'+id)),
 dependents.slice(1).map((id,i)=>relationship(id,dependents[i],id,false)))).candidates.length,0);
assert.throws(()=>sourceRedesignPlans(source,{max_depth:9}),/max_depth/);

if(process.argv[2]){
 const native=validate(JSON.parse(await readFile(process.argv[2],'utf8')));
 const max_leaf_nodes=process.argv[3]?Number(process.argv[3]):24;
 for(const {strategy,plan} of sourceRedesignPlans(native,{max_leaf_nodes,max_depth:5}).candidates){
  verifySourceHierarchy(native,plan);
  const result=composeSourcePublication(native,plan,{...frame,max_pages:160});
  assert.equal(result.pages[0].metadata.publicationIndex.edges.length,native.edges.length);
  assert.deepEqual(result.pages.at(-1),native);
  console.log(JSON.stringify({strategy,pages:result.pages.length,statistics:plan.statistics,
   scopes:plan.root.children.map(part=>[part.label,part.nodeIds.length])}));
 }
}
console.log('Source dependency scope and declared-role partitions passed native exactness and refresh checks.');
