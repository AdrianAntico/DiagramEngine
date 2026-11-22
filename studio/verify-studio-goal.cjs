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
    await page.getByText("Assistant edits",{exact:true}).click();
    await page.getByText("Describe an edit",{exact:true}).click();
    if (!exact) {
      await page.getByText("Local model settings",{exact:true}).click();
      await button("List local operator models").click();
      await page.getByLabel("Operator model",{exact:true}).selectOption(model);
    }
    await page.getByLabel("What should change?",{exact:true}).fill(exact ? scenario.request : scenario.request.replace(" at local x=165, y=75",""));
    const previewStarted = performance.now();
    await button("Preview request").click();
    if (exact) await page.getByText("The staged native diagram satisfies the declared requirements.",{exact:true}).waitFor();
    else await page.waitForFunction(()=>!document.querySelector("#operator-receipt").hidden,null,{timeout:155000});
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
    await page.getByText("Review a JSON edit plan",{exact:true}).click();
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
    assert.deepEqual([inserted.label,inserted.NodeParams.parent],[scenario.label,scenario.parent]);
    if (exact) assert.deepEqual([inserted.NodeParams.x,inserted.NodeParams.y],[scenario.x,scenario.y]);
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
    if (exact) {
      const select = ids => page.$eval("#diagram",(target,values)=>target.diagramEngine.Select(values),ids);
      const requestField = page.getByLabel("What should change?",{exact:true});
      const receipt = async () => JSON.parse(await page.locator("#operator-receipt-data").textContent());
      await select([1,"1","read-right"]);
      await requestField.fill('Rename "No selected match" to "Check intake".');
      await button("Preview request").click();
      await page.getByText("Clarification needed",{exact:true}).waitFor();
      assert.equal((await receipt()).model_calls,0);
      assert.equal(await button("Apply edits").isEnabled(),false);
      assert.deepEqual(await inspected(),after);
      const combined = 'Rename "Read observations" to "Check intake". Set the fill of "Write observations" to #c5ecff. Connect "Read observations" to "Read review" with a directed connection ID intake-review.';
      await requestField.fill(combined);
      await button("Preview request").click();
      await page.waitForFunction(()=>!document.querySelector("#operator-receipt").hidden);
      const previewReceipt = await receipt();
      const status = await page.locator("#operator-status").textContent();
      await writeFile(join(folder,"batch-preview.json"),JSON.stringify({receipt:previewReceipt,status},null,2));
      assert.equal(await button("Apply edits").isEnabled(),true,status);
      assert.deepEqual(await inspected(),after);
      assert.deepEqual([previewReceipt.strategy,previewReceipt.model_calls,previewReceipt.goal],["deterministic",0,"satisfied"]);
      await button("Apply edits").click();
      await page.getByText("Verified the declared requirements after Apply.",{exact:true}).waitFor();
      const combinedResult = await inspected();
      assert.equal(combinedResult.nodes.find(node=>node.id===1).label,"Check intake");
      assert.equal(combinedResult.nodes.find(node=>node.id==="1").NodeStyleParams.fill,"#c5ecff");
      const edge = combinedResult.edges.find(item=>item.id==="intake-review");
      assert.deepEqual([edge.source,edge.target,edge.EdgeParams.direction],[1,"read-right","directed"]);
      assert.deepEqual(combinedResult.nodes.filter(item=>item.id!==1&&item.id!=="1"),
        after.nodes.filter(item=>item.id!==1&&item.id!=="1"));
      assert.deepEqual(combinedResult.edges.filter(item=>item.id!==edge.id),after.edges);
      const observed = await receipt();
      assert.equal(observed.observed,"exact");
      await writeFile(join(folder,"execution-receipt.json"),JSON.stringify({preview:previewReceipt,apply:observed},null,2));
      await select([]);
      const workflow = 'Add a rectangle labeled "Collect" with ID collect at root x=40, y=320. ' +
        'Add a roundrect labeled "Review" with ID review at root x=250, y=320. ' +
        'Connect "Collect" to "Review" with a directed connection ID collect-review.';
      await requestField.fill(workflow);
      await button("Preview request").click();
      await page.waitForFunction(()=>!document.querySelector("#operator-receipt").hidden);
      const workspaceReceipt = await receipt();
      assert.deepEqual([workspaceReceipt.strategy,workspaceReceipt.selected_records,workspaceReceipt.model_calls,
        workspaceReceipt.goal],["deterministic",0,0,"satisfied"],await page.locator("#operator-status").textContent());
      assert.deepEqual(await inspected(),combinedResult);
      await button("Apply edits").click();
      await page.getByText("Verified the declared requirements after Apply.",{exact:true}).waitFor();
      const workflowResult = await inspected();
      const names = new Set(["collect","review"]);
      assert.deepEqual(workflowResult.nodes.filter(item=>names.has(item.id)).map(item=>
        [item.id,item.label,item.NodeParams.parent,item.NodeParams.x,item.NodeParams.y]),
        [["collect","Collect",null,40,320],["review","Review",null,250,320]]);
      const route=workflowResult.edges.find(item=>item.id==="collect-review");
      assert.deepEqual([route.source,route.target,route.EdgeParams.direction],["collect","review","directed"]);
      assert.deepEqual(workflowResult.nodes.filter(item=>!names.has(item.id)),combinedResult.nodes);
      assert.deepEqual(workflowResult.edges.filter(item=>item.id!==route.id),combinedResult.edges);
      await button("Undo project edit").click();
      await page.waitForFunction(()=>!document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id==="collect"));
      assert.deepEqual(await inspected(),combinedResult);
      await button("Redo project edit").click();
      await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id==="collect"));
      assert.deepEqual(await inspected(),workflowResult);
      await button("Save project").click();
      await page.getByText("Saved",{exact:true}).waitFor();
      await page.evaluate(()=>{window.goalReopened=false;});
      await button("Open project").click();
      await page.waitForFunction(()=>window.goalReopened);
      assert.deepEqual(await inspected(),workflowResult);
      await writeFile(join(folder,"new-workflow.json"),JSON.stringify({
        request:workflow,receipt:workspaceReceipt,nativeReopenExact:true,
      },null,2));
    }
    const screenshot = await app.evaluate(async ({BrowserWindow})=>{
      const window = BrowserWindow.getAllWindows()[0];
      if(window.isVisible()) throw Error("Studio became visible");
      return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder,"verified-group.png"),Buffer.from(screenshot,"base64"));
    console.log(JSON.stringify({folder,model:exact?null:model,calls:attempts.length,preview_ms,semanticFirstRefusal:Boolean(refused),
      manualSemanticRefusal:true,adaptiveBatch:exact,clarification:exact,approved:true,verifiedAfterApply:true,exactUnrelated:true,undoRedo:true,saveReopen:true},null,2));
  } finally {
    clearTimeout(deadline);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
