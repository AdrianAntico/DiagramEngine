
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 const state=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  return {engine:api.engineId,revision:api.Inspect().revision,nodes:d.nodes,edges:d.edges,
   signedZero:Object.is(d.nodes[1].metadata.zero,-0)};
 });
 for(const [language,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:850});
  await page.goto(base+'resize-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const node=page.locator('.react-flow__node').filter({has:page.getByText('Expand review',{exact:true})}).last();
  await node.click();
  const inspector=page.getByRole('complementary',{name:'Diagram inspector'});
  if(!await inspector.isVisible())await page.getByRole('button',{name:'Properties',exact:true}).click();
  const before=await state();
  await inspector.getByLabel('width',{exact:true}).fill('300');
  await page.locator('[data-de-mount]').screenshot({path:'resize-'+language+'-before.png'});
  await inspector.getByRole('button',{name:'Apply size and make room'}).click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes[2].NodeParams.x===380);
  await page.waitForFunction(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   const resized=document.querySelector('.react-flow__node[data-id="n-0031"]');
   const peer=document.querySelector('.react-flow__node[data-id="s-0031"]');
   return resized&&peer&&Math.abs(resized.getBoundingClientRect().width/api.flow.getZoom()-300)<1&&
    Math.abs(peer.getBoundingClientRect().x-api.flow.flowToScreenPosition({x:410,y:114}).x)<1;
  });
  const after=await state(),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(after.engine!==before.engine||after.revision!==before.revision+1||!after.signedZero||
     !eq(after.edges,before.edges)||!eq(after.nodes[3],before.nodes[3]))throw new Error('Resize altered unrelated records');
  await page.locator('[data-de-mount]').screenshot({path:'resize-'+language+'-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undone=await state();
  if(!eq(undone.nodes,before.nodes)||!eq(undone.edges,before.edges))throw new Error('Undo did not restore resize');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redone=await state();
  if(!eq(redone.nodes,after.nodes)||!eq(redone.edges,after.edges))throw new Error('Redo did not restore resize');
  results.push({language,width,actualResize:true,displaced:['1'],unrelatedRecordsExact:true,undoRedo:true,signedZero:true});
 }
 return results;
}
