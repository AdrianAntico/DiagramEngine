import "./reading-layout.test.mjs";
import test from "node:test";
import "./clipboard-reference.test.mjs";
import "./desktop-viewport.test.mjs";
import "./reconstruction-findings.test.mjs";
import "./reconstruction-route.test.mjs";
import {extractDiagramGoal} from "./operator-goals.mjs";
import {workspacePreferences} from "./workspace-preferences.mjs";
import {previewChannel, studioEnvironment} from "./start-python.mjs";
import assert from "node:assert/strict";
import {mkdir, mkdtemp, readFile, realpath, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {project, projectSaveName, save, load, projectHistory, projectSnapshot, saveProjectEdit, saveWithHistory, applyRevision, effective, makeOperations, rebuilt, reviewBuild, chooseBuildConflict, updateSource, updateVisual, updateViewport, recoveryTarget, loadRecovery, saveRecovery, workspaceFile, check, stringifyData, sameReconstructionSource} from "./dist/project.mjs";
import {authenticateScene3DHtml, canonicalSpecJSON, rememberRecent, scene3dRecord} from "./scene3d-open.mjs";

test("An edited direct draft can keep its source and omit a skipped optimization report", () => {
  const source = {mode:"faithful", proposal_sha256:"proposal", reference:{sha256:"source", width:700, height:410}};
  const record = (reconstruction, id = "draft") => ({id, metadata:{reconstruction}});
  const base = record({...source, optimization:{accepted:3}});
  assert.ok(sameReconstructionSource(base, base, true));
  assert.ok(sameReconstructionSource(record(source), base, true));
  assert.equal(sameReconstructionSource(record(source), base, false), false);
  assert.equal(sameReconstructionSource(record(source, "other"), base, true), false);
  assert.equal(sameReconstructionSource(record({...source, optimization:{accepted:0}}), base, true), false);
  assert.equal(sameReconstructionSource(record({...source, reference:{...source.reference, width:701}}), base, true), false);
  assert.equal(sameReconstructionSource(record({...source, rectification:{width:700}}), base, true), false);
});

test("Checkout startup isolates managed tools and finds Chrome or Edge without launching a browser", async () => {
  const original = {ELECTRON_RUN_AS_NODE: "1", diagramengine_studio_profile: "old",
    diagramengine_python: "old-python", PYTHONPATH: "old-package", PATH: "system"};
  assert.deepEqual(studioEnvironment("profile", {executable:"venv", managed:true}, "chrome", original),
    {PATH:"system", DIAGRAMENGINE_STUDIO_PROFILE:"profile", DIAGRAMENGINE_PYTHON:"venv",
      DIAGRAMENGINE_PREVIEW_CHANNEL:"chrome"});
  assert.equal(studioEnvironment("profile", null, null, original).diagramengine_python, "old-python");
  const temp = await realpath(tmpdir());
  const folder = await mkdtemp(join(temp, "de-browser-channel-"));
  try {
    const env = {ProgramFiles:folder};
    assert.equal(await previewChannel(env), null);
    const edge = join(folder, "Microsoft", "Edge", "Application");
    await mkdir(edge,{recursive:true});
    await writeFile(join(edge,"msedge.exe"),"");
    assert.equal(await previewChannel(env), "msedge");
    const chrome = join(folder, "Google", "Chrome", "Application");
    await mkdir(chrome,{recursive:true});
    await writeFile(join(chrome,"chrome.exe"),"");
    assert.equal(await previewChannel(env), "chrome");
    assert.equal(await previewChannel({...env,DIAGRAMENGINE_PREVIEW_CHANNEL:"msedge"}), "msedge");
  } finally {
    await rm(folder,{recursive:true,force:true});
  }
});

test("Save suggests a Windows-safe project filename from the current diagram title", () => {
  const value = project("Original title");
  const renamed = updateVisual(value, {...effective(value), title: "  Caf\u00e9: pressure/flow?.  "});
  assert.equal(projectSaveName(renamed), "Caf\u00e9 pressure flow.destudio");
  assert.equal(projectSaveName(renamed, join("folder", "original.json")), "original.json");
  assert.equal(projectSaveName(renamed, join("folder", "review.destudio")), "review.destudio");
  assert.equal(projectSaveName(project("NUL.txt")), "Diagram NUL.txt.destudio");
  assert.equal(projectSaveName(project("COM\u00b2")), "Diagram COM\u00b2.destudio");
  assert.equal(projectSaveName(project('..\\:*?|"<>')), "Untitled project.destudio");
  assert.equal(projectSaveName(project("x".repeat(119) + "\u{1f6a7}")), "x".repeat(119) + ".destudio");
});

test("Manifest open recognizes exact technical files and refuses unrelated or remote paths", async () => {
  const {isTechnicalSource, readTechnicalSource, repositoryManifests, matchesTechnicalSource} = await import("./dist/runner.mjs");
  for (const file of ["go.mod", "go.work", "pyproject.toml", "package-lock.json", "npm-shrinkwrap.json",
    "kubernetes.yaml", "KUBERNETES-MANIFESTS.YML", "kubernetes.json", "github-actions.yml"])
    assert.ok(isTechnicalSource(join(tmpdir(), file)));
  for (const file of ["openapi.json", "requirements.toml", "sample.mod", "diagram.json"])
    assert.equal(isTechnicalSource(join(tmpdir(), file)), false);
  assert.equal(isTechnicalSource(join(tmpdir(), ".github", "workflows", "ci.yaml")), true);
  assert.equal(isTechnicalSource(join(tmpdir(), ".github", "workflows", "nested", "ci.yaml")), false);
  await assert.rejects(readTechnicalSource("go.mod"), /Choose a local/);
  await assert.rejects(readTechnicalSource("//remote/share/go.mod"), /Choose a local/);
  await assert.rejects(repositoryManifests("//remote/share/project"), /Choose a regular local/);
  const folder = await mkdtemp(join(tmpdir(), "de manifest roots "));
  try {
    await mkdir(join(folder, "subdirectory"));
    await mkdir(join(folder, "go.work"));
    await writeFile(join(folder, "subdirectory", "pyproject.toml"), "");
    await writeFile(join(folder, "go.mod"), "");
    await writeFile(join(folder, "package-lock.json"), "{}");
    await mkdir(join(folder, ".github", "workflows"), {recursive: true});
    const workflow = join(folder, ".github", "workflows", "ci.yml");
    await writeFile(workflow, "");
    await writeFile(join(folder, ".github", "workflows", "notes.txt"), "");
    assert.deepEqual(await repositoryManifests(folder), [join(folder, "go.mod"), join(folder, "package-lock.json"), workflow]);
    const digest = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    assert.equal(await matchesTechnicalSource(join(folder, "go.mod"), {kind:"go", sha256:digest}), true);
    assert.equal(await matchesTechnicalSource(join(folder, "go.mod"), {kind:"python", sha256:digest}), false);
    assert.equal(await matchesTechnicalSource(workflow, {kind:"github-actions", sha256:digest}), true);
    assert.equal(await matchesTechnicalSource("//remote/share/go.mod", {kind:"go", sha256:digest}), false);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Open loads native diagrams into an unsaved project while normal project loading stays strict", async () => {
  const folder = await mkdtemp(join(tmpdir(), "de-native-open-"));
  try {
    const native = join(folder, "source.diagram.json");
    const base = project("Review the source").base;
    base.nodes[0].metadata = {exact: -0};
    const raw = JSON.stringify(base).replace('"exact":0', '"exact":-0.0');
    await writeFile(native, raw);
    await assert.rejects(load(native), /Invalid Studio project/);
    const draft = await load(native, {allowNative: true});
    assert.equal(draft.token, null);
    assert.equal(draft.value.title, base.title);
    assert.deepEqual(effective(draft.value), base);
    await save(join(folder, "local.destudio"), draft.value);
    assert.ok((await load(join(folder, "local.destudio"))).token);
    assert.equal(await readFile(native, "utf8"), raw);
    const namedLikeManifest = join(folder, "package-lock.json");
    await save(namedLikeManifest, draft.value);
    const reopened = await load(namedLikeManifest, {allowNative: true, manifestFallback: true});
    assert.ok(reopened.token);
    assert.deepEqual(effective(reopened.value), base);
    await writeFile(native, '\ufeff{"name":"npm-project","lockfileVersion":3,"packages":{}}');
    assert.equal(await load(native, {allowNative: true, manifestFallback: true}), null);
    await writeFile(native, '{"format":"DiagramEngineDocument","pages":[]}');
    await assert.rejects(load(native, {allowNative: true}), /multi-page publication/);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("History restores the destination camera across diagram replacements", () => {
  const original = project("Approval flow");
  original.base.ViewportParams = {x:48, y:-60, zoom:1.25};
  const replacement = project("Reconstructed source");
  replacement.base.ViewportParams = {x:8, y:24, zoom:0.8};
  const before = projectSnapshot(original), after = projectSnapshot(replacement);
  const editedView = updateViewport(replacement, {x:200, y:100, zoom:1.1});
  const restored = applyRevision(editedView, after, before);
  assert.deepEqual(effective(restored), effective(original));
  assert.deepEqual(effective(applyRevision(restored, before, after)), effective(replacement));
});

test("In-memory history keeps the camera and refuses a different native number", () => {
  const before = project("Approval flow");
  const native = effective(before);
  native.nodes[0].metadata.zero = -0;
  const after = updateVisual(before, native);
  const view = {x:31, y:-11, zoom:1.12};
  const current = updateViewport(after, view);
  const step = projectSnapshot(after);
  assert.equal(current.base, step.base);
  const undone = applyRevision(current, step, projectSnapshot(before));
  const restored = applyRevision(undone, projectSnapshot(before), step);
  assert.deepEqual(effective(restored).ViewportParams, view);
  assert.ok(Object.is(effective(restored).nodes[0].metadata.zero, -0));
  const changed = effective(current);
  changed.nodes[0].metadata.zero = 0;
  assert.throws(() => applyRevision(updateVisual(current, changed), step, projectSnapshot(before)), /has changed/);

  const reordered = {...step, operations:step.operations.map(operation =>
    Object.fromEntries(Object.entries(operation).reverse()))};
  assert.throws(() => applyRevision(current, reordered, projectSnapshot(before)), /has changed/);
});

test("Explicit requests preserve typed targets and leave unsupported clauses for review", () => {
  const records = [{kind:"node",label:"A",id:1},{kind:"node",label:"B",id:"1"}];
  const request = 'Rename "A" to "Check.". Set the fill of "B" to #c5ecff. Connect "A" to "B" with a directed connection ID a.b.';
  const compiled = extractDiagramGoal(request,records);
  assert.deepEqual(compiled.actions,[
    {action_type:"set_label",kind:"node",id:1,label:"Check."},
    {action_type:"set_style",kind:"node",ids:["1"],style:{fill:"#c5ecff"}},
    {action_type:"add_connection",id:"a.b",source:1,target:"1",direction:"directed"},
  ]);
  assert.deepEqual(compiled.goal.requirements.at(-1).args,[[1,"1"],["a.b"]]);
  assert.equal(compiled.goal.requirements.some(requirement =>
    requirement.predicate==="edge.exists" && requirement.args[0]==="a.b"),true);
  assert.equal(extractDiagramGoal('Rename "A" to "B" and delete C.',records),null);
  assert.equal(extractDiagramGoal('Rename "A" to "B". Also delete C.',records),null);
  assert.throws(() => extractDiagramGoal('Rename "A" to "B".',[...records,{kind:"node",label:"A",id:2}]),
    error => error.referenceStatus === "ambiguous");
});

test("A fully specified new workflow binds each connector to earlier typed declarations", () => {
  const first = 'Add a rectangle labeled "Collect" with ID collect at root x=40, y=320.';
  const second = 'Add a roundrect labeled "Review" with ID review at root x=250, y=320.';
  const link = 'Connect "Collect" to "Review" with a directed connection ID collect-review.';
  const compiled=extractDiagramGoal([first,second,link].join(" "),[]);
  assert.deepEqual(compiled.actions.map(item=>item.id),["collect","review","collect-review"]);
  assert.deepEqual(compiled.actions.at(-1),{
    action_type:"add_connection",id:"collect-review",source:"collect",target:"review",direction:"directed",
  });
  assert.throws(()=>extractDiagramGoal([first,link,second].join(" "),[]),error=>error.referenceStatus==="missing");
});

test("Studio layout preferences keep only bounded presentation fields", () => {
  const stable = workspacePreferences({mode:"reference", splitHeight:62.4, referenceWidth:550,
    properties:3, propertiesHeight:39.2, dock:"find", sections:{ThemeParams:true, metadata:false, arbitrary:true}, project:"other"});
  assert.deepEqual(stable, {mode:"reference", splitWidth:35, referenceWidth:95, splitHeight:62,
    referenceHeight:28, properties:5, propertiesHeight:39, dock:"find", sections:{ThemeParams:true, metadata:false}});
  assert.deepEqual(workspacePreferences(stable), stable);
  assert.equal(workspacePreferences({mode:"bad", splitWidth:Infinity}).splitWidth,35);
  assert.equal(workspacePreferences(undefined).mode,"visual");
});

test("Visual changes replay on a fresh source build without replacing source", () => {
  const base = project();
  const after = structuredClone(base.base);
  after.nodes[0].label = "Visual revision";
  after.nodes[0].metadata = {zero: -0, precision: 1.0000000000000002};
  const withVisual = {...base, source: "# handwritten source\\n", operations: makeOperations(base.base, after)};
  const newBase = structuredClone(base.base);
  newBase.nodes[1].label = "Source revision";
  const result = rebuilt(withVisual, newBase);
  assert.equal(result.source, withVisual.source);
  assert.equal(effective(result).nodes[0].label, "Visual revision");
  assert.equal(effective(result).nodes[1].label, "Source revision");
  assert.ok(Object.is(effective(result).nodes[0].metadata.zero, -0));
  newBase.nodes[0].label = "Concurrent revision";
  assert.throws(() => rebuilt(withVisual, newBase), /conflicts with source/);
});

test("Rebuild refuses to replay visual edits onto a different diagram", () => {
  const value = project();
  const reviewed = structuredClone(value.base);
  reviewed.nodes[0].label = "Reviewed local label";
  const local = updateVisual(value, reviewed);
  const incoming = {...value.base, id: "different-diagram"};
  assert.throws(() => rebuilt(local, incoming), /Replay requires the same diagram ID/);
  assert.deepEqual(effective(local), reviewed);
  assert.deepEqual(effective(rebuilt(value, incoming)), incoming);
  const viewed = updateViewport(value, {...value.base.ViewportParams, x: 100});
  assert.equal(effective(rebuilt(viewed, incoming)).ViewportParams.x, 100);
});

test("Source review resolves one typed field at a time and retains compatible canvas and source edits", () => {
  const initial = project();
  const {base} = initial;
  base.edges = [];
  base.nodes[0].id = 1;
  base.nodes[1].id = "1";
  base.nodes[0].metadata = {measurement: 0, limit: 1.0000000000000002};
  const canvas = structuredClone(base);
  canvas.nodes[0].metadata.measurement = -0;
  canvas.nodes[1].label = "Reviewed string identity";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(base);
  incoming.nodes[0].metadata.measurement = 22;
  incoming.title = "Incoming title";
  const review = reviewBuild(local, incoming);
  assert.equal(review.proposal, null);
  assert.deepEqual(review.conflict.operation.path, ["metadata", "measurement"]);
  assert.equal(review.conflict.operation.id, 1);
  assert.equal(review.conflict.incoming, 22);
  assert.ok(Object.is(review.conflict.operation.after, -0));
  for (const choice of ["source", "visual"]) {
    const {decisions, viewport} = chooseBuildConflict(review.conflict, choice, [], null);
    const resolved = reviewBuild(local, incoming, decisions, viewport);
    assert.equal(resolved.conflict, null);
    assert.equal(resolved.diagram.title, "Incoming title");
    assert.equal(resolved.diagram.nodes[1].label, "Reviewed string identity");
    assert.equal(resolved.diagram.nodes[0].metadata.limit, 1.0000000000000002);
    assert.ok(Object.is(resolved.diagram.nodes[0].metadata.measurement, choice === "source" ? 22 : -0));
    assert.deepEqual(effective(local), canvas);
  }
});

test("Source review admits a source removal while refusing to keep an absent field", () => {
  const initial = project();
  initial.base.edges = [];
  const canvas = structuredClone(initial.base);
  canvas.nodes[0].label = "Retained canvas";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(initial.base);
  incoming.nodes.shift();
  const review = reviewBuild(local, incoming);
  assert.equal(review.conflict.present, false);
  assert.throws(() => chooseBuildConflict(review.conflict, "visual", [], null), /choice is unavailable/);
  const {decisions} = chooseBuildConflict(review.conflict, "source", [], null);
  const resolved = reviewBuild(local, incoming, decisions);
  assert.deepEqual(resolved.diagram, incoming);
  assert.equal(resolved.changes[0].change, "removed");
});

test("Source review decides each contested metadata key while preserving other keys", () => {
  const initial = project();
  initial.base.metadata = {source_commit: "before", quality: 0, retired: "old", nullable: "old"};
  const canvas = structuredClone(initial.base);
  canvas.metadata = {
    source_commit: "before", quality: -0, nullable: null,
    reviewer: {references: [1, "1"], limit: 1.0000000000000002},
  };
  const value = updateVisual(initial, canvas);
  const incoming = structuredClone(initial.base);
  incoming.metadata = {source_commit: "incoming", quality: 12, retired: null, producer: "build-2"};

  function choose(key, keep, decisions) {
    const conflict = reviewBuild(value, incoming, decisions).conflict;
    assert.equal(conflict.metadataKey, key);
    assert.ok(conflict.keepCanvas);
    return chooseBuildConflict(conflict, keep, decisions, null).decisions;
  }
  const quality = choose("quality", "visual", []);
  const retired = choose("retired", "source", quality);
  for (const keep of ["visual", "source"]) {
    const decisions = choose("nullable", keep, retired);
    const resolved = reviewBuild(value, incoming, decisions);
    assert.equal(resolved.conflict, null);
    assert.deepEqual(resolved.proposal.base, incoming);
    const expected = {...incoming.metadata, quality: -0, reviewer: canvas.metadata.reviewer};
    if (keep === "visual") expected.nullable = null;
    assert.deepEqual(resolved.diagram.metadata, expected);
    assert.deepEqual(effective(resolved.proposal).metadata, expected);
  }
  const differentBuild = structuredClone(incoming);
  differentBuild.metadata.source_commit = "another revision";
  assert.equal(reviewBuild(value, differentBuild, quality).conflict.metadataKey, "quality");
  assert.deepEqual(effective(value), canvas);
});

test("Source review resolves competing connector attachments as a unit", () => {
  const initial = project();
  const {base} = initial;
  const port = (id, direction) => ({id, side: direction === "input" ? "left" : "right",
    offset: .5, label: "", direction, value_type: "power", max_connections: null});
  base.nodes[0].ports = [port("old-out", "output")];
  base.nodes[1].ports = [port("old-in", "input")];
  base.nodes[2].ports = [port("new-out", "output")];
  base.nodes[3].ports = [port("new-in", "input")];
  base.edges[0].id = 1;
  base.edges[1].id = "1";
  base.edges[0].EdgeParams.source_port = "old-out";
  base.edges[0].EdgeParams.target_port = "old-in";
  base.edges[0].metadata = {magnitude: 0, precision: 1.0000000000000002};
  const canvas = structuredClone(base);
  canvas.edges[0].source = base.nodes[2].id;
  canvas.edges[0].label = "Reviewed caption";
  canvas.edges[0].metadata.magnitude = -0;
  canvas.edges[0].EdgeParams.source_port = "new-out";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(base);
  incoming.edges[0].target = base.nodes[3].id;
  incoming.edges[0].EdgeParams.target_port = "new-in";
  incoming.edges[0].EdgeParams.direction = "bidirectional";
  incoming.edges[0].EdgeParams.label_offset_x = 16.25;
  incoming.edges[1].label = "Independent connection";
  incoming.edges.reverse();

  const review = reviewBuild(local, incoming);
  assert.equal(review.proposal, null);
  assert.equal(review.conflict.keepCanvas, true);
  assert.equal(review.conflict.operation.id, 1);
  assert.deepEqual(review.conflict.operation.paths, [["source"], ["target"],
    ["EdgeParams", "source_port"], ["EdgeParams", "target_port"], ["EdgeParams", "direction"]]);
  assert.deepEqual(review.conflict.operation.after, [base.nodes[2].id, base.nodes[1].id, "new-out", "old-in", "directed"]);
  assert.deepEqual(review.conflict.incoming, [base.nodes[0].id, base.nodes[3].id, "old-out", "new-in", "bidirectional"]);

  for (const prefer of ["source", "visual"]) {
    const {decisions} = chooseBuildConflict(review.conflict, prefer, [], null);
    const {diagram, proposal, conflict} = reviewBuild(local, incoming, decisions);
    assert.equal(conflict, null);
    assert.strictEqual(proposal.base, incoming);
    assert.equal(proposal.source, local.source);
    assert.deepEqual(diagram.edges.map(edge => edge.id), incoming.edges.map(edge => edge.id));
    const selected = incoming.edges.find(edge => edge.id === 1);
    const kept = prefer === "visual" ? canvas.edges[0] : selected;
    assert.deepEqual(diagram.edges, incoming.edges.map(edge => edge.id === 1 ?
      {...kept, label: "Reviewed caption", metadata: canvas.edges[0].metadata,
        EdgeParams: {...kept.EdgeParams, label_offset_x: 16.25}} : edge));
    assert.deepEqual(effective(local), canvas);
  }
});

test("Source review treats a same-path connector conflict as a complete attachment", () => {
  const initial = project();
  const canvas = structuredClone(initial.base);
  canvas.edges[0].source = canvas.nodes[2].id;
  canvas.edges[0].label = "Retained caption";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(initial.base);
  incoming.edges[0].source = incoming.nodes[3].id;
  incoming.edges[0].EdgeParams.direction = "undirected";
  incoming.edges[0].label = "Incoming caption";

  const connector = reviewBuild(local, incoming).conflict;
  assert.equal(connector.keepCanvas, true);
  assert.equal(connector.operation.paths.length, 5);
  const {decisions} = chooseBuildConflict(connector, "visual", [], null);
  const caption = reviewBuild(local, incoming, decisions).conflict;
  assert.deepEqual(caption.operation.path, ["label"]);
  const next = chooseBuildConflict(caption, "source", decisions, null);
  const resolved = reviewBuild(local, incoming, next.decisions);
  assert.equal(resolved.conflict, null);
  assert.deepEqual(resolved.diagram.edges[0], {...canvas.edges[0], label: "Incoming caption"});
});

test("Source review refuses a canvas attachment with a missing endpoint or port", () => {
  const initial = project();
  const port = id => ({id, side: "right", offset: .5, label: "", direction: "output",
    value_type: "", max_connections: null});
  initial.base.nodes[0].ports = [port("p"), port("q")];
  initial.base.nodes[2].ports = [port("p")];
  initial.base.edges[0].EdgeParams.source_port = "p";
  const canvas = structuredClone(initial.base);
  canvas.edges[0].EdgeParams.source_port = "q";
  canvas.edges[0].label = "Retained caption";
  const local = updateVisual(initial, canvas);
  for (const removeNode of [false, true]) {
    const incoming = structuredClone(initial.base);
    incoming.edges[0].source = incoming.nodes[2].id;
    if (removeNode) incoming.nodes.shift();
    else incoming.nodes[0].ports.pop();

    const review = reviewBuild(local, incoming);
    assert.equal(review.proposal, null);
    assert.equal(review.conflict.keepCanvas, false);
    assert.match(review.conflict.message, removeNode ? /Dangling edge endpoint/ : /Unknown or incompatible endpoint port/);
    assert.throws(() => chooseBuildConflict(review.conflict, "visual", [], null), /choice is unavailable/);
    const {decisions} = chooseBuildConflict(review.conflict, "source", [], null);
    assert.deepEqual(reviewBuild(local, incoming, decisions).diagram.edges[0],
      {...incoming.edges[0], label: "Retained caption"});
    assert.deepEqual(effective(local), canvas);
    assert.equal(incoming.edges[0].label, initial.base.edges[0].label);
  }
});

test("Source review refuses a canvas attachment invalidated by a port capacity change", () => {
  const initial = project();
  const {base} = initial;
  const port = {id: "supply", side: "right", offset: .5, label: "", direction: "output",
    value_type: "", max_connections: 2};
  base.nodes[2].ports = [port];
  base.edges[1].source = base.nodes[2].id;
  base.edges[1].EdgeParams.source_port = "supply";
  const canvas = structuredClone(base);
  canvas.edges[0].source = base.nodes[2].id;
  canvas.edges[0].EdgeParams.source_port = "supply";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(base);
  incoming.edges[0].source = incoming.nodes[3].id;
  incoming.nodes[2].ports[0].max_connections = 1;
  const review = reviewBuild(local, incoming);
  assert.equal(review.conflict.keepCanvas, false);
  assert.match(review.conflict.message, /Port capacity exceeded: supply/);
  const {decisions} = chooseBuildConflict(review.conflict, "source", [], null);
  assert.deepEqual(reviewBuild(local, incoming, decisions).diagram, incoming);
  assert.deepEqual(effective(local), canvas);
});

test("Source review keeps an authored local position only within the same parent", async () => {
  const base = JSON.parse(await readFile(new URL("../tests/fixtures/publication-nested.json", import.meta.url), "utf8"));
  const initial = {...project(), base};
  const node = diagram => diagram.nodes.find(record => record.id === 0);
  const canvas = structuredClone(base);
  node(canvas).NodeParams.x += 24;
  node(canvas).label = "Reviewed shape";
  const local = updateVisual(initial, canvas);

  const incoming = structuredClone(base);
  node(incoming).NodeParams.x += 48;
  node(incoming).NodeParams.y += 9;
  const group = incoming.nodes.find(record => record.id === node(base).NodeParams.parent);
  group.NodeParams.y += 12;
  const review = reviewBuild(local, incoming);
  assert.equal(review.conflict.operation.id, 0);
  assert.deepEqual(review.conflict.operation.path, ["NodeParams", "x"]);
  assert.equal(review.conflict.keepCanvas, true);
  const visual = chooseBuildConflict(review.conflict, "visual", [], null).decisions;
  const expected = structuredClone(incoming);
  node(expected).NodeParams.x = node(canvas).NodeParams.x;
  node(expected).label = node(canvas).label;
  assert.deepEqual(reviewBuild(local, incoming, visual).diagram, expected);

  const source = chooseBuildConflict(review.conflict, "source", [], null).decisions;
  node(expected).NodeParams.x = node(incoming).NodeParams.x;
  assert.deepEqual(reviewBuild(local, incoming, source).diagram, expected);

  const moved = structuredClone(incoming);
  node(moved).NodeParams.parent = null;
  assert.equal(reviewBuild(local, moved).conflict.keepCanvas, false);
  assert.equal(reviewBuild(local, moved, visual).conflict.keepCanvas, false);
  assert.deepEqual(effective(local), canvas);
});

test("Rebuild reconciles compatible canvas views and requires a choice for competing views", () => {
  const value = project();
  const edited = structuredClone(value.base);
  edited.ViewportParams.x = 19;
  edited.ViewportParams.y = -0;
  edited.nodes[0].label = "Reviewed";
  const withVisual = {...value, operations: makeOperations(value.base, edited)};
  assert.deepEqual(effective(rebuilt(withVisual, value.base)), edited);

  const incoming = structuredClone(value.base);
  incoming.ViewportParams.zoom = 2;
  assert.throws(() => rebuilt(withVisual, incoming), /both set the canvas view/);
  const kept = effective(rebuilt(withVisual, incoming, "visual"));
  assert.deepEqual(kept, edited);
  const reset = effective(rebuilt(withVisual, incoming, "source"));
  assert.deepEqual(reset.ViewportParams, incoming.ViewportParams);
  assert.equal(reset.nodes[0].label, "Reviewed");
  incoming.nodes[0].label = "Conflicting source edit";
  assert.throws(() => rebuilt(withVisual, incoming, "visual"), /conflicts with source.*label/);
});

test("Source review offers a valid incoming view when the retained canvas zoom exceeds new bounds", () => {
  const initial = project();
  const canvas = structuredClone(initial.base);
  canvas.ViewportParams.zoom = 2;
  canvas.nodes[0].label = "Reviewed annotation";
  const local = updateVisual(initial, canvas);
  const incoming = structuredClone(initial.base);
  incoming.InteractionParams.max_zoom = 1.5;
  const review = reviewBuild(local, incoming);
  assert.equal(review.conflict.type, "viewport");
  assert.equal(review.conflict.keepCanvas, false);
  assert.throws(() => chooseBuildConflict(review.conflict, "visual", [], null), /choice is unavailable/);
  const {decisions, viewport} = chooseBuildConflict(review.conflict, "source", [], null);
  const revised = reviewBuild(local, incoming, decisions, viewport);
  assert.deepEqual(revised.diagram.ViewportParams, incoming.ViewportParams);
  assert.equal(revised.diagram.InteractionParams.max_zoom, 1.5);
  assert.equal(revised.diagram.nodes[0].label, "Reviewed annotation");
});

test("Rebuilt source may already contain an exact visual reorder", () => {
  const value = project();
  const reordered = structuredClone(value.base);
  reordered.nodes.reverse();
  const operations = makeOperations(value.base, reordered);
  assert.ok(operations.some(op => op.kind === "order"));
  const saved = {...value, operations};
  const adopted = rebuilt(saved, reordered);
  assert.deepEqual(effective(adopted), reordered);
  assert.deepEqual(adopted.operations, []);
  const conflicting = structuredClone(value.base);
  conflicting.nodes.push(conflicting.nodes.shift());
  assert.throws(() => rebuilt(saved, conflicting), /Visual order conflicts with source/);
});

test("Typed identities, project persistence, and stale writer refusal", async () => {
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-studio-test-"));
  try {
    const path = workspaceFile(folder);
    const value = project();
    const first = await save(path, value);
    const after = structuredClone(first.value.base);
    after.nodes[0].label = "External edit";
    after.nodes[0].metadata.zero = -0;
    const next = {...first.value, operations: makeOperations(first.value.base, after)};
    const second = await save(path, next, first.token);
    await assert.rejects(save(path, first.value, first.token), /changed on disk/);
    assert.equal((await load(path)).token, second.token);
    assert.ok(Object.is(effective((await load(path)).value).nodes[0].metadata.zero, -0));
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Portable project retains an inert reference and rejects unsafe filenames", async () => {
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-reference-test-"));
  try {
    const path = workspaceFile(folder);
    const initial = project();
    const reference = {id: "12345678-1234-1234-1234-123456789012", name: "design.py",
      type: "text/plain", content: "raise RuntimeError('Reference must stay inert')\\r\\n"};
    await save(path, {...initial, references: [reference], context: "Preserve confirmed flows."});
    const {value} = await load(path);
    assert.deepEqual(value.references, [reference]);
    assert.equal(value.context, "Preserve confirmed flows.");
    assert.throws(() => check({...value, references: [{...reference, name: "../design.py"}]}), /reference record/);
    assert.throws(() => check({...value, references: [{...reference, type: "image/svg+xml"}]}), /Unsupported/);
    assert.throws(() => check({...value, references: [{...reference, name: "preview.png", type: "image/png"}]}), /raster/);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Reconstruction adoption offers clean replacement with Undo and only compatible replay", async () => {
  const {build} = await import("esbuild");
  const {outputFiles: [bundle]} = await build({
    entryPoints: [fileURLToPath(new URL("./handoff.mjs", import.meta.url))],
    bundle: true, platform: "node", format: "esm", write: false,
  });
  const {previewAdoption, adoptResult} = await import("data:text/javascript;base64," +
    Buffer.from(bundle.contents).toString("base64"));
  const folder = await mkdtemp(join(tmpdir(), "de-adoption-review-"));
  try {
    const file = join(folder, "returned.json");
    const projectFile = join(folder, "adopted.destudio");
    const value = {...project(), source: "# original source\n", context: "Preserve declared dependencies",
      references: [{id: "00000000-0000-0000-0000-000000000001", name: "intent.txt", type: "text/plain", content: "Input"}]};
    const viewed = updateViewport(value, {...value.base.ViewportParams, x: 123});
    const unrelated = {...project("Returned reconstruction", "pipeline").base,
      metadata: {zero: -0, measurement: 1.0000000000000002}};
    const written = diagram => writeFile(file, stringifyData(diagram));
    await written(unrelated);
    const cameraOnly = await previewAdoption(viewed, file);
    assert.equal(cameraOnly.hasVisualEdits, false);
    assert.equal(cameraOnly.replay, null);
    assert.deepEqual(effective(await adoptResult(viewed, file)), unrelated);
    const editedDiagram = effective(viewed);
    editedDiagram.nodes[0].label = "Local authored edit";
    const edited = updateVisual(viewed, editedDiagram);
    const proposed = await previewAdoption(edited, file);
    assert.equal(proposed.hasVisualEdits, true);
    assert.equal(proposed.replay, null);
    assert.deepEqual(effective(proposed.replacement), unrelated);
    assert.deepEqual(proposed.replacement.operations, []);
    assert.equal(proposed.replacement.source, "");
    assert.deepEqual(proposed.replacement.references, value.references);
    assert.equal(proposed.replacement.context, value.context);
    const entry = {previous: projectSnapshot(edited), next: projectSnapshot(proposed.replacement), origin: "build"};
    await saveWithHistory(projectFile, proposed.replacement, null, [entry], 1);
    const {value: reopened} = await load(projectFile);
    const [history] = projectHistory(reopened).entries;
    const undone = applyRevision(reopened, history.next, history.previous);
    assert.deepEqual(projectSnapshot(undone), projectSnapshot(edited));
    assert.deepEqual(undone.references, value.references);
    assert.equal(undone.context, value.context);
    assert.deepEqual(effective(applyRevision(undone, history.previous, history.next)), unrelated);

    const compatible = structuredClone(value.base);
    compatible.ViewportParams.x = 456;
    compatible.nodes[1].label = "Returned change";
    await written(compatible);
    const cleanOrReplayed = await previewAdoption(edited, file);
    assert.deepEqual(effective(cleanOrReplayed.replacement), compatible);
    const replayed = effective(cleanOrReplayed.replay);
    assert.equal(replayed.nodes[0].label, "Local authored edit");
    assert.equal(replayed.nodes[1].label, "Returned change");
    assert.deepEqual(replayed.ViewportParams, compatible.ViewportParams);

    compatible.nodes[0].label = "Conflicting returned change";
    await written(compatible);
    const conflicted = await previewAdoption(edited, file);
    assert.equal(conflicted.replay, null);
    assert.match(conflicted.replayIssue, /override conflicts/);
    assert.deepEqual(effective(conflicted.replacement), compatible);
    assert.deepEqual(effective(edited), editedDiagram);
    await assert.rejects(adoptResult(edited, file, null, null, null, true), /override conflicts/);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("CLI handoff and adoption preserve source intent", async () => {
  const {execFile} = await import("node:child_process");
  const {promisify} = await import("node:util");
  const {readFile, writeFile} = await import("node:fs/promises");
  const run = promisify(execFile);
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-handoff-test-"));
  const workspace = join(folder, "workspace");
  const cli = (...args) => run(process.execPath, [fileURLToPath(new URL("./dist/cli.mjs", import.meta.url)), ...args]);
  try {
    await cli("init", workspace);
    const context = join(folder, "request.md");
    const brief = "Retain documented relationships.\r\nMark all other interpretations as uncertain.";
    await writeFile(context, brief);
    await cli("context", workspace, context);
    const contextOnly = join(folder, "brief-only");
    await cli("handoff", workspace, contextOnly);
    const briefOnly = JSON.parse(await readFile(join(contextOnly, "request.json"), "utf8"));
    assert.deepEqual(briefOnly.references, []);
    assert.equal(briefOnly.context, brief);
    assert.equal(briefOnly.mode, "faithful");
    await assert.rejects(cli("handoff", workspace, join(folder, "invalid"), "--mode=guess"),
      /Choose faithful or redesign/);
    await cli("reference", workspace, context);
    const handoff = join(folder, "handoff");
    await cli("handoff", workspace, handoff, "--mode=redesign");
    const request = JSON.parse(await readFile(join(handoff, "request.json"), "utf8"));
    assert.deepEqual(request.references, ["1-request.md"]);
    assert.equal(request.context, brief);
    assert.equal(request.current, "current.diagram.json");
    assert.equal(request.base, undefined);
    assert.equal(request.mode, "redesign");
    assert.match(await readFile(join(handoff, "AGENTS.md"), "utf8"), /without inventing connectivity/);
    await assert.rejects(cli("handoff", workspace, handoff), /Choose a new handoff folder/);
    assert.deepEqual(JSON.parse(await readFile(join(handoff, "request.json"), "utf8")), request);
    const source = join(folder, "authored.py");
    await writeFile(source, "raise Exception('Adoption must not execute source')\r\n");
    const receipt = "--handoff=" + join(handoff, "request.json");
    await cli("adopt", workspace, join(handoff, request.current), source, "python", receipt);
    const saved = await load(workspaceFile(workspace));
    assert.equal(saved.value.source, await readFile(source, "utf8"));
    await assert.rejects(cli("adopt", workspace, join(handoff, request.current), receipt), /handoff does not match/);
    assert.equal((await load(workspaceFile(workspace))).token, saved.token);
    await cli("adopt", workspace, join(handoff, request.current));
    assert.equal((await load(workspaceFile(workspace))).value.source, "");
    await cli("set-label", workspace, "request", "Preserve visual edit");
    await assert.rejects(cli("adopt", workspace, join(handoff, request.current)), /visual overrides/);
    const beforeReplay = await load(workspaceFile(workspace));
    const replayHandoff = join(folder, "replay");
    await cli("handoff", workspace, replayHandoff);
    const replayRequest = JSON.parse(await readFile(join(replayHandoff, "request.json"), "utf8"));
    assert.equal(replayRequest.base, "base.diagram.json");
    const handedBase = JSON.parse(await readFile(join(replayHandoff, replayRequest.base), "utf8"));
    const handedCurrent = JSON.parse(await readFile(join(replayHandoff, replayRequest.current), "utf8"));
    assert.equal(handedBase.nodes.find(node => node.id === "request").label,
      beforeReplay.value.base.nodes.find(node => node.id === "request").label);
    assert.equal(handedCurrent.nodes.find(node => node.id === "request").label, "Preserve visual edit");
    const replayReceipt = "--handoff=" + join(replayHandoff, "request.json");
    const replacement = join(folder, "replacement.json");
    const candidate = structuredClone(beforeReplay.value.base);
    candidate.nodes.find(node => node.id === "request").metadata.reconstructionUncertainty =
      "Confirm the source of the incoming request.";
    candidate.title = "Reconstructed diagram";
    candidate.nodes.find(node => node.id === "request").label = "Conflicting reconstruction";
    await writeFile(replacement, JSON.stringify(candidate));
    await assert.rejects(cli("adopt", workspace, replacement, replayReceipt, "--replay-overrides"), /override conflicts/);
    assert.equal((await load(workspaceFile(workspace))).token, beforeReplay.token);
    candidate.nodes.find(node => node.id === "request").label =
      beforeReplay.value.base.nodes.find(node => node.id === "request").label;
    const originalIdentity = candidate.id;
    candidate.id = "unrelated-diagram";
    await writeFile(replacement, JSON.stringify(candidate));
    await assert.rejects(cli("adopt", workspace, replacement, replayReceipt, "--replay-overrides"), /same diagram ID/);
    assert.equal((await load(workspaceFile(workspace))).token, beforeReplay.token);
    candidate.id = originalIdentity;
    await writeFile(replacement, JSON.stringify(candidate));
    await cli("adopt", workspace, replacement, source, "python", replayReceipt, "--replay-overrides");
    const replayed = (await load(workspaceFile(workspace))).value;
    assert.equal(effective(replayed).title, candidate.title);
    assert.equal(effective(replayed).nodes.find(node => node.id === "request").label, "Preserve visual edit");
    assert.equal(effective(replayed).nodes.find(node => node.id === "request").metadata.reconstructionUncertainty,
      "Confirm the source of the incoming request.");
    assert.equal(replayed.source, saved.value.source);
    assert.deepEqual(replayed.references, saved.value.references);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("PowerPoint publication preserves competing companions and removes an incomplete file set", async () => {
  const {readFile, readdir, writeFile} = await import("node:fs/promises");
  const {publishPowerPoint} = await import("./dist/runner.mjs");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-slide-transaction-"));
  try {
    const deck = join(folder, "example.pptx");
    const existing = join(folder, "example.slides.json");
    const suffixes = [".diagram.json", ".slides.json"];
    const stage = async (work, path) => {
      await writeFile(path, "deck bytes");
      await writeFile(join(work, "export.diagram.json"), "native bytes");
    };
    await assert.rejects(publishPowerPoint(deck, suffixes, stage), /did not produce example\.slides\.json/);
    assert.deepEqual(await readdir(folder), []);
    await assert.rejects(publishPowerPoint(deck, suffixes, async (work, path) => {
      await stage(work, path);
      await writeFile(join(work, "export.slides.json"), "staged mapping");
      await writeFile(existing, "another writer", {flag: "wx"});
    }), /already exists: example\.slides\.json/);
    assert.deepEqual(await readdir(folder), ["example.slides.json"]);
    assert.equal(await readFile(existing, "utf8"), "another writer");
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Grouped publication requires its reader and preserves a competing HTML artifact", async () => {
  const {readFile,readdir,writeFile}=await import("node:fs/promises");
  const {publishPowerPoint}=await import("./dist/runner.mjs");
  const folder=await mkdtemp(join(tmpdir(),"diagramengine-group-reader-"));
  const deck=join(folder,"book.pptx"),reader=join(folder,"book.html");
  const suffixes=[".diagram.json",".slides.json",".html"];
  const stage=async(work,path)=>{
    await writeFile(path,"deck");
    await writeFile(join(work,"export.diagram.json"),"native");
    await writeFile(join(work,"export.slides.json"),"mapping");
  };
  try{
    await assert.rejects(publishPowerPoint(deck,suffixes,stage),/did not produce book\.html/);
    assert.deepEqual(await readdir(folder),[]);
    await assert.rejects(publishPowerPoint(deck,suffixes,async(work,path)=>{
      await stage(work,path);
      await writeFile(join(work,"export.html"),"staged reader");
      await writeFile(reader,"another writer",{flag:"wx"});
    }),/already exists: book\.html/);
    assert.deepEqual(await readdir(folder),["book.html"]);
    assert.equal(await readFile(reader,"utf8"),"another writer");
  }finally{await rm(folder,{recursive:true,force:true});}
});

test("Multi-scale and source hierarchy PowerPoint preflight all companion paths", async () => {
  const {readFile, readdir, writeFile} = await import("node:fs/promises");
  const {exportPowerPoint} = await import("./dist/runner.mjs");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-multiscale-preflight-"));
  try {
    const deck = join(folder, "book.pptx"), html = join(folder, "book.html");
    await writeFile(html, "another writer");
    await assert.rejects(exportPowerPoint(project(), deck, undefined, "unknown"), /Choose a single diagram/);
    await assert.rejects(exportPowerPoint(project(), deck, undefined, "single", "trace"), /Choose a publication objective/);
    for (const view of ["multiscale", "source-hierarchy", "source-delivery"])
      await assert.rejects(exportPowerPoint(project(), deck, undefined, view), /already exists: book\.html/);
    assert.deepEqual(await readdir(folder), ["book.html"]);
    assert.equal(await readFile(html, "utf8"), "another writer");
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Quality-reviewed PowerPoint requires a fresh decision-report path", async () => {
  const {readFile, readdir, writeFile} = await import("node:fs/promises");
  const {exportPowerPoint} = await import("./dist/runner.mjs");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-delivery-preflight-"));
  try {
    const existing = join(folder, "book.review.json");
    await writeFile(existing, "Reviewed by the caller.");
    await assert.rejects(
      exportPowerPoint(project(), join(folder, "book.pptx"), undefined, "source-delivery"),
      /already exists: book\.review\.json/,
    );
    assert.deepEqual(await readdir(folder), ["book.review.json"]);
    assert.equal(await readFile(existing, "utf8"), "Reviewed by the caller.");
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Source edits keep admitted native records and reject invalid source", () => {
  const original = project();
  const updated = updateSource(original, "r", "# unchanged bytes\r\n");
  assert.equal(updated.source, "# unchanged bytes\r\n");
  assert.equal(updated.language, "r");
  assert.equal(original.source, "");
  assert.equal(updated.base, original.base);
  assert.equal(updated.operations, original.operations);
  assert.equal(updated.references, original.references);
  assert.equal(updated.revision, original.revision);
  assert.equal(updateSource(updated, updated.language, updated.source), updated);
  assert.throws(() => updateSource(updated, "js", "text"), /Choose R or Python/);
  assert.throws(() => updateSource(updated, "r", null), /supply source text/);
  assert.throws(() => updateSource(updated, "r", "X".repeat(1000001)), /size limit/);
});

test("Visual updates keep other project records and reject a new diagram identity", () => {
  const original = project();
  assert.equal(updateVisual(original, effective(original)), original);
  const after = effective(original);
  after.nodes[0].metadata = {value: 1.0000000000000002, zero: -0};
  const next = updateVisual(original, after);
  assert.equal(next.base, original.base);
  assert.equal(next.references, original.references);
  assert.equal(next.publication, original.publication);
  assert.deepEqual(effective(next), after);
  assert.equal(updateVisual(next, after), next);
  after.id = "unrelated";
  assert.throws(() => updateVisual(next, after), /identity cannot change/);
});

test("Viewport-only project edits preserve graph overrides and exact values", () => {
  const base = project();
  const after = structuredClone(base.base);
  after.nodes[0].metadata = {value: 1.0000000000000002};
  after.InteractionParams.min_zoom = 0.2;
  const value = {...base, operations: makeOperations(base.base, after)};
  const view = {x: -0, y: 1.0000000000000002, zoom: 0.4};
  const changed = updateViewport(value, view);
  assert.deepEqual(effective(changed).nodes, after.nodes);
  assert.deepEqual(effective(changed).ViewportParams, view);
  assert.equal(updateViewport(changed, view), changed);
  assert.throws(() => updateViewport(value, {...view, zoom: 0.19}), /interaction zoom range/);
  assert.throws(() => updateViewport(value, {...view, x: Infinity}), /Invalid ViewportParams/);
});

test("Project loading and stale saves preserve raw UTF-8 file identity", async () => {
  const {readFile, writeFile} = await import("node:fs/promises");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-file-test-"));
  try {
    const file = workspaceFile(folder);
    const original = project("Replacement character: \uFFFD");
    const saved = await save(file, original);
    const bytes = await readFile(file);
    const index = bytes.indexOf(Buffer.from("\uFFFD"));
    assert.ok(index >= 0);
    const changed = Buffer.concat([bytes.subarray(0, index), Buffer.from([0xff]), bytes.subarray(index + 3)]);
    await writeFile(file, changed);
    await assert.rejects(load(file), /UTF-8/i);
    await assert.rejects(save(file, saved.value, saved.token), /changed on disk/);
    assert.deepEqual(await readFile(file), changed);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Recovery round trips exact native values and refuses malformed UTF-8", async () => {
  const {readFile, writeFile} = await import("node:fs/promises");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-recovery-read-"));
  try {
    const file = join(folder, "recovery.json");
    const value = project("Recovery \uFFFD");
    value.base.nodes[0].metadata = {zero: -0, value: 1.0000000000000002};
    const recovery = {file: null, token: null, project: value};
    await saveRecovery(file, recovery);
    assert.deepEqual(await loadRecovery(file), recovery);
    const bytes = await readFile(file);
    const index = bytes.indexOf(Buffer.from("\uFFFD"));
    assert.ok(index >= 0);
    bytes[index] = 0xff;
    await writeFile(file, bytes);
    await assert.rejects(loadRecovery(file), /UTF-8/i);
    assert.deepEqual(await readFile(file), bytes);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Recovery resumes the original file only when its saved revision still matches", async () => {
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-recovery-"));
  try {
    const file = workspaceFile(folder);
    const saved = await save(file, project());
    const recovery = {file, token: saved.token, project: {...saved.value, source: "# unsaved edit"}};
    assert.deepEqual(await recoveryTarget(recovery), {file, token: saved.token});
    const newer = await save(file, {...saved.value, source: "# agent edit"}, saved.token);
    assert.equal(await recoveryTarget(recovery), null);
    await assert.rejects(save(file, recovery.project, recovery.token), /changed on disk/);
    assert.equal((await load(file)).token, newer.token);
    assert.equal(await recoveryTarget({...recovery, file: file + ".missing"}), null);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});


test("Unified board files are refused without rewriting their contents", () => {
  const original = project();
  assert.deepEqual(check({...original, publication: null}), original);
  for (const obsolete of [{publication: {}}, {boardPages: []}, {activeBoard: "main"}, {boardJournal: {}}])
    assert.throws(() => check({...original, ...obsolete}), /archived Unified Studio/);
});

test("Diagram and source edits persist chronological undo and redo across reopen", async () => {
  const folder = await mkdtemp(join(tmpdir(), "diagram-history-"));
  try {
    const path = workspaceFile(folder);
    const first = await save(path, project());
    const source = updateSource(first.value, "python", "# retained source");
    const second = await saveProjectEdit(path, first.value, source, first.token, "source");
    const document = effective(second.value);
    document.nodes[0] = {...document.nodes[0], label: "Retained label", metadata: {zero: -0}};
    const edited = updateVisual(second.value, document);
    await saveProjectEdit(path, second.value, edited, second.token, "diagram");
    const loaded = await load(path);
    const history = projectHistory(loaded.value);
    assert.deepEqual(history.entries.map(step => step.origin), ["source", "diagram"]);
    assert.equal(history.cursor, 2);
    assert.ok(Object.is(effective(loaded.value).nodes[0].metadata.zero, -0));
    const step = history.entries[1];
    const undone = applyRevision(loaded.value, step.next, step.previous);
    await saveWithHistory(path, undone, loaded.token, history.entries, 1);
    const reopened = await load(path);
    const redo = projectHistory(reopened.value);
    assert.equal(redo.cursor, 1);
    const redone = applyRevision(reopened.value, redo.entries[1].previous, redo.entries[1].next);
    assert.equal(redone.source, "# retained source");
    assert.ok(Object.is(effective(redone).nodes[0].metadata.zero, -0));
  } finally { await rm(folder, {recursive: true, force: true}); }
});

test("scene3d records are only DiagramEngineScene3D version 1", () => {
  assert.equal(scene3dRecord({format: "DiagramEngineScene3D", version: 1}), true);
  assert.equal(scene3dRecord({format: "DiagramEngine", version: 6, nodes: [], edges: []}), false);
  assert.equal(scene3dRecord({format: "de3d.scene3d"}), false);
  assert.equal(scene3dRecord({format: "DiagramEngineScene3D", version: 2}), false);
  assert.equal(scene3dRecord({format: "DiagramEngineScene3D", version: "1"}), false);
  assert.equal(scene3dRecord(null), false);
  assert.equal(scene3dRecord([]), false);
});

test("scene3d HTML authentication accepts a matching generator hash and rejects tampering", () => {
  const spec = {format: "DiagramEngineScene3D", version: 1};
  const body = canonicalSpecJSON(spec);
  assert.equal(canonicalSpecJSON({format: "DiagramEngineScene3D", version: 1, note: "<\u2028\u2029"}),
    "{\"format\":\"DiagramEngineScene3D\",\"version\":1,\"note\":\"\\u003c\\u2028\\u2029\"}");
  const sha = createHash("sha256").update(body).digest("hex");
  const page = `<!doctype html><meta name="generator" content="DiagramEngine 8.0.0 scene3d 1"><meta name="de-scene3d-sha256" content="${sha}"><script type="application/json" id="de-scene3d-spec">${body}</script>`;
  const accepted = authenticateScene3DHtml(page);
  assert.equal(accepted.ok, true);
  assert.deepEqual(accepted.spec, spec);
  assert.equal(authenticateScene3DHtml(page.replace(sha, "0".repeat(64))).ok, false);
  assert.equal(authenticateScene3DHtml(page.replace(/<meta name="generator"[^>]*>/, "")).ok, false);
  assert.equal(authenticateScene3DHtml("<!doctype html><html><head><title>Notes</title></head><body><p>Hello</p></body></html>").ok, false);
});

test("rememberRecent puts the path first, drops duplicates, and keeps 8", () => {
  assert.deepEqual(rememberRecent(["b", "a", "b"], "b"), ["b", "a"]);
  assert.deepEqual(rememberRecent(["a", "b", "c"], "b"), ["b", "a", "c"]);
  const eight = ["1", "2", "3", "4", "5", "6", "7", "8"];
  assert.deepEqual(rememberRecent(eight, "9"), ["9", "1", "2", "3", "4", "5", "6", "7"]);
  assert.equal(rememberRecent(eight, "9").length, 8);
});
