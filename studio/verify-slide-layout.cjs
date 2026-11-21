const assert=require("node:assert/strict");
const {join,resolve}=require("node:path");
const {mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");
const [release,evidence,fixture,captureOption]=process.argv.slice(2);
if(!release||!evidence||!fixture)throw Error("Use node studio/verify-slide-layout.cjs PORTABLE EVIDENCE FIXTURE");
if(process.argv.length>6||(captureOption!==undefined&&captureOption!=='--no-capture'))throw Error('Optional fourth argument is --no-capture');
const captures=captureOption!=='--no-capture';
const independent=process.env.DIAGRAMENGINE_SLIDE_INDEPENDENT==='1';

(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"slides-"));
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background","--force-device-scale-factor=1.25"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000});
 const guard=setTimeout(()=>app.process().kill(),65000);guard.unref();
 const project=join(folder,"process.destudio");
 let saved,receipt;
 try{
  const page=await app.firstWindow(),errors=[];
  page.setDefaultTimeout(6500);page.on("pageerror",error=>errors.push(error.message));
  const button=name=>page.getByRole("button",{name,exact:true});
  const state=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
  const diagram=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
  const paths=["before.svg","after.svg","after.json"].map(name=>join(folder,name));
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await app.evaluate(({BrowserWindow,dialog},files)=>{
   BrowserWindow.getAllWindows()[0].setContentSize(1400,900);
   dialog.showSaveDialog=async()=>({canceled:false,filePath:files.shift()});
  },[...paths,project]);
  await page.evaluate(json=>{
   const {id,format,version,...fields}=JSON.parse(json);
   document.querySelector("#diagram").diagramEngine.Update(fields);
  },await readFile(fixture,"utf8"));
  await button("Fit").press("Enter");
  const exportFile=async path=>{
   await page.evaluate(()=>{window.exported=false;
    const observer=new MutationObserver(()=>{if(document.querySelector("#status").textContent==="Diagram exported."){
     window.exported=true;observer.disconnect();
    }});
    observer.observe(document.querySelector("#status"),{childList:true,characterData:true,subtree:true});
   });
   await button("Export diagram").press("Enter");
   await page.waitForFunction(()=>window.exported);
   return readFile(path,"utf8");
  };
  const beforeSVG=await exportFile(paths[0]),before=await state();
  const group=before.document.nodes.find(node=>node.id==="capture"&&node.NodeParams.shape==="group");
  if(group){
   const font=await page.locator('[data-de-node=\'"capture"\'] .de-node-label').evaluate(node=>Number.parseFloat(getComputedStyle(node).fontSize));
   assert.equal(font,group.NodeStyleParams.font_size);
   const exportedFont=await page.evaluate(svg=>{
    const document=new DOMParser().parseFromString(svg,"image/svg+xml");
    return Number([...document.querySelectorAll("[data-node-id]")].find(node=>JSON.parse(node.getAttribute("data-node-id"))==="capture").querySelector("text").getAttribute("font-size"));
   },beforeSVG);
   assert.equal(exportedFont,font);
  }
  const summary=page.getByText("Align & layers",{exact:true});
  const tools=button("Canvas tools"),option=button("Preview slide layout"),dialog=page.getByRole("dialog",{name:"Slide layout preview"});
  const openPreview=async()=>{
   if(!await summary.isVisible())await tools.press("Enter");
   if(!await summary.evaluate(node=>node.parentElement.open))await summary.press("Enter");
   return option.press("Enter");
  };
  const ready=async()=>{
   await dialog.waitFor();
   await page.waitForFunction(()=>document.querySelector('.de-slide-layout-dialog .de-authoring-fields')?.getAttribute('aria-busy')==='false');
  };
  const capture=async name=>{
   if(!captures)return;
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const data=await app.evaluate(async ({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents
    .capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
   await writeFile(join(folder,name+".png"),Buffer.from(data,"base64"));
  };
  await openPreview();await ready();
  const previewText=await dialog.innerText();
  await writeFile(join(folder,"preview.txt"),previewText);
  await capture("slide-preview");
  assert.deepEqual((await state()).document,before.document);
  assert.equal((await state()).revision,before.revision);
  const apply=dialog.getByRole("button",{name:"Apply slide layout",exact:true});
  assert.ok(await apply.isEnabled(),previewText);
  const keep=dialog.getByRole("button",{name:"Keep current layout",exact:true});
  const focused=control=>control.evaluate(node=>node.ownerDocument.activeElement===node);
  assert.ok(await focused(keep),"Preview initially focuses the safe action");
  await page.keyboard.press("Tab");
  assert.ok(await focused(apply),"Tab reaches Apply");
  await page.keyboard.press("Tab");
  assert.ok(await focused(dialog.getByRole('combobox',{name:'Target viewing frame'})),"Tab wraps to the first modal control");
  await page.keyboard.press("Shift+Tab");
  assert.ok(await focused(apply),"Reverse Tab stays in the modal");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await dialog.waitFor({state:"hidden"});
  const waitForInvoker=()=>page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Preview slide layout"||document.activeElement?.hasAttribute("data-de-canvas-tools"));
  await waitForInvoker();
  assert.deepEqual((await state()).document,before.document);
  await openPreview();await ready();
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine,view=api.Save().ViewportParams;
   api.Update({ViewportParams:{...view,x:view.x+12}});
  });
  assert.ok(await apply.isEnabled(),"Viewport-only navigation keeps the layout preview usable");
  await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Update({title:"Concurrent edit"}));
  await dialog.getByRole("alert").waitFor();
  assert.ok(await apply.isDisabled());
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  await waitForInvoker();
  await page.evaluate(title=>document.querySelector("#diagram").diagramEngine.Update({title}),before.document.title);
  await page.evaluate(view=>document.querySelector("#diagram").diagramEngine.Update({ViewportParams:view}),before.document.ViewportParams);
  assert.deepEqual(await diagram(),before.document);
  await openPreview();await ready();
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine;
   api.Open(api.Save());
  });
  await dialog.getByRole("alert").waitFor();
  assert.ok(await apply.isDisabled(),"Reopening identical content still invalidates the preview");
  await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
  await waitForInvoker();
  await openPreview();
  await apply.press("Enter");
  await dialog.waitFor({state:"hidden"});
  await waitForInvoker();
  const after=await diagram(),fields=before.document;
  const grouped=fields.nodes.some(node=>node.NodeParams.shape==="group");
  const authoredHandoff=grouped&&fields.edges.some(edge=>edge.id==="quality-input"&&edge.EdgeParams.waypoints.length>0);
  assert.ok(after.nodes.some((node,i)=>node.NodeParams.x!==fields.nodes[i].NodeParams.x||node.NodeParams.y!==fields.nodes[i].NodeParams.y));
  assert.equal(after.nodes.length,fields.nodes.length);
  assert.equal(after.edges.length,fields.edges.length);
  assert.deepEqual(after.nodes.map((node,i)=>({...node,NodeParams:{...node.NodeParams,x:fields.nodes[i].NodeParams.x,y:fields.nodes[i].NodeParams.y}})),fields.nodes);
  assert.deepEqual(after.edges.map((edge,i)=>({...edge,EdgeParams:{...edge.EdgeParams,waypoints:fields.edges[i].EdgeParams.waypoints,
   label_offset_x:fields.edges[i].EdgeParams.label_offset_x,label_offset_y:fields.edges[i].EdgeParams.label_offset_y}})),fields.edges);
  if(independent){
   const translations=new Map(after.nodes.map((node,i)=>[node.id,[
    node.NodeParams.x-fields.nodes[i].NodeParams.x,node.NodeParams.y-fields.nodes[i].NodeParams.y,
   ]]));
   for(const [i,edge] of after.edges.entries()){
    const [dx,dy]=translations.get(edge.source);
    assert.deepEqual([dx,dy],translations.get(edge.target));
    assert.deepEqual(edge.EdgeParams.waypoints,fields.edges[i].EdgeParams.waypoints.map(([x,y])=>[x+dx,y+dy]));
    for(const name of ["label_offset_x","label_offset_y"])assert.equal(edge.EdgeParams[name],fields.edges[i].EdgeParams[name]);
   }
  }
  const probe=after.nodes.find(node=>node.id===1);
  assert.ok(Object.is(probe.metadata.zero,-0));
  if(grouped){
   assert.deepEqual(after.nodes.filter(node=>node.NodeParams.parent!==null),fields.nodes.filter(node=>node.NodeParams.parent!==null));
   const priorRoot=fields.nodes.find(node=>node.id==="capture").NodeParams;
   const root=after.nodes.find(node=>node.id==="capture").NodeParams;
   const priorRoute=fields.edges.find(edge=>edge.id==="capture-route").EdgeParams;
   const route=after.edges.find(edge=>edge.id==="capture-route").EdgeParams;
   assert.deepEqual(route.waypoints,priorRoute.waypoints.map(([x,y])=>[x+(root.x-priorRoot.x),y+(root.y-priorRoot.y)]));
   assert.equal(route.label_offset_y,priorRoute.label_offset_y);
   if(authoredHandoff){
    const priorConnector=fields.edges.find(edge=>edge.id==="quality-input");
    const connector=after.edges.find(edge=>edge.id==="quality-input");
    const previousNeighbor=fields.nodes.find(node=>node.id==="quality").NodeParams;
    const neighbor=after.nodes.find(node=>node.id==="quality").NodeParams;
    const [dx,dy]=[root.x-priorRoot.x,root.y-priorRoot.y];
    assert.equal(neighbor.x-previousNeighbor.x,dx);
    assert.equal(neighbor.y-previousNeighbor.y,dy);
    assert.deepEqual(connector.EdgeParams.waypoints,priorConnector.EdgeParams.waypoints.map(([x,y])=>[x+dx,y+dy]));
    assert.equal(connector.EdgeParams.label_offset_y,priorConnector.EdgeParams.label_offset_y);
   }
  }
  const waitX=value=>page.waitForFunction(x=>document.querySelector("#diagram").diagramEngine.Save().nodes[0].NodeParams.x===x,value);
  await button("Undo project edit").press("Enter");
  await waitX(fields.nodes[0].NodeParams.x);
  await button("Redo project edit").press("Enter");
  await waitX(after.nodes[0].NodeParams.x);
  const afterSVG=await exportFile(paths[1]);
  for(const [name,svg]of [["before",beforeSVG],["after",afterSVG]]){
   const rendered=await page.evaluate(async markup=>{
    const image=new Image();
    image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(markup);
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=1080;canvas.height=608;
    const scale=Math.min(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight);
    const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
    const context=canvas.getContext("2d");
    context.fillStyle="#fff";context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
    return canvas.toDataURL("image/png").split(",")[1];
   },svg);
   await writeFile(join(folder,name+"-1080.png"),Buffer.from(rendered,"base64"));
  }
  const native=await exportFile(paths[2]);
  assert.ok(Object.is(JSON.parse(native).nodes.find(node=>node.id===1).metadata.zero,-0));
  const priorToRefusals=await diagram();
  if(!independent){
  await page.evaluate(()=>{
   const api=document.querySelector("#diagram").diagramEngine;
   api.Update({edges:api.Save().edges.map(edge=>edge.EdgeParams.waypoints.length?edge:{
    ...edge,EdgeParams:{...edge.EdgeParams,waypoints:[[1,2]]}})});
  });
  await openPreview();await ready();
  assert.ok(await apply.isDisabled());
  assert.match(await dialog.innerText(),/Authored routes connect all top-level objects/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({state:"hidden"});
  await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Undo());
  }
  if(grouped){
   await page.evaluate(()=>{
    const api=document.querySelector("#diagram").diagramEngine;
    const doc=api.Save(),sample=doc.nodes.find(node=>node.id===1);
    const [x,y]=doc.edges.find(edge=>edge.id==="capture-route").EdgeParams.waypoints[0];
    const path=()=>api.Routing().find(edge=>edge.id==="capture-route");
    const clear=path();
    api.Update({nodes:[...doc.nodes,{...sample,id:"external-obstacle",label:"",
     NodeParams:{...sample.NodeParams,parent:null,x:x-18,y:y-15,width:36,height:30}}]});
    const blocked=path();
    if(clear.path===blocked.path&&clear.collisions===blocked.collisions)throw Error("The obstacle must affect an internal route.");
   });
   await openPreview();await ready();
   assert.ok(await apply.isDisabled());
   assert.match(await dialog.innerText(),/could not preserve internal routes/);
   await page.keyboard.press("Escape");
   await dialog.waitFor({state:"hidden"});
   await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Undo());
   assert.deepEqual(await diagram(),priorToRefusals);
  }
  await button("Save project").press("Enter");
  await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
  assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
  const measure=svg=>{
   const [, ,w,h]=svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
   const sizes=[...svg.matchAll(/<text[^>]*font-size="([\d.]+)"/g)].map(match=>Number(match[1]));
   return {width:w,height:h,smallestLabelPx:Math.min(...sizes)*Math.min(1080/w,608/h)};
  };
  saved=await diagram();
  receipt={folder,before:measure(beforeSVG),after:measure(afterSVG),nodeCount:fields.nodes.length,edgeCount:fields.edges.length,
   undoRedo:true,cancelExact:true,staleRefused:true,authoredRoutesProtected:true,keyboardModal:true,desktopCaptures:captures,compoundRoutes:grouped,authoredHandoffPreserved:authoredHandoff,independentSectionsPreserved:independent,typedIds:[1,"1"]};
  assert.ok(receipt.after.smallestLabelPx>=receipt.before.smallestLabelPx*1.08);

 }finally{
  clearTimeout(guard);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
 const fresh=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"fresh-profile")},timeout:15000});
 const freshGuard=setTimeout(()=>fresh.process().kill(),25000);freshGuard.unref();
 try{
  const page=await fresh.firstWindow();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow,null,{timeout:10000});
  await fresh.evaluate(({dialog},path)=>{
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});
   dialog.showMessageBox=async()=>({response:2});
  },project);
  await page.evaluate(()=>window.studio.onProject(()=>{window.slideProjectReopened=true;}));
  await page.getByRole("button",{name:"Open project",exact:true}).press("Enter");
  await page.waitForFunction(()=>window.slideProjectReopened,null,{timeout:10000});
  const thawed=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
  assert.deepEqual(thawed,saved);
  assert.ok(await fresh.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
  receipt.freshProcessReopen=true;
  await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
  console.log(JSON.stringify(receipt));
 }finally{
  clearTimeout(freshGuard);
  await fresh.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await fresh.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
