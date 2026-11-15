import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {packBoardHistory} from "./board-history.mjs";
import {boardSnapshot, projectBoardHistory, changeBoardPages, activePublication, activeBoardId, withPublication, project, save, load, effective, makeOperations, rebuilt, updateSource, updateVisual, updateViewport, recoveryTarget, loadRecovery, saveRecovery, workspaceFile, check} from "./dist/project.mjs";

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

test("CLI handoff and adoption preserve source intent", async () => {
  const {execFile} = await import("node:child_process");
  const {promisify} = await import("node:util");
  const {readFile, writeFile} = await import("node:fs/promises");
  const run = promisify(execFile);
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-handoff-test-"));
  const workspace = join(folder, "workspace");
  const cli = (...args) => run(process.execPath, ["dist/cli.mjs", ...args]);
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
    await cli("reference", workspace, context);
    const handoff = join(folder, "handoff");
    await cli("handoff", workspace, handoff);
    const request = JSON.parse(await readFile(join(handoff, "request.json"), "utf8"));
    assert.deepEqual(request.references, ["1-request.md"]);
    assert.equal(request.context, brief);
    assert.equal(request.current, "current.diagram.json");
    assert.equal(request.base, undefined);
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
    assert.equal(replayed.source, saved.value.source);
    assert.deepEqual(replayed.references, saved.value.references);
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("CLI project history restores diagram, page, and source in chronological order", async () => {
  const {execFile} = await import("node:child_process");
  const {promisify} = await import("node:util");
  const {readFile, writeFile} = await import("node:fs/promises");
  const run = promisify(execFile);
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-history-test-"));
  const workspace = join(folder, "workspace"), model = workspaceFile(workspace);
  const cli = (...args) => run(process.execPath, ["dist/cli.mjs", args[0], workspace, ...args.slice(1)]);
  const read = async () => (await load(model)).value;
  const inspect = async () => JSON.parse((await cli("inspect")).stdout);
  const restore = async direction => cli("project-history", direction, (await inspect()).receipt);
  const label = value => effective(value).nodes.find(node => node.id === "request").label;
  try {
    await cli("init");
    const original = await read();
    original.base.nodes[0].NodeParams.x = -0;
    await save(model, original, (await load(model)).token);
    const stale = (await inspect()).receipt;
    await cli("set-label", "request", "Visible edit");
    const page = JSON.parse((await cli("board-page", "add", "Second page")).stdout).active;
    const source = join(folder, "draft.py");
    await writeFile(source, "# Exact source for the second revision");
    await cli("source", source, "python");
    const before = await readFile(model);
    await assert.rejects(cli("project-history", "undo", stale), /Stale project receipt/);
    assert.deepEqual(await readFile(model), before);
    await restore("undo");
    assert.equal((await read()).source, original.source);
    assert.equal((await read()).activeBoard, page);
    await restore("undo");
    assert.equal((await inspect()).boardPages.length, 1);
    assert.equal(label(await read()), "Visible edit");
    await restore("undo");
    assert.equal(label(await read()), label(original));
    assert.ok(Object.is(effective(await read()).nodes[0].NodeParams.x, -0));
    await restore("redo");
    await restore("redo");
    await restore("redo");
    const final = await read();
    assert.equal(final.activeBoard, page);
    assert.equal(label(final), "Visible edit");
    assert.equal(final.source, await readFile(source, "utf8"));
    assert.ok(Object.is(effective(final).nodes[0].NodeParams.x, -0));
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});

test("Analytical publication persists verified artifacts and refuses tampered files", async () => {
  const {createHash} = await import("node:crypto");
  const {mkdir, writeFile} = await import("node:fs/promises");
  const {dirname} = await import("node:path");
  const {readPublication, servePublication} = await import("./analytical.mjs");
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-publication-test-"));
  let served;
  try {
    const panel = {id: "plot", source: "plot.html", kind: "plot"};
    const native = JSON.stringify({format: "DiagramEngineComposition", version: 1,
      diagram: {id: "board"}, components: [panel]});
    const entries = {"composition-reader.html": "<title>Board</title>", "composition-native.json": native,
      "plot.html/index.html": "<title>Chart</title>"};
    entries["plot.html/assets/widget.js"] = "/* packaged widget runtime */";
    entries["plot.html/manifest.json"] = JSON.stringify({
      contract: "plotengine.export", version: "1.0.0", index: "index.html",
      files: ["index.html", "assets/widget.js"].map(path => {
        const text = entries["plot.html/" + path];
        return {path, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex")};
      }),
    });
    const artifacts = [];
    for (const [path, text] of Object.entries(entries)) {
      await mkdir(dirname(join(folder, path)), {recursive: true});
      await writeFile(join(folder, path), text);
      artifacts.push({path, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex")});
    }
    const manifest = {contract: "DiagramEnginePublication", version: 1, mode: "reader",
      browser_policy: "trusted-separate-origin", entry: "composition-reader.html", native: "composition-native.json",
      component_id: "board", components: [{...panel, evidence_ids: ["observation"]}], artifacts};
    const handoff = join(folder, "handoff.json");
    await writeFile(handoff, JSON.stringify(manifest));
    const incomplete = join(folder, "incomplete.json");
    await writeFile(incomplete, JSON.stringify({...manifest, artifacts: artifacts.slice(0, 2)}));
    await assert.rejects(readPublication(incomplete), /Missing analytical panel artifact: plot.html/);
    const widget = "plot.html/assets/widget.js";
    await writeFile(incomplete, JSON.stringify({...manifest, artifacts: artifacts.filter(item => item.path !== widget)}));
    await assert.rejects(readPublication(incomplete), /Missing analytical panel dependency: plot.html\/assets\/widget.js/);
    const changed = "/* another widget runtime */";
    await writeFile(join(folder, widget), changed);
    await writeFile(incomplete, JSON.stringify({...manifest, artifacts: artifacts.map(item => item.path !== widget
      ? item : {...item, bytes: Buffer.byteLength(changed), sha256: createHash("sha256").update(changed).digest("hex")})}));
    await assert.rejects(readPublication(incomplete), /dependency differs from the PlotEngine receipt/);
    await writeFile(join(folder, widget), entries[widget]);
    await writeFile(incomplete, JSON.stringify({...manifest, components: [{...panel, title: "Wrong panel", evidence_ids: []}]}));
    await assert.rejects(readPublication(incomplete), /Published panel settings differ/);
    const publication = await readPublication(handoff);
    await save(workspaceFile(folder), {...project(), publication});
    const {value} = await load(workspaceFile(folder));
    assert.deepEqual(value.publication, publication);
    const {execFileSync} = await import("node:child_process");
    const {fileURLToPath} = await import("node:url");
    const cli = fileURLToPath(new URL("./dist/cli.mjs", import.meta.url));
    const inspect = JSON.parse(execFileSync(process.execPath, [cli, "inspect", folder], {encoding: "utf8"}));
    assert.deepEqual(inspect.publication, manifest);
    const folderExport = join(folder, "exported-board");
    const args = [cli, "export-board-html", folder, folderExport];
    const exportReceipt = execFileSync(process.execPath, args, {encoding: "utf8"}).trim();
    assert.equal(exportReceipt, join(folderExport, "studio-board.json"));
    assert.deepEqual(await readPublication(exportReceipt), publication);
    assert.throws(() => execFileSync(process.execPath, args, {stdio: "pipe"}), /EEXIST/);
    assert.deepEqual(await readPublication(exportReceipt), publication);
    const book = changeBoardPages(value, "add", "Second page");
    assert.equal(activePublication(book), null);
    assert.equal(Object.hasOwn(book, "publication"), false);
    const bookPath = join(folder, "book.json");
    await save(bookPath, withPublication(book, publication));
    const reopened = (await load(bookPath)).value;
    assert.deepEqual(activePublication(reopened), publication);
    assert.deepEqual(activePublication(changeBoardPages(reopened, "select", "main")), publication);
    assert.equal(activeBoardId(changeBoardPages(reopened, "remove")), "main");
    assert.deepEqual(reopened.boardPages.map(page => page.title), ["Board 1", "Second page"]);
    const oldReader = "<title>Earlier board</title>";
    const alternate = structuredClone(publication);
    const readerIndex = alternate.manifest.artifacts.findIndex(file => file.path === alternate.manifest.entry);
    const alternateId = createHash("sha256").update(oldReader).digest("hex");
    alternate.assets[readerIndex] = Buffer.from(oldReader).toString("base64");
    alternate.manifest.artifacts[readerIndex].sha256 = alternateId;
    alternate.manifest.artifacts[readerIndex].bytes = Buffer.byteLength(oldReader);
    const earlier = boardSnapshot(withPublication(reopened, alternate));
    const current = boardSnapshot(reopened);
    const later = boardSnapshot(changeBoardPages(reopened, "rename", "Later page title"));
    const history = [{previous: earlier, next: current}, {previous: current, next: later}];
    const boardJournal = packBoardHistory(history, 1, current);
    assert.deepEqual(Object.keys(boardJournal.assets), [alternateId]);
    const journalPath = join(folder, "with-board-history.json");
    await save(journalPath, {...reopened, boardJournal});
    const saved = (await load(journalPath)).value;
    assert.deepEqual(projectBoardHistory(saved), {entries: history, cursor: 1});
    assert.equal(Object.hasOwn(withPublication(saved, alternate), "boardJournal"), false);
    const damaged = structuredClone(saved);
    damaged.boardJournal.assets[alternateId] = alternate.assets[readerIndex].replace(/^./, "A");
    assert.throws(() => check(damaged), /Analytical artifact differs/);
    assert.throws(() => check({...saved, boardJournal: {...boardJournal, cursor: 2}}), /Saved board history does not match/);
    const bookFolder = join(folder, "book-workspace");
    await save(workspaceFile(bookFolder), changeBoardPages(reopened, "rename", "<second page>"));
    const bookExport = join(folder, "exported-book");
    const bookEntry = execFileSync(process.execPath, [cli, "export-board-book", bookFolder, bookExport],
      {encoding:"utf8"}).trim();
    assert.equal(bookEntry, join(bookExport, "index.html"));
    const {readFile} = await import("node:fs/promises");
    assert.match(await readFile(bookEntry, "utf8"), /&lt;second page&gt;/);
    assert.deepEqual(await readPublication(join(bookExport, "page-1", "studio-board.json")), publication);
    assert.deepEqual(await readPublication(join(bookExport, "page-2", "studio-board.json")), publication);
    await writeFile(join(folder, "composition-native.json"), "[" + " ".repeat(Buffer.byteLength(native) - 2) + "]");
    await assert.rejects(readPublication(handoff), /artifact differs/);
    served = await servePublication(value.publication);
    assert.equal(await (await fetch(served.entry)).text(), entries[manifest.entry]);
    const chart = await fetch(new URL("plot.html", served.entry));
    assert.ok(chart.url.endsWith("/plot.html/"));
    assert.equal(await chart.text(), entries["plot.html/index.html"]);
    assert.equal(await (await fetch(new URL("assets/widget.js", chart.url))).text(), entries[widget]);
    const replacement = structuredClone(publication);
    const index = manifest.artifacts.findIndex(item => item.path === "plot.html/index.html");
    const updatedHTML = "<title>New chart</title>";
    const ownerIndex = manifest.artifacts.findIndex(item => item.path === "plot.html/manifest.json");
    const updatedOwner = JSON.parse(entries["plot.html/manifest.json"]);
    for (const [assetIndex, html] of [[index, updatedHTML], [ownerIndex, null]]) {
      const nextText = html ?? JSON.stringify(updatedOwner);
      const bytes = Buffer.from(nextText);
      const checksum = createHash("sha256").update(bytes).digest("hex");
      Object.assign(replacement.manifest.artifacts[assetIndex], {bytes: bytes.length, sha256: checksum});
      replacement.assets[assetIndex] = bytes.toString("base64");
      if (assetIndex === index) Object.assign(updatedOwner.files[0], {bytes: bytes.length, sha256: checksum});
    }
    const alias = served.replacePanel(replacement, "plot");
    const updatedChart = await fetch(new URL(alias, served.entry));
    assert.equal(await updatedChart.text(), updatedHTML);
    assert.equal(await (await fetch(new URL("assets/widget.js", updatedChart.url))).text(), entries[widget]);
    assert.equal(await (await fetch(served.entry)).text(), entries[manifest.entry]);
    assert.equal((await fetch(new URL("handoff.json", served.entry))).status, 404);
    assert.equal((await fetch(served.origin + "/composition-reader.html")).status, 404);
  } finally {
    served?.close();
    await rm(folder, {recursive: true, force: true});
  }
});

test("Targeted owner edits refuse a source shared by two panels", async () => {
  const {updateBoardPanel} = await import("./dist/runner.mjs");
  const publication = {manifest: {
    entry: "composition-reader.html", native: "composition-native.json",
    components: [
      {id: "first", kind: "text", source: "shared.html"},
      {id: "second", kind: "text", source: "shared.html"},
    ],
    artifacts: [],
  }, assets: []};
  await assert.rejects(updateBoardPanel(publication, "first", {}, {paragraph: "Changed"}),
    /separate owner artifacts/);
  assert.equal(publication.manifest.components[1].source, "shared.html");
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
