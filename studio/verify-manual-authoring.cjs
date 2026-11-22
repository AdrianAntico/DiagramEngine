const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence] = process.argv.slice(2);
if (!release || !evidence) throw Error("Use node studio/verify-manual-authoring.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "manual-authoring-"));
  const project = join(folder, "pipeline.destudio");
  const native = join(folder, "pipeline.json");
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background"], cwd: folder, env, timeout: 15000,
  });
  const watchdog = setTimeout(() => app.process().kill(), 65000);
  watchdog.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const button = name => page.getByRole("button", {name, exact: true});
    const snapshot = () => page.evaluate(() => document.getElementById("diagram").diagramEngine.Inspect());
    const state = () => page.evaluate(() => document.getElementById("diagram").diagramEngine.Save());
    const select = (nodes, edges = []) => page.evaluate(([nodes, edges]) =>
      document.getElementById("diagram").diagramEngine.Select(nodes, edges), [nodes, edges]);
    const hidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible()));
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await hidden());
      const data = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
        .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder, name + ".png"), Buffer.from(data, "base64"));
      assert.ok(await hidden());
    };
    const size = async (width, height) => {
      await app.evaluate(({BrowserWindow}, dimensions) => BrowserWindow.getAllWindows()[0].setContentSize(...dimensions), [width, height]);
      await page.waitForFunction(width => Math.abs(innerWidth - width) <= 2, width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    };
    await page.waitForFunction(() => document.querySelector("#diagram .de-desktop-workspace"));
    assert.ok(await hidden());
    await size(1330, 840);
    await app.evaluate(({dialog}, paths) => {
      const saves = [paths.project, paths.native];
      dialog.showSaveDialog = async () => ({canceled:false,filePath:saves.shift()});
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[paths.project]});
      dialog.showMessageBox = async () => ({response:0});
    }, {project, native});

    await button("Start from template").waitFor();
    const blank = await state();
    assert.deepEqual([blank.nodes, blank.edges, blank.metadata], [[], [], {}]);
    await button("Start from template").press("Enter");
    const picker = page.getByRole("dialog", {name:"Start from template"});
    await picker.getByLabel("Template").selectOption("pipeline");
    await picker.getByRole("img", {name:"Prepared data pipeline"}).waitFor();
    await capture("template-picker");
    await picker.getByRole("button", {name:"Use template"}).press("Enter");
    await page.waitForFunction(() => document.getElementById("diagram").diagramEngine.Save().nodes.length === 4);
    const seeded = await state();
    assert.equal(seeded.id, blank.id);
    assert.equal(seeded.edges.length, 3);

    await page.evaluate(() => {
      const api = document.getElementById("diagram").diagramEngine;
      window.manualEditor = api;
      const value = api.Save();
      const [source, validate] = value.nodes;
      source.id = 1;
      validate.id = "1";
      value.edges[0].source = 1;
      value.edges[0].target = "1";
      value.edges[1].source = "1";
      value.metadata = {zero:-0, precision:1.0000000000000002};
      source.NodeStyleParams.fill_end = "#334455";
      validate.NodeStyleParams.radius = 6;
      source.ports = [{id:"samples", direction:"output", side:"right", offset:0.4, label:"Samples", value_type:"samples", max_connections:null}];
      validate.ports = [{id:"observations", direction:"input", side:"left", offset:0.6, label:"Observations", value_type:"samples", max_connections:null}];
      value.edges[0].EdgeParams.source_port = "samples";
      value.edges[0].EdgeParams.target_port = "observations";
      value.edges[0].EdgeStyleParams.color = "#ec4899";
      value.edges[0].EdgeStyleParams.dash = "dashed";
      api.Update({nodes:value.nodes,edges:value.edges,metadata:value.metadata});
    });
    const before = await state();
    // Select the actual canvas object, then exercise the modal by keyboard.
    await page.locator(".react-flow__node").getByText("Prepared observations",{exact:true}).click();
    assert.deepEqual((await snapshot()).selection.nodes, [1]);
    const styles = page.getByRole("dialog", {name:"Quick styles"});
    await button("Quick styles").press("Enter");
    assert.equal(await styles.evaluate(el=>el.contains(document.activeElement)), true);
    await capture("quick-styles");
    await styles.press("Escape");
    await styles.waitFor({state:"hidden"});
    assert.equal(await button("Quick styles").evaluate(el=>el===document.activeElement),true);
    for (const [name, fill, opacity] of [
      ["Accent","#155e75",1],["Decision","#78350f",1],["Complete","#14532d",1],["Outline",null,0],["Decision","#78350f",1],
    ]) {
      await button("Quick styles").press("Enter");
      const revision = (await snapshot()).revision;
      await styles.getByRole("button", {name, exact:true}).press("Enter");
      await page.waitForFunction(revision => document.querySelector("#diagram").diagramEngine.Inspect().revision > revision, revision).catch(async error => {
        const status = await page.locator("#diagram .de-status").textContent();
        throw Error("Quick style " + name + " did not apply. " + status + " " + error.message);
      });
      await styles.waitFor({state:"hidden"});
      const applied = await snapshot();
      assert.equal(applied.revision, revision + 1);
      assert.equal(applied.document.nodes[0].NodeStyleParams.fill, fill);
      assert.equal(applied.document.nodes[0].NodeStyleParams.fill_opacity, opacity);
      assert.equal(applied.document.nodes[0].NodeStyleParams.fill_end, null);
      assert.deepEqual(applied.document.nodes[1], before.nodes[1]);
    }
    await page.locator('.react-flow__node svg [fill="#78350f"]').waitFor();

    const openCanvasTools = async () => {
      if (!await page.locator("#diagram .de-desktop-tools:popover-open").count())
        await button("Canvas tools").click();
    };
    const priorCopy = (await snapshot()).revision;
    await openCanvasTools();
    await button("Copy appearance").press("Enter");
    assert.equal((await snapshot()).revision, priorCopy);
    await page.getByRole("tab", {name:"Properties",exact:true}).click();
    const properties = page.getByRole("complementary", {name:"Diagram inspector",exact:true});
    assert.equal(await properties.getByLabel("Label",{exact:true}).inputValue(),"Prepared observations");
    const sizeControls = properties.getByRole("group",{name:"Size",exact:true});
    for (const name of ["Width","Height"]) {
      assert.ok(await sizeControls.getByRole("spinbutton",{name,exact:true}).isVisible());
    }
    const panel=page.locator('#diagram [data-workspace-panel="properties"]');
    await properties.getByText("Shape appearance",{exact:true}).click();
    const textSize=properties.getByRole("spinbutton",{name:"font_size",exact:true});
    const typeface=properties.getByRole("textbox",{name:"font_family",exact:true});
    await textSize.focus();
    await panel.evaluate(element=>{
      const field=element.querySelector('input[aria-label="font_family"]');
      const footer=element.querySelector('.de-inspector-actions');
      element.scrollTop+=field.getBoundingClientRect().top-footer.getBoundingClientRect().top-1;
    });
    await page.keyboard.press("Tab");
    assert.ok(await typeface.evaluate(field=>document.activeElement===field));
    await page.waitForFunction(()=>{
      const panel=document.querySelector('#diagram [data-workspace-panel="properties"]');
      const field=panel.querySelector('input[aria-label="font_family"]');
      const footer=panel.querySelector('.de-inspector-actions');
      return field.getBoundingClientRect().bottom<=footer.getBoundingClientRect().top+1;
    });
    const oldScroll=await panel.evaluate(element=>{
      element.scrollTop=element.scrollHeight;
      return element.scrollTop;
    });
    assert.ok(oldScroll>10);
    await page.locator(".react-flow__node").getByText("Prepared observations",{exact:true}).click();
    assert.equal(await panel.evaluate(element=>element.scrollTop),oldScroll);
    await page.locator(".react-flow__node").getByText("Validate schema",{exact:true}).click();
    await page.waitForFunction(()=>{
      const panel=document.querySelector('#diagram [data-workspace-panel="properties"]');
      return panel.scrollTop===0&&panel.querySelector('textarea[aria-label="Label"]')?.value==="Validate schema";
    });
    const widthField=sizeControls.getByRole("spinbutton",{name:"Width",exact:true});
    const previousSize=await state();
    const width=previousSize.nodes[1].NodeParams.width+24;
    await widthField.fill(String(width));
    await properties.getByRole("button",{name:"Apply properties",exact:true}).click();
    await page.waitForFunction(value=>document.getElementById("diagram").diagramEngine.Save().nodes[1].NodeParams.width===value,width);
    assert.deepEqual((await state()).edges,previousSize.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(value=>document.getElementById("diagram").diagramEngine.Save().nodes[1].NodeParams.width===value,
      previousSize.nodes[1].NodeParams.width);
    assert.deepEqual(await state(),previousSize);
    await button("Hide panel").click();
    await page.locator(".de-inspector").waitFor({state:"hidden"});
    await select(["1", before.nodes[2].id]);
    await button("Edit selection").press("Enter");
    const priorMultiEdit=await state();
    const multi = page.getByRole("complementary",{name:"Selection inspector",exact:true});
    await multi.getByText("2 shapes selected",{exact:true}).waitFor();
    assert.equal(await multi.getByRole("combobox",{name:"Selection kind",exact:true}).count(),0);
    await multi.getByText("Shape appearance",{exact:true}).waitFor();
    assert.ok(await multi.evaluate(inspector => {
      const panel=inspector.closest('[role=tabpanel]');
      return panel.scrollWidth <= panel.clientWidth+1;
    }));
    await button("Organize selection").press("Enter");
    const organization = page.locator(".de-desktop-tools:popover-open [data-de-align-tools]");
    await organization.getByRole("group",{name:"Grouping",exact:true}).waitFor();
    assert.ok(await organization.getByRole("button",{name:"Group",exact:true}).isEnabled());
    assert.ok(await organization.getByRole("button",{name:"Align left",exact:true}).isEnabled());
    assert.ok(await organization.getByRole("button",{name:"Bring selection to front",exact:true}).isEnabled());
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator(".de-desktop-tools:popover-open").waitFor({state:"hidden"});
    assert.deepEqual(await state(),priorMultiEdit);
    await openCanvasTools();
    await button("Apply appearance").press("Enter");
    const copied = await state();
    assert.equal(copied.nodes[1].NodeStyleParams.radius, 6);
    assert.deepEqual(copied.nodes.slice(1,3).map(n=>n.NodeStyleParams.fill), ["#78350f", "#78350f"]);
    assert.deepEqual(copied.edges, before.edges);
    assert.deepEqual(copied.nodes.map(({NodeStyleParams,...record})=>record), before.nodes.map(({NodeStyleParams,...record})=>record));
    await page.waitForFunction(() => !document.querySelector('button[aria-label="Undo project edit"]').disabled);
    await button("Undo project edit").click();
    await page.waitForFunction(() => document.getElementById("diagram").diagramEngine.Save().nodes[1].NodeStyleParams.fill !== "#78350f");
    await button("Redo project edit").click();
    await page.waitForFunction(() => document.getElementById("diagram").diagramEngine.Save().nodes[1].NodeStyleParams.fill === "#78350f");
    assert.deepEqual(await state(), copied);
    assert.ok(await page.evaluate(() => document.getElementById("diagram").diagramEngine === window.manualEditor));
    await capture("styled-pipeline");

    await select([], [before.edges[0].id]);
    const arrows=properties.getByRole("group",{name:"Arrows",exact:true});
    assert.ok(await arrows.getByRole("combobox",{name:"Arrow direction",exact:true}).isVisible());
    const arrowhead=arrows.getByRole("combobox",{name:"Arrowhead",exact:true});
    await arrowhead.selectOption("circle");
    await properties.getByRole("button",{name:"Apply properties",exact:true}).click();
    await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().edges[0].EdgeParams.arrowhead==="circle");
    const arrowEdit=(await state()).edges[0];
    assert.deepEqual(arrowEdit,{...copied.edges[0],EdgeParams:{...copied.edges[0].EdgeParams,arrowhead:"circle"}});
    await button("Undo project edit").click();
    await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().edges[0].EdgeParams.arrowhead==="triangle");
    assert.deepEqual(await state(),copied);
    await openCanvasTools();
    await button("Copy appearance").press("Enter");
    await select([], [before.edges[1].id]);
    await openCanvasTools();
    await button("Apply appearance").press("Enter");
    const afterEdge = await state();
    assert.equal(afterEdge.edges[1].EdgeStyleParams.color, "#ec4899");
    assert.equal(afterEdge.edges[1].EdgeStyleParams.dash, "dashed");
    assert.deepEqual(afterEdge.edges.map(({EdgeStyleParams,...record})=>record), before.edges.map(({EdgeStyleParams,...record})=>record));
    assert.deepEqual(afterEdge.nodes, copied.nodes);

    await select([1,"1"]);
    await button("Organize selection").press("Enter");
    await organization.getByRole("button",{name:"Group",exact:true}).click();
    await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().nodes.length===5);
    const grouping=await state();
    const newGroup=grouping.nodes.find(node=>!afterEdge.nodes.some(prior=>prior.id===node.id));
    assert.equal(newGroup.NodeParams.shape,"group");
    assert.deepEqual(grouping.nodes.filter(node=>node.NodeParams.parent===newGroup.id).map(node=>node.id),[1,"1"]);
    assert.deepEqual(grouping.edges,afterEdge.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().nodes.length===4);
    assert.deepEqual(await state(),afterEdge);

    await size(680, 720);
    await select(["1"]);
    await button("Quick styles").press("Enter");
    await styles.waitFor();
    assert.ok(await styles.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }));
    await capture("narrow-styles");
    await styles.press("Escape");
    await size(1330, 840);

    await button("Save project").click();
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    const saved = await state();
    await page.evaluate(() => window.studio.onProject(() => {window.manualReopened = true;}));
    await button("Open project").click();
    await page.waitForFunction(() => window.manualReopened === true);
    assert.deepEqual(await state(), saved);
    await select([], [before.edges[1].id]);
    await openCanvasTools();
    await button("Apply appearance").waitFor();
    assert.equal(await button("Apply appearance").isDisabled(), true);
    await button("Export diagram").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported.");
    const exported = JSON.parse(await readFile(native,"utf8"));
    assert.equal(exported.metadata.precision, 1.0000000000000002);
    assert.ok(Object.is(exported.metadata.zero,-0));
    assert.equal(exported.edges[0].EdgeParams.source_port,"samples");
    assert.equal(exported.edges[0].EdgeParams.target_port,"observations");
    await button("File").click();
    await button("New from sample").press("Enter");
    await page.waitForFunction(() => document.getElementById("diagram").diagramEngine.Save().nodes.length === 5);
    assert.notEqual((await state()).id, saved.id);
    const pages = await page.evaluate(() => {
      const first = document.getElementById("diagram").diagramEngine.Save();
      const host = document.createElement("section");
      host.hidden = true;
      document.body.append(host);
      const book = DiagramEngineRuntime.mountDocument(host, {format:"DiagramEngineDocument",version:1,title:"Smoke",
        pages:[first,{...first,id:"second",title:"Second page"}]});
      const ids = book.Save().pages.map(page=>page.id);
      book.Destroy();
      host.remove();
      return ids.length;
    });
    assert.equal(pages,2);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({folder, hidden:true, sizes:[1330,680], presets:4, template:true, inspectorReveal:true,propertyScrollFollowsTarget:true,focusedFieldClearsStickyFooter:true,
      sampleProject:true, multiPageSmoke:true, typedSelection:true,
      editedWidthAndArrowhead:true, groupedTypedShapes:true,
      signedZero:true, exactBinary64:true, attachedPorts:true, hostUndoRedo:true, reopened:true, export:true}, null, 2));
  } finally {
    clearTimeout(watchdog);
    await app.evaluate(({BrowserWindow}) => {for (const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
