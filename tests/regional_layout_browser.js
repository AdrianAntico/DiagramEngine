
async page=>{
 const base=new URL('.',page.url()).href,results=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const state=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  return {engine:api.engineId,revision:api.Inspect().revision,nodes:d.nodes,edges:d.edges};
 });
 for(const [name,width] of [['regional-before',1440],['regional-before-r',900]]){
  await page.setViewportSize({width,height:920});
  await page.goto(base+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const labels=['a','b','c'];
  for(const [index,label] of labels.entries()){
   const node=page.locator('.react-flow__node').filter({has:page.getByText(label,{exact:true})}).last();
   await node.click({modifiers:index?['Shift']:[]});
  }
  if(await page.locator('.react-flow__node.selected').count()!==3)throw new Error('Physical sibling selection failed');
  const before=await state();
  await page.locator('[data-de-mount]').screenshot({path:name+'-before.png'});
  const started=Date.now();
  await page.getByRole('button',{name:'Arrange selection',exact:true}).click();
  await page.waitForFunction(rev=>document.querySelector('[data-de-mount]').diagramEngine.Inspect().revision===rev+1,before.revision);
  const after=await state(),wallMsToCommit=Date.now()-started;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(after.engine!==before.engine||!equal(after.nodes[0],before.nodes[0])||!equal(after.nodes[4],before.nodes[4])||!equal(after.edges,before.edges))
   throw new Error('Arranging changed an excluded record or rebuilt the engine');
  const container=after.nodes[0].NodeParams,blocker=after.nodes[4].NodeParams;
  for(const node of after.nodes.slice(1,4)){
   const g=node.NodeParams;
   if(g.x<28||g.x+g.width>container.width-28||g.y<68||g.y+g.height>container.height-28)
    throw new Error('Selected node escaped its region');
   if(g.x<blocker.x+blocker.width&&g.x+g.width>blocker.x&&g.y<blocker.y+blocker.height&&g.y+g.height>blocker.y)
    throw new Error('Selected node overlapped unselected obstacle');
  }
  await page.waitForFunction(({container,nodes})=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   return nodes.every(node=>{
    const id='s-'+Array.from(node.id,c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
    const element=document.querySelector('.react-flow__node[data-id="'+id+'"]');
    if(!element)return false;
    const at=api.flow.flowToScreenPosition({x:container.x+node.NodeParams.x,y:container.y+node.NodeParams.y});
    const box=element.getBoundingClientRect();
    return Math.abs(at.x-box.x)<1&&Math.abs(at.y-box.y)<1;
   });
  },{container,nodes:after.nodes.slice(1,4)});
  await page.locator('[data-de-mount]').screenshot({path:name+'-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undone=await state();
  if(!equal(undone.nodes,before.nodes)||!equal(undone.edges,before.edges))throw new Error('Undo mismatch');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redone=await state();
  if(!equal(redone.nodes,after.nodes)||!equal(redone.edges,after.edges))throw new Error('Redo mismatch');
  results.push({name,width,wallMsToCommit,positions:after.nodes.slice(1,4).map(n=>[n.id,n.NodeParams.x,n.NodeParams.y]),
    retainedEngine:true,excludedSiblings:true,withinParent:true,undoRedo:true});
 }
 if(errors.length)throw new Error(JSON.stringify(errors));
 return results;
}
