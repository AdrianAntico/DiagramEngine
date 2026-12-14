const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {unzipSync} = require("fflate");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, source, groupCount] = process.argv.slice(2);
const expectedGroups = Number(groupCount);
if (!source || !Number.isSafeInteger(expectedGroups) || expectedGroups < 1)
  throw Error("Use ELECTRON EVIDENCE SOURCE_PNG EXPECTED_FINAL_GROUPS");

async function verify() {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "live-structural-"));
  const binary = resolve(executable);
  const args = existsSync(join(dirname(binary), "resources", "app")) ? [] : [resolve(__dirname)];
  const files = {project:join(folder, "reviewed.destudio"), svg:join(folder, "reviewed.svg"),
    deck:join(folder, "reviewed.pptx")};
  const content = (await readFile(source)).toString("base64");
  let app;
  const deadline = setTimeout(() => app?.process().kill(), 100000);
  deadline.unref();
  async function close() {
    if (!app) return;
    await app.evaluate(({BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close().catch(() => {});
  }
  async function launch(profile) {
    app = await _electron.launch({executablePath:binary, cwd:folder, timeout:15000,
      args:[...args, "--studio-background", "--disable-renderer-backgrounding"],
      env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, profile)}});
    await app.evaluate(({BrowserWindow, clipboard, dialog}, test) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("The verification app must stay hidden.");
      window.setContentSize(1400, 920);
      window.webContents.setBackgroundThrottling(false);
      clipboard.read = async () => [{types:["image/png"],
        getType:async type => new Blob([Buffer.from(test.content, "base64")], {type})}];
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[test.files.project]});
      let exportChoice = 0;
      dialog.showSaveDialog = async (_, options) => ({canceled:false, filePath:options.defaultPath === "diagram.json"
        ? [test.files.svg, test.files.deck][exportChoice++] : test.files.project});
      globalThis.checkedDialogs = [];
      dialog.showMessageBox = async (_, options) => {
        globalThis.checkedDialogs.push(options.message);
        return {response:options.buttons.indexOf("One editable slide")};
      };
    }, {content, files});
    const page = await app.firstWindow();
    page.setDefaultTimeout(40000);
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    return page;
  }
  async function capture(name) {
    const bytes = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("The verification app must stay hidden.");
      return (await window.webContents.capturePage(undefined, {stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder, name + ".png"), Buffer.from(bytes, "base64"));
  }
  const target = "#diagram", draft = "#reconstruction-preview-diagram";
  const groups = diagram => diagram.nodes.filter(node => node.NodeParams.shape === "group");
  const read = (page, selector) => page.$eval(selector, root => root.diagramEngine.Inspect());
  const button = (page, name) => page.getByRole("button", {name, exact:true});
  const compare = ({ViewportParams, ...diagram}) => diagram;
  const editedLabel = "Source label reviewed in Studio";
  const frame = id => (typeof id === "number" ? "n-" : "s-") +
    String(id).split("").map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("");

  try {
    const page = await launch("first");
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const original = (await read(page, target)).document;
    await button(page, "Diagram").focus();
    await page.keyboard.press("Control+v");
    await page.getByText("Image pasted.", {exact:true}).waitFor();
    await page.evaluate(selector => {
      const scope = document.querySelector(selector);
      window.liveRefinementEvents = [];
      scope.addEventListener("diagramengine:change", ({detail}) => {
        window.liveRefinementEvents.push({reason:detail.reason,
          groups:scope.diagramEngine.Save().nodes.filter(node => node.NodeParams.shape === "group").length});
      });
    }, draft);
    const started = Date.now();
    await button(page, "Convert image").click();
    await page.getByRole("heading", {name:"Current reconstruction"}).waitFor();
    await page.waitForFunction(selector => {
      const api = document.querySelector(selector).diagramEngine;
      return api?.Inspect().mode === "author" && api.flow?.viewportInitialized;
    }, draft);
    const early = await read(page, draft);
    const firstDraftMs = Date.now() - started;
    const leaf = early.document.nodes.find(node => node.NodeParams.shape !== "group");
    assert.ok(groups(early.document).length < expectedGroups && leaf);
    await capture("01-initial-draft");
    await page.locator(draft + ' .react-flow__node[data-id="' + frame(leaf.id) + '"]').dblclick();
    const editor = page.getByRole("dialog", {name:"Edit node label"});
    await editor.getByRole("textbox", {name:"Direct label"}).fill(editedLabel);
    await editor.getByRole("button", {name:"Save label",exact:true}).click();
    await editor.waitFor({state:"hidden"});
    assert.equal(await page.locator("#reconstruction-preview-title").textContent(), "Current reconstruction");
    await page.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
    await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
    const refinedMs = Date.now() - started;
    const refined = await read(page, draft);
    assert.equal(refined.engineId, early.engineId);
    assert.equal(groups(refined.document).length, expectedGroups);
    assert.ok(early.document.nodes.every(node => refined.document.nodes.some(retained => retained.id === node.id)));
    assert.equal(refined.document.nodes.find(node => node.id === leaf.id).label, editedLabel);
    const events = await page.evaluate(() => window.liveRefinementEvents);
    const structural = events.findIndex(row => row.reason === "refine reconstruction" && row.groups === expectedGroups);
    assert.ok(structural > 0 && events.slice(0, structural).some(row => row.reason === "edit label"), JSON.stringify(events));
    assert.deepEqual(refined.history, {undo:1, redo:0});
    await button(page, "Undo draft edit").click();
    const undoneDraft = await read(page, draft);
    assert.equal(undoneDraft.document.nodes.find(node => node.id === leaf.id).label, leaf.label);
    assert.deepEqual(groups(undoneDraft.document), groups(refined.document));
    await button(page, "Redo draft edit").click();
    assert.deepEqual(compare((await read(page, draft)).document), compare(refined.document));
    await page.locator(draft).getByRole("button", {name:"Fit",exact:true}).click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await capture("02-refined-with-manual-edit");

    await button(page, "Use this diagram").click();
    await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent ||
      document.querySelector("#status").textContent.startsWith("Reconstruction applied."));
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    const openId = id => page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, id);
    await openId(refined.document.id);
    const applied = (await read(page, target)).document;
    assert.deepEqual(compare(applied), compare(refined.document));
    assert.deepEqual(await app.evaluate(() => globalThis.checkedDialogs), []);
    await button(page, "Undo project edit").click();
    await openId(original.id);
    assert.deepEqual(compare((await read(page, target)).document), compare(original));
    await button(page, "Redo project edit").click();
    await openId(applied.id);
    assert.deepEqual(compare((await read(page, target)).document), compare(applied));
    await button(page, "Save project").click();
    await page.getByText("Saved", {exact:true}).waitFor();
    await button(page, "Export diagram").click();
    await page.getByText("Diagram exported.", {exact:true}).waitFor();
    const svgLabel = await page.evaluate(({svg, id}) => {
      const output = new DOMParser().parseFromString(svg, "image/svg+xml");
      const object = [...output.querySelectorAll("[data-node-id]")]
        .find(node => node.dataset.nodeId === JSON.stringify(id));
      return [...object.querySelectorAll("tspan")].map(line => line.textContent).join(" ");
    }, {svg:await readFile(files.svg, "utf8"), id:leaf.id});
    assert.equal(svgLabel, editedLabel);
    await button(page, "Export diagram").click();
    await page.locator('#slide-choice[open] button[value="single"]').click();
    await page.getByText("Preparing editable PowerPoint ...", {exact:true}).waitFor();
    await page.getByText("Diagram exported.", {exact:true}).waitFor();
    const deck = unzipSync(await readFile(files.deck));
    const slide = Buffer.from(deck["ppt/slides/slide1.xml"]).toString("utf8");
    const deckLabels = await page.evaluate(xml => {
      const slide = new DOMParser().parseFromString(xml, "application/xml");
      const drawingNamespace = "http://schemas.openxmlformats.org/drawingml/2006/main";
      return [...slide.getElementsByTagNameNS(drawingNamespace, "t")].map(node => node.textContent);
    }, slide);
    assert.ok(deckLabels.includes(editedLabel));
    assert.equal([...slide.matchAll(/<p:grpSp>/g)].length, expectedGroups);
    assert.equal([...slide.matchAll(/<p:cxnSp>/g)].length, applied.edges.length);
    assert.equal([...slide.matchAll(/<a:stCxn\b/g)].length, applied.edges.length);
    assert.equal([...slide.matchAll(/<a:endCxn\b/g)].length, applied.edges.length);
    assert.ok(deck["customXml/item1.xml"]);
    assert.deepEqual(errors, []);
    await close();
    const reopened = await launch("fresh");
    await reopened.evaluate(() => window.studio.onProject(event => { if (event.opened) window.testReopened = true; }));
    await button(reopened, "Open project").click();
    await reopened.waitForFunction(() => window.testReopened);
    assert.deepEqual(compare((await read(reopened, target)).document), compare(applied));
    const receipt = {folder, firstDraftMs, refinedMs, initialGroups:groups(early.document).length,
      finalGroups:expectedGroups, userEditedId:leaf.id, retainedIds:early.document.nodes.map(node => node.id),
      sameMountedEditor:true, bothUndoRedoPaths:true, freshProcessReopen:true,
      nativePptxGroups:expectedGroups, nativePptxConnectors:applied.edges.length, events, exports:files};
    await writeFile(join(folder, "result.json"), JSON.stringify(receipt, null, 2));
    console.log(JSON.stringify(receipt));
  } finally {
    await close();
    clearTimeout(deadline);
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
