const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {performance} = require("node:perf_hooks");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, fixture, mode = "candidate"] = process.argv.slice(2);
if (!release || !evidence || !fixture || !["baseline","candidate"].includes(mode))
 throw Error("Use node studio/verify-precision-editor.cjs PORTABLE EVIDENCE FIXTURE [baseline|candidate]");

(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"precision-"+mode+"-"));
 const project=join(folder,"precision.destudio"),native=join(folder,"precision.json");
 const app=await _electron.launch({
  executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background","--force-device-scale-factor=1.25"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000,
 });
 const watchdog=setTimeout(()=>app.process().kill(),100000);
 watchdog.unref();
 try{
  const page=await app.firstWindow();
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  const button=name=>page.getByRole("button",{name,exact:true});
  const snapshot=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
  const select=(nodes,edges)=>page.evaluate(([nodes,edges])=>
   document.querySelector("#diagram").diagramEngine.Select(nodes,edges),[nodes,edges]);
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const hidden=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible()));
  const capture=async name=>{
   await frame();
   assert.ok(await hidden());
   const data=await app.evaluate(async ({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0]
    .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
   await writeFile(join(folder,name+".png"),Buffer.from(data,"base64"));
  };
  const size=async (width,height)=>{
   await app.evaluate(({BrowserWindow},dimensions)=>BrowserWindow.getAllWindows()[0].setContentSize(...dimensions),[width,height]);
   await page.waitForFunction(width=>Math.abs(innerWidth-width)<=2,width);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  };
  const exactPins=value=>page.waitForFunction(expected=>{
   const points=document.querySelector("#diagram").diagramEngine.Save().edges
    .find(edge=>edge.id==="review-route").EdgeParams.waypoints;
   return points.length===expected.length&&points.every(([x,y],i)=>x===expected[i][0]&&y===expected[i][1]);
  },value);
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await size(1360,900);
  await app.evaluate(({dialog},files)=>{
   const saves=[files.project,files.native];
   dialog.showSaveDialog=async()=>({canceled:false,filePath:saves.shift()});
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[files.project]});
   dialog.showMessageBox=async()=>({response:0});
  },{project,native});

  if(mode==="candidate"){
   await button("File").click();
   await button("New blank project").press("Enter");
   await button("Start from template").waitFor();
   assert.deepEqual((await snapshot()).document.nodes,[]);
   const constructionStart=performance.now();
   await button("Add node").press("Enter");
   const counts=async (nodes,edges)=>page.waitForFunction(([n,e])=>{
    const d=document.querySelector("#diagram").diagramEngine.Save();
    return d.nodes.length===n&&d.edges.length===e;
   },[nodes,edges]);
   await counts(1,0);
   const single=(await snapshot()).document.nodes[0].id;
   assert.deepEqual((await snapshot()).selection.nodes,[single]);
   const stepMs=[];
   for(let i=1;i<=7;i++){
    const start=performance.now();
    await button("Add connected shape").press("Enter");
    await counts(i+1,i);
    stepMs.push(Math.round(performance.now()-start));
   }
   const chain=(await snapshot()).document;
   assert.ok(chain.edges.every((edge,i)=>edge.source===chain.nodes[i].id&&edge.target===chain.nodes[i+1].id));
   const elapsedMs=Math.round(performance.now()-constructionStart);
   await button("Fit").click();
   await capture("studio-chain");
   await writeFile(join(folder,"chain-receipt.json"),JSON.stringify({nodes:8,edges:7,actions:8,corrections:0,elapsedMs,stepMs,input:"Enter"},null,2));
  }

  const label="Verified metrology export supporting the independent publication review";
  const type="instrument-calibration-and-uncertainty-assessment-publication-record-version-12-with-complete-provenance";
  await page.evaluate(([json,label,type])=>{
   const api=document.querySelector("#diagram").diagramEngine;
   const {id,format,version,...fields}=JSON.parse(json);
   fields.nodes=fields.nodes.map(node=>{
    const ports=node.ports.map(port=>port.id==="evidence"
     ? {...port,label,value_type:type,max_connections:3}:port);
    if(node.id===7)ports.push({...ports.find(port=>port.id==="evidence"),id:"reserve",side:"right"});
    return {...node,ports};
   });
   api.Update(fields);
   api.Select([],["review-route"]);
  },[await readFile(fixture,"utf8"),label,type]);
  await button("Fit").click();
  await page.getByRole("button",{name:"Connection caption: Reviewed evidence",exact:true}).click();
  const inspector=page.getByRole("complementary",{name:"Diagram inspector"});
  const source=inspector.getByRole("combobox",{name:"source port",exact:true});
  await source.waitFor();
  assert.equal(await source.inputValue(),"evidence");
  await capture("port-desktop");
  const portDetails=async control=>control.evaluate((select,expected)=>{
   const id=select.getAttribute("aria-describedby"),text=id&&document.getElementById(id);
   if(!text)return null;
   const range=document.createRange();
   range.selectNodeContents(text);
   const rects=Array.from(range.getClientRects());
   const bounds=text.getBoundingClientRect();
   return {text:text.textContent,lines:new Set(rects.map(rect=>Math.round(rect.top))).size,
    fits:rects.every(rect=>rect.left>=bounds.left-1&&rect.right<=bounds.right+1),
    scrollWidth:text.scrollWidth,width:text.clientWidth,
    expected:text.textContent.includes(expected[0])&&text.textContent.includes(expected[1])};
  },[label,type]);

  const desktop=await portDetails(source);
  const inlinePortLabels=page.locator(".de-canvas .de-port-label").filter({hasText:label});
  if(mode==="baseline"){
   assert.equal(desktop,null);
   assert.ok(await inlinePortLabels.count()>0);
  }else{
   assert.equal(await inlinePortLabels.count(),0);
   assert.ok(await page.locator(".de-canvas .de-port-description").filter({hasText:label}).count()>0);
   assert.ok(desktop.expected&&desktop.fits&&desktop.lines>=3);
   await size(680,830);
   const narrow=await portDetails(source);
   assert.ok(narrow.expected&&narrow.fits&&narrow.lines>=3);
   await source.scrollIntoViewIfNeeded();
   await capture("port-narrow");
   await size(1360,900);
   await select([7],[]);
   const toolbar=page.getByRole("navigation",{name:"Diagram tools"});
   const output=toolbar.getByRole("combobox",{name:"Connected shape output port",exact:true});
   await output.selectOption("reserve");
   const selectedOption=await output.locator("option:checked").textContent();
   assert.ok(selectedOption.startsWith("reserve")&&selectedOption.includes("max 3"));
   const details=toolbar.getByText("Output port details",{exact:true});
   await details.click();
   const summary=toolbar.locator(".de-connected-port-details .de-port-summary");
   await summary.waitFor();
   assert.ok((await summary.textContent()).includes(type));
   await details.click();
   await select([7,"7"],[]);
   await button("Add connection").press("Enter");
   const creation=page.getByRole("dialog",{name:"Create connection"});
   await creation.getByRole("combobox",{name:"Connection source port",exact:true}).selectOption("evidence");
   await creation.getByRole("combobox",{name:"Connection target port",exact:true}).selectOption("evidence");
   const creationDetail=await portDetails(creation.getByRole("combobox",{name:"Connection source port",exact:true}));
   assert.ok(creationDetail.expected&&creationDetail.fits);
   await capture("port-new-connection");
   await page.keyboard.press("Escape");
   await creation.waitFor({state:"hidden"});
   await select([],["review-route"]);
  }

  const quick=button("Quick styles"),dialog=page.getByRole("dialog",{name:"Quick styles"});
  await quick.press("Enter");
  await dialog.waitFor();
  const revision=(await snapshot()).revision;
  await select([],["revise"]);
  await dialog.waitFor({state:"hidden"});
  await select([],["review-route"]);
  await frame();
  if(mode==="baseline"){
   await dialog.waitFor();
   await capture("style-unexpected-reopen");
  }else{
   assert.equal(await dialog.count(),0);
   assert.equal((await snapshot()).revision,revision);
   await quick.press("Enter");
   await dialog.waitFor();
   await page.evaluate(()=>{
    const api=document.querySelector("#diagram").diagramEngine;
    api.Select([],["revise"]);
    api.Select([],["review-route"]);
   });
   await dialog.waitFor({state:"hidden"});
   await frame();
   assert.equal(await dialog.count(),0);
   assert.equal((await snapshot()).revision,revision);
   await quick.press("Enter");
   await dialog.waitFor();
   await page.keyboard.press("Escape");
   await dialog.waitFor({state:"hidden"});

   const before=await snapshot();
   const input=inspector.getByRole("textbox",{name:"Waypoint 1 X",exact:true});
   await inspector.getByText("Exact coordinates",{exact:true}).click();
   await input.fill("1e999");
   await button("Apply properties").press("Enter");
   await page.locator(".de-status").filter({hasText:"Enter a finite X coordinate for waypoint 1"}).waitFor();
   assert.equal((await snapshot()).revision,before.revision);
   assert.deepEqual((await snapshot()).document,before.document);
   const editStart=performance.now();
   await input.fill("410.125");
   await inspector.getByRole("textbox",{name:"Waypoint 1 Y",exact:true}).fill("-0");
   await button("Apply properties").press("Enter");
   await exactPins([[410.125,0],[560,180]]);
   const editsMs=Math.round(performance.now()-editStart);
   const changed=await snapshot(),expected=structuredClone(before.document);
   expected.edges.find(edge=>edge.id==="review-route").EdgeParams.waypoints[0]=[410.125,-0];
   assert.deepEqual(changed.document,expected);
   assert.ok(Object.is(changed.document.edges.find(edge=>edge.id==="review-route").EdgeParams.waypoints[0][1],-0));
   await capture("exact-coordinates");
   await button("Undo project edit").click();
   await exactPins([[400,380],[560,180]]);
   await button("Redo project edit").click();
   await exactPins([[410.125,0],[560,180]]);
   assert.deepEqual((await snapshot()).document,expected);

   await button("Save project").click();
   await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
   await page.evaluate(()=>window.studio.onProject(()=>{window.precisionReopened=true;}));
   await button("Open project").click();
   await page.waitForFunction(()=>window.precisionReopened);
   assert.deepEqual((await snapshot()).document,expected);
   await button("Export diagram").click();
   await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.");
   assert.deepEqual(JSON.parse(await readFile(native,"utf8")),expected);
   const svg=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Export("svg"));
   assert.match(svg,/Reviewed evidence/);
   await writeFile(join(folder,"precision.svg"),svg);
   await writeFile(join(folder,"result-details.json"),JSON.stringify({desktop,narrowWidth:680,editsMs,
    exactCoordinateActions:3,rejectedNonfinite:true,styleSessionDismissed:true,sameTick:true,
    nativeReopen:true,allUneditedRecordsExact:true,longCanvasLabelHidden:true},null,2));
  }
  assert.deepEqual(errors,[]);
  assert.ok(await hidden());
  console.log(JSON.stringify({folder,mode,hidden:true,objects:19,
   baselineModalReopened:mode==="baseline",exactWaypoints:mode==="candidate"},null,2));
 }finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
