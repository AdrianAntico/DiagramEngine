import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`export * from "./agent-native.mjs";
    export {makeTemplate} from "../js/templates.js";
    export {defaults,newEdge,newNode,stringifyData,validate} from "../js/model.js";`,
    resolveDir:dirname(fileURLToPath(import.meta.url)),sourcefile:"agent-check.mjs"},
  write:false,bundle:true,platform:"node",format:"esm",
});
const directory = await mkdtemp(join(tmpdir(),"diagram-studio-agent-native-"));
const moduleFile = join(directory,"test-bundle.mjs");
await writeFile(moduleFile,bundle.contents,{flag:"wx"});
const native = await import(pathToFileURL(moduleFile));
await unlink(moduleFile);
await rmdir(directory);
const {advancedTools,defaults,makeTemplate,newEdge,newNode,runAdvancedTool,stringifyData,validate} = native;
const sample = () => makeTemplate("approval");

test("native tools discover closed schemas and reject filesystem, code, and unknown tools", async () => {
  const names = new Set(advancedTools.map(tool => tool.name));
  assert.equal(names.size,advancedTools.length);
  assert.ok(advancedTools.every(tool => tool.parameters.additionalProperties === false));
  await assert.rejects(runAdvancedTool("prepare_publication",{path:"C:/output.pptx"},{document:sample()}),/Invalid arguments/);
  await assert.rejects(runAdvancedTool("review_routes",{source:"process.exit()"},{document:sample()}),/Invalid arguments/);
  await assert.rejects(runAdvancedTool("constructor",{}, {document:sample()}),/Unknown registered/);
  const canceled = AbortSignal.abort(Error("Canceled before native execution"));
  await assert.rejects(runAdvancedTool("inspect_source",{}, {document:sample(),signal:canceled}),/Canceled before/);
});

test("Motion changes use native interpolation and preserve the baseline and typed IDs", async () => {
  const original = sample();
  const document = validate({...original,edges:[],nodes:[newNode(1,"Numeric"),newNode("1","Text")]});
  const before = stringifyData(document);
  const create = {kind:"node",target:1,property:"x",duration:4,time:0,value:-0};
  const started = await runAdvancedTool("set_motion_keyframe",create,{document});
  const finished = await runAdvancedTool("set_motion_keyframe",{...create,time:4,value:80},{document:started.document});
  assert.equal(stringifyData(document),before);
  assert.deepEqual(finished.document.nodes,document.nodes);
  const {result:info} = await runAdvancedTool("inspect_motion",{}, {document:finished.document});
  assert.equal(info.items[0].target,1);
  assert.equal(info.items[0].keyframes,2);
  const first = await runAdvancedTool("sample_motion",{time:0,target:1,kind:"node"},{document:finished.document});
  const middle = await runAdvancedTool("sample_motion",{time:2,target:1,kind:"node"},{document:finished.document});
  const text = await runAdvancedTool("sample_motion",{time:2,target:"1",kind:"node"},{document:finished.document});
  assert.ok(Object.is(first.result.items[0].value,-0));
  assert.equal(middle.result.items[0].value,40);
  assert.equal(text.result.count,0);
  const compared = await runAdvancedTool("compare_candidate",{}, {document:finished.document,baseline:document});
  assert.equal(compared.result.count,1);
  assert.deepEqual(compared.result.items[0].path,["metadata"]);
  await assert.rejects(runAdvancedTool("set_motion_keyframe",{...create,time:5}, {document:finished.document}),/outside the timeline/);
  await assert.rejects(runAdvancedTool("set_motion_keyframe",{...create,target:2}, {document:finished.document}),/target is absent/);
  await assert.rejects(runAdvancedTool("set_motion_keyframe",create,
    {document:finished.document,scope:{nodes:["1"],edges:[]}}),/edit scope/);
});

test("hidden or locked layers and driven tracks are preserved", async () => {
  const original = sample(), target = original.nodes[0].id;
  const locked = validate({...original,metadata:{...original.metadata,
    diagramStudioLayers:[{id:"base",name:"Base",visible:true,locked:true}]}});
  const keyframe = {kind:"node",target,property:"x",duration:4,time:0,value:20};
  await assert.rejects(runAdvancedTool("set_motion_keyframe",keyframe,{document:locked}),/unlock/);
  const draft = await runAdvancedTool("set_motion_keyframe",keyframe,{document:original});
  const timeline = structuredClone(draft.document.metadata.diagramEngineMotion);
  timeline.tracks[0].keyframes = [];
  timeline.tracks[0].expression = ["time"];
  const driven = validate({...original,metadata:{...original.metadata,diagramEngineMotion:timeline}});
  await assert.rejects(runAdvancedTool("set_motion_keyframe",keyframe,{document:driven}),/driven by an expression/);
  // The caller cannot change an existing timeline's timing via a keyframe edit.
  await assert.rejects(runAdvancedTool("set_motion_keyframe",{...keyframe,duration:5},
    {document:draft.document}),/existing timeline duration/);
});

test("publication, source and route tools use native structures without mutating the active diagram", async () => {
  const document = sample(), before = stringifyData(document);
  const source = await runAdvancedTool("inspect_source",{section:"relationships"},{document});
  assert.equal(source.result.statistics.edges,document.edges.length);
  assert.equal(source.result.items[0].basis,"native");
  const routes = await runAdvancedTool("review_routes",{}, {document});
  assert.equal(routes.result.coverage.total,document.edges.length);
  assert.ok(Number.isInteger(routes.result.crossings));
  assert.ok(Number.isInteger(routes.result.overlaps));
  const {publication,result} = await runAdvancedTool("prepare_publication",{}, {document});
  assert.equal(publication.format,"DiagramEngineDocument");
  assert.equal(result.pages.length,publication.pages.length);
  assert.equal(stringifyData(publication.pages.at(-1)),before);
  assert.equal(stringifyData(document),before);
  const appendix = await runAdvancedTool("inspect_pages",{page:document.id},{document,publication});
  assert.equal(appendix.result.edges,document.edges.length);
  assert.equal(appendix.result.position,result.pages.length);
});

test("global native theme changes require explicit Whole diagram authority and preserve records", async () => {
  const document = sample();
  await assert.rejects(runAdvancedTool("set_theme",{mode:"ink"},{document,scope:{nodes:document.nodes.map(n=>n.id),edges:[]}}),
    /Whole diagram/);
  await assert.rejects(runAdvancedTool("set_theme",{mode:"ink",palette:"invented"},{document,whole:true}),/Invalid arguments/);
  await assert.rejects(runAdvancedTool("set_theme",{font_family:"url(evil)"},{document,whole:true}),/Invalid ThemeParams/);
  await assert.rejects(runAdvancedTool("set_theme",{}, {document,whole:true}),/no native change/);
  const changed = await runAdvancedTool("set_theme",{mode:"ink",accent:"#66AAFF"},{document,whole:true});
  assert.deepEqual(changed.document.ThemeParams,{...document.ThemeParams,mode:"ink",accent:"#66AAFF"});
  assert.deepEqual(changed.document.nodes,document.nodes);
  assert.deepEqual(changed.document.edges,document.edges);
  const locked = validate({...document,metadata:{...document.metadata,
    diagramStudioLayers:[{id:"base",name:"Base",visible:true,locked:true}]}});
  await assert.rejects(runAdvancedTool("set_theme",{mode:"ink"},{document:locked,whole:true}),/unlock/);
});

function relationshipFixture() {
  const baseline = sample();
  const port = (id,direction,value_type = "reading",max_connections = null) =>
    ({...defaults("Port"),id,direction,value_type,max_connections});
  const source = {...newNode("source"),ports:[port("out","output")]};
  const old = {...newNode(1),ports:[port("entry","input")]};
  const next = {...newNode("1"),ports:[port("entry","input","reading",1),port("reserved","input","reading",1),
    port("closed","input","reading",0),port("mismatch","input","temperature"),port("out","output")]};
  const connection = newEdge(7,source.id,old.id,"out","entry");
  connection.label = "Declared pathway";
  connection.metadata = {evidence:"retained"};
  connection.EdgeParams.waypoints = [[125,144]];
  const occupied = newEdge("7",source.id,next.id,"out","reserved");
  return validate({...baseline,nodes:[source,old,next],edges:[connection,occupied]});
}

test("relationship changes use typed endpoints, retain metadata and route, and validate native named ports", async () => {
  const document = relationshipFixture(), before = stringifyData(document);
  const scope = {nodes:["1"],edges:[7]};
  const request = {edge:7,target:"1",direction:"bidirectional"};
  const result = await runAdvancedTool("update_relationship",request,{document,scope});
  const [edge,occupied] = result.document.edges;
  assert.deepEqual(edge,{...document.edges[0],target:"1",EdgeParams:{...document.edges[0].EdgeParams,direction:"bidirectional"}});
  assert.deepEqual(occupied,document.edges[1]);
  assert.equal(stringifyData(document),before);
  const cleared = await runAdvancedTool("update_relationship",{edge:7,target_port:null},{document:result.document,scope});
  assert.equal(cleared.document.edges[0].EdgeParams.target_port,null);
  const retained = await runAdvancedTool("update_relationship",{edge:7,direction:"undirected"},
    {document:result.document,scope:{nodes:[],edges:[7]}});
  assert.equal(retained.document.edges[0].EdgeParams.target_port,"entry");
  const direction = await runAdvancedTool("update_relationship",{edge:7,direction:"undirected"},{document,scope:{nodes:[],edges:[7]}});
  assert.equal(direction.document.edges[0].EdgeParams.direction,"undirected");
  await assert.rejects(runAdvancedTool("update_relationship",request,{document,scope:{nodes:[1],edges:[7]}}),/approved edit scope/);
  await assert.rejects(runAdvancedTool("update_relationship",request,{document,scope:{nodes:["1"],edges:["7"]}}),/approved edit scope/);
  await assert.rejects(runAdvancedTool("update_relationship",{...request,target:"missing"},{document,scope}),/Unknown typed node/);
  for (const port of ["closed","reserved"])
    await assert.rejects(runAdvancedTool("update_relationship",{...request,target_port:port},{document,scope}),/capacity/);
  await assert.rejects(runAdvancedTool("update_relationship",{...request,target_port:"mismatch"},{document,scope}),/value types must match/);
  await assert.rejects(runAdvancedTool("update_relationship",{...request,target_port:"out"},{document,scope}),/incompatible endpoint/);
  await assert.rejects(runAdvancedTool("update_relationship",{...request,target_port:"unlisted"},{document,scope}),/incompatible endpoint/);
  const lockedDestination = validate({...document,metadata:{...document.metadata,diagramStudioLayers:[
    {id:"base",name:"Base",visible:true,locked:false},{id:"review",name:"Review",visible:true,locked:true},
  ]},nodes:document.nodes.map(node=>node.id==="1"
    ? {...node,metadata:{...node.metadata,diagramStudioLayer:"review"}} : node)});
  await assert.rejects(runAdvancedTool("update_relationship",request,{document:lockedDestination,scope}),/unlock/);
});

test("relationship editing respects the native connection editing preference", async () => {
  const before = relationshipFixture();
  const document = validate({...before,InteractionParams:{...before.InteractionParams,connectable:false}});
  const scope = {nodes:["1"],edges:[7]};
  await assert.rejects(runAdvancedTool("update_relationship",{edge:7,target:"1"},{document,scope}),
    /Connection editing is disabled/);
  await assert.rejects(runAdvancedTool("update_relationship",{edge:7,direction:"undirected"},{document,scope}),
    /Connection editing is disabled/);
});

test("new native ports merge defaults on one typed, scoped, editable node", async () => {
  const document = relationshipFixture(), scope = {nodes:[1],edges:[]};
  const draft = await runAdvancedTool("add_port",{node:1,id:"audit",direction:"output"},{document,scope});
  assert.deepEqual(draft.document.nodes[1].ports.at(-1),{...defaults("Port"),id:"audit",direction:"output"});
  assert.deepEqual(draft.document.nodes[2],document.nodes[2]);
  assert.deepEqual(draft.document.edges,document.edges);
  await assert.rejects(runAdvancedTool("add_port",{node:1,id:"entry"},{document,scope}),/Duplicate port/);
  await assert.rejects(runAdvancedTool("add_port",{node:"1",id:"audit"},{document,scope}),/approved edit scope/);
  await assert.rejects(runAdvancedTool("add_port",{node:1,id:"audit",offset:1.1},{document,scope}),/Invalid arguments/);
  const locked = validate({...document,metadata:{...document.metadata,
    diagramStudioLayers:[{id:"base",name:"Base",visible:true,locked:true}]}});
  await assert.rejects(runAdvancedTool("add_port",{node:1,id:"audit"},{document:locked,scope}),/unlock/);
  await assert.rejects(runAdvancedTool("update_relationship",{edge:7,direction:"undirected"},
    {document:locked,scope:{nodes:[],edges:[7]}}),/unlock/);
});
