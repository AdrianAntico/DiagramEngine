const assert = require("node:assert/strict");
const {createServer} = require("node:http");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable, evidence, source] = process.argv.slice(2);
if (!source) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY REFERENCE_PNG");

const model = "aw-studio-fixture";
const add = {nodes:["Intake","Review"],connections:[[1,2]]};
const renamed = {actions:[{action_type:"set_label", kind:"node", id:"@n1", label:"Ready for audit"}]};
const calls = [];
const service = createServer(async (req, res) => {
  const json = value => !res.destroyed && res.writeHead(200, {"Content-Type":"application/json"}).end(JSON.stringify(value));
  if (req.url === "/api/tags") {
    calls.push({route:"models"});
    return json({models:[{name:model, size:1024, details:{families:["llama","clip"]}}]});
  }
  if (req.url === "/api/show") return json({capabilities:["vision"]});
  if (req.url !== "/api/generate") { res.writeHead(404).end(); return; }
  try {
    let text = "";
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 3500000) throw Error("Unexpected request size");
    }
    const body = JSON.parse(text);
    const images = body.images?.length || 0;
    assert.equal(body.model, model);
    assert.equal(body.stream, false);
    assert.equal(body.keep_alive, 0);
    const call = {route:"generate", images, delayed:body.prompt.includes("delayed workflow")};
    calls.push(call);
    const answer = images ? {choices:[]} : body.prompt.includes("new records") ? add : renamed;
    const give = () => json({response:JSON.stringify(answer), done:true, done_reason:"stop",
      prompt_eval_count:31, eval_count:18, total_duration:2000});
    if (call.delayed) {
      const timeout = setTimeout(give, 8000);
      res.once("close", () => { clearTimeout(timeout); call.closed = true; });
    } else give();
  } catch { res.writeHead(400).end(); }
});

async function verify() {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "aw-studio-"));
  const project = join(folder, "authored.destudio");
  const reference = (await readFile(source)).toString("base64");
  await new Promise(resolve => service.listen(0, "127.0.0.1", resolve));
  const app = await _electron.launch({
    executablePath:resolve(executable), timeout:15000, cwd:folder,
    args:["--studio-background","--disable-renderer-backgrounding"],
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile"),
      AWGENAI_LOCAL_BASE_URL:"http://127.0.0.1:" + service.address().port},
  });
  const ceiling = setTimeout(() => app.process().kill(), 115000);
  ceiling.unref();
  try {
    await app.evaluate(({BrowserWindow,clipboard,dialog},{project,reference}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible.");
      window.setContentSize(1440,940);
      window.webContents.setBackgroundThrottling(false);
      clipboard.read = async () => [{types:["image/png"],
        getType:async type => new Blob([Buffer.from(reference,"base64")],{type})}];
      dialog.showSaveDialog = async () => ({canceled:false,filePath:project});
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[project]});
      dialog.showMessageBox = async () => { throw Error("Unexpected modal in direct authoring."); };
    }, {project,reference});
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(25000);
    page.on("pageerror", error => errors.push(error.message));
    const button = name => page.getByRole("button", {name,exact:true});
    const native = () => page.$eval("#diagram", root => root.diagramEngine.Save());
    const capture = async name => {
      const bytes = await app.evaluate(async ({BrowserWindow}) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Verification window is visible.");
        return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
      });
      await writeFile(join(folder,name), Buffer.from(bytes,"base64"));
    };
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await button("New blank project").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.Save().nodes.length === 0);
    await button("Assistant").click();
    await page.waitForFunction(() => document.activeElement?.id === "operator-request");
    await page.getByText("Local model settings",{exact:true}).click();
    await button("List local operator models").click();
    const picker = page.locator("#operator-model");
    await page.locator("#operator-models").waitFor({state:"visible"});
    await page.waitForFunction(() => !document.querySelector("#operator-models").disabled);
    assert.deepEqual(await picker.locator("option").evaluateAll(options => options.map(option => option.value)),
      ["",model], JSON.stringify({calls,status:await page.locator("#operator-status").textContent()}));
    await picker.selectOption(model);
    const request = page.getByLabel("What should change?",{exact:true});
    await request.fill("Create a two-step intake workflow from new records.");
    await button("Preview request").click();
    await page.waitForFunction(() => !document.querySelector("#operator-apply").disabled);
    assert.equal((await native()).nodes.length,0);
    await capture("01-native-preview.png");
    await button("Apply edits").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().edges.length === 1);
    const created = await native();
    assert.deepEqual(created.nodes.map(node => node.id),["generated-node-1","generated-node-2"]);
    await page.$eval("#diagram", root => root.diagramEngine.Select(["generated-node-1"],[]));
    await request.fill("Give the selected step the label Ready for audit.");
    await button("Preview request").click();
    await page.waitForFunction(() => !document.querySelector("#operator-apply").disabled);
    await button("Apply edits").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes[0].label === "Ready for audit");
    const edited = await native();
    assert.deepEqual(edited.edges,created.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes[0].label === "Intake");
    await button("Redo project edit").click();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine.Save().nodes[0].label === "Ready for audit");
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    await page.$eval("#diagram", root => root.diagramEngine.Select(["generated-node-1"],[]));
    await request.fill("For a delayed workflow use a different label for the selected node.");
    await button("Preview request").click();
    const sent = Date.now() + 8000;
    while (!calls.some(call => call.delayed) && Date.now() < sent) await new Promise(resolve => setTimeout(resolve,50));
    assert.ok(calls.some(call => call.delayed),"The real AW adapter must receive the cancellable request");
    await button("Cancel request").click();
    await button("Cancel request").waitFor({state:"hidden"});
    assert.deepEqual(await native(),edited);
    assert.deepEqual(errors,[]);
    let assisted = null;
    if (process.env.DIAGRAMENGINE_AW_ASSIST_WITNESS === "1") {
      await button("Image").click();
      await button("Paste image").click();
      await page.getByText("Image pasted.",{exact:true}).waitFor();
      await page.locator("#reference-advanced > summary").click();
      await page.locator("#reconstruction-tools > summary").click();
      await page.locator("#reconstruction-provider").selectOption("ollama");
      await page.locator("#reconstruction-list-models").click();
      await page.locator(`#reconstruction-model option[value="${model}"]`).waitFor({state:"attached"});
      await page.locator("#reconstruction-model").selectOption(model);
      await page.locator("#reconstruction-ai-critique").check();
      await button("Generate preview").click();
      await page.getByRole("heading",{name:"Editable reconstruction"}).waitFor({timeout:55000});
      await page.waitForFunction(() => !document.querySelector("#apply-reconstruction").disabled, null, {timeout:60000});
      const draft = await page.$eval("#reconstruction-preview-diagram", root => root.diagramEngine.Save());
      assert.ok(draft.nodes.length);
      assert.equal(calls.filter(call=>call.images).length,2,
        "Distinct local alternatives allow one source-ranking and render-critique episode");
      assert.deepEqual(await native(),edited);
      await capture("02-assisted-draft.png");
      await button("Use this diagram").click();
      await page.waitForFunction(
        () => document.querySelector("#diagram").diagramEngine.Save().nodes.length === 4);
      assert.equal((await native()).edges.length,3);
      await button("Undo project edit").click();
      await page.waitForFunction(
        () => document.querySelector("#diagram").diagramEngine.Save().nodes[0].label === "Ready for audit");
      assert.deepEqual(await native(),edited);
      assisted = {nodes:draft.nodes.length,edges:draft.edges.length,imageCalls:calls.filter(call => call.images).length,
        appliedAndUndone:true};
    }
    const receipt = {folder, transport:"installed AWGenAI against a controlled localhost provider",
      nativeCreation:[edited.nodes.length,edited.edges.length], editedLabel:edited.nodes[0].label,
      previewDidNotMutate:true, undoRedo:true, canceled:true, assisted, calls};
    await writeFile(join(folder,"result.json"),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(window => window.destroy())).catch(() => {});
    await app.close().catch(() => {});
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => service.close());
