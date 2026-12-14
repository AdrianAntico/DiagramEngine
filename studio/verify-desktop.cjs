const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
const assert=require("node:assert/strict");
const {join,resolve}=require("node:path"), {mkdtemp,readFile,writeFile}=require("node:fs/promises"),{createServer}=require("node:http");
const [release, evidence]=process.argv.slice(2);
if (!release || !evidence) throw Error("Use node studio/verify-desktop.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");
const root=resolve(evidence), executable=resolve(release,"DiagramEngine Studio.exe");
const assets=resolve(release,"resources","app","dist");
(async()=>{
 const dir=await mkdtemp(join(root,"run-")), project=join(dir,"qualified.destudio"), deck=join(dir,"qualified.pptx");
 const server=createServer(async (request,response)=>{
   try {
     if(request.url==="/"){response.setHeader("Content-Type","text/html");response.end('<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><script src="/runtime.js"></script><div id="diagram"></div></html>');return;}
     const name=request.url.slice(1);
     if(!["runtime.js","style.css","diagram-host.js"].includes(name)){response.writeHead(404).end();return;}
     response.setHeader("Content-Type", name.endsWith(".css")?"text/css":"text/javascript");
     response.end(await readFile(join(assets,name)));
   } catch {response.writeHead(500).end();}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const env={...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(dir,"profile")};
 for(const key of ["ELECTRON_RUN_AS_NODE","DIAGRAMENGINE_PYTHON","DIAGRAMENGINE_RSCRIPT"])delete env[key];
 let app;
 const ceiling=setTimeout(()=>{console.error("Qualification watchdog");if(app) app.process().kill();server.close();},55000);
 ceiling.unref();
 try {
   app=await _electron.launch({executablePath:executable,args:["--studio-background"],env,cwd:dir,timeout:15000});
   const page=await app.firstWindow();
   page.setDefaultTimeout(6000);
   const pageErrors=[];
   page.on("pageerror",error=>pageErrors.push(error.message));
   await page.waitForFunction(()=>!!document.querySelector("#diagram").diagramEngine);
   assert.equal(await page.title(),"Diagram Studio");
   assert.deepEqual(await page.locator(".tabs button").allTextContents(),["Diagram","Code","Split","Image"]);
   assert.equal(await page.locator("iframe").count(),0);
   assert.equal(await page.getByRole("button",{name:/add to board|create chart|create table|create text/i}).count(),0);
   const hidden=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible()));
   assert.ok(await hidden());
   await app.evaluate(({dialog},paths)=>{
     const saves=[paths.project,paths.deck];
     dialog.showSaveDialog=async()=>({canceled:false,filePath:saves.shift()});
     dialog.showOpenDialog=async()=>({canceled:false,filePaths:[paths.project]});
     dialog.showMessageBox=async(_window,options)=>({response:options.buttons.includes("One editable slide")
       ? options.defaultId : options.buttons.includes("Run source") ? 1 : 0});
   },{project,deck});
   const documentState=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
   await page.getByRole("button",{name:"File",exact:true}).click();
   await page.getByRole("button",{name:"New from sample",exact:true}).click();
   await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
   const first=await documentState();
   const count=first.nodes.length;
   await page.getByRole("button",{name:"Add node",exact:true}).click();
   await page.waitForFunction(n=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===n,count+1);
   const created=(await documentState()).nodes.find(n=>!first.nodes.some(o=>o.id===n.id));
   await page.getByRole("button",{name:"Add connection",exact:true}).click();
   const connection=page.getByRole("dialog",{name:"Create connection"});
   await connection.getByLabel("Connection source",{exact:true}).selectOption({label:await connection.getByLabel("Connection source",{exact:true}).locator("option").filter({hasText:created.label}).first().textContent()});
   await connection.getByLabel("Connection target",{exact:true}).selectOption({index:0});
   await connection.getByLabel("Connection label",{exact:true}).fill("Audit route");
   await connection.getByLabel("Connection routing",{exact:true}).selectOption("orthogonal");
   await connection.getByRole("button",{name:"Create connection",exact:true}).click();
   await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.some(e=>e.label==="Audit route"));
   await page.getByRole("button",{name:"Undo project edit"}).click();
   await page.waitForFunction(()=>!document.querySelector("#diagram").diagramEngine.Save().edges.some(e=>e.label==="Audit route"));
   await page.getByRole("button",{name:"Redo project edit"}).click();
   await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.some(e=>e.label==="Audit route"));
   const move=page.locator(".react-flow__node").filter({hasText:created.label}).first();
   await move.scrollIntoViewIfNeeded();
   const bounds=await move.boundingBox();
   assert.ok(bounds);
   const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-68,y+45,{steps:5});await page.mouse.up();
   await page.waitForFunction(({id,old})=>{const n=document.querySelector("#diagram").diagramEngine.Save().nodes.find(n=>n.id===id);return n.NodeParams.x!==old.NodeParams.x||n.NodeParams.y!==old.NodeParams.y;},{id:created.id,old:created});
   await page.evaluate(()=>{const native=document.querySelector("#diagram").diagramEngine;native.Update({title:"Approval workflow"});});
   await page.getByRole("button",{name:"Split",exact:true}).click();
   await page.getByRole("button",{name:"Generate from diagram"}).click();
   await page.getByRole("button",{name:"Build diagram",exact:true}).click();
   await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("Build complete")||document.querySelector("#workspace-alert").textContent,null,{timeout:12000});
   assert.equal(await page.locator("#workspace-alert").textContent(),"");
   await page.getByRole("button",{name:"Save project",exact:true}).click();
   await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
   const before=await documentState();
   await page.evaluate(()=>window.studio.onProject(()=>{window.qualificationReopened=true;}));
   await page.getByRole("button",{name:"Open project",exact:true}).click();
   await page.waitForFunction(()=>window.qualificationReopened);
   assert.deepEqual(await documentState(),before);
   await page.getByRole("button",{name:"Export diagram",exact:true}).click();
   await page.locator('#slide-choice[open] button[value="single"]').waitFor();
   assert.equal(await page.evaluate(()=>document.activeElement.value),"single");
   await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const shot=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true})).toPNG().toString("base64"));
   await writeFile(join(dir,"slides.png"),Buffer.from(shot,"base64"));
   await page.keyboard.press("Enter");
   await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.",null,{timeout:12000});
   assert.equal((await readFile(deck)).subarray(0,2).toString(),"PK");
   await readFile(deck.replace(/pptx$/,"slides.json"));await readFile(deck.replace(/pptx$/,"diagram.json"));
   const capture=async name=>{
     const shot=await app.evaluate(async ({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
     await writeFile(join(dir,name),Buffer.from(shot,"base64"));
   };
   const hidePanel=page.getByRole("button",{name:"Hide panel",exact:true});
   if(await hidePanel.isVisible())await hidePanel.click();
   await page.getByRole("button",{name:"Fit",exact:true}).click();
   await page.waitForFunction(()=>document.querySelectorAll(".react-flow__node").length===6);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await capture("desktop.png");
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(535,740));
   await page.waitForFunction(()=>innerWidth<650);
   const narrow=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,native:!!document.querySelector(".react-flow__renderer"),code:document.querySelector(".cm-content").textContent.length}));
   assert.ok(narrow.scroll<=narrow.width&&narrow.native&&narrow.code>0,JSON.stringify(narrow));
   await page.getByRole("button",{name:"Diagram",exact:true}).click();
   await page.locator(".de-tools").evaluate(node=>node.scrollTop=node.scrollHeight);
   await page.getByRole("button",{name:"Fit",exact:true}).click();
   await page.waitForFunction(()=>document.querySelectorAll(".react-flow__node").length===6);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await capture("narrow.png");
   const opened=app.waitForEvent("window");
   await app.evaluate(({BrowserWindow},href)=>{
     const w=new BrowserWindow({show:false,width:900,height:700,webPreferences:{sandbox:true,contextIsolation:true}});
     void w.loadURL(href);
   },"http://127.0.0.1:"+server.address().port);
   const embedded=await opened;
   await embedded.waitForFunction(()=>!!window.DiagramEngineRuntime?.mount);
   const host=await embedded.evaluate(async ()=>{
     const {attachDiagramHost,encodeDiagram}=await import("/diagram-host.js");
     const root=document.querySelector("#diagram"),changes=[],copies=[];
     const adapter=attachDiagramHost(root,{onChange:change=>changes.push(change),onSaveRequest: request=>{
       copies.push(request);
       localStorage.setItem(request.artifactId,encodeDiagram(request.document));
       return {ok:true,hostRevision:"r2"};
     }});
     const start=await adapter.execute({type:"create",artifactId:"report-diagram",hostRevision:"r1"});
     if(!start.ok)throw Error(JSON.stringify(start));
     const patch={title:"Host diagram",metadata:{zero:-0,precision:1.0000000000000002}};
     const edit=await adapter.execute({type:"edit",artifactId:start.artifactId,expectedRevision:start.revision,patch});
     if(!edit.ok)throw Error(JSON.stringify(edit));
     const stale=await adapter.execute({type:"edit",artifactId:start.artifactId,expectedRevision:start.revision,patch});
     const saving=new Promise(resolve=>root.addEventListener("diagramstudio:save-result",e=>resolve(e.detail),{once:true}));
     root.querySelector('.de-header [aria-label="Save"]').click();
     const save=await saving;
     const reopen=await adapter.execute({type:"open",artifactId:start.artifactId,hostRevision:save.hostRevision,
       expectedArtifactId:start.artifactId,expectedRevision:save.revision,document:localStorage.getItem(start.artifactId)});
     const validation=await adapter.execute({type:"validate",document:reopen.document});
     const exported=await adapter.execute({type:"export",format:"svg"});
     const reader=await adapter.execute({type:"render",mode:"reader"});
     const readOnly=await adapter.execute({type:"edit",artifactId:start.artifactId,expectedRevision:reopen.revision,patch});
     const result={save:save.ok,reopen:reopen.ok,validation:validation.ok,title:reopen.document.title,
       stored:localStorage.getItem(start.artifactId).includes("-0.0"),
       changes,copyCount:copies.length,stale:stale.code,readOnly:readOnly.code,reader:reader.mode,
       svg:exported.output?.includes("<svg"),zero:Object.is(reopen.document.metadata.zero,-0),
       precision:reopen.document.metadata.precision===1.0000000000000002,
       nativeRoot:root.querySelectorAll(".react-flow").length};
     adapter.destroy();return result;
   });
   assert.equal(host.title,"Host diagram");
   for(const key of ["save","reopen","validation","svg","zero","precision","stored"])assert.equal(host[key],true,key);
   assert.equal(host.copyCount,1);assert.equal(host.nativeRoot,1);
   assert.equal(host.changes.length,1);assert.equal(host.changes[0].artifactId,"report-diagram");
   assert.equal(host.readOnly,"read_only");assert.equal(host.stale,"stale_revision");assert.equal(host.reader,"reader");
   assert.ok(await hidden());
   assert.deepEqual(pageErrors,[]);
   console.log(JSON.stringify({dir,hidden:true,desktop:{nodes:before.nodes.length,edges:before.edges.length},narrow,host,deck},null,2));
 } catch (error) {console.error(error);throw error;}
 finally {
   if(app) {
     await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});
     await app.close().catch(()=>{});
   }
   clearTimeout(ceiling);server.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1});
