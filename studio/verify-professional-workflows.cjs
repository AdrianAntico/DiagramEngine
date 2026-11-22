const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {performance} = require("node:perf_hooks");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release,evidence,mode="candidate",only] = process.argv.slice(2);
if (!release || !evidence || !["baseline","candidate"].includes(mode))
 throw Error("Use node studio/verify-professional-workflows.cjs PORTABLE EVIDENCE [candidate|baseline] [domain]");

const tasks = {
 process: {title:"Purchase approval", labels:["Request","Check budget","Review","Approve","Issue order","Receive","Reconcile","Archive"], middle:"diamond",end:"terminator",style:"Complete",branch:[2,"Request correction"]},
 architecture: {title:"Telemetry architecture", labels:["Collector","Gateway","Queue","Processor","Policy","Index","Query API","Consumers"],middle:"database",end:"cloud",style:"Accent",branch:[3,"Dead-letter queue"]},
 science: {title:"Measurement provenance", labels:["Instrument","Raw record","Check unit","Review","Trace evidence","Record ID","Attach data","Publish"],middle:"document",end:"roundrect",style:"Outline",branch:[1,"Audit trail"]},
 presentation: {title:"Implementation plan", labels:["Purpose","Discover","Design","Prototype","Test","Revise","Deliver","Adopt"],middle:"subprocess",end:"terminator",style:"Decision",branch:[4,"Feedback"]},
};
if (only && !tasks[only]) throw Error("Unknown workflow "+only);

async function session(folder,profile,paths,job) {
 const app=await _electron.launch({
  executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background","--force-device-scale-factor=1.25"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)},timeout:15000,
 });
 const watchdog=setTimeout(()=>app.process().kill(),70000);
 watchdog.unref();
 try{
  const page=await app.firstWindow(), errors=[], actions=[];
  page.setDefaultTimeout(6500);
  page.on("pageerror",error=>errors.push(error.message));
  const button=name=>page.getByRole("button",{name,exact:true});
  const canvas=page.locator("#diagram").getByRole("region",{name:"Diagram canvas"});
  const props=page.getByRole("complementary",{name:"Diagram inspector"});
  const read=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
  const keyboardOnly=process.env.DIAGRAMENGINE_KEYBOARD_ONLY==="1";
  const directKeys=keyboardOnly&&process.env.DIAGRAMENGINE_DIRECT_KEYS==="1";
  const objectKeys=directKeys&&process.env.DIAGRAMENGINE_OBJECT_KEYS==="1";
  const commandKeys=keyboardOnly&&process.env.DIAGRAMENGINE_COMMAND_KEYS==="1";
  let tabs=0,workspaceJumps=0,directActions=0,commandRuns=0;
  const invoke=async name=>{
   if(!commandKeys){
    const action=button(name),tools=button("Canvas tools");
    if(!await action.isVisible()&&await tools.isVisible()&&!await page.locator(".de-desktop-tools:popover-open").count())await press(tools);
    await press(action);return;
   }
   await page.keyboard.press("Control+Shift+p");
   const search=page.getByRole("combobox",{name:"Find an available command",exact:true});
   await search.and(page.locator(":focus")).waitFor();
   await page.keyboard.type(name);
   const active=page.getByRole("option",{selected:true});
   assert.equal(await active.locator("span").textContent(),name);
   await page.keyboard.press("Enter");
   commandRuns++;
  };
  const useShortcut=async(key,target=null)=>{
   await page.keyboard.press(key);
   directActions++;
   if(target)await target.and(page.locator(":focus")).waitFor();
  };
  const reach=async control=>{
   await control.waitFor();
   const inFocus=()=>control.evaluate(node=>node===node.ownerDocument.activeElement);
   const isPanelTab=await control.evaluate(node=>node.matches("[data-dock-tab]"));
   const activeTab=page.getByRole("tablist",{name:"Authoring panels"}).locator("[data-dock-tab][tabindex='0']");
   const stop=isPanelTab?activeTab:control;
   const inWorkspaceArea=await stop.evaluate(node=>Boolean(node.closest(".de-dock-controls,.de-tools,.de-canvas,.de-properties")));
   if(inWorkspaceArea){
    for(let i=0;i<4;i++){
     const area=await stop.evaluate(node=>{
      const match=".de-dock-controls,.de-tools,.de-canvas,.de-properties";
      const current=node.ownerDocument.activeElement;
      if(!current?.closest(".de-app")||current.closest("dialog[open]"))return "unavailable";
      return node.closest(match)===current.closest(match)?"reached":"move";
     });
     if(area!=="move")break;
     await page.keyboard.press("F6");
     workspaceJumps++;
    }
   }
   for(let i=0;i<180&&tabs<2800;i++){
    if(await stop.evaluate(node=>node===node.ownerDocument.activeElement))break;
    await page.keyboard.press("Tab");
    tabs++;
   }
   if(isPanelTab){
    const count=await page.getByRole("tablist",{name:"Authoring panels"}).getByRole("tab").count();
    for(let i=0;i<count&&!await inFocus();i++)await page.keyboard.press("ArrowRight");
   }
   assert.ok(await inFocus(),"Keyboard could not reach "+await control.evaluate(node=>node.outerHTML.slice(0,300))+" after "+tabs+" Tab operations");
  };
  const press=async(control,key="Enter")=>{
   actions.push(key);
   if(!keyboardOnly){await control.press(key);return;}
   await reach(control);await page.keyboard.press(key);
  };
  const fill=async(control,text)=>{
   actions.push("fill");
   if(!keyboardOnly){await control.fill(text);return;}
   await reach(control);await page.keyboard.press("Control+a");await page.keyboard.type(text);
  };
  const choose=async(control,value)=>{
   actions.push("select");
   if(!keyboardOnly){await control.selectOption(value);return;}
   await reach(control);
   const index=await control.evaluate((node,value)=>[...node.options].findIndex(option=>option.value===value),value);
   assert.ok(index>=0,"Select option is missing: "+value);
   await page.keyboard.press("Home");
   for(let i=0;i<index;i++)await page.keyboard.press("ArrowDown");
   assert.equal(await control.inputValue(),value);
  };
  const hideCheck=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible()));
  const capture=async name=>{
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.ok(await hideCheck());
   const png=await app.evaluate(async ({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0]
    .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
   await writeFile(join(folder,name+".png"),Buffer.from(png,"base64"));
  };
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await app.evaluate(({BrowserWindow,dialog},files)=>{
   BrowserWindow.getAllWindows()[0].setContentSize(1440,930);
   const next=[...files.saves];
   global.workflowSaveFormats=[];
   dialog.showSaveDialog=async(_window,options)=>{
    global.workflowSaveFormats.push(options?.filters?.flatMap(item=>item.extensions)??[]);
    const path=next.shift();
    return {canceled:!path,filePath:path};
   };
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[files.project]});
   dialog.showMessageBox=async()=>({response:0});
  },paths);
  const pid=app.process().pid;
  const result=await job({page,app,button,canvas,props,read,press,fill,choose,capture,actions,directKeys,objectKeys,useShortcut,invoke,commandKeys});
  assert.deepEqual(errors,[]);
  assert.ok(await hideCheck());
  return {...result,pid,actions:actions.length,...(keyboardOnly?{keyboardOnly,tabs,workspaceJumps,directActions,commandRuns}:{})};
 } finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
}

async function workflow(key,task){
 const folder=await mkdtemp(join(resolve(evidence),mode+"-"+key+"-"));
 const project=join(folder,key+".destudio"),native=join(folder,key+".json"),svg=join(folder,key+".svg");
 const first=await session(folder,"author-profile",{project,saves:[project]},async context=>{
  const {page,button,canvas,props,read,press,fill,choose,directKeys,objectKeys,useShortcut,invoke}=context;
  const waitLabel=text=>page.waitForFunction(value=>document.querySelector("#diagram").diagramEngine.Save().nodes
   .some(node=>node.label===value),text);
  const nameSelected=async label=>{
   const text=page.getByRole("textbox",{name:"Direct label",exact:true});
   if(objectKeys){
    if(!await canvas.evaluate(node=>node.contains(node.ownerDocument.activeElement)))await useShortcut("F6",canvas);
    await useShortcut("F2",text);
   }
   else await press(button("Edit label"));
   await fill(text,label);
   await press(text,"Control+Enter");
   await waitLabel(label);
  };
  const find=async (query,shown=query,showProperties=true)=>{
   const search=page.getByRole("searchbox",{name:"Find diagram content"});
   if(directKeys)await useShortcut("Control+f",search);
   else await press(page.getByRole("tab",{name:"Find",exact:true}));
   await fill(search,query);
   const result=button(shown);
   if(objectKeys){
    const results=page.getByRole("region",{name:"Find objects"}).locator("button[data-find-result]");
    if(await results.count()===1)await useShortcut("Enter");
    else{
     await useShortcut("ArrowDown",result);
     await useShortcut("Enter");
    }
   }else await press(result);
   if(!showProperties){
    if(objectKeys){
     await useShortcut("Control+f",search);
     await useShortcut("Escape",canvas);
    }
   }else if(directKeys)await useShortcut("Control+Alt+p",props.getByRole("textbox",{name:"Label",exact:true}));
   else await press(page.getByRole("tab",{name:"Properties",exact:true}));
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const addConnectedNamed=async (label,count)=>{
   if(mode==="candidate"){
    const id=(await read()).selection.nodes[0];
    const typedKey="s-"+id.split("").map(character=>character.charCodeAt(0).toString(16).padStart(4,"0")).join("");
    const current=canvas.locator('.react-flow__node[data-id='+JSON.stringify(typedKey)+']');
    await press(current,"Shift+Enter");
    const text=page.getByRole("textbox",{name:"Connected shape label",exact:true});
    await fill(text,label);
    await press(text,"Control+Enter");
    await waitLabel(label);
    await page.getByRole("dialog",{name:"Add named connected shape"}).waitFor({state:"hidden"});
    await page.waitForFunction(()=>{
     const canvas=document.querySelector("#diagram .de-canvas");
     return canvas===document.activeElement||!!document.activeElement?.closest(".react-flow__node");
    });
   }else{
    await press(button("Add connected shape"));
    await page.waitForFunction(count=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===count,count);
    await nameSelected(label);
   }
  };
  const started=performance.now();
  if ((await read()).document.nodes.length) await invoke("New blank project");
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===0);
  assert.equal((await read()).document.nodes.length,0);
  if (await button("Add first shape").isVisible()) {
   await press(button("Add first shape"));
   const label=page.getByRole("textbox",{name:"First shape label",exact:true});
   await fill(label,task.labels[0]);
   await press(label,"Control+Enter");
   await waitLabel(task.labels[0]);
  } else {
   await invoke("Add node");
   await nameSelected(task.labels[0]);
  }
  const chainStart=performance.now(), chainActions=context.actions.length;
  for(let i=1;i<task.labels.length;i++){
   const shape=page.getByLabel("New shape",{exact:true});
   if(i===2)await choose(shape,task.middle);
   if(i===3)await choose(shape,"roundrect");
   if(i===task.labels.length-1)await choose(shape,task.end);
   await addConnectedNamed(task.labels[i],i+1);
  }
  const chain=await read(), namedChainActions=context.actions.length-chainActions;
  assert.equal(chain.document.nodes.length,8);
  assert.equal(chain.document.edges.length,7);
  assert.ok(chain.document.edges.every((edge,i)=>edge.source===chain.document.nodes[i].id&&edge.target===chain.document.nodes[i+1].id));
  const namedChainMs=Math.round(performance.now()-chainStart);
  await press(canvas,"Control+a");
  if(process.env.DIAGRAMENGINE_KEYBOARD_ONLY==="1"){
   await page.keyboard.press("Shift+F6");
   assert.ok(await page.evaluate(()=>document.activeElement.closest(".de-tools")));
   await page.keyboard.press("F6");
   assert.ok(await canvas.evaluate(node=>node.ownerDocument.activeElement===node));
  }
  await invoke("Fit labels");
  await invoke("Arrange");
  await page.waitForFunction(()=>document.querySelector("#diagram .de-status").textContent.includes("layout"));
  const organize=button("Organize selection");
  const groupTools=await organize.isVisible()?organize:page.getByText("Align & layers",{exact:true});
  if(!context.commandKeys)await press(groupTools);
  await invoke("Align top");
  assert.ok((await read()).document.nodes.every((node,_,all)=>node.NodeParams.y===all[0].NodeParams.y));
  if(await groupTools.isVisible())await press(groupTools,"Escape");
  await invoke("Quick styles");
  await press(page.getByRole("dialog",{name:"Quick styles"}).getByRole("button",{name:task.style,exact:true}));
  await invoke("Fit");

  await find(task.labels[task.branch[0]]);
  await choose(page.getByLabel("New shape",{exact:true}),"document");
  await addConnectedNamed(task.branch[1],9);
  const branched=(await read()).document;
  assert.equal(branched.edges.at(-1).source,branched.nodes[task.branch[0]].id);
  assert.equal(branched.edges.at(-1).target,branched.nodes.at(-1).id);
  await invoke("Arrange");
  await page.waitForFunction(()=>document.querySelector("#diagram .de-status").textContent.includes("layout"));
  await invoke("Fit");

  await find(task.labels[0]);
  await press(props.getByText("Ports and connection points",{exact:true}));
  await press(props.getByRole("button",{name:"Add port",exact:true}));
  const port=props.getByRole("group",{name:"Port 1",exact:true});
  const portIdentity=port.getByRole("textbox",{name:"id",exact:true});
  if(directKeys)await portIdentity.and(page.locator(":focus")).waitFor();
  await fill(portIdentity,"record");
  await choose(port.getByRole("combobox",{name:"direction",exact:true}),"output");
  await fill(port.getByRole("textbox",{name:"value_type",exact:true}),"ApprovedRecord");
  const apply=props.getByRole("button",{name:"Apply properties",exact:true});
  const applyDraft=()=>directKeys?useShortcut("Control+Enter"):press(apply);
  if(key==="science"){
   await press(props.locator('details[data-workspace-section="metadata"] > summary'));
   await fill(props.getByLabel("Metadata",{exact:true}),'{"offset":-0,"ulp":1.0000000000000002}');
  }
  await applyDraft();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes[0].ports
   .some(port=>port.id==="record"&&port.value_type==="ApprovedRecord"));
  let d=(await read()).document;
  await find(d.edges[0].id,task.labels[0]+" → "+task.labels[1]);
  await choose(props.getByRole("combobox",{name:"source port",exact:true}),"record");
  await applyDraft();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges[0].EdgeParams.source_port==="record");
  const addWaypoint=props.getByRole("button",{name:"Add waypoint",exact:true});
  await addWaypoint.and(page.locator(":enabled")).waitFor();
  await press(addWaypoint);
  await press(props.getByText("Exact coordinates",{exact:true}));
  d=(await read()).document;
  const x=d.edges[0].EdgeParams.waypoints[0][0]+0.125;
  await fill(props.getByRole("textbox",{name:"Waypoint 1 X",exact:true}),String(x));
  await applyDraft();
  const afterRoute=(await read()).document;
  assert.equal(afterRoute.edges[0].EdgeParams.waypoints[0][0],x);
  assert.equal(afterRoute.edges[0].EdgeParams.source_port,"record");

  await find(task.labels[2],task.labels[2],!objectKeys);
  await nameSelected(task.labels[2]+" / revised");
  await invoke("Undo project edit");
  await waitLabel(task.labels[2]);
  await invoke("Redo project edit");
  await waitLabel(task.labels[2]+" / revised");
  await invoke("Diagram properties");
  await fill(props.getByRole("textbox",{name:"Title",exact:true}),task.title);
  await applyDraft();
  await invoke("Fit");
  await invoke("Save project");
  await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
  const elapsedMs=Math.round(performance.now()-started),saved=(await read()).document;
  assert.equal(saved.title,task.title);
  await context.capture("saved");
  // The project file retains canonical signed-zero spelling through the native save path.
  return {saved,elapsedMs,namedChainActions,namedChainMs};
 });

 const second=await session(folder,"fresh-profile",{project,saves:[native,mode==="candidate"?svg:null]},async context=>{
  const {page,app,button,props,read,press,fill,invoke}=context;
  const started=performance.now();
  await page.evaluate(()=>window.studio.onProject(()=>{window.workflowReopened=true;}));
  await invoke("Open project");
  await page.waitForFunction(()=>window.workflowReopened);
  assert.deepEqual((await read()).document,first.saved);
  await invoke("Diagram properties");
  const title=task.title+" / publication";
  await fill(props.getByRole("textbox",{name:"Title",exact:true}),title);
  await press(props.getByRole("button",{name:"Apply properties",exact:true}));
  await invoke("Save project");
  await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
  const d=(await read()).document;
  assert.deepEqual(d,{...first.saved,title});
  await invoke("Export diagram");
  await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.");
  assert.deepEqual(JSON.parse(await readFile(native,"utf8")),d);
  await page.evaluate(()=>{window.workflowSecondExport=false;const status=document.getElementById("status");
   new MutationObserver((_,observer)=>{if(status.textContent==="Diagram exported."){
    window.workflowSecondExport=true;observer.disconnect();
   }}).observe(status,{childList:true,characterData:true,subtree:true});
  });
  await invoke("Export diagram");
  if(mode==="candidate"){
   await page.waitForFunction(()=>window.workflowSecondExport);
  }else{
   const browserSvg=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Export("svg"));
   await writeFile(svg,browserSvg);
  }
  const markup=await readFile(svg,"utf8");
  if(mode==="candidate"){
   assert.doesNotMatch(markup,/<metadata[ >]|1\.0000000000000002/);
   assert.ok(markup.includes("<title>"+title+"</title>"));
  }
  assert.match(markup,/^<svg /);
  assert.equal((markup.match(/data-edge-id=/g)||[]).length,d.edges.length);
  if(mode==="candidate"&&key==="science"){
   const publication=await page.evaluate(()=>{
    const diagram=document.querySelector("#diagram").diagramEngine.Save();
    const hidden=diagram.nodes.at(-1),hiddenEdge=diagram.edges.at(-1);
    hidden.metadata={...hidden.metadata,diagramStudioLayer:"restricted"};
    diagram.metadata={...diagram.metadata,diagramStudioLayers:[
     {id:"base",name:"Base",visible:true,locked:false},
     {id:"restricted",name:"Restricted",visible:false,locked:false}
    ]};
    const text=DiagramEngineRuntime.desktopPublicationSvg(diagram);
    const xml=new DOMParser().parseFromString(text,"image/svg+xml");
    return {hiddenNode:[...xml.querySelectorAll("[data-node-id]")].some(el=>JSON.parse(el.getAttribute("data-node-id"))===hidden.id),
     hiddenEdge:[...xml.querySelectorAll("[data-edge-id]")].some(el=>JSON.parse(el.getAttribute("data-edge-id"))===hiddenEdge.id),
     metadata:!!xml.querySelector("metadata"),visibleNodes:xml.querySelectorAll("[data-node-id]").length};
   });
   assert.deepEqual(publication,{hiddenNode:false,hiddenEdge:false,metadata:false,visibleNodes:8});
   await writeFile(join(folder,"visible-subset.json"),JSON.stringify(publication));
  }
  const formats=await app.evaluate(()=>global.workflowSaveFormats);
  assert.equal(formats.some(list=>list.includes("svg")),mode==="candidate");
  const elapsedMs=Math.round(performance.now()-started);
  await press(button("Hide panel"));
  await invoke("Fit");
  await context.capture("publication");
  const fitCenter=await page.evaluate(()=>{
   const surface=document.querySelector("#diagram .react-flow");
   const bounds=surface.getBoundingClientRect();
   const nodes=[...surface.querySelectorAll(".react-flow__node")].map(node=>node.getBoundingClientRect());
   const left=Math.min(...nodes.map(node=>node.left)),right=Math.max(...nodes.map(node=>node.right));
   return {surfaceWidth:bounds.width,nodes:nodes.length,horizontalCenterError:Math.abs((left+right-bounds.left-bounds.right)/2)};
  });
  if(mode==="candidate"){
   assert.equal(fitCenter.nodes,d.nodes.length);
   assert.ok(fitCenter.horizontalCenterError<=1,"Fit should center the chain in the expanded canvas");
  }
  if(context.directKeys){
   await invoke("Diagram properties");
   const title=props.getByRole("textbox",{name:"Title",exact:true});
   await fill(title,"Unapplied title after opening the same snapshot");
   const observed=await page.evaluate(()=>{
    const api=document.querySelector("#diagram").diagramEngine;
    const revision=api.Inspect().revision;
    return [revision,api.Open(api.Save())];
   });
   assert.equal(observed[1].status,"unchanged");
   assert.equal(observed[1].revision,observed[0]);
   await props.getByRole("alert").filter({hasText:"reload properties first"}).waitFor();
   await context.useShortcut("Control+Enter");
   assert.equal((await read()).revision,observed[0]);
   assert.equal((await read()).document.title,d.title);
   await press(props.getByRole("button",{name:"Reload properties",exact:true}));
   assert.equal(await title.inputValue(),d.title);
  }
  return {elapsedMs,viewOnlyActions:2,fitCenter,svg:mode==="candidate"?"Studio file export":"browser API",nodes:d.nodes.length,edges:d.edges.length,
   ...(context.directKeys?{stagedDraftRefusedAfterReopen:true}:{})};
 });
 assert.notEqual(first.pid,second.pid);
 const {saved,...authoring}=first;
 const receipt={folder,key,mode,authoring,reopen:second,manualCorrections:0};
 await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
 console.log(JSON.stringify(receipt));
}

(async()=>{
 for(const [key,task] of Object.entries(tasks))if(!only||only===key)await workflow(key,task);
})().catch(error=>{console.error(error);process.exitCode=1;});
