const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, scale = "1.25"] = process.argv.slice(2);
if (!release || !evidence) throw Error("Use node studio/verify-layers.cjs PORTABLE_FOLDER EVIDENCE_FOLDER [DPI_SCALE]");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "layers-"));
  const project = join(folder, "architecture.destudio"), exported = join(folder, "architecture.json");
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({
    executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background", "--force-device-scale-factor="+scale], cwd:folder, env, timeout:15000,
  });
  const watchdog = setTimeout(()=>app.process().kill(),140000);
  watchdog.unref();
  try {
    const page=await app.firstWindow();
    page.setDefaultTimeout(6500);
    const errors=[], milestones=[], timing={};
    page.on("pageerror",error=>errors.push(error.message));
    const button=name=>page.getByRole("button",{name,exact:true});
    const canvas=page.locator("#diagram").getByRole("region",{name:"Diagram canvas"});
    const panel=page.locator(".de-layer-panel");
    const dock=name=>page.getByRole("tab",{name,exact:true});
    const openLayers=()=>dock("Layers").click();
    const hideDock=()=>button("Hide panel").click();
    const layerButton=name=>panel.getByRole("button",{name,exact:true});
    const flag=(name,kind)=>panel.getByRole("checkbox",{name:name+" "+kind,exact:true});
    const snapshot=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
    const select=(nodes,edges=[])=>page.evaluate(([nodes,edges])=>
      document.querySelector("#diagram").diagramEngine.Select(nodes,edges),[nodes,edges]);
    const current=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
    const hidden=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible()));
    const size=async(width,height)=>{
      await app.evaluate(({BrowserWindow},dimensions)=>BrowserWindow.getAllWindows()[0].setContentSize(...dimensions),[width,height]);
      await page.waitForFunction(width=>Math.abs(innerWidth-width)<=3,width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    };
    const capture=async name=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await hidden());
      const raw=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents
        .capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder,name+".png"),Buffer.from(raw,"base64"));
      assert.ok(await hidden());
    };
    const awaitState=async(field,value)=>page.waitForFunction(([field,value])=>
      document.querySelector("#diagram").diagramEngine.Save().metadata.diagramStudioLayers?.some(item=>item[field]===value),[field,value]);
    const addLayer=async name=>{
      const input=panel.getByRole("textbox",{name:"Layer name"});
      await input.fill(name);
      await input.press("Enter");
      await awaitState("name",name);
    };
    const redo=async()=>button("Redo project edit").click();
    const undo=async()=>button("Undo project edit").click();
    await page.waitForFunction(()=>document.querySelector("#diagram .de-desktop-workspace"));
    await size(1380,900);
    assert.ok(await hidden());
    await app.evaluate(({dialog}, paths)=>{
      const saves=[paths.project,paths.exported];
      dialog.showSaveDialog=async()=>({canceled:false,filePath:saves.shift()});
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[paths.project]});
      dialog.showMessageBox=async()=>({response:0});
    },{project,exported});

    await capture("starting-sample");
    let phaseStart=performance.now();
    await button("File").click();
    await button("New blank project").press("Enter");
    await button("Start from template").waitFor();
    await dock("Shape library").click();
    const categories=page.getByLabel("Shape category",{exact:true});
    await categories.selectOption("Flowchart");
    await page.getByRole("button",{name:/^Favorite diamond$/i}).click();
    await categories.selectOption("Favorites");
    assert.equal(await page.locator(".de-shape-choice").count(),1);
    await button("Create diamond").dragTo(canvas,{targetPosition:{x:300,y:120}});
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===1);
    await categories.selectOption("Recently used");
    assert.equal(await page.locator(".de-shape-choice").count(),1);
    await categories.selectOption("Flowchart");
    await button("Create roundrect").dragTo(canvas,{targetPosition:{x:585,y:120}});
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===2);
    await button("Edit label").click();
    await page.getByLabel("Direct label",{exact:true}).fill("Record decision");
    await button("Save label").press("Enter");
    await button("Add connection").click();
    const create=page.getByRole("dialog",{name:"Create connection"});
    await create.getByLabel("Connection source",{exact:true}).selectOption({index:0});
    await create.getByLabel("Connection target",{exact:true}).selectOption({index:1});
    await create.getByLabel("Connection label",{exact:true}).fill("Approved");
    await create.getByRole("button",{name:"Create connection",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.length===1);
    await button("Create document").dragTo(canvas,{targetPosition:{x:500,y:240}});
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===3);
    await button("Quick styles").click();
    await page.getByRole("dialog",{name:"Quick styles"}).getByRole("button",{name:"Decision"}).click();
    const process=await current();
    await select([process.nodes[0].id,process.nodes[1].id]);
    if (await button("Canvas tools").isVisible()) await button("Canvas tools").click();
    await page.getByText("Align & layers",{exact:true}).click();
    await button("Align top").click();
    await page.getByText("Align & layers",{exact:true}).click();
    await select([process.nodes[0].id,process.nodes[2].id]);
    await button("Add connection").click();
    await create.getByLabel("Connection label",{exact:true}).fill("Needs review");
    await create.getByLabel("Connection routing",{exact:true}).selectOption("orthogonal");
    await create.getByRole("button",{name:"Create connection",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.length===2);
    const completedProcess=await current();
    assert.equal(completedProcess.nodes[0].NodeParams.y,completedProcess.nodes[1].NodeParams.y);
    assert.equal(completedProcess.nodes[2].NodeStyleParams.fill,"#78350f");
    assert.deepEqual(completedProcess.edges.map(edge=>edge.EdgeParams.routing),["curve","orthogonal"]);
    timing.processMs=Math.round(performance.now()-phaseStart);
    await button("Fit").click();
    await capture("blank-process");
    milestones.push("blank process, three drags, two branches, Quick Styles and alignment");
    await dock("Shape library").click();

    // Prepare a compact architecture with overlapping objects and exact typed inputs.
    // Layer creation, assignment, edits and persistence below exercise Studio controls.
    await page.evaluate(()=>{
      const api=document.querySelector("#diagram").diagramEngine, seed=api.Save();
      window.layerEditor=api;
      const make=(id,label,x,y,fill,shape="roundrect",parent=null)=>{
        const n=structuredClone(seed.nodes[0]);
        Object.assign(n,{id,label,ports:[],metadata:{}});
        Object.assign(n.NodeParams,{x,y,shape,parent,width:shape==="group"?400:180,height:shape==="group"?190:90});
        Object.assign(n.NodeStyleParams,{fill,color:"#ffffff",border_color:"#ffffff"});
        return n;
      };
      const term=(id,side,direction)=>({id,side,direction,offset:.5,label:id,value_type:"telemetry",max_connections:2});
      const ingress=make(1,"Ingress",80,140,"#1f5d85");
      const cache=make("1","Cache",80,140,"#166159");
      const data=make("data","Data services",340,85,"#254966","group");
      const store=make("store","Archive",55,55,"#364781","database","data");
      const queue=make("queue","Queue",550,330,"#704713");
      ingress.ports=[term("stream","right","output")];
      cache.ports=[term("cache","right","output")];
      store.ports=[term("accept","left","input")];
      queue.ports=[{...term("orders","left","input"),offset:.25,value_type:"orders"},
       {...term("telemetry","left","input"),offset:.75}];
      const params={"direction":"directed","routing":"orthogonal","arrowhead":"triangle","arrow_size":8,
        "source_port":"stream","target_port":"accept","z_index":0,"label_offset_x":0,"label_offset_y":0,"waypoints":[]};
      const style={"color":"#155e75","width":2,"dash":"solid","font_size":12,"font_family":null,
        "opacity":1,"glow_color":null,"glow_radius":0,"halo_color":null,"halo_radius":0,"stroke_end":null};
      api.Update({title:"Telemetry architecture",nodes:[ingress,cache,data,store,queue],
       edges:[{id:"stream-link",source:1,target:"store",label:"Telemetry",EdgeParams:params,EdgeStyleParams:style,metadata:{amount:-0}}],
       metadata:{zero:-0,precise:1.0000000000000002}});
    });
    const fixture=await current();
    phaseStart=performance.now();
    await dock("Layers").press("Enter");
    await addLayer("Services");
    await select(["data","store"]);
    await layerButton("Move selection here").press("Enter");
    await addLayer("Cache");
    await select(["1"]);
    await layerButton("Move selection here").click();
    await addLayer("Transport");
    await select([],["stream-link"]);
    await layerButton("Move selection here").click();
    await layerButton("Cache").click();
    await layerButton("Select layer objects").press("Enter");
    assert.deepEqual((await snapshot()).selection.nodes,["1"]);
    await layerButton("Layer backward").click();
    await layerButton("Layer forward").press("Enter");

    // Fit with a physical UI action before probing which overlapping object receives pointer input.
    await hideDock();
    await button("Fit").click();
    const hit=async()=>page.evaluate(()=>{
      const nodes=[...document.querySelectorAll('.react-flow__node')];
      const el=nodes.find(node=>node.textContent.includes("Cache"));
      if(!el) return null;
      const bounds=el.getBoundingClientRect();
      return document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)?.closest('.react-flow__node')?.textContent;
    });
    await page.waitForFunction(()=>{
      const el=[...document.querySelectorAll('.react-flow__node')].find(node=>node.textContent.includes("Cache"));
      const bounds=el?.getBoundingClientRect();
      return bounds&&document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)?.closest('.react-flow__node')?.textContent.includes("Cache");
    });
    assert.match(await hit(),/Cache/);
    const handle=name=>canvas.locator('.react-flow__handle[data-handleid="p-'+name+'"]');
    const gesture=async(from,to)=>{
     await from.waitFor();await to.waitFor();
     const a=await from.boundingBox(),b=await to.boundingBox();
     await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
     await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:9});await page.mouse.up();
    };
    await gesture(handle("cache"),handle("orders"));
    await page.locator(".de-status").getByText(/incompatible|must match|compatible visible port|types/i).waitFor();
    assert.equal((await current()).edges.length,1);
    await gesture(handle("cache"),handle("telemetry"));
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.length===2);
    const created=(await current()).edges[1];
    assert.equal(created.source,"1");
    assert.equal(created.EdgeParams.target_port,"telemetry");
    await select([], [created.id]);
    await gesture(canvas.locator(".react-flow__edge.selected .react-flow__edgeupdater-target"),handle("accept"));
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().edges.some(e=>e.id===id&&e.target==="store"),created.id);
    assert.equal((await current()).edges[1].EdgeParams.target_port,"accept");
    await undo();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().edges.some(e=>e.id===id&&e.target==="queue"),created.id);
    await undo();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges.length===1);
    await select(["1"]);
    await openLayers();
    await flag("Cache","locked").press("Space");
    assert.deepEqual((await snapshot()).selection.nodes,[]);
    await hideDock();
    assert.match(await hit(),/Ingress/); // locked overlay remains visible and passes pointer input through
    await page.locator(".react-flow__node").filter({hasText:"Ingress"}).click();
    assert.deepEqual((await snapshot()).selection.nodes,[1]);
    await openLayers();

    await flag("Services","visible").press("Space");
    await page.locator(".react-flow__node").filter({hasText:"Archive"}).waitFor({state:"detached"});
    await page.locator(".react-flow__edge").waitFor({state:"detached"});
    assert.equal((await current()).edges.length,1);
    await undo();
    await flag("Services","visible").waitFor();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().metadata.diagramStudioLayers
      .find(layer=>layer.name==="Services").visible);
    await page.locator(".react-flow__edge").waitFor({state:"visible"});
    await redo();
    await page.waitForFunction(()=>!document.querySelector("#diagram").diagramEngine.Save().metadata.diagramStudioLayers
      .find(layer=>layer.name==="Services").visible);
    await flag("Services","visible").check();
    await flag("Services","locked").check();
    await select(["store"],["stream-link"]);
    assert.deepEqual((await snapshot()).selection,{nodes:[],edges:[]});

    await layerButton("Base").click();
    await button("Add connection").click();
    const connector=page.getByRole("dialog",{name:"Create connection"});
    const endpointOptions=await connector.getByLabel("Connection source",{exact:true}).locator("option").allTextContents();
    assert.ok(endpointOptions.every(value=>!/(Archive|Data services|Cache)/.test(value)));
    await connector.getByRole("button",{name:"Cancel connection",exact:true}).click();

    await flag("Services","locked").uncheck();
    await layerButton("Transport").click();
    const name=panel.getByRole("textbox",{name:"Layer name"});
    await name.fill("Telemetry links");
    await layerButton("Rename").click();
    await awaitState("name","Telemetry links");
    await layerButton("Select layer objects").click();
    await dock("Properties").click();
    await page.locator(".de-inspector").getByText("Connection properties",{exact:true}).waitFor();
    await button("Edit label").click();
    await page.getByLabel("Direct label",{exact:true}).fill("Telemetry stream");
    await button("Save label").press("Enter");
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges[0].label==="Telemetry stream");
    timing.architectureMs=Math.round(performance.now()-phaseStart);
    milestones.push("native cross-layer create and reconnect, refused incompatible port, order, lock, visibility and undo");
    await openLayers();
    await capture("layers-wide");

    await size(620,720);
    await capture("layers-narrow");
    await size(1380,900);
    await layerButton("Cache").click();
    await flag("Cache","locked").uncheck();
    await layerButton("Delete layer → Base").click();
    assert.equal((await current()).nodes.find(item=>item.id==="1").metadata.diagramStudioLayer,undefined);
    await undo();
    await awaitState("name","Cache");
    assert.ok((await current()).nodes.find(item=>item.id==="1").metadata.diagramStudioLayer);
    await flag("Cache","visible").uncheck();
    phaseStart=performance.now();
    await button("Save project").click();
    await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
    const saved=await current();
    await page.evaluate(()=>window.studio.onProject(()=>{window.layersReopened=true;}));
    await button("Open project").click();
    await page.waitForFunction(()=>window.layersReopened);
    assert.deepEqual(await current(),saved);
    assert.ok(await page.evaluate(()=>window.layerEditor===document.querySelector("#diagram").diagramEngine));
    timing.saveReopenMs=Math.round(performance.now()-phaseStart);
    phaseStart=performance.now();
    await dock("Find").click();
    await page.getByRole("searchbox",{name:"Find diagram content"}).fill("Telemetry stream");
    await button("Telemetry stream").click();
    assert.deepEqual((await snapshot()).selection.edges,["stream-link"]);
    await dock("Properties").click();
    const inspector=page.getByRole("complementary",{name:"Diagram inspector"});
    await inspector.getByLabel("Label",{exact:true}).fill("Telemetry publication");
    await button("Apply properties").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().edges[0].label==="Telemetry publication");
    const revised=await current();
    assert.deepEqual(revised.nodes,saved.nodes);
    assert.deepEqual(revised.edges[0],{...saved.edges[0],label:"Telemetry publication"});
    await button("Save project").click();
    await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
    timing.revisionMs=Math.round(performance.now()-phaseStart);
    const exportedState=await current();
    phaseStart=performance.now();
    await button("Export diagram").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.");
    const value=JSON.parse(await readFile(exported,"utf8"));
    assert.deepEqual(value,exportedState);
    timing.exportMs=Math.round(performance.now()-phaseStart);
    const svg=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Export("svg"));
    assert.match(svg,/Telemetry publication/);
    assert.match(svg,/Archive/);
    await writeFile(join(folder,"architecture.svg"),svg,"utf8");
    assert.deepEqual(value.edges[0].EdgeParams,fixture.edges[0].EdgeParams);
    assert.equal(value.edges[0].source,1);
    assert.equal(value.edges[0].target,"store");
    assert.ok(Object.is(value.edges[0].metadata.amount,-0));
    assert.ok(Object.is(value.metadata.zero,-0));
    assert.equal(value.metadata.precise,1.0000000000000002);
    milestones.push("delete and restore layer, saved reopen, full native export and signed zero");
    await button("File").click();
    await button("New from sample").press("Enter");
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().metadata.template==="approval");
    if (!await categories.isVisible()) await dock("Shape library").click();
    await categories.selectOption("Recommended");
    await button("Create diamond").waitFor();
    assert.equal(await button("Create cloud").count(),0);
    await categories.selectOption("Favorites");
    await button("Create diamond").waitFor();
    await page.reload();
    await page.waitForFunction(()=>document.querySelector("#diagram .de-desktop-workspace"));
    if (!await categories.isVisible()) await dock("Shape library").click();
    await categories.selectOption("Favorites");
    await button("Create diamond").waitFor();
    milestones.push("template recommendations and profile favorites after reload");
    assert.deepEqual(errors,[]);
    assert.ok(await hidden());
    console.log(JSON.stringify({folder,hidden:true,scale,widths:[1380,620],timing,milestones},null,2));
  } finally {
    clearTimeout(watchdog);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
