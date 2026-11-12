
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [language,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+'empty-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  const engine=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.engineId);
  const path='flowchart-'+language+'.drawio';
  await page.getByLabel('Open diagram file').setInputFiles(path);
  await page.waitForFunction(()=>document.querySelectorAll('.de-node-shape [data-stencil]').length===6);
  const after=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
   return {engine:api.engineId,nodes:d.nodes.length,edges:d.edges.length,
    zero:Object.is(d.nodes[0].metadata.zero,-0),ulp:d.nodes[0].metadata.ulp,
    shapes:[...document.querySelectorAll('.de-node-shape [data-stencil]')].map(n=>n.dataset.stencil).sort()};
  });
  if(after.engine!==engine||!after.zero||after.ulp!==1.0000000000000002||after.edges!==4)throw new Error('Exact component changed');
  await page.getByLabel('Open diagram file').setInputFiles('illustrative-flowchart.drawio');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().id==='imported-drawio');
  await page.waitForFunction(()=>document.querySelectorAll('.de-node-shape [data-stencil]').length===6);
  const literal=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
   return {engine:api.engineId,id:d.id,shapes:d.nodes.map(n=>n.NodeParams.shape),edges:d.edges.length};
  });
  if(literal.engine!==engine||literal.edges!==4||literal.shapes.sort().join()!==after.shapes.join())throw new Error('Literal topology or stencil lost');
  await page.locator('[data-de-mount]').screenshot({path:'local-drawio-'+language+'.png'});
  results.push({language,width,nativeShapes:after.shapes,literalShapes:literal.shapes,edges:after.edges,signedZero:after.zero,engineRetained:true});
 }
 return results;
}
