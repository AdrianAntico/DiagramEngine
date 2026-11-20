const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, writeFile} = require("node:fs/promises");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, language = "python", reviewCase = "field"] = process.argv.slice(2);
if (!evidence || !["python", "r"].includes(language) || !["field", "connector", "metadata", "shape", "position"].includes(reviewCase))
  throw Error("Use node studio/verify-source-review.cjs ELECTRON EVIDENCE_DIRECTORY [python|r] [field|connector|metadata|shape|position]");
const connector = reviewCase === "connector";
const metadata = reviewCase === "metadata";
const shape = reviewCase === "shape";
const position = reviewCase === "position";
const route = "M 0 .2 L 1 0 L .8 1 Z";
const vertices = [[0, 0], [1, 0], [0.5, 1]];

(async () => {
  const {project, updateVisual, effective, load, save, stringifyData} =
    await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  const folder = await mkdtemp(join(resolve(evidence), "source-review-"));
  const native = join(folder, "original.diagram.json");
  const path = join(folder, "release-review.destudio");
  const initial = project("Production release review", "approval");
  const {base} = initial;
  const target = base.nodes[0], other = base.nodes[1];
  for (const edge of base.edges) {
    for (const end of ["source", "target"]) {
      if (edge[end] === target.id) edge[end] = 1;
      else if (edge[end] === other.id) edge[end] = "1";
    }
  }
  Object.assign(target, {id: 1, label: "Request release", metadata: {within: -0, precision: 1.0000000000000002}});
  Object.assign(other, {id: "1", label: "Verify checksum"});
  if (position) {
    const parent = structuredClone(target);
    Object.assign(parent, {id: "release-group", label: "Release controls", metadata: {}, ports: []});
    Object.assign(parent.NodeParams, {width: 285, height: 160, shape: "group"});
    base.nodes.push(parent);
    Object.assign(target.NodeParams, {parent: parent.id, x: 22, y: 45});
  }
  if (metadata) base.metadata = {source_revision: "before", review_note: "Previous note", retired: "Old annotation"};
  const edge = base.edges[0];
  const reviewedSource = base.nodes[2].id;
  const incomingSource = base.nodes[3].id;
  const incomingTarget = 1;
  await writeFile(native, stringifyData(base));
  initial.language = language;
  initial.source = (language === "r" ? [
    "library(DiagramEngine)",
    'diagram <- Open("original.diagram.json")',
    'diagram <- Update(diagram, 1, label="Promote pinned tag")',
    'diagram <- Update(diagram, "1", label="Verify signed checksum")',
  ] : [
    "from diagramengine import Open, Update",
    'diagram = Open("original.diagram.json")',
    'diagram = Update(diagram, 1, label="Promote pinned tag")',
    'diagram = Update(diagram, "1", label="Verify signed checksum")',
  ]).join("\n");
  if (connector) {
    const assign = language === "r" ? "<-" : "=";
    initial.source += '\ndiagram ' + assign + ' Update(diagram, ' + JSON.stringify(edge.id) +
      ', kind="edge", source_id=' + JSON.stringify(incomingSource) + ', target_id=' + incomingTarget + ')';
  }
  if (metadata) initial.source += language === "r"
    ? '\ndiagram <- Update(diagram, metadata=list(source_revision="incoming", review_note="Incoming note", retired=NULL, supplier="new build"))'
    : '\ndiagram = Update(diagram, metadata=dict(source_revision="incoming", review_note="Incoming note", retired=None, supplier="new build"))';
  if (shape) initial.source += language === "r"
    ? '\ndiagram <- Update(diagram, 1, NodeParams=do.call(NodeParams, modifyList(Inspect(diagram, 1)$NodeParams, list(shape="path", path="' + route + '"))))'
    : '\nfrom diagramengine import NodeParams, Inspect\ndiagram = Update(diagram, 1, NodeParams=NodeParams(**(Inspect(diagram, 1)["NodeParams"] | {"shape":"path", "path":"' + route + '"})))';
  if (position) initial.source += language === "r"
    ? '\ndiagram <- Update(diagram, 1, NodeParams=do.call(NodeParams, modifyList(Inspect(diagram, 1)$NodeParams, list(x=75, y=56))))'
    : '\nfrom diagramengine import NodeParams, Inspect\ndiagram = Update(diagram, 1, NodeParams=NodeParams(**(Inspect(diagram, 1)["NodeParams"] | {"x":75, "y":56})))';
  const reviewed = structuredClone(base);
  if (position) reviewed.nodes[0].NodeParams.x = 41;
  if (shape) Object.assign(reviewed.nodes[0].NodeParams, {shape: "polygon", vertices});
  if (connector) reviewed.edges[0].source = reviewedSource;
  if (metadata) {
    reviewed.metadata.review_note = null;
    reviewed.metadata.reviewer = {references: [1, "1"], zero: -0, precision: 1.0000000000000002};
    delete reviewed.metadata.retired;
  }
  reviewed.nodes[0].label = "Review release evidence";
  reviewed.nodes[1].NodeStyleParams.fill = "#D8F0F0";
  await save(path, updateVisual(initial, reviewed));

  const app = await _electron.launch({executablePath: resolve(executable),
    args: [resolve(__dirname), "--studio-background", "--studio-project=" + path,
      "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    cwd: folder, timeout: 15000,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), 45000);
  ceiling.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(7500);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, path) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setContentSize(1440, 920);
      window.webContents.setBackgroundThrottling(false);
      dialog.showMessageBox = async () => ({response: 1});
      dialog.showOpenDialog = async () => ({canceled: false, filePaths: [path]});
    }, path);
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Verification window is visible");
        const image = await window.webContents.capturePage(undefined,{stayHidden:true});
        return image.isEmpty() ? null : image.toPNG().toString("base64");
      });
      assert.ok(png, "Electron returned an empty capture");
      await writeFile(join(folder, name), Buffer.from(png, "base64"));
    };
    const button = name => page.getByRole("button", {name, exact: true});
    const review = page.getByRole("dialog", {name: "Review source build"});
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const read = () => page.$eval("#diagram", root => root.diagramEngine.Save());
    await page.$eval("#diagram", root => { window.activeFlow = root.diagramEngine.flow; });
    const baseline = await read();
    assert.deepEqual(baseline, reviewed);
    await button("Code").press("Enter");
    await button("Build diagram").press("Enter");
    await review.waitFor();
    if (shape) {
      await review.getByText("Node 1 / Shape geometry", {exact: true}).waitFor();
      assert.equal(JSON.parse(await review.locator("#source-review-visual-value").textContent()).shape, "polygon");
      assert.equal(JSON.parse(await review.locator("#source-review-incoming").textContent()).path, route);
      assert.ok(await review.getByRole("button", {name: "Apply build as one edit"}).isDisabled());
      assert.deepEqual(await read(), baseline);
      await capture("shape-conflict.png");
      const choose = language === "r" ? "Use new source for this change" : "Keep this canvas change";
      await review.getByRole("button", {name: choose}).press("Enter");
    }
    if (metadata) {
      await review.getByText('Diagram / metadata["review_note"]', {exact: true}).waitFor();
      assert.equal(await review.locator("#source-review-before").textContent(), '"Previous note"');
      assert.equal(await review.locator("#source-review-visual-value").textContent(), "null");
      assert.equal(await review.locator("#source-review-incoming").textContent(), '"Incoming note"');
      assert.deepEqual(await read(), baseline);
      await capture("metadata-conflict.png");
      await review.getByRole("button", {name: "Keep this canvas change"}).press("Enter");
      await review.getByText('Diagram / metadata["retired"]', {exact: true}).waitFor();
      assert.equal(await review.locator("#source-review-visual-value").textContent(), "Absent");
      assert.equal(await review.locator("#source-review-incoming").textContent(), "null");
      await review.getByRole("button", {name: "Use new source for this change"}).press("Enter");
    }
    await review.getByText("Node 1 / label", {exact: false}).waitFor();
    await review.getByText('"Request release"', {exact: true}).waitFor();
    await review.getByText('"Review release evidence"', {exact: true}).waitFor();
    await review.getByText('"Promote pinned tag"', {exact: true}).waitFor();
    assert.ok(await review.getByRole("button", {name: "Apply build as one edit"}).isDisabled());
    assert.deepEqual(await read(), baseline);
    await page.waitForFunction(() => [...document.querySelectorAll("#source-review-views .react-flow")].length === 2);
    await capture("conflict.png");
    const preferSource = language === "r";
    const choice = preferSource ? "Use new source for this change" : "Keep this canvas change";
    await review.getByRole("button", {name: choice}).press("Enter");
    if (position) {
      await review.getByText("Node 1 / NodeParams.x", {exact: true}).waitFor();
      for (const [side, x] of [["before", "22"], ["visual-value", "41"], ["incoming", "75"]])
        assert.equal(await review.locator("#source-review-" + side).textContent(), x);
      assert.deepEqual(await read(), baseline);
      await capture("position-conflict.png");
      await review.getByRole("button", {name: "Keep this canvas change"}).press("Enter");
    }
    if (connector) {
      await review.getByText("Connection " + JSON.stringify(edge.id) + " / source, target, " +
        "EdgeParams.source_port, EdgeParams.target_port, EdgeParams.direction", {exact: true}).waitFor();
      assert.ok(await review.getByRole("button", {name: "Apply build as one edit"}).isDisabled());
      const relationship = (source, target) =>
        JSON.stringify([source, target, edge.EdgeParams.source_port, edge.EdgeParams.target_port, edge.EdgeParams.direction]);
      await review.getByText(relationship(reviewedSource, edge.target), {exact: true}).waitFor();
      await review.getByText(relationship(incomingSource, incomingTarget), {exact: true}).waitFor();
      assert.deepEqual(await read(), baseline);
      await capture("connector-conflict.png");
      await review.getByRole("button", {name: "Keep this canvas change"}).press("Enter");
      assert.ok(await review.getByRole("button", {name: "Apply build as one edit"}).isEnabled());
      const proposed = await page.$eval("#source-review-next", root => root.diagramEngine.Save());
      assert.deepEqual(proposed.edges, reviewed.edges);
    }
    await review.getByRole("button", {name: "Fit both previews"}).press("Enter");
    await review.getByRole("button", {name: "Locate Node \"1\" / label", exact: true}).press("Enter");
    assert.deepEqual(await page.$eval("#source-review-next", root => root.diagramEngine.Inspect().selection.nodes), ["1"]);
    assert.deepEqual(await read(), baseline);
    await capture("proposal.png");
    await review.getByRole("button", {name: "Apply build as one edit"}).press("Enter");
    await review.waitFor({state:"hidden"});
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Build applied"));
    const applied = await read();
    const expectedMetadata = metadata ? {...baseline.metadata, source_revision: "incoming", retired: null, supplier: "new build"} : baseline.metadata;
    const expected = structuredClone(baseline);
    expected.metadata = expectedMetadata;
    expected.nodes[1].label = "Verify signed checksum";
    if (position) expected.nodes[0].NodeParams.y = 56;
    if (preferSource) {
      expected.nodes[0].label = "Promote pinned tag";
      if (shape) Object.assign(expected.nodes[0].NodeParams, {shape: "path", path: route, vertices: []});
    }
    assert.deepEqual(applied, expected);
    assert.ok(Object.is(applied.nodes[0].metadata.within, -0));
    assert.strictEqual(applied.nodes[0].metadata.precision, 1.0000000000000002);
    assert.ok(await page.$eval("#diagram", root => root.diagramEngine.flow === window.activeFlow));

    await button("Undo project edit").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit undone.");
    assert.deepEqual(await read(), baseline);
    await button("Redo project edit").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit redone.");
    assert.deepEqual(await read(), applied);
    await button("Save project").press("Enter");
    await page.getByText("Saved", {exact:true}).waitFor();
    const persisted = await load(path);
    assert.deepEqual(effective(persisted.value), applied);
    assert.equal(persisted.value.source, initial.source);
    await button("Open project").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Ready");
    assert.deepEqual(await read(), applied);

    await button("Review build").press("Enter");
    await review.waitFor();
    await page.keyboard.press("Escape");
    await review.waitFor({state:"hidden"});
    assert.deepEqual(await read(), applied);
    await button("Review build").press("Enter");
    await review.waitFor();
    await page.evaluate(async () => {
      const state = await window.studio.state();
      const project = JSON.parse(state.project);
      await window.studio.source(project.language, project.source + "\n# Concurrent edit", state.token);
    });
    await review.getByRole("button", {name: "Apply build as one edit"}).press("Enter");
    await review.getByRole("alert").getByText("Project changed during the build", {exact:false}).waitFor();
    assert.deepEqual(await read(), applied);
    await review.getByRole("button", {name: "Cancel review"}).press("Enter");
    assert.deepEqual(errors, []);
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(w => !w.isVisible())));
    const receipt = {typed: [1, "1"], exactNativeValues: true, buildLanguage: language, choice, reviewCase,
      ...(connector && {wholeConnectionRetained: true, sourceEndpoints: [incomingSource, incomingTarget],
        canvasEndpoints: [reviewedSource, edge.target]}),
      ...(metadata && {metadataKeysResolved: ["review_note", "retired"], incomingRevisionRetained: true,
        independentCanvasMetadataRetained: true, explicitNullAndAbsence: true}),
      ...(position && {canvasAxisRetained: applied.nodes[0].NodeParams.x,
        incomingAxisRetained: applied.nodes[0].NodeParams.y, parent: applied.nodes[0].NodeParams.parent}),
      ...(shape && {shapeGeometry: applied.nodes[0].NodeParams.shape, path: applied.nodes[0].NodeParams.path,
        vertices: applied.nodes[0].NodeParams.vertices}),
      compatibleEditsRetained: true, undoRedoSaveOpen: true, staleReviewRefused: true, hiddenWindow: true};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    console.log(JSON.stringify({folder, ...receipt}));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(window => window.destroy())).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
