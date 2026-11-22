const assert = require("node:assert/strict");
const {readFile, writeFile, mkdtemp} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
const [portable, evidence, fixture] = process.argv.slice(2).map(file=>resolve(file));
if (!fixture) throw Error("Use PORTABLE EXTERNAL_EVIDENCE tests/fixtures/publication-nested.json");
(async()=>{
const folder = await mkdtemp(join(evidence, "group-content-edit-"));
const project = join(folder,"group.destudio");
const source = JSON.parse(await readFile(fixture,"utf8"));
source.metadata.diagramStudioLayers = [
 {id:"base", name:"Base", visible:true, locked:false},
 {id:"review", name:"Locked review", visible:true, locked:true},
];
source.nodes.find(n=>n.label==="Queue").metadata.diagramStudioLayer = "review";
source.nodes.find(n=>n.id===1).NodeStyleParams.font_size = 18;
await writeFile(join(folder,"with-locked-sibling.json"),JSON.stringify(source,null,2));
const start = async profile=>{
 const app=await _electron.launch({executablePath:join(portable,"DiagramEngine Studio.exe"),
  args:["--studio-background"],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,profile)},timeout:15000});
 const guard=setTimeout(()=>app.process().kill(),40000);guard.unref();
 const page=await app.firstWindow();page.setDefaultTimeout(8000);
 await page.waitForFunction(()=>document.querySelector("#diagram")?.diagramEngine?.flow);
 assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible())));
 return {app,page,stop:async()=>{try{await app.close();}finally{clearTimeout(guard);}}};
};
let saved;
const initial=await start("isolated");
try{
 const {app,page}=initial;
 const errors=[];page.on("pageerror",err=>errors.push(err.message));
 await page.evaluate(doc=>{const {id,format,version,...fields}=doc; const api=document.querySelector("#diagram").diagramEngine;api.Update(fields);window.initialFlow=api.flow;},source);
 await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},project);
 const state=()=>page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Inspect());
 const before=await state();
 const group=page.locator(".react-flow__node").filter({has:page.locator('[data-de-node=\'"left"\']')});
 await group.focus();
 await page.keyboard.press("Shift+F10");
 const action=page.getByRole("menuitem",{name:"Edit group contents",exact:true});
 await action.waitFor();
 await page.keyboard.press("ArrowDown");
 assert.ok(await action.evaluate(el=>document.activeElement===el));
 await page.keyboard.press("Enter");
 const inspector=page.getByRole("complementary",{name:"Selection inspector"});
 const kind=inspector.getByRole("combobox",{name:"Selection kind"});
 assert.ok(await kind.evaluate(el=>document.activeElement===el));
 const chosen=await state();
 assert.deepEqual(chosen.selection.nodes,[0,1]);
 const expected=before.document.edges.filter(e=>[0,1].includes(e.source)&&[0,1].includes(e.target)).map(e=>e.id);
 assert.ok(expected.length);
 assert.deepEqual(chosen.selection.edges,expected);
 assert.deepEqual(chosen.document,before.document);assert.equal(chosen.revision,before.revision);
 const filter=inspector.getByRole("searchbox",{name:"Filter fields"});
 await filter.fill("text size");
 await inspector.getByText("Mixed values",{exact:true}).waitFor();
 const textSize=inspector.getByRole("spinbutton",{name:"Text size",exact:true});
 await textSize.fill("22");
 assert.equal(await inspector.getByRole("spinbutton").count(),1);
 assert.ok(await inspector.getByRole("checkbox",{name:"Stage text size",exact:true}).isChecked());
 assert.ok(await kind.isDisabled());
 assert.deepEqual((await state()).document,before.document);
 await filter.fill("not a property");
 await inspector.getByRole("status").getByText("No matching fields. Checked edits stay staged.").waitFor();
 assert.equal(await inspector.getByRole("spinbutton").count(),0);
 assert.deepEqual((await state()).document,before.document);
 await filter.fill("font_size");
 assert.equal(await textSize.inputValue(),"22");
 await textSize.press("Control+Enter");
 const afterNodes=structuredClone(before.document);
 for(const id of [0,1])afterNodes.nodes.find(node=>node.id===id).NodeStyleParams.font_size=22;
 assert.deepEqual((await state()).document,afterNodes);
 assert.ok(await kind.isEnabled());
 await kind.selectOption("edge");
 assert.equal(await filter.inputValue(),"");
 await filter.fill("edgestyleparams width");
 const lineWidth=inspector.getByRole("spinbutton",{name:"Line width",exact:true});
 const apply=inspector.getByRole("button",{name:"Apply 1 checked field",exact:true});
 await lineWidth.fill("6");
 assert.ok(await kind.isDisabled());
 await inspector.getByRole("button",{name:"Clear checked fields",exact:true}).press("Enter");
 assert.ok(await kind.isEnabled());
 assert.deepEqual((await state()).document,afterNodes);
 await lineWidth.fill("4");
 await apply.click();
 const afterEdges=structuredClone(afterNodes);
 for(const id of expected)afterEdges.edges.find(edge=>edge.id===id).EdgeStyleParams.width=4;
 assert.deepEqual((await state()).document,afterEdges);
 await page.getByRole("button",{name:"Undo project edit",exact:true}).click();
 await page.waitForFunction(edges=>JSON.stringify(document.querySelector("#diagram").diagramEngine.Save().edges)===JSON.stringify(edges),afterNodes.edges);
 assert.deepEqual((await state()).document,afterNodes);
 await page.getByRole("button",{name:"Redo project edit",exact:true}).click();
 await page.waitForFunction(edges=>JSON.stringify(document.querySelector("#diagram").diagramEngine.Save().edges)===JSON.stringify(edges),afterEdges.edges);
 assert.deepEqual((await state()).document,afterEdges);
 assert.ok(await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.flow===window.initialFlow));
 await page.getByRole("button",{name:"Save project",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector("#project-save-state").textContent==="Saved");
 saved=(await state()).document;
 const screenshot=await app.evaluate(async ({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
 await writeFile(join(folder,"bulk-edit.png"),Buffer.from(screenshot,"base64"));
 assert.deepEqual(errors,[]);
}finally{await initial.stop();}
const fresh=await start("fresh");
try{
 const {app,page}=fresh;
 await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},project);
 await page.getByRole("button",{name:"Open project",exact:true}).click();
 await page.waitForFunction(expected=>JSON.stringify(document.querySelector("#diagram").diagramEngine.Save())===JSON.stringify(expected),saved);
 assert.deepEqual(await page.evaluate(()=>document.querySelector("#diagram").diagramEngine.Save()),saved);
 const receipt={folder,keyboardContext:true,focusInspector:true,fieldFilter:true,friendlyFieldNames:true,mixedValuesVisible:true,filterRetainsStagedEdits:true,scopedDraftCannotBeDiscardedBySwitchingTargets:true,keyboardApply:true,clearStagedFields:true,selectedNodes:[0,1],onlyInternalEditableConnections:true,lockedSiblingUnchanged:true,undoRedo:true,freshProcessReopen:true,instanceRetained:true,otherNativeFieldsExact:true};
 await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
 console.log(JSON.stringify(receipt));
}finally{await fresh.stop();}
})().catch(e=>{console.error(e);process.exitCode=1;});
