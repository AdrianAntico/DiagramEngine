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
    export { defaults, newNode, newEdge, routeContext, edgePath, edgePorts, positions, key } from "./js/model.js";
  `, resolveDir:fileURLToPath(new URL("../", import.meta.url))},
  bundle:true, format:"esm", platform:"node", write:false,
});
const work = await mkdtemp(join(tmpdir(), "diagramengine-measured-route-"));
const bundle = join(work, "route.mjs");
await writeFile(bundle, bundled.outputFiles[0].text);
const {prepareReviewedRoute, defaults, newNode, newEdge, routeContext, edgePath, edgePorts, positions, key} = await import(pathToFileURL(bundle));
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

test("traced siblings share a split after moving a child and reopening", () => {
  const nodes=[newNode(1,"Root",300,0),newNode(2,"A",0,250),newNode(3,"B",600,400)];
  for(const n of nodes)n.ports=[{id:"pin",offset:.5,side:n.id===1?"bottom":"top"}];
  const edges=nodes.slice(1).map(n=>newEdge(n.id+10,1,n.id,"pin","pin"));
  for(const e of edges){e.metadata.tracedStroke=true;e.EdgeParams.routing="orthogonal";}
  const doc={nodes,edges,ThemeParams:defaults("ThemeParams"),LayoutParams:defaults("LayoutParams")};
  function paths(d){
    const c=routeContext(d),w=positions(d);
    return d.edges.map((e,i)=>{
      const [a,b]=edgePorts(e,d.nodes[0],w.get(key(1)),d.nodes[i+1],w.get(key(e.target)),d.LayoutParams);
      return edgePath(e,a,b,false,c)[0].split("Q")[0];
    });
  }
  const initial=paths(doc);
  assert.equal(initial[0],initial[1]);
  nodes[1].NodeParams.y+=80;
  const moved=paths(JSON.parse(JSON.stringify(doc)));
  assert.equal(moved[0],moved[1]);
  assert.notEqual(moved[0],initial[0]);
  edges[0].metadata={};
  assert.equal(routeContext(doc).splits.size,0);
});
