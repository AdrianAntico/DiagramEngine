
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 const state=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save(),last=d.edges.at(-1);
  return {engine:api.engineId,revision:api.Inspect().revision,nodes:d.nodes,edges:d.edges,
   signedZero:Object.is(last.metadata.zero,-0),ulp:last.metadata.ulp};
 });
 for(const [language,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+'compact-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const step=page.locator('.react-flow__node').filter({has:page.getByText('Review exceptions',{exact:true})}).last();
  const before=await state();
  await page.locator('[data-de-mount]').screenshot({path:'compact-'+language+'-before.png'});
  if(language==='r'){await step.focus();await page.keyboard.press('Shift+F10');}
  else await step.click({button:'right'});
  const action=page.getByRole('menuitem',{name:'Remove step and compact lane',exact:true});
  if(language==='r'){await action.focus();await page.keyboard.press('Enter');}else await action.click();
  await step.waitFor({state:'detached'});
  const after=await state(),equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const index=new Map(after.nodes.map(node=>[node.id,node]));
  if(after.engine!==before.engine||after.revision!==before.revision+1||index.get('approve').NodeParams.x!==458||
    index.get('publish').NodeParams.x!==1040||!equal(index.get('archive'),before.nodes.at(-1))||
    !equal(after.edges.at(-1),before.edges.at(-1))||!after.signedZero||after.ulp!==1.0000000000000002)
   throw new Error('Compaction changed off-lane data or failed to close the aligned gap');
  await page.waitForFunction(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,element=document.querySelector('.react-flow__node[data-id="s-0061007000700072006f00760065"]');
   return element&&Math.abs(element.getBoundingClientRect().x-api.flow.flowToScreenPosition({x:482,y:83}).x)<1;
  });
  await page.locator('[data-de-mount]').screenshot({path:'compact-'+language+'-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undone=await state();
  if(!equal(undone.nodes,before.nodes)||!equal(undone.edges,before.edges))throw new Error('Undo did not restore compaction');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redone=await state();
  if(!equal(redone.nodes,after.nodes)||!equal(redone.edges,after.edges))throw new Error('Redo did not restore compaction');
  results.push({language,width,domGeometry:true,oneTransaction:true,offLaneExact:true,typedMetadata:true});
 }
 return results;
}
