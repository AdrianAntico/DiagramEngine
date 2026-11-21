const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, input] = process.argv.slice(2);
if (!input) throw Error("Use node studio/verify-raster-endpoints.cjs ELECTRON EVIDENCE LUKS_PNG");
const source = resolve(input);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const referenceHash = "3dd644fe316a2caefc8b1b859abbd727dd3221a3d3d5498545c49ec5e33d7e18";

(async () => {
  assert.equal(digest(await readFile(source)), referenceHash);
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "raster-endpoints-"));
  const project = join(folder, "reference-review.destudio");
  const {effective, load} = await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  const app = await _electron.launch({
    executablePath:resolve(executable),
    args:[resolve(__dirname), "--studio-background", "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-smooth-scrolling"],
    cwd:folder, timeout:15000, env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile")},
  });
  const watchdog = setTimeout(() => app.process().kill(), 70000);
  watchdog.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow,dialog}, paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible");
      window.setContentSize(1440, 950);
      window.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[paths.source]});
      dialog.showSaveDialog = async () => ({canceled:false, filePath:paths.project});
      dialog.showMessageBox = async (_, options) => ({
        response: options.buttons.includes("Discard unsaved changes") ? 2 : 1,
      });
    }, {source, project});
    const button = name => page.getByRole("button", {name, exact:true});
    const draft = "#reconstruction-preview-diagram";
    const inspector = selector => page.$eval(selector, element => element.diagramEngine.Inspect());
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    const original = (await inspector("#diagram")).document;
    await page.locator('.tabs [data-mode="reference"]').click();
    const details = page.locator("#raster-connection-guide");
    assert.ok(await details.isHidden());
    await button("Add files").click();
    await page.waitForFunction(() => document.querySelector("#reference-preview img")?.naturalWidth === 960);
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Reconstruct from image", {exact:true}).click();
    await button("Generate preview").click();
    await page.waitForFunction(sel => document.querySelector(sel)?.diagramEngine?.Inspect().document.edges.length === 3, draft);
    assert.match(await page.locator("#reconstruction-edit-status").textContent(), /3 connections detected.*remaining links/);
    const prior = await inspector(draft);
    assert.equal(prior.mode, "reader");
    assert.deepEqual(prior.document.nodes.map(node => node.label), ["", "", "", ""]);
    assert.equal(await details.getAttribute("title"), "Reference SHA-256 " + referenceHash);
    await page.getByText("Confirm a connection on the reference", {exact:true}).press("Enter");
    const img = page.locator("#reference-preview img[data-pick-endpoint]");
    await img.waitFor();
    async function pick(x, y) {
      const point = await img.evaluate((image, {x,y}) => {
        const view = image.getBoundingClientRect();
        const scale = Math.min(view.width / image.naturalWidth, view.height / image.naturalHeight);
        return {x:(view.width - image.naturalWidth * scale) / 2 + x * scale,
          y:(view.height - image.naturalHeight * scale) / 2 + y * scale};
      }, {x,y});
      await img.click({position:point});
    }
    await pick(480, 540);
    assert.match(await page.locator("#raster-connection-status").textContent(), /No measured region/);
    const sourceRegion = page.getByRole("combobox", {name:"Source region"});
    const targetRegion = page.getByRole("combobox", {name:"Target region"});
    assert.equal(await sourceRegion.inputValue(), "");
    await pick(233, 518); // The visible center of the original numbered node 1.
    await pick(488, 238); // The visible center of the original numbered node 3.
    assert.equal(await sourceRegion.inputValue(), "3");
    assert.equal(await targetRegion.inputValue(), "2");
    const colors = await page.locator("canvas[data-raster-endpoints]").evaluate(canvas => {
      const ctx = canvas.getContext("2d");
      return [[143,428], [397,148]].map(([x,y]) => [...ctx.getImageData(x+2,y+2,1,1).data]);
    });
    assert.deepEqual(colors, [[9,85,131,255], [155,69,20,255]]);
    assert.deepEqual((await inspector(draft)).document, prior.document);

    const screenshot = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bytes = await app.evaluate(async ({BrowserWindow}) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Verification window is visible");
        return (await window.webContents.capturePage(undefined, {stayHidden:true})).toPNG().toString("base64");
      });
      await writeFile(join(folder,name+".png"), Buffer.from(bytes,"base64"));
    };
    await screenshot("reference-endpoints-selected");
    const editor = page.locator(draft), open = button("Review connection");
    const dialog = editor.getByRole("dialog", {name:"Create connection"});
    await open.click();
    await dialog.waitFor();
    const selected = async role => dialog.getByRole("combobox", {name:"Connection " + role, exact:true}).evaluate(
      element => element.selectedOptions[0].textContent);
    assert.match(await selected("source"), /string node-143-428/);
    assert.match(await selected("target"), /string node-397-148/);
    assert.equal((await inspector(draft)).engineId, prior.engineId);
    await screenshot("native-pending-confirmation");
    await dialog.getByRole("button", {name:"Cancel connection", exact:true}).press("Enter");
    await dialog.waitFor({state:"detached"});
    assert.deepEqual((await inspector(draft)).document.edges, prior.document.edges);
    assert.deepEqual((await inspector("#diagram")).document, original);

    await sourceRegion.press("End");
    await targetRegion.press("Home");
    await targetRegion.press("ArrowDown");
    await targetRegion.press("ArrowDown");
    await targetRegion.press("ArrowDown");
    assert.equal(await sourceRegion.inputValue(), "3");
    assert.equal(await targetRegion.inputValue(), "2");
    await open.press("Enter");
    await dialog.getByRole("button", {name:"Create connection", exact:true}).press("Enter");
    const after = (await inspector(draft)).document;
    assert.equal(after.edges.length, 4);
    assert.deepEqual(after.edges.slice(0,3), prior.document.edges);
    const [added] = after.edges.slice(3);
    assert.deepEqual([added.source, added.target, added.EdgeParams.direction],
      ["node-143-428", "node-397-148", "directed"]);
    await editor.getByRole("button", {name:"Undo", exact:true}).press("Enter");
    assert.deepEqual((await inspector(draft)).document.edges, prior.document.edges);
    await editor.getByRole("button", {name:"Redo", exact:true}).press("Enter");
    assert.deepEqual((await inspector(draft)).document.edges, after.edges);
    await button("Apply preview").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Reconstruction applied"));
    await button("Save project").click();
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    const saved = (await load(project)).value;
    assert.equal(digest(Buffer.from(saved.references[0].content,"base64")), referenceHash);
    assert.deepEqual(effective(saved).edges, after.edges);
    assert.ok(saved.source.includes(added.id));
    assert.ok(await details.isHidden());
    assert.deepEqual(errors, []);
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible())));
    const receipt = {referenceHash, automaticConnections:3, explicitlyConfirmed:[added.source,added.target],
      backgroundOnly:true, cancelPreservedDraft:true, stablySelectedNativeEndpoints:true, draftUndoRedo:true,
      keyboardAndPointer:true, savedSourceAndReference:true};
    await writeFile(join(folder,"receipt.json"), JSON.stringify(receipt,null,2));
    console.log(JSON.stringify({folder,...receipt}));
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    try { await app.close(); } finally { clearTimeout(watchdog); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
