const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, stat, writeFile} = require("node:fs/promises");
const {performance} = require("node:perf_hooks");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [checkout, evidence, fixture, mode = "candidate"] = process.argv.slice(2);
if (!checkout || !evidence || !fixture || !["candidate", "baseline"].includes(mode))
  throw Error("Use node studio/verify-reattach.cjs CHECKOUT EVIDENCE FIXTURE [baseline|candidate]");

const numberGateway = "n-00340032";
const textGateway = "s-00340032";
const named = (scope, role, name) => scope.getByRole(role, {name, exact: true});
const equalTime = start => Math.round(performance.now() - start);

async function main() {
  const folder = await mkdtemp(join(resolve(evidence), "reattach-" + mode + "-"));
  console.log(folder);
  const project = join(folder, "metrology.destudio");
  const paths = ["metrology.svg", "metrology.py", "metrology.R", "metrology.pptx"].map(name => join(folder, name));
  const installed = async (profile, opens, saves) => {
    const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, profile)};
    delete env.ELECTRON_RUN_AS_NODE;
    const app = await _electron.launch({
      executablePath: resolve(checkout, "studio/node_modules/electron/dist/electron.exe"),
      args: [resolve(checkout, "studio"), "--studio-background", "--disable-renderer-backgrounding"],
      cwd: folder, env, timeout: 15000,
    });
    const watchdog = setTimeout(() => app.process().kill(), 65000);
    watchdog.unref();
    try {
      const page = await app.firstWindow();
      page.setDefaultTimeout(6500);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const button = name => named(page, "button", name);
      const canvas = named(page.locator("#diagram"), "region", "Diagram canvas");
      const inspect = () => page.evaluate(() => document.querySelector("#diagram").diagramEngine.Inspect());
      const select = (nodes, edges) => page.evaluate(([nodes, edges]) =>
        document.querySelector("#diagram").diagramEngine.Select(nodes, edges), [nodes, edges]);
      const ready = () => page.waitForFunction(() =>
        document.querySelector("#diagram .de-desktop-workspace")?.dataset.canvasState === "complete");
      const hidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible()));
      const size = async (width, height) => {
        await app.evaluate(({BrowserWindow}, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [width, height]);
        await page.waitForFunction(w => Math.abs(innerWidth - w) <= 2, width);
      };
      const capture = async name => {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.ok(await hidden());
        const image = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
          .webContents.capturePage(undefined, {stayHidden: true, stayAwake: false})).toPNG().toString("base64"));
        await writeFile(join(folder, name + ".png"), Buffer.from(image, "base64"));
      };
      const close = async () => {
        try {
          assert.ok(await hidden());
          assert.deepEqual(errors, []);
        } finally {
          try { await app.close(); } finally { clearTimeout(watchdog); }
        }
      };
      await app.evaluate(({dialog}, {opens, saves}) => {
        dialog.showOpenDialog = async () => ({canceled: false, filePaths: [opens.shift()]});
        dialog.showSaveDialog = async () => ({canceled: false, filePath: saves.shift()});
        dialog.showMessageBox = async (_window, {buttons}) =>
          ({response: Math.max(0, buttons.findIndex(label => ["One editable slide", "Discard unsaved changes"].includes(label)))});
      }, {opens, saves});
      await ready();
      await size(1300, 900);
      assert.ok(await hidden());
      return {app, page, canvas, button, inspect, select, ready, size, capture, close};
    } catch (error) {
      try { await app.close(); } finally { clearTimeout(watchdog); }
      throw error;
    }
  };
  const waitTarget = (page, value) => page.waitForFunction(target =>
    document.querySelector("#diagram").diagramEngine.Save().edges.find(edge => edge.id === 71)?.target === target, value);
  const open = async (session, title) => {
    await session.button("Open project").press("Enter");
    await session.page.waitForFunction(title => document.querySelector("#diagram").diagramEngine.Save().title === title, title);
    await session.ready();
  };

  const title = "Cryogenic metrology handoff";
  const receipt = {mode, electron: null, narrowerViewport: 620, refusals: []};
  let edited;
  const active = await installed("author", [resolve(fixture)], [project, ...paths]);
  try {
    const {page, canvas, button, inspect, select, size, capture} = active;
    receipt.electron = await active.app.evaluate(() => process.versions.electron);
    await open(active, title);
    await button("Fit").press("Enter");
    await select([], [71]);
    const before = (await inspect()).document;
    const gateway = page.locator('.react-flow__node[data-id="' + numberGateway + '"]');
    const inline = gateway.locator(".de-port-label");
    const badgeOverlapsLabel = () => inline.evaluate(badge => {
      const range = document.createRange();
      range.selectNodeContents(badge.parentElement.querySelector(".de-node-label"));
      const label = range.getBoundingClientRect(), rect = badge.getBoundingClientRect();
      return getComputedStyle(badge).visibility === "visible" &&
        label.left < rect.right && rect.left < label.right && label.top < rect.bottom && rect.top < label.bottom;
    });
    await inline.waitFor({state: "attached"});
    if (mode === "baseline") {
      assert.ok(await badgeOverlapsLabel());
      await capture("baseline-overlapping-label");
    } else {
      assert.equal(await badgeOverlapsLabel(), false);
      await gateway.locator('.react-flow__handle[data-handleid="p-verify"]').hover();
      assert.equal(await inline.evaluate(badge =>
        getComputedStyle(badge).visibility === "visible" &&
        badge.getBoundingClientRect().right < badge.parentElement.getBoundingClientRect().left), true);
      assert.equal(await badgeOverlapsLabel(), false);
      await capture("candidate-port-inspection");
      await button("Fit").hover();
      assert.equal(await inline.evaluate(badge => getComputedStyle(badge).visibility), "hidden");
      assert.match(await gateway.locator(".de-port-description").textContent(), /Validation inlet : calibration-result/);
    }
    receipt.portBadgeCoversNodeTitle = await badgeOverlapsLabel();
    await canvas.press("Shift+F10");
    const context = page.getByRole("menu", {name: "Diagram context actions"});
    await context.waitFor();
    const entry = named(context, "menuitem", "Reattach connection");
    if (mode === "baseline") {
      assert.equal(await entry.count(), 0);
      await capture("baseline-context");
      await page.keyboard.press("Escape");
      await named(page, "button", "Connection caption: Traceable calibration result").click();
      const properties = named(page, "tab", "Properties");
      if (await properties.getAttribute("aria-selected") !== "true") await properties.press("Enter");
      const inspector = page.getByRole("complementary", {name: "Diagram inspector"});
      const target = named(inspector, "combobox", "target");
      await target.waitFor();
      await capture("baseline-properties");
      const start = performance.now();
      await target.selectOption(textGateway);
      await named(inspector, "combobox", "target port").selectOption("verify");
      await named(inspector, "button", "Apply properties").press("Enter");
      await waitTarget(page, "42");
      receipt.scriptedFromReadyEditorMs = equalTime(start);
      receipt.baselinePath = ["Select connection", "Open Properties", "Choose target", "Choose target port", "Apply properties"];
    } else {
      const edit = page.getByRole("dialog", {name: "Reattach connection"});
      const source = named(edit, "combobox", "Connection source");
      const target = named(edit, "combobox", "Connection target");
      const port = named(edit, "combobox", "Connection target port");
      const apply = named(edit, "button", "Apply attachments");
      const alert = edit.getByRole("alert");
      const openKeyboard = async () => {
        await canvas.press("Shift+F10");
        await context.waitFor();
        await page.keyboard.press("Home");
        await page.keyboard.press("ArrowDown");
        assert.equal(await entry.evaluate(item => item === item.ownerDocument.activeElement), true);
        await page.keyboard.press("Enter");
        await edit.waitFor();
        assert.equal(await source.evaluate(item => item === item.ownerDocument.activeElement), true);
      };
      assert.equal(await entry.count(), 1);
      await capture("candidate-context");
      await page.keyboard.press("Escape");
      await openKeyboard();
      assert.equal(await target.inputValue(), numberGateway);
      assert.equal(await apply.isDisabled(), true);
      assert.equal(await target.locator("option").filter({hasText: "Protected gateway"}).count(), 0);
      receipt.refusals.push("locked target excluded");
      await target.selectOption("s-00770072006f006e0067002d0074007900700065");
      assert.match(await alert.textContent(), /Choose an attachment/);
      await port.selectOption("verify");
      assert.match(await alert.textContent(), /Declared port value types/);
      assert.equal(await apply.isDisabled(), true);
      receipt.refusals.push("incompatible named port");
      await target.selectOption("s-006f0063006300750070006900650064");
      await port.selectOption("verify");
      assert.match(await alert.textContent(), /Port capacity exceeded/);
      assert.equal(await apply.isDisabled(), true);
      receipt.refusals.push("target port at capacity");
      await page.keyboard.press("Escape");
      await edit.waitFor({state: "hidden"});
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Diagram canvas");
      assert.deepEqual((await inspect()).document, before);

      const reattach = button("Reattach connection");
      await button("Commands").press("Enter");
      const search = named(page, "combobox", "Find an available command");
      await search.fill("reattach");
      await named(page, "option", "Reattach connection Selection").waitFor();
      await search.press("Enter");
      await edit.waitFor();
      await page.evaluate(() => document.querySelector("#diagram").diagramEngine.Update({title: "External revision"}));
      assert.match(await alert.textContent(), /Diagram changed/);
      assert.equal(await apply.isDisabled(), true);
      receipt.refusals.push("changed source revision");
      await page.keyboard.press("Escape");
      await button("Undo project edit").press("Enter");
      await page.waitForFunction(title => document.querySelector("#diagram").diagramEngine.Save().title === title, title);
      await reattach.press("Enter");
      await edit.waitFor();
      await size(620, 800);
      assert.equal(await edit.evaluate(dialog => Math.ceil(dialog.getBoundingClientRect().right) <= innerWidth + 1
        && dialog.querySelector(".de-authoring-fields").scrollWidth <= dialog.querySelector(".de-authoring-fields").clientWidth + 1), true);
      await capture("candidate-narrow-dialog");
      await page.keyboard.press("Escape");
      if (await page.locator("html").getAttribute("data-appearance") !== "dark") await button("Night mode").press("Enter");
      await size(430, 780);
      await reattach.press("Enter");
      await edit.waitFor();
      assert.equal(await edit.evaluate(dialog => document.documentElement.dataset.appearance === "dark" &&
        dialog.getBoundingClientRect().left >= 0 && dialog.getBoundingClientRect().right <= innerWidth + 1), true);
      await capture("candidate-narrow-night-mode");
      await size(1300, 900);
      const start = performance.now();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      assert.equal(await target.evaluate(field => field === document.activeElement), true);
      await page.keyboard.press("ArrowDown");
      assert.equal(await target.inputValue(), textGateway);
      assert.match(await alert.textContent(), /Choose an attachment/);
      await page.keyboard.press("Tab");
      assert.equal(await port.evaluate(field => field === document.activeElement), true);
      await page.keyboard.press("End");
      assert.equal(await port.inputValue(), "verify");
      assert.equal(await apply.isEnabled(), true);
      const editFieldsMs = equalTime(start);
      await capture("candidate-ready-attachments");
      const commitStart = performance.now();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      assert.equal(await apply.evaluate(field => field === document.activeElement), true);
      await page.keyboard.press("Enter");
      await waitTarget(page, "42");
      await page.waitForFunction(() => document.activeElement?.textContent.trim() === "Reattach connection");
      receipt.scriptedFromReadyEditorMs = editFieldsMs + equalTime(commitStart);
      receipt.candidatePath = ["Select connection", "Open selection action", "Choose target", "Choose target port", "Apply attachments"];
      receipt.portAndTargetChangedByKeyboard = true;
      receipt.keyboardContextKeys = ["Shift+F10", "Home", "ArrowDown", "Enter"];
      assert.deepEqual((await inspect()).selection, {nodes: [], edges: [71]});
      assert.match(await page.locator("#project-save-state").textContent(), /Unsaved changes/);
    }

    edited = (await inspect()).document;
    const expected = structuredClone(before);
    expected.edges.find(edge => edge.id === 71).target = "42";
    assert.deepEqual(edited, expected);
    assert.equal(edited.edges.find(edge => edge.id === 71).EdgeParams.waypoints[0][0], 422.00000000000006);
    assert.ok(Object.is(edited.edges.find(edge => edge.id === 71).EdgeParams.label_offset_x, -0));
    assert.ok(Object.is(edited.edges.find(edge => edge.id === 71).metadata.baseline, -0));

    if (mode === "candidate") {
      await button("Undo project edit").press("Enter");
      await waitTarget(page, 42);
      assert.deepEqual((await inspect()).document, before);
      await button("Redo project edit").press("Enter");
      await waitTarget(page, "42");
      assert.deepEqual((await inspect()).document, edited);
      await button("Save project").press("Enter");
      await page.waitForFunction(() => document.querySelector("#project-save-state").textContent === "Saved");
      await capture("candidate-rerouted");
      for (const path of paths) {
        await button("Export diagram").press("Enter");
        if(path.endsWith(".pptx"))await page.locator('#slide-choice[open] button[value="single"]').click();
        await page.waitForFunction(() => !document.querySelector("#export").disabled);
        for (let retries = 0; retries < 30 && !(await stat(path).catch(() => null)); retries++)
          await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok((await stat(path)).size > 0, path);
      }
      assert.match(await readFile(paths[0], "utf8"), /<svg /);
      receipt.undoRedo = true;
      receipt.exports = paths;
    }
    receipt.retainedExactDocumentExceptTarget = true;
  } finally {
    await active.close();
  }

  if (mode === "candidate") {
    const fresh = await installed("reopen", [project], []);
    try {
      await open(fresh, title);
      await waitTarget(fresh.page, "42");
      assert.deepEqual((await fresh.inspect()).document, edited);
      await fresh.capture("candidate-fresh-reopen");
      receipt.freshProcessReopen = true;
    } finally {
      await fresh.close();
    }
  }
  await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
