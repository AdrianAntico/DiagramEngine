const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, flowchart, dense] = process.argv.slice(2);
if (!dense) throw Error("Use node studio/verify-direct-reconstruction.cjs ELECTRON EVIDENCE FLOWCHART_PNG DENSE_PNG");

(async () => {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "direct-"));
  const project = join(folder, "reconstruction.destudio");
  const [simple, complex] = await Promise.all([flowchart, dense].map(async path => (await readFile(path)).toString("base64")));
  const binary = resolve(executable);
  const checkout = existsSync(join(dirname(binary), "resources", "app")) ? [] : [resolve(__dirname)];
  const app = await _electron.launch({executablePath:binary, cwd:folder, timeout:15000,
    args:[...checkout, "--studio-background", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), 60000);
  ceiling.unref();
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await app.evaluate(({BrowserWindow, clipboard, dialog}, paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible.");
      window.setContentSize(1400, 920);
      window.webContents.setBackgroundThrottling(false);
      globalThis.imageFixture = null;
      globalThis.clipboardReads = 0;
      globalThis.modalCalls = 0;
      clipboard.read = async () => {
        globalThis.clipboardReads++;
        return globalThis.imageFixture ? [{types:["image/png"],
          getType:async type => new Blob([Buffer.from(globalThis.imageFixture, "base64")], {type})}] : [];
      };
      dialog.showMessageBox = async () => { globalThis.modalCalls++; return {response:0}; };
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[paths.project]});
      dialog.showSaveDialog = async () => ({canceled:false, filePath:paths.project});
    }, {project});
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const button = name => page.getByRole("button", {name, exact:true});
    const doc = id => page.$eval(id, root => root.diagramEngine.Save());
    const summary = async () => JSON.parse((await page.evaluate(() => window.studio.state())).project);
    const draft = "#reconstruction-preview-diagram";
    const target = "#diagram";

    await button("Compare").click();
    await button("Paste image").click();
    await page.getByText("Copy an image to the clipboard, then choose Paste image.").waitFor();
    await button("Diagram").click();
    await app.evaluate((_, data) => { globalThis.imageFixture = data; }, simple);
    await button("Diagram").focus();
    await page.keyboard.press("Control+v");
    await page.getByText("Image pasted.", {exact:true}).waitFor();
    await page.locator("#reference-preview img").waitFor();
    assert.equal((await summary()).references[0].content, simple);
    assert.equal(await page.locator("#reference-handoff").getAttribute("open"), null);
    await page.waitForFunction(() => document.activeElement.id === "convert-image");

    const original = await doc(target);
    const started = Date.now();
    await button("Convert image").click();
    await page.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.Inspect().mode === "author", draft);
    await button("Use this diagram").waitFor();
    const draftTimeMs = Date.now() - started;
    const reconstructed = await doc(draft);
    const labels = ["Collect requests", "Validate records", "Publish queue", "Review rejects"];
    assert.deepEqual(reconstructed.nodes.map(node => node.label), labels);
    const byId = id => reconstructed.nodes.find(node => node.id === id).label;
    assert.deepEqual(reconstructed.edges.map(edge => [byId(edge.source), byId(edge.target), edge.EdgeParams.direction]),
      [[labels[0], labels[1], "directed"], [labels[1], labels[2], "directed"], [labels[1], labels[3], "directed"]]);
    assert.deepEqual(await doc(target), original);

    await page.locator(draft + " .react-flow__node").filter({hasText:labels[0]}).dblclick();
    const editor = page.getByRole("dialog", {name:"Edit node label"});
    await editor.getByRole("textbox", {name:"Direct label"}).fill("Collect and verify requests");
    await editor.getByRole("button", {name:"Save label", exact:true}).click();
    await button("Use this diagram").click();
    await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent ||
      document.querySelector("#status").textContent.startsWith("Reconstruction applied."));
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    const applied = await doc(target);
    assert.equal(applied.nodes[0].label, "Collect and verify requests");
    assert.deepEqual(applied.edges, reconstructed.edges);
    assert.equal(await app.evaluate(() => globalThis.modalCalls), 0);
    await button("Undo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, original.id);
    assert.deepEqual(await doc(target), original);
    await button("Redo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, applied.id);
    await button("Save project").click();
    await page.getByText("Saved", {exact:true}).waitFor();
    await page.evaluate(() => window.studio.onProject(event => { if (event.opened) window.reopenedDirect = true; }));
    await button("Open project").click();
    await page.waitForFunction(() => window.reopenedDirect);
    assert.deepEqual(await doc(target), applied);
    assert.equal((await summary()).references[0].content, simple);

    await app.evaluate((_, data) => { globalThis.imageFixture = data; }, complex);
    await button("Compare").click();
    await button("Paste image").click();
    await page.waitForFunction(b64 => document.querySelector("#reference-preview img")?.src.endsWith(b64), complex);
    await button("Convert image").click();
    await page.locator("#conversion-error").filter({hasText:/Offline interpretation needs/}).waitFor();
    assert.match(await page.locator("#conversion-error").textContent(), /current diagram/);
    assert.equal((await summary()).references.length, 2);
    assert.deepEqual(await doc(target), applied);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible()), false);
    assert.deepEqual(errors, []);
    const result = {draftTimeMs, nativeNodes:labels.length, directedEdges:reconstructed.edges.length,
      usesNativeEditing:true, modalCalls:0, undoRedo:true, saveReopen:true,
      denseInputFeedback:await page.locator("#conversion-error").textContent(), hidden:true};
    await writeFile(join(folder, "result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({folder, ...result}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => { for (const window of BrowserWindow.getAllWindows()) window.destroy(); }).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
