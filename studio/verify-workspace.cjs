const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence] = process.argv.slice(2);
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
    args: ["--studio-background", "--force-device-scale-factor=1.25"], cwd: folder, env, timeout: 15000,
  });
  const watchdog = setTimeout(() => { app.process().kill(); }, 65000);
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
      await page.waitForFunction(expected => Math.abs(innerWidth - expected) <= 2, width);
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
        workspace:bounds("#workspace"), canvas:bounds(".de-canvas"), tools:bounds(".de-tools"), inspector:bounds(".de-inspector")};
    });
    const native = () => page.evaluate(() => {
      const editor = document.querySelector("#diagram").diagramEngine;
      const {revision, selection, document:diagram} = editor.Inspect();
      return {same:editor === window.verifiedEditor, revision, selection, diagram, viewport:editor.flow.getViewport()};
    });

    await page.waitForFunction(() => document.querySelector("#diagram .de-desktop-workspace"));
    assert.ok(await isHidden());
    await size(1360,860);
    await button("Fit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.flow?.getViewport);
    await settle();
    await page.evaluate(() => {
      const editor = document.querySelector("#diagram").diagramEngine;
      window.verifiedEditor = editor;
      editor.Select([editor.Save().nodes[0].id]);
    });
    await button("Diagram properties").click();
    const inspector = page.getByRole("complementary", {name:"Diagram inspector"});
    const title = inspector.getByLabel("Title",{exact:true});
    await title.fill("Unapplied inspector draft");
    const before = await native();
    const standard = await geometry();
    assert.ok(standard.dpr > 1);
    assert.ok(standard.canvas.height > 350, JSON.stringify(standard));
    assert.equal(standard.inspector.overflow,"visible");
    assert.equal(standard.tools.overflow,"visible");
    await capture("standard");

    const propertyDivider = page.getByRole("separator",{name:"Resize properties panel"});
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
    await inspector.getByText("ThemeParams",{exact:true}).click();
    await inspector.getByText("LayoutParams",{exact:true}).click();
    await inspector.getByText("Metadata / supplied JSON data",{exact:true}).click();
    await settle();
    const expanded = await geometry();
    assert.ok(expanded.workspace.scroll > expanded.workspace.client);
    assert.equal(expanded.inspector.overflow,"visible");
    await capture("properties-expanded");

    const sizes = [];
    for (const [label,width,height] of [["wide",1740,900],["short",1080,420],["narrow",590,720]]) {
      await size(width,height);
      const result = await geometry();
      assert.ok(result.bodyScroll <= result.width + 1, JSON.stringify(result));
      assert.ok(result.inspector.height > 0 && result.canvas.height > 0,JSON.stringify(result));
      assert.equal(result.tools.overflow,"visible");
      assert.equal(await title.inputValue(),"Unapplied inspector draft");
      assert.ok(await inspector.locator('details[data-workspace-section=ThemeParams]').evaluate(el=>el.open));
      const after = await native();
      assert.ok(after.same);
      assert.equal(after.revision,before.revision);
      assert.deepEqual(after.diagram,before.diagram);
      assert.deepEqual(after.viewport,before.viewport);
      assert.deepEqual(after.selection,before.selection);
      sizes.push({label,...result});
      if (label === "narrow") await capture("narrow-properties");
      await page.evaluate(()=>document.querySelector("#workspace").scrollTo(0,0));
      await capture(label);
    }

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
    await button("Compare").click();
    await capture("compare");
    await page.waitForFunction(async () => (await window.studio.workspacePreferences()).mode === "reference");
    const preferences = JSON.parse(await readFile(join(profile,"workspace.json"),"utf8"));
    assert.equal(preferences.mode,"reference");
    assert.ok(preferences.sections.ThemeParams && preferences.sections.LayoutParams && preferences.sections.metadata);
    assert.ok(preferences.splitHeight > stackedStart && preferences.splitWidth < 35);

    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.reload());
    await page.waitForFunction(() => document.querySelector("#workspace").dataset.mode === "reference" &&
      document.querySelector('#diagram details[data-workspace-section=ThemeParams]')?.open);
    assert.equal(await page.getByRole("separator",{name:"Resize properties panel"}).getAttribute("aria-valuenow"),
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
    console.log(JSON.stringify({folder, hidden:true, standard, expanded, sizes, preferences,
      nativeSaveReopen:true, exact:true, nodes:saved.nodes.length, edges:saved.edges.length},null,2));
  } finally {
    clearTimeout(watchdog);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
