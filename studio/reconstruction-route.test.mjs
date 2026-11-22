import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {mkdtemp,rm,rmdir,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const bundled = await build({
  stdin:{contents:`
    export { prepareReviewedRoute } from "./studio/reconstruction-route.js";
    export { defaults, newNode } from "./js/model.js";
  `, resolveDir:fileURLToPath(new URL("../", import.meta.url))},
  bundle:true, format:"esm", platform:"node", write:false,
});
const work = await mkdtemp(join(tmpdir(), "diagramengine-measured-route-"));
const bundle = join(work, "route.mjs");
await writeFile(bundle, bundled.outputFiles[0].text);
const {prepareReviewedRoute, defaults, newNode} = await import(pathToFileURL(bundle));
await rm(bundle);
await rmdir(work);
const strandId = "review-strand-" + "a".repeat(24);

function sample() {
  const [source,target] = [newNode(7,"Source",0,0),newNode("7","Destination",400,95)];
  const snapshot = node => ({id:node.id, world_position:[node.NodeParams.x,node.NodeParams.y],
    NodeParams:{...node.NodeParams}, outline_style:{radius:node.NodeStyleParams.radius,
      border_width:node.NodeStyleParams.border_width}});
  return {
    document:{metadata:{},nodes:[source,target],edges:[],InteractionParams:defaults("InteractionParams")},
    witness:{id:strandId,endpoints:{source:snapshot(source),target:snapshot(target)},connection:{
      id:strandId,source:7,target:"7",source_anchor:{side:"bottom",offset:.375},
      target_anchor:{side:"left",offset:.625},direction:"directed",waypoints:[[60,145],[350,145]],
      width:2,color:"#334455",
    }},
  };
}

test("one patch adds the measured path with typed attachments and leaves the baseline intact", () => {
  const {document,witness} = sample();
  const baseline = structuredClone(document);
  const patch = prepareReviewedRoute(document,witness);
  assert.deepEqual(document,baseline);
  assert.equal(patch.edges.length,1);
  const [edge] = patch.edges;
  assert.equal(edge.source,7);
  assert.equal(edge.target,"7");
  assert.equal(edge.EdgeParams.source_port,patch.nodes[0].ports[0].id);
  assert.equal(edge.EdgeParams.target_port,patch.nodes[1].ports[0].id);
  assert.equal(patch.nodes[0].ports[0].offset,.375);
  assert.equal(patch.nodes[1].ports[0].offset,.625);
  assert.deepEqual(edge.EdgeParams.waypoints,witness.connection.waypoints);
  assert.equal(edge.metadata.reconstructionConfirmedRoute,strandId);
  assert.throws(() => prepareReviewedRoute({...document,...patch},witness),/already in the draft/);
  assert.throws(() => prepareReviewedRoute({...document,...patch,
    edges:[{...edge,id:"native-edge",metadata:{}}]},witness),/already follows the measured route/);
});

test("stale geometry, hidden endpoints and incompatible ports are refused", () => {
  const {document,witness} = sample();
  const source = document.nodes[0];
  source.NodeParams.x += 1;
  assert.throws(() => prepareReviewedRoute(document,witness),/endpoint changed/);
  source.NodeParams.x -= 1;
  document.metadata.diagramStudioLayers = [
    {id:"base",name:"Base",visible:true,locked:false},
    {id:"hidden",name:"Hidden",visible:false,locked:false},
  ];
  source.metadata.diagramStudioLayer = "hidden";
  assert.throws(() => prepareReviewedRoute(document,witness),/unlock both endpoint layers/);
  const reenabled = {...source, metadata:{}, ports:[
    {...defaults("Port"),...witness.connection.source_anchor,id:"input",direction:"input"},
  ]};
  assert.throws(() => prepareReviewedRoute({...document,nodes:[reenabled,document.nodes[1]]},witness),
    /cannot accept this direction/);
});
