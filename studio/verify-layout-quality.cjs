const assert = require("node:assert/strict");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [exe, evidence, frozen, topology] = process.argv.slice(2);
if (!topology) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY FROZEN_NATIVE_JSON PREPARED_TOPOLOGY_JSON");

async function verify() {
  const {project, save, load, effective, parseData} =
    await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  await mkdir(evidence,{recursive:true});
  const folder=await mkdtemp(join(resolve(evidence),"installed-layout-"));
  const source=join(folder,"recovery.destudio"), target=join(folder,"prepared.destudio");
  const baseline=parseData(await readFile(frozen,"utf8"));
  const initial={...project(baseline.title,null),base:baseline};
  await save(source,initial);
  const declared=await readFile(topology,"utf8"), plan=parseData(declared);
  const app=await _electron.launch({executablePath:resolve(exe),cwd:folder,timeout:15000,
    args:["--studio-background","--studio-project="+source,"--disable-renderer-backgrounding"],
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile"),
      AWGENAI_LOCAL_BASE_URL:"http://127.0.0.1:1",AWGENAI_LM_STUDIO_BASE_URL:""}});
  const ceiling=setTimeout(()=>app.process().kill(),115000);
  ceiling.unref();
  try {
    await app.evaluate(({BrowserWindow,dialog}, target)=>{
      const window=BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Use a hidden Studio window.");
      window.setContentSize(1450,950);
      window.webContents.setBackgroundThrottling(false);
      dialog.showSaveDialog=async()=>({canceled:false,filePath:target});
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[target]});
      dialog.showMessageBox=async(_window,options)=>{
        if (options.message==="Save changes to this Studio project?") return {response:2};
        throw Error("Unexpected confirmation in detached layout review.");
      };
    },target);
    const page=await app.firstWindow(), errors=[];
    page.setDefaultTimeout(55000);
    page.on("pageerror",error=>errors.push(error.message));
    const button=name=>page.getByRole("button",{name,exact:true});
    const native=()=>page.$eval("#diagram",root=>root.diagramEngine.Save());
    const ready=title=>page.waitForFunction(title=>document.querySelector("#diagram").diagramEngine?.Save().title===title,title);
    const receipt=async()=>JSON.parse(await page.locator("#operator-receipt-data").textContent());
    const shot=async name=>{
      const image=await app.evaluate(async ({BrowserWindow})=>{
        const window=BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Use a hidden Studio window.");
        await window.webContents.executeJavaScript("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))");
        return (await window.webContents.capturePage(undefined,{stayHidden:true})).toPNG().toString("base64");
      });
      await writeFile(join(folder,name),Buffer.from(image,"base64"));
    };
    await ready(baseline.title);
    await page.keyboard.press("Control+Shift+P");
    await page.getByRole("combobox",{name:"Find an available command"}).fill("Visual design");
    await page.keyboard.press("Enter");
    const dialog=page.getByRole("dialog",{name:"Visual design"});
    await dialog.getByLabel("Compare an alternate layout direction").check();
    const start=performance.now();
    await button("Preview layout").click();
    await button("Apply layout").waitFor();
    await page.waitForFunction(()=>!document.querySelector("#design-apply").disabled ||
      !!document.querySelector("#design-error").textContent);
    assert.equal(await dialog.locator("#design-error").textContent(),"");
    const layoutMs=Math.round(performance.now()-start);
    const label=await dialog.locator("#design-status").textContent();
    assert.match(label,/5\.8 to 14\.5 px/);
    assert.deepEqual(await native(),baseline);
    await shot("layout-preview.png");
    await button("Apply layout").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent.startsWith("Layout applied"));
    const arranged=await native();
    assert.deepEqual(arranged.edges,baseline.edges);
    assert.deepEqual(arranged.nodes.map(({id,label,metadata})=>({id,label,metadata})),
      baseline.nodes.map(({id,label,metadata})=>({id,label,metadata})));
    await button("Undo project edit").click();
    await page.getByText("Project edit undone.",{exact:true}).waitFor();
    assert.deepEqual(await native(),baseline);

    await button("Assistant").click();
    await page.getByText("Agent task options",{exact:true}).click();
    await page.locator("#agent-whole").check();
    await page.locator("#operator-request").fill("Improve readability. Preserve every relationship.");
    await button("Run agent").click();
    await page.locator("#operator-receipt").waitFor();
    const measured=await receipt();
    const measuredLayout=measured.steps.find(step=>step.stage==="layout_evaluated");
    assert.equal(measured.turns,0);
    assert.equal(measured.reason,"measured_layout");
    assert.ok(measuredLayout.minimumAfter>=12 && measuredLayout.minimumAfter<13);
    assert.deepEqual(await native(),baseline);
    await button("Apply edits").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes[0].NodeStyleParams.font_size>14);
    assert.deepEqual((await native()).edges,baseline.edges);

    await button("New blank project").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===0);
    await button("Assistant").click();
    const preparedStart=performance.now();
    await page.locator("#operator-request").fill(declared);
    await button("Run agent").click();
    await page.locator("#operator-receipt").waitFor();
    const preparedMs=Math.round(performance.now()-preparedStart), prepared=await receipt();
    const compiled=prepared.steps.find(step=>step.stage==="topology_compiled");
    assert.equal(prepared.turns,0);
    assert.equal(compiled.source,"prepared_topology");
    assert.equal(prepared.reason,"prepared_topology_verified");
    assert.equal((await native()).nodes.length,0);
    await button("Apply edits").click();
    await ready(plan.title);
    const constructed=await native();
    assert.equal(constructed.nodes.length,plan.nodes.length+plan.groups.length);
    assert.equal(constructed.edges.length,plan.connections.length);
    for (const [i,edge] of constructed.edges.entries()) {
      const [from,to,caption="",direction="directed"]=plan.connections[i];
      assert.equal(edge.source,"generated-node-"+from);
      assert.equal(edge.target,"generated-node-"+to);
      assert.equal(edge.label,caption);
      assert.equal(edge.EdgeParams.direction,direction);
    }
    for (const [i,row] of plan.groups.entries()) {
      const [,owner]=Array.isArray(row) ? row : [row];
      const group=constructed.nodes.find(node=>node.id==="generated-group-"+(i+1));
      assert.equal(group.NodeParams.parent,owner ? "generated-group-"+owner : null);
    }
    await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).click();
    await shot("prepared-editor.png");
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    assert.deepEqual(effective((await load(target)).value),constructed);
    await button("Open project").click();
    await ready(plan.title);
    assert.deepEqual(await native(),constructed);
    assert.deepEqual(errors,[]);
    const result={layoutMs,preparedMs,label,measured,prepared,nativeRoundTrip:true,errors};
    await writeFile(join(folder,"verification.json"),JSON.stringify(result,null,2));
    process.stdout.write(JSON.stringify({folder,layoutMs,preparedMs,shapes:constructed.nodes.length,
      connections:constructed.edges.length})+"\n");
  } finally {
    await app.evaluate(({app:owned})=>{setTimeout(()=>owned.exit(0),0);}).catch(()=>{});
    await app.close().catch(()=>{});
    clearTimeout(ceiling);
  }
}

verify().catch(error=>{ console.error(error); process.exitCode=1; });
