const assert = require("node:assert/strict");
const {createServer} = require("node:http");
const {mkdir,mkdtemp,readFile,writeFile} = require("node:fs/promises");
const {join,resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable,evidence] = process.argv.slice(2);
if (!evidence) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY");
const model = "studio-native-fixture:1";
const calls = [], counters = new Map();
const tool=(name,args={})=>({tool:name,arguments:args});
const patch=(...actions)=>tool("patch",{actions});
let available = true, leftX, rightX;
const nativeTool = (prompt, images) => {
  const task=["Build and publish intake","Separate the overlapping","Animate the first","Set a theme and port",
    "Wait on cancellation","Inspect this source update"]
    .find(task=>prompt.includes(task));
  assert.ok(task);
  const turn=counters.get(task)??0;
  counters.set(task,turn+1);
  if (task==="Build and publish intake") return [
    {nodes:["Intake","Review"],connections:[[1,2]]},tool("prepare_publication"),tool("finish")][turn];
  if (task==="Separate the overlapping") {
    assert.equal(images,1);
    return [
      tool("execute",{command:"refused"}),patch({action_type:"set_geometry",id:"generated-node-2",geometry:{x:rightX}}),
      patch({action_type:"set_geometry",id:"generated-node-2",geometry:{x:leftX}}),tool("finish")][turn];
  }
  if (task==="Animate the first") return [
    tool("set_motion_keyframe",{kind:"node",target:"generated-node-1",property:"x",time:0,value:leftX,duration:4}),
    tool("set_motion_keyframe",{kind:"node",target:"generated-node-1",property:"x",time:4,value:leftX+80}),
    tool("sample_motion",{kind:"node",target:"generated-node-1",time:2}),tool("view_motion",{time:2})][turn];
  if (task==="Set a theme and port") return [
    tool("set_theme",{mode:"ink"}),
    patch({action_type:"add_port",node:"generated-node-2",id:"review-in",side:"left",direction:"input"},
          {action_type:"update_relationship",edge:"generated-edge-1",target_port:"review-in"}),
    tool("finish")][turn];
  return tool("finish");
};
const provider = createServer(async (req,res) => {
  const send=(value,status=200)=>!res.destroyed && res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(value));
  if (req.url==="/api/tags") return available ?
    send({models:[{name:model,size:1024,details:{families:["llama","clip"]}}]}) : send({error:"offline"},503);
  if (req.url==="/api/show") return send({capabilities:["vision"]});
  if (req.url!=="/api/generate") return send({},404);
  try {
    let data="";
    for await (const chunk of req) {
      data+=chunk;
      if (data.length>3800000) throw Error("Unexpected request size");
    }
    const request=JSON.parse(data), images=request.images?.length??0;
    assert.equal(request.model,model);
    assert.equal(request.stream,false);
    const delayed=request.prompt.includes("Wait on cancellation");
    const observed={images,delayed,hashes:[]};
    if (images) {
      const {createHash}=require("node:crypto");
      observed.hashes=request.images.map(value=>createHash("sha256").update(Buffer.from(value,"base64")).digest("hex"));
    }
    const result=nativeTool(request.prompt,images);
    assert.ok(result);
    calls.push(observed);
    const response=()=>send({response:JSON.stringify(result),done:true,done_reason:"stop",
      prompt_eval_count:40,eval_count:25,total_duration:2400});
    if (delayed) {
      const delay=setTimeout(response,8000);
      res.once("close",()=>{clearTimeout(delay);observed.closed=true;});
    } else response();
  } catch (error) { send({error:error.message},400); }
});

async function run() {
  await mkdir(evidence,{recursive:true});
  const folder=await mkdtemp(join(resolve(evidence),"packaged-agent-"));
  const project=join(folder,"intake.destudio"), pptx=join(folder,"intake.pptx");
  await new Promise(resolve=>provider.listen(0,"127.0.0.1",resolve));
  const app=await _electron.launch({executablePath:resolve(executable),cwd:folder,timeout:15000,
    args:["--studio-background","--disable-renderer-backgrounding"],
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile"),
      AWGENAI_LOCAL_BASE_URL:`http://127.0.0.1:${provider.address().port}`,AWGENAI_LM_STUDIO_BASE_URL:""}});
  try {
    await app.evaluate(({BrowserWindow,dialog},files)=>{
      const window=BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Hidden Studio required.");
      window.setContentSize(1440,940);
      window.webContents.setBackgroundThrottling(false);
      dialog.showSaveDialog=async (_window,options)=>({canceled:false,filePath:
        options?.defaultPath?.endsWith(".pptx") ? files.pptx : files.project});
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[globalThis.agentWitnessOpen??files.project]});
      dialog.showMessageBox=async()=>{throw Error("Unexpected modal in the agent workflow.");};
    },{project,pptx});
    const page=await app.firstWindow(), errors=[];
    page.setDefaultTimeout(26000);
    page.on("pageerror",error=>errors.push(error.message));
    const button=name=>page.getByRole("button",{name,exact:true});
    const native=()=>page.$eval("#diagram",root=>root.diagramEngine.Save());
    const capture=async filename=>{
      const image=await app.evaluate(async({BrowserWindow})=>{
        const window=BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Hidden Studio required.");
        await window.webContents.executeJavaScript("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))");
        return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
      });
      await writeFile(join(folder,filename),Buffer.from(image,"base64"));
    };
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
    await button("New blank project").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===0);
    await button("Assistant").click();
    await page.selectOption("#assistant-route","local");
    await button("List local operator models").click();
    await page.locator(`#operator-model option[value="${model}"]`).waitFor({state:"attached"});
    await page.locator("#operator-model").selectOption(model);
    const start=async request=>{
      const started=performance.now();
      await page.locator("#operator-request").fill(request);
      await button("Run agent").click();
      await page.waitForFunction(()=>!document.querySelector("#operator-apply").disabled,null,{timeout:90000});
      const receipt=JSON.parse(await page.locator("#operator-receipt-data").textContent());
      return {...receipt,wall_ms:Math.round(performance.now()-started)};
    };
    const build=await start("Build and publish intake. Create Intake and Review with one directed connection. Prepare editable slides.");
    assert.equal((await native()).nodes.length,0);
    await button("Export prepared slides").click();
    await page.getByText("Published editable PowerPoint slides.",{exact:true}).waitFor();
    assert.ok((await readFile(pptx)).length>1000);
    await button("Apply edits").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.length===1);
    const created=await native();
    [leftX,rightX]=created.nodes.map(node=>node.NodeParams.x);
    await page.$eval("#diagram",root=>{
      const api=root.diagramEngine, document=api.Save(), [first,second]=document.nodes;
      api.Update({target:second.id,kind:"node",NodeParams:{...second.NodeParams,x:first.NodeParams.x,y:first.NodeParams.y}},
        api.Inspect().revision);
    });
    await page.getByText("Agent task options",{exact:true}).click();
    await page.locator("#agent-task").selectOption("polish");
    await page.locator("#agent-whole").check();
    await page.locator("#agent-vision").check();
    const overlap=await native();
    assert.equal(overlap.nodes[0].NodeParams.x,overlap.nodes[1].NodeParams.x);
    const refine=await start("Separate the overlapping nodes. Move only Review. Keep the labels and connector.");
    assert.deepEqual(await native(),overlap);
    assert.ok(refine.initial.overlaps>refine.final.overlaps);
    assert.equal(refine.reason,"checked_findings_resolved");
    assert.deepEqual(refine.trace.filter(item=>item.tool!=="view").map(item=>item.status),["refused","accepted"]);
    const after=await page.locator("#agent-after").getAttribute("src");
    const before=await page.locator("#agent-before").getAttribute("src");
    assert.notEqual(before,after);
    await writeFile(join(folder,"before.png"),Buffer.from(before.split(",")[1],"base64"));
    await writeFile(join(folder,"after.png"),Buffer.from(after.split(",")[1],"base64"));
    assert.equal(await page.locator("#operator-json").evaluate(details=>details.open),false);
    await page.locator("#agent-comparison").evaluate(details=>details.scrollIntoView({block:"center"}));
    await capture("review.png");
    await button("Apply edits").click();
    await page.waitForFunction(x=>document.querySelector("#diagram").diagramEngine.Save().nodes[1].NodeParams.x===x,rightX);
    assert.deepEqual((await native()).edges,created.edges);
    await button("Undo project edit").click();
    await page.waitForFunction(x=>document.querySelector("#diagram").diagramEngine.Save().nodes[1].NodeParams.x===x,leftX);
    await button("Redo project edit").click();
    await page.waitForFunction(x=>document.querySelector("#diagram").diagramEngine.Save().nodes[1].NodeParams.x===x,rightX);

    await page.locator("#agent-task").selectOption("author");
    await page.locator("#agent-vision").uncheck();
    const themeAndPort=await start("Set a theme and port. Use the ink theme and attach the existing connection to a named Review input.");
    assert.deepEqual(themeAndPort.trace.filter(item=>item.status==="accepted").map(item=>item.tool),["set_theme","patch"]);
    await button("Apply edits").click();
    await page.waitForFunction(()=>{
      const doc=document.querySelector("#diagram").diagramEngine.Save();
      return doc.ThemeParams.mode==="ink" && doc.edges[0].EdgeParams.target_port==="review-in";
    });
    await page.locator("#agent-vision").check();
    const motion=await start("Animate the first step as it moves horizontally across four seconds. Sample and inspect its midpoint.");
    assert.equal(motion.trace.filter(item=>item.tool==="set_motion_keyframe"&&item.status==="accepted").length,2);
    assert.ok(motion.trace.some(item=>item.tool==="view_motion"&&item.time===2&&item.image_sha256));
    await page.locator("#agent-vision").uncheck();
    await button("Apply edits").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().metadata.diagramEngineMotion?.tracks.length===1);
    const finished=await native();
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    await button("Open project").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().metadata.diagramEngineMotion?.tracks.length===1);
    assert.deepEqual(await native(),finished);

    await page.locator("#operator-request").fill("Wait on cancellation. Review the current diagram.");
    await button("Run agent").click();
    const deadline=Date.now()+12000;
    while(!calls.some(entry=>entry.delayed)&&Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,80));
    assert.ok(calls.some(entry=>entry.delayed),"The cancellable request reached AWGenAI");
    await button("Cancel request").click();
    await page.getByText("Agent run canceled.",{exact:true}).waitFor();
    assert.deepEqual(await native(),finished);
    available=false;
    await button("List local operator models").click();
    await page.getByText("The selected local provider is unavailable.",{exact:true}).waitFor();
    assert.deepEqual(await native(),finished);
    await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("#workspace").dataset.mode==="visual");
    await capture("saved-native.png");
    const baseline=join(folder,"baseline"), updated=join(folder,"updated");
    await mkdir(baseline);
    await mkdir(updated);
    const priorManifest=join(baseline,"pyproject.toml"), nextManifest=join(updated,"pyproject.toml");
    const manifest='[project]\nname = "agent-source-witness"\nversion = "1.0.0"\n';
    await writeFile(priorManifest,manifest+'dependencies = ["polars>=1.0"]\n');
    await writeFile(nextManifest,manifest+'dependencies = ["polars>=1.0", "pandas>=2.0"]\n');
    const setOpen=path=>app.evaluate((_electron,path)=>{globalThis.agentWitnessOpen=path;},path);
    available=true;
    await setOpen(priorManifest);
    await button("Open project").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().metadata.source?.format==="python-project-toml");
    await page.$eval("#diagram",root=>{
      const api=root.diagramEngine, item=api.Save().nodes[0];
      api.Update({target:item.id,kind:"node",NodeStyleParams:{...item.NodeStyleParams,fill:"#81ABCD"}},api.Inspect().revision);
    });
    const beforeSource=await native();
    await setOpen(nextManifest);
    await button("Review updated manifest").click();
    await button("Continue in Assistant").waitFor();
    await button("Continue in Assistant").click();
    await page.locator("#agent-source-note").waitFor();
    const source=await start("Inspect this source update and keep the reviewed canvas styling and declared relations.");
    assert.equal(source.trace[0].tool,"prepared_source");
    assert.deepEqual(await native(),beforeSource);
    await button("Apply edits").click();
    await page.waitForFunction(count=>document.querySelector("#diagram").diagramEngine.Save().edges.length>count,beforeSource.edges.length);
    const updatedSource=await native();
    assert.equal(updatedSource.nodes.find(node=>node.id===beforeSource.nodes[0].id).NodeStyleParams.fill,"#81ABCD");
    await button("Undo project edit").click();
    await page.waitForFunction(count=>document.querySelector("#diagram").diagramEngine.Save().edges.length===count,beforeSource.edges.length);
    assert.deepEqual(await native(),beforeSource);
    assert.deepEqual(errors,[]);
    const result={folder,transport:"installed AWGenAI, controlled loopback Ollama responder",build,refine,themeAndPort,motion,source,
      manualGeometryApplied:true,undoRedo:true,saveReopen:true,canceled:true,unavailable:true,calls};
    await writeFile(join(folder,"result.json"),JSON.stringify(result,null,2));
    console.log(folder);
  } finally {
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(window=>window.destroy())).catch(()=>{});
    await app.close().catch(()=>{});
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>provider.close());
