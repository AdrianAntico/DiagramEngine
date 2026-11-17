const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {performance} = require("node:perf_hooks");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, fixture, mode = "candidate"] = process.argv.slice(2);
if (!release || !evidence || !fixture || !["baseline","candidate"].includes(mode))
  throw Error("Use node studio/verify-route-editing.cjs PORTABLE EVIDENCE FIXTURE [baseline|candidate]");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "routes-" + mode + "-"));
  const project = join(folder, "release-evidence.destudio");
  const native = join(folder, "release-evidence.json");
  const app = await _electron.launch({
    executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background", "--force-device-scale-factor=1.25"], cwd: folder,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}, timeout: 15000,
  });
  const watchdog = setTimeout(() => app.process().kill(), 80000);
  watchdog.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const button = name => page.getByRole("button", {name, exact:true});
    const route = page.locator(".react-flow__edge").filter({has:page.locator("title").filter({hasText:"Reviewed evidence"})});
    const paint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const hidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window => !window.isVisible()));
    const capture = async name => {
      await paint();
      assert.ok(await hidden());
      const data = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
        .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder,name+".png"),Buffer.from(data,"base64"));
    };
    const sampleRoute = () => route.locator("path.react-flow__edge-path").evaluate(path=>{
      const length=path.getTotalLength();
      return {length,points:Array.from({length:25},(_,i)=>{
        const {x,y}=path.getPointAtLength(length*i/24);
        return [x,y];
      })};
    });
    const snapshot = () => page.evaluate(() => document.querySelector("#diagram").diagramEngine.Save());
    const pins = async () => (await snapshot()).edges.find(edge => edge.id === "review-route").EdgeParams.waypoints;
    const waitPins = value => page.waitForFunction(expected => {
      const edge=document.querySelector("#diagram").diagramEngine.Save().edges.find(edge=>edge.id==="review-route");
      return JSON.stringify(edge.EdgeParams.waypoints)===JSON.stringify(expected);
    },value);

    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    const initial = await readFile(fixture,"utf8");
    await app.evaluate(({BrowserWindow,dialog},paths)=>{
      BrowserWindow.getAllWindows()[0].setContentSize(1380,940);
      const saves=[paths.project,paths.native];
      dialog.showSaveDialog=async()=>({canceled:false,filePath:saves.shift()});
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[paths.project]});
      dialog.showMessageBox=async()=>({response:0});
    },{project,native});
    await page.evaluate(json=>{
      const api=document.querySelector("#diagram").diagramEngine;
      const {id,format,version,...fields}=JSON.parse(json);
      api.Update(fields);
      api.Select([],["review-route"]);
    },initial);
    await button("Fit").click();
    const original = await snapshot();
    const originalPins = [[400,380],[560,180]];
    assert.deepEqual(await pins(),originalPins);
    await page.getByRole("button",{name:"Waypoint 2",exact:true}).waitFor();
    await route.locator("path.react-flow__edge-path").waitFor();
    await capture("before");
    const beforeRoute=await sampleRoute();
    const click = await page.evaluate(()=>{
      const api=document.querySelector("#diagram").diagramEngine;
      const point=api.flow.flowToScreenPosition({x:400,y:220});
      const target=document.elementFromPoint(point.x,point.y);
      return {...point,onEdge:!!target?.closest(".react-flow__edge")};
    });
    assert.ok(click.onEdge,"The pointer must hit the visible orthogonal connector");
    const start=performance.now();
    await page.mouse.click(click.x,click.y,{button:"right"});
    await page.getByRole("menuitem",{name:"Add waypoint here",exact:true}).click();
    const expected = mode==="baseline"?[[400,380],[400,220],[560,180]]:[[400,220],[400,380],[560,180]];
    await waitPins(expected);
    const InsertObservedMs=Math.round(performance.now()-start);
    await page.getByRole("button",{name:"Waypoint 3",exact:true}).waitFor();
    await capture("inserted");
    const afterRoute=await sampleRoute();
    const maxSampleDelta=Math.max(...afterRoute.points.map(([x,y],i)=>
      Math.hypot(x-beforeRoute.points[i][0],y-beforeRoute.points[i][1])));
    if(mode==="baseline")assert.ok(maxSampleDelta>10);
    if(mode==="candidate"){
      assert.ok(Math.abs(beforeRoute.length-afterRoute.length)<0.01);
      assert.ok(maxSampleDelta<0.01);
      const changed=await snapshot();
      assert.deepEqual(changed.nodes,original.nodes);
      assert.deepEqual(changed.metadata,original.metadata);
      assert.ok(Object.is(changed.metadata.zero,-0));
      const normalize=doc=>doc.edges.map(edge=>edge.id==="review-route"
        ? {...edge,EdgeParams:{...edge.EdgeParams,waypoints:originalPins}}:edge);
      assert.deepEqual(normalize(changed),original.edges);
      assert.equal(changed.edges.find(edge=>edge.id==="review-route").source,7);
      assert.equal(changed.edges.find(edge=>edge.id==="review-route").target,"7");

      await button("Undo project edit").click();
      await waitPins(originalPins);
      await button("Redo project edit").click();
      await waitPins(expected);
      await route.press("Shift+F10");
      await page.getByRole("menuitem",{name:"Add waypoint",exact:true}).press("Enter");
      await page.getByRole("button",{name:"Waypoint 4",exact:true}).waitFor();
      const withKeyboard=await pins();
      assert.equal(withKeyboard.length,4);
      assert.deepEqual(withKeyboard.filter(point=>expected.some(p=>p[0]===point[0]&&p[1]===point[1])),expected);
      await button("Undo project edit").click();
      await waitPins(expected);
      await route.press("Shift+F10");
      await page.getByRole("menuitem",{name:"Clear waypoints",exact:true}).press("Enter");
      await waitPins([]);
      await capture("automatic");
      assert.deepEqual(normalize(await snapshot()),original.edges);
      await button("Undo project edit").click();
      await waitPins(expected);
      const inspector=page.getByRole("complementary",{name:"Diagram inspector"});
      await inspector.getByRole("button",{name:"Clear waypoints",exact:true}).press("Enter");
      await waitPins([]);
      assert.ok(await inspector.getByRole("button",{name:"Add waypoint",exact:true}).evaluate(control=>control===document.activeElement));
      await button("Undo project edit").click();
      await waitPins(expected);
      const beforeStyle=await snapshot();
      const styledIds=["review-route","revise"];
      await page.evaluate(ids=>document.querySelector("#diagram").diagramEngine.Select([],ids),styledIds);
      await button("Quick styles").press("Enter");
      const styles=page.getByRole("dialog",{name:"Quick styles"});
      await styles.getByRole("button",{name:"Secondary",exact:true}).waitFor();
      await capture("line-styles");
      const styleStart=performance.now();
      await styles.getByRole("button",{name:"Secondary",exact:true}).press("Enter");
      await page.waitForFunction(ids=>document.querySelector("#diagram").diagramEngine.Save().edges
        .filter(edge=>ids.includes(edge.id)).every(edge=>edge.EdgeStyleParams.dash==="dashed"),styledIds);
      const styleMs=Math.round(performance.now()-styleStart);
      const afterStyle=await snapshot();
      const referenceColor=afterStyle.edges.find(edge=>edge.id===styledIds[0]).EdgeStyleParams.color;
      assert.ok(referenceColor);
      assert.deepEqual(afterStyle.edges,beforeStyle.edges.map(edge=>styledIds.includes(edge.id)?
       {...edge,EdgeStyleParams:{...edge.EdgeStyleParams,dash:"dashed",width:2,color:referenceColor,stroke_end:null}}:edge));
      assert.deepEqual(afterStyle.nodes,beforeStyle.nodes);
      await button("Undo project edit").click();
      await page.waitForFunction(ids=>document.querySelector("#diagram").diagramEngine.Save().edges
        .filter(edge=>ids.includes(edge.id)).every(edge=>edge.EdgeStyleParams.dash==="solid"),styledIds);
      assert.deepEqual((await snapshot()).edges,beforeStyle.edges);
      await button("Redo project edit").click();
      await page.waitForFunction(ids=>document.querySelector("#diagram").diagramEngine.Save().edges
        .filter(edge=>ids.includes(edge.id)).every(edge=>edge.EdgeStyleParams.dash==="dashed"),styledIds);
      assert.deepEqual((await snapshot()).edges,afterStyle.edges);
      const renderedDash=await route.locator("path.react-flow__edge-path").evaluate(path=>getComputedStyle(path).strokeDasharray);
      assert.notEqual(renderedDash,"none");
      await capture("styled");
      await writeFile(join(folder,"style-receipt.json"),JSON.stringify({styleActions:2,styleMs,styledIds,renderedDash,atomicUndoRedo:true},null,2));
      await button("Save project").click();
      await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
      const saved=await snapshot();
      await page.evaluate(()=>window.studio.onProject(()=>{window.routesReopened=true;}));
      await button("Open project").click();
      await page.waitForFunction(()=>window.routesReopened);
      assert.deepEqual(await snapshot(),saved);
      await button("Export diagram").click();
      await page.waitForFunction(()=>document.querySelector("#status").textContent==="Diagram exported.");
      assert.deepEqual(JSON.parse(await readFile(native,"utf8")),saved);
      const svg=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Export("svg"));
      assert.match(svg,/Reviewed evidence/);
      await writeFile(join(folder,"release-evidence.svg"),svg);
    }
    assert.deepEqual(errors,[]);
    assert.ok(await hidden());
    console.log(JSON.stringify({folder,mode,nodes:original.nodes.length,edges:original.edges.length,
      menuActions:2,InsertObservedMs,expected,hidden:true,
      renderedPathLength:{before:beforeRoute.length,after:afterRoute.length},maxSampleDelta,
      keyboardResetSaveReopen:mode==="candidate"},null,2));
  } finally {
    clearTimeout(watchdog);
    await app.evaluate(({BrowserWindow})=>{for (const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
