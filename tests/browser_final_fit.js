async page=>{
 const rows=[];
 await page.setViewportSize({width:1440,height:1000});
 for(let i=0;i<3;i++)for(const variant of (i%2?['final','baseline']:['baseline','final'])){
  await page.goto(new URL('/'+variant+'/dense.html',page.url()).href);
  await page.bringToFront();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
  const result=await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,before=a.Save();
   const measure=async()=>{
    let frame,last=performance.now();const gaps=[];
    const tick=now=>{gaps.push(now-last);last=now;frame=requestAnimationFrame(tick);};
    frame=requestAnimationFrame(tick);
    const start=performance.now(),value=await a.Fit(),elapsed=performance.now()-start;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    cancelAnimationFrame(frame);
    return {elapsed,maxFrameGap:Math.max(...gaps),frames:gaps.length,applied:value!==false};
   };
   const first=await measure(),viewport=a.flow.getViewport(),repeat=await measure();
   const after=a.Save();
   if(!Object.is(after.nodes[0].metadata.zero,-0)||after.nodes[0].metadata.ulp!==1.0000000000000002||
      JSON.stringify(before.nodes)!==JSON.stringify(after.nodes)||JSON.stringify(before.edges)!==JSON.stringify(after.edges))throw Error('Fit changed native geometry or data');
   return {first,repeat,viewport,exact:true};
  });
  rows.push({variant,...result});
 }
 if(rows.some(row=>JSON.stringify(row.viewport)!==JSON.stringify(rows[0].viewport)))throw Error('Matched Fit camera differs');
 await page.goto(new URL('/final/dense.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
 const cancelled=await page.evaluate(async()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine,before=a.flow.getViewport();
  const pending=a.Fit();
  a.Update({target:'n0',label:'Superseding authored edit'});
  if(await pending!==false||JSON.stringify(before)!==JSON.stringify(a.flow.getViewport()))throw Error('A stale Fit moved the camera');
  a.Undo();
  return a.Save().nodes[0].label==='Supplied 0';
 });
 return {rows,cancelled};
}