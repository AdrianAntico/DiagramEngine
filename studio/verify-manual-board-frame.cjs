const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdtemp,readFile,writeFile} = require("node:fs/promises");
const {join,resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [executable,studio,evidence,reference,frame,cli,suggestedReference,suggestedReport] = process.argv.slice(2);
if (!suggestedReport) throw Error(
  "Use node studio/verify-manual-board-frame.cjs ELECTRON STUDIO EVIDENCE IMAGE FRAME_JSON CLI_PREVIEW SUGGESTED_IMAGE SUGGESTED_REPORT");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence),"manual-board-frame-"));
  const project = join(folder,"board.destudio");
  const original = await readFile(reference);
  const sha256 = createHash("sha256").update(original).digest("hex");
  const supplied = JSON.parse(await readFile(frame,"utf8"));
  const expected = JSON.parse(await readFile(cli,"utf8"));
  const acceptedSuggestion = JSON.parse(await readFile(suggestedReport,"utf8"));
  assert.equal(acceptedSuggestion.status,"proposed");
  const launch = (profile,args=[]) => _electron.launch({executablePath:resolve(executable),
    args:[resolve(studio),"--studio-background",...args],cwd:folder,timeout:15000,
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)}});
  const app = await launch("profile");
  let report, faithful;
  const clock = setTimeout(()=>app.process().kill(),100000);
  clock.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await app.evaluate(({BrowserWindow,dialog},paths)=>{
      const window=BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio became visible");
      window.setContentSize(1420,420);
      let selected=0;
      dialog.showOpenDialog=async (_,options)=>({canceled:false,filePaths:[
        options.filters?.some(item=>item.extensions.includes("destudio")) ? paths.project : paths.references[selected++],
      ]});
      dialog.showSaveDialog=async ()=>({canceled:false,filePath:paths.project});
      dialog.showMessageBox=async ()=>({response:1});
    },{project,references:[resolve(reference),resolve(suggestedReference)]});
    const button = name=>page.getByRole("button",{name,exact:true});
    const input = name=>page.getByLabel(name,{exact:true});
    const native = selector=>page.$eval(selector,root=>root.diagramEngine.Save());
    const preview = "#reconstruction-preview-diagram";
    const originalLabels = ["Top left","Top right","Bottom right","Bottom left"];
    const capture = async name => {
      const screenshot = await app.evaluate(async ({BrowserWindow})=>{
        const window=BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Studio became visible");
        const contents=window.webContents;
        contents.setBackgroundThrottling(false);
        try {
          await contents.executeJavaScript(
            "new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
          const image=await contents.capturePage(undefined,{stayHidden:true,stayAwake:false});
          return image.toPNG().toString("base64");
        } finally { contents.setBackgroundThrottling(true); }
      });
      await writeFile(join(folder,name),Buffer.from(screenshot,"base64"));
    };
    async function enter(corners= supplied.corners) {
      for (const [index,label] of originalLabels.entries()) {
        for (const [axis,letter] of ["X","Y"].entries())
          await input(label+" "+letter).fill(String(corners[index][axis]));
      }
      await input("Working width").fill(String(supplied.width));
      await input("Working height").fill(String(supplied.height));
    }
    const suggestion = button("Suggest board corners");
    const confirm = button("Confirm frame and preview");
    const abstained = page.getByText(/No board frame was proposed/);
    const ready = () => page.waitForFunction(selector=>!!document.querySelector(selector).diagramEngine,preview);
    await page.waitForFunction(()=>!!document.querySelector("#diagram").diagramEngine);
    const prior = await native("#diagram");
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Correct a skewed board",{exact:true}).click();
    await suggestion.click();
    await abstained.waitFor();
    assert.match(await abstained.textContent(), /light field not enclosed/);
    assert.equal(await confirm.isDisabled(),true);

    const image = page.locator(".reference-frame img");
    const box = await image.evaluate(img=>{
      img.scrollIntoView({block:"center"});
      const b=img.getBoundingClientRect();
      return {x:b.x,y:b.y,width:b.width,height:b.height,
              natural:[img.naturalWidth,img.naturalHeight],orientation:getComputedStyle(img).imageOrientation};
    });
    assert.deepEqual(box.natural,[530,920]);
    assert.equal(box.orientation,"none");
    const scale=Math.min(box.width/920,box.height/530);
    const letterbox=(box.width-920*scale)/2, yInset=(box.height-530*scale)/2;
    assert.ok(letterbox > 8,JSON.stringify(box));
    await page.mouse.click(box.x+letterbox/2,box.y+box.height/2);
    await page.getByText("Click inside the displayed image to place this corner.",{exact:true}).waitFor();
    assert.equal(await input("Top left X").inputValue(),"");
    const [x,y] = supplied.corners[0];
    await page.mouse.click(box.x+letterbox+x*scale,box.y+yInset+y*scale);
    const picked = await Promise.all(["X","Y"].map(axis=>input("Top left "+axis).inputValue()));
    assert.ok(picked.every((value,axis)=>value !== "" &&
      Math.abs(Number(value)-supplied.corners[0][axis])*scale <= 1.01),
      JSON.stringify({picked,expected:supplied.corners[0],scale,box}));
    assert.equal(await input("Place corner").inputValue(),"Top right");
    await input("Top left X").focus();
    await page.keyboard.press("Tab");
    assert.equal(await input("Top left Y").evaluate(field=>field===document.activeElement),true);
    await page.keyboard.press("Tab");
    assert.equal(await input("Top right X").evaluate(field=>field===document.activeElement),true);

    await enter([supplied.corners[0],supplied.corners[3],supplied.corners[2],supplied.corners[1]]);
    await confirm.click();
    await page.getByText(/Use a convex quadrilateral ordered top left/).waitFor();
    assert.equal(await page.locator("#reconstruction-preview-panel").isVisible(),false);
    assert.deepEqual(await native("#diagram"),prior);
    await enter();
    await input("Working width").fill("4000");
    await input("Working height").fill("4000");
    assert.equal(await confirm.isDisabled(),true);
    await enter();

    await input("Context for your coding agent").fill("Manual board reviewed against the encoded source.");
    await input("Context for your coding agent").press("Tab");
    await page.getByText("Reference context saved to recovery",{exact:true}).waitFor();
    await confirm.click();
    await page.getByText(/The board frame is stale/).waitFor();
    assert.deepEqual(await native("#diagram"),prior);
    await suggestion.click();
    await abstained.waitFor();
    await enter();
    await page.getByRole("img",{name:"Reviewed four-corner board outline"}).waitFor();
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1420,950));
    await page.evaluate(()=>{
      document.querySelector("#workspace").scrollTop=0;
      document.querySelector("#reference-pane").scrollTop=0;
    });
    await capture("source-frame.png");

    await confirm.click();
    await ready();
    faithful = await native(preview);
    const provenance = faithful.metadata.reconstruction;
    assert.deepEqual(faithful,expected.faithful.diagram);
    const nodes = new Map(faithful.nodes.map(node=>[node.id,node]));
    assert.deepEqual(faithful.nodes.map(node=>node.label),["Plan shift","Check load","Publish bids","Review peak"]);
    assert.deepEqual(faithful.edges.map(({source,target,EdgeParams:params})=>{
      const start = nodes.get(source), end = nodes.get(target);
      return [start.label,start.ports.find(port=>port.id===params.source_port)?.side,
        end.label,end.ports.find(port=>port.id===params.target_port)?.side,params.direction];
    }),[["Plan shift","right","Check load","left","directed"],
        ["Check load","bottom","Review peak","top","directed"]]);
    assert.equal(provenance.reference.sha256,sha256);
    assert.deepEqual(provenance.rectification.source_corners,supplied.corners);
    assert.equal("suggested_size" in provenance,false);
    assert.deepEqual(await native("#diagram"),prior);
    await page.evaluate(()=>{
      document.querySelector("#workspace").scrollTop=0;
      document.querySelector("#reference-pane").scrollTop=0;
    });
    await capture("draft.png");
    await button("Apply preview").click();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().id===id,faithful.id);
    assert.deepEqual(await native("#diagram"),faithful);
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    const saved = JSON.parse(await readFile(project,"utf8"));
    assert.deepEqual(Buffer.from(saved.references[0].content,"base64"),original);
    await page.evaluate(()=>window.studio.onProject(()=>{window.boardReopened=true;}));
    await button("Open project").click();
    await page.waitForFunction(()=>window.boardReopened);
    assert.deepEqual(await native("#diagram"),faithful);
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-list").selectOption({label:require("node:path").basename(suggestedReference)});
    if (!await page.locator("#reconstruction-frame-tools").evaluate(node=>node.open))
      if (!await page.locator("#reference-advanced").evaluate(details => details.open))
        await page.locator("#reference-advanced > summary").click();
      await page.getByText("Correct a skewed board",{exact:true}).click();
    await suggestion.click();
    await page.getByRole("img",{name:"Suggested four-corner board outline"}).waitFor();
    await input("Working width").fill("660");
    await input("Working height").fill("315");
    await confirm.click();
    await ready();
    const automatic = await native(preview);
    assert.deepEqual(automatic.metadata.reconstruction.suggested_size,
      {width:acceptedSuggestion.candidate.width,height:acceptedSuggestion.candidate.height});
    assert.deepEqual(automatic.metadata.reconstruction.rectification.source_corners,acceptedSuggestion.candidate.corners);
    assert.equal(automatic.metadata.reconstruction.rectification.width,660);
    assert.equal(automatic.metadata.reconstruction.rectification.height,315);
    assert.deepEqual(await native("#diagram"),faithful);
    report = {folder,sha256,provenance,letterboxPixels:letterbox,encodedOrientation:6,
      nodes:faithful.nodes.length,edges:faithful.edges.length,keyboardAndPointer:true,
      rejectedInvalidGeometry:true,rejectedStaleStage:true,exactCli:true,exactReopen:true,
      originalImageExact:true,unchangedSuggestionProvenance:true};
  } finally {
    clearTimeout(clock);
    await app.evaluate(({BrowserWindow})=>{for (const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }

  const reopened = await launch("reopened-profile",["--studio-project="+project]);
  try {
    const page = await reopened.firstWindow();
    const hidden = await reopened.evaluate(({BrowserWindow})=>!BrowserWindow.getAllWindows()[0].isVisible());
    assert.equal(hidden,true);
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine?.Save().id===id,faithful.id,{timeout:12000});
    assert.deepEqual(await page.$eval("#diagram",root=>root.diagramEngine.Save()),faithful);
    assert.match(await page.locator("#path").textContent(),/board\.destudio/);
    report.freshProcessReopen = true;
  } finally {
    await reopened.evaluate(({BrowserWindow})=>{for (const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await reopened.close().catch(()=>{});
  }
  await writeFile(join(folder,"receipt.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
})().catch(error=>{console.error(error);process.exitCode=1;});
