import assert from "node:assert/strict";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {test} from "node:test";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";

const {outputFiles:[bundle]} = await build({
  stdin:{contents:`export * from "./agent-visual-diagnostics.mjs";
    export {makeTemplate} from "../js/templates.js";
    export {newEdge,newNode,validate} from "../js/model.js";`,
    resolveDir:dirname(fileURLToPath(import.meta.url)),sourcefile:"visual-diagnostics-check.mjs"},
  write:false,bundle:true,platform:"node",format:"esm",
});
const directory = await mkdtemp(join(tmpdir(),"diagram-studio-visual-diagnostics-"));
const filename = join(directory,"test-bundle.mjs");
await writeFile(filename,bundle.contents,{flag:"wx"});
const {captionRepairActions,diagnosticContext,makeTemplate,newNode,newEdge,
  preservesVisualFindings,recommendedVisualCrop,validate} = await import(pathToFileURL(filename));
await unlink(filename);
await rmdir(directory);

const textFind = (kind,id,issue,crop=[11,22,90,65])=>({kind,id,role:"label",issues:[issue],crop});
const observation = (findings,fields={})=>({receipt:{document_view_box:[-40,-40,800,565],
  diagnostics:{findings,omitted:0,group_review_complete:true,group_overlaps:0,...fields}}});

test("selects a bounded crop and measured context by typed owner, retaining route evidence",()=>{
  const clipped = textFind("node",1,"clipped-text");
  const sameSpelling = textFind("node","1","covered-text",[44,21,99,66]);
  const crossing = {kind:"route",ids:[1,"1"],issues:["route-crossing"],crop:[250,90,100,100]};
  const view = observation([clipped,sameSpelling,crossing]);
  assert.deepEqual(recommendedVisualCrop(view,{nodes:["1"],edges:[]}),sameSpelling.crop);
  assert.deepEqual(recommendedVisualCrop(view,{nodes:[],edges:["1"]}),crossing.crop);
  assert.deepEqual(diagnosticContext(view,{nodes:[1],edges:["1"]}).findings,[clipped,crossing]);
  assert.equal(recommendedVisualCrop(view,{nodes:["missing"],edges:[]}),null);
  const dense = observation(Array.from({length:8},()=>clipped),{omitted:2});
  assert.equal(diagnosticContext(dense,{nodes:[1],edges:[]}).findings.length,6);
  assert.equal(diagnosticContext(dense,{nodes:[1],edges:[]}).omitted,4);
});

test("checks the affected identity as well as aggregate visual quality",()=>{
  const previous = textFind("edge",1,"interfering-connector");
  const replacement = textFind("edge","1","interfering-connector");
  assert.ok(preservesVisualFindings(observation([previous]),observation([])));
  assert.equal(preservesVisualFindings(observation([previous]),observation([replacement])),false);
  assert.equal(preservesVisualFindings(observation([]),observation([],{group_overlaps:1})),false);
  assert.equal(preservesVisualFindings(observation([]),observation([],{group_review_complete:false})),false);
  assert.ok(preservesVisualFindings(observation([previous],{omitted:2}),observation([replacement])));
});

test("measured caption suggestion is scoped, offsets only, and leaves authored intent intact",()=>{
  const anchored = (id,x,y,side)=>{
    const node = newNode(id,String(id));
    Object.assign(node.NodeParams,{x,y,width:120,height:80});
    node.ports = [{id:"terminal",side,offset:.5,direction:"both",label:"",value_type:"",max_connections:null}];
    return node;
  };
  const nodes = [anchored(1,0,200,"right"),anchored("1",600,200,"left"),
    anchored("up",300,0,"bottom"),anchored("down",300,480,"top")];
  const edges = [newEdge(1,1,"1"),newEdge("1","up","down")];
  for (const edge of edges) Object.assign(edge.EdgeParams,{
    routing:"orthogonal",source_port:"terminal",target_port:"terminal",
  });
  edges[0].label = "Prepared sample payload";
  edges[0].metadata = {signed:-0};
  const document = validate({...makeTemplate("approval"),nodes,edges});
  const before = structuredClone(document);
  const view = observation([textFind("edge",1,"interfering-connector")],
    {caption_plates:[{id:1,width:151,height:25}]});
  const scope = {nodes:[],edges:[1]};
  const [action] = captionRepairActions(document,view,scope);
  assert.equal(action?.id,1);
  assert.equal(action.action_type,"set_route");
  assert.deepEqual(Object.keys(action.route).sort(),["label_offset_x","label_offset_y"]);
  assert.ok(action.route.label_offset_x || action.route.label_offset_y);
  assert.deepEqual(document,before);
  assert.deepEqual(captionRepairActions(document,view,{nodes:[],edges:["1"]}),[]);
  const authored = structuredClone(document);
  authored.edges[0].EdgeParams.label_offset_y = 12;
  assert.deepEqual(captionRepairActions(authored,view,scope),[]);
});
