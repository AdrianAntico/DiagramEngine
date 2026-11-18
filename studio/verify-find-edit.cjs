const assert = require("node:assert/strict");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, fixture, mode] = process.argv.slice(2);
if (!release || !evidence || !fixture || !["baseline", "candidate"].includes(mode)) {
  throw Error("Use PORTABLE EVIDENCE NATIVE_FIXTURE baseline|candidate");
}

async function session(folder, profile, openPath, savePaths, work) {
  const app = await _electron.launch({
    executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background"],
    cwd: folder,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, profile)},
    timeout: 15000,
  });
  const watchdog = setTimeout(() => app.process().kill(), 45000);
  watchdog.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const hidden = () => app.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().every(window => !window.isVisible()));
    assert.ok(await hidden());
    await app.evaluate(({BrowserWindow, dialog}, files) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1280, 900);
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[files.openPath]});
      dialog.showSaveDialog = async () => {
        const filePath = files.savePaths.shift();
        return {canceled: !filePath, filePath};
      };
      dialog.showMessageBox = async () => ({response:0});
    }, {openPath, savePaths});
    await page.evaluate(() => { window.confirm = () => true; });
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    const result = await work(page);
    assert.ok(await hidden());
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await app.evaluate(({BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close().catch(() => {});
    clearTimeout(watchdog);
  }
}

const button = (page, name) => page.getByRole("button", {name, exact:true});
const inspect = page => page.evaluate(() => document.querySelector("#diagram").diagramEngine.Inspect());
const withoutView = ({ViewportParams, ...diagram}) => diagram;
async function settle(page) {
  await page.waitForFunction(() => document.querySelector("[data-canvas-state=complete][data-route-state=settled]"));
}

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), mode + "-"));
  const project = join(folder, "revised.destudio"), output = join(folder, "revised.svg");
  const original = JSON.parse(await readFile(fixture, "utf8"));
  const byEndpoint = process.env.DIAGRAMENGINE_FIND_BY_ENDPOINT === "1";
  const navigateMatches = process.env.DIAGRAMENGINE_FIND_NAVIGATION === "1";
  const nestedScope = process.env.DIAGRAMENGINE_FIND_NESTED === "1";
  const edits = nestedScope ? [
    {query:"node number 0", field:"nodes", id:0, label:"Approved intake"},
    {query:"node number 1", field:"nodes", id:1, label:"Qualified validation"},
    {query:"edge Approved intake", field:"edges", id:"relationship-0", label:"Qualified transfer"},
  ] : [
    {query:"node number 1", field:"nodes", id:1, label:"Approved source"},
    {query:"node string 1", field:"nodes", id:"1", label:"Qualified target"},
    {query:byEndpoint?"edge Approved source":"edge string transfer", field:"edges", id:"transfer", label:"Qualified transfer"},
  ];
  const first = await session(folder, "author", resolve(fixture), [project], async page => {
    await button(page, "File").click();
    await page.getByRole("button", {name:/Import diagram as new project/}).click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, original.id);
    await settle(page);
    const before = await inspect(page);
    await page.evaluate(() => { window.challengeFlow = document.querySelector("#diagram").diagramEngine.flow; });
    assert.deepEqual(withoutView(before.document), withoutView(original));
    const canvas = page.locator("#diagram").getByRole("region", {name:"Diagram canvas"});
    const search = page.getByRole("searchbox", {name:"Find diagram content"});
    const inspector = page.getByRole("complementary", {name:"Diagram inspector"});
    const field = inspector.getByRole("textbox", {name:"Label", exact:true});
    const actions = [];
    const lookupDelays = [];

    if (mode === "candidate") {
      await canvas.press("Control+f");
      await search.fill("1");
      assert.ok(await page.locator("button[data-find-result]").count() > 1);
      await search.press("Control+Enter");
      assert.ok(await search.and(page.locator(":focus")).count());
      assert.deepEqual((await inspect(page)).selection, before.selection);
      if (navigateMatches) {
        const results=page.locator("button[data-find-result]:enabled");
        await search.press("ArrowDown");
        await results.nth(0).and(page.locator(":focus")).waitFor();
        await page.keyboard.press("ArrowDown");
        await results.nth(1).and(page.locator(":focus")).waitFor();
        await page.keyboard.press("ArrowUp");
        await results.nth(0).and(page.locator(":focus")).waitFor();
        await page.keyboard.press("Escape");
        await search.and(page.locator(":focus")).waitFor();
        assert.deepEqual((await inspect(page)).selection,before.selection);
      }
    }
    if (nestedScope) {
      const results=page.locator("button[data-find-result]");
      await canvas.press("Control+f");
      await search.fill("Preparation");
      await button(page, "Find inside Preparation").press("Enter");
      await page.getByText("Within Preparation",{exact:true}).waitFor();
      await search.fill("edge Queued task");
      assert.equal(await results.count(),0);
      await search.fill("Validation boundary");
      await button(page, "Find inside Validation boundary").press("Enter");
      await page.getByText("Within Validation boundary",{exact:true}).waitFor();
      await search.fill("node number 2");
      assert.equal(await results.count(),0);
      await button(page,"Search parent group").press("Enter");
      await search.fill("node number 2");
      assert.equal(await results.count(),1);
      await search.fill("Validation boundary");
      await button(page, "Find inside Validation boundary").press("Enter");
      assert.deepEqual(await inspect(page),before);
    }
    for (const [index, edit] of edits.entries()) {
      await canvas.press("Control+f");
      await search.fill(edit.query);
      if((byEndpoint||nestedScope)&&index===2){
        assert.equal(await page.locator("button[data-find-result]").count(),1);
        assert.match(await page.locator("button[data-find-result]").innerText(),nestedScope?/Prepared payload/:/Approved source.*Qualified target/);
      }
      actions.push("Open Find", "Enter typed query");
      const start = performance.now();
      const state = await inspect(page);
      if (mode === "candidate") {
        if (index === 0) await search.press("Control+Enter");
        else if (index === 1) await button(page, nestedScope?"Edit properties for Validate":"Edit properties for Target").click();
        else {
          await search.press("ArrowDown");
          actions.push("Focus matching result");
          await page.keyboard.press("Control+Enter");
        }
        actions.push("Edit properties from Find");
      } else {
        if (index === 2) {
          await search.press("ArrowDown");
          actions.push("Focus matching result");
          await page.keyboard.press("Enter");
        } else await search.press("Enter");
        actions.push("Select match");
        await page.keyboard.press("Control+Alt+p");
        actions.push("Open Properties");
      }
      await field.and(page.locator(":focus")).waitFor();
      lookupDelays.push(performance.now() - start);
      const selected = await inspect(page);
      assert.deepEqual(selected.selection[edit.field], [edit.id]);
      assert.deepEqual(withoutView(selected.document), withoutView(state.document));
      assert.deepEqual(selected.history, state.history);
      if (mode === "candidate") assert.deepEqual(selected.viewport, state.viewport);
      await field.fill(edit.label);
      await field.press("Control+Enter");
      actions.push("Edit label", "Apply properties");
      await page.waitForFunction(edit => document.querySelector("#diagram").diagramEngine.Save()[edit.field]
        .some(object => object.id === edit.id && object.label === edit.label), edit);
    }
    const revised = (await inspect(page)).document;
    const expected = structuredClone(original);
    for (const edit of edits) expected[edit.field].find(item => item.id === edit.id).label = edit.label;
    assert.deepEqual(withoutView(revised), withoutView(expected));
    await button(page, "Undo project edit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().edges[0].label !== "Qualified transfer");
    await button(page, "Redo project edit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().edges[0].label === "Qualified transfer");
    const afterRedo = await inspect(page);
    const night = page.locator("#theme");
    const appearance = await night.getAttribute("aria-pressed");
    await night.click();
    assert.notEqual(await night.getAttribute("aria-pressed"), appearance);
    assert.deepEqual((await inspect(page)).document, afterRedo.document);
    assert.ok(await page.evaluate(() => document.querySelector("#diagram").diagramEngine.flow === window.challengeFlow));
    await button(page, "Save project").click();
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    return {saved:(await inspect(page)).document, actions, lookupDelays};
  });

  await session(folder, "reopen", project, [output], async page => {
    await page.evaluate(() => window.studio.onProject(() => { window.challengeOpened = true; }));
    await button(page, "Open project").click();
    await page.waitForFunction(() => window.challengeOpened);
    assert.deepEqual((await inspect(page)).document, first.saved);
    await button(page, "Export diagram").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported.");
    const svg = await readFile(output, "utf8");
    assert.match(svg, /^<svg /);
    assert.match(svg, /Qualified transfer/);
  });
  const receipt = {
    mode, folder, inspectionEditActions:first.actions.length, actions:first.actions,
    lookupDelaysMs:first.lookupDelays, actualHiddenElectron:true, typedIdentitiesPreserved:true,
    geometryAndMetadataExact:true, undoRedo:true, nightModeIndependent:true, freshProcessReopen:true,
    retainedEditor:true, svgExport:true, ambiguousShortcutRefusal:mode === "candidate", byEndpoint, navigateMatches, nestedScope,
  };
  await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt,null,2));
  console.log(JSON.stringify(receipt));
})().catch(error => { console.error(error); process.exitCode = 1; });
