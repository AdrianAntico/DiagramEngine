const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, scale="1.25"] = process.argv.slice(2);
if (!release || !evidence) throw Error("Use node studio/verify-workspace.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "workspace-"));
  const profile = join(folder, "profile");
  const project = join(folder, "approval.destudio");
  const exported = join(folder, "approval.json");
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: profile};
  for (const key of ["ELECTRON_RUN_AS_NODE", "DIAGRAMENGINE_PYTHON", "DIAGRAMENGINE_RSCRIPT"]) delete env[key];
  const app = await _electron.launch({
    executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
      "--force-device-scale-factor="+scale], cwd: folder, env, timeout: 15000,
  });
  const watchdog = setTimeout(() => { app.process().kill(); }, 105000);
  watchdog.unref();

  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const button = name => page.getByRole("button", {name, exact: true});
    const isHidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible()));
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    const size = async (width, height) => {
      await app.evaluate(({BrowserWindow}, [w,h]) => BrowserWindow.getAllWindows()[0].setContentSize(w,h), [width,height]);
      await page.waitForFunction(([w,h]) => Math.abs(innerWidth-w)<=2 && Math.abs(innerHeight-h)<=2, [width,height]);
      await settle();
    };
    const capture = async name => {
      await settle();
      assert.ok(await isHidden());
      const shot = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
        .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder, name + ".png"), Buffer.from(shot,"base64"));
      assert.ok(await isHidden());
    };
    const geometry = () => page.evaluate(() => {
      const bounds = query => {
        const el = document.querySelector(query), rect = el.getBoundingClientRect(), style = getComputedStyle(el);
        return {width:rect.width,height:rect.height,scroll:el.scrollHeight,
          x:rect.x,y:rect.y,overflow:style.overflowY,client:el.clientHeight};
      };
      return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,bodyScroll:document.documentElement.scrollWidth,
        workspace:bounds("#workspace"), canvas:bounds(".de-canvas"), tools:bounds(".de-tools"), inspector:bounds('.de-properties [role=tabpanel]:not([hidden])')};
    });
    const native = () => page.evaluate(() => {
      const editor = document.querySelector("#diagram").diagramEngine;
      const {revision, selection, document:diagram} = editor.Inspect();
      return {same:editor === window.verifiedEditor, revision, selection, diagram, viewport:editor.flow.getViewport()};
    });
    const visibleShapeIds = () => page.evaluate(() => {
      const canvas=document.querySelector("#diagram .de-canvas"),surface=canvas.getBoundingClientRect();
      return [...canvas.querySelectorAll(".react-flow__node")].filter(shape=>{
        const label=shape.querySelector(".de-node-label");
        if(!label?.textContent?.trim())return false;
        const box=label.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
        if(x<=surface.left||x>=surface.right||y<=surface.top||y>=surface.bottom)return false;
        return document.elementFromPoint(x,y)?.closest(".react-flow__node")===shape;
      }).map(shape=>shape.dataset.id);
    });

    await page.waitForFunction(() => document.querySelector("#diagram .de-desktop-workspace"));
    assert.ok(await isHidden());
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
    await size(1360,860);
    await button("File").click();
    await button("New from sample").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
    await button("Fit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.flow?.getViewport);
    await settle();
    await page.evaluate(() => {
      const editor = document.querySelector("#diagram").diagramEngine;
      window.verifiedEditor = editor;
      editor.Select([editor.Save().nodes[0].id]);
    });
    const inspector = page.getByRole("complementary", {name:"Diagram inspector"});
    await page.getByRole("tab",{name:"Properties",exact:true}).click();
    await inspector.getByText("Shape properties",{exact:true}).waitFor();
    await inspector.getByLabel("Label",{exact:true}).waitFor();
    assert.equal(await inspector.getByLabel("Identity type",{exact:true}).isVisible(),false);
    await button("Canvas tools").click();
    await button("Diagram properties").click();
    const title = inspector.getByLabel("Title",{exact:true});
    await title.fill("Unapplied inspector draft");
    const before = await native();
    const standard = await geometry();
    assert.ok(Math.abs(standard.dpr - Number(scale)) < .01);
    assert.ok(standard.canvas.height >= 300 && standard.canvas.y+standard.canvas.height<=standard.workspace.y+standard.workspace.client+2,JSON.stringify(standard));
    assert.equal(standard.inspector.overflow,"auto");
    assert.equal(standard.tools.overflow,"visible");
    await capture("standard");
    const toolTrigger = button("Canvas tools");
    await toolTrigger.click();
    const canvasTools = page.locator("#diagram [popover]:popover-open");
    assert.ok(await canvasTools.evaluate(panel => {
      const bounds = panel.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight && bounds.right <= innerWidth;
    }));
    await page.keyboard.press("Escape");
    await canvasTools.waitFor({state:"hidden"});
    assert.ok(await toolTrigger.evaluate(button => document.activeElement === button));
    await button("Tools").click();
    await button("Keyboard shortcuts").click();
    await page.locator("#shortcuts-dialog").waitFor();
    await page.keyboard.press("Escape");

    const propertyDivider = page.getByRole("separator",{name:"Resize authoring panel"});
    const original = standard.inspector.width;
    await propertyDivider.press("Shift+ArrowLeft");
    await settle();
    assert.ok((await geometry()).inspector.width > original + 30);
    const grip = await propertyDivider.boundingBox();
    await page.mouse.move(grip.x + grip.width/2, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width/2 + 75, grip.y + 20, {steps:4});
    await page.mouse.up();
    await settle();
    assert.ok((await geometry()).inspector.width < original + 110);
    for (const field of ["ThemeParams","LayoutParams","metadata"])
      await inspector.locator('details[data-workspace-section="'+field+'"] > summary').click();
    await settle();
    const expanded = await geometry();
    assert.ok(expanded.inspector.scroll > expanded.inspector.client);
    assert.equal(expanded.inspector.overflow,"auto");
    assert.equal(expanded.canvas.height,standard.canvas.height);
    assert.equal(expanded.canvas.y,standard.canvas.y);
    assert.ok(await inspector.getByRole("button",{name:"Apply properties",exact:true}).evaluate(button=>{
      const panel=button.closest('[role=tabpanel]');
      panel.scrollTop=0;
      const box=button.getBoundingClientRect(), view=panel.getBoundingClientRect();
      return getComputedStyle(button.closest("footer")).position==="sticky"&&
        box.top>=view.top&&box.bottom<=view.bottom+1;
    }));
    await capture("properties-expanded");

    const layersTab=page.getByRole("tab",{name:"Layers",exact:true});
    await layersTab.click();
    await layersTab.press("ArrowRight");
    assert.equal(await page.getByRole("tab",{name:"Shape library",exact:true}).getAttribute("aria-selected"),"true");
    await page.getByRole("tab",{name:"Properties",exact:true}).click();
    const sizes = [];
    for (const [label,width,height] of [["narrow",620,720],["tablet",768,768],["desktop",1366,768],["mid",1440,900],["wide",1920,1080]]) {
      await size(width,height);
      const result = await geometry();
      assert.ok(result.bodyScroll <= result.width + 1, JSON.stringify(result));
      assert.ok(result.inspector.height > 0 && result.canvas.height > 0,JSON.stringify(result));
      const dock=await propertyDivider.getAttribute("aria-orientation");
      if(label==="narrow"){
        assert.equal(dock,"horizontal");
        const dockBefore=result.inspector.height;
        await propertyDivider.press("Shift+ArrowUp");
        await settle();
        assert.ok((await geometry()).inspector.height>dockBefore+12);
      }
      const geometryBefore=await geometry();
      const visibleByPanel={};
      for (const tab of ["Layers","Shape library","Find","Properties"]) {
        const trigger=page.getByRole("tab",{name:tab,exact:true});
        await trigger.click();
        assert.equal(await trigger.getAttribute("aria-selected"),"true");
        await settle();
        const now=await geometry();
        assert.ok(now.canvas.height>=110 && now.canvas.y >= now.workspace.y-1 &&
          now.canvas.y+now.canvas.height<=now.workspace.y+now.workspace.client+2,JSON.stringify(now));
        assert.equal(now.canvas.y,geometryBefore.canvas.y);
        assert.equal(now.canvas.height,geometryBefore.canvas.height);
        visibleByPanel[tab]=await visibleShapeIds();
        assert.ok(visibleByPanel[tab].length>0,JSON.stringify({label,tab,canvas:now.canvas,viewport:(await native()).viewport}));
        if(label==="narrow" && tab==="Layers") await capture("narrow-layers");
      }
      assert.equal(await title.inputValue(),"Unapplied inspector draft");
      assert.ok(await inspector.locator('details[data-workspace-section=ThemeParams]').evaluate(el=>el.open));
      const after = await native();
      assert.ok(after.same);
      assert.equal(after.revision,before.revision);
      assert.deepEqual(after.diagram,before.diagram);
      assert.equal(after.viewport.zoom,before.viewport.zoom);
      if(label==="wide")assert.deepEqual(after.viewport,before.viewport);
      assert.deepEqual(after.selection,before.selection);
      sizes.push({label,...result,visibleByPanel,displayedViewport:after.viewport});
      if (label === "narrow") await capture("narrow-properties");
      await page.evaluate(()=>document.querySelector("#workspace").scrollTo(0,0));
      await capture(label);
    }

    await size(620,720);
    await page.getByRole("tab",{name:"Layers",exact:true}).click();
    await button("Fit").click();
    await page.waitForFunction(()=>{
      const canvas=document.querySelector(".de-canvas").getBoundingClientRect();
      return [...document.querySelectorAll(".react-flow__node")].some(node=>{
        const bounds=node.getBoundingClientRect(),x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
        return x>canvas.left&&x<canvas.right&&y>canvas.top&&y<canvas.bottom;
      });
    });
    await capture("narrow-layers-fitted");
    await page.getByRole("tab",{name:"Properties",exact:true}).click();
    await button("Split").click();
    const divider = page.getByRole("separator",{name:"Resize workspace panes"});
    assert.equal(await divider.getAttribute("aria-orientation"),"horizontal");
    const stackedStart = Number(await divider.getAttribute("aria-valuenow"));
    await divider.press("Shift+ArrowDown");
    assert.ok(Number(await divider.getAttribute("aria-valuenow")) > stackedStart);
    await settle();
    const panelHeight = await page.locator("#code-pane").evaluate(el=>el.clientHeight);
    await divider.press("Home");
    await settle();
    const reduced = await page.locator("#code-pane").evaluate(el=>el.clientHeight);
    assert.ok(reduced < panelHeight - 20, JSON.stringify({panelHeight,reduced,aria:await divider.getAttribute("aria-valuenow")}));
    await divider.press("Shift+ArrowDown");
    await divider.press("Shift+ArrowDown");
    await divider.press("Shift+ArrowDown");
    await divider.press("Shift+ArrowDown");
    await size(1480,840);
    assert.equal(await divider.getAttribute("aria-orientation"),"vertical");
    await divider.press("Shift+ArrowLeft");
    await button("Generate from diagram").click();
    assert.ok((await page.locator(".cm-content").textContent()).includes("diagramengine"));
    await capture("split");
    await button("Code").click();
    await capture("code");
    await page.locator('.tabs [data-mode="reference"]').click();
    await capture("compare");
    await page.waitForFunction(async () => (await window.studio.workspacePreferences()).mode === "reference");
    const preferences = JSON.parse(await readFile(join(profile,"workspace.json"),"utf8"));
    assert.equal(preferences.mode,"reference");
    assert.ok(preferences.sections.ThemeParams && preferences.sections.LayoutParams && preferences.sections.metadata);
    assert.ok(preferences.splitHeight > stackedStart && preferences.splitWidth < 35);
    assert.ok(preferences.propertiesHeight > 34 && preferences.dock === "properties");

    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.reload());
    await page.waitForFunction(() => document.querySelector("#workspace").dataset.mode === "reference" &&
      document.querySelector('#diagram details[data-workspace-section=ThemeParams]')?.open);
    assert.equal(await page.getByRole("separator",{name:"Resize authoring panel"}).getAttribute("aria-valuenow"),
      String(preferences.properties));
    assert.deepEqual(await page.evaluate(()=>window.studio.workspacePreferences()),preferences);
    await page.locator('.tabs button[data-mode="visual"]').click();

    await app.evaluate(({dialog}, paths) => {
      const saves = [paths.project,paths.exported];
      dialog.showSaveDialog = async () => ({canceled:false,filePath:saves.shift()});
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[paths.project]});
      dialog.showMessageBox = async () => ({response:0});
    },{project,exported});
    await button("Add node").click();
    await button("Add connection").click();
    const dialog = page.getByRole("dialog",{name:"Create connection"});
    await dialog.getByLabel("Connection source",{exact:true}).selectOption({index:1});
    await dialog.getByLabel("Connection target",{exact:true}).selectOption({index:0});
    await dialog.getByLabel("Connection label",{exact:true}).fill("Verified route");
    await dialog.getByRole("button",{name:"Create connection",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.some(item => item.label === "Verified route"));
    await button("Undo project edit").click();
    await page.waitForFunction(()=>!document.querySelector("#diagram").diagramEngine.Save().edges.some(item => item.label === "Verified route"));
    await button("Redo project edit").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.some(item => item.label === "Verified route"));
    await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Update({metadata:{zero:-0,precision:1.0000000000000002}}));
    await button("Save project").click();
    await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent === "Saved");
    const saved = (await native()).diagram;
    await page.evaluate(()=>window.studio.onProject(()=>{window.workspaceReopened = true;}));
    await button("Open project").click();
    await page.waitForFunction(()=>window.workspaceReopened);
    assert.deepEqual((await native()).diagram,saved);
    assert.ok(await page.evaluate(()=>Object.is(document.querySelector("#diagram").diagramEngine.Save().metadata.zero,-0)));
    await button("Export diagram").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent === "Diagram exported.");
    const exact = JSON.parse(await readFile(exported,"utf8")).metadata;
    assert.equal(exact.precision,1.0000000000000002);
    assert.ok(Object.is(exact.zero,-0));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({folder, hidden:true, scale, standard, expanded, sizes, preferences,
      nativeSaveReopen:true, exact:true, nodes:saved.nodes.length, edges:saved.edges.length},null,2));
  } finally {
    clearTimeout(watchdog);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
