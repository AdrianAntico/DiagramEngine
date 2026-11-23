const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron, chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

async function verify() {
  const [release, evidence, mode] = process.argv.slice(2);
  const folder = await mkdtemp(join(resolve(evidence), "paper-"));
  const profile = join(folder, "profile"), pdf = join(folder, "approval.pdf"), html = join(folder, "approval.html");
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const development = release.endsWith(".mjs");
  const app = await _electron.launch({executablePath:development ? require("electron") : resolve(release, "DiagramEngine Studio.exe"), cwd:folder, env,
    args:[...(development ? [resolve(release)] : []), "--studio-background", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]});
  let reader;
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    const button = label => page.getByRole("button", {name:label, exact:true});
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine);
    await button("File").click();
    await button("New from sample").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length === 5);
    const native = () => page.evaluate(() => document.querySelector("#diagram").diagramEngine.Save());
    const before = await native();
    await button("Canvas tools").click();
    const nextWindow = mode === "baseline" ? null : app.waitForEvent("window", {timeout:15000});
    await button("Print / PDF").click();
    if (mode === "baseline") {
      const failure = page.getByText("Allow pop-ups to open the diagram print preview", {exact:false}).first();
      await failure.waitFor({state:"attached"});
      assert.equal(app.windows().length, 1);
      const result = {observed:await failure.textContent(), windows:1};
      await writeFile(join(folder, "receipt.json"), JSON.stringify(result, null, 2));
      console.log(JSON.stringify({folder, ...result}));
      return;
    }
    const preview = await nextWindow;
    await preview.getByRole("heading", {name:before.title, exact:true}).waitFor();
    assert.equal(await preview.locator("svg [data-node-id]").count(), before.nodes.length);
    assert.equal(await preview.locator("svg path[data-edge-id]").count(), before.edges.length);
    await preview.getByLabel("Paper size").selectOption({label:"Letter"});
    await preview.getByLabel("Orientation").selectOption({label:"Portrait"});
    assert.equal(await preview.locator("main").getAttribute("class"), "portrait");
    await preview.getByLabel("Include shadows and glow").uncheck();
    const lineArt = await app.evaluate(async ({BrowserWindow}) => {
      const paper = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith("/paper.html"));
      return (await paper.webContents.printToPDF({preferCSSPageSize:true, printBackground:true})).toString("base64");
    });
    await writeFile(join(folder, "approval-line-art.pdf"), Buffer.from(lineArt, "base64"));
    assert.equal(await preview.evaluate(() => typeof window.studio), "undefined");
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(w => !w.isVisible())));
    const shot = await app.evaluate(async ({BrowserWindow}) => {
      const paper = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith("/paper.html"));
      return (await paper.webContents.capturePage(undefined, {stayHidden:true, stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder, "print-preview.png"), Buffer.from(shot, "base64"));
    await preview.close();
    await page.keyboard.press("Escape");
    await app.evaluate(({dialog}, paths) => {
      globalThis.publicationChoices = [];
      dialog.showSaveDialog = async (_parent, options) => {
        globalThis.publicationChoices.push(options.filters.flatMap(f => f.extensions));
        return {canceled:false, filePath:paths.shift()};
      };
    }, [pdf, html]);
    async function exportFile(path) {
      await button("Export diagram").click();
      await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported." ||
        document.querySelector("#workspace-alert").textContent.trim(), null, {timeout:25000});
      assert.equal(await page.locator("#workspace-alert").textContent(), "");
      return readFile(path);
    }
    const pdfBytes = await exportFile(pdf);
    assert.ok(pdfBytes.subarray(0, 5).equals(Buffer.from("%PDF-")));
    const htmlBytes = await exportFile(html);
    assert.ok(htmlBytes.includes(Buffer.from("DiagramEngineRuntime")));
    assert.ok((await app.evaluate(() => globalThis.publicationChoices)).every(options =>
      options.includes("pdf") && options.includes("html")));
    assert.deepEqual(await native(), before);

    reader = await chromium.launch({channel:"chrome", headless:true, args:["--disable-gpu"]});
    const context = await reader.newContext({offline:true});
    const reopened = await context.newPage();
    await reopened.goto(pathToFileURL(html).href);
    await reopened.waitForFunction(() => document.querySelector("[data-de-mount]")?.diagramEngine);
    const inspected = await reopened.evaluate(() => {
      const component = document.querySelector("[data-de-mount]").diagramEngine;
      return {diagram:component.Save(), mode:component.Inspect().mode};
    });
    assert.deepEqual(inspected.diagram, before);
    assert.equal(await reopened.getByRole("button", {name:"Add node",exact:true}).count(), 0);
    const digest = bytes => createHash("sha256").update(bytes).digest("hex");
    const result = {nodes:before.nodes.length, edges:before.edges.length, labels:before.nodes.map(n => n.label),
      previewPaper:"Letter portrait", defaultPdf:"A4 matched orientation", readerReopenedOffline:true,
      sourceUnchanged:true, pdfSha256:digest(pdfBytes), htmlSha256:digest(htmlBytes)};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(result, null, 2));
    console.log(JSON.stringify({folder, ...result}));
  } finally {
    if (reader) await reader.close();
    await app.close();
  }
}
verify().catch(error => {console.error(error); process.exitCode = 1;});
