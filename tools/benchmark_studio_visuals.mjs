import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFile} from "node:child_process";
import {copyFile, mkdir, readFile, writeFile} from "node:fs/promises";
import {isAbsolute, join, relative, resolve, sep} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {parseArgs, promisify} from "node:util";
import {build} from "esbuild";
import {graphvizVersion, instance} from "@viz-js/viz";

const root=fileURLToPath(new URL("../",import.meta.url));
const exec=promisify(execFile);
const manifestPath=join(root,"tests","fixtures","studio-visual-portfolio.json");
const manifestBytes=await readFile(manifestPath);
const manifest=JSON.parse(manifestBytes);
const {positionals,values}=parseArgs({allowPositionals:true,options:{
  case:{type:"string",multiple:true}, engine:{type:"string",multiple:true},
  implementation:{type:"string"}, candidates:{type:"string"},
}});
const [command,first,second]=positionals;
if (!["freeze","compare"].includes(command) || !first || (command==="compare"&&!second))
  throw Error("Use freeze NEW_INPUTS or compare FROZEN_INPUTS NEW_RESULTS [--case ID] [--engine NAME] [--implementation CHECKOUT] [--candidates NATIVE_RESULT_DIR].");
const frozen=resolve(first), destination=command==="freeze" ? frozen : resolve(second);
const implementation=resolve(values.implementation??root);
for (const checkout of new Set([root,implementation])) {
  const outside=relative(checkout,destination);
  if (!outside || (!isAbsolute(outside) && outside!==".." && !outside.startsWith(".."+sep)))
    throw Error("Choose a new evidence directory outside the source trees.");
}
if (command==="freeze" && values.case?.length) throw Error("Freeze the full visual portfolio together.");
if (values.case?.some(id=>!manifest.cases.some(row=>row.id===id))) throw Error("Unknown case.");
const engineNames=new Set(manifest.cases.flatMap(row=>row.engines).concat("candidate","graphviz-dot-polyline"));
if (values.engine?.some(name=>!engineNames.has(name))) throw Error("Unknown comparison engine.");
if (values.engine?.includes("candidate") && !values.candidates) throw Error("Supply the directory of native candidates.");
await mkdir(destination,{recursive:false});
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const save=(path,data)=>writeFile(path,JSON.stringify(data,null,2)+"\n",{flag:"wx"});
const revision=(await exec("git",["rev-parse","HEAD"],{cwd:implementation,windowsHide:true})).stdout.trim();
const compiled=await build({
  stdin:{contents:`export {arrangeGraph} from "./js/layout.js";
    export {equalNative, fitLabels, newEdge, newNode, parseData, stringifyData, validate} from "./js/model.js";
    export {makeTemplate} from "./js/templates.js";
    import ELK from "elkjs/lib/elk.bundled.js"; export const solver=()=>new ELK();`,resolveDir:implementation},
  bundle:true,platform:"node",format:"esm",write:false,
});
const built=join(destination,"implementation.mjs");
await writeFile(built,compiled.outputFiles[0].contents,{flag:"wx"});
const native=await import(pathToFileURL(built));
const node=(id,label,parent=null,shape="roundrect")=>({id,label,parent,shape});
const edge=(source,target,label="")=>({source,target,label});

function incident() {
  const labels=["Sampling alarm","Confirm device status","Is sensor online?","Isolate transmission",
    "Switch to backup","Check reference instrument","Record time of fault","Act on threshold?",
    "Notify duty engineer","Resume monitoring"];
  const nodes=labels.map((label,index)=>node("s"+index,label,null,[2,7].includes(index)?"diamond":"roundrect"));
  const edges=[[0,1],[1,2],[2,3,"No"],[2,5,"Yes"],[3,4],[4,5],
    [5,6],[6,7],[7,8,"Escalate"],[7,9,"Local recovery"],[8,9]]
    .map(([a,b,label])=>edge("s"+a,"s"+b,label));
  return {nodes,edges};
}

const pipelineStages=[
  ["source","Field acquisition",null],
  ["ingest","Ingestion and verification",null],
  ["transform","Transform and harmonize",null],
  ["deliver","Research distribution",null],
  ["warm","Warm-climate archive","ingest"],
  ["cold","Cold-climate archive","ingest"],
  ["calibration","Calibration reference","transform"],
  ["audit","Release provenance","deliver"],
];

function groupedPipeline() {
  const nodes=pipelineStages.map(([id,label,parent])=>node(id,label,parent,"group"));
  const edges=[];
  const verbs=["Collect","Validate","Reconcile","Normalize","Summarize","Archive"];
  const leafGroups=["source","warm","cold","transform","calibration","deliver","audit"];
  for (const [phase,group] of leafGroups.entries()) {
    for (const [position,verb] of verbs.entries()) {
      const id=group+"-"+position;
      nodes.push(node(id,verb+" environmental observations\n"+pipelineStages.find(row=>row[0]===group)[1],group));
      if (position) edges.push(edge(group+"-"+(position-1),id));
    }
    if (phase) edges.push(edge(leafGroups[phase-1]+"-5",group+"-0"));
  }
  edges.push(edge("source-4","cold-0","temperature stream"),edge("calibration-3","deliver-2","bias estimates"));
  return {nodes,edges};
}

function hierarchy() {
  const descriptions=["Incident coordination","Instrument operations","Logistics and supplies",
    "Communication oversight","Regional planning","Safety liaison","Facility management","Quality response"];
  const nodes=[],edges=[];
  for (let i=0;i<100;i++) {
    nodes.push(node("o"+i,i===0?"Central emergency command":descriptions[i%descriptions.length]+"\nUnit "+String(i).padStart(2,"0")));
    if (i) edges.push(edge("o"+Math.floor((i-1)/3),"o"+i));
  }
  return {nodes,edges};
}

function architecture() {
  const regions=["Northern","Southern"], tiers=["ingest","process","store"],
    roles=["Telemetry boundary","Observation queue","Stream processor","Anomaly detector",
      "Model registry","Health assessment","Durable storage","Export gateway"];
  const nodes=[],edges=[];
  for (const region of regions) {
    const env=region.toLowerCase();
    nodes.push(node(env,region+" deployment",null,"group"));
    for (const [phase,tier] of tiers.entries()) {
      const scope=env+"-"+tier;
      nodes.push(node(scope,region+" "+tier+" tier",env,"group"));
      for (let i=0;i<32;i++) {
        const id=scope+"-"+i;
        nodes.push(node(id,roles[i%roles.length]+" "+String(i+1).padStart(2,"0"),scope));
        if (i>=8) edges.push(edge(scope+"-"+(i-8),id));
        if (i>=9 && i%8!==0) edges.push(edge(scope+"-"+(i-9),id));
      }
      if (phase) for (let branch=0;branch<8;branch++)
        edges.push(edge(env+"-"+tiers[phase-1]+"-"+(branch+24),scope+"-"+branch));
    }
  }
  for (let branch=0;branch<4;branch++)
    edges.push(edge("northern-store-"+(branch+24),"southern-ingest-"+branch,"replication "+(branch+1)));
  return {nodes,edges};
}

async function caseGraph(row) {
  if (row.source==="incident") return incident();
  if (row.source==="pipeline") return groupedPipeline();
  if (row.source==="hierarchy") return hierarchy();
  if (row.source==="architecture") return architecture();
  if (row.source==="frozen-recovery") {
    const prior=JSON.parse(await readFile(join(root,"tests","fixtures","studio-agent-effectiveness.json")));
    const {labels,relationships}=prior.cases.find(item=>item.id==="text-recovery-network").expect;
    const nodes=labels.map((label,index)=>node("r"+index,label));
    const ids=new Map(nodes.map(item=>[item.label,item.id]));
    return {nodes,edges:relationships.map(([source,target])=>edge(ids.get(source),ids.get(target)))};
  }
  throw Error("Unknown visual benchmark source.");
}

async function freezeCase(row,folder) {
  const input=await caseGraph(row);
  const shapes=input.nodes.map(({id,label,parent,shape},i)=>{
    const record=native.newNode(id,label,(i%7)*175,Math.floor(i/7)*112,shape);
    record.NodeParams.parent=parent;
    record.NodeStyleParams.font_size=16;
    return record;
  });
  const links=input.edges.map(({source,target,label},i)=>{
    const record=native.newEdge("e"+i,source,target);
    record.label=label;
    record.EdgeParams.routing="orthogonal";
    record.EdgeParams.direction="directed";
    return record;
  });
  const seed=native.makeTemplate("approval",row.title,null,row.id);
  const {LayoutParams}=seed;
  const diagram=native.fitLabels(native.validate({...seed,nodes:shapes,edges:links,
    LayoutParams:{...LayoutParams,direction:row.direction,fit_groups:true,
      ...(row.source==="frozen-recovery" && {gap:22,rank_gap:28})}}),null,{expandContainers:false});
  await mkdir(folder);
  const bytes=native.stringifyData(diagram)+"\n";
  await writeFile(join(folder,"diagram.json"),bytes,{flag:"wx"});
  await save(join(folder,"declared.json"),input);
  return {...row,nodes:shapes.length,groups:input.nodes.filter(item=>item.shape==="group").length,
    edges:links.length,sha256:hash(bytes)};
}

if (command==="freeze") {
  if (revision!==manifest.baseline) throw Error("Freeze with the published starting implementation.");
  const cases=[];
  for (const row of manifest.cases) cases.push(await freezeCase(row,join(frozen,row.id)));
  await save(join(frozen,"inputs.json"),{version:1,baseline:revision,manifest_sha256:hash(manifestBytes),cases});
  await copyFile(manifestPath,join(frozen,"manifest.json"));
  for (const row of cases) console.log(row.id,row.nodes,row.edges,row.sha256);
  process.exit();
}

function assertNative(input,result) {
  assert.equal(result.id,input.id);
  assert.equal(result.title,input.title);
  const nodes=value=>value.nodes.map(({NodeParams,NodeStyleParams,...record})=>{
    const {x,y,width,height,...geometry}=NodeParams;
    const {font_size,...style}=NodeStyleParams;
    return {...record,geometry,style};
  });
  const edges=value=>value.edges.map(({EdgeParams,...record})=>{
    const {label_offset_x,label_offset_y,...geometry}=EdgeParams;
    return {...record,geometry};
  });
  assert.ok(native.equalNative(nodes(input),nodes(result)),"Native layout changed shape semantics, styles or grouping.");
  assert.ok(native.equalNative(edges(input),edges(result)),"Native layout changed a connection, port or waypoint.");
  assert.ok(native.equalNative(input.metadata,result.metadata),"Native layout changed diagram metadata.");
  return result.nodes.flatMap((item,index)=>item.NodeStyleParams.font_size===input.nodes[index].NodeStyleParams.font_size ?
    [] : [[item.id,input.nodes[index].NodeStyleParams.font_size,item.NodeStyleParams.font_size]]);
}

function graphvizInput(input) {
  const nodes=input.nodes.map((record,index)=>({record,dotId:"n"+index}));
  const ids=new Map(nodes.map(({record,dotId})=>[record.id,dotId]));
  const children=new Map();
  for (const item of nodes) {
    const parent=item.record.NodeParams.parent;
    if (!children.has(parent)) children.set(parent,[]);
    children.get(parent).push(item);
  }
  const quote=value=>JSON.stringify(value);
  const emit=(items,indent)=>items.flatMap(({record,dotId})=>{
    const {width,height,shape}=record.NodeParams;
    if (shape==="group") return [
      indent+"subgraph cluster_"+dotId+" {",
      indent+"  "+'graph [id='+quote(dotId)+",label="+quote(record.label)+'];',
      ...emit(children.get(record.id)??[],indent+"  "),indent+"}",
    ];
    return [indent+dotId+" [id="+quote(dotId)+",label="+quote(record.label)+
      ",width="+(width/72)+",height="+(height/72)+",fontsize="+record.NodeStyleParams.font_size+
      (shape==="diamond"?",shape=diamond":"")+"];"];
  });
  const {direction,gap,rank_gap,padding}=input.LayoutParams;
  const dot=[
    "digraph NativePortfolio {",
    '  graph [rankdir='+direction+',splines=ortho,overlap=false,pad=0.50,nodesep='+gap/72+',ranksep='+rank_gap/72+
      ',margin='+padding/72+',bgcolor="#f2f6fb",fontname="Arial",fontsize=16];',
    '  node [shape=box,style="rounded,filled",fixedsize=false,fontname="Arial",fillcolor=white,color="#13788e",margin=0];',
    '  edge [color="#13788e",arrowsize=0.8,fontname="Arial",fontsize=12];',
    ...emit(children.get(null)??[],"  "),
    ...input.edges.map(record=>"  "+ids.get(record.source)+" -> "+ids.get(record.target)+" [id="+quote(record.id)+
      (record.label?",xlabel="+quote(record.label):"")+"];"),
    "}",
  ].join("\n");
  return {dot,nodes,ids};
}

function exactGraphviz(input,topology,plan) {
  const objects=new Map(topology.objects.map(item=>[item._gvid,item]));
  const actual=new Map(topology.objects.map(item=>[item.id,item]));
  const groups=new Map(plan.nodes.filter(({record})=>record.NodeParams.shape==="group").map(({record,dotId})=>
    [record.id,actual.get(dotId)]));
  assert.equal(actual.size,input.nodes.length);
  assert.equal(topology.edges.length,input.edges.length);
  for (const {record,dotId} of plan.nodes) {
    const actualNode=actual.get(dotId);
    assert.ok(actualNode,"Graphviz omitted "+record.id);
    assert.equal(actualNode.label.replaceAll("\\n","\n"),record.label);
    const owningGroups=[...groups].filter(([,group])=>(actualNode.nodes
      ? group.subgraphs?.includes(actualNode._gvid) : group.nodes?.includes(actualNode._gvid)))
      .map(([id])=>id);
    const parent=record.NodeParams.parent;
    if (parent===null) assert.equal(owningGroups.length,0);
    else {
      assert.ok(owningGroups.includes(parent),"Missing declared container for "+record.id);
      // An enclosing cluster may list every nested descendant in the Graphviz JSON.
      for (const id of owningGroups) {
        let cursor=parent;
        while (cursor!==null && cursor!==id) cursor=input.nodes.find(node=>node.id===cursor).NodeParams.parent;
        assert.equal(cursor,id,"Graphviz inserted an extra membership for "+record.id);
      }
    }
  }
  const edges=new Map(topology.edges.map(item=>[item.id,item]));
  for (const record of input.edges) {
    const item=edges.get(record.id);
    assert.ok(item,"Graphviz omitted "+record.id);
    assert.equal(objects.get(item.tail).id,plan.ids.get(record.source));
    assert.equal(objects.get(item.head).id,plan.ids.get(record.target));
    assert.equal(item.xlabel??"",record.label);
  }
}

const frozenManifest=JSON.parse(await readFile(join(frozen,"inputs.json")));
if (frozenManifest.manifest_sha256!==hash(manifestBytes)) throw Error("The frozen portfolio manifest changed.");
const layouts=[];
const started=performance.now();
const viz=await instance();
const referenceInitMs=performance.now()-started;
for (const row of frozenManifest.cases) {
  if (values.case?.length && !values.case.includes(row.id)) continue;
  const directory=join(destination,row.id);
  await mkdir(directory);
  const bytes=await readFile(join(frozen,row.id,"diagram.json"));
  assert.equal(hash(bytes),row.sha256,"Frozen input bytes changed for "+row.id);
  const input=native.validate(native.parseData(bytes.toString("utf8")));
  const plan=graphvizInput(input), engines=[];
  await writeFile(join(directory,"comparison.dot"),plan.dot,{flag:"wx"});
  const selected=values.engine?.length ? values.engine.filter(name=>row.engines.includes(name)||
    name==="candidate"||name==="graphviz-dot-polyline") : row.engines;
  for (const name of selected) {
    try {
      const time=performance.now();
      if (name.startsWith("graphviz-")) {
        const fallback=name==="graphviz-dot-polyline";
        const engine=fallback ? "dot" : name.slice("graphviz-".length);
        const dot=fallback ? plan.dot.replace("splines=ortho","splines=polyline") : plan.dot;
        const topology=viz.renderJSON(dot,{engine});
        const svg=viz.render(dot,{engine,format:"svg"});
        if (svg.status!=="success") throw Error(JSON.stringify(svg.errors));
        exactGraphviz(input,topology,plan);
        const elapsed_ms=performance.now()-time;
        if (fallback) await writeFile(join(directory,name+".dot"),dot,{flag:"wx"});
        await save(join(directory,name+".json"),topology);
        await writeFile(join(directory,name+".svg"),svg.output,{flag:"wx"});
        engines.push({name,native:false,elapsed_ms,diagnostics:svg.errors,verified:true,
          labels:plan.nodes.map(({dotId,record})=>[dotId,record.label,record.NodeParams.shape==="group",
            plan.ids.get(record.NodeParams.parent)??null]),
          connections:input.edges.map(record=>[record.id,plan.ids.get(record.source),plan.ids.get(record.target),record.label]),
          routing:fallback?"polyline":"orthogonal"});
      } else {
        const result=name==="candidate"
          ? native.validate(native.parseData(await readFile(join(resolve(values.candidates),row.id,"diagram.json"),"utf8")))
          : await native.arrangeGraph({...input,LayoutParams:{...input.LayoutParams,
            algorithm:name==="elk-layered"?"elk-layered":"dagre"}},null,[],native.solver);
        const elapsed_ms=name==="candidate" ? null : performance.now()-time;
        const font_changes=assertNative(input,result);
        await writeFile(join(directory,name+".json"),native.stringifyData(result)+"\n",{flag:"wx"});
        engines.push({name,native:true,elapsed_ms,verified:true,font_changes,
          labels:input.nodes.map(record=>[record.id,record.label,record.NodeParams.shape==="group",record.NodeParams.parent]),
          connections:input.edges.map(record=>[record.id,record.source,record.target,record.label])});
      }
    } catch (error) { engines.push({name,verified:false,error:String(error.message)}); }
    console.log(row.id,name,engines.at(-1).verified?"verified":engines.at(-1).error);
  }
  layouts.push({...row,engines});
}
await save(join(destination,"layouts.json"),{version:1,revision,from:frozen,manifest_sha256:hash(manifestBytes),
  bundle_sha256:hash(compiled.outputFiles[0].contents),graphvizVersion,referenceInitMs,
  review_minimums_px:manifest.review_minimums_px,
  timing:"One serial observation per case and engine. Graphviz time includes JSON and SVG. Native time is layout only.",
  cases:layouts});
