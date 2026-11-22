const assert=require("node:assert/strict");
const {join,resolve}=require("node:path");
const {access,mkdtemp,readFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");

const [release,evidence]=process.argv.slice(2);
if(!release||!evidence)throw Error("Use node studio/verify-components.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");

(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"components-"));
 const file=join(folder,"approval-component.diagram.json");
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background"],cwd:folder,env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),45000);
 watchdog.unref();
 try{
  const page=await app.firstWindow();
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  const button=name=>page.getByRole("button",{name,exact:true});
  const dialog=page.getByRole("dialog",{name:"Reusable components"});
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await button("File").click();
  await button("New from sample").click();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
  await app.evaluate(({dialog},file)=>{
   let canceled=false;
   dialog.showSaveDialog=async(_window,options)=>{
    assertSaveName(options.defaultPath);
    if(!canceled){canceled=true;return {canceled:true};}
    return {canceled:false,filePath:file};
   };
   function assertSaveName(name){
    if(name!=="Approval handoff.diagram.json")throw Error("Unexpected default filename: "+name);
   }
  },file);
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine;
   const [a,b]=api.Save().nodes;
   api.Update({target:a.id,metadata:{value:-0,witness:1.0000000000000002}});
   api.Select([a.id,b.id]);
  });
  await page.getByRole("tab",{name:"Shape library"}).click();
  await button("Components").click();
  await dialog.getByLabel("Component name").fill("Approval handoff");
  const save=dialog.getByRole("button",{name:"Save selection as component"});
  await save.click();
  await dialog.waitFor({state:"visible"});
  await assert.rejects(access(file));
  await save.click();
  await dialog.waitFor({state:"hidden"});
  const fragment=JSON.parse(await readFile(file,"utf8"));
  assert.equal(fragment.nodes.length,2);
  assert.equal(fragment.edges.length,1);
  assert.ok(Object.is(fragment.nodes[0].metadata.value,-0));
  assert.equal(fragment.nodes[0].metadata.witness,1.0000000000000002);
  await button("Components").click();
  await dialog.getByLabel("Insert component file").setInputFiles(file);
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===7);
  const document=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
  const added=document.nodes.slice(5),link=document.edges.at(-1);
  assert.deepEqual(added.map(n=>n.label),fragment.nodes.map(n=>n.label));
  assert.equal(link.source,added[0].id);
  assert.equal(link.target,added[1].id);
  assert.notEqual(added[0].id,fragment.nodes[0].id);
  assert.ok(Object.is(added[0].metadata.value,-0));
  assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
  console.log(JSON.stringify({folder,componentNodes:2,componentEdges:1,cancelThenSave:true,reinserted:true,hidden:true},null,2));
 }finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
