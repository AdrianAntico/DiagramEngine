async (page)=>{
 const base=new URL(page.url()).origin;
 const outputs=[];
 const mount=()=>page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===13);
 const revision=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect().revision);
 for(const [width,variant] of [[1440,'pointer'],[800,'keyboard'],[390,'pointer']]){
  await page.setViewportSize({width,height:width===390?900:970});
  await page.goto(base+'/final/process-25.html');
  await mount();
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.react-flow__viewport')?.style.transform.includes('scale'));
  const edge=page.locator('.react-flow__edge').filter({has:page.locator('path')}).first();
  const hit=edge.locator('path.react-flow__edge-interaction');
  await hit.evaluate(el=>el.scrollIntoView({block:'nearest'}));
  const coords=await hit.evaluate(el=>{
   const p=el.getPointAtLength(el.getTotalLength()/2);
   const point=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
   return {x:point.x,y:point.y};
  });
  if(variant==='keyboard'){
   await edge.focus();
   await page.keyboard.press('Shift+F10');
   await page.getByRole('menuitem',{name:'Insert step',exact:true}).focus();
   await page.keyboard.press('Enter');
  }else{
   await page.mouse.click(coords.x,coords.y);
   await page.getByRole('button',{name:'Insert step',exact:true}).click();
  }
  await page.waitForFunction(()=>document.querySelector('.react-flow__node.selected')?.textContent.includes('New step'));
  await page.getByRole("button",{name:"Connection caption: Prepared rows"}).waitFor();
  const result=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   const d=api.Save(), first=d.edges.find(e=>e.id==='flow-1'), step=d.nodes.find(n=>n.id===first.target);
   const next=d.edges.find(e=>e.source===step.id);
   const label=document.querySelector('[data-edge-caption="s-0066006c006f0077002d0031"]').getBoundingClientRect();
   const boxes=[...document.querySelectorAll('.react-flow__node')].map(node=>node.getBoundingClientRect());
   const captionClear=boxes.every(box=>label.right<=box.left||label.left>=box.right||
      label.bottom<=box.top||label.top>=box.bottom);
   return {captionClear,revision:api.Inspect().revision,engine:api.engineId,id:d.id,
           attached:[first.source,first.EdgeParams.source_port,first.EdgeParams.target_port,next.target,next.EdgeParams.source_port,next.EdgeParams.target_port],
           nodes:d.nodes.length,edges:d.edges.length,caption:first.label,types:step.ports.map(p=>p.value_type),
           exact:d.nodes.slice(0,13).every(n=>n.metadata.ulp===1.0000000000000002&&Object.is(n.metadata.signed_zero,-0)),
           noOverflow:document.documentElement.scrollWidth<=innerWidth,
           focus:document.activeElement?.getAttribute('aria-label')};
  });
  if(result.nodes!==14||result.edges!==13||result.caption!=='Prepared rows'||!result.exact||!result.noOverflow||!result.captionClear||
     JSON.stringify(result.attached)!==JSON.stringify(['step-0','out','in','step-1','out','in'])||result.types.join()!=='Observation,Observation')
   throw Error(JSON.stringify(result));
  if(width===1440)await page.locator('[data-de-mount]').screenshot({path:'process-after.png'});
  if(width===390)await page.locator('[data-de-mount]').screenshot({path:'process-phone.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===13);
  const undone=await revision();
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===14);
  if(undone!==result.revision+1||await revision()!==undone+1)throw Error('Insert did not consume one history entry');
  const same=await page.evaluate(engine=>document.querySelector('[data-de-mount]').diagramEngine.engineId===engine,result.engine);
  if(!same)throw Error('Editor instance replaced');
  outputs.push({width,variant,...result,sameEngine:same,undoRedo:true});
 }
 await page.setViewportSize({width:1440,height:970});
 await page.goto(base+'/baseline/process-25.html');
 await mount();
 await page.getByRole('button',{name:'Fit',exact:true}).click();
 const hit=page.locator('.react-flow__edge').first().locator('path.react-flow__edge-interaction');
 const coords=await hit.evaluate(el=>{
  const p=el.getPointAtLength(el.getTotalLength()/2),point=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
  return {x:point.x,y:point.y};
 });
 await page.mouse.click(coords.x,coords.y);
 if(await page.getByRole('button',{name:'Insert step',exact:true}).count())throw Error('Unexpected baseline action');
 await page.locator('[data-de-mount]').screenshot({path:'process-before.png'});
 return outputs;
}
