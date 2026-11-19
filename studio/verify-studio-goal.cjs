const assert = require("node:assert/strict");
const {mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, model] = process.argv.slice(2);
if (!model) throw Error("Use node studio/verify-studio-goal.cjs PORTABLE EVIDENCE MODEL");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence),"studio-goal-"));
  const files = {fixture:resolve(__dirname,"../tests/fixtures/alignment.json"), project:join(folder,"intent.destudio")};
  const app = await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
    args:["--studio-background"],cwd:folder,timeout:15000,
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const deadline = setTimeout(()=>app.process().kill(),180000);
  deadline.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await app.evaluate(({BrowserWindow,dialog},paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio launched visibly");
      window.setContentSize(1440,930);
      dialog.showOpenDialog = async (_,options) => ({canceled:false,
        filePaths:[options.filters?.some(filter=>filter.extensions.includes("destudio"))?paths.project:paths.fixture]});
      dialog.showSaveDialog = async () => ({canceled:false,filePath:paths.project});
      dialog.showMessageBox = async () => ({response:1});
    },files);
    const button = name => page.getByRole("button",{name,exact:typeof name==="string"});
    const inspected = () => page.$eval("#diagram",target=>target.diagramEngine.Save());
    await page.waitForFunction(()=>Boolean(document.querySelector("#diagram").diagramEngine));
    await button("File").click();
    await button(/^Import diagram as new project/).click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id==="write-right"));
    const before = await inspected();
    await page.$eval("#diagram",target=>target.diagramEngine.Select(["right","write-right"]));
    await button("Code").click();
    await page.getByText("Review operator plan",{exact:true}).click();
    await page.getByText("Propose edits with local Ollama",{exact:true}).click();
    await button("List local operator models").click();
    await page.getByLabel("Operator model",{exact:true}).selectOption(model);
    await page.getByLabel("Describe the edits",{exact:true}).fill(
      "Add a roundrect labeled Cache review with ID cache-review inside Review lane at local x=165, y=75. Connect Save review to Cache review with a directed connection ID review-to-cache. Keep everything else as it is.");
    await button("Propose edits").click();
    await page.waitForFunction(()=>!document.querySelector("#operator-attempts-panel").hidden ||
      /failed|cannot/i.test(document.querySelector("#operator-status").textContent),null,{timeout:155000});
    const attempts = (await page.locator("#operator-attempts pre").allTextContents()).map(JSON.parse);
    await writeFile(join(folder,"attempts.json"),JSON.stringify(attempts,null,2));
    assert.deepEqual(await inspected(),before);
    assert.equal(await button("Apply edits").isEnabled(),true,await page.locator("#operator-status").textContent());
    assert.equal(attempts.at(-1).intent.status,"satisfied");
    const refused = attempts.find(attempt=>attempt.intent?.status==="contradicted");
    if (refused) assert.equal(refused.feedback.code,"goal_parent_mismatch");
    const plan = page.getByLabel("Plan actions (JSON)",{exact:true});
    const admitted = await plan.inputValue();
    const manual = JSON.parse(admitted);
    delete manual.find(action=>action.action_type==="add_node").parent;
    await plan.fill(JSON.stringify(manual));
    await button("Preview edits").click();
    await page.waitForFunction(()=>document.querySelector("#operator-status").textContent.includes("Inspect the conflicting value"));
    assert.equal(await button("Apply edits").isEnabled(),false);
    assert.deepEqual(await inspected(),before);
    await plan.fill(admitted);
    await button("Preview edits").click();
    await page.getByText("The staged native diagram satisfies the declared requirements.",{exact:true}).waitFor();
    await button("Apply edits").click();
    await page.getByText("Verified the declared requirements after Apply.",{exact:true}).waitFor();
    const after = await inspected();
    const inserted = after.nodes.find(node=>node.id==="cache-review");
    assert.deepEqual([inserted.label,inserted.NodeParams.parent,inserted.NodeParams.x,inserted.NodeParams.y],
      ["Cache review","right",165,75]);
    const attached = after.edges.find(edge=>edge.id==="review-to-cache");
    assert.deepEqual([attached.source,attached.target,attached.EdgeParams.direction],["write-right","cache-review","directed"]);
    assert.deepEqual(after.nodes.filter(node=>node.id!==inserted.id),before.nodes);
    assert.deepEqual(after.edges.filter(edge=>edge.id!==attached.id),before.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(()=>!document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id==="cache-review"));
    assert.deepEqual(await inspected(),before);
    await button("Redo project edit").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id==="cache-review"));
    assert.deepEqual(await inspected(),after);
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    await page.evaluate(()=>window.studio.onProject(()=>{window.goalReopened=true;}));
    await button("Open project").click();
    await page.waitForFunction(()=>window.goalReopened);
    assert.deepEqual(await inspected(),after);
    const screenshot = await app.evaluate(async ({BrowserWindow})=>{
      const window = BrowserWindow.getAllWindows()[0];
      if(window.isVisible()) throw Error("Studio became visible");
      return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder,"verified-group.png"),Buffer.from(screenshot,"base64"));
    console.log(JSON.stringify({folder,model,calls:attempts.length,semanticFirstRefusal:Boolean(refused),
      manualSemanticRefusal:true,approved:true,verifiedAfterApply:true,exactUnrelated:true,undoRedo:true,saveReopen:true},null,2));
  } finally {
    clearTimeout(deadline);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
