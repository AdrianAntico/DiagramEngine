const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, modules, control] = process.argv.slice(2);
if (!control) throw Error("Use node studio/verify-dependencies.cjs ELECTRON EVIDENCE MODULES_JSON CONTROL_JSON");

(async () => {
  const {project, load, save, parseData} = await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  await mkdir(resolve(evidence), {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "studio-dependencies-"));
  const create = async (input, name) => {
    const filename = join(folder, name + ".destudio"), value = project(name);
    value.base = parseData(await readFile(input, "utf8"));
    await save(filename, value);
    return filename;
  };
  const modulesProject = await create(modules, "production-module-dependencies");
  const controlProject = await create(control, "typed-dependency-control");
  const app = await _electron.launch({executablePath:resolve(executable),
    args:[resolve(__dirname), "--studio-background", "--studio-project=" + modulesProject,
      "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    cwd:folder, timeout:15000, env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile")}});
  const watchdog = setTimeout(() => app.process().kill(), 65000);
  watchdog.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(9000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, path) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Verification window is visible");
      win.setContentSize(1280, 860);
      win.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[path]});
      dialog.showMessageBox = async () => ({response:1});
    }, controlProject);
    const capture = async filename => {
      const data = await app.evaluate(async ({BrowserWindow}) => {
        const win = BrowserWindow.getAllWindows()[0];
        if (win.isVisible()) throw Error("Verification window is visible");
        const image = await win.webContents.capturePage(undefined, {stayHidden:true});
        return image.isEmpty() ? null : image.toPNG().toString("base64");
      });
      assert.ok(data);
      await writeFile(join(folder, filename), Buffer.from(data, "base64"));
    };
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const inspect = () => page.$eval("#diagram", root => root.diagramEngine.Inspect());
    const select = (nodes, edges) => page.$eval("#diagram", (root, values) => root.diagramEngine.Select(...values), [nodes, edges]);
    const button = name => page.getByRole("button", {name, exact:true});
    const dialog = page.getByRole("dialog", {name:"Analyze dependencies"});
    const analysis = dialog.getByRole("button", {name:"Analyze selection"});
    function locate(type, label) {
      return dialog.getByRole("button", {name:"Locate " + type + " " + label, exact:true}).first();
    }

    const fileBefore = await readFile(modulesProject);
    const imports = (await inspect()).document.edges.map(edge => edge.id);
    assert.equal(imports.length, 84);
    await select([], imports);
    const before = await inspect();
    await button("Commands").press("Enter");
    await page.getByRole("combobox", {name:"Find an available command"}).fill("Analyze dependencies");
    await page.getByRole("combobox", {name:"Find an available command"}).press("Enter");
    await dialog.waitFor();
    await dialog.getByLabel("Arrow direction").selectOption("target");
    await analysis.press("Enter");
    await dialog.getByText("All selected connector endpoints are targets.", {exact:false}).waitFor();
    await dialog.getByText("Prerequisite-first order (38)", {exact:true}).waitFor();
    await dialog.getByLabel("Targets").selectOption({label:'runner.mjs ("module:studio:runner.mjs")'});
    await analysis.press("Enter");
    await dialog.getByText("Prerequisite paths (10)", {exact:true}).waitFor();
    await dialog.getByText("Downstream impact paths (2)", {exact:true}).waitFor();
    await dialog.getByText("Prerequisite-first order (11)", {exact:true}).waitFor();
    const node = 'bpmn.js ("module:js:bpmn.js")';
    await locate("node", node).press("Enter");
    await dialog.getByText("Located " + node, {exact:true}).waitFor();
    const selectedModule = await page.$eval("#dependency-view", root => root.diagramEngine.Inspect());
    assert.deepEqual(selectedModule.selection, {nodes:["module:js:bpmn.js"], edges:[]});
    await capture("module-evidence.png");
    await button("Close").press("Enter");
    assert.deepEqual(await inspect(), before);
    assert.deepEqual(await readFile(modulesProject), fileBefore);

    await button("Open project").press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.Inspect().document.nodes.length === 3);
    const typedFileBefore = await readFile(controlProject);
    await select([1], [1, "1", "publish"]);
    const typedBefore = await inspect();
    assert.ok(Object.is(typedBefore.document.nodes[0].metadata.values[0], -0));
    await button("Tools").click();
    await button("Analyze dependencies").press("Enter");
    await analysis.press("Enter");
    await dialog.getByText("Cycle witness steps (2)", {exact:true}).waitFor();
    await dialog.getByText("The required graph contains a cycle.", {exact:false}).waitFor();
    await locate("connector", 'Review (1)').press("Enter");
    await dialog.getByText("Located Review (1)", {exact:true}).waitFor();
    const selectedNumber = await page.$eval("#dependency-view", root => root.diagramEngine.Inspect().selection);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(620, 690));
    await locate("connector", 'Recheck ("1")').press("Enter");
    await dialog.getByText('Located Recheck ("1")', {exact:true}).waitFor();
    assert.ok(await dialog.locator(".source-review-body").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await page.locator("#dependency-preview").evaluate(el => {
      const preview = el.getBoundingClientRect(), scroll = el.closest(".source-review-body").getBoundingClientRect();
      return preview.top >= scroll.top - 1 && preview.bottom <= scroll.bottom + 1;
    }));
    const selectedString = await page.$eval("#dependency-view", root => root.diagramEngine.Inspect().selection);
    assert.deepEqual(selectedNumber, {nodes:[], edges:[1]});
    assert.deepEqual(selectedString, {nodes:[], edges:["1"]});
    await capture("typed-cycle.png");
    await button("Close").press("Enter");
    assert.deepEqual(await inspect(), typedBefore);
    assert.deepEqual(await readFile(controlProject), typedFileBefore);
    assert.ok(Object.is((await load(controlProject)).value.base.nodes[0].metadata.values[0], -0));

    await select([], ["association"]);
    await button("Tools").click();
    await button("Analyze dependencies").press("Enter");
    await dialog.getByRole("alert").getByText("Dependency connectors must have one arrow direction.", {exact:false}).waitFor();
    assert.equal(await analysis.isEnabled(), false);
    await button("Close").press("Enter");
    await select([1], []);
    await button("Tools").click();
    await button("Analyze dependencies").press("Enter");
    await analysis.press("Enter");
    await dialog.getByText("Prerequisite-first order (1)", {exact:true}).waitFor();
    await select(["1"], []);
    await dialog.getByRole("alert").getByText("The diagram or selection changed.", {exact:false}).waitFor();
    assert.equal(await analysis.isEnabled(), false);
    assert.equal(await dialog.getByText("Prerequisite-first order (1)", {exact:true}).count(), 0);
    await button("Close").press("Enter");
    assert.deepEqual(errors, []);

    const receipt = {folder, hiddenWindow:true, testWidth:[1280, 620],
      modules:{nodes:38, declared:84, required:11, prerequisites:10, impact:2, typedLocate:"module:js:bpmn.js"},
      nativeCycle:{typedConnectorLocate:[1,"1"], steps:2}, undirectedRefusal:true, independentTarget:true,
      staleSelectionInvalidated:true, exactSavedProject:true, preservedHistoryAndSelection:true};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2));
    console.log(JSON.stringify(receipt));
  } finally {
    try {
      await (await app.firstWindow()).evaluate(() => document.querySelector("dialog[open]")?.close()).catch(() => {});
      await app.close();
    } finally { clearTimeout(watchdog); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
