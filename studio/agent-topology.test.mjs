import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {recoveryRegions} from "../tests/fixtures/prepared-recovery-regions.mjs";

const packed=await build({stdin:{contents:`
  export {compileAgentTopology,compilePreparedTopology,parsePreparedTopology,preparedTopologyFormat,preparedTopologyLimits,topologyPlanningPrompt} from "./studio/agent-topology.mjs";
  export {makeTemplate} from "./js/templates.js";
  export {parseData,stringifyData} from "./js/model.js";
`,resolveDir:fileURLToPath(new URL("../",import.meta.url))},
  platform:"node",format:"esm",bundle:true,write:false});
const work=await mkdtemp(join(tmpdir(),"diagramengine-topology-test-"));
const file=join(work,"agent-topology.mjs");
await writeFile(file,packed.outputFiles[0].text);
const {compileAgentTopology,compilePreparedTopology,parsePreparedTopology,preparedTopologyFormat,preparedTopologyLimits,
  topologyPlanningPrompt,makeTemplate,parseData,stringifyData}=await import(pathToFileURL(file));
await unlink(file);
await rmdir(work);

const blank=()=>({...makeTemplate("approval","Source title"),nodes:[],edges:[],metadata:{
  authored:"keep this", exact:[-0,Number.MIN_VALUE,1.2345678901234567],
}});

test("the compact single-group planner preserves nested native topology, captions, directions and precision",()=>{
  const original=blank(), prior=structuredClone(original);
  const proposal={title:"Field assay quality gates",direction:"TB",publication:true,
    groups:[["Laboratory"],["Assay",1],"Reporting"],
    nodes:[["Sample intake","terminator",1],["Control wells",2],["QC decision","diamond",2],
      ["Results store","database",3],["Batch released","note",3]],
    connections:[[1,2,"register"],[2,3],[3,4,"Pass"],[3,2,"Repeat"],[4,5,"approved","bidirectional"]]};
  const {document,objectives}=compileAgentTopology(original,proposal);
  assert.deepEqual(original,prior);
  assert.deepEqual(objectives,{nodes:5,groups:3,connections:5,direction:"TB",publicationRequested:true});
  assert.equal(document.title,proposal.title);
  assert.equal(document.id,prior.id);
  assert.deepEqual(document.metadata,prior.metadata);
  assert.equal(document.LayoutParams.direction,"TB");
  assert.deepEqual(document.nodes.map(({label,NodeParams:p})=>[label,p.shape,p.parent]),[
    ["Laboratory","group",null],["Assay","group","generated-group-1"],["Reporting","group",null],
    ["Sample intake","terminator","generated-group-1"],["Control wells","roundrect","generated-group-2"],
    ["QC decision","diamond","generated-group-2"],["Results store","database","generated-group-3"],
    ["Batch released","note","generated-group-3"],
  ]);
  assert.deepEqual(document.edges.map(({source,target,label,EdgeParams:p})=>[
    source,target,label,p.direction,p.routing,
  ]),proposal.connections.map(([source,target,caption="",direction="directed"])=>[
    "generated-node-"+source,"generated-node-"+target,caption,direction,"orthogonal",
  ]));
  const byId=new Map(document.nodes.map(node=>[node.id,node.NodeParams]));
  for (const {NodeParams:p} of document.nodes) {
    if (p.parent===null) continue;
    const parent=byId.get(p.parent);
    assert.ok(p.x>=0 && p.y>=document.LayoutParams.header);
    assert.ok(p.x+p.width<=parent.width && p.y+p.height<=parent.height);
  }
  assert.deepEqual(parseData(stringifyData(document)),document);
  assert.deepEqual(compileAgentTopology(original,proposal).document,document);
});

test("the compact ungrouped response retains stable ordinal identities and explicit publication intent",()=>{
  const original=blank();
  const {document,objectives}=compileAgentTopology(original,{nodes:["Collect","Review"],connections:[[1,2]]});
  assert.deepEqual(document.nodes.map(node=>[node.id,node.label]),[["generated-node-1","Collect"],["generated-node-2","Review"]]);
  assert.equal(document.edges[0].id,"generated-edge-1");
  assert.equal(document.title,original.title);
  assert.equal(objectives.publicationRequested,false);
  assert.ok(document.nodes[1].NodeParams.x>document.nodes[0].NodeParams.x);
  assert.throws(()=>compileAgentTopology(document,{nodes:["Replacement"],connections:[]}),/blank editable/);
  const prompt=topologyPlanningPrompt("Show the publications database.");
  assert.match(prompt,/true only when the user expressly asks/);
  assert.match(prompt,/"request":"Show the publications database\."/);
});

test("native batching admits more than twenty actions while preserving every declared relationship",()=>{
  const nodes=Array.from({length:24},(_,i)=>"Station "+(i+1));
  const connections=nodes.slice(1).map((_,i)=>[i+1,i+2]);
  const {document}=compileAgentTopology(blank(),{nodes,connections});
  assert.equal(document.nodes.length,24);
  assert.equal(document.edges.length,23);
  assert.deepEqual(document.edges.map(edge=>[edge.source,edge.target]),
    connections.map(([from,to])=>["generated-node-"+from,"generated-node-"+to]));
  assert.throws(()=>compileAgentTopology(blank(),{nodes:Array(51).fill("Station"),connections:[]}),/50 total nodes/);
});

test("a wide multi-stage plan remains contained at the interactive node bound",()=>{
  const stages=["Collection","Normalization","Verification","Archival","Delivery"];
  const groups=stages.map((stage,i)=>i>0 ? [stage,1] : stage);
  const nodes=stages.flatMap((stage,i)=>Array.from({length:9},(_,j)=>[stage+" "+(j+1),i+1]));
  const connections=nodes.slice(1).map((_,i)=>[i+1,i+2]);
  const {document,objectives}=compileAgentTopology(blank(),{groups,nodes,connections,direction:"TB"});
  assert.equal(document.nodes.length,50);
  assert.equal(objectives.connections,44);
  assert.equal(objectives.nestedDirection,"LR");
  assert.equal(document.LayoutParams.direction,"TB");
  const lab=new Map(document.nodes.map(node=>[node.id,node]));
  for (const {NodeParams:child} of document.nodes) {
    if (child.parent===null) continue;
    const parent=lab.get(child.parent).NodeParams;
    assert.ok(child.x>=0 && child.x+child.width<=parent.width);
    assert.ok(child.y>=0 && child.y+child.height<=parent.height);
  }
});

test("a malformed plan refuses before constructing a native candidate",()=>{
  const base={nodes:["Entry","Review"],connections:[[1,2]]};
  for (const [change,expected] of [
    [{command:"run"},/listed optional fields/],
    [{direction:"right"},/supported layout direction/],
    [{publication:"yes"},/boolean publication/],
    [{groups:[["Parent",2],["Child",1]],nodes:[["Entry","roundrect",1],"Review"]},/cyclic parent chain/],
    [{groups:["Empty"]},/no declared members/],
    [{nodes:[["Entry","rectangle",2],"Review"],groups:["One"]},/unknown group/],
    [{nodes:[["Entry","group"],"Review"]},/unsupported shape/],
    [{connections:[[1,"2"]]},/unknown node number/],
    [{connections:[[1,3]]},/unknown node number/],
    [{connections:[[1,2,"Pass","sideways"]]},/invalid caption or direction/],
    [{connections:[[1,2],[1,2,"","directed"]]},/duplicates/],
    [{connections:[[1,2,"both","bidirectional"],[2,1,"both","bidirectional"]]},/duplicates/],
  ]) assert.throws(()=>compileAgentTopology(blank(),{...base,...change}),expected);
  const original=blank();
  original.InteractionParams.connectable=false;
  assert.throws(()=>compileAgentTopology(original,base),/Connection editing is disabled/);
});

for (const size of [50,100,200]) test(`explicit prepared recovery authoring preserves ${size} declared native shapes`,t=>{
  const initial=blank(), before=stringifyData(initial);
  const proposal=recoveryRegions(size,preparedTopologyFormat);
  const prepared=parsePreparedTopology(JSON.stringify(proposal));
  const start=performance.now();
  const {document,objectives}=compilePreparedTopology(initial,prepared);
  const compileMs=performance.now()-start;
  assert.equal(stringifyData(initial),before);
  assert.deepEqual(prepared,proposal);
  assert.equal(document.nodes.length,size);
  assert.equal(objectives.connections,proposal.connections.length);
  assert.equal(objectives.groups,proposal.groups.length);
  assert.equal(document.LayoutParams.direction,"TB");
  assert.equal(document.title,proposal.title);
  assert.equal(document.id,initial.id);
  assert.deepEqual(document.metadata,initial.metadata);
  const groupId=i=>i===null?null:"generated-group-"+i;
  const nodeId=i=>"generated-node-"+i;
  assert.deepEqual(document.nodes.map(item=>[item.id,item.label,item.NodeParams.parent]),[
    ...proposal.groups.map((group,i)=>[groupId(i+1),typeof group==="string"?group:group[0],
      groupId(typeof group==="string"?null:group[1])]),
    ...proposal.nodes.map(([label,parent],i)=>[nodeId(i+1),label,groupId(parent)]),
  ]);
  assert.deepEqual(document.edges.map(edge=>[edge.source,edge.target,edge.label,edge.EdgeParams.direction]),proposal.connections.map(
    ([source,target,caption="",direction="directed"])=>[nodeId(source),nodeId(target),caption,direction],
  ));
  const parents=new Map(document.nodes.map(item=>[item.id,item.NodeParams]));
  for (const {NodeParams:child} of document.nodes) if (child.parent!==null) {
    const parent=parents.get(child.parent);
    assert.ok(child.x>=0 && child.x+child.width<=parent.width);
    assert.ok(child.y>=document.LayoutParams.header && child.y+child.height<=parent.height);
  }
  const serialized=stringifyData(document);
  assert.deepEqual(parseData(serialized),document);
  t.diagnostic(JSON.stringify({shapes:size,connectors:document.edges.length,groups:objectives.groups,
    compile_ms:Number(compileMs.toFixed(1)),native_bytes:Buffer.byteLength(serialized)}));
});

test("prepared data is explicit and keeps the model's graph limit and native refusal behavior",()=>{
  assert.equal(parsePreparedTopology("Build a recovery network."),null);
  assert.equal(parsePreparedTopology('{"title":"Ordinary data"}'),null);
  assert.throws(()=>parsePreparedTopology('{"format":"'+preparedTopologyFormat+'","nodes":[],"nodes":[]}'),/Duplicate JSON key/);
  assert.throws(()=>parsePreparedTopology('{"format":"'+preparedTopologyFormat+'","title":"'+
    '長'.repeat(preparedTopologyLimits.bytes/3+1)+'"}'),/128 KiB/);
  const prepared=recoveryRegions(100,preparedTopologyFormat);
  assert.throws(()=>compileAgentTopology(blank(),prepared),/listed optional fields/);
  const {format,...inferred}=prepared;
  assert.throws(()=>compileAgentTopology(blank(),inferred),/50 total nodes/);
  assert.throws(()=>compilePreparedTopology(blank(),inferred),/explicit user request/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,connections:[[1,"2"]]}),/unknown node number/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,connections:Array(401).fill([1,2])}),/400 connections/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,groups:Array(25).fill("Region")}),/24 groups/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,nodes:Array(201).fill("Station")}),/200 total nodes/);
});
