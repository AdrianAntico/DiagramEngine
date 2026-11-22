const assert=require("node:assert/strict");
const {join,resolve}=require("node:path");
const {mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");

const [release,evidence]=process.argv.slice(2);
if(!release||!evidence)throw Error("Use node studio/verify-connected.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");

(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"connected-"));
 const project=join(folder,"connected.destudio"),native=join(folder,"connected.json");
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background","--force-device-scale-factor=1.25"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),95000);
 watchdog.unref();
 try{
  const page=await app.firstWindow();
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  const button=name=>page.getByRole("button",{name,exact:true});
  const state=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
  const canvas=page.locator(".de-canvas");
  const rendered=label=>canvas.locator(".react-flow__node").getByText(label,{exact:true});
  const edgeCount=count=>page.waitForFunction(count=>document.querySelector("#diagram").diagramEngine.Save().edges.length===count,count);
  const hidden=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible()));
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await app.evaluate(({BrowserWindow,dialog},paths)=>{
   BrowserWindow.getAllWindows()[0].setContentSize(1380,900);
   const saves=[paths.project,paths.native];
   dialog.showSaveDialog=async()=>({canceled:false,filePath:saves.shift()});
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[paths.project]});
   dialog.showMessageBox=async()=>({response:0});
  },{project,native});
  await button("File").click();
  await button("New from sample").click();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine,seed=api.Save();
   const source={...seed.nodes[0],label:"Initial source"};
   window.initialConnected={nodes:[source],edges:[],metadata:{zero:-0},ViewportParams:{x:30,y:30,zoom:0.8}};
   api.Update(window.initialConnected);
   api.Select([source.id]);
  });
  await rendered("Initial source").waitFor();
  const start=performance.now();
  await button("Add node").click();
  await rendered("Initial source").click();
  await rendered("New roundrect").click({modifiers:["Shift"]});
  await button("Add connection").click();
  const connection=page.getByRole("dialog",{name:"Create connection"});
  await connection.getByRole("button",{name:"Create connection",exact:true}).click();
  await edgeCount(1);
  const manualMs=Math.round(performance.now()-start);
  const manual=(await state()).document;
  assert.equal(manual.edges[0].source,manual.nodes[0].id);
  assert.equal(manual.edges[0].target,manual.nodes[1].id);
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine;
   api.Update(window.initialConnected);
   api.Select([window.initialConnected.nodes[0].id]);
  });
  const rapid=performance.now();
  await button("Add connected shape").press("Enter");
  await edgeCount(1);
  const connectedMs=Math.round(performance.now()-rapid);
  const quick=(await state()).document;
  assert.equal(quick.edges[0].source,quick.nodes[0].id);
  assert.equal(quick.edges[0].target,quick.nodes[1].id);
  assert.equal(quick.edges[0].EdgeParams.routing,"orthogonal");

  // Prepare a nested, typed source with an alternate output and a hidden obstacle.
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine,seed=api.Save();
   const make=(id,label,geometry,ports=[],metadata={})=>({...structuredClone(seed.nodes[0]),id,label,
    NodeParams:{...seed.nodes[0].NodeParams,...geometry},ports,metadata});
   const port=(id,side)=>({id,label:id,side,offset:.5,direction:"output",value_type:"telemetry",max_connections:1});
   api.Update({title:"Telemetry intake",nodes:[
    make("group","Telemetry services",{x:40,y:20,shape:"group",width:920,height:320}),
    make(1,"Telemetry producer",{x:40,y:90,parent:"group"},[port("east","right"),port("north","top")],{zero:-0,precision:1.0000000000000002}),
    make("1","Reserved capacity",{x:285,y:90,parent:"group"},[],{diagramStudioLayer:"reserve"})
   ],edges:[],metadata:{zero:-0,diagramStudioLayers:[
    {id:"base",name:"Base",visible:true,locked:false},
    {id:"reserve",name:"Reserve",visible:false,locked:false},
    {id:"links",name:"Links",visible:true,locked:false}
   ]}});
   api.Select([1]);
  });
  await page.getByRole("tab",{name:"Layers",exact:true}).click();
  await button("Links").click();
  await page.getByLabel("New shape",{exact:true}).selectOption("database");
  const output=page.getByLabel("Connected shape output port",{exact:true});
  assert.ok(await button("Add connected shape").isDisabled());
  await output.selectOption("north");
  const before=await state();
  await button("Add connected shape").press("Enter");
  await page.locator(".de-status").filter({hasText:/No room|does not fit/}).waitFor();
  assert.equal((await state()).revision,before.revision);
  assert.deepEqual((await state()).document,before.document);
  await output.selectOption("east");
  await button("Add connected shape").click();
  await edgeCount(1);
  const authored=(await state()).document;
  const added=authored.nodes.at(-1),edge=authored.edges[0];
  assert.equal(authored.nodes.length,4);
  assert.deepEqual(authored.nodes.slice(0,3),before.document.nodes);
  assert.equal(added.NodeParams.parent,"group");
  assert.ok(added.NodeParams.x>=before.document.nodes[2].NodeParams.x+before.document.nodes[2].NodeParams.width+28);
  assert.equal(added.metadata.diagramStudioLayer,"links");
  assert.equal(edge.metadata.diagramStudioLayer,"links");
  assert.equal(edge.source,1);
  assert.equal(edge.target,added.id);
  assert.equal(edge.EdgeParams.source_port,"east");
  assert.equal(edge.EdgeParams.target_port,"input");
  assert.deepEqual(added.ports.map(p=>[p.side,p.direction,p.value_type]),[["left","input","telemetry"]]);

  await button("Fit").click();
  await rendered("Telemetry producer").click();
  await output.selectOption("east");
  const full=await state();
  await button("Add connected shape").click();
  await page.locator(".de-status").filter({hasText:/Port capacity exceeded/}).waitFor();
  assert.equal((await state()).revision,full.revision);
  assert.deepEqual((await state()).document,full.document);
  await button("Undo project edit").click();
  await edgeCount(0);
  assert.equal((await state()).document.nodes.length,3);
  await button("Redo project edit").click();
  await edgeCount(1);
  assert.deepEqual((await state()).document.nodes,authored.nodes);
  assert.deepEqual((await state()).document.edges,authored.edges);

  await button("Fit").click();
  await rendered("New database").waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const linkLabel="Telemetry producer → New database";
  const layerObjects=page.getByRole("list",{name:"Layer objects"});
  const layerConnection=layerObjects.getByRole("button",{name:linkLabel,exact:true});
  await layerConnection.waitFor();
  assert.equal(await layerConnection.getAttribute("title"),"string "+edge.id);
  const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents
   .capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
  await writeFile(join(folder,"connected-shape.png"),Buffer.from(png,"base64"));
  await page.getByRole("tab",{name:"Find",exact:true}).click();
  await page.getByRole("searchbox",{name:"Find diagram content"}).fill(edge.id);
  await button(linkLabel).press("Enter");
  await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Inspect().selection.edges[0]===id,edge.id);
  await button("Save project").click();
  await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
  const saved=(await state()).document;
  await page.evaluate(()=>window.studio.onProject(()=>{window.connectedReopened=true;}));
  await button("Open project").click();
  await page.waitForFunction(()=>window.connectedReopened);
  assert.deepEqual((await state()).document,saved);
  await button("Export diagram").click();
  await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.");
  assert.deepEqual(JSON.parse(await readFile(native,"utf8")),saved);
  assert.ok(Object.is(saved.nodes[1].metadata.zero,-0));
  const exported=await page.evaluate(()=>{
   const markup=document.querySelector("#diagram").diagramEngine.Export("svg");
   const xml=new DOMParser().parseFromString(markup,"image/svg+xml");
   return {markup,root:xml.documentElement.localName,parserError:!!xml.querySelector("parsererror"),
    labels:Array.from(xml.querySelectorAll("text"),node=>node.textContent)};
  });
  assert.equal(exported.root,"svg");
  assert.equal(exported.parserError,false);
  assert.ok(exported.labels.includes("Telemetry producer")&&exported.labels.includes("New database"));
  await writeFile(join(folder,"connected.svg"),exported.markup);
  assert.deepEqual(errors,[]);
  assert.ok(await hidden());
  console.log(JSON.stringify({folder,manualActions:5,manualMs,connectedActions:1,connectedMs,
   typedSource:true,layerAndGroup:true,blockedLane:true,capacityRefused:true,atomicUndoRedo:true,exactReopen:true,namedConnectionNavigation:true,svg:true,hidden:true},null,2));
 }finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
