
async page=>{
 const base=new URL('.',page.url()).href,results=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const expected=['input-output','internal-storage','off-page','preparation','subprocess','terminator'];
 for(const [language,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:920});
  await page.goto(base+'stencils-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const state=()=>page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
   return {engine:api.engineId,nodes:d.nodes,edges:d.edges,shapes:[...document.querySelectorAll('.de-node-shape [data-stencil]')].map(n=>n.dataset.stencil).sort(),
    signedZero:Object.is(d.nodes[1].metadata.zero,-0)};
  });
  const before=await state();
  if(before.shapes.join()!==expected.join()||!before.signedZero)throw new Error('Missing native stencil');
  const dataNode=page.locator('.react-flow__node').filter({hasText:'Read dataset'}).last();
  const handle=dataNode.locator('.react-flow__handle[data-handleid="p-out"]');
  const measured=await handle.evaluate(el=>{
   const body=el.closest('.react-flow__node').getBoundingClientRect(),port=el.getBoundingClientRect();
   return (port.x+port.width/2-body.x)/body.width;
  });
  if(Math.abs(measured-.87)>.02)throw new Error('Data port failed to follow the slant '+measured);
  const svg=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   const d=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
   return [...d.querySelectorAll('[data-stencil]')].map(n=>n.getAttribute('data-stencil')).sort();
  });
  if(svg.join()!==expected.join())throw new Error('SVG lost native shape');
  await page.locator('[data-de-mount]').screenshot({path:'flowchart-'+language+'.png'});
  await dataNode.click();
  await page.getByRole('combobox',{name:'Change shape',exact:true}).selectOption('off-page');
  await dataNode.locator('[data-stencil="off-page"]').waitFor();
  const after=await state();
  if(after.engine!==before.engine||JSON.stringify(after.edges)!==JSON.stringify(before.edges)||!after.signedZero)
   throw new Error('Shape replacement altered edge identity or data');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await dataNode.locator('[data-stencil="input-output"]').waitFor();
  const restored=await state();
  if(JSON.stringify(restored.nodes)!==JSON.stringify(before.nodes)||JSON.stringify(restored.edges)!==JSON.stringify(before.edges))
   throw new Error('Undo did not restore node and connector records');
  results.push({language,width,svg,measuredPortFraction:measured,engineRetained:true,typedLinksRetained:true,undo:true});
 }
 if(errors.length)throw new Error(JSON.stringify(errors));
 return results;
}
