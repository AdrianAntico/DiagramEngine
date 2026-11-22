import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";

const packed=await build({stdin:{contents:`
  export {compileAgentTopology,topologyPlanningPrompt} from "./studio/agent-topology.mjs";
  export {makeTemplate} from "./js/templates.js";
  export {parseData,stringifyData} from "./js/model.js";
`,resolveDir:fileURLToPath(new URL("../",import.meta.url))},
  platform:"node",format:"esm",bundle:true,write:false});
const work=await mkdtemp(join(tmpdir(),"diagramengine-topology-test-"));
const file=join(work,"agent-topology.mjs");
await writeFile(file,packed.outputFiles[0].text);
const {compileAgentTopology,topologyPlanningPrompt,makeTemplate,parseData,stringifyData}=await import(pathToFileURL(file));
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
