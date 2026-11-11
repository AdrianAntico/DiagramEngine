async page=>{
 const base=new URL(page.url()).origin,results=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const root='[data-de-mount]';
 const state=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  const d=api.Save();
  return {revision:api.Inspect().revision,engine:api.engineId,
          nodes:d.nodes.map(n=>[n.id,n.NodeParams.x,n.NodeParams.y,n.NodeParams.shape]),
          edges:d.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.source_port,e.EdgeParams.target_port]),
          zero:Object.is(d.edges[0].metadata.zero,-0),ulp:d.edges[0].metadata.ulp};
 });
 for(const [name,width,keyboard] of [['crowded',1440,false],['crowded-r',900,true]]){
  await page.setViewportSize({width,height:850});
  await page.goto(base+'/'+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const edge=page.locator('.react-flow__edge').first();
  const button=page.getByRole('button',{name:'Insert step and make room',exact:true});
  if(keyboard){
   await edge.focus();
   await page.keyboard.press('Shift+F10');
  }else{
   const p=await edge.locator('path.react-flow__edge-interaction').evaluate(el=>{
    const point=el.getPointAtLength(el.getTotalLength()/2);
    const at=new DOMPoint(point.x,point.y).matrixTransform(el.getScreenCTM());
    return {x:at.x,y:at.y};
   });
   await page.mouse.click(p.x,p.y);
   await button.waitFor();
   await page.locator(root).screenshot({path:'crowded-before.png'});
  }
  const before=await state();
  if(keyboard){
   await page.getByRole('menuitem',{name:'Insert step and make room',exact:true}).focus();
   await page.keyboard.press('Enter');
  }else await button.click();
  await page.locator('.react-flow__node.selected').filter({hasText:'New step'}).waitFor();
  const inserted=await state(), newId=inserted.nodes.at(-1)[0];
  if(inserted.revision!==before.revision+1||inserted.engine!==before.engine||!inserted.zero||
     inserted.ulp!==1.0000000000000002||inserted.nodes.slice(1).map(n=>n[1]).join()!=='40,440,640,840,1240,682,240'||
     JSON.stringify(inserted.edges[0])!==JSON.stringify([2,1,newId,'out','in']))
    throw Error(JSON.stringify({before,inserted}));
  if(!keyboard)await page.locator(root).screenshot({path:'crowded-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===7);
  const undone=await state();
  if(JSON.stringify(undone.nodes)!==JSON.stringify(before.nodes)||JSON.stringify(undone.edges)!==JSON.stringify(before.edges))
    throw Error('Undo did not restore original layout');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===8);
  await page.locator('.react-flow__node').filter({hasText:'Validate schema'}).click();
  const choose=page.getByRole('combobox',{name:'Change shape',exact:true});
  await choose.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes
       .find(n=>n.id==='1').NodeParams.shape==='diamond');
  const replaced=await state();
  if(replaced.engine!==inserted.engine||JSON.stringify(replaced.edges)!==JSON.stringify(inserted.edges)||
     replaced.nodes[2][1]!==440)throw Error('Shape replacement altered connections or layout');
  const svg=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
   return {arrows:svg.querySelectorAll('path[marker-end]').length,polygon:svg.querySelectorAll('polygon').length};
  });
  if(svg.arrows!==5||!svg.polygon)throw Error(JSON.stringify(svg));
  if(!keyboard)await page.locator(root).screenshot({path:'change-shape.png'});
  results.push({name,width,keyboard,moveCount:3,insertUndoRedo:true,shapeChanged:true,svg});
 }
 if(errors.length)throw Error(JSON.stringify(errors));
 return results;
}
