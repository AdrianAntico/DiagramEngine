import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {isAbsolute, join, relative, resolve, sep} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {parseArgs, promisify} from "node:util";
import {build} from "esbuild";
import {strFromU8, unzipSync} from "fflate";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const manifestPath = join(root, "tests", "fixtures", "studio-agent-effectiveness.json");
const manifestBytes = await readFile(manifestPath);
const manifest = JSON.parse(manifestBytes);
const {positionals, values} = parseArgs({
  allowPositionals:true,
  options:{
    implementation:{type:"string"},
    case:{type:"string",multiple:true},
    model:{type:"string"},
    critic:{type:"string"},
    reference:{type:"string"},
    replay:{type:"string"},
    inputs:{type:"string"},
    "text-only":{type:"boolean"},
    "max-turns":{type:"string"},
  },
});
const [output] = positionals;
if (!output || positionals.length !== 1)
  throw Error("Use node tools/benchmark_studio_agent.mjs NEW_EVIDENCE_DIRECTORY [--implementation CHECKOUT] [--case ID] [--model OLLAMA_MODEL | --reference OLLAMA_MODEL | --replay BASELINE_EVIDENCE] [--critic OLLAMA_VISION_MODEL] [--inputs FROZEN_INPUTS] [--text-only] [--max-turns 1-4].");
const work = resolve(output);
const implementation = resolve(values.implementation ?? root);
const maxTurns = Number(values["max-turns"] ?? 4);
if (!Number.isSafeInteger(maxTurns) || maxTurns < 1 || maxTurns > 4)
  throw Error("The matched turn budget is 1–4.");
const caseIds = new Set(values.case ?? manifest.cases.map(item=>item.id));
if ([...caseIds].some(id=>!manifest.cases.some(item=>item.id===id))) throw Error("Unknown frozen case.");
if ((values.model || values.reference) && !values.case)
  throw Error("Choose explicit --case selections for live inference.");
if ([values.model,values.reference,values.replay].filter(Boolean).length>1)
  throw Error("Choose one generation or replay mode.");
if (values.critic && ((!values.model && !values.replay) || values["text-only"]))
  throw Error("A separate vision model needs an explicit live or replay planner and enables visual review.");
const mode=values.model ? "local-ollama" : values.reference ? "local-ollama-reference" : values.replay ? "recorded-model-replay" : "scripted-tool-control";
const model=values.model ?? (mode==="recorded-model-replay" ? null : "benchmark-control:1");
const candidateBundle = join(work, "implementation.mjs");
for (const checkout of new Set([root,implementation])) {
  const target=relative(checkout,work);
  if (target==="" || (!isAbsolute(target) && target!==".." && !target.startsWith(".."+sep)))
    throw Error("Keep benchmark evidence outside source checkouts.");
}
await mkdir(work);
const revision=(await exec("git",["rev-parse","HEAD"],{cwd:implementation,windowsHide:true})).stdout.trim();
const sourceList=[
  "studio/agent-job.mjs","studio/agent-native.mjs","studio/diagram-ai.mjs","studio/runner.mjs","studio/project.mjs",
  "js/model.js","js/operator.js","js/publication.js","js/motion.js","inst/assets/runtime.js",
];
const digest = value => createHash("sha256").update(value).digest("hex");
const source=Object.fromEntries(await Promise.all(sourceList.map(async name=>[name,digest(await readFile(join(implementation,name)))])));
await build({
  stdin:{contents:`
    export {runStudioAgent} from "./studio/agent-job.mjs";
    export {inspectAgentRender,requestAWInference,readTechnicalSource,exportAgentPublication} from "./studio/runner.mjs";
    export {effective,fromNativeDiagram,reviewBuild,updateVisual} from "./studio/project.mjs";
    export {equalNative,newNode,newEdge,parseData,stringifyData,validate} from "./js/model.js";
    export {makeTemplate} from "./js/templates.js";
    export {compileMotion,sampleMotion} from "./js/motion.js";
  `,resolveDir:implementation},
  platform:"node",format:"esm",bundle:true,outfile:candidateBundle,
});
const implementationHash = digest(await readFile(candidateBundle));
const engine = await import(pathToFileURL(candidateBundle));
const {equalNative,newNode,newEdge,parseData,stringifyData,validate,makeTemplate} = engine;
const save = (path,value) => writeFile(path,stringifyData(value)+"\n");
const frozenManifest = join(work,"task-manifest.json");
await writeFile(frozenManifest,manifestBytes);
const comparison={version:1,mode,model,critic_model:values.critic??null,maxTurns,revision,manifest_sha256:digest(manifestBytes),source,
  benchmark_sha256:digest(await readFile(fileURLToPath(import.meta.url))),implementation_sha256:implementationHash,
  image_starting_revision:manifest.baseline,
  engine:process.version,python:process.env.DIAGRAMENGINE_PYTHON??"python",cases:[]};
await save(join(work,"summary.json"),comparison);
if (values.model || values.reference) {
  const catalog=await engine.requestAWInference({operation:"models",provider:"ollama"},{signal:AbortSignal.timeout(10000)});
  await save(join(work,"provider-catalog.json"),catalog);
  if (!catalog.ok || catalog.provider!=="ollama" || catalog.local!==true || !Array.isArray(catalog.models))
    throw Error("AWGenAI did not verify an installed local Ollama catalog.");
  for (const name of new Set([values.model,values.critic,values.reference].filter(Boolean))) {
    const entry=catalog.models.find(row=>row.id===name);
    if (!entry) throw Error("The requested model is absent from the AWGenAI local catalog: "+name);
    if ((name===values.critic || name===values.reference) && entry.vision!==true)
      throw Error("The requested critic or reconstruction model has no verified vision capability: "+name);
  }
}

function node(id,label,x,y,options={}) {
  const result=newNode(id,label,x,y,options.shape);
  Object.assign(result.NodeParams,options);
  return result;
}

function edge(id,source,target,label="") {
  const result=newEdge(id,source,target);
  result.label=label;
  result.EdgeParams.direction="directed";
  result.EdgeParams.routing="orthogonal";
  return result;
}

const testDiagram = (name,title,nodes,edges,metadata={}) =>
  validate({...makeTemplate("approval",title,null,name),nodes,edges,metadata});

function reservoir(input) {
  const nodes=[
    node("read","Read sensor",80,115),node("review","Review history",305,115),
    node("hold","Hold sample",305,245),node("notify","Notify operator",555,245),
    node("release","Release result",555,115),
  ];
  const links=[
    edge("read-review","read",input==="miswired"?"release":"review","Observed reading"),
    edge("review-hold","review","hold","Omit release"),edge("hold-notify","hold","notify"),
    edge("review-release","review","release","Within range"),
  ];
  if (input==="overlap") {
    Object.assign(nodes[1].NodeParams,{x:nodes[0].NodeParams.x,y:nodes[0].NodeParams.y,width:44});
    // The second selected shape overlaps the fixed release shape independently.
    Object.assign(nodes[2].NodeParams,{x:nodes[4].NodeParams.x,y:nodes[4].NodeParams.y,width:44});
  }
  if (input==="reservoir-groups") {
    const a=node("measurements","Measurements",54,50,{shape:"group",width:500,height:280});
    const b=node("escalation","Escalation",54,370,{shape:"group",width:500,height:280});
    Object.assign(nodes[0].NodeParams,{parent:a.id,x:30,y:100});
    Object.assign(nodes[1].NodeParams,{parent:a.id,x:260,y:100});
    Object.assign(nodes[2].NodeParams,{parent:b.id,x:30,y:100});
    Object.assign(nodes[3].NodeParams,{parent:b.id,x:260,y:100});
    Object.assign(nodes[4].NodeParams,{x:620,y:170});
    nodes.unshift(a,b);
  }
  return testDiagram(input,"Reservoir quality control",nodes,links,{
    ledger:{revision:"Q2",sampleOffset:-0,baselineReading:1.0000000000000002},
  });
}

async function fixture(task,folder) {
  if (values.inputs) {
    const path=join(resolve(values.inputs),task.id);
    const read=async name=>validate(parseData(await readFile(join(path,name+".diagram.json"),"utf8")));
    return {document:await read("initial"),...(task.input==="source"?{preparedDocument:await read("prepared")}:{})};
  }
  switch (task.input) {
    case "blank": return {document:testDiagram(task.id,"Assignment",[],[])};
    case "shuttle": return {document:testDiagram("shuttle","Shuttle inspection",[
      node("intake","Intake station",100,240),node("carrier","Shuttle carrier",100,80),
      node("sensor","Position sensor",340,240),
    ],[edge("carrier-sensor","carrier","sensor")])};
    case "source": {
      const manifests=["before","incoming"];
      const entries=await Promise.all(manifests.map(async name=>{
        const dir=join(folder,name);
        await mkdir(dir);
        const path=join(dir,"pyproject.toml");
        const dependencies=name==="before" ? '"water-sampler>=1"' : '"water-sampler>=1", "marsh-parser>=2"';
        await writeFile(path,'[project]\nname = "basin-reader"\nversion = "2.4.0"\ndependencies = ['+dependencies+']\n');
        return path;
      }));
      const before=(await engine.readTechnicalSource(entries[0],{compose:false})).diagram;
      const incoming=(await engine.readTechnicalSource(entries[1],{compose:false})).diagram;
      const painted=structuredClone(before);
      painted.nodes[0].NodeStyleParams.fill="#79A8C7";
      painted.nodes[0].NodeStyleParams.font_weight=800;
      painted.ThemeParams.selection_color="#1F4561";
      const project=engine.updateVisual(engine.fromNativeDiagram(before),painted);
      const reviewed=engine.reviewBuild(project,incoming);
      assert.ok(reviewed.proposal,"The frozen compatible source revision must have no unresolved conflicts.");
      assert.ok(incoming.edges.length>before.edges.length,"The frozen source input must actually add a dependency.");
      return {document:engine.effective(project),preparedDocument:engine.effective(reviewed.proposal)};
    }
    default: return {document:reservoir(task.input)};
  }
}

const action = (action_type, fields) => ({action_type,...fields});
const call = (tool,args={})=>({tool,arguments:args});
const patch = (...actions)=>call("patch",{actions});
function script(task) {
  if (task.input==="blank") {
    const labels=task.expect.labels;
    return [{nodes:labels,connections:task.expect.relationships.map(pair=>pair.map(name=>labels.indexOf(name)+1))},call("finish")];
  }
  switch (task.id) {
    case "conversational-edit":
      return [patch(
        action("set_label",{kind:"node",id:"review",label:"Review instrument history"}),
        action("set_label",{kind:"node",id:"hold",label:"Hold sample for a second reading"}),
      ),patch(action("set_style",{kind:"node",ids:["review","hold"],style:{font_weight:700}})),call("finish")];
    case "layout-refinement":
      return [patch(
        action("set_geometry",{id:"review",geometry:{x:305,y:115,width:160}}),
        action("set_geometry",{id:"hold",geometry:{x:305,y:245,width:160}}),
      ),call("finish")];
    case "connector-correction":
      return [call("update_relationship",{edge:"read-review",target:"review"}),call("finish")];
    case "hierarchical-grouping":
      return [patch(
        action("group",{ids:["read","review"],id:"measurements",label:"Measurements"}),
        action("group",{ids:["hold","notify"],id:"escalation",label:"Escalation"}),
      ),patch(action("group",{ids:["measurements","escalation"],id:"quality",label:"Reservoir quality"})),call("finish")];
    case "source-refresh": return [call("finish")];
    case "motion-authoring":
      return [call("set_motion_keyframe",{kind:"node",target:"carrier",property:"x",time:0,value:100,duration:3,interpolation:"linear"}),
        call("set_motion_keyframe",{kind:"node",target:"carrier",property:"x",time:3,value:340}),
        call("sample_motion",{time:1.5,kind:"node",target:"carrier"}),call("finish")];
    default: return [call("prepare_publication"),call("inspect_pages"),call("finish")];
  }
}

const field = (record,name) => name.split(".").reduce((value,key)=>value?.[key],record);
const nodeMap = document => new Map(document.nodes.map(item=>[item.id,item]));
const edgeMap = document => new Map(document.edges.map(item=>[item.id,item]));
const sorted = records => records.map(record=>JSON.stringify(record)).sort();

function assess(task,document,result,preparedDocument,captures) {
  const revised=result?.document??document, publication=result?.publication;
  const before=nodeMap(document), after=nodeMap(revised), edges=edgeMap(revised);
  const expect=task.expect, checks={}, wanted=new Set(task.selection?.nodes ?? []), details={title:revised.title};
  if (expect.labels) {
    const labels=revised.nodes.map(node=>node.label);
    const links=revised.edges.map(item=>[after.get(item.source)?.label,after.get(item.target)?.label,item.EdgeParams.direction]);
    const directed=expect.relationships.map(link=>[...link,"directed"]);
    checks.labels=equalNative(sorted(labels),sorted(expect.labels));
    checks.directed_relationships=equalNative(sorted(links),sorted(directed));
    const actualLabels=new Set(labels), actualLinks=new Set(links.map(link=>JSON.stringify(link)));
    details.labels={expected:expect.labels.length,actual:labels.length,matched:expect.labels.filter(name=>actualLabels.has(name)).length};
    details.directed_relationships={expected:directed.length,actual:links.length,
      matched:directed.filter(link=>actualLinks.has(JSON.stringify(link))).length};
  }
  if (expect.node_fields) for (const [id,key,value] of expect.node_fields) {
    const actual=field(after.get(id),key);
    checks[`${id}.${key}`]=value==="bold" && key.endsWith(".font_weight") ? Number.isInteger(actual) && actual>=700 : equalNative(actual,value);
  }
  if (expect.edge_fields) for (const [id,key,value] of expect.edge_fields)
    checks[`${id}.${key}`]=equalNative(field(edges.get(id),key),value);
  if (expect.only_edge_fields) {
    const allowed=new Map(expect.only_edge_fields);
    checks.unchanged_other_edge_fields=document.edges.every(item=>{
      const actual=edges.get(item.id);
      return actual && equalNative(item,{...actual,...(allowed.has(item.id)?{[allowed.get(item.id)]:item[allowed.get(item.id)]}:{})});
    }) && document.edges.length===edges.size;
  }
  if (expect.same_edges) checks.same_edges=equalNative(document.edges,revised.edges);
  if (expect.same_nodes) checks.same_nodes=equalNative(document.nodes,revised.nodes);
  if (expect.same_document) checks.same_document=equalNative(document,revised);
  if (expect.same_geometry) checks.same_geometry=[...before].every(([id,item])=>equalNative(item.NodeParams,after.get(id)?.NodeParams));
  if (expect.same_labels) checks.same_labels=before.size===after.size&&[...before].every(([id,item])=>item.label===after.get(id)?.label);
  if (expect.same_original_labels) checks.same_original_labels=[...before].every(([id,item])=>item.label===after.get(id)?.label);
  if (expect.same_nonselected) checks.same_nonselected=before.size===after.size&&[...before].every(([id,item])=>wanted.has(id)||equalNative(item,after.get(id)));
  if (expect.overlaps_removed) checks.overlaps_removed=(result?.receipt.final.overlaps??Infinity)===0;
  if (expect.groups) {
    const groups=revised.nodes.filter(item=>item.NodeParams.shape==="group");
    const labels=groups.map(item=>[item.label,after.get(item.NodeParams.parent)?.label??null]);
    checks.groups=equalNative(sorted(labels),sorted(expect.groups));
    details.groups={expected:expect.groups.length,actual:groups.length};
  }
  if (expect.memberships) for (const [id,parent] of expect.memberships) {
    const item=after.get(id);
    checks["membership."+id]=Boolean(item)&&(after.get(item.NodeParams.parent)?.label??null)===parent;
  }
  if (expect.prepared_source_retained) checks.prepared_source_retained=equalNative(preparedDocument,revised);
  if (expect.motion) {
    const [target,property,points]=expect.motion;
    try {
      const plan=engine.compileMotion(revised);
      const track=plan.tracks.find(item=>item.target===target&&item.property===property);
      const sample=points.map(([time])=>[time,engine.sampleMotion(plan,time).changes.find(item=>item.target===target&&item.property===property)?.value]);
      details.motion=sample;
      checks.motion=Boolean(track)&&plan.tracks.length===1&&equalNative(sample,points);
    } catch { checks.motion=false; }
  }
  if (expect.publication_pages) {
    const count=publication?.pages?.length??0;
    checks.publication_pages=count>=expect.publication_pages;
    details.pages=publication?.pages?.map(page=>({id:page.id,title:page.title,nodes:page.nodes.length,edges:page.edges.length}))??[];
  }
  if (expect.exact_appendix) checks.exact_appendix=Boolean(publication?.pages.some(page=>equalNative(page,document)));
  if (task.id!=="source-refresh" && task.input!=="blank" && task.id!=="motion-authoring")
    checks.document_metadata=equalNative(document.metadata,revised.metadata);
  if (task.id==="motion-authoring") {
    const {diagramEngineMotion,...metadata}=revised.metadata;
    checks.document_metadata=equalNative(document.metadata,metadata);
  }
  const retainedCapture=[...captures].reverse().find(entry=>entry.document_key===digest(stringifyData(revised)));
  return {checks,details,initial_visual:captures[0]?.receipt?.quality??null,final_visual:retainedCapture?.receipt?.quality??null};
}

function inspectPowerPoint(bytes,publication) {
  const numbers=/^ppt\/slides\/slide(\d+)\.xml$/;
  const slides=Object.entries(unzipSync(bytes)).filter(([name])=>numbers.test(name));
  const pages=slides.map(([name,content])=>{
    const number=Number(numbers.exec(name)[1]), expected=publication.pages[number-1];
    const xml=strFromU8(content);
    const shapes=xml.match(/<p:sp>/g)?.length??0;
    const connectors=xml.match(/<p:cxnSp>/g)?.length??0;
    return {name,number,shapes,connectors,expected_shapes:expected?.nodes.filter(node=>node.NodeParams.shape!=="group").length??null,
      expected_connectors:expected?.edges.length??null,source_attachments:xml.match(/<a:stCxn /g)?.length??0,
      target_attachments:xml.match(/<a:endCxn /g)?.length??0};
  });
  return {pages,native:pages.length===publication.pages.length&&pages.every(page=>
    page.shapes>=page.expected_shapes&&page.expected_shapes!==null&&page.connectors===page.expected_connectors&&
    page.connectors===page.source_attachments&&page.connectors===page.target_attachments)&&
    pages.some(page=>page.connectors>0)};
}

async function renderMotion(folder,[target,,samples]) {
  const program=`from diagramengine import Open, ExportMotion
from pathlib import Path
from xml.etree import ElementTree as ET
import hashlib
import json
import re
import sys

folder, target, samples = Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3])
document = Open(folder / 'final.diagram.json')
frames = []
for index, (seconds, expected) in enumerate(samples):
    artifact = folder / ('motion-frame-' + str(index + 1) + '.svg')
    ExportMotion(document, artifact, start=seconds, width=800, height=520, channel='chrome', timeout=14)
    svg = ET.parse(artifact).getroot()
    carrier = next(element for element in svg.iter() if json.loads(element.get('data-node-id', 'null')) == target)
    origin = carrier.get('transform', '')
    matrix = re.fullmatch(r'matrix\\(1 0 0 1 ([-+.0-9eE]+) ([-+.0-9eE]+)\\)', origin)
    x = float(matrix.group(1)) if matrix else None
    frames.append(dict(seconds=seconds, x=x, expected=expected, matches=(x == expected),
                       artifact=artifact.name, sha256=hashlib.sha256(artifact.read_bytes()).hexdigest()))
print(json.dumps(frames))`;
  const python=process.env.DIAGRAMENGINE_PYTHON??"python";
  const child=await exec(python,["-c",program,folder,target,JSON.stringify(samples)],
    {windowsHide:true,timeout:54000,maxBuffer:256*1024});
  return parseData(child.stdout);
}

async function run(task) {
  const folder=join(work,task.id);
  await mkdir(folder);
  await save(join(folder,"task.json"),task);
  if (task.external) {
    // The standalone raster evaluator scores image-only input against
    // independently annotated labels, geometry, hierarchy and attachments.
    if (values.model || values.replay) return {status:"external_case",case:task.external};
    const python=process.env.DIAGRAMENGINE_PYTHON??"python";
    const flags=values.reference?["--ai-model",values.reference,"--ai-critique"]:[];
    const child=await exec(python,[join(root,"tools","verify_incremental_reconstruction.py"),join(folder,"raster"),
      join(root,"tests","fixtures","reconstruction-benchmark","structural-cases.json"),"--case",task.external,
      "--seconds","38","--trials","3","--revision",revision,...flags],
    {cwd:root,windowsHide:true,timeout:115000,maxBuffer:2*1024*1024});
    await writeFile(join(folder,"stdout.txt"),child.stdout);
    const [record]=parseData(await readFile(join(folder,"raster","results.json"),"utf8"));
    const truth=record.final?.image_truth;
    return {status:"raster_scored",case:task.external,evidence:"raster",wall_seconds:record.wall_seconds,
      initial:record.initial?.image_truth??null,
      final:truth?{nodes:truth.nodes,relationships:truth.relationships_with_direction,memberships:truth.memberships,
        text:truth.exact_text_in_matches}:null,visual:record.visual??null};
  }
  if (values.reference) return {status:"reference_only"};
  const {document,preparedDocument}=await fixture(task,folder);
  const beforeKey=digest(stringifyData(document));
  const preparedKey=preparedDocument?digest(stringifyData(preparedDocument)):null;
  await save(join(folder,"initial.diagram.json"),document);
  if (preparedDocument) await save(join(folder,"prepared.diagram.json"),preparedDocument);
  const turns=[],captures=[],progress=[],drafts=[],started=performance.now();
  const authoring=script(task);
  const replay=values.replay ? parseData(await readFile(join(resolve(values.replay),task.id,"turns.json"),"utf8")) : null;
  const modelName=replay?replay[0]?.request?.model??"no-recorded-model:1":model;
  let result=null,error=null;
  const resourcesBefore=process.cpuUsage();
  const capture=async (request,options)=>{
    const start=performance.now(), captureId=captures.length+1;
    const artifact=await engine.inspectAgentRender(request,options);
    const imagePath="capture-"+captureId+".png";
    await writeFile(join(folder,imagePath),Buffer.from(artifact.image,"base64"));
    const {document:captured,...view}=request;
    await save(join(folder,"capture-"+captureId+".diagram.json"),captured);
    captures.push({view,image:imagePath,document_key:digest(stringifyData(captured)),
      receipt:artifact.receipt,elapsed_ms:Math.round(performance.now()-start)});
    return artifact;
  };
  const infer=async(request,options)=>{
    const index=turns.length, start=performance.now();
    const {images,...text}=request;
    const turn={request:text,images:(images??[]).map(image=>digest(Buffer.from(image,"base64")))};
    turns.push(turn);
    try {
      const scripted=authoring[index]??call("finish");
      const expected={ok:true,provider:"ollama",local:true,model:modelName,text:JSON.stringify(scripted),finish_reason:"stop"};
      const remembered=replay?.[index];
      if (replay && !remembered) throw Error("The recorded model supplied no further reply.");
      if (remembered?.error) throw Error(remembered.error);
      turn.response=values.model?await engine.requestAWInference(request,options):replay?remembered.response:expected;
      return turn.response;
    } catch (error) { turn.error=String(error.message); throw error; }
    finally { turn.elapsed_ms=Math.round(performance.now()-start); }
  };
  try {
    // Preserve a genuine initial raster even when a blank authoring request is refused.
    if (!document.nodes.length) await capture({document,width:800,height:520,timeout:14});
    const agentStarted=performance.now();
    try {
      result=await engine.runStudioAgent({document,preparedDocument,request:task.request,
        model:modelName,provider:"ollama",selection:task.selection??{nodes:[],edges:[]},whole:!task.selection,
        vision:Boolean((task.vision||values.critic)&&!values["text-only"]),criticModel:values.critic??null,
        refineOnly:Boolean(task.refineOnly),
        infer,capture,maxTurns,onProgress:event=>progress.push({...event,elapsed_ms:Math.round(performance.now()-agentStarted)}),
        onDraft:({image,quality})=>drafts.push({image_sha256:digest(Buffer.from(image,"base64")),quality,
          elapsed_ms:Math.round(performance.now()-agentStarted)})});
    } finally { progress.push({phase:"ended",elapsed_ms:Math.round(performance.now()-agentStarted)}); }
  } catch (failure) { error=String(failure.message); }
  assert.equal(digest(stringifyData(document)),beforeKey,"Agent mutated the benchmark input.");
  await save(join(folder,"final.diagram.json"),result?.document??document);
  const assessment=assess(task,document,result,preparedDocument,captures);
  if (task.expect.motion && assessment.checks.motion) {
    try {
      assessment.motion_frames=await renderMotion(folder,task.expect.motion);
      assessment.checks.rendered_motion=assessment.motion_frames.every(frame=>frame.matches);
    } catch (failure) {
      assessment.checks.rendered_motion=false;
      assessment.motion_render_error=String(failure.message);
    }
  }
  if (result?.publication) {
    await save(join(folder,"publication.diagram.json"),result.publication);
    for (const page of result.publication.pages) {
      try { await capture({document:result.publication,page:page.id,width:800,height:520,timeout:14}); }
      catch (failure) { (assessment.publication_render_errors??=[]).push(String(failure.message)); }
    }
  }
  if (task.expect.pptx) {
    assessment.checks.pptx=false;
    if (result?.publication) {
      try {
        const file=join(folder,"deliverable.pptx");
        await engine.exportAgentPublication(result.publication,file);
        assessment.powerpoint=inspectPowerPoint(await readFile(file),result.publication);
        const companion=parseData(await readFile(join(folder,"deliverable.diagram.json"),"utf8"));
        assessment.powerpoint.exact_companion=equalNative(companion,result.publication);
        assessment.checks.pptx=assessment.powerpoint.native&&assessment.powerpoint.exact_companion;
      } catch (failure) { assessment.pptx_error=String(failure.message); }
    }
  }
  const output={mode,status:error?"refused":Object.values(assessment.checks).every(Boolean)?"complete":"incomplete",
    model:modelName,agent_elapsed_ms:progress.at(-1)?.elapsed_ms??null,wall_ms:Math.round(performance.now()-started),
    initial_document_sha256:beforeKey,prepared_document_sha256:preparedKey,
    controller_cpu_us:process.cpuUsage(resourcesBefore),response_refusals:result?.receipt.trace.filter(item=>item.status==="refused").length??0,
    provider_refusals:turns.filter(turn=>turn.error || turn.response?.ok===false).length,
    request_bytes:turns.reduce((sum,turn)=>sum+Buffer.byteLength(turn.request.prompt??""),0),
    error,receipt:result?.receipt??null,assessment};
  await save(join(folder,"turns.json"),turns);
  await save(join(folder,"captures.json"),captures);
  await save(join(folder,"progress.json"),progress);
  await save(join(folder,"drafts.json"),drafts);
  await save(join(folder,"result.json"),output);
  return output;
}

for (const task of manifest.cases.filter(item=>caseIds.has(item.id))) {
  const result=await run(task).catch(error=>({status:"harness_error",error:String(error.message)}));
  comparison.cases.push({id:task.id,category:task.category,difficulty:task.difficulty,...result});
  await save(join(work,"summary.json"),comparison);
  console.log([task.id,result.status,result.agent_elapsed_ms??"",result.error??""].join("\t"));
}
