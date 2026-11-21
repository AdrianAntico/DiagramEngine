const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, input] = process.argv.slice(2);
if (!input) throw Error("Use node studio/verify-raster-connection-review.cjs ELECTRON EVIDENCE CONSENSUS_PNG");
const reference = resolve(input);
const referenceDigest = "06249c1866d322e9e84ca65f10a9f409b3e0b18e9b1c9ec03cd2ca0dc5d108c8";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

(async () => {
  assert.equal(digest(await readFile(reference)), referenceDigest);
  const {effective, load} = await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "raster-connection-review-"));
  const workspace = join(folder, "consensus.destudio");
  const app = await _electron.launch({
    executablePath:resolve(executable),
    args:[resolve(__dirname), "--studio-background", "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding", "--disable-smooth-scrolling"],
    cwd:folder, timeout:15000, env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile")},
  });
  const watchdog = setTimeout(() => app.process().kill(), 85000);
  watchdog.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, {reference, workspace}) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Verification window is visible");
      win.setContentSize(1440, 920);
      win.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[reference]});
      dialog.showSaveDialog = async () => ({canceled:false, filePath:workspace});
      dialog.showMessageBox = async () => ({response:1});
    }, {reference, workspace});
    const button = name => page.getByRole("button", {name, exact:true});
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    if (await button("Night mode").getAttribute("aria-pressed") !== "true") await button("Night mode").click();
    await page.waitForFunction(() => document.documentElement.dataset.appearance === "dark");
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    const referenceRegion = page.locator("#reference-preview");
    const sourceImage = referenceRegion.locator("img");
    await page.waitForFunction(() => document.querySelector("#reference-preview img")?.naturalWidth === 960);
    assert.equal(await sourceImage.evaluate(img => getComputedStyle(img).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(digest(Buffer.from((await sourceImage.getAttribute("src")).split(",")[1], "base64")), referenceDigest);
    await page.locator("#reference-files > summary").click();
    const fit = await sourceImage.boundingBox();
    assert.ok(fit.width < 960 && fit.height < 1212);
    await button("Actual size").press("Space");
    assert.equal(await button("Actual size").getAttribute("aria-pressed"), "true");
    assert.deepEqual(await sourceImage.evaluate(img => [img.offsetWidth, img.offsetHeight]), [960,1212]);
    const scrollable = page.getByRole("region", {name:"Scrollable reference image"});
    const scrollGeometry = await referenceRegion.evaluate(region => ({
      width:region.clientWidth, height:region.clientHeight, documentWidth:document.documentElement.scrollWidth,
      scrollWidth:region.scrollWidth, scrollHeight:region.scrollHeight, viewportWidth:innerWidth,
    }));
    assert.ok(scrollGeometry.scrollWidth > scrollGeometry.width && scrollGeometry.scrollHeight > scrollGeometry.height &&
      scrollGeometry.documentWidth <= scrollGeometry.viewportWidth, JSON.stringify(scrollGeometry));
    await scrollable.focus();
    assert.ok(await scrollable.evaluate(region => document.activeElement === region));
    await scrollable.press("PageDown");
    await page.waitForFunction(() => document.querySelector("#reference-preview").scrollTop > 0, undefined, {timeout:2000});
    await button("Actual size").press("Space");
    assert.equal(await button("Actual size").getAttribute("aria-pressed"), "false");
    assert.equal(await scrollable.count(), 0);

    const active = "#diagram", draft = "#reconstruction-preview-diagram";
    const inspect = selector => page.$eval(selector, element => element.diagramEngine.Inspect());
    const original = (await inspect(active)).document;
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Reconstruct from image", {exact:true}).click();
    await button("Generate preview").click();
    const review = page.locator("#reconstruction-edit-status[data-connection-review]");
    await review.waitFor();
    assert.match(await review.textContent(), /No connections were recovered/);
    const initial = await inspect(draft);
    assert.equal(initial.document.nodes.length, 11);
    assert.deepEqual(initial.document.edges, []);
    assert.equal(initial.mode, "reader");
    await button("Edit preview").click();
    assert.match(await review.textContent(), /Add the links you can confirm/);
    assert.equal((await inspect(draft)).engineId, initial.engineId);

    const discussion = initial.document.nodes.find(node => node.label === "Discussion");
    const proposal = initial.document.nodes.find(node => node.label === "Proposal");
    const editor = page.locator(draft);
    await editor.getByRole("button", {name:"Add connection", exact:true}).click();
    const dialog = editor.getByRole("dialog", {name:"Create connection", exact:true});
    await dialog.getByRole("combobox", {name:"Connection source", exact:true}).selectOption({label:"Discussion / string " + discussion.id});
    await dialog.getByRole("combobox", {name:"Connection target", exact:true}).selectOption({label:"Proposal / string " + proposal.id});
    await dialog.getByRole("button", {name:"Create connection", exact:true}).click();
    await editor.locator(".react-flow__edge-path").waitFor();
    const authored = await inspect(draft);
    const [edge] = authored.document.edges;
    assert.equal(edge.source, discussion.id);
    assert.equal(edge.target, proposal.id);
    assert.equal(edge.EdgeParams.direction, "directed");
    assert.deepEqual(authored.document.nodes, initial.document.nodes);
    assert.deepEqual((await inspect(active)).document, original);
    await editor.getByRole("button", {name:"Undo", exact:true}).click();
    assert.deepEqual((await inspect(draft)).document.edges, []);
    await editor.locator(".react-flow__edge-path").waitFor({state:"detached"});
    await editor.getByRole("button", {name:"Redo", exact:true}).click();
    assert.deepEqual((await inspect(draft)).document.edges, authored.document.edges);
    await editor.locator(".de-status").getByText(/^11 nodes \| 1 connections \| revision /).waitFor();
    const path = editor.locator(".react-flow__edge-path");
    assert.ok(await path.evaluate(svg => svg.getBBox().height > 0 && getComputedStyle(svg).stroke !== "none"));
    assert.match(await review.textContent(), /No connections detected/);
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const screenshot = await app.evaluate(async ({BrowserWindow}) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Verification window is visible");
      const pixels = await win.webContents.capturePage(undefined, {stayHidden:true});
      if (pixels.isEmpty()) throw Error("No pixels captured from the hidden review");
      return pixels.toPNG().toString("base64");
    });
    await writeFile(join(folder, "review.png"), Buffer.from(screenshot, "base64"));
    await button("Apply preview").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Reconstruction applied"));
    await button("Save project").click();
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    const saved = (await load(workspace)).value;
    assert.equal(digest(Buffer.from(saved.references[0].content, "base64")), referenceDigest);
    assert.deepEqual(effective(saved).nodes, initial.document.nodes);
    assert.deepEqual(effective(saved).edges, [edge]);
    assert.ok(saved.source.includes(edge.id));
    assert.equal(await review.isVisible(), false);
    assert.deepEqual(errors, []);
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(win => !win.isVisible())));
    const result = {referenceDigest, identifiedNodes:11, detectedConnections:0,
      manualConnection:[edge.source, edge.target], actualPixels:[960,1212],
      keyboardScroll:true, darkAppearanceWhiteMatte:true, draftUndoRedo:true,
      appliedSourceAndReferenceVerified:true, allWindowsHidden:true};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({folder, ...result}));
  } finally {
    try { await app.close(); } finally { clearTimeout(watchdog); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
