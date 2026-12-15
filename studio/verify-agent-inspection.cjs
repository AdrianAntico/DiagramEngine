const assert = require("node:assert/strict");
const {mkdir, mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence] = process.argv.slice(2);
if (!executable || !evidence) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY");
const format = "diagramengine-prepared-topology-v1";

async function verify() {
  const {recoveryRegions} = await import("../tests/fixtures/prepared-recovery-regions.mjs");
  const topology = recoveryRegions(100, format);
  const label = topology.nodes.at(-1)[0];
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "agent-draft-reader-"));
  const app = await _electron.launch({
    executablePath:resolve(executable), cwd:folder, timeout:15000,
    args:["--studio-background", "--disable-renderer-backgrounding"],
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile"),
      AWGENAI_LOCAL_BASE_URL:"http://127.0.0.1:1", AWGENAI_LM_STUDIO_BASE_URL:""},
  });
  const watchdog = setTimeout(() => app.process().kill(), 90000);
  watchdog.unref();
  try {
    await app.evaluate(({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      window.setContentSize(1280, 840);
      window.webContents.setBackgroundThrottling(false);
      window.webContents.beginFrameSubscription(true,()=>{});
    });
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const button = name => page.getByRole("button", {name, exact:true});
    const native = () => page.$eval("#diagram", root => root.diagramEngine.Save());
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    // Startup can already show a blank canvas. Wait for the new project itself.
    await page.evaluate(() => {
      window.studio.onProject(state => { if (state.opened) window.blankOpened = true; });
    });
    await button("New blank project").press("Enter");
    await page.waitForFunction(() => window.blankOpened);
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().nodes.length);
    const before = await native();
    const beforeRevision = await page.$eval("#diagram", root => root.diagramEngine.Inspect().revision);
    await button("Assistant").press("Enter");
    await page.locator("#operator-request").fill(JSON.stringify(topology));
    await button("Run agent").press("Enter");
    const inspect = button("Inspect draft");
    await inspect.waitFor({timeout:35000}).catch(async error => {
      console.error(await page.textContent("#operator-status"), errors);
      throw error;
    });
    await inspect.press("Enter");
    const dialog = page.getByRole("dialog", {name:"Inspect Assistant draft"});
    const view = dialog.locator("#agent-draft-view");
    await dialog.waitFor();
    await page.waitForFunction(() => document.querySelector("#agent-draft-view").diagramEngine?.flow?.viewportInitialized);
    const prepared = await view.evaluate(root => root.diagramEngine.Save());
    assert.equal(prepared.nodes.length, 100);
    assert.equal(prepared.edges.length, topology.connections.length);
    assert.equal(prepared.EditorParams.editable, false);
    assert.equal(await view.locator(".de-app").getAttribute("data-mode"), "reader");
    assert.equal(await dialog.getByRole("button", {name:"Add node", exact:true}).count(), 0);
    assert.equal(await dialog.getByRole("button", {name:"Print / PDF", exact:true}).count(), 0);
    await dialog.getByRole("button", {name:"Fit", exact:true}).press("Enter");
    await page.waitForFunction(() => document.querySelector("#agent-draft-view").diagramEngine.flow.getViewport().zoom < .5);
    const fitZoom = await view.evaluate(root => root.diagramEngine.flow.getViewport().zoom);
    await dialog.locator("#agent-draft-heading").press("Control+f");
    const search = dialog.getByRole("searchbox", {name:"Find diagram content"});
    await search.waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Find diagram content");
    await search.fill(label);
    const selected = prepared.nodes.find(node => node.label === label);
    await dialog.getByRole("button", {name:label, exact:true}).press("Enter");
    await page.waitForFunction(id => document.querySelector("#agent-draft-view")?.diagramEngine?.Inspect().selection
      .nodes.includes(id), selected.id);
    await page.waitForFunction(zoom => document.querySelector("#agent-draft-view")?.diagramEngine?.flow
      .getViewport().zoom > zoom, fitZoom);
    const focusZoom = await view.evaluate(root => root.diagramEngine.flow.getViewport().zoom);
    assert.equal(await search.inputValue(), label);
    await page.waitForFunction(() => document.querySelector("#agent-draft-view .react-flow__node.selected") !== null);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const selectedLabel = await view.locator(".react-flow__node.selected").first().textContent();
    assert.ok(selectedLabel.includes(label));
    const capture = app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      const image = await window.webContents.capturePage(undefined, {stayHidden:true, stayAwake:false});
      return image.toPNG().toString("base64");
    }).then(async image => {
      if (!image) throw Error("Hidden compositor returned no image.");
      await writeFile(join(folder, "focused-assistant-draft.png"), Buffer.from(image, "base64"));
      return "captured";
    }).catch(error => "unavailable: " + error.message);
    const canvas = view.getByRole("region", {name:"Diagram canvas", exact:true});
    await canvas.press("F2");
    assert.equal(await dialog.getByRole("textbox", {name:"Direct label"}).count(), 0);
    await canvas.press("Delete");
    assert.deepEqual(await view.evaluate(root => root.diagramEngine.Save()), prepared);
    assert.deepEqual(await native(), before);
    assert.equal(await page.$eval("#diagram", root => root.diagramEngine.Inspect().revision), beforeRevision);
    // Update is a host operation. Deliberately change the detached viewer to
    // prove that Apply reads from the authoritative checked draft in main.
    const scratchTitle = await view.evaluate(root => {
      root.diagramEngine.Update({title:"Local inspection copy"});
      return root.diagramEngine.Save().title;
    });
    assert.equal(scratchTitle, "Local inspection copy");
    assert.deepEqual(await native(), before);
    await dialog.getByRole("button", {name:"Close draft"}).press("Enter");
    await dialog.waitFor({state:"hidden"});
    await page.waitForFunction(() => !document.querySelector("#agent-draft-view").diagramEngine &&
      document.activeElement?.id === "agent-inspect");
    await button("Apply edits").press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length === 100);
    const applied = await native();
    prepared.EditorParams.editable = true;
    assert.deepEqual(applied, prepared);
    await button("Undo project edit").press("Enter");
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().nodes.length);
    assert.deepEqual(await native(), before);

    // Compile a small native project with a hidden layer, then stage an
    // explicit scoped rename through the ordinary Assistant controls.
    const request = page.locator("#operator-request");
    await request.fill(JSON.stringify({
      format, nodes:["Inspect", "Release", "Hidden alarm"], connections:[[1,2],[1,3]],
    }));
    await button("Run agent").press("Enter");
    await inspect.waitFor({timeout:35000});
    await button("Apply edits").press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length === 3);
    const simple = await native();
    await page.$eval("#diagram", root => {
      const api = root.diagramEngine, diagram = api.Save();
      const nodes = diagram.nodes.map(node => node.label === "Hidden alarm"
        ? {...node, metadata:{...node.metadata, diagramStudioLayer:"inactive"}} : node);
      const hiddenId = nodes.find(node => node.label === "Hidden alarm").id;
      const edges = diagram.edges.map(edge => edge.target === hiddenId ? {...edge, label:"Hidden signal"} : edge);
      api.Update({nodes, edges, metadata:{...diagram.metadata, diagramStudioLayers:[
        {id:"base", name:"Base", visible:true, locked:false},
        {id:"inactive", name:"Inactive", visible:false, locked:false},
      ]}});
    });
    await page.waitForFunction(async () => {
      const state = await window.studio.state();
      return JSON.parse(state.diagram).metadata.diagramStudioLayers?.length === 2;
    });
    const stagedRename = async (label, next) => {
      await page.$eval("#diagram", (root, name) => {
        const api = root.diagramEngine;
        api.Select([api.Save().nodes.find(node => node.label === name).id], []);
      }, label);
      await request.fill("Rename " + label + " to " + next + ".");
      await button("Run agent").press("Enter");
      await inspect.waitFor({timeout:35000});
    };
    await stagedRename("Inspect", "Reviewed");
    await inspect.press("Enter");
    await dialog.waitFor();
    await dialog.getByRole("button", {name:"Fit", exact:true}).press("Enter");
    await page.waitForFunction(() => !!document.querySelector("#agent-draft-view .react-flow__node"));
    assert.equal(await view.evaluate(root => root.diagramEngine.Save().nodes.length), 3);
    assert.equal(await view.evaluate(root => root.diagramEngine.Save().edges.length), 2);
    assert.equal(await view.locator(".react-flow__node").count(), 2);
    assert.equal(await view.locator(".react-flow__edge").count(), 1);
    await dialog.locator("#agent-draft-heading").press("Control+f");
    await search.fill("Hidden alarm");
    await dialog.getByText("0-0 of 0 matches", {exact:true}).waitFor();
    await search.fill("Hidden signal");
    await dialog.getByText("0-0 of 0 matches", {exact:true}).waitFor();
    await search.fill("Reviewed");
    await dialog.getByRole("button", {name:"Reviewed", exact:true}).waitFor();
    assert.equal(await dialog.getByRole("button", {name:"Hidden alarm", exact:true}).count(), 0);
    await dialog.getByRole("button", {name:"Close draft"}).press("Enter");
    await dialog.waitFor({state:"hidden"});

    // An ordinary keyboard Undo abandons the old stage while keeping the
    // Assistant open. A previously reviewed native record remains inspectable
    // only after a fresh run against the updated revision.
    await button("Undo project edit").press("Enter");
    await inspect.waitFor({state:"hidden"});
    assert.equal(await button("Apply edits").isDisabled(), true);
    await page.getByText("The project changed. Run Assistant again to review a new draft.", {exact:true}).waitFor();
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().metadata.diagramStudioLayers);
    assert.deepEqual(await native(), simple);

    await stagedRename("Inspect", "Signoff");
    // Main changes without a renderer acknowledgment, so Inspect must refuse
    // at the trusted boundary and return keyboard focus to a usable action.
    await page.evaluate(async () => {
      const {token} = await window.studio.state();
      await window.studio.source("python", "# changed outside the visual workspace", token);
    });
    await inspect.press("Enter");
    await inspect.waitFor({state:"hidden"});
    assert.equal(await button("Apply edits").isDisabled(), true);
    assert.equal(await dialog.isVisible(), false);
    await page.waitForFunction(() => document.activeElement?.id === "agent-run");
    await page.getByText("The preview changed or is stale. Start a new run.", {exact:true}).waitFor();

    // Obtain another real staged ID and independently check each refusal.
    const refusedReasons = await page.evaluate(async () => {
      const state = await window.studio.state();
      const diagram = JSON.parse(state.diagram), id = diagram.nodes.find(node => node.label === "Inspect").id;
      const draft = await window.studio.runAgent(state.token, {
        request:"Rename Inspect to Approved.", provider:"ollama", model:"", selection:{nodes:[id], edges:[]},
        whole:false, vision:false, refineOnly:false,
      });
      const attempt = async action => {
        try { await action(); return null; } catch (error) { return error.message; }
      };
      const wrongId = await attempt(() => window.studio.inspectAgent("unrecognized", state.token));
      const wrongToken = await attempt(() => window.studio.inspectAgent(draft.id, "stale"));
      const available = JSON.parse(await window.studio.inspectAgent(draft.id, state.token)).nodes.length;
      await window.studio.source("python", "# changed source since the review", state.token);
      return {
        wrongId, wrongToken, available,
        staleInspect:await attempt(() => window.studio.inspectAgent(draft.id, state.token)),
        staleApply:await attempt(() => window.studio.applyAgent(draft.id)),
      };
    });
    assert.equal(refusedReasons.available, 3);
    for (const key of ["wrongId", "wrongToken", "staleInspect", "staleApply"])
      assert.match(refusedReasons[key], /preview changed or is stale/i);
    assert.deepEqual(await native(), simple);
    assert.deepEqual(errors, []);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible()), false);
    const captureStatus = await Promise.race([capture, new Promise(resolve => {
      setTimeout(() => resolve("unavailable: hidden compositor did not return a frame"), 4000).unref();
    })]);
    const receipt = {shapes:prepared.nodes.length, connections:prepared.edges.length, located:label, fitZoom,
      focusZoom, selectedLabel, captureStatus, keyboardEditingRefused:true, viewCopyIsolated:true, retainedProjectBeforeApply:true,
      applyAndUndoExact:true, hiddenLayerConsistent:true, undoInvalidatesDraft:true,
      staleInspectionReturnsFocus:true, refusedReasons};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    console.log(JSON.stringify({folder, ...receipt}));
  } finally {
    try {
      await app.evaluate(({app:owned}) => {setTimeout(() => owned.exit(0), 0);}).catch(() => {});
      await app.close();
    } finally { clearTimeout(watchdog); }
  }
}

verify().catch(error => {console.error(error); process.exitCode = 1;});
