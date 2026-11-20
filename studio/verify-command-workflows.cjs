const assert = require("node:assert/strict");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [application, destination, fixture, mode = "candidate"] = process.argv.slice(2);
if (!application || !destination || !fixture || !["baseline", "candidate"].includes(mode))
  throw Error("Use PORTABLE_OR_STUDIO EVIDENCE NESTED_FIXTURE baseline|candidate");

const privateElectron = process.env.DIAGRAMENGINE_STUDIO_ELECTRON;
const executable = privateElectron || resolve(application, "DiagramEngine Studio.exe");
const wanted = ["New blank project", "New from sample", "Save project as", "Import diagram as new project",
  "Import reference", "Open source file", "Generate from diagram", "Build diagram", "Review build"];

async function session(folder, operation) {
  const profile = await mkdtemp(join(folder, "profile-"));
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [...(privateElectron ? [resolve(application)] : []), "--studio-background"];
  const app = await _electron.launch({executablePath:executable, args, env, cwd:folder, timeout:15000});
  const watchdog = setTimeout(() => app.process().kill(), 55000);
  watchdog.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const hidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible()));
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await hidden());
      const png = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
        .webContents.capturePage(undefined, {stayHidden:true, stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder, name + ".png"), Buffer.from(png,"base64"));
    };
    const dialog = page.getByRole("dialog",{name:"Commands",exact:true});
    const search = dialog.getByRole("combobox");
    const findCommand = async text => {
      await page.keyboard.press("Control+Shift+p");
      await search.fill(text);
      return dialog.getByRole("option").filter({hasText:text});
    };
    const command = async text => {
      const options = await findCommand(text);
      assert.equal(await options.count(), 1, "Discover one available command for " + text);
      await page.keyboard.press("Enter");
      await dialog.waitFor({state:"hidden"});
    };
    const snapshot = () => page.evaluate(() => document.querySelector("#diagram").diagramEngine.Save());
    const ready = () => page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await ready();
    assert.ok(await hidden());
    await operation({app, page, findCommand, command, snapshot, capture});
    assert.ok(await hidden());
    assert.deepEqual(errors, []);
  } finally {
    try {
      await app.evaluate(({dialog}) => { dialog.showMessageBox = async () => ({response:2}); });
      await app.close();
    } finally { clearTimeout(watchdog); }
  }
}
const fitIndependent = ({ViewportParams, ...document}) => document;
const status = page => page.locator("#status");
const projectState = page => page.locator("#project-save-state");
const waitProjectState = (page, wanted) =>
  page.waitForFunction(text => document.querySelector("#project-save-state").textContent === text, wanted);
const waitLabel = (page, wanted) => page.waitForFunction(text =>
  document.querySelector("#diagram").diagramEngine.Save().nodes.some(node => node.id === 0 && node.label === text), wanted);

(async () => {
  await mkdir(resolve(destination), {recursive:true});
  const folder = await mkdtemp(join(resolve(destination), "command-workflow-"));
  const saved = join(folder, "reviewed-workflow.destudio");
  const source = join(folder, "prepared-source.py");
  const old = await readFile(fixture, "utf8").then(JSON.parse);
  let persisted, expectedSource;
  const report = {mode, catalog:[], fixture:resolve(fixture)};
  await session(folder, async ({app, page, findCommand, command, snapshot, capture}) => {
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(1220,850));
    for (const name of wanted) {
      const available = !!await (await findCommand(name)).count();
      report.catalog.push({name, available});
      await page.keyboard.press("Escape");
    }
    if (mode === "baseline") {
      assert.ok(report.catalog.every(item => !item.available));
      return;
    }
    assert.ok(report.catalog.every(item => item.available), JSON.stringify(report.catalog));
    const chooser = {open:[resolve(fixture), source], save:[null,saved]};
    await app.evaluate(({dialog}, chooser) => {
      const messages = [];
      globalThis.workflowMessages = messages;
      dialog.showOpenDialog = async (_window, options) => {
        const path = chooser.open.shift();
        messages.push(options.title);
        return path ? {canceled:false, filePaths:[path]} : {canceled:true};
      };
      dialog.showSaveDialog = async () => {
        const path = chooser.save.shift();
        return path ? {canceled:false, filePath:path} : {canceled:true};
      };
      let trust = 0;
      dialog.showMessageBox = async (_window, options) => {
        messages.push(options.message);
        if (options.message === "Run this project's code?") return {response:trust++ > 0 ? 1 : 0};
        if (options.message === "Replace the current source?") return {response:1};
        if (options.message === "Save changes to this Studio project?") return {response:0};
        throw Error("Unexpected dialog " + options.message);
      };
    }, chooser);

    await (await findCommand("Save project as")).waitFor();
    await capture("project-commands");
    await page.keyboard.press("Escape");
    await command("New blank project");
    await page.getByRole("button",{name:"Start from template"}).waitFor();
    assert.equal((await snapshot()).nodes.length, 0);
    await command("Import diagram as new project");
    await waitLabel(page, "Intake");
    assert.deepEqual(fitIndependent(await snapshot()), fitIndependent(old));

    await page.locator("#diagram").getByRole("region",{name:"Diagram canvas",exact:true}).press("Control+f");
    const find = page.getByRole("searchbox",{name:"Find diagram content"});
    await find.fill("number 0");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Inspect().selection.nodes[0] === 0);
    await page.keyboard.press("Control+f");
    await page.keyboard.press("Escape");
    await page.keyboard.press("F2");
    const label = page.getByRole("textbox",{name:"Direct label",exact:true});
    await label.fill("Intake and review");
    await page.keyboard.press("Control+Enter");
    await waitLabel(page, "Intake and review");

    await command("New from sample");
    await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Unsaved changes");
    assert.equal((await snapshot()).id, old.id);
    await command("Undo project edit");
    await waitLabel(page, "Intake");
    await command("Redo project edit");
    await waitLabel(page, "Intake and review");

    await command("Generate from diagram");
    const code = page.locator("#source .cm-content");
    assert.equal(await page.locator("#workspace").getAttribute("data-mode"), "code");
    await page.waitForFunction(() => document.querySelector("#source .cm-content").textContent.includes("Intake and review"));
    const generated = await page.evaluate(() => document.querySelector("#diagram").diagramEngine.Code("python"));
    expectedSource = generated + "\n# Opened through the command palette\n";
    await writeFile(source, expectedSource);
    await page.getByRole("button",{name:"Diagram",exact:true}).press("Enter");
    await command("Open source file");
    assert.equal(await page.locator("#workspace").getAttribute("data-mode"), "code");
    await page.waitForFunction(() => document.querySelector("#source .cm-content").textContent.includes("Opened through the command palette"));
    assert.ok(await code.evaluate(element => element === document.activeElement));
    await command("Build diagram");
    await page.waitForFunction(() => document.querySelector("#status").textContent === "Build cancelled.");
    assert.equal((await snapshot()).id, old.id);
    await command("Build diagram");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("Build complete."));
    const expected = structuredClone(old);
    expected.nodes.find(node => node.id === 0).label = "Intake and review";
    persisted = await snapshot();
    assert.deepEqual(fitIndependent(persisted), fitIndependent(expected));
    assert.ok(Object.is(persisted.metadata.zero, -0));

    await command("Save project as");
    await waitProjectState(page, "Unsaved changes");
    await assert.rejects(readFile(saved), {code:"ENOENT"});
    await command("Save project as");
    await waitProjectState(page, "Saved");
    const messages = await app.evaluate(() => globalThis.workflowMessages);
    assert.ok(messages.includes("Save changes to this Studio project?"));
    assert.equal(messages.filter(message => message === "Run this project's code?").length, 2);
    assert.ok(messages.includes("Replace the current source?"));
    assert.equal(JSON.parse(await readFile(saved,"utf8")).source, expectedSource);
    await capture("saved-code-workspace");
    report.trustPromptCount = 2;
    report.saveCancellationPreserved = true;
  });

  if (mode === "candidate") await session(folder, async ({app, page, command, snapshot}) => {
    await app.evaluate(({dialog}, source) => {
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[source]});
    }, saved);
    await command("Open project");
    await waitProjectState(page, "Saved");
    assert.deepEqual(await snapshot(), persisted);
    await page.getByRole("button",{name:"Code",exact:true}).press("Enter");
    await page.locator("#source .cm-content").press("Control+End");
    assert.equal(await page.evaluate(async () => JSON.parse((await window.studio.state()).project).source), expectedSource);
    await page.waitForFunction(() => document.querySelector("#source .cm-content").textContent.includes("Opened through the command palette"));
    report.nativeFreshReopen = true;
    report.sourceFreshReopen = true;
  });
  await writeFile(join(folder,"report.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify({folder,...report}));
})().catch(error=>{console.error(error);process.exitCode=1;});
