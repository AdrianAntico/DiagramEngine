const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, flowchart, dense, lowResolution] = process.argv.slice(2);
if (!dense) throw Error("Use node studio/verify-direct-reconstruction.cjs ELECTRON EVIDENCE FLOWCHART_PNG DENSE_PNG [LOW_RESOLUTION_PNG]");

(async () => {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "direct-"));
  const project = join(folder, "reconstruction.destudio");
  const [simple, complex] = await Promise.all([flowchart, dense].map(async path => (await readFile(path)).toString("base64")));
  const binary = resolve(executable);
  const checkout = existsSync(join(dirname(binary), "resources", "app")) ? [] : [resolve(__dirname)];
  async function launch(profile) {
    return _electron.launch({executablePath:binary, cwd:folder, timeout:15000,
      args:[...checkout, "--studio-background", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
      env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, profile)}});
  }
  async function close(app) {
    if (!app) return;
    await app.evaluate(({BrowserWindow}) => { for (const window of BrowserWindow.getAllWindows()) window.destroy(); }).catch(() => {});
    await app.close().catch(() => {});
  }
  let app = await launch("profile");
  const ceiling = setTimeout(() => app?.process().kill(), 100000);
  ceiling.unref();
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(45000);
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
    await page.evaluate(() => {
      const status = document.querySelector("#conversion-status");
      window.conversionPhases = new Set();
      new MutationObserver(records => {
        for (const record of records) {
          if (record.oldValue) window.conversionPhases.add(record.oldValue);
          if (status.dataset.phase) window.conversionPhases.add(status.dataset.phase);
        }
      }).observe(status,{attributes:true, attributeFilter:["data-phase"], attributeOldValue:true});
    });
    const started = Date.now();
    await button("Convert image").click();
    await page.getByRole("heading", {name:"Current reconstruction"}).waitFor();
    await page.locator(draft + " .react-flow__node").first().waitFor();
    const firstDraftTimeMs = Date.now() - started;
    await page.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.Inspect().mode === "author", draft);
    await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
    assert.ok(await page.evaluate(() => window.conversionPhases.has("initial")));
    assert.equal(await page.locator("#stop-conversion").isVisible(), false);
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
    const connection = page.locator(draft + " .react-flow__edge").first();
    await connection.waitFor();
    const edgePoint = await connection.locator(".react-flow__edge-path").evaluate(path => {
      const screen = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
      return {x:screen.x,y:screen.y};
    });
    await page.mouse.dblclick(edgePoint.x, edgePoint.y);
    const caption = page.getByRole("dialog", {name:"Edit edge label"});
    await caption.getByRole("textbox", {name:"Direct label"}).fill("Validated request");
    await caption.getByRole("button", {name:"Save label", exact:true}).click();
    await button("Use this diagram").click();
    await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent ||
      document.querySelector("#status").textContent.startsWith("Reconstruction applied."));
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    const applied = await doc(target);
    assert.equal(applied.nodes[0].label, "Collect and verify requests");
    assert.equal(applied.edges.filter(edge => edge.label === "Validated request").length, 1);
    assert.deepEqual(applied.edges.map(({id,source,target})=>({id,source,target})),
      reconstructed.edges.map(({id,source,target})=>({id,source,target})));
    assert.equal(await app.evaluate(() => globalThis.modalCalls), 0);
    await button("Undo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, original.id);
    assert.deepEqual(await doc(target), original);
    await button("Redo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, applied.id);
    await button("Save project").click();
    await page.getByText("Saved", {exact:true}).waitFor();
    assert.deepEqual(errors, []);
    await close(app);

    app = await launch("fresh-profile");
    const reopened = await app.firstWindow();
    reopened.setDefaultTimeout(45000);
    reopened.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow,dialog}, file) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible.");
      window.setContentSize(1400,920);
      window.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[file]});
    }, project);
    const freshButton = name => reopened.getByRole("button", {name, exact:true});
    const freshDoc = () => reopened.$eval(target, root => root.diagramEngine.Save());
    await reopened.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await reopened.evaluate(() => window.studio.onProject(event => { if (event.opened) window.reopenedDirect = true; }));
    await freshButton("Open project").click();
    await reopened.waitForFunction(() => window.reopenedDirect);
    assert.deepEqual(await freshDoc(), applied);
    assert.equal(JSON.parse((await reopened.evaluate(() => window.studio.state())).project).references[0].content, simple);
    const cdp = await reopened.context().newCDPSession(reopened);
    async function drop(path) {
      const drag = {x:500,y:320,data:{items:[],files:[resolve(path)],dragOperationsMask:1}};
      for (const type of ["dragEnter","dragOver","drop"]) await cdp.send("Input.dispatchDragEvent",{type,...drag});
      await reopened.getByText("Image added.",{exact:true}).waitFor();
    }

    await drop(flowchart);
    await reopened.evaluate(() => {
      const stop = document.querySelector("#stop-conversion");
      window.stoppedWithDraft = false;
      const observer = new MutationObserver(() => {
        if (stop.textContent !== "Stop and edit draft") return;
        observer.disconnect();
        window.stoppedWithDraft = true;
        stop.click();
      });
      observer.observe(stop,{childList:true,subtree:true});
    });
    await freshButton("Convert image").click();
    await reopened.getByRole("heading",{name:"Editable reconstruction"}).waitFor();
    assert.ok(await reopened.evaluate(() => window.stoppedWithDraft));
    await reopened.getByText(/Conversion stopped.*best available draft/).waitFor();
    assert.deepEqual(await freshDoc(), applied);
    await freshButton("Discard preview").click();

    await drop(dense);
    await reopened.waitForFunction(b64 => document.querySelector("#reference-preview img")?.src.endsWith(b64), complex);
    await freshButton("Convert image").click();
    await reopened.waitForFunction(() => document.querySelector("#conversion-error").textContent ||
      (!document.querySelector("#reconstruction-preview-panel").hidden &&
        document.querySelector("#reconstruction-preview-title").textContent === "Editable reconstruction"));
    const denseError = await reopened.locator("#conversion-error").textContent();
    let denseGraph = null;
    if (denseError) {
      assert.match(denseError, /current diagram/);
      assert.notEqual(process.env.DIAGRAMENGINE_EXPECT_DENSE_PARTIAL, "1");
    } else {
      await reopened.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
      const partial = await reopened.$eval(draft, root => root.diagramEngine.Save());
      denseGraph = {nodes:partial.nodes.length, edges:partial.edges.length};
      assert.ok(denseGraph.nodes > 0);
    }
    assert.equal(JSON.parse((await reopened.evaluate(() => window.studio.state())).project).references.length, 3);
    let restoredConnections = null;
    if (lowResolution) {
      if (denseGraph) await freshButton("Discard preview").click();
      await drop(lowResolution);
      await freshButton("Convert image").click();
      await reopened.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
      await reopened.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
      const recovered = await reopened.$eval(draft, root => root.diagramEngine.Save());
      const labelById = id => recovered.nodes.find(node => node.id === id).label;
      assert.deepEqual(recovered.nodes.map(node => node.label), labels);
      assert.deepEqual(recovered.edges.map(edge => [labelById(edge.source),labelById(edge.target),edge.EdgeParams.direction]),
        [[labels[0],labels[1],"directed"],[labels[1],labels[2],"directed"],[labels[1],labels[3],"directed"]]);
      assert.ok(recovered.edges.every(edge => edge.EdgeParams.source_port && edge.EdgeParams.target_port));
      restoredConnections = recovered.edges.length;
    }
    assert.deepEqual(await freshDoc(), applied);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible()), false);
    assert.deepEqual(errors, []);
    const result = {firstDraftTimeMs, draftTimeMs, nativeNodes:labels.length, directedEdges:reconstructed.edges.length,
      progress:true, stoppedWithDraft:true, osDropThroughChromium:true, editableNodeAndConnector:true,
      modalCalls:0, undoRedo:true, freshProcessReopen:true,
      denseInputFeedback:denseError || "Editable draft available", denseGraph, restoredConnections, hidden:true};
    await writeFile(join(folder, "result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({folder, ...result}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await close(app);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
