import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {collectReconstructionFindings} from "./reconstruction-findings.js";

const {outputFiles} = await build({stdin:{contents:'export {prepareReviewedOutline,reviewedOutlineRegions} from "./studio/reconstruction-outline.js"; export {newNode} from "./js/model.js";',
  resolveDir:fileURLToPath(new URL("../", import.meta.url))},bundle:true,format:"esm",platform:"node",write:false});
const {prepareReviewedOutline, reviewedOutlineRegions, newNode} = await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const sha = "c".repeat(64);
const points = Array.from({length:32},(_, i) => [80+40*Math.cos(i*Math.PI/16), 70+30*Math.sin(i*Math.PI/16)]);
function diagram() {
  const evidence = {id:"rounded-outline-40-40",kind:"unresolved_rounded_outline",rounded_fit:"oval",
    bounds:[40,40,80,60], outline:structuredClone(points)};
  return {nodes:[],edges:[],metadata:{reconstruction:{reference:{sha256:sha,width:1600,height:1200},
    rectification:{method:"bounded_photo_resize",width:800,height:600},analysis:{native_units_per_pixel:2},
    optimization:{ledger:[{id:"original-issue",code:"region_unmatched",target:null,source_evidence:evidence}]}}}};
}
test("accepting a measured outline creates one source-positioned editable polygon", () => {
  const before = diagram(), archive = structuredClone(before);
  assert.equal(collectReconstructionFindings(before).findings[0].outlineId,"original-issue");
  const patch = prepareReviewedOutline(before,"original-issue",sha);
  const [node] = patch.nodes, g = node.NodeParams;
  assert.deepEqual(before,archive);
  assert.deepEqual([g.x,g.y,g.width,g.height,g.shape],[80,80,160,120,"polygon"]);
  for(const [i,[x,y]] of g.vertices.entries()) {
    assert.ok(Math.abs(g.x+x*g.width - 2*points[i][0]) < 1e-10);
    assert.ok(Math.abs(g.y+y*g.height - 2*points[i][1]) < 1e-10);
  }
  assert.deepEqual(node.ports,[]);
  assert.equal(node.label,"");
  const after = {...before,...patch};
  assert.throws(()=>prepareReviewedOutline(after,"original-issue",sha),/already occupies/);
  assert.equal(collectReconstructionFindings(after).findings.filter(f=>f.outlineId).length,0);
  assert.equal(collectReconstructionFindings(before).counts.objects,1);
  assert.deepEqual(reviewedOutlineRegions(before,{frameScale:[2,2]}),[]);
  const [region] = reviewedOutlineRegions(after,{frameScale:[2,2]});
  assert.deepEqual([region.x,region.y,region.width,region.height],[80,80,160,120]);
  assert.equal(region.id,node.id);
});
test("outline confirmation refuses different images, duplicate manual geometry, invalid frames and locked layers", () => {
  let d = diagram();
  assert.throws(()=>prepareReviewedOutline(d,"original-issue","b".repeat(64)),/Reopen/);
  assert.throws(()=>prepareReviewedOutline(d,"unknown",sha),/Reopen/);
  d.metadata.reconstruction.rectification.method = "perspective";
  assert.throws(()=>prepareReviewedOutline(d,"original-issue",sha),/frame/);
  d = diagram();
  d.metadata.reconstruction.optimization.ledger[0].source_evidence.outline[0] = [600,600];
  assert.throws(()=>prepareReviewedOutline(d,"original-issue",sha),/measurements/);
  d = diagram();
  const existing = newNode(7,"User shape",80,80);
  Object.assign(existing.NodeParams,{width:160,height:120});
  d.nodes = [existing];
  assert.throws(()=>prepareReviewedOutline(d,"original-issue",sha),/already occupies/);
  d = diagram();
  d.metadata.diagramStudioLayers = [{id:"base",name:"Base",visible:true,locked:true}];
  assert.throws(()=>prepareReviewedOutline(d,"original-issue",sha),/unlock/);
});
