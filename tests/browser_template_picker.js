
async page=>{
 const base=new URL(page.url()).origin,results=[];
 for(const [lang,width,height,touch] of [['python',1440,900,false],['r',820,650,false],['python',390,500,true],['r',390,500,true]]){
  const context=await page.context().browser().newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
  const p=await context.newPage(),errors=[];
  p.on('pageerror',error=>errors.push(error.message));
  await p.goto(base+'/empty-'+lang+'.html');
  const read=()=>p.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   return {id:a.engineId,doc:a.Save(),revision:a.Inspect().revision};
  });
  await p.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const before=await read(),trigger=p.getByRole('button',{name:'Start from template',exact:true});
  const dialog=p.getByRole('dialog',{name:'Start from template',exact:true});
  const select=dialog.getByRole('combobox',{name:'Template',exact:true}),use=dialog.getByRole('button',{name:'Use template',exact:true});
  const act=locator=>touch?locator.tap():locator.click();
  await act(trigger);
  if(!await use.isDisabled())throw Error('Template applies without a choice');
  const names=await select.locator('optgroup').evaluateAll(groups=>groups.flatMap(group=>[...group.children].map(option=>option.value)));
  if(names.length!==14||new Set(names).size!==14)throw Error('Missing or duplicate template');
  for(const name of names){
   await select.selectOption(name);
   await dialog.getByRole('img').evaluate(img=>img.decode());
   if(JSON.stringify(await read())!==JSON.stringify(before))throw Error('Preview mutated '+name);
  }
  await select.selectOption('cloud');
  await dialog.getByRole('img',{name:'Cloud deployment zones',exact:true}).evaluate(img=>img.decode());
  const geometry=await dialog.evaluate(el=>{
   const box=el.getBoundingClientRect(),img=el.querySelector('img').getBoundingClientRect();
   const actions=[...el.querySelectorAll('footer button')].map(b=>b.getBoundingClientRect());
   return {fit:box.top>=0&&box.bottom<=innerHeight&&box.left>=0&&box.right<=innerWidth,
    preview:img.width>0&&img.height>0&&img.bottom<=actions[0].top,
    actions:actions.every(r=>r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight),
    noOverflow:document.documentElement.scrollWidth<=innerWidth};
  });
  if(!Object.values(geometry).every(Boolean))throw Error(JSON.stringify(geometry));
  await dialog.screenshot({path:'template-preview-'+lang+'-'+width+'.png'});
  if(touch)await act(dialog.getByRole('button',{name:'Cancel',exact:true}));else await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  if(JSON.stringify(await read())!==JSON.stringify(before))throw Error('Cancel mutated native state');
  if(!touch && !await trigger.evaluate(el=>document.activeElement===el))throw Error('Escape lost focus');
  if(touch)await act(trigger);else await trigger.press('Enter');
  if(await select.inputValue()!=='')throw Error('Dialog did not reset the selection');
  await select.selectOption('pipeline');
  if(touch)await act(use);else await use.press('Enter');
  await dialog.waitFor({state:'hidden'});

  await p.waitForFunction(()=>{
   const canvas=document.querySelector('.react-flow').getBoundingClientRect();
   const controls=document.querySelector('.react-flow__controls').getBoundingClientRect();
   const nodes=[...document.querySelectorAll('.react-flow__node')];
   return nodes.length===4&&nodes.every(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0&&r.left>=canvas.left-1&&r.right<=canvas.right+1&&r.top>=canvas.top-1&&r.bottom<=canvas.bottom+1&&
      (r.left>=controls.right||r.right<=controls.left||r.top>=controls.bottom||r.bottom<=controls.top);
   });
  });
  const stableWorkspace=await p.evaluate(async()=>{
   const canvas=document.querySelector('.react-flow'),inspector=document.querySelector('.de-inspector');
   const width=canvas.clientWidth;
   for(let frame=0;frame<12;frame++){
    await new Promise(requestAnimationFrame);
    if(canvas.clientWidth!==width||document.querySelector('.de-inspector')!==inspector)return false;
   }
   return true;
  });
  if(!stableWorkspace)throw Error('Properties panel oscillated after insertion');
  const initialVisible=await p.locator('.react-flow__node').count();
  await p.locator('[data-de-mount]').screenshot({path:'template-applied-'+lang+'-'+width+'.png'});
  const after=await read();
  if(after.id!==before.id||after.doc.id!==before.doc.id||after.revision!==before.revision+1||
     after.doc.metadata.template!=='pipeline'||after.doc.nodes.length!==4||after.doc.edges.length!==3)
   throw Error(JSON.stringify({before,after}));
  const published=await p.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const image=new DOMParser().parseFromString(a.Export('svg'),'image/svg+xml');
   return {svg:image.querySelectorAll('[data-stencil]').length,
    canvasFocus:document.activeElement?.getAttribute('aria-label')==='Diagram canvas'};
  });
  if(published.svg!==3||(!touch&&!published.canvasFocus))throw Error(JSON.stringify(published));
  await act(p.getByRole('button',{name:'Undo',exact:true}));
  const undone=await read();
  if(undone.id!==before.id||JSON.stringify(undone.doc)!==JSON.stringify(before.doc))throw Error('Undo changed source');
  if(errors.length)throw Error(errors.join('\n'));
  results.push({lang,width,height,touch,previews:names.length,geometry,published,initialVisible,sameEngine:true,undoExact:true});
  await context.close();
 }
 console.log('TEMPLATE-ACCEPTANCE '+JSON.stringify(results));
 return results;
}
