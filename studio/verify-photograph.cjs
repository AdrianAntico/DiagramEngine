const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, photograph] = process.argv.slice(2);
if (!photograph) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY ORIGINAL_PHOTOGRAPH");

async function verify() {
  const original = await readFile(photograph);
  const sha256 = createHash("sha256").update(original).digest("hex");
  await mkdir(evidence,{recursive:true});
  const folder = await mkdtemp(join(resolve(evidence),"photo-"));
  const project = join(folder,"whiteboard.destudio");
  const binary = resolve(executable);
  const checkout = existsSync(join(dirname(binary),"resources","app")) ? [] : [resolve(__dirname)];
  let app;
  const ceiling = setTimeout(() => app?.process().kill(),100000);
  ceiling.unref();
  async function close() {
    if (!app) return;
    await app.evaluate(({app,BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
      app.exit(0);
    }).catch(() => {});
    await app.close().catch(() => {});
    app = undefined;
  }
  async function launch(profile, reopening = false) {
    app = await _electron.launch({executablePath:binary,cwd:folder,timeout:15000,
      args:[...checkout,"--studio-background","--disable-renderer-backgrounding"],
      env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)}});
    await app.evaluate(({BrowserWindow,dialog}, paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      window.setContentSize(1280,900);
      window.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[paths.open]});
      dialog.showSaveDialog = async () => ({canceled:false,filePath:paths.project});
      dialog.showMessageBox = async () => {
        throw Error("This photo workflow should not show a native dialog.");
      };
    },{open:reopening ? project : resolve(photograph),project});
    const page = await app.firstWindow();
    page.setDefaultTimeout(35000);
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    return page;
  }
  const main = "#diagram";
  const preview = "#reconstruction-preview-diagram";
  const native = (page, selector = main) => page.$eval(selector, root => root.diagramEngine.Save());
  try {
    const page = await launch("initial");
    const button = name => page.getByRole("button",{name,exact:true});
    const before = await native(page);
    await page.locator('button[data-mode="reference"]').click();
    await button("Add files").press("Enter");
    await page.waitForFunction(() => document.querySelector("#reference-preview img")?.naturalWidth === 4096);
    const started = performance.now();
    await button("Convert image").press("Enter");
    await page.getByRole("heading",{name:"Editable reconstruction"}).waitFor();
    await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled);
    const draft = await native(page,preview);
    assert.equal(draft.nodes.length,2);
    assert.equal(draft.edges.length,0);
    assert.deepEqual(await native(page),before);
    const {reference,rectification} = draft.metadata.reconstruction;
    assert.deepEqual(reference,{sha256,width:4096,height:3072,format:"WEBP"});
    assert.equal(rectification.method,"bounded_photo_resize");
    assert.deepEqual([rectification.width,rectification.height],[1200,900]);
    const image = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder,"photo-preview.png"),Buffer.from(image,"base64"));
    await button("Use this diagram").press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save()
      .metadata.reconstruction?.rectification?.method === "bounded_photo_resize");
    const applied = await native(page);
    assert.deepEqual(applied.nodes,draft.nodes);
    await page.locator("#project-undo").press("Enter");
    await page.waitForFunction(nodes => document.querySelector("#diagram").diagramEngine.Save().nodes.length === nodes,before.nodes.length);
    assert.deepEqual((await native(page)).nodes,before.nodes);
    await page.locator("#project-redo").press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length === 2);
    assert.deepEqual((await native(page)).nodes,applied.nodes);
    await button("Save project").press("Enter");
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
    const saved = JSON.parse(await readFile(project,"utf8"));
    assert.equal(saved.references[0].content,original.toString("base64"));
    const elapsedMs = Math.round(performance.now()-started);
    await close();
    const fresh = await launch("reopen",true);
    await fresh.getByRole("button",{name:"Open project",exact:true}).press("Enter");
    await fresh.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().metadata.reconstruction);
    assert.deepEqual(await native(fresh),applied);
    const receipt = {folder,source:resolve(photograph),sha256,reference,rectification,elapsedMs,
      originalSourceBytesPreserved:true,automaticPreparation:true,nativeNodes:2,nativeEdges:0,
      exactUndoRedo:true,freshProcessExactReopen:true};
    await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2)+"\n");
    console.log(JSON.stringify(receipt));
  } finally {
    clearTimeout(ceiling);
    await close();
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
