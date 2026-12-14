const assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile}=require('node:fs/promises');
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const [release,evidence,fixture,minimumLabel,proposalFontSize]=process.argv.slice(2);
const minimumLabelPx=Number(minimumLabel??0);
const minimumFontSize=Number(proposalFontSize??0);
const landscape=process.env.DIAGRAMENGINE_REFLOW_LANDSCAPE;
const targetFrame=landscape==='16:10'?'wide16x10':landscape==='1'?'wide':'portrait';
const frameLabel={wide:'Landscape 16:9',wide16x10:'Landscape 16:10',portrait:'Portrait page'}[targetFrame];
if(![0,20,24,28,32].includes(minimumFontSize))throw Error('Choose a supported proposal font size');
if(!Number.isFinite(minimumLabelPx)||minimumLabelPx<0)throw Error('Minimum label must be a nonnegative pixel size');
if(!release||!evidence||!fixture)throw Error('Use PORTABLE EXTERNAL_EVIDENCE NATIVE_GROUPED_DIAGRAM');
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),'publication-frames-'));
 const app=await _electron.launch({executablePath:resolve(release,'DiagramEngine Studio.exe'),args:['--studio-background'],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,'profile')},timeout:15000});
 const guard=setTimeout(()=>app.process().kill(),65000);guard.unref();
 try{
  const page=await app.firstWindow();page.setDefaultTimeout(12000);
  await page.evaluate(()=>{window.confirm=()=>true;});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
  await app.evaluate(({BrowserWindow,dialog})=>{if(BrowserWindow.getAllWindows().some(w=>w.isVisible()))throw Error('Background verification opened a visible window');BrowserWindow.getAllWindows()[0].setContentSize(1300,900);dialog.showMessageBox=async(_window,options)=>({response:options.message==='How should the diagram fit in PowerPoint?'?0:2});});
  const supplied=JSON.parse(await readFile(fixture,'utf8'));
  await page.evaluate(d=>{const {id,format,version,...fields}=d,api=document.querySelector('#diagram').diagramEngine;api.Update(fields);window.frameFlow=api.flow;},supplied);
  const save=()=>page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Save());
  const withoutView=d=>{const x=structuredClone(d);delete x.ViewportParams;return x;};
  const before=await save();
  const command=async()=>{await page.getByRole('button',{name:'Commands',exact:true}).click();const input=page.getByRole('combobox',{name:'Find an available command'});await input.fill('Preview slide layout');await input.press('Enter');};
  const modal=page.getByRole('dialog',{name:'Slide layout preview',exact:true});
  const ready=async name=>{
   await modal.getByAltText('Current diagram fitted to '+name,{exact:true}).waitFor();
   await page.waitForFunction(()=>document.querySelector('.de-slide-layout-dialog .de-authoring-fields')?.getAttribute('aria-busy')==='false');
   await page.waitForFunction(()=>[...document.querySelectorAll('.de-slide-layout-dialog img')].every(img=>img.complete&&img.naturalWidth>0));
  };
  await command();await ready('Landscape 16:9');
  const reflow=modal.getByRole('checkbox',{name:'Reflow contents and rebuild routes',exact:true});
  const typography=modal.getByRole('combobox',{name:'Proposal text sizes',exact:true});
  assert.ok(await typography.isDisabled());assert.equal(await typography.inputValue(),'0');
  assert.equal(await reflow.isChecked(),false);assert.deepEqual(await save(),before);
  await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption(targetFrame);await ready(frameLabel);
  await reflow.focus();await reflow.press('Space');assert.equal(await reflow.isChecked(),true);await ready(frameLabel);
  if(minimumFontSize){await typography.selectOption(String(minimumFontSize));await ready(frameLabel);}
  assert.deepEqual(await save(),before);
  const text=await modal.innerText(),labels=await modal.locator('figcaption').allTextContents();
  const sizes=labels.map(label=>Number(label.match(/([\d.]+) px/)[1]));
  assert.equal(sizes.length,2,text);
  if(targetFrame==='portrait')assert.ok(sizes[1]>=sizes[0]*1.08,text);
  assert.ok(sizes[1]>=minimumLabelPx,text);
  if(minimumFontSize){
   await reflow.uncheck();await ready(frameLabel);
   assert.equal(await typography.inputValue(),'0');assert.ok(await typography.isDisabled());assert.deepEqual(await save(),before);
   await reflow.check();await ready(frameLabel);await typography.selectOption(String(minimumFontSize));await ready(frameLabel);
  }
  const artwork=await modal.evaluate(dialog=>{
   const fields=dialog.querySelector('.de-authoring-fields').getBoundingClientRect();
   return [...dialog.querySelectorAll('img')].map(img=>{
    const box=img.getBoundingClientRect();return {visible:box.top>=fields.top&&box.bottom<=fields.bottom+1,width:box.width,height:box.height};
   });
  });
  assert.ok(artwork.every(image=>image.visible),'Desktop preview must show both complete comparison images');
  const apply=modal.getByRole('button',{name:'Apply slide layout',exact:true});assert.ok(await apply.isEnabled());
  await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Update({title:'Concurrent layout edit'}));
  await modal.getByRole('alert').waitFor();assert.ok(await apply.isDisabled());
  await page.evaluate(title=>document.querySelector('#diagram').diagramEngine.Update({title}),before.title);
  await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption('square');await ready('Square');
  await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption(targetFrame);await ready(frameLabel);
  await apply.click();await modal.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  const after=await save(),restored=structuredClone(after);
  const addedPorts=new Map();
  for(const key of ['algorithm','direction','fit_groups',...(minimumFontSize?['header']:[])])restored.LayoutParams[key]=before.LayoutParams[key];
  restored.nodes.forEach((n,i)=>{
   const original=before.nodes[i].ports;
   assert.deepEqual(n.ports.slice(0,original.length),original);
   addedPorts.set(n.id,new Set(n.ports.slice(original.length).map(port=>port.id)));
   n.ports=original;
   for(const k of ['x','y','width','height'])n.NodeParams[k]=before.nodes[i].NodeParams[k];
   if(minimumFontSize){assert.ok(n.NodeStyleParams.font_size>=before.nodes[i].NodeStyleParams.font_size);if(n.label)assert.ok(n.NodeStyleParams.font_size>=minimumFontSize);n.NodeStyleParams.font_size=before.nodes[i].NodeStyleParams.font_size;}
  });
  restored.edges.forEach((e,i)=>{
   for(const role of ['source','target']){
    const field=role+'_port',prior=before.edges[i].EdgeParams[field],next=e.EdgeParams[field];
    if(next!==prior){
     assert.equal(prior,null);
     assert.ok(addedPorts.get(e[role])?.has(next));
     e.EdgeParams[field]=prior;
    }
   }
   for(const k of ['waypoints','label_offset_x','label_offset_y'])e.EdgeParams[k]=structuredClone(before.edges[i].EdgeParams[k]);
   if(minimumFontSize){if(e.label)assert.ok(e.EdgeStyleParams.font_size>=minimumFontSize);e.EdgeStyleParams.font_size=before.edges[i].EdgeStyleParams.font_size;}
  });
  assert.deepEqual(withoutView(restored),withoutView(before));
  assert.ok(await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.flow===window.frameFlow));
  await page.getByRole('button',{name:'Undo project edit',exact:true}).click();
  await page.waitForFunction(original=>JSON.stringify(document.querySelector('#diagram').diagramEngine.Save().nodes)===JSON.stringify(original),before.nodes);
  assert.deepEqual(withoutView(await save()),withoutView(before));
  await page.getByRole('button',{name:'Redo project edit',exact:true}).click();
  await page.waitForFunction(expected=>JSON.stringify(document.querySelector('#diagram').diagramEngine.Save().nodes)===JSON.stringify(expected),after.nodes);
  assert.deepEqual(withoutView(await save()),withoutView(after));
  const project=join(folder,'publication.destudio');
  await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},project);
  await page.getByRole('button',{name:'Save project',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Saved');
  const saved=await save();
  await page.evaluate(()=>window.studio.onProject(()=>window.frameProjectOpened=true));
  await page.getByRole('button',{name:'Open project',exact:true}).click();await page.waitForFunction(()=>window.frameProjectOpened);
  assert.deepEqual(await save(),saved);
  const source=await page.evaluate(()=>{const a=document.querySelector('#diagram').diagramEngine;return {python:a.Code('python'),r:a.Code('r'),svg:a.Export('svg')};});
  for(const [name,value]of Object.entries(source))await writeFile(join(folder,'publication.'+({python:'py',r:'R',svg:'svg'}[name])),value);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(420,650));
  await command();await ready('Landscape 16:9');
  await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption('portrait');await ready('Portrait page');
  const narrow=await modal.evaluate(d=>({width:d.getBoundingClientRect().width,overflow:d.scrollWidth-d.clientWidth,footerBottom:d.querySelector('footer').getBoundingClientRect().bottom,viewport:innerHeight}));
  assert.ok(narrow.width<=420&&narrow.overflow<=1&&narrow.footerBottom<=narrow.viewport,JSON.stringify(narrow));
  await modal.getByRole('button',{name:'Keep current layout',exact:true}).click();await modal.waitFor({state:'hidden'});
  assert.deepEqual(withoutView(await save()),withoutView(saved));assert.deepEqual(errors,[]);
  assert.ok(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible())),'Background verification must stay hidden');
  const automaticAttachments=[...addedPorts.values()].reduce((sum,ids)=>sum+ids.size,0);
  if(process.env.DIAGRAMENGINE_REQUIRE_REFLOW_PORTS==='1')assert.ok(automaticAttachments>0);
  const receipt={folder,sourceUnchangedUntilApply:true,explicitReflow:true,minimumFontSize,currentLabelPx:sizes[0],proposedLabelPx:sizes[1],completeDesktopArtwork:artwork,authorizedGeometryAndTypographyOnly:true,automaticAttachments,staleRefusal:true,retainedFlow:true,projectUndoRedo:true,saveReopen:true,sourceGenerated:true,narrow,errors};
  await writeFile(join(folder,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
 }finally{
  await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows())window.destroy();}).catch(()=>{});
  try{await app.close();}finally{clearTimeout(guard);}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
