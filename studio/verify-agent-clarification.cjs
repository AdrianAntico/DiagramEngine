const assert = require("node:assert/strict");
const {existsSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {dirname, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, requestPath, model = "qwen2.5:14b", correctedPath] = process.argv.slice(2);
if (!requestPath) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY MAINTENANCE_REQUEST_TXT [LOCAL_MODEL] [CORRECTED_REQUEST_TXT]");

async function verify() {
  const request = await readFile(requestPath,"utf8");
  await mkdir(evidence,{recursive:true});
  const folder = await mkdtemp(join(resolve(evidence),"agent-clarification-"));
  const binary = resolve(executable);
  const checkout = existsSync(join(dirname(binary),"resources","app")) ? [] : [resolve(__dirname)];
  const app = await _electron.launch({executablePath:binary,cwd:folder,timeout:15000,
    args:[...checkout,"--studio-background","--disable-renderer-backgrounding"],
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const ceiling = setTimeout(() => app.process().kill(),120000);
  ceiling.unref();
  try {
    await app.evaluate(({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      window.setContentSize(1250,860);
      window.webContents.setBackgroundThrottling(false);
    });
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror",error => errors.push(error.message));
    page.setDefaultTimeout(18000);
    const button = name => page.getByRole("button",{name,exact:true});
    const native = () => page.$eval("#diagram",root => root.diagramEngine.Save());
    await page.waitForFunction(() => document.querySelector("#diagram")?.diagramEngine?.flow);
    await button("New blank project").press("Enter");
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().nodes.length);
    const before = await native();
    await button("Assistant").press("Enter");
    const models = page.locator("#operator-model");
    const useProvider = model !== "--no-model";
    if (useProvider) {
      await page.getByText("Local model settings",{exact:true}).click();
      await button("List local operator models").press("Enter");
      await models.locator("option").filter({hasText:model}).waitFor({state:"attached"});
      await models.selectOption(model);
    }
    const input = page.locator("#operator-request");
    await input.fill(request);
    const started = performance.now();
    await button("Run agent").press("Enter");
    const panel = page.getByRole("region",{name:"Clarify connections"});
    await page.waitForFunction(() => !document.querySelector("#agent-run").disabled, null, {timeout:75000});
    assert.ok(await panel.isVisible(),await page.locator("#operator-status").textContent());
    const elapsedMs = Math.round(performance.now()-started);
    await page.waitForFunction(() => document.activeElement?.id === "agent-request-review-title");
    assert.match(await panel.textContent(),/23 components and 4 groups/);
    assert.equal(await button("Inspect draft").isVisible(),false);
    assert.equal(await button("Apply edits").isEnabled(),false);
    const unresolved = await panel.locator("#agent-unresolved-requirements li").evaluateAll(elements =>
      elements.map(element => element.firstChild.textContent.trim()));
    const verifiedRows = await panel.locator("#agent-verified-links li").allTextContents();
    assert.ok(unresolved.length > 0 && unresolved.some(text => text.includes("Restoration log")));
    assert.equal(verifiedRows.length,12);
    assert.ok(verifiedRows.includes("Case screening → Risk review"));
    assert.deepEqual(await native(),before);
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const screenshot = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder,"clarify-connections.png"),Buffer.from(screenshot,"base64"));
    await button("Edit requirement "+unresolved[0]).press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "operator-request");
    assert.equal(await input.inputValue(),request);
    assert.equal(await input.evaluate(field => field.value.slice(field.selectionStart,field.selectionEnd)),unresolved[0]);
    await input.press("End");
    await page.keyboard.insertText(" ");
    assert.ok(await panel.isVisible());
    assert.deepEqual(await native(),before);
    let corrected = null;
    if (correctedPath) {
      const revised = await readFile(correctedPath,"utf8");
      const names = revised.split("\n").filter(line => line.includes(" -> "))
        .map(line => line.replace(/[.]$/,"").split(" -> "));
      assert.equal(names.length,24);
      if (useProvider) await models.selectOption("");
      await input.fill(revised);
      await button("Run agent").press("Enter");
      await page.waitForFunction(() => !document.querySelector("#agent-run").disabled,null,{timeout:35000});
      assert.ok(await button("Inspect draft").isVisible(),await page.locator("#operator-status").textContent());
      const plan = JSON.parse(await page.locator("#operator-receipt-data").textContent());
      assert.equal(plan.turns,0);
      assert.deepEqual(await native(),before);
      await button("Inspect draft").press("Enter");
      const viewer = page.locator("#agent-draft-view");
      await page.waitForFunction(() => document.querySelector("#agent-draft-view").diagramEngine?.flow);
      const draft = await viewer.evaluate(root => root.diagramEngine.Save());
      const byId = new Map(draft.nodes.map(({id,label}) => [id,label]));
      assert.equal(draft.nodes.length,27);
      assert.deepEqual(draft.edges.map(edge => [byId.get(edge.source),byId.get(edge.target)]).sort(),names.sort());
      await page.getByRole("dialog",{name:"Inspect Assistant draft"}).getByRole("button",{name:"Close draft",exact:true}).press("Enter");
      await button("Apply edits").press("Enter");
      await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().edges.length === 24);
      const applied = await native();
      assert.deepEqual(applied.nodes,draft.nodes);
      assert.deepEqual(applied.edges,draft.edges);
      await writeFile(join(folder,"corrected.diagram.json"),JSON.stringify(applied,null,2)+"\n");
      corrected = {components:27,connections:24,providerCalls:0,appliedExactly:true};
    }
    assert.deepEqual(errors,[]);
    const receipt = {folder,model:useProvider ? model : null,elapsedMs,verifiedRows,unresolved,activeProjectExact:true,
      applyUnavailable:true,exactRequirementSelected:true,reviewAvailableWhileEditing:true,corrected};
    await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2)+"\n");
    console.log(JSON.stringify(receipt));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({app,BrowserWindow}) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy();
      app.exit(0);
    }).catch(() => {});
    await app.close().catch(() => {});
  }
}
verify().catch(error => { console.error(error); process.exitCode=1; });
