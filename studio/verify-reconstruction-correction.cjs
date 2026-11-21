const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {openFindings, selectFinding, openReconstructionTools} = require("./verify-review-navigation.cjs");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [studio, evidence, reference, original, mode = "candidate"] = process.argv.slice(2);
const executable = process.env.DIAGRAMENGINE_STUDIO_ELECTRON;
const connection = mode !== "baseline" || process.env.DIAGRAMENGINE_RECONSTRUCTION_REATTACH === "1";
if (!studio || !evidence || !reference || !original || !executable || !["baseline","current-baseline","candidate"].includes(mode))
  throw Error("Use STUDIO EVIDENCE REFERENCE ARTIFACT_RELEASE_PROPOSAL baseline|current-baseline|candidate with DIAGRAMENGINE_STUDIO_ELECTRON");

const active = "#diagram", draft = "#reconstruction-preview-diagram";
const withoutView = ({ViewportParams, ...diagram}) => diagram;
const corrected = "Verify digest";
const caption = "Read digest manifest";
const correctButton = (page, label) => page.getByRole("button", {name:"Correct label for " + label,exact:true});
const noteButton = (page, label) => page.getByRole("button", {name:"Resolve note for " + label,exact:true});

async function session(studioDirectory, folder, paths, run) {
  const profile = await mkdtemp(join(folder,"profile-"));
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const checkout = existsSync(join(dirname(executable), "resources", "app")) ? [] : [resolve(studioDirectory)];
  const app = await _electron.launch({executablePath:executable,
    args:[...checkout,"--studio-background","--disable-backgrounding-occluded-windows","--disable-renderer-backgrounding"],
    cwd:folder, env, timeout:15000});
  const watchdog = setTimeout(() => app.process().kill(), 65000);
  watchdog.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const frame = BrowserWindow.getAllWindows()[0];
      if (frame.isVisible()) throw Error("Verification window is visible");
      frame.setContentSize(1400, 920);
      frame.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async (_window, options) => {
        const filter = options.filters?.[0]?.name || "";
        return {canceled:false,filePaths:[/proposal/i.test(filter) ? paths.proposal :
          /reference/i.test(filter) ? paths.reference : paths.saved]};
      };
      dialog.showSaveDialog = async () => ({canceled:false,filePath:paths.saved});
      dialog.showMessageBox = async (_window, options) =>
        ({response:options.buttons?.includes("Discard unsaved changes") ? 2 : 1});
    },paths);
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.flow,active);
    const button = name => page.getByRole("button",{name,exact:true});
    const snapshot = selector => page.$eval(selector, element => element.diagramEngine.Inspect());
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const png = await app.evaluate(async ({BrowserWindow}) => {
        const frame = BrowserWindow.getAllWindows()[0];
        if (frame.isVisible()) throw Error("Verification window is visible");
        return (await frame.webContents.capturePage(undefined,{stayHidden:true})).toPNG().toString("base64");
      });
      await writeFile(join(folder,name+".png"),Buffer.from(png,"base64"));
    };
    await run({page,button,snapshot,capture});
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(frame => !frame.isVisible())));
    assert.deepEqual(errors,[]);
  } catch (error) {
    await writeFile(join(folder,"failure.txt"), String(error.stack || error));
    throw error;
  } finally {
    try {
      const page = app.windows()[0];
      if (page && !page.isClosed())
        await page.evaluate(() => { for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close(); });
      await app.close();
    } finally { clearTimeout(watchdog); }
  }
}

function expectedLabel(before, collection, id, label) {
  const expected = structuredClone(before);
  const item = expected[collection].find(record => record.id === id);
  item.label = label;
  archiveNote(item, "label");
  return withoutView(expected);
}

function archiveNote(item, resolution) {
  const {reconstructionUncertainty:note, reconstructionReviewHistory:history = [], ...metadata} = item.metadata;
  item.metadata = {...metadata, reconstructionReviewHistory:[...history, {note, resolution}]};
}

async function enterReview(page, button) {
  if (await page.locator("#workspace").getAttribute("data-mode") !== "reference") await page.locator('.tabs [data-mode="reference"]').click();
  if (mode === "candidate") await openFindings(page);
  else {
    const heading = page.getByText("Review uncertain objects",{exact:true});
    if (await heading.evaluate(summary => !summary.open)) await heading.click();
  }
}

(async () => {
  await mkdir(resolve(evidence),{recursive:true});
  const folder = await mkdtemp(join(resolve(evidence),"review-correction-"));
  const saved = join(folder,"artifact-review.destudio");
  const proposal = join(folder,"review-proposal.json");
  const source = JSON.parse(await readFile(original,"utf8"));
  source.connections.find(edge => edge.id === "manifest").caption_uncertainty = "Review the exact wording of the manifest link.";
  if (connection) {
    const edge = source.connections.find(item => item.id === "accepted");
    edge.uncertainty = "Confirm the endpoints and arrowheads against the reference.";
    edge.waypoints.unshift([345.00000000000006, 280]);
  }
  await writeFile(proposal,JSON.stringify(source,null,2));
  const paths = {reference:resolve(reference), proposal, saved};
  const result = {mode};
  let persisted;

  await session(studio,folder,paths,async ({page,button,snapshot,capture}) => {
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    const untouched = await snapshot(active);
    await openReconstructionTools(page);
    await page.locator("#reconstruction-provider").selectOption("proposal");
    await button("Generate preview").click();
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.Inspect().mode === "reader",draft);
    const initial = await snapshot(draft);
    const reader = page.locator(draft);
    await reader.getByRole("button", {name:"zoom in",exact:false}).click();
    await page.waitForFunction(({draft, zoom}) => document.querySelector(draft).diagramEngine.flow.getViewport().zoom !== zoom,
      {draft, zoom:initial.viewport.zoom});
    await reader.getByRole("button", {name:"Home",exact:true}).click();
    await page.waitForFunction(({draft, view}) => {
      const camera = document.querySelector(draft).diagramEngine.flow.getViewport();
      return ["x", "y", "zoom"].every(key => Math.abs(camera[key] - view[key]) < 0.001);
    }, {draft, view:initial.document.ViewportParams});
    await button("Edit preview").click();
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.Inspect().mode === "author",draft);
    await enterReview(page,button);
    if (mode === "candidate") await selectFinding(page, "labels", "Verify digesl");
    await noteButton(page,"Verify digesl").waitFor();
    const directlyEditable = await correctButton(page,"Verify digesl").count();
    if (mode === "current-baseline") {
      const open = page.getByRole("button",{name:"Reattach connection for Accept",exact:true});
      const dialog = page.getByRole("dialog",{name:"Reattach connection",exact:true});
      await open.press("Enter");
      await dialog.waitFor();
      assert.equal(await dialog.getByRole("combobox",{name:"Direction",exact:true}).count(),0);
      assert.equal(await dialog.getByRole("combobox",{name:"Arrowhead",exact:true}).count(),0);
      assert.equal(await dialog.getByRole("button",{name:"Reverse endpoints",exact:true}).count(),0);
      assert.equal(await dialog.getByRole("button",{name:"Apply attachments and resolve note",exact:true}).isDisabled(),true);
      assert.deepEqual(withoutView((await snapshot(draft)).document),withoutView(initial.document));
      assert.equal((await snapshot(draft)).history.undo,0);
      await capture("before-connection-review");
      result.reviewableFields = ["source","source port","target","target port"];
      return;
    }
    if (mode === "baseline") {
      assert.equal(directlyEditable, 0);
      await capture("before-note-review");
      await page.locator(draft + " .react-flow__node").filter({hasText:"Verify digesl"}).dblclick();
      await page.getByRole("dialog",{name:"Edit node label"}).getByRole("textbox",{name:"Direct label"}).fill(corrected);
      await button("Save label").click();
      await noteButton(page,corrected).click();
      assert.equal((await snapshot(draft)).history.undo,2);
      assert.equal(await page.evaluate(() => document.activeElement.textContent),"Review uncertain objects");
      result.draftUndoEntries = 2;
      result.focusAfterResolve = "review heading";
      return;
    }

    assert.equal(directlyEditable,1);
    const editor = page.getByRole("dialog",{name:"Correct reconstruction label"});
    const text = editor.getByRole("textbox",{name:"Corrected label"});
    await correctButton(page,"Verify digesl").press("Enter");
    assert.equal(await text.inputValue(),"Verify digesl");
    await text.fill("Discarded keyboard edit");
    await text.press("Escape");
    await editor.waitFor({state:"hidden"});
    await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Correct label for Verify digesl");
    assert.deepEqual(withoutView((await snapshot(draft)).document),withoutView(initial.document));
    assert.equal((await snapshot(draft)).history.undo,0);

    await correctButton(page,"Verify digesl").press("Enter");
    await text.fill(corrected);
    await capture("correct-node-label");
    await text.press("Control+Enter");
    await editor.waitFor({state:"hidden"}).catch(async error => {
      throw Error(error.message + " " + await page.locator("#reconstruction-label-problem").textContent());
    });
    assert.deepEqual(withoutView((await snapshot(draft)).document),expectedLabel(initial.document,"nodes",1,corrected));
    assert.equal((await snapshot(draft)).history.undo,1);
    assert.equal((await snapshot(draft)).engineId,initial.engineId);
    assert.deepEqual((await snapshot(active)).document,untouched.document);
    await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Correct label for Read manifest");

    await button("Undo draft edit").click();
    await selectFinding(page, "labels", "Verify digesl");
    await correctButton(page,"Verify digesl").waitFor();
    assert.deepEqual(withoutView((await snapshot(draft)).document),withoutView(initial.document));
    await button("Redo draft edit").click();
    assert.deepEqual(withoutView((await snapshot(draft)).document),expectedLabel(initial.document,"nodes",1,corrected));

    await button("Apply preview").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Reconstruction applied"));
    const adopted = (await snapshot(active)).document;
    assert.deepEqual(withoutView(adopted),expectedLabel(initial.document,"nodes",1,corrected));
    await enterReview(page,button);
    await selectFinding(page, "labels", "Read manifest");
    await correctButton(page,"Read manifest").press("Enter");
    await text.fill(caption);
    await capture("correct-connection-caption");
    await editor.getByRole("button",{name:"Save label and resolve note"}).press("Enter");
    await editor.waitFor({state:"hidden"});
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Visual changes saved to recovery");
    persisted = (await snapshot(active)).document;
    assert.deepEqual(withoutView(persisted),expectedLabel(adopted,"edges","manifest",caption));
    await button("Undo project edit").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit undone.");
    assert.deepEqual((await snapshot(active)).document,{...adopted, ViewportParams:persisted.ViewportParams});
    await button("Redo project edit").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit redone.");
    assert.deepEqual((await snapshot(active)).document,persisted);
    if (connection) {
      await selectFinding(page, "relationships", "Accept");
      const open = page.getByRole("button", {name:"Review connection for Accept",exact:true});
      const dialog = page.getByRole("dialog",{name:"Review connection"});
      const control = name => dialog.getByRole("combobox",{name,exact:true});
      const apply = dialog.getByRole("button",{name:"Apply correction and resolve note",exact:true});
      await open.press("Enter");
      await dialog.getByRole("button",{name:"Cancel review"}).press("Enter");
      await dialog.waitFor({state:"hidden"});
      await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Review connection for Accept");
      const focused = (await snapshot(active)).document;
      assert.deepEqual(withoutView(focused),withoutView(persisted));
      persisted = {...persisted, ViewportParams:focused.ViewportParams};
      await open.press("Enter");
      assert.equal(await page.locator("#workspace").getAttribute("data-mode"),"reference");
      assert.equal(await page.locator("#reference-preview img").isVisible(),true);
      assert.equal(await apply.isDisabled(),true);
      await control("Direction").selectOption("undirected");
      assert.equal(await control("Arrowhead").isDisabled(),true);
      assert.equal(await apply.isEnabled(),true);
      await control("Direction").selectOption("bidirectional");
      await control("Arrowhead").selectOption("arrow");
      await dialog.getByRole("button",{name:"Reverse endpoints",exact:true}).press("Enter");
      await dialog.getByRole("textbox",{name:"Connection caption"}).fill("Peer attestation");
      await capture("review-connection");
      await apply.press("Enter");
      await dialog.waitFor({state:"hidden"});
      await page.getByText("No open findings.",{exact:true}).waitFor();
      const expected = structuredClone(persisted);
      const edge = expected.edges.find(item => item.id === "accepted");
      [edge.source,edge.target] = [edge.target,edge.source];
      [edge.EdgeParams.source_port,edge.EdgeParams.target_port] = [edge.EdgeParams.target_port,edge.EdgeParams.source_port];
      edge.EdgeParams.waypoints.reverse();
      edge.EdgeParams.direction = "bidirectional";
      edge.EdgeParams.arrowhead = "arrow";
      edge.label = "Peer attestation";
      archiveNote(edge, "connection");
      assert.deepEqual((await snapshot(active)).document,expected);
      await button("Undo project edit").click();
      await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit undone.");
      assert.deepEqual((await snapshot(active)).document,persisted);
      await button("Redo project edit").click();
      await page.waitForFunction(() => document.querySelector("#status").textContent === "Project edit redone.");
      assert.deepEqual((await snapshot(active)).document,expected);
      persisted = expected;
      const svg = await page.$eval(active, element => element.diagramEngine.Export("svg"));
      const exportedPath = svg.match(/<path\b[^>]*data-edge-id="&quot;accepted&quot;"[^>]*>/)?.[0];
      assert.match(exportedPath,/marker-start=/);
      assert.match(exportedPath,/marker-end=/);
      assert.ok(svg.includes("Peer attestation"));
      await writeFile(join(folder,"corrected-native.svg"),svg);
      await capture("resolved-connection");
      result.connectionReview = {reviewableFields:["source","source port","target","target port","direction","arrowhead","caption"],
        retainedIdentity:edge.id,direction:edge.EdgeParams.direction,arrowhead:edge.EdgeParams.arrowhead,
        waypoints:edge.EdgeParams.waypoints,evidence:edge.metadata.reconstructionReviewHistory,svgMarkers:2};
    }
    await writeFile(join(folder,"corrected-native.json"),JSON.stringify(persisted,null,2));
    await button("Save project").click();
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    result.draftUndoEntries = 1;
    result.focusAfterResolve = "next uncertainty record";
    result.retainedDraft = true;
    result.activeUndoRedo = true;
  });

  if (mode === "candidate") {
    await session(studio,folder,paths,async ({page,button,snapshot}) => {
      await button("Open project").click();
      await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
      assert.deepEqual((await snapshot(active)).document,persisted);
      await page.locator('.tabs [data-mode="reference"]').click();
      await page.locator("#reconstruction-review").waitFor({state:"hidden"});
    });
    result.freshReopen = true;
  }
  await writeFile(join(folder,"receipt.json"),JSON.stringify(result,null,2));
  console.log(JSON.stringify({folder,...result}));
})().catch(error=>{console.error(error);process.exitCode=1;});
