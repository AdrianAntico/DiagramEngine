const assert=require("node:assert/strict");
const {join,resolve}=require("node:path");
const {mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");
const [release,evidence,fixture]=process.argv.slice(2);
if(!release||!evidence||!fixture)throw Error("Use node studio/verify-edit-source.cjs PORTABLE EVIDENCE FIXTURE");
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"edit-source-"));
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),45000);watchdog.unref();
 try{
  const page=await app.firstWindow(),errors=[];page.setDefaultTimeout(6500);
  page.on("pageerror",error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await page.evaluate(json=>{
   const {id,format,version,...patch}=JSON.parse(json);
   document.querySelector("#diagram").diagramEngine.Update(patch);
  },await readFile(fixture,"utf8"));
  const read=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
  const invoke=(method,...args)=>page.evaluate(({method,args})=>document.querySelector("#diagram").diagramEngine[method](...args),{method,args});
  const inspector=page.getByRole("complementary",{name:"Selection inspector"});
  const apply=inspector.getByRole("button",{name:"Apply 1 checked field",exact:true});
  const select=async(ids)=>{
   await invoke("Select",ids);
   await page.getByRole("button",{name:"Edit selection",exact:true}).press("Enter");
  };
  const stage=async()=>{
   await select([1,"1"]);
   await inspector.getByRole("spinbutton",{name:"font_size",exact:true}).fill("20");
   assert.ok(await inspector.getByRole("checkbox",{name:"Apply NodeStyleParams.font_size",exact:true}).isChecked());
  };
  const original=await read();
  assert.ok(original.nodes.some(n=>n.id===1)&&original.nodes.some(n=>n.id==="1"));
  await stage();
  const view={...original.ViewportParams,x:original.ViewportParams.x+12};
  await invoke("Update",{ViewportParams:view});
  assert.ok(await apply.isEnabled());
  await apply.press("Enter");
  const formatted=await read();
  const expected={...original,ViewportParams:view,nodes:original.nodes.map(n=>[1,"1"].includes(n.id)?
   {...n,NodeStyleParams:{...n.NodeStyleParams,font_size:20}}:n)};
  assert.deepEqual(formatted,expected);
  await invoke("Undo");assert.deepEqual(await read(),{...original,ViewportParams:view});
  await invoke("Redo");assert.deepEqual(await read(),formatted);
  await invoke("Undo");
  await stage();
  await invoke("Update",{target:1,label:"Concurrent label"});
  await inspector.getByRole("alert").waitFor();
  const concurrent=await read();await apply.press("Enter");assert.deepEqual(await read(),concurrent);
  await invoke("Undo");await apply.press("Enter");assert.deepEqual(await read(),formatted);
  await invoke("Undo");await stage();
  const third=original.nodes.find(n=>n.id!==1&&n.id!=="1").id;
  await select([1,"1",third]);
  assert.ok(await inspector.getByRole("button",{name:"Apply 0 checked fields",exact:true}).isDisabled());
  await stage();const beforeOpen=await read();
  await invoke("Open",beforeOpen);assert.deepEqual(await read(),beforeOpen);
  assert.equal(await inspector.count(),0);
  assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible())));
  const receipt={typedIds:[1,"1"],viewportOnlyApply:true,undoRedoExact:true,concurrentEditRefused:true,
   undoToSameContentAllowsApply:true,changedSelectionClearsDraft:true,identicalOpenClearsDraft:true,hidden:true};
  await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
  console.log(JSON.stringify({folder,...receipt}));
 }finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const w of BrowserWindow.getAllWindows())w.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
