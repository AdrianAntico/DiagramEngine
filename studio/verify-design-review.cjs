const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, input] = process.argv.slice(2);
if (!input) throw Error("Use node studio/verify-design-review.cjs ELECTRON EVIDENCE_DIRECTORY COASTAL_JSON");

(async () => {
  const {project, effective, load, save, parseData, stringifyData} =
    await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  const folder = await mkdtemp(join(resolve(evidence), "design-review-"));
  const path = join(folder, "coastal-observations.destudio");
  const deck = join(folder, "coastal-observations.pptx");
  const initial = project("Coastal observation deployment");
  const base = parseData(await readFile(input, "utf8"));
  initial.base = base;
  initial.source = "# Source retained while the canvas is restyled";
  base.metadata.diagramStudioLayers = [
    {id: "base", name: "Base", visible: true, locked: false},
    {id: "locked", name: "Reviewed", visible: true, locked: true},
    {id: "private", name: "Private notes", visible: false, locked: false},
  ];
  base.nodes.find(node => node.id === "review").metadata.diagramStudioLayer = "locked";
  base.nodes.find(node => node.id === "note").metadata.diagramStudioLayer = "private";
  await save(path, initial);

  const app = await _electron.launch({executablePath: resolve(executable),
    args: [resolve(__dirname), "--studio-background", "--studio-project=" + path,
      "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    cwd: folder, timeout: 15000,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), 60000);
  ceiling.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(9000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, {path, deck}) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setContentSize(1400, 900);
      window.webContents.setBackgroundThrottling(false);
      dialog.showMessageBox = async () => ({response: 1});
      dialog.showOpenDialog = async () => ({canceled: false, filePaths: [path]});
      dialog.showSaveDialog = async () => ({canceled: false, filePath: deck});
    }, {path, deck});
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Verification window is visible");
        const image = await window.webContents.capturePage(undefined, {stayHidden: true});
        return image.isEmpty() ? null : image.toPNG().toString("base64");
      });
      assert.ok(png, "Electron returned an empty capture");
      await writeFile(join(folder, name), Buffer.from(png, "base64"));
    };
    const button = name => page.getByRole("button", {name, exact: true});
    const dialog = page.getByRole("dialog", {name: "Visual design"});
    const preview = async () => {
      await dialog.getByRole("button", {name: "Preview design"}).press("Enter");
      await dialog.getByRole("status").getByText("Review the design", {exact: false}).waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("#design-views .react-flow")].length === 2);
    };
    const read = selector => page.$eval(selector, root => root.diagramEngine.Save());
    const readDiagram = () => read("#diagram");
    const withoutDesign = document => {
      const {ThemeParams, LayoutParams, ...structure} = document;
      structure.nodes = document.nodes.map(({NodeStyleParams, ...node}) => node);
      structure.edges = document.edges.map(({EdgeStyleParams, ...edge}) => edge);
      return structure;
    };
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await page.$eval("#diagram", root => {
      root.diagramEngine.Select([1], []);
      window.activeFlow = root.diagramEngine.flow;
    });
    const baseline = await readDiagram();
    assert.deepEqual(baseline, base);
    await page.keyboard.press("Control+Shift+P");
    await page.getByRole("combobox", {name:"Find an available command"}).fill("Visual design");
    await page.keyboard.press("Enter");
    await dialog.waitFor();
    assert.ok(await dialog.getByLabel("Preserve selected styles").isChecked());
    await dialog.getByLabel("Use profile spacing for future layouts").check();
    await dialog.getByLabel("Body size").fill("15.5");
    await preview();
    assert.deepEqual(await readDiagram(), baseline);
    const before = await read("#design-before"), after = await read("#design-after");
    assert.equal(before.nodes.length, baseline.nodes.length - 1);
    assert.ok(!after.nodes.some(node => node.id === "note"));
    assert.deepEqual(withoutDesign(after), withoutDesign(before));
    assert.equal(after.ThemeParams.background, "#FBF7EF");
    assert.equal(after.LayoutParams.gap, 36);
    const protectedNode = id => baseline.nodes.find(node => node.id === id);
    assert.deepEqual(after.nodes.find(node => node.id === 1), protectedNode(1));
    assert.deepEqual(after.nodes.find(node => node.id === "review"), protectedNode("review"));
    assert.notDeepEqual(after.nodes.find(node => node.id === "1").NodeStyleParams, protectedNode("1").NodeStyleParams);
    assert.equal(after.nodes.find(node => node.id === "1").NodeStyleParams.font_size, 15.5);
    for (const edge of baseline.edges.filter(edge => edge.source === "review" || edge.target === "review"))
      assert.deepEqual(after.edges.find(item => item.id === edge.id), edge);
    assert.equal(after.nodes.find(node => node.id === "sources").NodeStyleParams.font_family, "Georgia");
    await capture("editorial-review.png");
    await dialog.getByRole("button", {name:"Apply design", exact:true}).press("Enter");
    await dialog.waitFor({state:"hidden"});
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Design applied"));
    const styled = await readDiagram();
    assert.deepEqual(withoutDesign(styled), withoutDesign(baseline));
    assert.deepEqual(styled.nodes.find(node => node.id === "note"), protectedNode("note"));
    assert.ok(Object.is(styled.nodes.find(node => node.id === 1).metadata.numerical_witness[0], -0));
    assert.equal(styled.metadata.exact_precision, 1.0000000000000002);
    assert.ok(await page.$eval("#diagram", root => root.diagramEngine.flow === window.activeFlow));
    assert.deepEqual(await page.$eval("#diagram", root => root.diagramEngine.Inspect().selection.nodes), [1]);

    await button("Undo project edit").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit undone.");
    assert.deepEqual(await readDiagram(), baseline);
    await button("Redo project edit").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit redone.");
    assert.deepEqual(await readDiagram(), styled);
    await button("Save project").press("Enter");
    await page.getByText("Saved", {exact:true}).waitFor();
    const saved = await load(path);
    assert.deepEqual(effective(saved.value), styled);
    assert.equal(saved.value.source, initial.source);
    await button("Open project").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Ready");
    assert.deepEqual(await readDiagram(), styled);

    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(620, 800));
    await button("Tools").click();
    await button("Visual design").press("Enter");
    await dialog.getByLabel("Design profile").selectOption("night");
    await preview();
    assert.equal((await read("#design-after")).ThemeParams.background, "#111F2B");
    const stacked = await page.locator("#design-views").evaluate(views => {
      const [a, b] = views.children;
      return b.getBoundingClientRect().top > a.getBoundingClientRect().top;
    });
    assert.ok(stacked, "A narrow review must stack both native readers.");
    await dialog.getByRole("heading", {name: "Proposed design"}).scrollIntoViewIfNeeded();
    await capture("signal-dark-stacked.png");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.deepEqual(await readDiagram(), styled);
    await button("Tools").click();
    await button("Visual design").press("Enter");
    await dialog.getByLabel("Design profile").selectOption("print");
    await dialog.getByLabel("Keep current colors and effects").check();
    await preview();
    const typeOnly = await read("#design-after");
    assert.deepEqual(typeOnly.ThemeParams, styled.ThemeParams);
    assert.equal(typeOnly.nodes.find(node => node.id === "sources").NodeStyleParams.fill,
      styled.nodes.find(node => node.id === "sources").NodeStyleParams.fill);
    await page.evaluate(async () => {
      const state = await window.studio.state();
      await window.studio.source("python", "# A concurrent source change", state.token);
    });
    await dialog.getByRole("button", {name: "Apply design", exact:true}).press("Enter");
    await dialog.getByRole("alert").getByText("Project changed during the design preview", {exact:false}).waitFor();
    assert.deepEqual(await readDiagram(), styled);
    await dialog.getByRole("button", {name: "Cancel", exact:true}).press("Enter");
    await button("Export diagram").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported." ||
      document.querySelector("#workspace-alert").textContent);
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    assert.ok((await readFile(deck)).length > 1024);
    await writeFile(join(folder, "styled.diagram.json"), stringifyData(styled));
    assert.deepEqual(errors, []);
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(w => !w.isVisible())));
    const receipt = {folder, fixture: base.id, typed: [1,"1"], protectedLayers: true, exactStructure: true,
      previewPreservedDocument: true, retainedFlowAndSelection: true, undoRedoSaveOpen: true, staleRefused: true,
      narrowStacked: true, hiddenWindow: true, exportedPowerPoint: deck};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    console.log(JSON.stringify(receipt));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(window => window.destroy())).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
