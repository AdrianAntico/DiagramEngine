const assert = require("node:assert/strict");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, provider] = process.argv.slice(2);
const guidedModel = provider?.startsWith("--model=") ? provider.slice(8) : null;
const modelReceipt = guidedModel ? null : provider;
if (!evidence) throw Error("Use node studio/verify-studio-operator.cjs PORTABLE EVIDENCE [LOCAL_MODEL_RECEIPT | --model=NAME]");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "studio-operator-"));
  const project = join(folder, "operator-review.destudio");
  const app = await _electron.launch({executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background"], cwd: folder, timeout: 15000,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), guidedModel ? 185000 : 55000);
  ceiling.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, file) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio launched visibly");
      window.setContentSize(1390, 870);
      dialog.showSaveDialog = async () => ({canceled: false, filePath: file});
      dialog.showOpenDialog = async () => ({canceled: false, filePaths: [file]});
      dialog.showMessageBox = async () => ({response: 1});
    }, project);
    await page.waitForFunction(() => Boolean(document.querySelector("#diagram").diagramEngine));
    const button = name => page.getByRole("button", {name, exact: true});
    const read = () => page.$eval("#diagram", element => element.diagramEngine.Save());
    if (!(await read()).nodes.some(node => node.label && node.NodeParams.shape !== "group")) {
      await button("File").click();
      await button("New from sample").click();
      await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes.length > 0);
    }
    const baseline = await read();
    const node = baseline.nodes.find(item => item.label && item.NodeParams.shape !== "group");
    assert.ok(node);
    const source = await page.locator("#source .cm-content").textContent();
    const review = page.getByText("Assistant edits", {exact: true});
    const actions = page.getByLabel("Plan actions (JSON)", {exact: true});
    const preview = button("Preview edits");
    const apply = button("Apply edits");
    const status = pattern => page.waitForFunction(({source, flags}) =>
      new RegExp(source, flags).test(document.querySelector("#operator-status").textContent),
    {source: pattern.source, flags: pattern.flags});
    const waitLabel = label => page.waitForFunction(({id,label}) =>
      document.querySelector("#diagram").diagramEngine.Save().nodes.find(item => item.id === id)?.label === label,
    {id: node.id, label});
    const proposedLabel = modelReceipt ? "Record incoming request" : guidedModel ? "Capture request" : "Validated operator edit";
    const proposed = {action_type:"set_label", kind:"node", id:node.id, label:proposedLabel};
    let plan = JSON.stringify([proposed], null, 2);
    if (modelReceipt) {
      const receipt = JSON.parse(await readFile(resolve(modelReceipt), "utf8"));
      assert.equal(receipt.done, true, "Model response did not finish");
      assert.equal(node.label, "Submit request");
      assert.deepEqual(JSON.parse(receipt.response), proposed);
      plan = receipt.response;
    }
    const expected = structuredClone(baseline);
    expected.nodes.find(item => item.id === node.id).label = proposedLabel;
    const second = guidedModel ? baseline.nodes.find(item => item.label === "Review request") : null;
    if (guidedModel) {
      assert.equal(node.label, "Submit request");
      assert.ok(second);
      expected.nodes.find(item => item.id === second.id).label = "Validate request";
    }
    await button("Code").click();
    await review.click();
    await page.getByText("Review a JSON edit plan",{exact:true}).click();
    // Inspect the exact payload without disturbing the workstation clipboard.
    const selected = second ? [node.id, second.id] : [node.id];
    await page.evaluate(ids => {
      document.querySelector("#diagram").diagramEngine.Select(ids);
      Object.defineProperty(navigator, "clipboard", {configurable: true, value: {
        writeText: async payload => { window.operatorClipboard = payload; },
      }});
    }, selected);
    await button("Copy editing context").click();
    await status(/Editing context copied/);
    const brief = JSON.parse(await page.evaluate(() => window.operatorClipboard));
    assert.deepEqual(brief.selected.map(record => record.id), selected);
    assert.deepEqual(brief.actions.set_label.required, ["kind", "id", "label"]);
    await actions.fill("{");
    await preview.click();
    await status(/json|unexpected|expected/i);
    assert.deepEqual(await read(), baseline);
    assert.equal(await apply.isEnabled(), false);
    await actions.fill(JSON.stringify(proposed).replace(/}$/, ',"label":"Duplicate field"}'));
    await preview.click();
    await status(/Duplicate JSON key/i);
    assert.deepEqual(await read(), baseline);
    assert.equal(await apply.isEnabled(), false);

    if (guidedModel) {
      await page.getByText("Describe an edit", {exact:true}).click();
      await page.getByText("Local model settings",{exact:true}).click();
      await button("List local operator models").click();
      await page.getByLabel("Operator model", {exact:true}).selectOption(guidedModel);
      await page.getByLabel("What should change?", {exact:true}).fill(
        "Rename Submit request to Capture request and Review request to Validate request. Change only those two labels.");
      await button("Preview request").click();
      await page.waitForFunction(() => {
        const attempts = document.querySelector("#operator-attempts-panel");
        return !attempts.hidden || /failed|cannot|choose an installed/i.test(document.querySelector("#operator-status").textContent);
      }, null, {timeout:160000});
      const attempts = await page.locator("#operator-attempts pre").allTextContents();
      await writeFile(join(folder,"studio-guided-attempts.json"),JSON.stringify(attempts.map(JSON.parse),null,2));
      assert.equal(await apply.isEnabled(), true, await page.locator("#operator-status").textContent());
    } else {
      await actions.fill(plan);
      await preview.click();
    }
    await page.waitForFunction(({before,after}) => {
      const preview = document.querySelector("#operator-preview");
      return !preview.hidden && !document.querySelector("#operator-apply").disabled &&
        preview.textContent.includes(before) && preview.textContent.includes(after);
    }, {before:node.label,after:proposedLabel});
    assert.deepEqual(await read(), baseline);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const before = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio became visible");
      const screenshot = await window.webContents.capturePage(undefined, {stayHidden: true, stayAwake: false});
      if (window.isVisible()) throw Error("Capturing Studio changed desktop visibility");
      return screenshot.toPNG().toString("base64");
    });
    await writeFile(join(folder, "operator-preview.png"), Buffer.from(before, "base64"));
    await apply.click();
    await waitLabel(proposedLabel);
    assert.deepEqual(await read(), expected);
    assert.equal(await page.locator("#source .cm-content").textContent(), source);
    await button("Undo project edit").click();
    await waitLabel(node.label);
    assert.deepEqual(await read(), baseline);
    await button("Redo project edit").click();
    await waitLabel(proposedLabel);
    assert.deepEqual(await read(), expected);
    await button("Save project").click();
    await page.getByText("Saved", {exact: true}).waitFor();
    const saved = JSON.parse(await readFile(project, "utf8"));
    assert.equal(saved.format, "DiagramEngineStudio");
    await page.evaluate(() => window.studio.onProject(() => { window.operatorReopened = true; }));
    await button("Open project").click();
    await page.waitForFunction(() => window.operatorReopened);
    assert.deepEqual(await read(), expected);

    await button("Code").click();
    if (await review.evaluate(element => element.closest("details")?.open)) await review.click();
    await review.click();
    await actions.fill(JSON.stringify({...proposed, label: "Stale staged label"}));
    await preview.click();
    await page.locator("#operator-preview").getByText(/Stale staged label/).first().waitFor();
    const unrelatedLabel = "Manual edit after preview";
    await page.$eval("#diagram", (element, patch) => element.diagramEngine.Update(patch),
      {kind:"node", target:node.id, label:unrelatedLabel});
    await waitLabel(unrelatedLabel);
    const current = await read();
    if (await apply.isEnabled()) await apply.click();
    await status(/stale|changed since|diagram changed|fresh preview|inspect before|revision/i);
    assert.deepEqual(await read(), current);
    assert.equal(current.nodes.find(item => item.id === node.id).label, unrelatedLabel);
    assert.deepEqual(errors, []);
    assert.equal(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible()), false);
    console.log(JSON.stringify({folder, diagramId: baseline.id, typedNodeId:node.id, preview:true,
      exactApply:true, sourceRetained:true, undoRedo:true, saveReopen:true, staleRefusal:true,
      invalidJsonRefusal:true, duplicateKeysRefusal:true, modelResponse:Boolean(modelReceipt), guidedModel, hidden:true}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
