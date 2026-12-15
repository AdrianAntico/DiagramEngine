import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,readFile,rmdir,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';

const compiled = await build({stdin:{contents:`
  export {visualLayoutCandidates} from './js/visual-layout-candidates.js';
  export {canonicalRoutes,routeCrossings} from './js/route-review.js';
  export {compileAgentTopology} from './studio/agent-topology.mjs';
  export {layoutRequest,reviewNativeLayout} from './studio/layout-quality.mjs';
  export {makeTemplate} from './js/templates.js';
  export {parseData,stringifyData} from './js/model.js';
`,resolveDir:fileURLToPath(new URL('../',import.meta.url))},platform:'node',format:'esm',bundle:true,write:false});
const folder = await mkdtemp(join(tmpdir(),'diagramengine-layout-cards-'));
const file = join(folder,'engine.mjs');
await writeFile(file,compiled.outputFiles[0].text);
const {visualLayoutCandidates,canonicalRoutes,routeCrossings,compileAgentTopology,
  layoutRequest,reviewNativeLayout,makeTemplate,parseData,stringifyData} = await import(pathToFileURL(file));
await unlink(file);
await rmdir(folder);

const fixture = JSON.parse(await readFile(new URL('../tests/fixtures/studio-agent-effectiveness.json',import.meta.url),'utf8'));
const recovery = fixture.cases.find(task=>task.id==='text-recovery-network').expect;

function buildRecovery() {
  const base = {...makeTemplate('approval','Recovery network'),nodes:[],edges:[],metadata:{exact:[-0,Number.MIN_VALUE]}};
  const endpoints = recovery.relationships.map(pair=>pair.map(label=>recovery.labels.indexOf(label)+1));
  return compileAgentTopology(base,{nodes:recovery.labels,connections:endpoints}).document;
}

test('content-sized arrangement preserves the frozen topology, direction, and exact native values',()=>{
  const original = buildRecovery(), prior = structuredClone(original);
  const [option] = visualLayoutCandidates(original);
  assert.deepEqual(original,prior);
  assert.equal(option.id,'readable-lr');
  assert.ok(option.estimatedLabelPixels>=12);
  assert.deepEqual(option.document.edges,original.edges);
  assert.deepEqual(option.document.LayoutParams,original.LayoutParams);
  assert.deepEqual(option.document.nodes.map(({id,label,ports,metadata})=>({id,label,ports,metadata})),
    original.nodes.map(({id,label,ports,metadata})=>({id,label,ports,metadata})));
  assert.ok(option.document.nodes.every(node=>node.NodeStyleParams.font_size>=18));
  const routes = canonicalRoutes(option.document);
  assert.equal(routes.length,recovery.relationships.length);
  assert.ok(routes.every(route=>route.collisions===0));
  assert.equal(routeCrossings(option.document,routes).pairs.length,0);
  assert.deepEqual(parseData(stringifyData(option.document)),option.document);
});

test('alternate orientations require an explicit option and always preserve native edge identities',()=>{
  const source = buildRecovery();
  assert.equal(visualLayoutCandidates(source).length,1);
  const alternatives = visualLayoutCandidates(source,{allowDirectionChange:true,minimumLabelPixels:14});
  assert.deepEqual(alternatives.map(option=>option.document.LayoutParams.direction),['LR','TB']);
  assert.ok(alternatives[1].estimatedLabelPixels>=14);
  assert.deepEqual(alternatives[1].document.edges,source.edges);
});

test('geometry and content protections leave authored routes, locked layers and fixed nodes intact',()=>{
  const source = buildRecovery();
  assert.deepEqual(visualLayoutCandidates(source,{fixed:[source.nodes[0].id]}),[]);
  const routed = structuredClone(source);
  routed.edges[0].EdgeParams.waypoints = [[25,55]];
  assert.deepEqual(visualLayoutCandidates(routed),[]);
  const locked = structuredClone(source);
  locked.metadata.diagramStudioLayers = [{id:'base',name:'Base',visible:true,locked:true}];
  assert.deepEqual(visualLayoutCandidates(locked),[]);
  const titled = structuredClone(source);
  titled.edges[0].label = 'Confirmed dependency';
  assert.deepEqual(visualLayoutCandidates(titled),[]);
});

test("a smaller label count cannot hide more crossings or incomplete measurement",async()=>{
  const original=buildRecovery();
  const quality={clippedLabels:0,coveredLabels:0,smallLabels:11,lowContrastLabels:0,splitWords:0,crossingPairs:0,
    crossingPointCount:0,obstacleContacts:1,overlappingGroupPairs:0,sharedRoutePairs:0,crowdedChannelPairs:2,
    nativeCaptionConflicts:0,captionRouteConflicts:0,distantCaptions:0,unassessedContrast:0,
    assessedWordSplits:-11,smallestLabelPx:-5.821};
  const evaluate=async({candidates})=>({sameTopology:true,entries:Object.keys(candidates).map((id,index)=>({
    id,labels:11,image:"fixture",quality:index===0 ? quality : index===1 ?
      {...quality,smallLabels:0,smallestLabelPx:-12.5,obstacleContacts:0} :
      {...quality,smallLabels:0,smallestLabelPx:-15.5,crossingPointCount:1},
  }))});
  const result=await reviewNativeLayout(original,evaluate,{allowDirectionChange:true});
  assert.equal(result.selected,"readable-lr");
  assert.equal(result.minimumBefore,5.821);
  assert.equal(result.minimumAfter,12.5);
  assert.deepEqual(result.document.edges,original.edges);
  const unmeasured=await reviewNativeLayout(original,async({candidates})=>({sameTopology:true,
    entries:Object.keys(candidates).map(id=>({id,labels:11,quality:null}))}));
  assert.equal(unmeasured.reason,"incomplete_measurement");
  assert.equal(unmeasured.document,null);
  assert.ok(layoutRequest("Improve readability. Preserve every relationship."));
  assert.ok(layoutRequest("Increase text size without clipping."));
  assert.ok(!layoutRequest("Improve readability and rename every node."));
});

test("compound alternatives retain ordered nested membership and authored layout settings",async()=>{
  const blank={...buildRecovery(),nodes:[],edges:[]};
  const source=compileAgentTopology(blank,{groups:["Operations",["Verification",1],"Archive"],
    nodes:[["Receive",1],["Verify observation",2],["Archive record",3]],
    connections:[[1,2,"Verify received checksum"],[2,3,"Archive verified record"]]}).document;
  for (const edge of source.edges) {
    edge.EdgeParams.label_offset_x=0;
    edge.EdgeParams.label_offset_y=0;
  }
  const result=await reviewNativeLayout(source,async({candidates})=>{
    const compact=candidates["compact-groups"];
    const alternate=candidates["compact-alternate"];
    assert.ok(compact);
    assert.ok(alternate);
    assert.deepEqual(compact.nodes.map(node=>[node.id,node.NodeParams.parent]),
      source.nodes.map(node=>[node.id,node.NodeParams.parent]));
    assert.deepEqual(compact.edges,source.edges);
    assert.deepEqual(compact.LayoutParams,source.LayoutParams);
    assert.deepEqual(alternate.edges,source.edges);
    assert.deepEqual(alternate.LayoutParams,{...source.LayoutParams,direction:"TB"});
    return {sameTopology:true,entries:Object.keys(candidates).map(id=>({id,labels:6,quality:null}))};
  },{allowDirectionChange:true});
  assert.equal(result.reason,"incomplete_measurement");
});

test('flowchart sizing reserves space for sloped walls without changing shapes or routes',()=>{
 const flow=makeTemplate('approval');
 for(const edge of flow.edges)edge.label='';
 const original=structuredClone(flow);
 const layouts=visualLayoutCandidates(flow,{allowDirectionChange:true});
 assert.equal(layouts.length,2);
 for(const option of layouts){
   const d=option.document;
   assert.deepEqual(d.edges,flow.edges);
   assert.deepEqual(d.nodes.map(n=>[n.id,n.label,n.NodeParams.shape]),flow.nodes.map(n=>[n.id,n.label,n.NodeParams.shape]));
   const gate=d.nodes.find(n=>n.NodeParams.shape==='diamond');
   assert.ok(gate.NodeParams.height>=90);
   assert.ok(gate.NodeParams.width>=200);
 }
 assert.deepEqual(flow,original);
});
