const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {openFindings, selectFinding, openReconstructionTools} = require("./verify-review-navigation.cjs");
const {mkdtemp, readdir, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, reference, candidate] = process.argv.slice(2);
if (!candidate) throw Error("Use node studio/verify-reference-workspace.cjs PORTABLE EVIDENCE IMAGE NATIVE_JSON");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence),"compare-"));
  const app = await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
    args:["--studio-background"],cwd:folder,timeout:15000,
    env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,"profile")}});
  const ceiling = setTimeout(()=>app.process().kill(),42000);
  ceiling.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(6500);
    await page.waitForFunction(()=>!!document.querySelector("#diagram").diagramEngine);
    const requested = {reference:resolve(reference),returned:resolve(candidate),folder};
    await app.evaluate(({BrowserWindow,dialog},files)=>{
      const window = BrowserWindow.getAllWindows()[0];
      window.setContentSize(1420, 880);
      dialog.showOpenDialog = async (_window,options) => ({canceled:false,filePaths:[
        options.properties.includes("openDirectory")?files.folder:
          options.title?.includes("reconstructed native")?files.returned:files.reference,
      ]});
      dialog.showMessageBox = async () => ({response:1});
    },requested);
    const button = name => page.getByRole("button",{name,exact:true});
    await button("File").click();
    await button("New from sample").click();
    await page.waitForFunction(()=>document.querySelector("#diagram").diagramEngine.Save().nodes.length===5);
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    await page.getByText("Coding agent handoff",{exact:true}).click();
    await page.getByLabel("Context for your coding agent").fill("Preserve nested groups and named port attachments.");
    await page.evaluate(() => {
      const editor = document.querySelector("#diagram").diagramEngine;
      editor.Update({target:editor.Save().nodes[0].id, kind:"node", label:"Locally edited before adoption"});
    });
    const review = process.env.DIAGRAMENGINE_VERIFY_RECONSTRUCTION_REVIEW === "1";
    if (review) {
      await openReconstructionTools(page);
      await page.getByLabel("Reconstruction mode").selectOption("redesign");
    }
    await button("Prepare agent handoff").click();
    await page.getByText("Handoff ready.",{exact:true}).waitFor();
    const handoff = (await readdir(folder)).find(name=>name.startsWith("diagramengine-handoff-"));
    assert.ok(handoff);
    const receipt = join(folder,handoff,"request.json");
    assert.ok((await readdir(join(folder,handoff))).includes("request.json"));
    assert.equal(JSON.parse(await readFile(receipt,"utf8")).mode,review ? "redesign" : "faithful");
    const state = () => page.evaluate(async () => {
      const snapshot = await window.studio.state();
      return {diagram:JSON.parse(snapshot.diagram), project:JSON.parse(snapshot.project)};
    });
    const before = await state();
    assert.equal(before.diagram.nodes[0].label, "Locally edited before adoption");
    await app.evaluate(({dialog},returned)=>{
      globalThis.adoptionPrompts = [];
      dialog.showOpenDialog = async (_window,options) => {
        globalThis.adoptionPrompts.push(options.title);
        return {canceled:false,filePaths:[returned]};
      };
      dialog.showMessageBox = async (_window,options) => {
        globalThis.adoptionPrompts.push(options.buttons);
        return {response:options.buttons.indexOf("Adopt diagram")};
      };
    },requested.returned);
    await button("Adopt result").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent.startsWith("Reconstruction adopted") ||
      document.querySelector("#workspace-alert").textContent);
    assert.equal(await page.locator("#workspace-alert").textContent(),"");
    const retained = await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
    const source = JSON.parse(await readFile(requested.returned,"utf8"));
    assert.deepEqual(await app.evaluate(() => globalThis.adoptionPrompts), [
      "Choose the reconstructed native diagram", ["Cancel","Adopt diagram","Choose source or receipt…"],
    ]);
    assert.deepEqual(retained.nodes,source.nodes);
    assert.deepEqual(retained.edges,source.edges);
    assert.equal(retained.metadata.successor,source.metadata.successor);
    assert.ok(Object.is(retained.metadata.zero,-0));
    const adopted = await state();
    assert.equal(adopted.project.context,before.project.context);
    assert.deepEqual(adopted.project.references,before.project.references);
    await button("Undo project edit").press("Enter");
    await page.waitForFunction(() =>
      document.querySelector("#diagram").diagramEngine.Save().nodes[0].label === "Locally edited before adoption");
    assert.deepEqual((await state()).diagram.nodes,before.diagram.nodes);
    await button("Redo project edit").press("Enter");
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id,source.id);
    if (review) {
      const item = source.nodes.find(node=>node.metadata?.reconstructionUncertainty);
      const nodeLabel = item.label || String(item.id);
      const reviewedEdge = source.edges.find(edge=>edge.metadata?.reconstructionUncertainty);
      const noteCount = [...source.nodes,...source.edges].filter(object=>object.metadata?.reconstructionUncertainty).length;
      const panel = await openFindings(page);
      assert.equal(await panel.locator("#reconstruction-review-summary").textContent(), noteCount + " to review");
      const nodeRow = await selectFinding(page, "labels", nodeLabel);
      await nodeRow.getByRole("button",{name:"Focus in diagram for "+nodeLabel,exact:true}).press("Enter");
      assert.equal(await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect().selection.nodes[0]),item.id);
      const focused=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
      assert.deepEqual(focused.nodes,source.nodes);
      assert.deepEqual(focused.edges,source.edges);
      assert.equal(await page.locator("#workspace").getAttribute("data-mode"), "reference");
      await nodeRow.getByRole("button", {name:"Review later", exact:true}).press("Enter");
      assert.equal(await panel.locator("#reconstruction-review-summary").textContent(), (noteCount - 1) + " to review ? 1 deferred");
      await panel.getByRole("button", {name:"Return 1 deferred finding to review"}).press("Enter");
      assert.equal(await panel.locator("#reconstruction-review-summary").textContent(), noteCount + " to review");
      const project = join(folder,"review.destudio");
      await app.evaluate(({dialog},file)=>{
        dialog.showSaveDialog=async()=>({canceled:false,filePath:file});
        dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
      },project);
      await button("Save project").click();
      await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
      await page.evaluate(()=>window.studio.onProject(()=>{window.reconstructionReopened=true;}));
      await button("Open project").click();
      await page.waitForFunction(()=>window.reconstructionReopened);
      const reopened=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
      assert.deepEqual(reopened.nodes,source.nodes);
      assert.deepEqual(reopened.edges,source.edges);
      const nodeCard = await selectFinding(page, "labels", nodeLabel);
      await nodeCard.getByRole("button",{name:"Resolve note for "+nodeLabel,exact:true}).press("Enter");
      await nodeCard.getByRole("heading",{name:nodeLabel,exact:true}).waitFor({state:"detached"});
      const resolved=await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
      const expected=structuredClone(source.nodes);
      const expectedNote=expected.find(node=>node.id===item.id).metadata;
      expectedNote.reconstructionReviewHistory=[{note:expectedNote.reconstructionUncertainty,resolution:"accepted"}];
      delete expectedNote.reconstructionUncertainty;
      assert.deepEqual(resolved.nodes,expected);
      assert.deepEqual(resolved.edges,source.edges);
      await button("Undo project edit").click();
      await selectFinding(page, "labels", nodeLabel);
      assert.deepEqual((await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save())).nodes,source.nodes);
      if (reviewedEdge) {
        assert.ok(noteCount > 100);
        const label = reviewedEdge.label || String(reviewedEdge.id);
        const group = reviewedEdge.metadata.reconstructionReviewScope === "caption" ? "labels" : "relationships";
        const row = await selectFinding(page, group, label);
        await row.getByRole("button",{name:"Focus in diagram for "+label,exact:true}).press("Enter");
        const capture = ()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save());
        assert.deepEqual(await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect().selection.edges),[reviewedEdge.id]);
        assert.equal(await page.locator("#workspace").getAttribute("data-mode"), "reference");
        await row.getByRole("button",{name:"Resolve note for "+label,exact:true}).press("Enter");
        await row.getByRole("heading",{name:label,exact:true}).waitFor({state:"detached"});
        const expectedEdges = structuredClone(source.edges);
        const expectedEdgeNote=expectedEdges.find(edge=>edge.id===reviewedEdge.id).metadata;
        expectedEdgeNote.reconstructionReviewHistory=[{note:expectedEdgeNote.reconstructionUncertainty,resolution:"accepted"}];
        delete expectedEdgeNote.reconstructionUncertainty;
        const resolvedEdge = await capture();
        assert.deepEqual(resolvedEdge.nodes,source.nodes);
        assert.deepEqual(resolvedEdge.edges,expectedEdges);
        await button("Undo project edit").click();
        await row.waitFor();
        assert.deepEqual((await capture()).edges,source.edges);
      }
    }
    if (review) await page.locator("#reconstruction-notes").scrollIntoViewIfNeeded();
    else await page.locator("#workspace").evaluate(el=>el.scrollTo(0,0));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const screenshot = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      assertHidden(window);
      const image = await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false});
      assertHidden(window);
      return image.toPNG().toString("base64");
      function assertHidden(window) { if(window.isVisible())throw Error("Electron became visible"); }
    });
    await writeFile(join(folder,"reference-and-architecture.png"),Buffer.from(screenshot,"base64"));
    console.log(JSON.stringify({folder,handoff:true,adopted:true,uncertaintyReview:review,resolveUndo:review,exactNodes:retained.nodes.length,
      exactEdges:retained.edges.length,hidden:true},null,2));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy()}).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
