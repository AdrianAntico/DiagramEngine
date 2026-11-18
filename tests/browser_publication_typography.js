// Installed R/Python fixtures: NAME-python.html and NAME-r.html.
async page=>{
 const base=new URL(page.url()).origin,results=[];
 for(const name of ['nested','organization','erd'])for(const language of ['python','r']){
  await page.setViewportSize({width:1300,height:1000});
  await page.goto(`${base}/${name}-${language}.html`);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  // The slide preview is a desktop-host control. Reuse each installed language's
  // native document/assets through the same public mount contract as Studio.
  await page.evaluate(()=>{const root=document.querySelector('[data-de-mount]'),native=root.diagramEngine.Save();root.diagramEngine.Destroy();DiagramEngineRuntime.mount(root,native,{mode:'author',desktopWorkspace:true});});
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const initial=await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine;window.originalPublicationFlow=a.flow;window.publicationSource=a.Save();return a.Save();});
  await page.getByText('Align & layers',{exact:true}).click();
  await page.getByRole('button',{name:'Preview slide layout',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Slide layout preview',exact:true});
  const ready=()=>page.waitForFunction(()=>document.querySelector('.de-slide-layout-dialog .de-authoring-fields')?.getAttribute('aria-busy')==='false');
  await ready();
  const type=modal.getByRole('combobox',{name:'Proposal text sizes',exact:true});
  if(!await type.isDisabled()||await type.inputValue()!=='0')throw Error('Typography must be protected by default');
  await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption('portrait');await ready();
  await modal.getByRole('checkbox',{name:'Reflow contents and rebuild routes',exact:true}).check();await ready();
  const layoutOnly=await modal.locator('figcaption').allTextContents();
  await type.selectOption('24');await ready();
  const labels=await modal.locator('figcaption').allTextContents();
  if(labels.length!==2)throw Error('Typography proposal failed: '+await modal.innerText());
  const sizes=labels.map(v=>Number(v.match(/([\d.]+) px/)[1]));
  if(name==='nested'&&sizes[1]<16)throw Error('Nested fitted typography regressed: '+sizes[1]);
  const unchanged=await page.evaluate(()=>JSON.stringify(document.querySelector('[data-de-mount]').diagramEngine.Save())===JSON.stringify(window.publicationSource));
  if(!unchanged)throw Error('Preview changed its source');
  await page.waitForFunction(()=>[...document.querySelectorAll('.de-slide-layout-dialog img')].every(i=>i.complete&&i.naturalWidth));
  await modal.getByRole('button',{name:'Apply slide layout',exact:true}).click();
  await modal.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  const check=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,after=api.Save(),before=window.publicationSource;
   const equal=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k])));
   const restored=structuredClone(after);
   for(const k of ['algorithm','direction','fit_groups','header'])restored.LayoutParams[k]=before.LayoutParams[k];
   restored.ViewportParams=structuredClone(before.ViewportParams);
   restored.nodes.forEach((n,i)=>{for(const k of ['x','y','width','height'])n.NodeParams[k]=before.nodes[i].NodeParams[k];n.NodeStyleParams.font_size=before.nodes[i].NodeStyleParams.font_size;});
   restored.edges.forEach((e,i)=>{for(const k of ['waypoints','label_offset_x','label_offset_y'])e.EdgeParams[k]=structuredClone(before.edges[i].EdgeParams[k]);e.EdgeStyleParams.font_size=before.edges[i].EdgeStyleParams.font_size;});
   if(!equal(restored,before))throw Error('Non-authorized fields changed');
   const fonts=[...after.nodes.filter(n=>n.label).map(n=>n.NodeStyleParams.font_size),...after.edges.filter(e=>e.label).map(e=>e.EdgeStyleParams.font_size)];
   if(fonts.some(v=>v<24))throw Error('Requested font size missing');
   const retained=api.flow===window.originalPublicationFlow;
   api.Undo();const undone=api.Save();undone.ViewportParams=structuredClone(before.ViewportParams);
   if(!equal(undone,before))throw Error('Undo did not restore native fields');
   api.Redo();const redone=api.Save();redone.ViewportParams=structuredClone(after.ViewportParams);
   if(!equal(redone,after))throw Error('Redo did not restore proposal');
   api.Open(after);if(!equal(api.Save(),after))throw Error('Native reopen changed values');
   return {retained,allOtherFieldsExact:true,undoRedo:true,nativeReopen:true,nodes:after.nodes.length,edges:after.edges.length,svg:api.Export('svg')};
  });
  if(!check.retained)throw Error('Chart instance rebuilt');
  results.push({name,language,currentLabelPx:sizes[0],layoutOnly:layoutOnly[1],proposalLabelPx:sizes[1],...check});
 }
 return results;
}
