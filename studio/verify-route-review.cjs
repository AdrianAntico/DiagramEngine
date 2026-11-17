const assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile}=require('node:fs/promises');
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const [release,evidence,fixture]=process.argv.slice(2);
if(!release||!evidence||!fixture)throw Error('Use PORTABLE EVIDENCE tests/fixtures/shared-channels.json');
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),'route-review-'));
 const app=await _electron.launch({executablePath:resolve(release,'DiagramEngine Studio.exe'),args:['--studio-background'],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,'profile')},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),65000);watchdog.unref();
 try{
  const page=await app.firstWindow();page.setDefaultTimeout(6500);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
  await app.evaluate(({BrowserWindow,dialog})=>{
   BrowserWindow.getAllWindows()[0].setContentSize(1300,900);
   dialog.showMessageBox=async()=>({response:2});
  });
  const original=JSON.parse(await readFile(fixture,'utf8'))[0].document;
  await page.evaluate(doc=>{
   const api=document.querySelector('#diagram').diagramEngine;
   const {id,format,version,...fields}=doc;api.Update(fields);
   window.routeReviewFlow=api.flow;
  },original);
  const save=()=>page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Save());
  const before=await save();
  const commands=async name=>{
   await page.getByRole('button',{name:'Commands',exact:true}).click();
   const search=page.getByRole('combobox',{name:'Find an available command'});
   await search.fill(name);await search.press('Enter');
  };
  await commands('Check connector routes');
  const report=page.getByRole('region',{name:'Connector route review'});
  await report.waitFor({state:'visible'});
  assert.match(await report.textContent(),/authored waypoints/);
  assert.deepEqual(await save(),before);
  const first=report.locator('[data-route-focus]').first();
  await first.click();
  await page.waitForFunction(()=>document.querySelector('#diagram').diagramEngine.Inspect().selection.edges.length===1);
  assert.ok(await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.flow===window.routeReviewFlow));
  const afterFocus=await save();
  const withoutView=value=>{const copy=structuredClone(value);delete copy.ViewportParams;return copy;};
  assert.deepEqual(withoutView(afterFocus),withoutView(before));
  assert.equal(await first.isDisabled(),false);
  await page.evaluate(()=>{
   const api=document.querySelector('#diagram').diagramEngine;
   const node=api.Save().nodes.find(node=>node.NodeParams.shape!=='group');
   api.Update({target:node.id,label:node.label+' revised'});
  });
  await report.getByText('The diagram changed. Check routes again.',{exact:true}).waitFor();
  assert.equal(await first.isDisabled(),true);
  await report.getByRole('button',{name:'Check routes again',exact:true}).click();
  assert.equal(await first.isDisabled(),false);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(420,800));
  await page.waitForFunction(()=>innerWidth<=420&&document.querySelector('.de-workspace')?.dataset.dock==='bottom');
  const geometry=await report.evaluate(root=>({width:root.getBoundingClientRect().width,overflow:root.scrollWidth-root.clientWidth}));
  assert.ok(geometry.width>=300&&geometry.width<=420&&geometry.overflow<=1,JSON.stringify(geometry));
  const stable=await save();
  const repaired=structuredClone(stable),repairId=original.edges[0].id;
  repaired.edges.find(edge=>edge.id===repairId).EdgeParams.waypoints=[];
  await report.getByRole('button',{name:/^Use automatic route for /}).first().click();
  await page.waitForFunction(id=>document.querySelector('#diagram').diagramEngine.Save().edges.find(edge=>edge.id===id).EdgeParams.waypoints.length===0,repairId);
  assert.deepEqual(withoutView(await save()),withoutView(repaired));
  await page.getByRole('button',{name:'Undo project edit',exact:true}).click();
  await page.waitForFunction(id=>document.querySelector('#diagram').diagramEngine.Save().edges.find(edge=>edge.id===id).EdgeParams.waypoints.length>0,repairId);
  assert.deepEqual(withoutView(await save()),withoutView(stable));
  await page.getByRole('button',{name:'Redo project edit',exact:true}).click();
  await page.waitForFunction(id=>document.querySelector('#diagram').diagramEngine.Save().edges.find(edge=>edge.id===id).EdgeParams.waypoints.length===0,repairId);
  assert.deepEqual(withoutView(await save()),withoutView(repaired));
  const project=join(folder,'repaired.destudio');
  await app.evaluate(({dialog},path)=>{
   dialog.showSaveDialog=async()=>({canceled:false,filePath:path});
   dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});
  },project);
  await page.getByRole('button',{name:'Save project',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Saved');
  await report.getByRole('button',{name:'Close route review'}).click();
  await report.waitFor({state:'detached'});
  assert.deepEqual(withoutView(await save()),withoutView(repaired));
  await page.evaluate(()=>{
   const api=document.querySelector('#diagram').diagramEngine,doc=api.Save();
   const first=doc.edges[0];
   const typed=id=>typeof id+':'+id;
   const other=doc.edges.find(edge=>new Set([first.source,first.target,edge.source,edge.target].map(typed)).size===4);
   for(const edge of [first,other])edge.EdgeParams.waypoints=[[200,500],[400,500]];
   const extras=Array.from({length:40},(_,index)=>({...structuredClone(first),id:'route-repeat-'+index}));
   api.Update({edges:[...doc.edges,...extras]});
  });
  const crowded=await save();
  await commands('Check connector routes');
  await report.waitFor({state:'visible'});
  assert.match(await report.textContent(),/Shared channel with/);
  const next=report.getByRole('button',{name:'Next routes'});
  let pages=1;
  while(await next.isEnabled()){await next.click();pages++;assert.ok(pages<=10);}
  assert.ok(pages>=2);
  await report.locator('[data-route-focus]').last().click();
  const afterCrowded=await save();
  assert.deepEqual(withoutView(afterCrowded),withoutView(crowded));
  await page.getByRole('tab',{name:'Layers',exact:true}).click();
  await page.getByRole('checkbox',{name:'Base locked',exact:true}).check();
  await commands('Check connector routes');
  assert.match(await report.textContent(),/Show and unlock its layer/);
  const blocked=await report.locator('[data-route-focus]').evaluateAll(buttons=>buttons.every(button=>button.disabled));
  assert.equal(blocked,true);
  await page.getByRole('tab',{name:'Layers',exact:true}).click();
  await page.getByRole('checkbox',{name:'Base locked',exact:true}).uncheck();
  await commands('Check connector routes');
  assert.equal(await report.locator('[data-route-focus]').first().isDisabled(),false);
  await page.getByRole('button',{name:'Open project',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#diagram').diagramEngine.Save().edges.length===11);
  assert.deepEqual(withoutView(await save()),withoutView(repaired));
  assert.equal(errors.length,0,errors.join('\n'));
  const receipt={folder,actualRouteSelection:true,sourcePreserved:true,flowRetained:true,viewportDoesNotStale:true,contentStales:true,recheck:true,sharedChannels:true,pages,layerLockRespected:true,explicitRepair:true,undoRedoExact:true,savedReopenExact:true,narrow:geometry,errors};
  await writeFile(join(folder,'receipt.json'),JSON.stringify(receipt,null,2));
  console.log(JSON.stringify(receipt));
 }finally{try{await app.close();}finally{clearTimeout(watchdog);}}
})().catch(error=>{console.error(error);process.exitCode=1;});
