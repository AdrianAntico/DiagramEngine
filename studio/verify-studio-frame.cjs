const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdtemp,readFile,writeFile} = require("node:fs/promises");
const {join,resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release,evidence,reference] = process.argv.slice(2);
if (!reference) throw Error("Use node studio/verify-studio-frame.cjs PORTABLE EVIDENCE CONTROLLED_BOARD_JPEG");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence),"studio-board-frame-"));
  const project = join(folder,"board.destudio");
  const original = await readFile(reference);
  const sha256 = createHash("sha256").update(original).digest("hex");
  const app = await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
    args:["--studio-background"],cwd:folder,timeout:15000,
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const deadline = setTimeout(()=>app.process().kill(),90000);
  deadline.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await app.evaluate(({BrowserWindow,dialog},paths)=>{
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio became visible");
      window.setContentSize(1440,930);
      dialog.showOpenDialog = async (_,options)=>({canceled:false,
        filePaths:[options.filters?.some(filter=>filter.extensions.includes("destudio"))?paths.project:paths.reference]});
      dialog.showSaveDialog = async ()=>({canceled:false,filePath:paths.project});
      dialog.showMessageBox = async ()=>({response:1});
    },{project,reference:resolve(reference)});
    const button = name=>page.getByRole("button",{name,exact:true});
    const native = selector=>page.$eval(selector,root=>root.diagramEngine.Save());
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine);
    const before = await native("#diagram");
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Reconstruct from image",{exact:true}).click();
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Correct a skewed board",{exact:true}).click();
    await button("Suggest board corners").click();
    const outline = page.getByRole("img",{name:"Suggested four-corner board outline"});
    await outline.waitFor();
    assert.equal(await outline.evaluate(canvas=>{
      const drawing=canvas.getContext("2d");
      return drawing.getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4===3&&value>0);
    }),true);
    assert.equal(await page.getByLabel("Working width",{exact:true}).inputValue(),"652");
    assert.equal(await page.getByLabel("Working height",{exact:true}).inputValue(),"303");
    assert.deepEqual(await native("#diagram"),before);
    await page.getByLabel("Working width",{exact:true}).fill("660");
    await page.getByLabel("Working height",{exact:true}).fill("315");
    await button("Confirm frame and preview").click();
    const reader = "#reconstruction-preview-diagram";
    await page.waitForFunction(node=>Boolean(document.querySelector(node).diagramEngine),reader);
    const faithful = await native(reader);
    const provenance = faithful.metadata.reconstruction;
    assert.equal(provenance.reference.sha256,sha256);
    assert.deepEqual(provenance.suggested_size,{width:652,height:303});
    assert.deepEqual([provenance.rectification.width,provenance.rectification.height],[660,315]);
    assert.equal(provenance.rectification.source_corners.length,4);
    assert.equal(faithful.nodes.length,4);
    const at = (x,y) => {
      const matches = faithful.nodes.filter(({NodeParams:n})=>Math.abs(n.x-x)<=6&&Math.abs(n.y-y)<=6);
      assert.equal(matches.length,1,`Expected one recovered node near ${x},${y}`);
      return matches[0].id;
    };
    const first=at(42,44), hub=at(248,44), lower=at(248,202);
    at(487,44);
    assert.deepEqual(faithful.edges.map(edge=>[edge.source,edge.target,edge.EdgeParams.direction]),
      [[first,hub,"directed"],[hub,lower,"directed"]]);
    assert.deepEqual(await native("#diagram"),before);
    await page.evaluate(()=>document.querySelector("#workspace").scrollTop=0);
    const screenshot = await app.evaluate(async ({BrowserWindow})=>{
      const window=BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Studio became visible");
      return (await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64");
    });
    await writeFile(join(folder,"board-frame-preview.png"),Buffer.from(screenshot,"base64"));
    await button("Apply preview").click();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().id===id,faithful.id);
    assert.deepEqual(await native("#diagram"),faithful);
    await button("Save project").click();
    await page.getByText("Saved",{exact:true}).waitFor();
    const saved = JSON.parse(await readFile(project,"utf8"));
    assert.deepEqual(Buffer.from(saved.references[0].content,"base64"),original);
    await page.evaluate(()=>window.studio.onProject(()=>{window.frameReopened=true;}));
    await button("Open project").click();
    await page.waitForFunction(()=>window.frameReopened);
    assert.deepEqual(await native("#diagram"),faithful);
    const result={folder,sha256,provenance,nodes:4,edges:2,confirmedSeparately:true,exactReopen:true,originalBytesRetained:true};
    await writeFile(join(folder,"board-frame-result.json"),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result,null,2));
  } finally {
    clearTimeout(deadline);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
