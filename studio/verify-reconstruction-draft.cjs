const assert = require("node:assert/strict");
const {selectFinding, openReconstructionTools} = require("./verify-review-navigation.cjs");
const {mkdir, mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, reference, input] = process.argv.slice(2);
if (!input) throw Error("Use node studio/verify-reconstruction-draft.cjs ELECTRON EVIDENCE REFERENCE_PNG PROPOSAL_JSON");

(async () => {
  const {load, effective, stringifyData} = await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "draft-"));
  const path = join(folder,"release.destudio"), paths = {reference:resolve(reference), input:resolve(input), path};
  const app = await _electron.launch({executablePath:resolve(executable),
    args:[resolve(__dirname), "--studio-background", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    cwd:folder, timeout:15000,
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const watchdog = setTimeout(() => app.process().kill(), 70000);
  watchdog.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(9000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Verification window is visible");
      win.setContentSize(1440, 920);
      win.webContents.setBackgroundThrottling(false);
      globalThis.draftConfirmation = 0;
      dialog.showOpenDialog = async (_, options) => {
        const filter = options.filters?.[0]?.name || "";
        return {canceled:false,filePaths:[/reconstruction proposal/i.test(filter) ? paths.input :
          /reference/i.test(filter) ? paths.reference : paths.path]};
      };
      dialog.showSaveDialog = async () => ({canceled:false,filePath:paths.path});
      dialog.showMessageBox = async (_, options) => ({response:
        options.buttons?.includes("Discard unsaved changes") ? 2 : globalThis.draftConfirmation});
    }, paths);
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const active = "#diagram", draft = "#reconstruction-preview-diagram";
    const inspect = selector => page.$eval(selector, root => root.diagramEngine.Inspect());
    const click = name => page.getByRole("button", {name, exact:true}).click();
    const label = doc => doc.nodes.find(node => node.id === 1).label;
    const editLabel = async value => {
      await page.locator(draft + " .react-flow__node").filter({hasText:"Verify digesl"}).dblclick();
      const modal = page.getByRole("dialog", {name:"Edit node label"});
      await modal.getByRole("textbox", {name:"Direct label"}).fill(value);
      await modal.getByRole("button", {name:"Save label",exact:true}).click();
    };
    const capture = async name => {
      const image = await app.evaluate(async ({BrowserWindow}) => {
        const win = BrowserWindow.getAllWindows()[0];
        if (win.isVisible()) throw Error("Verification window is visible");
        const bitmap = await win.webContents.capturePage(undefined, {stayHidden:true});
        return bitmap.isEmpty() ? null : bitmap.toPNG().toString("base64");
      });
      assert.ok(image);
      await writeFile(join(folder,name+".png"),Buffer.from(image,"base64"));
    };

    await page.locator('.tabs [data-mode="reference"]').click();
    await click("Add files");
    await page.locator("#reference-preview img").waitFor();
    const original = await inspect(active);
    await openReconstructionTools(page);
    await page.locator("#reconstruction-provider").selectOption("proposal");
    await click("Generate preview");
    await page.locator(draft + " .react-flow__node").filter({hasText:"Verify digesl"}).waitFor();
    const faithful = await inspect(draft);
    assert.equal(faithful.mode,"reader");
    assert.equal(faithful.document.nodes.find(node=>node.id==="1").label,"Digest manifest");
    await click("Edit preview");
    const draftEditor = await inspect(draft);
    assert.equal(draftEditor.mode,"author");
    assert.equal(draftEditor.engineId,faithful.engineId);
    await editLabel("Verify digest");
    await selectFinding(page, "labels", "Verify digest");
    await click("Resolve note for Verify digest");
    const edited = await inspect(draft);
    assert.equal(label(edited.document),"Verify digest");
    assert.equal(edited.document.nodes.find(node=>node.id===1).metadata.reconstructionUncertainty,undefined);
    assert.deepEqual(edited.document.edges,faithful.document.edges);
    assert.equal(edited.history.undo,2);
    assert.deepEqual((await inspect(active)).document,original.document);
    await page.locator("#reconstruction-preview-title").scrollIntoViewIfNeeded();
    await capture("editable-reconstruction-draft");

    // A cancel leaves both the project and the unadopted edits intact.
    await click("Apply preview");
    assert.deepEqual((await inspect(active)).document,original.document);
    await page.waitForFunction(()=>document.querySelector("#reconstruction-preview-diagram").diagramEngine?.Inspect().mode==="author");

    const mode = page.locator("#reconstruction-mode");
    await mode.selectOption("redesign");
    await page.getByRole("heading",{name:"Professional Redesign preview"}).waitFor();
    await page.waitForFunction(()=>document.querySelector("#reconstruction-preview-diagram").diagramEngine?.Inspect().mode==="author");
    const redesigned = await inspect(draft);
    assert.equal(label(redesigned.document),"Verify digesl");
    assert.notDeepEqual(redesigned.document.nodes.map(n=>n.NodeParams),faithful.document.nodes.map(n=>n.NodeParams));
    await editLabel("Temporary redesign label");
    await click("Reset preview edits");
    assert.equal(label((await inspect(draft)).document),"Verify digesl");
    await mode.selectOption("faithful");
    await page.getByRole("heading",{name:"Faithful Reconstruction preview"}).waitFor();
    assert.equal(label((await inspect(draft)).document),"Verify digest");
    await click("Finish editing");
    assert.equal((await inspect(draft)).mode,"reader");

    await app.evaluate(() => {globalThis.draftConfirmation=1;});
    await click("Apply preview");
    await page.waitForFunction(()=>document.querySelector("#status").textContent.startsWith("Reconstruction applied"));
    assert.equal(label((await inspect(active)).document),"Verify digest");
    const adopted = (await inspect(active)).document;
    assert.deepEqual(adopted.edges,faithful.document.edges);
    assert.deepEqual(adopted.ViewportParams,faithful.document.ViewportParams);
    await click("Undo project edit");
    await page.waitForFunction(()=>document.querySelector("#status").textContent==="Project edit undone.");
    assert.deepEqual((await inspect(active)).document,original.document);
    await click("Redo project edit");
    await page.waitForFunction(()=>document.querySelector("#status").textContent==="Project edit redone.");
    assert.deepEqual((await inspect(active)).document,adopted);
    await click("Save project");
    await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
    const recovered = await load(path);
    assert.deepEqual(effective(recovered.value),adopted);
    assert.equal(recovered.value.references.length,1);
    assert.ok(recovered.value.source.includes("Verify digest") && !recovered.value.source.includes("Verify digesl"));
    await writeFile(join(folder,"adopted.diagram.json"),stringifyData(adopted,2),"utf8");
    await writeFile(join(folder,"recovered-source.py"),recovered.value.source,"utf8");
    assert.deepEqual(errors,[]);
    await writeFile(join(folder,"receipt.json"),JSON.stringify({differingTypedIds:[1,"1"],anchors:adopted.edges.length,
      isolation:true,independentDrafts:true,cancel:true,reset:true,undoRedo:true,nativeSave:true,hidden:true},null,2));
    console.log(folder);
  } catch (error) {
    await writeFile(join(folder,"failure.txt"),error.stack,"utf8");
    console.error(error.message);
    throw error;
  } finally {
    await app.close().catch(()=>app.process().kill());
    clearTimeout(watchdog);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
