const assert = require("node:assert/strict");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
const [portable, evidence, image, proposal, mode = "candidate"] = process.argv.slice(2);
if (!proposal || !["baseline","candidate"].includes(mode))
  throw Error("Use PORTABLE EVIDENCE IMAGE PROPOSAL [baseline|candidate]");

(async () => {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "image-workflow-" + mode + "-"));
  const savedOriginal = join(folder, "original.destudio");
  const savedDraft = join(folder, "converted.destudio");
  const app = await _electron.launch({executablePath: resolve(portable,"DiagramEngine Studio.exe"),
    args:["--studio-background","--disable-renderer-backgrounding"], cwd:folder, timeout:15000,
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const guard = setTimeout(() => app.process().kill(), 50000);
  guard.unref();
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Test must remain in the background");
      win.setContentSize(1320,820);
      win.webContents.setBackgroundThrottling(false);
      globalThis.testSave = [];
      let imports = 0;
      dialog.showOpenDialog = async (_, options) => {
        if (options.filters[0].name === "Reconstruction proposal") return {canceled:false,filePaths:[paths.proposal]};
        return ++imports === 1 ? {canceled:true,filePaths:[]} : {canceled:false,filePaths:[paths.image]};
      };
      dialog.showSaveDialog = async (_, options) => {
        globalThis.testSave.push(options.defaultPath);
        return {canceled:false,filePath:globalThis.testSave.length === 1 ? paths.savedOriginal : paths.savedDraft};
      };
      dialog.showMessageBox = async () => ({response:1});
    }, {proposal:resolve(proposal), image:resolve(image), savedOriginal, savedDraft});
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const button = name => page.getByRole("button", {name,exact:true});
    const modeNow = () => page.locator("#workspace").getAttribute("data-mode");
    const snapshot = selector => page.$eval(selector, root => root.diagramEngine.Save());
    const current = "#diagram", draft = "#reconstruction-preview-diagram";
    const original = await snapshot(current);
    async function runFileCommand(label) {
      await app.evaluate(({Menu}, label) => {
        const item = Menu.getApplicationMenu().items.find(item => item.label === "File").submenu.items.find(item => item.label === label);
        item.click();
      }, label);
    }
    await button("File").click();
    await button("Import reference").click();
    if (mode === "baseline") await page.waitForFunction(() => document.querySelector("#workspace").dataset.mode === "reference");
    else await page.getByText("Image selection cancelled.", {exact:true}).waitFor();
    const modeAfterCancelledImport = await modeNow();
    assert.equal(modeAfterCancelledImport, mode === "baseline" ? "reference" : "visual");

    const tab = page.locator('.tabs [data-mode="reference"]');
    assert.equal(await tab.textContent(), mode === "baseline" ? "Compare" : "Image");
    await tab.click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    await page.locator("#reference-advanced > summary").click();
    await page.locator("#reconstruction-tools > summary").click();
    await page.locator("#reconstruction-provider").selectOption("proposal");
    await button("Generate preview").click();
    await button("Apply preview").waitFor();
    await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
    const staged = await snapshot(draft);
    assert.notEqual(staged.id, original.id);

    if (mode === "candidate") {
      assert.ok(await page.getByText("Image draft", {exact:true}).isVisible());
      assert.ok(await button("Save project").isDisabled());
      assert.ok(await button("Export diagram").isDisabled());
      await runFileCommand("Save Project");
      await page.getByText("Apply the draft before saving or exporting it.", {exact:true}).waitFor();
      assert.deepEqual(await app.evaluate(() => globalThis.testSave), []);
      assert.equal(await page.evaluate(() => document.activeElement.id), "apply-reconstruction");
      await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).click();
      assert.ok(await button("Save project").isEnabled());
    }
    await button("Save project").click();
    await page.getByText("Saved", {exact:true}).waitFor();
    assert.equal(JSON.parse(await readFile(savedOriginal,"utf8")).base.id, original.id);
    const result = {modeAfterCancelledImport, originalId:original.id, draftId:staged.id,
      originalSavedFrom:mode === "baseline" ? "visible draft" : "Diagram workspace"};
    if (mode === "candidate") {
      await tab.click();
      assert.equal((await snapshot(draft)).id, staged.id);
      await button("Apply preview").click();
      await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, staged.id);
      assert.equal(await page.locator("#title").textContent(), staged.title);
      await runFileCommand("Save Project As…");
      await page.waitForFunction(() => document.querySelector("#path").textContent === "converted.destudio");
      assert.equal(JSON.parse(await readFile(savedDraft,"utf8")).base.id, staged.id);
      Object.assign(result,{draftSurvivedOriginalSave:true, afterApplySaved:true, nativeTitle:staged.title});
    }
    result.saveSuggestions = await app.evaluate(() => globalThis.testSave);
    if (mode === "candidate") assert.deepEqual(result.saveSuggestions, [original.title + ".destudio", "original.destudio"]);
    assert.deepEqual(errors,[]);
    await writeFile(join(folder,"result.json"), JSON.stringify(result,null,2));
    console.log(JSON.stringify({folder,...result}));
  } finally {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(win => win.destroy())).catch(() => {});
    await app.close().catch(() => {});
    clearTimeout(guard);
  }
})().catch(error => {console.error(error); process.exitCode=1;});
