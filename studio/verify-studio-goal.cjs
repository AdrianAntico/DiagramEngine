const assert = require("node:assert/strict");
const {mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, model] = process.argv.slice(2);
if (!model) throw Error("Use node studio/verify-studio-goal.cjs PORTABLE EVIDENCE [MODEL | --exact]");
const exact = model === "--exact";
const scenario = exact ? {
  parent:"left",source:"1",node:"quarantine",label:"Quarantine record",edge:"write-to-quarantine",x:160,y:76,
  request:"Add a roundrect labeled Quarantine record with ID quarantine inside Ingest lane at local x=160, y=76. Connect Write observations to Quarantine record with a directed connection ID write-to-quarantine. Keep everything else as it is.",
} : {
  parent:"right",source:"write-right",node:"cache-review",label:"Cache review",edge:"review-to-cache",x:165,y:75,
  request:"Add a roundrect labeled Cache review with ID cache-review inside Review lane at local x=165, y=75. Connect Save review to Cache review with a directed connection ID review-to-cache. Keep everything else as it is.",
};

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
    await page.$eval("#diagram",(target,ids)=>target.diagramEngine.Select(ids),[scenario.parent,scenario.source]);
    await button("Code").click();
    await page.getByText("Review operator plan",{exact:true}).click();
    await page.getByText("Propose edits with local Ollama",{exact:true}).click();
    if (!exact) {
      await button("List local operator models").click();
      await page.getByLabel("Operator model",{exact:true}).selectOption(model);
    }
    await page.getByLabel("Describe the edits",{exact:true}).fill(scenario.request);
    const previewStarted = performance.now();
    await button(exact?"Preview exact request":"Propose edits").click();
    if (exact) await page.getByText("The staged native diagram satisfies the declared requirements.",{exact:true}).waitFor();
    else await page.waitForFunction(()=>!document.querySelector("#operator-attempts-panel").hidden ||
      /failed|cannot/i.test(document.querySelector("#operator-status").textContent),null,{timeout:155000});
    const preview_ms = performance.now() - previewStarted;
    const attempts = (await page.locator("#operator-attempts pre").allTextContents()).map(JSON.parse);
    await writeFile(join(folder,"attempts.json"),JSON.stringify(attempts,null,2));
    assert.deepEqual(await inspected(),before);
    assert.equal(await button("Apply edits").isEnabled(),true,await page.locator("#operator-status").textContent());
    if (exact) assert.equal(attempts.length,0);
    else assert.equal(attempts.at(-1).intent.status,"satisfied");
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
    const inserted = after.nodes.find(node=>node.id===scenario.node);
    assert.deepEqual([inserted.label,inserted.NodeParams.parent,inserted.NodeParams.x,inserted.NodeParams.y],
      [scenario.label,scenario.parent,scenario.x,scenario.y]);
    const attached = after.edges.find(edge=>edge.id===scenario.edge);
    assert.deepEqual([attached.source,attached.target,attached.EdgeParams.direction],[scenario.source,scenario.node,"directed"]);
    assert.deepEqual(after.nodes.filter(node=>node.id!==inserted.id),before.nodes);
    assert.deepEqual(after.edges.filter(edge=>edge.id!==attached.id),before.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(id=>!document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id===id),scenario.node);
    assert.deepEqual(await inspected(),before);
    await button("Redo project edit").click();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id===id),scenario.node);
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
    console.log(JSON.stringify({folder,model:exact?null:model,calls:attempts.length,preview_ms,semanticFirstRefusal:Boolean(refused),
      manualSemanticRefusal:true,approved:true,verifiedAfterApply:true,exactUnrelated:true,undoRedo:true,saveReopen:true},null,2));
  } finally {
    clearTimeout(deadline);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
