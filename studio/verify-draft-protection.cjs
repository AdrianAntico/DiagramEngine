const assert = require("node:assert/strict");
const {mkdir, mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {setTimeout: delay} = require("node:timers/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
const [portable, evidence, image, proposal] = process.argv.slice(2);
if (!proposal) throw Error("Use PORTABLE EVIDENCE IMAGE PROPOSAL");

(async () => {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "image-draft-protection-"));
  const app = await _electron.launch({executablePath:resolve(portable,"DiagramEngine Studio.exe"),
    args:["--studio-background","--disable-renderer-backgrounding"], cwd:folder, timeout:15000,
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const guard = setTimeout(() => app.process().kill(), 50000);
  guard.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw Error("Test must remain in the background");
      win.setContentSize(1320,820);
      win.webContents.setBackgroundThrottling(false);
      globalThis.draftDialogs = [];
      let proposals = 0;
      dialog.showOpenDialog = async (_, options) => {
        if (options.filters[0].name === "Reconstruction proposal")
          return ++proposals === 3 ? {canceled:true,filePaths:[]} : {canceled:false,filePaths:[paths.proposal]};
        return {canceled:false,filePaths:[paths.image]};
      };
      dialog.showMessageBox = async (_, options) => {
        globalThis.draftDialogs.push({message:options.message, buttons:options.buttons, defaultId:options.defaultId});
        return {response: options.buttons.indexOf("Apply reconstruction") === 1 ? 1 : 0};
      };
    }, {image:resolve(image), proposal:resolve(proposal)});
    const current = "#diagram", draft = "#reconstruction-preview-diagram";
    const preview = page.locator(draft);
    const selected = page.locator("#select-reference-file select");
    const readDraft = () => preview.evaluate(root => root.diagramEngine.Save());
    const edit = label => preview.evaluate((root, label) => {
      const api = root.diagramEngine;
      const node = api.Save().nodes.find(node => node.NodeParams.shape !== "group");
      api.Update({target:node.id, kind:"node", label});
    }, label);
    const label = "Authored on the editable draft";
    const waitForMessage = text => page.waitForFunction(text =>
      ["#status","#conversion-status"].some(id => document.querySelector(id).textContent === text), text);
    const button = name => page.getByRole("button", {name,exact:true});
    const dialogs = () => app.evaluate(() => globalThis.draftDialogs);
    async function waitForDialog(count) {
      for (let attempt = 0; attempt < 30; attempt++) {
        if ((await dialogs()).length >= count) return;
        await delay(50);
      }
      assert.fail("Waiting for image draft confirmation " + count);
    }

    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    await page.locator("#reference-advanced > summary").click();
    await page.locator("#reconstruction-tools > summary").click();
    await page.locator("#reconstruction-provider").selectOption("proposal");
    async function generateAndEdit() {
      await button("Generate preview").click();
      await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled &&
        document.querySelector("#reconstruction-preview-diagram").diagramEngine?.flow?.viewportInitialized);
      await button("Edit preview").click();
    }
    const reset = page.locator("#reset-reconstruction-edits");

    await generateAndEdit();
    await preview.evaluate(root => root.diagramEngine.Fit());
    assert.ok(await reset.isHidden());
    await button("Discard preview").click();
    await page.waitForFunction(() => !document.querySelector("#reconstruction-preview-diagram").diagramEngine);
    assert.deepEqual(await dialogs(), []);

    await generateAndEdit();
    const baseline = await readDraft();
    const originalReference = await selected.inputValue();
    await edit(label);
    await reset.waitFor();
    await preview.evaluate(root => root.diagramEngine.Undo());
    await reset.waitFor({state:"hidden"});
    assert.deepEqual(await dialogs(), []);
    await preview.evaluate(root => root.diagramEngine.Redo());
    await reset.waitFor();

    await button("Generate preview").click();
    await waitForMessage("Reconstruction canceled.");
    assert.ok((await readDraft()).nodes.some(node => node.label === label));
    assert.deepEqual(await dialogs(), []);

    await button("Add files").click();
    await waitForMessage("Reference added to Reference files. Your image draft is still open.");
    assert.equal(await selected.inputValue(), originalReference);
    assert.equal(await selected.locator("option").count(), 2);
    assert.ok((await readDraft()).nodes.some(node => node.label === label));
    assert.deepEqual(await dialogs(), []);

    await page.locator("#reference-files > summary").click();
    await selected.selectOption({index:1});
    await page.waitForFunction(id => document.querySelector("#select-reference-file select").value === id, originalReference);
    await page.locator("#remove-reference").click();
    await waitForDialog(2);
    await reset.click();
    await waitForDialog(3);
    await button("Discard preview").click();
    await waitForDialog(4);
    await app.evaluate(({Menu}) => {
      const file = Menu.getApplicationMenu().items.find(item => item.label === "File");
      file.submenu.items.find(item => item.label === "New Blank Project").click();
    });
    await waitForDialog(5);
    const beforeApply = (await dialogs()).map(entry => entry.message);
    assert.deepEqual(beforeApply, [
      "Switch references and discard the image draft edits?",
      "Remove this reference and discard the image draft edits?",
      "Reset this version of the image draft?",
      "Discard the image draft and its edits?",
      "Leave this project and discard the image draft edits?",
    ]);
    assert.ok((await dialogs()).every(entry => entry.defaultId === 0 && entry.buttons[0] === "Keep editing"));
    assert.equal(await selected.locator("option").count(), 2);
    assert.ok((await readDraft()).nodes.some(node => node.label === label));

    await button("Apply preview").click();
    await page.waitForFunction(({id,label}) => {
      const diagram = document.querySelector("#diagram").diagramEngine.Save();
      return diagram.id === id && diagram.nodes.some(node => node.label === label);
    }, {id:baseline.id, label});
    const published = await page.$eval(current, root => root.diagramEngine.Save());
    assert.equal(published.id, baseline.id);
    assert.deepEqual(published.edges, baseline.edges);
    assert.deepEqual(errors, []);
    const result = {viewportAndUndoAreClean:true, canceledPickerPreservesStage:true, referenceAppendPreservesStage:true,
      discardDialogs:beforeApply, appliedExactDraftIdentity:true, retainedConnections:published.edges.length};
    await writeFile(join(folder,"result.json"), JSON.stringify(result,null,2));
    console.log(JSON.stringify(result));
  } finally {
    await app.evaluate(({BrowserWindow}) => {for (const window of BrowserWindow.getAllWindows()) window.destroy();})
      .catch(()=>{});
    await app.close().catch(()=>{});
    clearTimeout(guard);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
