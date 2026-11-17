const assert=require("node:assert/strict"),{join,resolve}=require("node:path");
const {mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");
const [release,evidence,domain="purchase"]=process.argv.slice(2);
const tasks={
 purchase:["Request","Check budget","Review","Approve","Issue order","Receive","Reconcile","Archive","Request correction"],
 pipeline:["Collect","Validate","Review schema","Normalize","Load","Index","Query","Publish","Quarantine"],
 architecture:["Client","Gateway","Authorize","Service","Database","Cache","Events","Monitor","Reject request"],
};
if(!release||!evidence||!tasks[domain])throw Error("Use node studio/verify-common-workflows.cjs PORTABLE EVIDENCE [purchase|pipeline|architecture]");
const labels=tasks[domain];
async function session(folder,profile,project,saves,work){
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
 args:["--studio-background"],cwd:folder,env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),65000);watchdog.unref();
 try{
  const page=await app.firstWindow();page.setDefaultTimeout(6500);
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await app.evaluate(({dialog},files)=>{
   dialog.showSaveDialog=async()=>({canceled:false,filePath:files.saves.shift()});
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[files.project]});
   dialog.showMessageBox=async()=>({response:0});
  },{project,saves});
  const actions=[];
  const button=name=>page.getByRole("button",{name,exact:true});
  const canvas=page.locator("#diagram").getByRole("region",{name:"Diagram canvas"});
  const command=async name=>{
   actions.push("command "+name);await canvas.press("Control+Shift+p");
   const input=page.getByRole("combobox",{name:"Find an available command"});
   await input.fill(name);assert.equal(await page.getByRole("option",{selected:true}).locator("span").textContent(),name);
   await input.press("Enter");
  };
  const read=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
  const result=await work({page,button,canvas,command,read,actions});
  assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
  return {...result,actions};
 }finally{clearTimeout(watchdog);await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});await app.close().catch(()=>{});}
}
(async()=>{
 const folder=await mkdtemp(join(evidence,"common-publication-"+domain+"-"));
 const project=join(folder,"chart.destudio"),native=join(folder,"chart.json"),svg=join(folder,"chart.svg");
 const first=await session(folder,"author",project,[project],async({page,button,canvas,command,read,actions})=>{
  const start=performance.now();
  actions.push("File");await button("File").press("Enter");
  actions.push("New blank project");await button("New blank project").press("Enter");
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===0);
  const name=async label=>{
   actions.push("label edit");await canvas.press("F2");
   const input=page.getByRole("textbox",{name:"Direct label",exact:true});
   await input.fill(label);await input.press("Control+Enter");
   await page.waitForFunction(label=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.label===label),label);
  };
  await command("Add node");await name(labels[0]);
  const newShape=page.getByLabel("New shape",{exact:true});
  await newShape.selectOption("roundrect");
  const add=async label=>{
   actions.push("connected shape");
   await canvas.press("Shift+Enter");
   const input=page.getByRole("textbox",{name:"Connected shape label",exact:true});
   await input.fill(label);await input.press("Control+Enter");
   await page.waitForFunction(label=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(n=>n.label===label),label);
  };
  for(const label of labels.slice(1,8))await add(label);
  const find=async label=>{
   actions.push("find "+label);await canvas.press("Control+f");
   const input=page.getByRole("searchbox",{name:"Find diagram content"});
   await input.fill(label);await input.press("Enter");
   await page.waitForFunction(label=>{
    const api=document.querySelector("#diagram").diagramEngine,ids=api.Inspect().selection.nodes;
    return api.Save().nodes.some(n=>ids.includes(n.id)&&n.label===label);
   },label);
   await input.press("Escape");
  };
  await find(labels[2]);await add(labels[8]);
  await find(labels[2]);await name(labels[2]+" / revised");
  const revised=await read();
  const ids=new Map(revised.nodes.map(n=>[n.label,n.id]));
  const expected=[...labels.slice(0,7).map((x,i)=>[i,i+1]),[2,8]];
  const resolved=labels.map((label,i)=>i===2?label+" / revised":label);
  const topology=expected.map(([a,b])=>[ids.get(resolved[a]),ids.get(resolved[b])]);
  assert.deepEqual(revised.edges.map(e=>[e.source,e.target]),topology);
  await command("Preview slide layout");
  const preview=page.getByRole("dialog",{name:"Slide layout preview",exact:true});
  await preview.getByRole("button",{name:"Apply slide layout",exact:true}).waitFor();
  await writeFile(join(folder,"preview.txt"),await preview.innerText());
  
  await page.evaluate(()=>{
   const root=document.querySelector("#diagram"),api=root.diagramEngine,view=api.Save().ViewportParams;
   window.cameraBeforeSlide={...view,x:view.x+12};
   api.Update({ViewportParams:window.cameraBeforeSlide});
   root.addEventListener("diagramengine:change",event=>{
    if(event.detail.reason==="slide layout")window.cameraAtSlide=api.Save().ViewportParams;
   });
  });
  actions.push("apply slide layout");await preview.getByRole("button",{name:"Apply slide layout",exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>window.cameraAtSlide),await page.evaluate(()=>window.cameraBeforeSlide));
  await preview.waitFor({state:"hidden"});
  await command("Fit");
  const authored=await read();
  actions.push("select all nodes");await canvas.press("Control+a");
  await command("Edit selection");
  const inspector=page.getByRole("complementary",{name:"Selection inspector"});
  actions.push("font size 20");await inspector.getByRole("spinbutton",{name:"font_size",exact:true}).fill("20");
  actions.push("apply checked font size");await inspector.getByRole("button",{name:"Apply 1 checked field",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.every(n=>n.NodeStyleParams.font_size===20));
  const formatted=await read();
  assert.deepEqual(formatted.nodes.map((node,i)=>({...node,NodeStyleParams:{...node.NodeStyleParams,font_size:authored.nodes[i].NodeStyleParams.font_size}})),authored.nodes);
  assert.deepEqual(formatted.edges,authored.edges);
  await command("Save project");
  await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
  return {authorSaveMs:performance.now()-start,document:await read()};
 });
 const second=await session(folder,"reopen",project,[native,svg],async({page,button,canvas,command,read,actions})=>{
  const start=performance.now();
  await page.evaluate(()=>window.studio.onProject(()=>{window.commonReopen=true;}));
  await command("Open project");await page.waitForFunction(()=>window.commonReopen);
  assert.deepEqual(await read(),first.document);
  const exportOne=async()=>{
   await page.evaluate(()=>{
    window.nativeExported=false;
    const observer=new MutationObserver(()=>{if(document.querySelector("#status").textContent==="Diagram exported."){
     window.nativeExported=true;observer.disconnect();
    }});
    observer.observe(document.querySelector("#status"),{childList:true,subtree:true,characterData:true});
   });
   await command("Export diagram");await page.waitForFunction(()=>window.nativeExported);
  };
  await exportOne();await exportOne();
  assert.deepEqual(JSON.parse(await readFile(native,"utf8")),first.document);
  const xml=await readFile(svg,"utf8");
  assert.equal((xml.match(/data-node-id=/g)||[]).length,9);
  assert.equal((xml.match(/data-edge-id=/g)||[]).length,8);
  const bytes=await appPNG(page,xml);
  await writeFile(join(folder,"published-1080.png"),Buffer.from(bytes,"base64"));
  const smallestLabelPx=await page.evaluate(svg=>{
   const root=new DOMParser().parseFromString(svg,"image/svg+xml").documentElement;
   const scale=Math.min(1080/Number(root.getAttribute("width")),608/Number(root.getAttribute("height")));
   return Math.min(...[...root.querySelectorAll("text")].filter(n=>n.textContent.trim()).map(n=>Number(n.getAttribute("font-size"))))*scale;
  },xml);
  assert.ok(smallestLabelPx>=16,"Inspect publication text at intended display size");
  return {reopenExportMs:performance.now()-start,exact:true,smallestLabelPx};
 });
 const {document,...author}=first;
 const result={folder,domain,labels,author,reopened:second,nodes:document.nodes.length,edges:document.edges.length};
 await writeFile(join(folder,"receipt.json"),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));
})().catch(error=>{console.error(error);process.exitCode=1;});
async function appPNG(page,svg){
 return page.evaluate(async svg=>{
  const image=new Image();image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);await image.decode();
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=608;
  const ctx=canvas.getContext("2d"),scale=Math.min(1080/image.width,608/image.height);
  const w=image.width*scale,h=image.height*scale;ctx.fillStyle="#fff";ctx.fillRect(0,0,1080,608);
  ctx.drawImage(image,(1080-w)/2,(608-h)/2,w,h);
  return canvas.toDataURL().split(",")[1];
 },svg);
}