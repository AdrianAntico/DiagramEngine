import {build} from "esbuild";
import {mkdtemp, rm, readFile, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {test} from "node:test";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
const data={
 python:{
 plot:'import plotengine as p, polars as pl\r\ndata={x:[i*2 for i in range(3)] for x in ("x","y")}\r\ncomponent=p.Lines(pl.DataFrame(data),x="x",y="y",AxisParams=p.AxisParams(axis="x",AxisLabelParams=p.AxisLabelParams(rotate=12)))\r\n',
 table:'import tableengine as t, polars as pl\r\ncomponent=t.Table(pl.DataFrame({"x":[1.0,-0.0,1.0000000000000002]}))\r\n',
 text:'import textengine as t\r\nblocks=[t.Heading("Example",id="heading"),t.Paragraph("Contents",id="body"),t.Code("x = 1",id="code"),t.Equation("x^2",id="eq")]\r\ncomponent=t.Text(*blocks,id="document")\r\n'},
 r:{
 plot:'data <- data.table::data.table(x=1:3, y=c(-0.0,1.0000000000000002,2))\r\ncomponent <- PlotEngine::Lines(data,x="x",y="y",AxisParams=PlotEngine::AxisParams(axis="x",AxisLabelParams=PlotEngine::AxisLabelParams(rotate=12)))\r\n',
 table:'data <- data.table::data.table(x=c(1.0,-0.0,1.0000000000000002))\r\ncomponent <- TableEngine::Table(data)\r\n',
 text:'blocks <- list(TextEngine::Heading("Example",id="heading"),TextEngine::Paragraph("Contents",id="body"),TextEngine::Code("x = 1",id="code"),TextEngine::Equation("x^2",id="eq"))\r\ncomponent <- do.call(TextEngine::Text,c(blocks,list(id="document")))\r\n'}
};
const edits={
 plot:{target:"xAxis",path:["AxisParams","AxisLabelParams","rotate"],value:24},
 table:{target:"x",path:["ColumnStyleParams","digits"],value:3},
 text:{target:"document",path:["TypographyParams","font_size"],value:24}
};

const options = process.env.DIAGRAMENGINE_PYTHON && process.env.DIAGRAMENGINE_RSCRIPT
  ? {timeout: 150000} : {skip: "Set DIAGRAMENGINE_PYTHON and DIAGRAMENGINE_RSCRIPT to the installed engines."};

async function nativeHost(work) {
  const bundle = join(work, "test-host.mjs");
  await build({entryPoints: [fileURLToPath(new URL("./native-authoring.mjs", import.meta.url))],
    bundle: true, platform: "node", format: "esm", outfile: bundle});
  return import(pathToFileURL(bundle).href);
}

test("Retained owner source, validated edits, replay, and refusal in both languages", options, async t => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-tests-"));
  try {
    const {applyNativeComponent: apply, inspectNativeComponent: inspect, exportNativeComponent} = await nativeHost(work);
    const field = (inspection, edit) => inspection.fields.find(record =>
      record.target === edit.target && record.path.join(".") === edit.path.join("."));
    const trusted = (language, program) => ({language, bytes: Buffer.from(program)});
    let board;
    for (const language of ["python", "r"]) for (const kind of ["plot", "table", "text"]) {
      const label = language + "-" + kind;
      const program = data[language][kind], change = edits[kind];
      let started = performance.now();
      const created = await apply(board, {mode: "create", kind, title: label}, trusted(language, program));
      const {id} = created;
      board = created.publication;
      const createdMs = performance.now() - started;
      const before = await inspect(board, id);
      assert.equal(before.source, program);
      const oldCompanions = new Map(board.manifest.artifacts.map((item, index) => [item.path, board.assets[index]]));
      const edit = {mode: "edit", id, receipt: before.receipt, change};
      started = performance.now();
      const edited = await apply(board, edit);
      if (kind === "table") assert.equal(edited.tableDisplayEdit, true);
      board = edited.publication;
      const editMs = performance.now() - started;
      let after = await inspect(board, id);
      assert.equal(after.operations.length, 1);
      assert.equal(field(after, change).current.value, change.value);
      assert.equal(after.source, program);
      for (const [index, item] of board.manifest.artifacts.entries()) {
        if (item.path.startsWith(id) || [board.manifest.entry, board.manifest.native].includes(item.path)) continue;
        assert.equal(board.assets[index], oldCompanions.get(item.path));
      }
      await assert.rejects(apply(board, edit), /Stale component receipt/);
      const rebuild = {mode: "rebuild", id, receipt: after.receipt};
      if (kind === "plot") {
        await assert.rejects(apply(board, rebuild, trusted(language, program.replace("rotate=12", "rotate=9"))), /both source and visual editing changed/);
        const series = after.fields.find(record => record.path.join(".") === "SeriesParams.LineStyleParams.width");
        assert(series);
        const style = {target: series.target, path: series.path, value: 5};
        board = (await apply(board, {...edit, receipt: after.receipt, change: style})).publication;
        after = await inspect(board, id);
        assert.equal(field(after, style).current.value, 5);
        rebuild.receipt = after.receipt;
      }
      if (kind === "table")
        await assert.rejects(apply(board, rebuild, trusted(language, program.replace(/(["])x(["])|x=c/g, (_, a, b) => a ? a + "z" + b : "z=c"))), /target or field is missing/);
      if (kind === "text") {
        const move = {target: "eq", path: ["Update", "before"], value: "body"};
        board = (await apply(board, {...edit, receipt: after.receipt, change: move})).publication;
        after = await inspect(board, id);
        assert.equal(field(after, move).current.value, "body");
        rebuild.receipt = after.receipt;
      }
      let changed = program + "\r\n# Retain this edit and every original line ending\r\n";
      if (kind === "table") changed = changed.replace("1.0000000000000002", "1.0000000000000004");
      if (kind === "text") changed = changed.replace("Contents", "Updated contents");
      started = performance.now();
      board = (await apply(board, rebuild, trusted(language, changed))).publication;
      const rebuiltMs = performance.now() - started;
      const result = await inspect(board, id);
      assert.equal(result.source, changed);
      assert.equal(result.operations.length, kind === "table" ? 1 : 2);
      assert.equal(field(result, change).current.value, change.value);
      const extracted = join(work, label);
      await exportNativeComponent(board, id, extracted);
      assert.deepEqual(await readFile(join(extracted, id + (language === "r" ? ".R" : ".py"))), Buffer.from(changed));
      if (kind === "plot") {
        const discard = {mode: "rebuild", id, receipt: result.receipt, discard: [0]};
        const conflicting = changed.replace("rotate=12", "rotate=9");
        await assert.rejects(apply(board, {...discard, discard: [3]}, trusted(language, conflicting)), /current receipt/);
        board = (await apply(board, discard, trusted(language, conflicting))).publication;
        const resolved = await inspect(board, id);
        assert.equal(field(resolved, change).current.value, 9);
        assert.equal(resolved.operations.length, 1);
        assert.equal(field(resolved, resolved.operations[0]).current.value, 5);
      }
      t.diagnostic(JSON.stringify({label, discovered: result.fields.length, createdMs, editMs, rebuiltMs}));
    }

    const workspace = join(work, "transaction");
    const projectHost = await import("./dist/project.mjs");
    const path = projectHost.workspaceFile(workspace);
    const initial = projectHost.withPublication(projectHost.project("Atomic authoring"), board);
    await projectHost.save(path, initial);
    const native = async label => {
      const panel = board.manifest.components.find(item => item.title === label);
      return inspect(board, panel.id);
    };
    const table = await native("python-table"), note = await native("python-text");
    const editTable = {mode: "edit", id: table.id, receipt: table.receipt,
      change: {...edits.table, value: 5}};
    const editNote = {mode: "edit", id: note.id, receipt: note.receipt,
      change: {...edits.text, value: 26}};
    const operationFile = join(work, "batch.json");
    const runCLI = promisify(execFile);
    const transaction = async (command, operations) => {
      await writeFile(operationFile, JSON.stringify(operations));
      return runCLI(process.execPath, [fileURLToPath(new URL("./dist/cli.mjs", import.meta.url)),
        command, workspace, operationFile], {windowsHide: true, timeout: 45000});
    };
    const before = await readFile(path);
    await assert.rejects(transaction("native-apply", [editTable, {...editNote, receipt: "stale"}]),
      /Stale component receipt/);
    assert.deepEqual(await readFile(path), before);
    await assert.rejects(transaction("native-apply", [editTable, {...editNote,
      change: {...editNote.change, value: "invalid"}}]), /Value does not match the installed constructor/);
    assert.deepEqual(await readFile(path), before);
    const preview = JSON.parse((await transaction("native-preview", [editTable, editNote])).stdout);
    assert.deepEqual(preview.ids, [table.id, note.id]);
    assert.deepEqual(await readFile(path), before);
    await transaction("native-apply", [editTable, editNote]);
    const loaded = (await projectHost.load(path)).value;
    const written = projectHost.activePublication(loaded);
    const history = projectHost.projectBoardHistory(loaded);
    assert.equal(history.entries.length, 1);
    assert.deepEqual(history.entries[0].previous, projectHost.projectSnapshot(initial));
    assert.equal(field(await inspect(written, table.id), editTable.change).current.value, 5);
    assert.equal(field(await inspect(written, note.id), editNote.change).current.value, 26);
    for (const item of board.manifest.artifacts) {
      if ([board.manifest.entry, board.manifest.native].includes(item.path) ||
          [table.id, note.id].some(id => item.path.startsWith(id))) continue;
      assert.deepEqual(written.manifest.artifacts.find(file => file.path === item.path), item);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});

test("Partitioned PlotEngine views reconcile by stable owner name across order changes", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-partitions-"));
  const axis = {target: "xAxis", path: ["AxisParams", "AxisLabelParams", "rotate"]};
  const programs = {
    python: [
      "import plotengine as p, polars as pl",
      "data=pl.DataFrame({'x':[1,2,1,2],'y':[2.,3.,4.,6.],'g':['west','west','east','east']})",
      "if False: data=data.sort('g')",
      "component=p.Lines(data,x='x',y='y',group='g',DisplayParams=p.DisplayParams(type='grid',columns=2),",
      "    AxisParams=p.AxisParams(axis='x',AxisLabelParams=p.AxisLabelParams(rotate=12)))",
    ].join("\n"),
    r: [
      "data <- data.table::data.table(x=c(1,2,1,2),y=c(2,3,4,6),g=c('west','west','east','east'))",
      "if (FALSE) data <- data[order(g)]",
      "component <- PlotEngine::Lines(data,x='x',y='y',group='g',DisplayParams=PlotEngine::DisplayParams(type='grid',columns=2),",
      "  AxisParams=PlotEngine::AxisParams(axis='x',AxisLabelParams=PlotEngine::AxisLabelParams(rotate=12)))",
    ].join("\n"),
  };
  try {
    const {applyNativeComponent: apply, inspectNativeComponent: inspect} = await nativeHost(work);
    for (const [language, program] of Object.entries(programs)) {
      const source = text => ({language, bytes: Buffer.from(text)});
      const result = await apply(null, {mode: "create", kind: "plot", title: language + " facets"}, source(program));
      const {id} = result;
      const rotation = inspection => inspection.fields.filter(field => field.target === axis.target &&
        field.path.join(".") === axis.path.join(".")).map(field => [field.view, field.current.value]);
      const created = await inspect(result.publication, id);
      assert.deepEqual(rotation(created), [["west", 12], ["east", 12]]);
      const edited = await apply(result.publication, {mode: "edit", id, receipt: created.receipt,
        change: {view: "west", ...axis, value: 30}});
      assert.deepEqual(rotation(edited.inspection), [["west", 30], ["east", 12]]);
      const rebuild = {mode: "rebuild", id, receipt: edited.inspection.receipt};
      await assert.rejects(apply(edited.publication, rebuild, source(program.replaceAll("west", "north"))),
        /native target or field is missing/);
      const changed = program.replace("if False:", "if True:").replace("if (FALSE)", "if (TRUE)");
      const reordered = await apply(edited.publication, rebuild, source(changed));
      assert.deepEqual(rotation(reordered.inspection), [["east", 12], ["west", 30]]);
      assert.equal(reordered.inspection.source, changed);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});

test("Native text content edits preserve identities, style and exact multiline input", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-text-content-"));
  const entered = "first_value = 2\nsecond_value = first_value ** 2";
  const programs = {
    python: [
      "import textengine as te",
      "component=te.Text(te.Code('first_value = 1',language='python',id='code',StyleParams=te.StyleParams(font_size=22)),",
      "    te.Paragraph([te.Span('Strong',bold=True),te.Span(' ordinary')],id='rich'),te.Equation('x^2',id='math'),id='document')",
    ].join("\n"),
    r: [
      "component <- TextEngine::Text(TextEngine::Code('first_value = 1',language='python',id='code',StyleParams=TextEngine::StyleParams(font_size=22)),",
      "  TextEngine::Paragraph(list(TextEngine::Span('Strong',bold=TRUE),TextEngine::Span(' ordinary')),id='rich'),TextEngine::Equation('x^2',id='math'),id='document')",
    ].join("\n"),
  };
  try {
    const {applyNativeComponent: apply, inspectNativeComponent: inspect} = await nativeHost(work);
    for (const [language, program] of Object.entries(programs)) {
      const source = text => ({language, bytes: Buffer.from(text)});
      const {id, inspection, publication} = await apply(null, {mode: "create", kind: "text", title: "Code and equations"}, source(program));
      const path = ["Update", "content"];
      const content = (info, target) => info.fields.find(field => field.target === target && field.path.join(".") === path.join("."));
      const originalRich = content(inspection, "rich");
      assert.deepEqual(originalRich.current.value, ["Strong", " ordinary"]);
      assert.deepEqual(originalRich.collection.labels, ["bold", ""]);
      const edited = await apply(publication, {mode: "edit", id, receipt: inspection.receipt,
        change: {target: "code", path, value: entered}});
      const saved = await inspect(edited.publication, id);
      assert.equal(content(saved, "code").current.value, entered);
      assert.equal(content(saved, "code").identity, "codeBlock");
      assert.equal(saved.fields.find(field => field.target === "code" &&
        field.path.join(".") === "StyleParams.font_size").current.value, 22);
      assert.equal(saved.source, program);
      const math = await apply(edited.publication, {mode: "edit", id, receipt: saved.receipt,
        change: {target: "math", path, value: "x^2 + 1"}});
      const rebuild = {mode: "rebuild", id, receipt: math.inspection.receipt};
      const changed = program.replace(" ordinary", " revised");
      const rebuilt = await apply(math.publication, rebuild, source(changed));
      assert.equal(content(rebuilt.inspection, "code").current.value, entered);
      assert.equal(content(rebuilt.inspection, "math").current.value, "x^2 + 1");
      await assert.rejects(apply(math.publication, rebuild, source(program.replace("first_value = 1", "first_value = 3"))),
        /both source and visual editing changed/);
      const rich = {target: "rich", path, value: ["Peak demand", " reached its upper interval"]};
      const changeRich = {mode: "edit", id, receipt: rebuilt.inspection.receipt, change: rich};
      await assert.rejects(apply(rebuilt.publication, {...changeRich, change: {...rich, value: ["One run"]}}),
        /Value does not match/);
      const richEdit = await apply(rebuilt.publication, changeRich);
      const richSaved = await inspect(richEdit.publication, id);
      assert.deepEqual(content(richSaved, "rich").current.value, rich.value);
      assert.deepEqual(content(richSaved, "rich").identity, originalRich.identity);
      const replay = {mode: "rebuild", id, receipt: richSaved.receipt};
      await assert.rejects(apply(richEdit.publication, replay, source(changed.replace(" revised", " conflicting"))),
        /both source and visual editing changed/);
      const compatible = await apply(richEdit.publication, replay, source(changed + "\n# Compatible source edit"));
      assert.deepEqual(content(compatible.inspection, "rich").current.value, rich.value);
      assert.deepEqual(content(compatible.inspection, "rich").identity, originalRich.identity);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});

test("Placement and presets update only the native board and its retained reader", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-placement-"));
  try {
    const {applyNativeComponent} = await nativeHost(work);
    const source = text => ({language: "python", bytes: Buffer.from(text)});
    const plot = await applyNativeComponent(null, {mode: "create", kind: "plot", title: "Observations"},
      source("from plotengine import Lines\nimport polars as pl\ncomponent=Lines(pl.DataFrame({'x':[1,2], 'y':[-0.0,1.0000000000000002]}),x='x',y='y')"));
    const note = await applyNativeComponent(plot.publication, {mode: "create", kind: "text", title: "Notes"},
      source("from textengine import Text, Paragraph\ncomponent=Text(Paragraph('Retained owner text'))"));
    const projectHost = await import("./dist/project.mjs");
    const workspace = join(work, "workspace"), model = projectHost.workspaceFile(workspace);
    await projectHost.save(model, projectHost.withPublication(projectHost.project(), note.publication));
    const cli = promisify(execFile);
    const run = (...args) => cli(process.execPath, [
      fileURLToPath(new URL("./dist/cli.mjs", import.meta.url)), args[0], workspace, ...args.slice(1),
    ], {windowsHide: true, timeout: 20000});
    const previous = await readFile(model);
    const placement = join(work, "geometry.json");
    await writeFile(placement, '{"x":-1,"y":1,"width":800,"height":440}');
    await assert.rejects(run("board-place", plot.id, placement), /valid panel dimensions/);
    assert.deepEqual(await readFile(model), previous);
    await writeFile(placement, '{"x":-0,"y":1.0000000000000002,"width":800,"height":440}');
    await run("board-place", plot.id, placement);
    const {value} = await projectHost.load(model);
    const current = projectHost.activePublication(value);
    const original = note.publication;
    const artifact = (publication, path) => Buffer.from(publication.assets[
      publication.manifest.artifacts.findIndex(item => item.path === path)], "base64");
    const native = parsed => projectHost.parseData(artifact(parsed, parsed.manifest.native).toString());
    const marked = native(current);
    const placed = marked.diagram.nodes[0].NodeParams;
    assert(Object.is(placed.x, -0));
    assert.equal(placed.y, 1.0000000000000002);
    assert.deepEqual(marked.diagram.nodes[1], native(original).diagram.nodes[1]);
    const entry = current.manifest.entry;
    const html = artifact(current, entry).toString();
    const frame = html.split('<div data-de-mount></div><script type="application/json" data-de-value>{');
    assert.equal(frame.length, 2);
    assert.deepEqual(projectHost.parseData("{" + frame[1].split("</script>", 1)[0]), marked.diagram);
    for (const file of original.manifest.artifacts) {
      if (file.path === entry || file.path === current.manifest.native) continue;
      assert.deepEqual(artifact(current, file.path), artifact(original, file.path));
      assert.deepEqual(current.manifest.artifacts.find(item => item.path === file.path), file);
    }
    assert.deepEqual(projectHost.projectBoardHistory(value).entries[0].previous.publication, original);
    await run("board-layout", "columns");
    const revision = (await projectHost.load(model)).value;
    const final = native(projectHost.activePublication(revision));
    assert.deepEqual(final.diagram.nodes.map(({NodeParams: {x, y, width}}) => ({x, y, width})), [
      {x: 24, y: 24, width: 438}, {x: 486, y: 24, width: 438},
    ]);

    const layoutBytes = await readFile(model);
    await assert.rejects(run("board-align", "horizontal", plot.id, note.id), /distribution needs three/);
    await assert.rejects(run("board-align", "left", plot.id, plot.id), /distinct panels/);
    assert.deepEqual(await readFile(model), layoutBytes);
    await run("board-align", "left", plot.id, note.id);
    const aligned = projectHost.activePublication((await projectHost.load(model)).value);
    assert.deepEqual(native(aligned).diagram.nodes.map(({NodeParams: {x, y, width}}) => ({x, y, width})), [
      {x: 24, y: 24, width: 438}, {x: 24, y: 24, width: 438},
    ]);
    assert.deepEqual(aligned.manifest.components, current.manifest.components);
    for (const file of aligned.manifest.artifacts) {
      if (file.path === entry || file.path === aligned.manifest.native) continue;
      assert.deepEqual(artifact(aligned, file.path), artifact(original, file.path));
    }
    const alignedBytes = await readFile(model);
    await run("board-align", "left", note.id, plot.id);
    assert.deepEqual(await readFile(model), alignedBytes);

    const legacy = structuredClone(original);
    const mark = legacy.manifest.artifacts.findIndex(file => file.path === entry);
    const bytes = Buffer.from("<title>Reader supplied before the retained template</title>");
    const {createHash} = await import("node:crypto");
    legacy.assets[mark] = bytes.toString("base64");
    legacy.manifest.artifacts[mark] = {path: entry, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex")};
    const loaded = await projectHost.load(model);
    await projectHost.save(model, projectHost.withPublication(loaded.value, legacy), loaded.token);
    await run("board-place", plot.id, placement);
    const regenerated = projectHost.activePublication((await projectHost.load(model)).value);
    assert.deepEqual(native(regenerated), marked);
    assert.match(artifact(regenerated, entry).toString(), /data-de-mount><\/div>/);
    for (const file of original.manifest.artifacts) {
      if (file.path === entry || file.path === current.manifest.native) continue;
      assert.deepEqual(artifact(regenerated, file.path), artifact(original, file.path));
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});

test("Bilingual categorical charts export editable series from their retained owner archives", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-chart-slides-"));
  const python = "from plotengine import Lines\nimport polars as pl\ncomponent=Lines(pl.DataFrame({'step':['Start','Check','Finish'],'measured':[-0.0,1.0000000000000002,4.0],'expected':[1,2,3]}),x='step',y=['measured','expected'])";
  const r = "d <- data.table::data.table(step=c('Start','Check','Finish'),measured=c(-0.0,1.0000000000000002,4),expected=c(1,2,3))\ncomponent <- PlotEngine::Bars(d,x='step',y=c('measured','expected'))";
  try {
    const {applyNativeComponent: apply} = await nativeHost(work);
    const build = (publication, language, program) => apply(publication,
      {mode: "create", kind: "plot", title: language + " observations"}, {language, bytes: Buffer.from(program)});
    const first = await build(null, "python", python);
    const second = await build(first.publication, "r", r);
    const host = await import("./dist/project.mjs");
    const workspace = join(work, "workspace");
    await host.save(host.workspaceFile(workspace), host.withPublication(host.project(), second.publication));
    const deck = join(work, "observations.pptx");
    const run = promisify(execFile);
    const cli = fileURLToPath(new URL("./dist/cli.mjs", import.meta.url));
    const slide = async (path, publication) => {
      const target = join(work, path);
      await host.save(host.workspaceFile(target), host.withPublication(host.project(), publication));
      return run(process.execPath, [cli, "export-board-book-slides", target, deck],
        {windowsHide: true, timeout: 45000});
    };
    const unsupported = await build(null, "r", r.replace("Bars(d,x=", "Bars(d,y_axis=c(0,1),x="));
    await assert.rejects(slide("dual-axis", unsupported.publication), /common primary categorical axis/);
    await assert.rejects(readFile(deck), {code: "ENOENT"});
    await run(process.execPath, [cli, "export-board-book-slides", workspace, deck], {windowsHide: true, timeout: 45000});
    const check = join(work, "verify.py");
    await writeFile(check, [
      "import struct, sys",
      "from pptx import Presentation",
      "deck = Presentation(sys.argv[1])",
      "charts = [shape.chart for slide in deck.slides for shape in slide.shapes if shape.has_chart]",
      "assert len(charts)==2, len(charts)",
      "for chart in charts:",
      "    assert [c.label for c in chart.plots[0].categories] == ['Start','Check','Finish']",
      "    assert [series.name for series in chart.series] == ['measured','expected']",
      "    assert [struct.pack('>d', value).hex() for value in chart.series[0].values] == ['8000000000000000','3ff0000000000001','4010000000000000']",
      "    assert tuple(chart.series[1].values)==(1.0,2.0,3.0)",
    ].join("\n"));
    await run(process.env.DIAGRAMENGINE_PYTHON, ["-I", check, deck], {windowsHide: true, timeout: 15000});

    const copy = JSON.parse((await run(process.execPath, [cli, "board-organize", workspace, second.id, "duplicate"],
      {windowsHide: true, timeout: 45000})).stdout).panel;
    assert.notEqual(copy, second.id);
    const current = host.activePublication((await host.load(host.workspaceFile(workspace))).value);
    assert.equal(current.manifest.components.find(item => item.id === copy).title, "r observations (copy)");
    const byPath = new Map(current.manifest.artifacts.map(file => [file.path, file.sha256]));
    for (const item of second.publication.manifest.artifacts.filter(item => item.path.startsWith(second.id) &&
      !item.path.endsWith("-native-authoring.json"))) {
      assert.equal(byPath.get(item.path), item.sha256);
      assert.equal(byPath.get(copy + item.path.slice(second.id.length)), item.sha256);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});

test("Named font axes and ordered legend insets round trip through installed owners", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-collections-"));
  try {
    const {applyNativeComponent: apply, inspectNativeComponent: inspect} = await nativeHost(work);
    const cases = [
      {kind: "plot", target: "legend", path: ["LegendParams", "padding"], collection: "insets",
        original: [4,8], value: [6,10,8,2], invalid: [1,2,3,4,5],
        python: 'import plotengine as p, polars as pl\ncomponent=p.Lines(pl.DataFrame({"x":["A","B"], "y":[-0.0,1.0000000000000002]}),x="x",y="y",LegendParams=p.LegendParams(show=True,padding=[4,8]))',
        r: 'd <- data.table::data.table(x=c("A","B"), y=c(-0.0,1.0000000000000002))\ncomponent <- PlotEngine::Lines(d,x="x",y="y",LegendParams=PlotEngine::LegendParams(show=TRUE,padding=c(4,8)))'},
      {kind: "text", target: "document", path: ["TypographyParams","FontAxisParams"], collection: "fontAxes",
        original: [{tag:"wdth",value:95}], value: [{tag:"wdth",value:105},{tag:"opsz",value:14}],
        invalid: [{tag:"wdth",value:95},{tag:"wdth",value:100}],
        python: 'import textengine as t\ncomponent=t.Text(t.Paragraph("Supplied notes",id="intro"),id="document",TypographyParams=t.TypographyParams(FontAxisParams=(t.FontAxisParams("wdth",95),)))',
        r: 'component <- TextEngine::Text(TextEngine::Paragraph("Supplied notes",id="intro"),id="document",TypographyParams=TextEngine::TypographyParams(FontAxisParams=list(TextEngine::FontAxisParams("wdth",95))))'},
    ];
    for (const language of ["python", "r"]) for (const fixture of cases) {
      const source = text => ({language, bytes: Buffer.from(text)});
      const {kind, target, path} = fixture;
      const created = await apply(null, {mode:"create", kind, title:"Collection example"}, source(fixture[language]));
      const {id} = created;
      const field = info => info.fields.find(record => record.target === target && record.path.join(".") === path.join("."));
      const before = await inspect(created.publication, id);
      assert.equal(field(before)?.collection?.kind, fixture.collection, language + " " + fixture.kind);
      assert.deepEqual(field(before).current.value, fixture.original);
      const edit = value => ({mode:"edit", id, receipt:before.receipt, change:{target, path, value}});
      await assert.rejects(apply(created.publication, edit(fixture.invalid)), /Value does not match the installed constructor/);
      const edited = await apply(created.publication, edit(fixture.value));
      const after = await inspect(edited.publication, id);
      assert.deepEqual(field(after).current.value, fixture.value);
      const nextSource = fixture[language] + "\n# Replay without changing this field.";
      const rebuilt = await apply(edited.publication,
        {mode:"rebuild", id, receipt:after.receipt}, source(nextSource));
      const replayed = await inspect(rebuilt.publication, id);
      assert.deepEqual(field(replayed).current.value, fixture.value);
      assert.equal(replayed.source, nextSource);
      assert.deepEqual(replayed.operations, after.operations);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
});


test("Native grouped column paths round trip and clear without changing the supplied column values", options, async () => {
  const work = await mkdtemp(join(tmpdir(), "studio-native-column-groups-"));
  try {
    const {applyNativeComponent: apply, inspectNativeComponent: inspect} = await nativeHost(work);
    const target = "x", path = ["HeaderPathParams", "level"];
    const group = result => result.fields.find(field => field.target === target && field.path.join(".") === path.join("."));
    for (const language of ["python", "r"]) {
      const source = program => ({language, bytes: Buffer.from(program)});
      const program = data[language].table;
      const first = await apply(null, {mode:"create", kind:"table", title:"Observations"}, source(program));
      assert.deepEqual(group(first.inspection).current.value, []);
      const edit = (item, value) => apply(item.publication,
        {mode:"edit", id: first.id, receipt: item.inspection.receipt, change:{target, path, value}});
      await assert.rejects(edit(first, [""]), /Value does not match/);
      const second = await edit(first, ["Capacity", "Observed"]);
      assert.deepEqual(group(await inspect(second.publication, first.id)).current.value, ["Capacity", "Observed"]);
      const rebuilt = await apply(second.publication, {mode:"rebuild", id:first.id, receipt: second.inspection.receipt},
        source(program + "\n# Compatible changes"));
      assert.deepEqual(group(rebuilt.inspection).current.value, ["Capacity", "Observed"]);
      const clear = await edit(rebuilt, []);
      assert.deepEqual(group(clear.inspection).current.value, []);
      assert.equal(clear.inspection.operations.length, 0);
    }
  } finally {
    await rm(work, {recursive:true, force:true});
  }
});
