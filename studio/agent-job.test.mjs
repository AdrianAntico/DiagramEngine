import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {semanticAuthoring} from "../tests/fixtures/studio-semantic-authoring.mjs";
import {studioLiveAuthoring} from "../tests/fixtures/studio-live-authoring.mjs";

const module = await build({stdin:{contents:`
  export {evidencedRepairs,runStudioAgent} from "./studio/agent-job.mjs";
  export {stagedTopologySource} from "./studio/agent-topology.mjs";
  export {makeTemplate} from "./js/templates.js";
  export {newNode,newEdge} from "./js/model.js";
  export {planOperatorActions} from "./js/operator.js";
`,resolveDir:fileURLToPath(new URL("../",import.meta.url))},
  platform:"node",format:"esm",bundle:true,write:false});
const work=await mkdtemp(join(tmpdir(),"diagramengine-agent-test-"));
const bundle=join(work,"agent.mjs");
await writeFile(bundle,module.outputFiles[0].text);
const {evidencedRepairs,runStudioAgent,stagedTopologySource,makeTemplate,newNode,newEdge,planOperatorActions}=await import(pathToFileURL(bundle));
await unlink(bundle);
await rmdir(work);

const model = "fixture:1";
const packet=(value,provider="ollama")=>({ok:true,provider,local:true,model,text:JSON.stringify(value),
  finish_reason:"stop",usage:{input_tokens:1,output_tokens:2,total_duration_ns:3}});

test("a 200-object prose task refuses before invoking the model or renderer",async()=>{
  const task=studioLiveAuthoring.find(({id})=>id==="transit-network-200");
  let invoked=0;
  const unexpected=()=>{invoked++;};
  await assert.rejects(runStudioAgent({
    document:{...makeTemplate("approval","Untitled"),nodes:[],edges:[]},
    request:task.request,model,provider:"ollama",selection:{nodes:[],edges:[]},whole:true,vision:false,
    infer:unexpected,capture:unexpected,compilePrepared:unexpected,
  }),/100 shapes including groups and 160 connections.*prepared topology/);
  assert.equal(invoked,0);
});
const call=(tool,args={})=>({tool,arguments:args});
const png="iVBORw0KGgoAAAAAAAAAAA";

function overlapping() {
  const doc=makeTemplate("approval");
  const [left,right]=doc.nodes;
  right.NodeParams={...right.NodeParams,x:left.NodeParams.x,y:left.NodeParams.y};
  return {doc,left,right,scope:{nodes:[right.id],edges:[]}};
}

function largeSelectionFixture(count=200) {
  const doc=makeTemplate("approval","Quarterly operations");
  const ids=Array.from({length:count},(_,i)=>i===0 ? 1 : i===1 ? "1" : "item-"+i);
  doc.nodes=ids.map((id,i)=>newNode(id,"Review station "+i,(i%10)*225,Math.floor(i/10)*105));
  doc.edges=ids.slice(1).map((id,i)=>newEdge("route-"+i,ids[i],id));
  return {doc,scope:{nodes:[1],edges:[]}};
}

function selectionCapture({node_ids,edge_ids},quality=null) {
  return {image:png,receipt:{scope:"selection",node_ids,edge_ids,quality,image_sha256:"selection"}};
}

test("a 200-node selection receives a detached typed edit and two bounded native crops",async()=>{
  const {doc,scope}=largeSelectionFixture(), prior=structuredClone(doc);
  const captures=[];
  const result=await runStudioAgent({document:doc,request:"Please make the selected label 'Review summary' and emphasize it.",
    model,provider:"ollama",selection:scope,whole:false,vision:false,
    infer:async payload=>{
      const brief=JSON.parse(payload.prompt.split("\n").at(-1));
      assert.deepEqual(brief.records.nodes.map(({id,label})=>[id,label]),[["@n1","Review station 0"]]);
      assert.deepEqual(brief.records.edges,[]);
      assert.deepEqual(brief.advanced,[]);
      assert.equal(payload.images,undefined);
      assert.ok(!payload.prompt.includes("Review station 199"));
      return packet(call("patch",{actions:[
        {action_type:"set_label",kind:"node",id:"@n1",label:"Review summary"},
        {action_type:"set_style",kind:"node",ids:["@n1"],style:{font_weight:700}},
      ]}));
    },
    capture:async input=>{
      captures.push([input.width,input.height,input.timeout,input.node_ids,input.edge_ids]);
      assert.equal(input.document.nodes.length,200);
      assert.deepEqual(input.document.edges,prior.edges);
      return selectionCapture(input);
    },
  });
  assert.deepEqual(captures,[[800,520,14,[1],[]],[800,520,14,[1],[]]]);
  assert.equal(result.receipt.turns,1);
  assert.equal(result.receipt.reason,"selected_text_review");
  assert.deepEqual(result.receipt.preview,{scope:"selection",node_ids:[1],edge_ids:[],evidence:"native_label_fit_and_selection_image"});
  assert.match(result.receipt.warnings[0],/selection preview/);
  assert.deepEqual(result.changes.map(({id,kind})=>[id,kind]),[[1,"node"]]);
  assert.deepEqual(result.document.nodes[0],{...prior.nodes[0],label:"Review summary",
    NodeStyleParams:{...prior.nodes[0].NodeStyleParams,font_weight:700}});
  assert.deepEqual(result.document.nodes.slice(1),prior.nodes.slice(1));
  assert.deepEqual(result.document.edges,prior.edges);
  assert.deepEqual(doc,prior);
});

test("a large selected child uses the exact native rename path and retains its unselected container",async()=>{
  const {doc,scope}=largeSelectionFixture(199);
  const container=newNode("group-1","Operations",0,0,"group");
  doc.nodes[0].NodeParams.parent=container.id;
  doc.nodes.push(container);
  let captures=0;
  const result=await runStudioAgent({document:doc,request:"Rename Review station 0 to Review log.",
    provider:"ollama",selection:scope,whole:false,vision:false,
    infer:async()=>assert.fail("An exact selected rename needs no provider."),
    capture:async input=>{captures++;return selectionCapture(input);},
  });
  assert.equal(result.receipt.reason,"explicit_operations_verified");
  assert.equal(result.receipt.turns,0);
  assert.equal(captures,2);
  assert.deepEqual(result.changes,[{kind:"node",id:1,change:"updated",
    before:{label:"Review station 0"},after:{label:"Review log"}}]);
  assert.deepEqual(result.document.nodes[0].NodeParams,doc.nodes[0].NodeParams);
  assert.deepEqual(result.document.nodes.slice(1),doc.nodes.slice(1));
  assert.deepEqual(result.document.edges,doc.edges);
});

test("large selection refuses outside edits, geometry changes and labels that need additional room",async()=>{
  const {doc,scope}=largeSelectionFixture(), prior=structuredClone(doc);
  const responses=[
    {action_type:"set_label",kind:"node",id:"1",label:"The string identity is not selected"},
    {action_type:"set_geometry",id:"@n1",geometry:{x:1}},
    {action_type:"set_style",kind:"node",ids:["@n1"],style:{opacity:0}},
    {action_type:"set_label",kind:"node",id:"@n1",label:"A long label repeated until the selected shape cannot contain it. ".repeat(8)},
  ];
  let captures=0;
  const result=await runStudioAgent({document:doc,request:"Review the selected box.",model,provider:"ollama",
    selection:scope,whole:false,vision:false,maxTurns:4,
    infer:async()=>packet(call("patch",{actions:[responses.shift()]})),
    capture:async input=>{captures++;return selectionCapture(input);},
  });
  assert.deepEqual(result.receipt.trace.map(({status})=>status),["refused","refused","refused","refused"]);
  assert.match(result.receipt.trace[0].message,/unselected node/);
  assert.match(result.receipt.trace[2].message,/shape labels, typeface, text size, and text weight/);
  assert.match(result.receipt.trace[3].message,/needs more room/);
  assert.equal(captures,1);
  assert.equal(result.changed,false);
  assert.deepEqual(result.document,prior);
});

test("selected text keeps measured coverage and refuses an unscoped native response",async()=>{
  const {doc,scope}=largeSelectionFixture(75);
  const options={document:doc,request:"Make the selected heading read 'Review packet'.",model,provider:"ollama",
    selection:scope,whole:false,vision:false,maxTurns:1,infer:async()=>packet(call("patch",{actions:[
      {action_type:"set_label",kind:"node",id:"@n1",label:"Review packet"},
    ]}))};
  let captures=0;
  const result=await runStudioAgent({...options,capture:async input=>selectionCapture(input,
    {scope:"full-page-fit",labels:75,clipped_labels:captures++})});
  assert.equal(result.changed,false);
  assert.match(result.receipt.trace[0].message,/loss of measured readability/);
  assert.equal(captures,2);
  assert.deepEqual(result.receipt.preview.evidence,"native_label_fit_and_full_page_metrics");
  await assert.rejects(runStudioAgent({...options,capture:async input=>({
    ...selectionCapture(input),receipt:{scope:"page",image_sha256:"full-page"},
  })}),/exact selected objects/);
});

test("large text selection retains cancellation and keeps whole, vision, and container bounds",async()=>{
  const {doc,scope}=largeSelectionFixture();
  const request="Review the selected shape.";
  const options={document:doc,request,model,provider:"ollama",selection:scope,whole:false,vision:false};
  const unexpected=()=>assert.fail("The refused scope must not reach the model or renderer.");
  for (const changes of [
    {whole:true}, {vision:true}, {refineOnly:true}, {document:largeSelectionFixture(201).doc},
    {selection:{nodes:doc.nodes.slice(0,9).map(({id})=>id),edges:[]}},
    {document:{...doc,nodes:[newNode(1,"Container",0,0,"group"),...doc.nodes.slice(1)]}},
  ]) await assert.rejects(runStudioAgent({...options,...changes,infer:unexpected,capture:unexpected}),
    /at most 50 nodes|up to 200 nodes|up to eight|individual shapes/);

  const cancellation=new AbortController();
  let calls=0;
  await assert.rejects(runStudioAgent({...options,signal:cancellation.signal,
    infer:async()=>{calls++;cancellation.abort(Error("selection canceled"));return packet(call("finish"));},
    capture:async input=>selectionCapture(input),
  }),/selection canceled/);
  assert.equal(calls,1);
});

test("a vision model sees production bytes and a measured native correction survives a refused edit",async()=>{
  const {doc,left,right,scope}=overlapping(), original=structuredClone(doc);
  const far=Math.max(...doc.nodes.map(node=>node.NodeParams.x+node.NodeParams.width))+100;
  const responses=[
    call("patch",{actions:[{action_type:"set_geometry",id:left.id,geometry:{x:999}}]}),
    call("patch",{actions:[{action_type:"set_geometry",id:right.id,geometry:{x:far}}]}),
    call("patch",{actions:[{action_type:"set_geometry",id:right.id,geometry:{x:left.NodeParams.x}}]}),
    call("finish"),
  ];
  const phases=[], rendered=[];
  const result=await runStudioAgent({document:doc,request:"Separate the overlapping selected node.",
    model,provider:"ollama",selection:scope,whole:false,vision:true,refineOnly:true,
    infer:async request=>{assert.deepEqual(request.images,[png]); return packet(responses.shift());},
    capture:async ({document})=>{rendered.push(document.nodes[1].NodeParams.x);return {image:png,receipt:{image_sha256:String(rendered.length)}};},
    onProgress:({phase})=>phases.push(phase)});
  assert.deepEqual(doc,original);
  assert.equal(result.receipt.initial.overlaps>=1,true);
  assert.ok(result.receipt.final.overlaps < result.receipt.initial.overlaps);
  assert.deepEqual(result.document.edges,doc.edges);
  assert.deepEqual(result.document.nodes[0],left);
  assert.equal(result.document.nodes[1].NodeParams.x,far);
  assert.deepEqual(result.receipt.trace.map(item=>item.status),["refused","accepted","refused"]);
  assert.equal(result.receipt.reason,"finished");
  assert.equal(rendered.length,2);
  assert.ok(phases.includes("inspect") && phases.includes("accepted"));
});

test("text construction and publication are native while the host alone owns export",async()=>{
  const doc={...makeTemplate("approval","Intake"),nodes:[],edges:[]};
  const replies=[{nodes:["Intake","Review"],connections:[[1,2]]},call("prepare_publication"),call("finish")];
  const result=await runStudioAgent({document:doc,request:"Create an intake and review flow and prepare slides.",
    model,provider:"lm_studio",selection:{nodes:[],edges:[]},whole:true,vision:false,
    infer:async request=>{assert.equal(request.provider,"lm_studio");assert.equal(request.images,undefined);
      return packet(replies.shift(),"lm_studio");},
    capture:async ()=>({image:png,receipt:{image_sha256:"native"}})});
  assert.equal(doc.nodes.length,0);
  assert.equal(result.document.nodes.length,2);
  assert.equal(result.document.edges.length,1);
  assert.ok(result.publication.pages.length>=2);
  assert.deepEqual(result.publication.pages.at(-1).nodes,result.document.nodes);
});

test("repeated invalid calls, wrong-provider receipts, and cancellation cannot replace the incumbent",async()=>{
  const {doc,scope}=overlapping();
  const args={document:doc,request:"Review this diagram.",model,provider:"ollama",selection:scope,whole:false,
    vision:false,capture:async ()=>({image:png,receipt:{image_sha256:"baseline"}})};
  const repeated=await runStudioAgent({...args,infer:async()=>packet(call("execute",{code:"forbidden"}))});
  assert.equal(repeated.changed,false);
  assert.equal(repeated.receipt.reason,"repeated_tool");
  const wrong=await runStudioAgent({...args,maxTurns:1,infer:async()=>packet(call("finish"),"lm_studio")});
  assert.equal(wrong.receipt.trace[0].status,"refused");
  const signal=new AbortController();
  await assert.rejects(runStudioAgent({...args,signal:signal.signal,
    infer:async()=>{signal.abort(Error("canceled"));return packet(call("finish"));}}),/canceled/);
});

test("the retained native Operator geometry and scope also govern the agent",()=>{
  const {doc,left,right,scope}=overlapping();
  assert.throws(()=>planOperatorActions(doc,[{action_type:"set_geometry",id:right.id,geometry:{shape:"note"}}],
    {scope}),/Unsupported operator field/);
  assert.throws(()=>planOperatorActions(doc,[{action_type:"set_geometry",id:left.id,geometry:{x:12}}],{scope}),
    /unselected/);
});

test("the repair menu addresses measured overlap without moving another node",()=>{
  const {doc,left,right,scope}=overlapping();
  const [repair]=evidencedRepairs(doc,scope);
  assert.equal(repair.action.id,right.id);
  const {document}=planOperatorActions(doc,[repair.action],{scope});
  assert.deepEqual(document.nodes[0],left);
  assert.deepEqual(document.edges,doc.edges);
  assert.ok(document.nodes[1].NodeParams.x!==left.NodeParams.x||document.nodes[1].NodeParams.y!==left.NodeParams.y);
});

test("a locally prepared source revision enters detached refinement and remains optional until Apply",async()=>{
  const {doc}=overlapping(), incoming=structuredClone(doc);
  incoming.nodes[0].label="Updated from manifest";
  const result=await runStudioAgent({document:doc,preparedDocument:incoming,request:"Inspect the source update.",
    model,provider:"ollama",selection:{nodes:[],edges:[]},whole:true,vision:false,refineOnly:true,
    infer:async()=>packet(call("finish")),
    capture:async ()=>({image:png,receipt:{image_sha256:"capture"}})});
  assert.equal(result.changed,true);
  assert.equal(result.document.nodes[0].label,"Updated from manifest");
  assert.notEqual(doc.nodes[0].label,incoming.nodes[0].label);
  assert.equal(result.receipt.trace[0].tool,"prepared_source");
});

test("a lower route count cannot hide reduced production measurement coverage",async()=>{
  const {doc,right,scope}=overlapping();
  const far=Math.max(...doc.nodes.map(node=>node.NodeParams.x+node.NodeParams.width))+100;
  const responses=[call("patch",{actions:[{action_type:"set_geometry",id:right.id,geometry:{x:far}}]}),call("finish")];
  const result=await runStudioAgent({document:doc,request:"Separate the selected node.",
    model,provider:"ollama",selection:scope,whole:false,vision:false,refineOnly:true,
    infer:async ()=>packet(responses.shift()),
    capture:async ({document})=>{
      const moved=document.nodes[1].NodeParams.x===far;
      return {image:png,receipt:{quality:{labels:doc.nodes.length,unassessed_clips:0,
        routes_assessed:moved?1:2,routes_unsupported:moved?1:0,crossing_pairs:moved?0:1,
        crossing_search_complete:true}}};
    }});
  assert.equal(result.changed,false);
  assert.match(result.receipt.trace[0].message,/did not improve/);
});

test("a provider disconnect preserves the last verified candidate for review",async()=>{
  const {doc,right,scope}=overlapping();
  const far=Math.max(...doc.nodes.map(node=>node.NodeParams.x+node.NodeParams.width))+100;
  let calls=0;
  const result=await runStudioAgent({document:doc,request:"Separate the selected node.",
    model,provider:"ollama",selection:scope,whole:false,vision:false,refineOnly:true,
    infer:async ()=>{
      if (calls++) throw Error("Transport disconnected");
      return packet(call("patch",{actions:[{action_type:"set_geometry",id:right.id,geometry:{x:far}}]}));
    },
    capture:async ()=>({image:png,receipt:{image_sha256:"capture"}})});
  assert.equal(result.changed,true);
  assert.equal(result.document.nodes[1].NodeParams.x,far);
  assert.equal(result.receipt.reason,"followup_unavailable");
  assert.deepEqual(result.receipt.trace.map(item=>item.status),["accepted","refused"]);
});

test("moving a selected container requires selecting descendants whose world positions change",async()=>{
  const doc=makeTemplate("approval");
  const first=doc.nodes[0].id, second=doc.nodes[1].id;
  const {document}=planOperatorActions(doc,[{action_type:"group",ids:[first,second],id:"container",label:"Container"}]);
  const container=document.nodes.find(node=>node.id==="container");
  const responses=[call("patch",{actions:[{action_type:"set_geometry",id:container.id,geometry:{x:container.NodeParams.x+60}}]}),
    call("finish")];
  const result=await runStudioAgent({document,request:"Move this container.",
    model,provider:"ollama",selection:{nodes:[container.id],edges:[]},whole:false,vision:false,
    infer:async ()=>packet(responses.shift()),capture:async ()=>({image:png,receipt:{image_sha256:"capture"}})});
  assert.equal(result.changed,false);
  assert.match(result.receipt.trace[0].message,/affected descendant/);
});

test("explicit directed declarations compile without model calls or invented relationships",async()=>{
  const doc={...makeTemplate("approval"),nodes:[],edges:[]};
  const result=await runStudioAgent({document:doc,model,provider:"ollama",whole:true,vision:false,
    selection:{nodes:[],edges:[]},
    request:"Build a processing graph with these four exact labels: Cryostat, Detector, Quality gate, Archive. Draw only these directed links: Cryostat to Detector; Detector to Quality gate and Archive.",
    infer:async()=>{throw Error("A declared graph already supplies every element.");},
    capture:async()=>({image:png,receipt:{image_sha256:"capture",quality:{small_labels:0}}})});
  assert.equal(result.receipt.turns,0);
  assert.deepEqual(result.document.nodes.map(({label})=>label),["Cryostat","Detector","Quality gate","Archive"]);
  assert.deepEqual(result.document.edges.map(({source,target})=>[source,target]),[[1,2],[2,3],[2,4]].map(pair=>
    pair.map(index=>"generated-node-"+index)));
});

function frozenConnections(task,prompt) {
  const {requirements}=JSON.parse(prompt.split("\n").at(-1));
  const units=new Map(requirements.map(([number,sentence])=>[sentence,number]));
  return task.links.filter(([, ,sentence])=>units.has(sentence)).map(([from,to,sentence])=>[from,to,units.get(sentence)]);
}

test("a local correction revisits only the rejected requirement and revalidates the combined native plan",async()=>{
  const original={...makeTemplate("approval"),nodes:[],edges:[]};
  const request=[
    "Draw exactly 12 components with exactly 3 directed connections. The two named sections are containers.",
    "Water circuit: Inlet, Filter, Meter, Monitor, Terminal, Summary.",
    "Backup circuit: Pump, Relay, Intake, Outlet, Warning, Result.",
    "Filter depends on Inlet. Relay depends on Pump. Meter feeds Monitor.",
  ].join("\n");
  const asked=[];
  const result=await runStudioAgent({document:original,request,model,provider:"ollama",whole:true,vision:false,
    selection:{nodes:[],edges:[]},capture:async()=>({image:png,receipt:{image_sha256:"capture",quality:{small_labels:0}}}),
    infer:async ({prompt})=>{
      const data=JSON.parse(prompt.split("\n").at(-1));
      const queries=data.requirements.filter(([,line])=>line.includes("depends on"));
      asked.push(queries.map(([,line])=>line));
      return packet({connections:queries.map(([id,line])=>line.startsWith("Filter") ?
        ["Inlet","Filter",id] : [asked.length===1?"Unstated pump":"Pump","Relay",id])});
    }});
  assert.deepEqual(asked,[["Filter depends on Inlet.","Relay depends on Pump."],["Relay depends on Pump."]]);
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.deepEqual(result.document.edges.map(edge=>[names.get(edge.source),names.get(edge.target)]).sort(),
    [["Meter","Monitor"],["Inlet","Filter"],["Pump","Relay"]].sort());
  assert.equal(original.nodes.length,0);
});

for (const [taskIndex,task] of semanticAuthoring.entries()) test(`staged authoring preserves all names, hierarchy and links on ${task.id}`,async t=>{
  const blank={...makeTemplate("approval"),nodes:[],edges:[]};
  const prompts=[];
  let repaired=false;
  const result=await runStudioAgent({document:blank,model,provider:"ollama",whole:true,vision:false,
    selection:{nodes:[],edges:[]},request:task.request,
    infer:async ({prompt,images})=>{
      assert.equal(images,undefined);
      prompts.push(prompt);
      if (prompt.startsWith("List the editable")) return packet(task.inventory);
      const connections=frozenConnections(task,prompt);
      if (taskIndex===0 && !repaired) {
        repaired=true;
        return packet({connections:connections.slice(0,-1)});
      }
      return packet({connections});
    },
    capture:async ({document})=>{
      assert.equal(document.nodes.length,task.inventory.nodes.length+task.inventory.groups.length);
      assert.equal(document.edges.length,task.links.length);
      return {image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}};
    }});
  const {document,receipt}=result;
  assert.equal(blank.nodes.length,0);
  assert.equal(receipt.reason,"staged_topology_verified");
  assert.equal(receipt.calls.filter(call=>call.purpose==="topology_inventory").length,1);
  assert.deepEqual(receipt.calls.map(call=>call.purpose),taskIndex===1 ? ["topology_inventory","topology_relationships"] :
    ["topology_inventory","topology_relationships","topology_relationships"]);
  if (taskIndex===0) {
    assert.match(prompts.at(-1),/exactly 13 connections/);
    assert.equal(receipt.trace[0].status,"refused");
  }
  const names=new Map(document.nodes.map(node=>[node.id,node.label]));
  const groupNames=task.inventory.groups.map(group=>Array.isArray(group)?group[0]:group);
  assert.deepEqual(document.nodes.map(node=>[node.label,names.get(node.NodeParams.parent)??null]),
    [...task.inventory.groups.map(group=>Array.isArray(group)?[group[0],groupNames[group[1]-1]]:[group,null]),
      ...task.inventory.nodes.map(([name,group])=>[name,groupNames[group-1]])]);
  assert.deepEqual(document.edges.map(edge=>[names.get(edge.source),names.get(edge.target),edge.EdgeParams.direction]).sort(),
    task.links.map(([a,b])=>[a,b,"directed"]).sort());
  t.diagnostic(JSON.stringify({objects:document.nodes.length,connectors:document.edges.length,turns:receipt.turns,
    purposes:receipt.calls.map(call=>call.purpose),wall_ms:receipt.elapsed_ms,captures:receipt.captures.length}));
});

test("staged plans refuse an ungrounded component or a provider attempt to reverse a retained relationship",async()=>{
  const task=semanticAuthoring[1], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const options={document:original,model,provider:"ollama",whole:true,vision:false,request:task.request,
    selection:{nodes:[],edges:[]},maxTurns:2,capture:async()=>assert.fail("An unverified graph must never be rendered")};
  const invalid=structuredClone(task.inventory);
  invalid.nodes[4][0]="Unknown spectral scanner";
  await assert.rejects(runStudioAgent({...options,infer:async()=>packet(invalid)}),/was not found/);
  await assert.rejects(runStudioAgent({...options,infer:async ({prompt})=>{
    if (prompt.startsWith("List the editable")) return packet(task.inventory);
    const connections=frozenConnections(task,prompt);
    const [from,to,sentence]=task.links.at(-1);
    const [witness]=stagedTopologySource(task.request).units.find(([,unit])=>unit===sentence);
    assert.ok(!prompt.includes(sentence));
    return packet({connections:[...connections,[to,from,witness]]});
  }}),/missing from its source requirement/);
  await assert.rejects(runStudioAgent({...options,infer:async ({prompt})=>{
    if (prompt.startsWith("List the editable")) return packet(task.inventory);
    assert.ok(!prompt.includes("Put Polar receiver"));
    return packet({connections:[["Polar receiver","Mirror array",3]]});
  }}),/missing from its source requirement/);
  assert.equal(original.nodes.length,0);
});

test("checked relationship refusal reports deduplicated literal evidence and unresolved source clauses",async()=>{
  const task=semanticAuthoring[0], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const open="The notice path carries a copy from Alert panel to Operations archive.";
  const request=task.request+"\n"+task.links[0][2];
  const options={document:original,model,provider:"ollama",whole:true,vision:false,request,
    selection:{nodes:[],edges:[]},maxTurns:2,capture:async()=>assert.fail("Never render an incomplete relationship plan."),
    compilePrepared:async()=>assert.fail("Never compile an incomplete relationship plan.")};
  await assert.rejects(runStudioAgent({...options,infer:async({prompt})=>{
    if (prompt.startsWith("List the editable")) return packet(task.inventory);
    return packet({connections:[["No such shape","Rain gauge",1]]});
  }}),error=>{
    assert.match(error.message,/must copy an exact source and target name/);
    const review=error.sourceReview;
    assert.equal(review.components,task.inventory.nodes.length);
    assert.equal(review.groups,task.inventory.groups.length);
    assert.deepEqual(review.verified,task.links.slice(0,-1).map(([source,target])=>({source,target,direction:"directed"})));
    assert.deepEqual(review.unresolved,[{id:19,text:open,endpoints:["Alert panel","Operations archive"]}]);
    return true;
  });
  await assert.rejects(runStudioAgent({...options,infer:async({prompt})=>{
    if (prompt.startsWith("List the editable")) return packet(task.inventory);
    throw Error("Provider unavailable");
  }}),error=>error.message==="Provider unavailable" && error.sourceReview===undefined);
  assert.equal(original.nodes.length,0);
});

test("a request without a link count refuses an uncited relationship and leaves layout text optional",async()=>{
  const task=semanticAuthoring[0], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const request=task.request.replace("exactly 13 directed connections","the stated directed connections")+
    "\nAlign Rain gauge with Tide gauge.";
  const options={document:original,model,provider:"ollama",whole:true,vision:false,request,
    selection:{nodes:[],edges:[]},capture:async()=>assert.fail("Never render an incomplete relationship plan.")};
  let calls=0;
  await assert.rejects(runStudioAgent({...options,infer:async({prompt})=>{
    calls++;
    if (prompt.startsWith("List the editable")) return packet(task.inventory);
    return packet({connections:frozenConnections(task,prompt).slice(0,-1)});
  }}),error=>{
    assert.match(error.message,/Clarify the relationship in requirement 19/);
    assert.equal(error.sourceReview.verified.length,12);
    assert.deepEqual(error.sourceReview.unresolved.map(({id})=>id),[19]);
    return true;
  });
  assert.equal(calls,2);
  const result=await runStudioAgent({...options,infer:async({prompt})=>packet(prompt.startsWith("List the editable") ?
    task.inventory : {connections:frozenConnections(task,prompt)}),
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}}),
  });
  assert.equal(result.document.edges.length,13);
  assert.equal(original.nodes.length,0);
});

test("provider work excludes proved relationships and a verified echo cannot resolve an open clause",async()=>{
  const document={...makeTemplate("approval"),nodes:[],edges:[]};
  const open="Record desk retrieves a copy of Snapshot and raw data from Signals.";
  const request=[
    'Create a technical handoff diagram titled "Telemetry assembly". Include exactly 5 components, exactly 2 groups, and exactly 4 directed connections.',
    "Supply contains Sensor rack, Snapshot and Signals.",
    "Handling contains Queue monitor and Record desk.",
    "Telemetry results originate at Sensor rack and are received by Queue monitor.",
    "Queue monitor has a single recipient: Record desk.",
    open,
    "Do not connect Snapshot to Queue monitor.",
  ].join("\n");
  const supplied={groups:["Supply","Handling"],nodes:[["Sensor rack",1],["Snapshot",1],["Signals",1],["Queue monitor",2],["Record desk",2]]};
  const prompts=[];
  const witness=7;
  const options={document,request,model,provider:"ollama",whole:true,vision:false,
    selection:{nodes:[],edges:[]},capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}})};
  const reply=rows=>async ({prompt})=>{
    if (prompt.startsWith("List the editable")) return packet(supplied);
    prompts.push(JSON.parse(prompt.split("\n").at(-1)));
    return packet({connections:rows});
  };
  await assert.rejects(runStudioAgent({...options,infer:reply([["Signals","Record desk",witness]]),
    capture:()=>assert.fail("A fixed edge is not a new answer.")}),error=>{
    assert.match(error.message,/exactly 4 connections.*supplied 3/);
    assert.equal(error.sourceReview.verified.length,3);
    return true;
  });
  const result=await runStudioAgent({...options,infer:reply([["Signals","Record desk",witness],["Snapshot","Record desk",witness]])});
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.deepEqual(result.document.edges.map(edge=>[names.get(edge.source),names.get(edge.target)]),
    [["Sensor rack","Queue monitor"],["Queue monitor","Record desk"],["Signals","Record desk"],["Snapshot","Record desk"]]);
  assert.equal(result.receipt.turns,2);
  assert.equal(document.edges.length,0);
  for (const {requirements,verified} of prompts) {
    assert.deepEqual(requirements,[[witness,open,["Record desk","Snapshot","Signals"]]]);
    assert.deepEqual(verified,[["Signals","Record desk",witness,"directed"]]);
  }
});

test("a verified container outline skips provider inventory and keeps native group ownership",async()=>{
  const document={...makeTemplate("approval"),nodes:[],edges:[]};
  const request=[
    'Draw an editable work plan titled "Signal validation". Include exactly 12 components and exactly 2 groups.',
    "The two named work areas below are containers.",
    "Supply: Source station, Raw table, Delay register, Error report, Trace buffer, Field note.",
    "Control: Shift desk, Log tray, Alert browser, Review notebook, Results vault, Job book.",
    "Source station reports its readings to Raw table.",
    "A status update passes from Raw table into Shift desk.",
  ].join("\n");
  const result=await runStudioAgent({
    document,request,model,provider:"ollama",whole:true,vision:false,selection:{nodes:[],edges:[]},
    infer:async({prompt})=>{
      assert.ok(!prompt.startsWith("List the editable"));
      const {requirements}=JSON.parse(prompt.split("\n").at(-1));
      const [[id,sentence,names]]=requirements;
      assert.equal(sentence,"A status update passes from Raw table into Shift desk.");
      assert.deepEqual(names,["Raw table","Shift desk"]);
      return packet({connections:[["Raw table","Shift desk",id]]});
    },
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}}),
  });
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.equal(result.receipt.steps.find(step=>step.stage==="topology_inventory").source,"counted_container_outline");
  assert.deepEqual(result.receipt.calls.map(call=>call.purpose),["topology_relationships"]);
  assert.deepEqual(result.document.edges.map(({source,target})=>[names.get(source),names.get(target)]),
    [["Source station","Raw table"],["Raw table","Shift desk"]]);
  assert.deepEqual(result.document.nodes.slice(2).map(({NodeParams})=>names.get(NodeParams.parent)),[
    "Supply","Supply","Supply","Supply","Supply","Supply","Control","Control","Control","Control","Control","Control",
  ]);
  assert.equal(document.nodes.length,0);
});

test("complete literal containment makes an invented title container redundant and exact links skip inference",async()=>{
  const task=semanticAuthoring[0], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const request=task.request.replace(task.links.at(-1)[2],"Alert panel forwards alerts to Operations archive.");
  const supplied={groups:["Stormwater review",["Water operations",1],["Intake circuit",2],["Quality station",2]],
    nodes:task.inventory.nodes.map(([name,group])=>[name,group===1?1:group+1]),direction:"TB"};
  let calls=0;
  const options={document:original,model,provider:"ollama",whole:true,vision:false,request,
    selection:{nodes:[],edges:[]},maxTurns:2,capture:async()=>({image:png,receipt:{image_sha256:"exact"}})};
  const result=await runStudioAgent({...options,infer:async()=>{
    assert.equal(calls++,0);
    return packet(supplied);
  }});
  assert.equal(result.receipt.steps[0].suppressedTitleGroup,true);
  assert.equal(result.receipt.steps[0].ownershipCorrections,3);
  assert.equal(result.receipt.steps[1].source,"exact_declarations");
  assert.equal(result.receipt.turns,1);
  assert.equal(result.document.nodes.length,15);
  assert.deepEqual(result.document.nodes.filter(node=>node.NodeParams.parent==="generated-group-1").map(node=>node.label),
    ["Intake circuit","Quality station","Water ledger","Alert panel","Operations archive"]);
  assert.equal(result.document.edges.length,13);
  // Group deletion cannot be guessed when even one component has no explicit owner.
  await assert.rejects(runStudioAgent({...options,
    request:request.replace("Water ledger, Alert panel, and Operations archive are directly in Water operations.\n",""),
    infer:async()=>packet(supplied)}),/exactly 3 groups/);
});

test("named professional prose preserves shared endpoints, payloads and passive arrow direction",async()=>{
  const task=studioLiveAuthoring[0], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const groups=task.groups.map(({name})=>name);
  const nodes=task.groups.flatMap(({contents},i)=>contents.map(name=>[name,i+1]));
  let calls=0;
  const result=await runStudioAgent({
    document:original,request:task.request,model,provider:"ollama",selection:{nodes:[],edges:[]},whole:true,vision:false,
    infer:async({prompt})=>{
      assert.match(prompt,/^List the editable components/);
      assert.equal(calls++,0);
      return packet({groups,nodes});
    },
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}}),
  });
  assert.equal(result.receipt.steps[1].source,"exact_declarations");
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.deepEqual(result.document.edges.map(edge=>[
    names.get(edge.source),names.get(edge.target),edge.EdgeParams.direction,edge.label,
  ]).sort(),task.links.map(([from,to])=>[from,to,"directed",""]).sort());
});

test("a rejected model inventory falls back to complete source containment without another inventory call",async()=>{
  const task=studioLiveAuthoring[0], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const groups=task.groups.map(({name})=>name);
  const nodes=task.groups.flatMap(({contents},i)=>contents.map(name=>[name,i+1]));
  const rejected={groups:[...groups,...nodes],nodes:[...nodes,"Receiver","Pass gate","Archive"]};
  const options={document:original,model,provider:"ollama",whole:true,vision:false,maxTurns:2,
    selection:{nodes:[],edges:[]},capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}})};
  const result=await runStudioAgent({...options,request:task.request,infer:async()=>packet(rejected)});
  assert.equal(result.receipt.turns,1);
  assert.equal(result.receipt.steps[0].source,"exact_membership_declarations");
  assert.match(result.receipt.steps[0].rejectedProposal,/listed fields/);
  assert.deepEqual(result.document.nodes.map(({label})=>label),[...groups,...nodes.map(([name])=>name)]);
  assert.equal(result.document.edges.length,task.links.length);
  assert.equal(original.nodes.length,0);

  const shapeRequest=task.request+"\nDraw Incident desk as a diamond.";
  await assert.rejects(runStudioAgent({...options,request:shapeRequest,infer:async()=>packet(rejected)}),/listed fields/);
  const styled=await runStudioAgent({...options,request:shapeRequest,infer:async()=>packet({
    groups,nodes:nodes.map(([name,group])=>name==="Incident desk" ? [name,"diamond",group] : [name,group]),
  })});
  assert.equal(styled.receipt.steps[0].source,undefined);
  assert.equal(styled.document.nodes.find(({label})=>label==="Incident desk").NodeParams.shape,"diamond");
});

test("a counted adjacent reference compiles with exact native endpoints and no provider calls",async()=>{
  const document={...makeTemplate("approval"),nodes:[],edges:[]};
  const request=[
    "Create a diagram with exactly 5 components, exactly 2 groups and exactly 4 connections.",
    "Use the wording supplied in the brief for colleagues who need to check the handoff documents. Include only expressly stated transitions, with each object independently editable. The final destination stays in its own area.",
    "Field lab contains Sample list, Build log, and Edition memo.",
    "Review room contains Review inbox and Final shelf.",
    "The three distinct records are Sample list, Build log, and Edition memo.",
    "Each of those records forwards a copy to Review inbox.",
    "Review inbox feeds Final shelf.",
  ].join("\n");
  const result=await runStudioAgent({document,request,provider:"ollama",whole:true,vision:false,
    selection:{nodes:[],edges:[]},
    infer:async()=>assert.fail("The checked reference needs no model."),
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}}),
  });
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.equal(result.receipt.turns,0);
  assert.deepEqual(result.document.edges.map(edge=>[names.get(edge.source),names.get(edge.target),edge.EdgeParams.direction]),[
    ["Sample list","Review inbox","directed"],["Build log","Review inbox","directed"],
    ["Edition memo","Review inbox","directed"],["Review inbox","Final shelf","directed"],
  ]);
  assert.deepEqual(document.edges,[]);
});

test("explicit counted group lists and named arrows compile without a local model",async()=>{
  const task=studioLiveAuthoring[0], document={...makeTemplate("approval"),nodes:[],edges:[]};
  const result=await runStudioAgent({document,request:task.request,provider:"ollama",
    selection:{nodes:[],edges:[]},whole:true,vision:false,
    infer:async()=>{throw Error("Exact declarations must not call the provider.");},
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}})});
  assert.equal(result.receipt.turns,0);
  assert.equal(result.document.edges.length,task.links.length);
  assert.equal(result.receipt.steps.find(step=>step.stage==="topology_compiled").source,"exact_declarations");
  assert.equal(document.nodes.length,0);
});

test("complete listed membership and explicit sequence clauses tolerate a partial model inventory",async()=>{
  const task=studioLiveAuthoring[1], original={...makeTemplate("approval"),nodes:[],edges:[]};
  const groups=task.groups.map(({name})=>name);
  const nodes=task.groups.flatMap(({contents},i)=>contents
    .filter(name=>!["Field gateway","Sensor queue","Review desk"].includes(name))
    .map(name=>name==="Quality flags" ? [name,i+1,"Review"] : [name,i+1]));
  let calls=0;
  const result=await runStudioAgent({
    document:original,request:task.request,model,provider:"ollama",selection:{nodes:[],edges:[]},whole:true,vision:false,
    infer:async({prompt})=>{
      assert.match(prompt,/^List the editable components/);
      assert.equal(calls++,0);
      return packet({groups,nodes});
    },
    capture:async()=>({image:png,receipt:{image_sha256:"captured",quality:{small_labels:0}}}),
  });
  const names=new Map(result.document.nodes.map(node=>[node.id,node.label]));
  assert.equal(result.receipt.steps[0].listedComponentRepairs,3);
  assert.equal(result.receipt.steps[1].source,"exact_declarations");
  assert.deepEqual(result.document.nodes.filter(node=>node.NodeParams.parent!==null).map(node=>[
    node.label,names.get(node.NodeParams.parent),
  ]).sort(),task.groups.flatMap(({name,contents})=>contents.map(child=>[child,name])).sort());
  assert.deepEqual(result.document.edges.map(edge=>[
    names.get(edge.source),names.get(edge.target),edge.EdgeParams.direction,edge.label,
  ]).sort(),task.links.map(([from,to])=>[from,to,"directed",""]).sort());
});

test("scoped renames and typography use native values and preserve typed identity",async()=>{
  const {doc,left,right}=overlapping();
  const records=doc.nodes.slice(0,2);
  const result=await runStudioAgent({document:doc,model,provider:"ollama",whole:false,vision:false,
    selection:{nodes:records.map(({id})=>id),edges:[]},
    request:`In the selected shapes, rename ${left.label} to Accession review and rename ${right.label} to Plate quarantine. Bold the label in both shapes. Keep every connection and all existing coordinates unchanged. Do not edit other shapes.`,
    infer:async()=>{throw Error("An explicit scoped edit does not require interpretation.");},
    capture:async()=>({image:png,receipt:{image_sha256:"captured"}})});
  assert.equal(result.receipt.turns,0);
  assert.deepEqual(result.document.nodes.slice(0,2).map(item=>[item.label,item.NodeStyleParams.font_weight]),
    [["Accession review",700],["Plate quarantine",700]]);
  assert.deepEqual(result.document.edges,doc.edges);
  assert.deepEqual(result.document.nodes.map(node=>node.NodeParams),doc.nodes.map(node=>node.NodeParams));
});

test("an explicit critic receives native imagery while structural edits stay with the planner",async()=>{
  const {doc,right,scope}=overlapping();
  const far=Math.max(...doc.nodes.map(node=>node.NodeParams.x+node.NodeParams.width))+100;
  const routed=[];
  const packets=[call("refine"),call("patch",{actions:[{action_type:"set_geometry",id:"@n1",geometry:{x:far}}]}),call("finish")];
  const result=await runStudioAgent({document:doc,model,criticModel:"vision:1",provider:"ollama",whole:false,vision:true,
    selection:scope,request:"Please inspect the layout and separate the selected overlapping box.",
    infer:async request=>{routed.push([request.model,Boolean(request.images)]); return {...packet(packets.shift()),model:request.model};},
    capture:async()=>({image:png,receipt:{image_sha256:"captured"}})});
  assert.deepEqual(routed,[[model,false],["vision:1",true],["vision:1",true]]);
  assert.equal(result.document.nodes[1].id,right.id);
  assert.equal(result.document.nodes[1].NodeParams.x,far);
});

test("mixed patch edits share one detached transaction and validate typed connector scope",async()=>{
  const {doc}=overlapping(), edge=doc.edges[0], target=doc.nodes.find(node=>node.id!==edge.source&&node.id!==edge.target);
  const common={document:doc,model,provider:"ollama",whole:false,vision:false,
    request:"Rename the destination and correct the selected connector.",
    selection:{nodes:[target.id],edges:[edge.id]},maxTurns:1,
    capture:async()=>({image:png,receipt:{image_sha256:"captured"}})};
  const propose=destination=>async()=>packet(call("patch",{actions:[
    {action_type:"set_label",kind:"node",id:"@n1",label:"Verified destination"},
    {action_type:"update_relationship",edge:"@e1",source:edge.source,target:destination},
  ]}));
  const accepted=await runStudioAgent({...common,infer:propose("@n1")});
  assert.equal(accepted.document.edges[0].target,target.id);
  assert.deepEqual(accepted.document.edges[0].EdgeParams,edge.EdgeParams);
  assert.equal(accepted.document.nodes.find(node=>node.id===target.id).label,"Verified destination");
  const rejected=await runStudioAgent({...common,infer:propose("outside-scope")});
  assert.equal(rejected.changed,false);
  assert.deepEqual(rejected.document,doc);
});
