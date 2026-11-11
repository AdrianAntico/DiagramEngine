async page=>{
 const base=new URL(page.url()).origin;
 const errors=[],results=[];
 page.on('pageerror',error=>errors.push(error.message));
 const size=width=>page.setViewportSize({width,height:850});
 const go=async name=>{
  await page.goto(base+'/'+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 };
 const read=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  return {engine:api.engineId,revision:api.Inspect().revision,nodes:d.nodes.map(n=>n.id),
   edges:d.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.source_port,e.EdgeParams.target_port]),
   signedZero:Object.is(d.edges[0]?.metadata.zero,-0),ulp:d.edges[0]?.metadata.ulp,
   focus:document.activeElement.getAttribute('aria-label'),overflow:document.documentElement.scrollWidth-innerWidth};
 });
 for(const [name,width,keyboard] of [['linear',1440,false],['linear-r',800,true]]){
  await size(width);
  await go(name);
  let before;
  const step=page.locator('.react-flow__node').filter({hasText:'Manual review'});
  await step.waitFor();
  if(keyboard){
   await step.focus();
   await page.keyboard.press('Shift+F10');
   const item=page.getByRole('menuitem',{name:'Remove step and reconnect',exact:true});
   await item.focus();
   before=await read();
   await page.keyboard.press('Enter');
  }else{
   await step.click();
   await page.getByRole('button',{name:'Remove step and reconnect',exact:true}).waitFor();
   await page.locator('[data-de-mount]').screenshot({path:'remove-before.png'});
   before=await read();
   await page.getByRole('button',{name:'Remove step and reconnect',exact:true}).click();
  }
  await step.waitFor({state:'detached'});
  await page.waitForFunction(()=>[...document.querySelectorAll('.react-flow__edge path.react-flow__edge-path')]
    .some(path=>path.getTotalLength()>0&&getComputedStyle(path).stroke!=='none'));
  const after=await read();
  if(JSON.stringify(after.edges)!==JSON.stringify([[2,1,'publish','out','in']])||
     after.nodes.length!==2||after.engine!==before.engine||after.revision!==before.revision+1||
     !after.signedZero||after.ulp!==1.0000000000000002||after.overflow>0)
    throw Error(JSON.stringify({before,after}));
  if(!keyboard)await page.locator('[data-de-mount]').screenshot({path:'remove-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await step.waitFor();
  const undone=await read();
  if(JSON.stringify(undone.edges)!==JSON.stringify(before.edges)||undone.engine!==before.engine)
    throw Error('Undo did not restore original attachments');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await step.waitFor({state:'detached'});
  const redone=await read();
  if(JSON.stringify(redone.edges)!==JSON.stringify(after.edges)||redone.revision!==after.revision+2)
    throw Error('Redo did not restore the single edit');
  results.push({case:name,width,keyboard,before,after,undoRedo:true});
 }
 await size(1440);
 await go('lanes');
 const before=await read();
 const edge=page.locator('.react-flow__edge').first();
 await edge.focus();
 await page.keyboard.press('Shift+F10');
 await page.getByRole('menuitem',{name:'Insert step',exact:true}).click();
 await page.locator('.react-flow__node.selected').filter({hasText:'New step'}).waitFor();
 const group=await page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  const d=api.Save(),n=d.nodes.at(-1);
  const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
  const arrows=[...svg.querySelectorAll('path[marker-end]')];
  const svgExact=arrows.length===2&&svg.documentElement.textContent.includes('Declared delivery')&&
    arrows.every(path=>svg.getElementById(path.getAttribute('marker-end').slice(5,-1)));
  return {parent:n.NodeParams.parent,ports:n.ports.map(p=>p.value_type),engine:api.engineId,svgExact};
 });
 if(!group.svgExact||group.parent!=='system'||group.engine!==before.engine||group.ports.join()!=='Observation,Observation')
  throw Error(JSON.stringify(group));
 await page.locator('[data-de-mount]').screenshot({path:'cross-container.png'});
 await page.getByRole('button',{name:'Remove step and reconnect',exact:true}).click();
 await page.getByRole('status').filter({hasText:/explicitly across containers/}).waitFor();
 const refused=await read();
 if(refused.revision!==before.revision+1||refused.nodes.length!==6)throw Error('Refusal changed the graph');
 results.push({case:'cross-container',width:1440,...group,refused:true});
 if(errors.length)throw Error(JSON.stringify(errors));
 return results;
}
