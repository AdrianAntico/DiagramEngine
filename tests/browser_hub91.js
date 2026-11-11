async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(new URL('/qualified-scale/hub.html',page.url()).href);
 const show=page.getByRole('button',{name:'Show all connections',exact:true});
 await show.waitFor();
 await page.waitForFunction(()=>{
  const root=document.querySelector('[data-de-mount]'),count=root.diagramEngine?.flow?.getEdges().length;
  return count>0&&count<9999;
 });
 const initial=await page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  window.hub91={a,before:a.Save(),flow:a.flow};
  return a.flow.getEdges().length;
 });
 await show.click();
 await page.waitForFunction(()=>hub91.flow.getEdges().length===9999);
 await page.getByRole('button',{name:'Focus high-degree connections',exact:true}).click();
 await page.waitForFunction(()=>hub91.flow.getEdges().length<9999);
 await page.locator('.de-reader-content > summary').click();
 await page.getByRole('searchbox',{name:'Find diagram content'}).fill('edge string e9998');
 await page.getByRole('button',{name:'e9998',exact:true}).click();
 await page.waitForFunction(()=>hub91.flow.getEdges().some(e=>e.data.edge.id==='e9998'));
 const result=await page.evaluate(()=>{
  const {a,before,flow}=window.hub91,after=a.Save();
  if(a.flow!==flow||JSON.stringify(after.edges)!==JSON.stringify(before.edges)||JSON.stringify(after.nodes)!==JSON.stringify(before.nodes)||!Object.is(after.metadata.zero,-0))throw Error('Connection detail changed native values');
  return {nativeEdges:after.edges.length,edgeSearchExact:true,fullViewAvailable:true,exactNative:true,sameFlow:true};
 });
 await page.screenshot({path:'hub91-detail.png'});
 return {initialFocusedEdges:initial,...result};
}
