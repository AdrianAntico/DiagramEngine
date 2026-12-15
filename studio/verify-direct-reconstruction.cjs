const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, flowchart, dense, lowResolution] = process.argv.slice(2);
const inventory = dense === "--inventory-routes";
const measuredRoute = inventory || dense === "--measured-route";
if (!dense) throw Error("Use ELECTRON EVIDENCE FLOWCHART_PNG DENSE_PNG [LOW_RESOLUTION_PNG], or ELECTRON EVIDENCE IMAGE_PNG --measured-route|--inventory-routes");

(async () => {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "direct-"));
  const project = join(folder, "reconstruction.destudio");
  const svg = join(folder, "reconstruction.svg");
  const [simple, complex] = await Promise.all([flowchart, measuredRoute ? flowchart : dense]
    .map(async path => (await readFile(path)).toString("base64")));
  const binary = resolve(executable);
  const checkout = existsSync(join(dirname(binary), "resources", "app")) ? [] : [resolve(__dirname)];
  async function launch(profile) {
    return _electron.launch({executablePath:binary, cwd:folder, timeout:15000,
      args:[...checkout, "--studio-background", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
      env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, profile)}});
  }
  async function close(app) {
    if (!app) return;
    await app.evaluate(({app, BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
      app.exit(0);
    }).catch(() => {});
    await app.close().catch(() => {});
  }
  let app = await launch("profile");
  const ceiling = setTimeout(() => app?.process().kill(), 120000);
  ceiling.unref();
  async function capture(page, name) {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const image = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible.");
      return (await window.webContents.capturePage(undefined, {stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder, name + ".png"), Buffer.from(image, "base64"));
  }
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
      dialog.showSaveDialog = async (_, options) => ({canceled:false,
        filePath:options.title==="Export diagram" && options.filters.some(f=>f.extensions.includes("svg")) ? paths.svg : paths.project});
    }, {project, svg});
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const button = name => page.getByRole("button", {name, exact:true});
    const doc = id => page.$eval(id, root => root.diagramEngine.Save());
    const summary = async () => JSON.parse((await page.evaluate(() => window.studio.state())).project);
    const draft = "#reconstruction-preview-diagram";
    const target = "#diagram";

    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Paste image").click();
    await page.getByText("Copy an image to the clipboard, then choose Paste image.").waitFor();
    await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).click();
    await app.evaluate((_, data) => { globalThis.imageFixture = data; }, simple);
    await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).focus();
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
    await capture(page, "00-first-candidate");
    await page.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
    await page.waitForFunction(selector => document.querySelector(selector).diagramEngine?.Inspect().mode === "author", draft);
    await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
    assert.ok(await page.evaluate(() => window.conversionPhases.has("initial")));
    assert.equal(await page.locator("#stop-conversion").isVisible(), false);
    const draftTimeMs = Date.now() - started;
    const reconstructed = await doc(draft);
    if (measuredRoute) {
      const expected = inventory ? {
        nodes:6, baseline:4, source:"Facility", target:"Assay result",
        sourceId:"node-29-102", targetId:"node-639-308",
        sourceOffset:.48717948717948717, targetOffset:.23976608187134502,
        waypoints:[[124,298],[680,298]], arrowhead:"arrow", other:[["Vial","Aliquot"]],
      } : {
        nodes:8, baseline:6, source:"Run checks", target:"Hold lot",
        sourceId:"node-205-172", targetId:"node-798-327",
        sourceOffset:.7931034482758621, targetOffset:.4485294117647059,
        waypoints:[[320,281],[859,281]], arrowhead:"triangle",
        other:[["Quality gate","Correct variance"],["Approve lot","Log decision"],
          ["Log decision","Approve lot"],["Hold lot","Log decision"]],
      };
      const relation = `from ${expected.source} to ${expected.target}`;
      const routeName = "Add route " + relation;
      assert.equal(reconstructed.nodes.length,expected.nodes);
      assert.equal(reconstructed.edges.length,expected.baseline);
      await page.locator("#open-reconstruction-review").click();
      await page.locator("#reconstruction-review-filter").selectOption("relationships");
      const route = button(routeName);
      const next = page.locator("#reconstruction-notes-next");
      async function findRoute(choice = route) {
        const previous = page.locator("#reconstruction-notes-previous");
        while (!await choice.isVisible() && await previous.isEnabled()) await previous.click();
        while (!await choice.isVisible() && await next.isEnabled()) await next.click();
        await choice.waitFor();
      }
      await findRoute();
      await page.getByText(`Trace ${relation} in the original`, {exact:true}).click();
      const trace = page.getByRole("img", {name:`Possible route ${relation} traced over the original image`});
      assert.ok(await trace.evaluate(canvas => canvas.width >= 400 && canvas.height > 100));
      await capture(page, "01-measured-route-choice");
      await route.focus();
      await page.keyboard.press("Enter");
      await page.getByText("Added the measured route to the draft. Undo removes it.", {exact:true}).waitFor();
      const confirmed = await doc(draft);
      const edge = confirmed.edges.at(-1);
      assert.equal(confirmed.edges.length,expected.baseline+1);
      assert.deepEqual(confirmed.edges.slice(0,-1),reconstructed.edges);
      assert.equal(edge.source,expected.sourceId);
      assert.equal(edge.target,expected.targetId);
      assert.equal(edge.EdgeParams.direction,"directed");
      assert.equal(edge.EdgeParams.arrowhead,expected.arrowhead);
      assert.deepEqual(edge.EdgeParams.waypoints,expected.waypoints);
      const attachment = (endpoint, port) => {
        const node = confirmed.nodes.find(node => node.id === endpoint);
        return node.ports.find(({id}) => id === port);
      };
      const sourcePort = attachment(edge.source,edge.EdgeParams.source_port);
      const targetPort = attachment(edge.target,edge.EdgeParams.target_port);
      assert.equal(sourcePort.side,"bottom");
      assert.equal(sourcePort.offset,expected.sourceOffset);
      assert.equal(targetPort.side,"top");
      assert.equal(targetPort.offset,expected.targetOffset);
      assert.equal(await route.isVisible(),false);
      assert.deepEqual(await doc(target),original);
      assert.deepEqual(await page.$eval(draft, root => root.diagramEngine.Inspect().history),{undo:1,redo:0});
      await capture(page, "02-measured-route-confirmed");
      await page.locator("#project-undo").click();
      const undone = await doc(draft);
      assert.deepEqual(undone.nodes,reconstructed.nodes);
      assert.deepEqual(undone.edges,reconstructed.edges);
      await page.locator("#reconstruction-review-filter").selectOption("all");
      await page.locator("#reconstruction-review-filter").selectOption("relationships");
      await findRoute();
      await page.locator("#project-redo").click();
      assert.deepEqual((await doc(draft)).edges,confirmed.edges);
      const added = [[expected.source,expected.target]];
      for (const [source,destination] of expected.other) {
        const choice = button(`Add route from ${source} to ${destination}`);
        await findRoute(choice);
        await choice.click();
        const latest = await doc(draft);
        const edge = latest.edges.at(-1);
        const label = id => latest.nodes.find(node => node.id === id).label.split(/\r?\n/,1)[0];
        assert.deepEqual([label(edge.source),label(edge.target),edge.EdgeParams.direction],
          [source,destination,"directed"]);
        assert.equal(latest.edges.length,expected.baseline+1+added.length);
        added.push([source,destination]);
      }
      const reviewed = await doc(draft);
      assert.equal(reviewed.edges.length,expected.baseline+added.length);
      assert.deepEqual(reviewed.edges.slice(0,expected.baseline),reconstructed.edges);
      assert.deepEqual(await doc(target),original);
      await page.locator(draft).getByRole("button",{name:"Fit",exact:true}).click();
      await capture(page, "03-all-measured-routes-reviewed");
      await button("Use this diagram").click();
      await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Reconstruction applied."));
      const applied = await doc(target);
      assert.deepEqual(applied.nodes,reviewed.nodes);
      assert.deepEqual(applied.edges,reviewed.edges);
      assert.equal(await app.evaluate(() => globalThis.modalCalls),0);
      assert.deepEqual(errors,[]);
      await writeFile(join(folder,"confirmed.diagram.json"),JSON.stringify(applied,null,2)+"\n");
      await page.locator("#project-undo").click();
      assert.deepEqual((await doc(target)).nodes,original.nodes);
      assert.deepEqual((await doc(target)).edges,original.edges);
      await page.locator("#project-redo").click();
      assert.deepEqual((await doc(target)).edges,applied.edges);
      const result = {folder,convertedShapes:expected.nodes,initialConnections:expected.baseline,
        confirmedConnections:reviewed.edges.length,added,
        measured:{edge,sourcePort,targetPort},draftTimeMs,initialProjectUntouched:true,
        exactDraftUndoRedo:true,exactNativeApply:true,projectUndoRedo:true};
      await writeFile(join(folder,"results.json"),JSON.stringify(result,null,2)+"\n");
      console.log(JSON.stringify(result));
      return;
    }
    const labels = ["Collect requests", "Validate records", "Publish queue", "Review rejects"];
    assert.deepEqual(reconstructed.nodes.map(node => node.label), labels);
    const byId = id => reconstructed.nodes.find(node => node.id === id).label;
    assert.deepEqual(reconstructed.edges.map(edge => [byId(edge.source), byId(edge.target), edge.EdgeParams.direction]),
      [[labels[0], labels[1], "directed"], [labels[1], labels[2], "directed"], [labels[1], labels[3], "directed"]]);
    assert.deepEqual(await doc(target), original);

    await capture(page, "01-editable-draft");
    const first = page.locator(draft + " .react-flow__node").filter({hasText:labels[0]});
    const box = await first.boundingBox();
    assert.ok(box?.width && box.height);
    const center = {x:box.x + box.width / 2, y:box.y + box.height / 2};
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 28, center.y + 12, {steps:4});
    await page.mouse.up();
    await page.waitForFunction(({draft, initial}) => {
      const node = document.querySelector(draft).diagramEngine.Save().nodes.find(node => node.id === initial.id);
      return node.NodeParams.x !== initial.NodeParams.x && node.NodeParams.y !== initial.NodeParams.y;
    }, {draft, initial:reconstructed.nodes[0]});
    await first.click();
    const topHandle = first.locator(".react-flow__resize-control.handle.top.left");
    await topHandle.waitFor();
    assert.ok(await topHandle.evaluate(handle => {
      const style = getComputedStyle(handle);
      return parseFloat(style.paddingTop) === 0 && parseFloat(style.paddingLeft) === 0;
    }), "Studio header CSS must not style the canvas resize handles.");
    const handle = await first.locator(".react-flow__resize-control.handle.bottom.right").boundingBox();
    assert.ok(handle?.width && handle.height);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2 + 20, handle.y + handle.height / 2 + 14, {steps:4});
    await page.mouse.up();
    await page.waitForFunction(({draft, initial}) => {
      const node = document.querySelector(draft).diagramEngine.Save().nodes.find(node => node.id === initial.id);
      return node.NodeParams.width > initial.NodeParams.width && node.NodeParams.height > initial.NodeParams.height;
    }, {draft, initial:reconstructed.nodes[0]});
    await first.dblclick();
    const editor = page.getByRole("dialog", {name:"Edit node label"});
    await editor.getByRole("textbox", {name:"Direct label"}).fill("Collect and verify requests");
    await editor.getByRole("button", {name:"Save label", exact:true}).click();
    await editor.waitFor({state:"hidden"});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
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
    assert.notEqual(applied.nodes[0].NodeParams.x,reconstructed.nodes[0].NodeParams.x);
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
    await button("Export diagram").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported." ||
      document.querySelector("#workspace-alert").textContent);
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    const exported = await readFile(svg, "utf8");
    assert.match(exported, /^<svg /);
    const [exportedLabel, exportedCaption, exportedEdges] = await page.evaluate(({svg, id}) => {
      const output = new DOMParser().parseFromString(svg, "image/svg+xml");
      const node = [...output.querySelectorAll("[data-node-id]")].find(item => item.dataset.nodeId === JSON.stringify(id));
      return [[...node.querySelectorAll("tspan")].map(item => item.textContent).join(" "),
        output.querySelector("[data-edge-label-id] text").textContent, output.querySelectorAll("path[data-edge-id]").length];
    }, {svg:exported, id:applied.nodes[0].id});
    assert.deepEqual([exportedLabel, exportedCaption, exportedEdges],
      ["Collect and verify requests", "Validated request", 3]);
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

    await freshButton("Convert image").waitFor();
    await drop(dense);
    await reopened.waitForFunction(b64 => document.querySelector("#reference-preview img")?.src.endsWith(b64), complex);
    await freshButton("Convert image").click();
    await reopened.waitForFunction(() => document.querySelector("#conversion-error").textContent ||
      (!document.querySelector("#reconstruction-preview-panel").hidden &&
        document.querySelector("#reconstruction-preview-title").textContent === "Editable reconstruction"));
    const denseError = await reopened.locator("#conversion-error").textContent();
    let denseGraph = null;
    let layout = null;
    if (denseError) {
      assert.match(denseError, /current diagram/);
      assert.notEqual(process.env.DIAGRAMENGINE_EXPECT_DENSE_PARTIAL, "1");
    } else {
      await reopened.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
      const partial = await reopened.$eval(draft, root => root.diagramEngine.Save());
      denseGraph = {nodes:partial.nodes.length, edges:partial.edges.length};
      assert.ok(denseGraph.nodes > 0);
      const measure = () => reopened.evaluate(selector => {
        const source = document.querySelector("#reference-pane");
        const root = document.querySelector(selector);
        const canvas = root.querySelector(".de-canvas") ?? root.querySelector(".react-flow");
        const rect = canvas.getBoundingClientRect().toJSON();
        const sourceRect = source.getBoundingClientRect().toJSON();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        return {rect, sourceRect, width:innerWidth, height:innerHeight,
          hit:canvas.contains(document.elementFromPoint(x, y)), scroll:source.scrollTop,
          scrollRange:source.scrollHeight - source.clientHeight,
          workspace:document.querySelector("#workspace").scrollTop, page:scrollY,
          viewport:root.diagramEngine.flow.getViewport(), authoredViewport:root.diagramEngine.Save().ViewportParams};
      }, draft);
      await reopened.locator("#open-reconstruction-review").click();
      await reopened.locator("#reconstruction-review").waitFor();
      await reopened.locator("#reference-advanced > summary").click();
      await reopened.locator("#reconstruction-tools > summary").click();
      const before = await measure();
      assert.ok(before.scrollRange > 40, JSON.stringify(before));
      assert.ok(before.hit, JSON.stringify(before));
      await reopened.mouse.move(before.sourceRect.x + 20, before.sourceRect.bottom - 35);
      await reopened.mouse.wheel(0, 470);
      await reopened.waitForFunction(start => document.querySelector("#reference-pane").scrollTop > start, before.scroll);
      const after = await measure();
      assert.equal(after.workspace, 0);
      assert.equal(after.page, 0);
      assert.deepEqual(after.rect, before.rect);
      assert.deepEqual(after.viewport, before.viewport);
      assert.ok(after.hit);
      await capture(reopened, "02-dense-reference-after-wheel");
      const sizes = [];
      for (const [width, height] of [[1040, 710], [780, 760], [620, 720], [560, 780], [1400, 920]]) {
        await app.evaluate(({BrowserWindow}, [w,h]) => BrowserWindow.getAllWindows()[0].setContentSize(w,h), [width,height]);
        await reopened.waitForFunction(w => Math.abs(innerWidth - w) <= 2, width);
        await reopened.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const result = await measure();
        if (!result.hit || result.rect.height < 100 || result.rect.bottom > result.height + 1)
          await capture(reopened, "resize-failure-" + width);
        assert.ok(result.rect.height >= 100 && result.rect.bottom <= result.height + 1 && result.hit, JSON.stringify(result));
        assert.deepEqual(result.authoredViewport, before.authoredViewport);
        assert.equal(result.viewport.zoom, before.viewport.zoom);
        if (width === 1400) assert.deepEqual(result.viewport, before.viewport);
        sizes.push({window:[result.width,result.height], canvas:[result.rect.width,result.rect.height],
          displayedViewport:result.viewport});
      }
      for (const [mode, pane] of [["Diagram","#diagram"],["Code","#code-pane"],["Split","#diagram"],["Image",draft]]) {
        await freshButton(mode).click();
        await reopened.locator(pane).waitFor();
        assert.deepEqual(await freshDoc(),applied);
      }
      assert.deepEqual(await reopened.$eval(draft, root => root.diagramEngine.Save()),
        {...partial, ViewportParams:before.authoredViewport});
      const draftScope = reopened.locator(draft);
      await draftScope.getByRole("button", {name:"Fit",exact:true}).click();
      await reopened.waitForFunction(selector => Array.from(document.querySelectorAll(selector + " .react-flow__node"))
        .some(node => node.contains(document.elementFromPoint(
          node.getBoundingClientRect().left + node.clientWidth * 0.1,
          node.getBoundingClientRect().top + node.clientHeight * 0.1))), draft);
      await capture(reopened, "03-dense-reference-after-fit");
      layout = {referenceWheelBefore:before, referenceWheelAfter:after, sizes, modes:4};
    }
    assert.equal(JSON.parse((await reopened.evaluate(() => window.studio.state())).project).references.length, 3);
    let restoredConnections = null, liveDraft = null;
    if (lowResolution) {
      if (denseGraph) await freshButton("Discard preview").click();
      await drop(lowResolution);
      await freshButton("Convert image").click();
      await reopened.getByRole("heading", {name:"Current reconstruction"}).waitFor();
      await reopened.waitForFunction(selector => {
        const api = document.querySelector(selector).diagramEngine;
        return api?.Inspect().mode === "author" && api.flow?.viewportInitialized;
      }, draft);
      const early = await reopened.$eval(draft, root => root.diagramEngine.Inspect());
      assert.ok(early.document.edges.length < 3);
      await capture(reopened, "04-early-editable-draft");
      const reviewed = "Collect requests and confirm source";
      const editable = reopened.locator(draft + " .react-flow__node").filter({hasText:labels[0]});
      await editable.dblclick();
      const labelDialog = reopened.getByRole("dialog", {name:"Edit node label"});
      await labelDialog.getByRole("textbox", {name:"Direct label"}).fill(reviewed);
      await labelDialog.getByRole("button", {name:"Save label",exact:true}).click();
      await labelDialog.waitFor({state:"hidden"});
      assert.equal(await reopened.locator("#reconstruction-preview-title").textContent(), "Current reconstruction");
      await reopened.getByRole("heading", {name:"Editable reconstruction"}).waitFor();
      await reopened.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
      const recovered = await reopened.$eval(draft, root => root.diagramEngine.Save());
      const labelById = id => recovered.nodes.find(node => node.id === id).label;
      assert.deepEqual(recovered.nodes.map(node => node.id), early.document.nodes.map(node => node.id));
      assert.deepEqual(recovered.nodes.map(node => node.label), [reviewed, ...labels.slice(1)]);
      assert.deepEqual(recovered.edges.map(edge => [labelById(edge.source),labelById(edge.target),edge.EdgeParams.direction]),
        [[reviewed,labels[1],"directed"],[labels[1],labels[2],"directed"],[labels[1],labels[3],"directed"]]);
      assert.ok(recovered.edges.every(edge => edge.EdgeParams.source_port && edge.EdgeParams.target_port));
      const refined = await reopened.$eval(draft, root => root.diagramEngine.Inspect());
      assert.equal(refined.engineId, early.engineId);
      assert.deepEqual(refined.history, {undo:1,redo:0});
      await freshButton("Undo draft edit").click();
      const undone = await reopened.$eval(draft, root => root.diagramEngine.Save());
      assert.deepEqual(undone.edges, recovered.edges);
      assert.equal(undone.nodes[0].label, labels[0]);
      await freshButton("Redo draft edit").click();
      assert.deepEqual(await reopened.$eval(draft, root => root.diagramEngine.Save()), recovered);
      await capture(reopened, "05-refined-draft-after-author-edit");
      restoredConnections = recovered.edges.length;
      liveDraft = {initialConnections:early.document.edges.length, refinedConnections:recovered.edges.length,
        reviewedLabel:reviewed, sameMount:true, undoRedoPreserved:true};
    }
    assert.deepEqual(await freshDoc(), applied);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible()), false);
    assert.deepEqual(errors, []);
    const result = {firstDraftTimeMs, draftTimeMs, nativeNodes:labels.length, directedEdges:reconstructed.edges.length,
      progress:true, stoppedWithDraft:true, osDropThroughChromium:true, editableNodeAndConnector:true,
      modalCalls:0, undoRedo:true, freshProcessReopen:true,
      denseInputFeedback:denseError || "Editable draft available", denseGraph, restoredConnections, layout, liveDraft,
      svgExport:true, hidden:true};
    await writeFile(join(folder, "result.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({folder, ...result}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await close(app);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
