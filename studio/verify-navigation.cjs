const assert = require("node:assert/strict");
const {join,resolve}=require("node:path");
const {mkdtemp,readFile,writeFile}=require("node:fs/promises");
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");

const [release,evidence,third,zonesText=third&&/^\d+$/.test(third)?third:"21"]=process.argv.slice(2);
const publicationFolder=third&&third!==zonesText?third:null;
const zones=Number(zonesText);
if(!Number.isInteger(zones)||zones<21||zones>180)throw Error("Choose 21 to 180 fixture zones");
if(!release||!evidence) throw Error("Use node studio/verify-navigation.cjs PORTABLE_FOLDER EVIDENCE_FOLDER");

(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),"navigation-"));
 const app=await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
  args:["--studio-background","--force-device-scale-factor=1.25"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),60000);
 watchdog.unref();
 try{
  const page=await app.firstWindow();
  page.setDefaultTimeout(7000);
  const errors=[], timings={}, actions=[];
  page.on("pageerror",error=>errors.push(error.message));
  const tab=name=>page.getByRole("tab",{name,exact:true});
  const button=name=>page.getByRole("button",{name,exact:true});
  const measure=async(name,action)=>{
   const start=performance.now();
   await action();
   timings[name]=Math.round(performance.now()-start);
   actions.push(name);
  };
  const native=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine?.flow);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,800));
  await button("File").click();
  await button("New from sample").click();
  await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
  const beforeHeap=await page.evaluate(()=>performance.memory?.usedJSHeapSize??null);
  const prepareStart=performance.now();
  const count=await page.evaluate(zones=>{
   const api=document.querySelector("#diagram").diagramEngine,seed=api.Save(),nodes=[],edges=[];
   const services=["Ingress","Policy","Queue","Registry","Search","Billing","Fulfillment","Audit","Cache","Dispatch","Metrics","Recovery"];
   const stacked=zones>21;
   const port=(id,side,direction)=>({id,side,direction,offset:.5,label:id,value_type:"service-event",max_connections:null});
   const add=(id,source,target)=>{
    const connection=structuredClone(seed.edges[0]);
    Object.assign(connection,{id,source,target,label:"",metadata:{}});
    Object.assign(connection.EdgeParams,{routing:"straight",source_port:stacked?"out":null,target_port:stacked?"in":null});
    edges.push(connection);
   };
   for(let zone=1;zone<=zones;zone++){
    if(stacked){
     const group=structuredClone(seed.nodes[0]);
     Object.assign(group,{id:"region-"+zone,label:"Regional boundary "+zone,metadata:{}});
     Object.assign(group.NodeParams,{x:0,y:(zone-1)*156,width:2700,height:136,shape:"group"});
     nodes.push(group);
    }
    for(const [column,service] of services.entries()){
    const item=structuredClone(seed.nodes[0]),id=zone*100+column;
    Object.assign(item,{id,label:"Zone "+zone+" "+service,metadata:{
     diagramStudioLayer:column<6?"application":"operations",supplied:-0,precision:1.0000000000000002}});
     Object.assign(item.NodeParams,{x:column*222+(stacked?25:0),y:stacked?44:(zone-1)*124,width:188,height:78,
      parent:stacked?"region-"+zone:null});
     if(stacked)item.ports=[port("in","left","input"),port("out","right","output")];
     nodes.push(item);
     if(column)add("flow-"+id,id-1,id);
     if(stacked&&column>1)add("monitor-"+id,id-2,id);
    }
    if(stacked&&zone>1)add("handoff-"+zone,(zone-1)*100+11,zone*100);
   }
   api.Update({title:"Regional service deployment",nodes,edges,metadata:{diagramStudioLayers:[
    {id:"base",name:"Base",visible:true,locked:false},
    {id:"application",name:"Application",visible:true,locked:false},
    {id:"operations",name:"Operations",visible:true,locked:false}
   ]}});
   return [nodes.length,edges.length];
  },zones);
  timings.prepareAndApplyMs=Math.round(performance.now()-prepareStart);
  assert.deepEqual(count,zones>21?[zones*13,zones*22-1]:[zones*12,zones*11]);
  const targetZone=zones-1,typedId=targetZone*100+6;
  const targetLabel="Zone "+targetZone+" Fulfillment",revisedLabel="Zone "+targetZone+" Approved fulfillment";
  await measure("open Find",()=>tab("Find").click());
  const search=page.getByRole("searchbox",{name:"Find diagram content"});
  await measure("query to one result",async()=>{
   await search.fill(targetLabel);
   await button(targetLabel).waitFor();
   assert.match(await page.locator(".de-explorer-paging").textContent(),/1 of 1 matches/);
  });
  await measure("focus result on canvas",async()=>{
   await button(targetLabel).click();
   await page.waitForFunction(id=>{
    const root=document.querySelector("#diagram"),canvas=root.querySelector(".de-canvas");
    const item=root.querySelector('[data-de-node="'+id+'"]');
    if(!item)return false;
    const c=canvas.getBoundingClientRect(),r=item.getBoundingClientRect();
    return root.diagramEngine.Inspect().selection.nodes[0]===id &&
     r.x+r.width/2>c.left&&r.x+r.width/2<c.right&&r.y+r.height/2>c.top&&r.y+r.height/2<c.bottom;
   },typedId);
  });
  const before=await native();
  const zoom=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.flow.getZoom());
  await measure("zoom out with canvas control",async()=>{
   await page.getByRole("button",{name:/^zoom out$/i}).click();
   await page.waitForFunction(zoom=>document.querySelector("#diagram").diagramEngine.flow.getZoom()<zoom,zoom);
  });
  await measure("switch to Properties",()=>tab("Properties").click());
  const inspector=page.getByRole("complementary",{name:"Diagram inspector"});
  await measure("fill revised label",()=>inspector.getByLabel("Label",{exact:true}).fill(revisedLabel));
  await measure("commit revised label",async()=>{
   await button("Apply properties").click();
   await page.waitForFunction(([id,label])=>document.querySelector("#diagram").diagramEngine.Save().nodes
    .find(node=>node.id===id).label===label,[typedId,revisedLabel]);
  });
  const after=await native();
  assert.deepEqual(after.document.edges,before.document.edges);
  assert.deepEqual(after.document.nodes.filter(node=>node.id!==typedId),before.document.nodes.filter(node=>node.id!==typedId));
  assert.ok(Object.is(after.document.nodes.find(node=>node.id===typedId).metadata.supplied,-0));
  await page.locator(".de-canvas").getByText(revisedLabel,{exact:true}).waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const shot=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents
   .capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
  await writeFile(join(folder,"large-navigation.png"),Buffer.from(shot,"base64"));
  await measure("switch to Layers",()=>tab("Layers").click());
  await measure("hide Operations layer",()=>page.getByRole("checkbox",{name:"Operations visible"}).uncheck());
  assert.deepEqual((await native()).selection.nodes,[]);
  await measure("return to Find",()=>tab("Find").click());
  await measure("find hidden object",async()=>{
   await search.fill(revisedLabel);
   await button(revisedLabel).waitFor();
   assert.ok(await button(revisedLabel).isDisabled());
  });
  const querySamples=[];
  if(zones>21)for(let step=0;step<12;step++){
   const label=step%2?"Zone 1 Ingress":revisedLabel;
   const start=performance.now();
   await search.fill(label);
   await button(label).waitFor();
   querySamples.push(Math.round(performance.now()-start));
  }
  const sorted=[...querySamples].sort((a,b)=>a-b);
  const percentile=fraction=>sorted.length?sorted[Math.ceil(sorted.length*fraction)-1]:null;
  const afterHeap=await page.evaluate(()=>performance.memory?.usedJSHeapSize??null);
  if(publicationFolder){
   const saved=JSON.parse(await readFile(join(publicationFolder,"architecture.json"),"utf8"));
   await app.evaluate(({dialog},file)=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
    dialog.showMessageBox=async()=>({response:2});
   },join(resolve(publicationFolder),"architecture.destudio"));
   await measure("open published project in separate process",async()=>{
    await button("Open project").click();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().id===id,saved.id);
    assert.deepEqual((await native()).document,saved);
   });
  }
  assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
  console.log(JSON.stringify({folder,nodes:count[0],edges:count[1],actions:actions.length,timings,
   querySamples,p50:percentile(.50),p95:percentile(.95),beforeHeap,afterHeap,hidden:true},null,2));
 }finally{
  clearTimeout(watchdog);
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1});
