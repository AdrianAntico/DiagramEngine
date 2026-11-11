async page=>{
 const base=new URL(page.url()).origin,results=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const snapshot=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save(),n=d.nodes.find(n=>n.id==='review');
  return {engine:api.engineId,revision:api.Inspect().revision,parent:n?.NodeParams.parent,
          nodes:d.nodes.map(n=>[n.id,n.NodeParams.parent,n.NodeParams.x,n.NodeParams.y]),
          edges:d.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.source_port,e.EdgeParams.target_port]),
          exact:Object.is(n?.metadata.zero,-0)&&n?.metadata.ulp===1.0000000000000002};
 });
 for(const [file,width,keyboard] of [['transfer-before',1440,false],['transfer-r',900,true]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'/'+file+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const before=await snapshot();
  const node=page.locator('.react-flow__node').filter({hasText:'Review details'});
  if(keyboard){
   await node.focus();
   await page.keyboard.press('Shift+F10');
   await page.getByRole('menuitem',{name:'Move to another connection'}).focus();
   await page.keyboard.press('Enter');
  }else{
   await node.click();
   await page.locator('[data-de-mount]').screenshot({path:'transfer-before.png'});
   await page.getByRole('button',{name:'Move to another connection'}).click();
  }
  const target=page.locator('.react-flow__edge').nth(2);
  if(keyboard){
   await target.focus();
   await page.keyboard.press('Shift+F10');
   await page.getByRole('menuitem',{name:'Move step here',exact:true}).focus();
   await page.keyboard.press('Enter');
  }else{
   const coords=await target.locator('.react-flow__edge-interaction').evaluate(el=>{
    const p=el.getPointAtLength(el.getTotalLength()/2);
    const q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
    return {x:q.x,y:q.y};
   });
   await page.mouse.click(coords.x,coords.y);
   await page.getByRole('button',{name:'Move step here',exact:true}).click();
  }
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save()
    .nodes.find(n=>n.id==='review').NodeParams.parent==='delivery');
  const after=await snapshot();
  if(after.revision!==before.revision+1||after.engine!==before.engine||!after.exact||
     JSON.stringify(after.edges)!==JSON.stringify([['flow-1','receive','record','out','in'],
      ['flow-2','review','publish','out','in'],['flow-3','plan','review','out','in']]))
   throw Error(JSON.stringify({before,after}));
  if(!keyboard)await page.locator('[data-de-mount]').screenshot({path:'transfer-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undone=await snapshot();
  if(JSON.stringify(undone.nodes)!==JSON.stringify(before.nodes)||JSON.stringify(undone.edges)!==JSON.stringify(before.edges))
   throw Error('Undo did not restore the authored graph');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redone=await snapshot();
  if(JSON.stringify(redone.nodes)!==JSON.stringify(after.nodes)||JSON.stringify(redone.edges)!==JSON.stringify(after.edges))
   throw Error('Redo did not restore the transfer');
  results.push({file,width,keyboard,undoRedo:true,precision:true});
 }
 const templates=['approval','pipeline','experiment','incident','onboarding','organization','eligibility','service','cloud','release','dependencies','handoff'];
 await page.setViewportSize({width:1440,height:940});
 for(const name of templates){
  await page.goto(base+'/gallery/'+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const check=await page.evaluate(name=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
   const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
   return {bound:d.metadata.template===name,nodes:d.nodes.length,edges:d.edges.length,
    svgNodes:svg.querySelectorAll('[data-node-id]').length,overflow:document.documentElement.scrollWidth>innerWidth,
    obstacleDiagnostics:api.Routing().filter(x=>x.collisions>0).length};
  },name);
  if(!check.bound||check.nodes!==check.svgNodes||check.overflow)throw Error(JSON.stringify({name,check}));
  await page.locator('[data-de-mount]').screenshot({path:'template-'+name+'.png'});
  results.push({name,...check});
 }
 if(errors.length)throw Error(JSON.stringify(errors));
 return results;
}
