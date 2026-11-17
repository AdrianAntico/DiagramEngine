const assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile}=require('node:fs/promises');
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const [release,evidence,fixture]=process.argv.slice(2);
if(!release||!evidence||!fixture)throw Error('Use PORTABLE EXTERNAL_EVIDENCE NATIVE_CAPTION_FIXTURE');
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),'caption-review-'));
 const app=await _electron.launch({executablePath:resolve(release,'DiagramEngine Studio.exe'),args:['--studio-background'],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,'profile')},timeout:15000});
 const guard=setTimeout(()=>app.process().kill(),65000);guard.unref();
 try{
  const page=await app.firstWindow();page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
  await app.evaluate(({dialog,BrowserWindow})=>{
   BrowserWindow.getAllWindows()[0].setContentSize(1300,900);
   dialog.showMessageBox=async()=>({response:2});
  });
  const original=JSON.parse(await readFile(fixture,'utf8'));
  await page.evaluate(doc=>{
   const api=document.querySelector('#diagram').diagramEngine,{id,version,format,...fields}=doc;
   api.Update(fields);window.captionFlow=api.flow;
  },original);
  await page.waitForFunction(()=>document.querySelectorAll('[data-edge-caption]:not([data-de-fit-stage])').length===2);
  const save=()=>page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Save());
  const withoutView=doc=>{const copy=structuredClone(doc);delete copy.ViewportParams;return copy;};
  const before=await save();
  const check=async()=>{
   await page.getByRole('button',{name:'Commands',exact:true}).click();
   const input=page.getByRole('combobox',{name:'Find an available command'});
   await input.fill('Check connector routes');await input.press('Enter');
  };
  await check();
  const review=page.getByRole('region',{name:'Caption placement review'});
  await review.waitFor();assert.match(await review.innerText(),/2 captions intersect/);
  assert.deepEqual(await save(),before);
  await review.locator('[data-caption-focus]').first().click();
  assert.ok(await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.flow===window.captionFlow));
  assert.deepEqual(withoutView(await save()),withoutView(before));
  await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Update({title:'Concurrent caption edit'}));
  await page.waitForFunction(()=>document.querySelector('[data-caption-focus]').disabled);
  assert.equal(await review.getByRole('button',{name:/^Separate caption for Retained/}).isDisabled(),true);
  await page.evaluate(title=>document.querySelector('#diagram').diagramEngine.Update({title}),before.title);
  await check();
  await review.getByRole('button',{name:/^Separate caption for Retained/}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Caption placement review"]').textContent.includes('0 captions intersect'));
  const after=await save(),expected=structuredClone(after);
  expected.edges[1].EdgeParams.label_offset_x=before.edges[1].EdgeParams.label_offset_x;
  expected.edges[1].EdgeParams.label_offset_y=before.edges[1].EdgeParams.label_offset_y;
  assert.deepEqual(withoutView(expected),withoutView(before));
  const geometry=await page.evaluate(()=>{
   const boxes=[...document.querySelectorAll('[data-edge-caption]:not([data-de-fit-stage])')].map(e=>e.getBoundingClientRect());
   const [a,b]=boxes;return {overlap:Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))};
  });assert.equal(geometry.overlap,0);
  await page.getByRole('button',{name:'Undo project edit',exact:true}).click();
  const waitOffsets=async doc=>page.waitForFunction(expected=>{
   const value=document.querySelector('#diagram').diagramEngine.Save().edges[1].EdgeParams;
   return value.label_offset_x===expected.label_offset_x&&value.label_offset_y===expected.label_offset_y;
  },doc.edges[1].EdgeParams);
  await waitOffsets(before);
  assert.deepEqual(withoutView(await save()),withoutView(before));
  await page.getByRole('button',{name:'Redo project edit',exact:true}).click();
  await waitOffsets(after);
  assert.deepEqual(withoutView(await save()),withoutView(after));
  await page.evaluate(params=>document.querySelector('#diagram').diagramEngine.Update({target:'trailing',kind:'edge',EdgeParams:params}),before.edges[1].EdgeParams);
  await page.evaluate(()=>{
   const api=document.querySelector('#diagram').diagramEngine;
   api.Update({metadata:{...api.Save().metadata,diagramStudioLayers:[{id:'base',name:'Base',visible:true,locked:true}]}});
  });
  const locked=await save();
  const refused=await page.evaluate(()=>{try{document.querySelector('#diagram').diagramEngine.SeparateCaptions(['trailing']);return false;}catch(error){return error.message;}});
  assert.match(refused,/unlock/);assert.deepEqual(await save(),locked);
  await check();
  assert.equal(await review.locator('[data-caption-focus]').count(),2);
  assert.equal(await review.locator('[data-caption-focus]').first().isDisabled(),true);
  await page.evaluate(metadata=>document.querySelector('#diagram').diagramEngine.Update({metadata}),before.metadata);
  await page.evaluate(params=>document.querySelector('#diagram').diagramEngine.Update({target:'trailing',kind:'edge',EdgeParams:params}),after.edges[1].EdgeParams);
  const project=join(folder,'captions.destudio');
  await app.evaluate(({dialog},file)=>{
   dialog.showSaveDialog=async()=>({canceled:false,filePath:file});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
  },project);
  await page.getByRole('button',{name:'Save project',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Saved');
  await page.getByRole('button',{name:'Open project',exact:true}).click();
  assert.deepEqual(withoutView(await save()),withoutView(after));
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(420,800));
  await page.waitForFunction(()=>innerWidth<=420&&document.querySelector('.de-workspace')?.dataset.dock==='bottom');
  await check();
  const narrow=await review.evaluate(root=>({width:root.getBoundingClientRect().width,overflow:root.scrollWidth-root.clientWidth}));
  assert.ok(narrow.width>300&&narrow.width<=420&&narrow.overflow<=1,JSON.stringify(narrow));
  assert.deepEqual(errors,[]);
  const receipt={folder,readOnlyReview:true,explicitTargetedRepair:true,renderedOverlap:geometry.overlap,allOtherNativeFieldsExact:true,retainedFlow:true,projectUndoRedo:true,lockedLayerRefusal:true,savedReopen:true,narrow,errors};
  await writeFile(join(folder,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
 }finally{try{await app.close();}finally{clearTimeout(guard);}}
})().catch(error=>{console.error(error);process.exitCode=1;});
