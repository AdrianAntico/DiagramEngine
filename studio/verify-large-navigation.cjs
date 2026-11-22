const assert=require("node:assert/strict");
const {mkdir,mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {join,resolve}=require("node:path");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");

const [release,evidence,fixtures,mode,count="12"]=process.argv.slice(2);
if (!fixtures||!["current","baseline","endurance"].includes(mode)) {
 throw Error("Use EXE EVIDENCE FIXTURES current|baseline, or EXE EVIDENCE DIAGRAM endurance [4..40]");
}
const button=(page,name)=>page.getByRole("button",{name,exact:typeof name==="string"});
const canvas=page=>page.locator("#diagram").getByRole("region",{name:"Diagram canvas",exact:true});
const read=page=>page.$eval("#diagram",root=>root.diagramEngine.Inspect());
const camera=page=>page.$eval("#diagram",root=>root.diagramEngine.flow.getViewport());
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const wait=(page,check,arg)=>page.waitForFunction(check,arg,{polling:16});
const waitCamera=(page,expected)=>wait(page,value=>{
 const next=document.querySelector("#diagram").diagramEngine.flow.getViewport();
 return Object.keys(value).every(key=>Math.abs(value[key]-next[key])<0.01);
},expected);
const closeEnough=(first,second)=>Object.keys(first).every(k=>Math.abs(first[k]-second[k])<0.01);
const format=s=>Math.round(s*10)/10;
const profileMemory=mode==="endurance"&&process.env.DIAGRAMENGINE_ENDURANCE_HEAP==="1";

async function hiddenSession(folder,profile,work){
 const app=await _electron.launch({executablePath:resolve(release),cwd:folder,timeout:15000,
  args:["--studio-background","--disable-renderer-backgrounding","--disable-backgrounding-occluded-windows",
   ...(profileMemory?["--enable-precise-memory-info","--js-flags=--expose-gc"]:[])],
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)}});
 const limit=setTimeout(()=>app.process().kill(),115000);
 limit.unref();
 try{
  await app.evaluate(({BrowserWindow,dialog})=>{
   const window=BrowserWindow.getAllWindows()[0];
   if(window.isVisible())throw Error("Navigation witness requires a hidden application.");
   window.setContentSize(1380,920);
   window.webContents.setBackgroundThrottling(false);
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[globalThis.navInput]});
   dialog.showSaveDialog=async()=>({canceled:false,filePath:globalThis.navOutput});
   dialog.showMessageBox=async(_window,options)=>{
    if(options.message==="Save changes to this Studio project?")return {response:2};
    throw Error("Unexpected modal in navigation witness");
   };
  });
  const page=await app.firstWindow(),errors=[];
  page.setDefaultTimeout(12000);
  page.on("pageerror",error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector("#diagram")?.diagramEngine?.flow);
  const files=(input,output)=>app.evaluate((_electron,{input,output})=>{
   globalThis.navInput=input;globalThis.navOutput=output;
  },{input,output});
  const capture=async name=>{
   await frames(page);
   const raw=await app.evaluate(async({BrowserWindow})=>{
    const window=BrowserWindow.getAllWindows()[0];
    if(window.isVisible())throw Error("Navigation witness requires a hidden application.");
    const png=await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false});
    return png.toPNG().toString("base64");
   });
   await writeFile(join(folder,name),Buffer.from(raw,"base64"));
  };
  const rendererMemory=()=>app.evaluate(({app:owned,BrowserWindow})=>{
   const pid=BrowserWindow.getAllWindows()[0].webContents.getOSProcessId();
   const memory=owned.getAppMetrics().find(process=>process.pid===pid)?.memory;
   return memory?{workingSetKiB:memory.workingSetSize,privateKiB:memory.privateBytes}:null;
  });
  await work(page,files,capture,rendererMemory);
  assert.deepEqual(errors,[]);
 }finally{
  await app.evaluate(({app:owned})=>{setTimeout(()=>owned.exit(0),0);}).catch(()=>{});
  await app.close().catch(()=>{});
  clearTimeout(limit);
 }
}

async function verify(){
 await mkdir(evidence,{recursive:true});
 const folder=await mkdtemp(join(resolve(evidence),mode+"-"));
 const results=[];
 let final;
 await hiddenSession(folder,"author",async(page,files,capture)=>{
  for(const size of [50,100,200,500]){
   const source=resolve(fixtures,"telemetry-"+size+".diagram.json"),saved=join(folder,"telemetry-"+size+".destudio");
   const original=JSON.parse(await readFile(source,"utf8")),started=performance.now();
   await files(source,saved);
   await button(page,"File").press("Enter");
   await button(page,/Import diagram as new project/).press("Enter");
   await wait(page,id=>document.querySelector("#diagram").diagramEngine.Save().id===id,original.id);
   const ready=performance.now();
   const before=await read(page),home=await camera(page);
   assert.deepEqual(before.document,original);
   const field=page.getByRole("complementary",{name:"Diagram inspector"}).getByRole("textbox",{name:"Label",exact:true});
   let locate,trace,edit,overview,nested,linksSeen,minimumPixels;
   if(mode==="current"){
    await button(page,"Explore groups").press("Enter");
    const panel=page.getByRole("region",{name:"Navigate diagram",exact:true});
    await panel.getByRole("navigation",{name:"Diagram levels"}).waitFor();
    await wait(page,()=>document.querySelectorAll("#diagram .react-flow__node[data-nav-group]").length===5&&
     document.querySelectorAll("#diagram .de-navigation-summary").length===1);
    overview=performance.now()-ready;
    assert.equal(await page.locator("#diagram .react-flow__node:not([data-nav-ancestor])").count(),5);
    const sizes=await page.locator("#diagram [data-nav-group] .de-node-label").evaluateAll(items=>items.map(item=>{
     const app=item.closest(".de-app"),zoom=Number(app.style.getPropertyValue("--de-nav-zoom"));
     return parseFloat(getComputedStyle(item).fontSize)*zoom;
    }));
    minimumPixels=Math.min(...sizes);
    assert.ok(minimumPixels>=11.9);
    if(size===500){
     await capture("500-overview.png");
     const priorZoom=(await camera(page)).zoom;
     await canvas(page).getByRole("button",{name:/zoom in/i}).press("Enter");
     await wait(page,zoom=>document.querySelector("#diagram").diagramEngine.flow.getZoom()>zoom,priorZoom);
     assert.deepEqual((await read(page)).document.ViewportParams,original.ViewportParams);
     await panel.getByRole("button",{name:"Fit this level",exact:true}).press("Enter");
    }
    const startLocate=performance.now();
    await panel.getByRole("button",{name:"North region",exact:true}).press("Enter");
    await panel.getByRole("button",{name:"Validation",exact:true}).press("Enter");
    await panel.getByRole("button",{name:"Normalize",exact:true}).press("Enter");
    await wait(page,()=>document.querySelector("#diagram").diagramEngine.Inspect().selection.nodes[0]==="1");
    locate=performance.now()-startLocate;
    const inside=await read(page),childView=await camera(page);
    assert.deepEqual(inside.selection.nodes,["1"]);
    assert.deepEqual(inside.document,original);
    nested=await page.locator("#diagram .react-flow__node:not([data-nav-ancestor])").count();
    const traceStart=performance.now();
    await panel.getByRole("button",{name:/^Connections \(/}).press("Enter");
    linksSeen=await panel.locator("li").count();
    await panel.getByRole("searchbox",{name:"Filter this diagram level"}).fill("North to South relay");
    await panel.getByRole("button",{name:"North to South relay",exact:true}).press("Enter");
    await panel.getByText("Target:",{exact:false}).waitFor();
    await wait(page,()=>document.querySelectorAll("#diagram .react-flow__edge").length===1&&
     document.querySelector("#diagram").diagramEngine.Inspect().selection.edges[0]==="regional-bridge");
    trace=performance.now()-traceStart;
    assert.deepEqual((await read(page)).selection.edges,["regional-bridge"]);
    assert.ok(await button(page,"Add node").isDisabled());
    assert.equal(await page.locator("#diagram .react-flow__edge").count(),1);
    if(size===200)await capture("200-boundary-connection.png");
    await panel.getByRole("button",{name:"Back to level",exact:true}).press("Enter");
    await waitCamera(page,childView);
    assert.ok(closeEnough(await camera(page),childView));
    assert.deepEqual((await read(page)).document.ViewportParams,original.ViewportParams);
    await panel.getByRole("button",{name:/^Objects \(/}).press("Enter");
    await panel.getByRole("searchbox").fill("Normalize");
    const editStart=performance.now();
    await panel.getByRole("button",{name:"Edit Normalize",exact:true}).press("Enter");
    await field.fill("Verified normalization");
    await field.press("Control+Enter");
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.id==="1"&&n.label==="Verified normalization"));
    edit=performance.now()-editStart;
    if(size===500)await capture("500-nested-edit.png");
    await button(page,"Full diagram").press("Enter");
    await waitCamera(page,home);
    assert.ok(closeEnough(await camera(page),home));
    assert.deepEqual((await read(page)).selection,before.selection);
   }else{
    const locateStart=performance.now();
    await canvas(page).press("Control+f");
    const find=page.getByRole("searchbox",{name:"Find diagram content"});
    await find.fill("node string 1");
    await find.press("Enter");
    await wait(page,()=>document.querySelector("#diagram").diagramEngine.Inspect().selection.nodes[0]==="1");
    locate=performance.now()-locateStart;
    const traceStart=performance.now();
    await canvas(page).press("Control+f");
    await find.fill("edge North to South relay");
    await find.press("Enter");
    await wait(page,()=>document.querySelector("#diagram").diagramEngine.Inspect().selection.edges[0]==="regional-bridge");
    trace=performance.now()-traceStart;
    const editStart=performance.now();
    await canvas(page).press("Control+f");
    await find.fill("node string 1");
    await find.press("Control+Enter");
    await field.fill("Verified normalization");
    await field.press("Control+Enter");
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.id==="1"&&n.label==="Verified normalization"));
    edit=performance.now()-editStart;
   }
   const expected=structuredClone(original);
   expected.nodes.find(n=>n.id==="1").label="Verified normalization";
   const value=(await read(page)).document;
   if(mode==="baseline")expected.ViewportParams=value.ViewportParams;
   assert.deepEqual(value,expected);
   await button(page,"Undo project edit").press("Enter");
   await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.id==="1"&&n.label==="Normalize"));
   await button(page,"Redo project edit").press("Enter");
   await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.id==="1"&&n.label==="Verified normalization"));
   const savedValue=(await read(page)).document;
   const saveStart=performance.now();
   await button(page,"Save project").press("Enter");
   await page.getByText("Saved",{exact:true}).waitFor();
   const save=format(performance.now()-saveStart);
   results.push({size,links:original.edges.length,open:format(ready-started),overview:overview&&format(overview),
    locate:format(locate),trace:format(trace),edit:format(edit),save,nested,linksSeen,minimumPixels});
   final={saved,value:savedValue};
  }
 });
 await hiddenSession(folder,"fresh",async(page,files)=>{
  await files(final.saved,final.saved);
  await button(page,"Open project").press("Enter");
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===500);
  assert.deepEqual((await read(page)).document,final.value);
  assert.equal(await page.locator("#diagram [data-navigation]").count(),0);
  if(mode!=="current")return;
  const importFixture=async leaf=>{
   const path=resolve(fixtures,leaf),reference=JSON.parse(await readFile(path,"utf8"));
   await files(path,final.saved);
   await button(page,"File").press("Enter");
   await button(page,/Import diagram as new project/).press("Enter");
   await wait(page,id=>document.querySelector("#diagram").diagramEngine.Save().id===id,reference.id);
   return reference;
  };
  const open=await importFixture("telemetry-50.diagram.json");
  const panel=page.getByRole("region",{name:"Navigate diagram",exact:true});
  await button(page,"Explore groups").press("Enter");
  await panel.getByRole("button",{name:"North region",exact:true}).press("Enter");
  await panel.getByRole("button",{name:"Validation",exact:true}).press("Enter");
  await button(page,"Add node").press("Enter");
  await wait(page,()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===51);
  const added=(await read(page)).document.nodes.find(node=>!open.nodes.some(prior=>prior.id===node.id));
  assert.equal(added.NodeParams.parent,"area-0-1");
  await button(page,"Undo project edit").press("Enter");
  await wait(page,()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===50);
  assert.deepEqual((await read(page)).document,open);
  const reference=await importFixture("telemetry-locked.diagram.json");
  await button(page,"Explore groups").press("Enter");
  await panel.getByRole("button",{name:"West region",exact:true}).press("Enter");
  await panel.getByRole("button",{name:"Collection",exact:true}).press("Enter");
  assert.ok(await button(page,"Add node").isDisabled());
  assert.ok(await panel.getByRole("button",{name:"Edit Intake",exact:true}).isDisabled());
  assert.deepEqual((await read(page)).document,reference);
 });
 await writeFile(join(folder,"results.json"),JSON.stringify({mode,freshExactReopen:true,
  scopedCreateAndUndo:mode==="current",lockedScopeReadOnly:mode==="current",results},null,2));
 process.stdout.write(JSON.stringify({folder,results})+"\n");
}

function latency(values){
 const ordered=[...values].sort((a,b)=>a-b), percentile=p=>format(ordered[Math.ceil(p*ordered.length)-1]);
 return {samples:ordered.length,p50:percentile(.5),p95:percentile(.95),max:format(ordered.at(-1))};
}

async function verifyEndurance(){
 const cycles=Number(count);
 assert.ok(Number.isInteger(cycles)&&cycles>=4&&cycles<=40,"Use 4 to 40 editing cycles");
 await mkdir(evidence,{recursive:true});
 const folder=await mkdtemp(join(resolve(evidence),"endurance-"));
 const source=resolve(fixtures),original=JSON.parse(await readFile(source,"utf8"));
 assert.ok(original.nodes.length>=25&&original.nodes.length<=500,"Use a 25 to 500 object fixture");
 const expected=structuredClone(original),saved=join(folder,"retained.destudio");
 const samples={locate:[],edit:[],editFrames:[],undoRedo:[],historyFrames:[],save:[]},memory=[];
 const targets=original.nodes.filter(node=>typeof node.id==="string"&&node.NodeParams.shape!=="group");
 assert.ok(targets.length>=cycles,"Need a distinct editable text identity per cycle");
 const waitLabel=(page,id,label)=>wait(page,({id,label})=>document.querySelector("#diagram")
  .diagramEngine.Save().nodes.some(node=>node.id===id&&node.label===label),{id,label});
 const save=async page=>{
  const start=performance.now();
  await button(page,"Save project").press("Enter");
  await page.getByText("Saved",{exact:true}).waitFor();
  samples.save.push(performance.now()-start);
 };
 let freshOpenMs,wire;
 const memorySample=async(page,rendererMemory,cycle,collect=false)=>{
  if(collect)await page.evaluate(()=>{
   if(typeof globalThis.gc!=="function")throw Error("Chrome did not expose its diagnostic garbage collector");
   globalThis.gc();
  });
  const browser=await page.evaluate(()=>({
   usedHeapBytes:performance.memory?.usedJSHeapSize??null,
   committedHeapBytes:performance.memory?.totalJSHeapSize??null,
   mountedNodes:document.querySelectorAll("#diagram .react-flow__node").length,
   mountedEdges:document.querySelectorAll("#diagram .react-flow__edge").length,
  }));
  return {cycle,afterExplicitCollection:collect,...await rendererMemory(),...browser};
 };
 await hiddenSession(folder,"author",async(page,files,capture,rendererMemory)=>{
  await files(source,saved);
  await button(page,"File").press("Enter");
  await button(page,/Import diagram as new project/).press("Enter");
  await wait(page,id=>document.querySelector("#diagram").diagramEngine.Save().id===id,original.id);
  assert.deepEqual((await read(page)).document,original);
  const host=await page.evaluate(()=>window.studio.state());
  wire={projectBytes:Buffer.byteLength(host.project),effectiveDiagramBytes:Buffer.byteLength(host.diagram),
   includesRetainedBase:Object.hasOwn(JSON.parse(host.project),"base")};
  assert.deepEqual(JSON.parse(host.diagram),original);
  await frames(page);
  memory.push(await memorySample(page,rendererMemory,0,profileMemory));
  const find=page.getByRole("searchbox",{name:"Find diagram content"});
  const label=page.getByRole("complementary",{name:"Diagram inspector"}).getByRole("textbox",{name:"Label",exact:true});
  for(let cycle=0;cycle<cycles;cycle++){
   const index=Math.floor(cycle*targets.length/cycles),target=targets[index];
   const updated=target.label+" (verified "+(cycle+1)+")";
   const locate=performance.now();
   await canvas(page).press("Control+f");
   await find.fill("node string "+target.id);
   await find.press("Control+Enter");
   await label.waitFor();
   assert.deepEqual((await read(page)).selection.nodes,[target.id]);
   samples.locate.push(performance.now()-locate);
   const edit=performance.now();
   await label.fill(updated);
   await label.press("Control+Enter");
   await waitLabel(page,target.id,updated);
   samples.edit.push(performance.now()-edit);
   const editFrameStart=performance.now();
   await frames(page);
   samples.editFrames.push(performance.now()-editFrameStart);
   expected.nodes.find(node=>node.id===target.id).label=updated;
   const history=performance.now();
   await button(page,"Undo project edit").press("Enter");
   await waitLabel(page,target.id,target.label);
   await button(page,"Redo project edit").press("Enter");
   await waitLabel(page,target.id,updated);
   samples.undoRedo.push(performance.now()-history);
   const historyFrameStart=performance.now();
   await frames(page);
   samples.historyFrames.push(performance.now()-historyFrameStart);
   if(cycle===0||(cycle+1)%4===0||cycle+1===cycles){
    await save(page);
    const actual=(await read(page)).document;
    expected.ViewportParams=actual.ViewportParams;
    assert.deepEqual(actual,expected);
    memory.push(await memorySample(page,rendererMemory,cycle+1));
   }
  }
  if(profileMemory) memory.push(await memorySample(page,rendererMemory,cycles,true));
  await capture("edited-diagram.png");
 });
 await hiddenSession(folder,"fresh",async(page,files)=>{
  await files(saved,saved);
  const start=performance.now();
  await button(page,"Open project").press("Enter");
  await wait(page,id=>document.querySelector("#diagram").diagramEngine.Save().id===id,expected.id);
  await frames(page);
  freshOpenMs=format(performance.now()-start);
  assert.deepEqual((await read(page)).document,expected);
 });
 const result={mode,source,nodes:original.nodes.length,edges:original.edges.length,cycles,
  linkedGeometryPreserved:true,freshExactReopen:true,freshOpenMs,memory,wire,
  milliseconds:Object.fromEntries(Object.entries(samples).map(([name,values])=>[name,latency(values)])),
  rawMilliseconds:samples};
 await writeFile(join(folder,"results.json"),JSON.stringify(result,null,2));
 process.stdout.write(JSON.stringify({folder,...result})+"\n");
}

(mode==="endurance"?verifyEndurance():verify()).catch(error=>{console.error(error);process.exitCode=1;});
