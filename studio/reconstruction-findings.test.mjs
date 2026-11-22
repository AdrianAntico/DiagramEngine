import assert from "node:assert/strict";
import {test} from "node:test";
import {collectReconstructionFindings} from "./reconstruction-findings.js";

const node = (id, metadata = {}) => ({id, label: "Shape " + id, metadata});
const edge = (id, metadata = {}) => ({id, label: "Link " + id, metadata});
const note = reconstructionUncertainty => ({reconstructionUncertainty});
const issue = (code, kind, id, source_evidence) => ({code, target:kind ? {kind, id} : null, source_evidence});
const document = (nodes, edges, ledger) => ({nodes, edges, metadata:{reconstruction:{optimization:{ledger}}}});

test("all 32 typed notes remain individually reviewable and are grouped by consequence", () => {
  const nodes = [node(1, note("Numeric one")),node("1",note("String one")),
    ...Array.from({length:25}, (_, index) => node(index + 2,note("Read the label")))];
  const edges = [edge(1,note("Confirm endpoints")),edge("1",{...note("Read the edge text"),reconstructionReviewScope:"caption"}),
    ...Array.from({length:3}, (_, index) => edge(index + 2,note("Confirm endpoints")))];
  const {findings, counts} = collectReconstructionFindings(document(nodes,edges,[]));
  assert.equal(findings.length,32);
  assert.equal(new Set(findings.map(item => item.key)).size,32);
  assert.deepEqual(counts,{relationships:4,objects:0,labels:28,appearance:0});
  assert.equal(findings[0].object.id,1);
  assert.deepEqual(findings.filter(item => item.kind==="nodes").slice(0,2).map(item=>item.object.id),[1,"1"]);
});

test("conversion observations enrich one card without reviving accepted labels", () => {
  const history = {reconstructionReviewHistory:[{note:"Check text",resolution:"label"}]};
  const nodes = [node(1,history),node("1",note("Check source text"))];
  const ledger = [issue("rendered_text_differs","node",1,{}),
    issue("rendered_text_differs","node","1",{bounds:[8,10,24,30]}),
    issue("glyph_footprint_differs","node","1",{}),
    issue("outline_bounds_differ","node",1,{}),
    issue("source_stroke_unresolved",null,null,{stroke:{path:[[9,5],[12,5]]}}),
    issue("feedback_coverage_limit",null,null,{})];
  const {findings, counts, observationCount} = collectReconstructionFindings(document(nodes,[],ledger));
  assert.equal(observationCount,6);
  assert.deepEqual(counts,{relationships:1,objects:1,labels:1,appearance:0});
  assert.equal(findings[0].object,undefined);
  assert.deepEqual(findings[0].sourceBounds,[9,5,3,1]);
  assert.equal(findings[1].object.id,1);
  assert.deepEqual(findings[2].sourceBounds,[8,10,24,30]);
  assert.equal(findings[2].note,"Check source text");
  assert.equal(findings[2].observations.length,2);
});

test("ordinary native documents can carry unrelated legacy comparison metadata", () => {
  const withoutReport = {nodes:[node("n",note("Read me"))], edges:[],
    metadata:{reconstruction:{optimization:"old freeform notes"}}};
  assert.equal(collectReconstructionFindings(withoutReport).report,null);
  const withObservation = document(withoutReport.nodes, [], [{code:{toString:42}}]);
  assert.deepEqual(collectReconstructionFindings(withObservation).findings.map(item => item.note),["Read me"]);
});

const stroke = (first, last, startHead, endHead) => ({
  ends: [{region: first, arrowhead: startHead}, {region: last, arrowhead: endHead}],
});

test("crossing review shows actual named endpoints and follows the measured arrow direction", () => {
  const nodes = [{...node(1), label: "Initial review"}, {...node("1"), label: "Final review"},
    {...node("review"), label: "Review decision"}, node("archive")];
  const evidence = {bounds: [42, 24, 19, 19], straight_through: [
    stroke(1, "1", false, true),
    stroke("review", "archive", true, false),
  ]};
  const diagram = document(nodes, [], [issue("source_crossing_unresolved", null, null, evidence)]);
  const unchanged = structuredClone(diagram);
  const {findings, counts} = collectReconstructionFindings(diagram);
  assert.equal(counts.relationships, 1);
  assert.deepEqual(findings[0].observations, [
    "Check whether these lines cross or join",
    "Possible route from “Initial review” to “Final review”.",
    "Possible route from “Shape archive” to “Review decision”.",
  ]);
  assert.deepEqual(findings[0].sourceBounds, evidence.bounds);
  assert.equal(findings[0].object, undefined);
  assert.deepEqual(diagram, unchanged);
});

test("review makes no endpoint claims for missing labels or unsupported directions", () => {
  const nodes = [node("first"), node("second"), {...node("unread"), label: ""},
    {...node("duplicate"), label: "Shape first"}];
  const named = issue("source_crossing_unresolved", null, null, {straight_through: [
    stroke("first", "second", true, true),
    stroke("first", "unread", false, true),
  ]});
  const unknown = issue("source_crossing_unresolved", null, null, {straight_through: [
    stroke("first", "second", false, false),
    stroke("first", "duplicate", false, true),
  ]});
  const {findings} = collectReconstructionFindings(document(nodes, [], [named, unknown]));
  assert.deepEqual(findings.map(item => item.observations), [
    ["Check whether these lines cross or join", "Possible two-way route between “Shape first” and “Shape second”.",
      "Follow the lines in the original image to verify any unnamed endpoints."],
    ["Check whether these lines cross or join",
      "Follow the lines in the original image to distinguish endpoints with the same name."],
  ]);
});

test("confirming a measured strand resolves only the affected crossing findings", () => {
  const nodes = [{...node(1),label:"Start"}, {...node("1"),label:"Finish"}];
  const crossing = issue("source_crossing_unresolved", null, null, {straight_through:[stroke(1,"1",false,true)]});
  const ledger = [{...crossing,id:"first"}, {...crossing,id:"second"},
    {...issue("region_unmatched",null,null,{}),id:"unrelated"}];
  const diagram = document(nodes, [], ledger);
  const choices = ["first","second","unrelated"].map(findingId =>
    ({findingId,id:"strand",source:1,target:"1",direction:"directed"}));
  const before = collectReconstructionFindings(diagram, choices);
  assert.equal(before.counts.relationships,2);
  assert.deepEqual(before.findings[0].routeChoices.map(({sourceLabel,targetLabel}) => [sourceLabel,targetLabel]),
    [["Start","Finish"]]);
  const updated = {...diagram,edges:[edge("strand",{reconstructionConfirmedRoute:"strand"})]};
  const after = collectReconstructionFindings(updated, choices);
  assert.equal(after.counts.relationships,0);
  assert.equal(after.counts.objects,1);
  assert.equal(after.observationCount,3);
  assert.deepEqual(collectReconstructionFindings(diagram,choices),before);
});

test("multiline record labels have concise, disambiguated measured route actions", () => {
  const nodes = [{...node(1),label:"Record\n- start field"}, {...node("1"),label:"Record\n- finish field"},
    {...node("lab"),label:"Instrument\nColumn definitions"}];
  const ledger = [{...issue("source_crossing_unresolved", null, null, {}),id:"crossing"}];
  const choices = [{findingId:"crossing", id:"route", source:1, target:"lab", direction:"directed"}];
  const {findings} = collectReconstructionFindings(document(nodes,[],ledger),choices);
  assert.equal(findings[0].routeChoices[0].sourceLabel,"Record (1)");
  assert.equal(findings[0].routeChoices[0].targetLabel,"Instrument");
});
