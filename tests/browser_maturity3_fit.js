async page=>{
 const rows=[];
 await page.setViewportSize({width:1440,height:1000});
 for(let i=0;i<6;i++)for(const variant of (i%2?['final','baseline']:['baseline','final'])){
  await page.goto(new URL('/'+variant+'/dense.html',page.url()).href);
  await page.bringToFront();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
  const target=page.locator('[data-de-node]').filter({hasText:/^Supplied 0$/});
  const point=await target.boundingBox({timeout:12000});
  if(!point)throw Error('Missing physical selection target before Fit');
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,before=a.Save();
   const start=performance.now(),original=a.flow.fitBounds,gaps=[];
   let applied,frame,last=start;
   a.flow.fitBounds=(...args)=>{applied=performance.now();return original(...args);};
   const tick=now=>{gaps.push({end:now,ms:now-last});last=now;frame=requestAnimationFrame(tick);};
   frame=requestAnimationFrame(tick);
   const observed={done:false,clicked:false};
   window.closureFit=observed;
   document.addEventListener('diagramengine:selection',event=>{
    if(event.detail.nodes.includes('n0'))observed.clicked=!observed.done;
   },{once:true});
   observed.result=(async()=>{
    const complete=await a.Fit(),elapsed=performance.now()-start;
    observed.done=true;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const visualElapsed=performance.now()-start;
    cancelAnimationFrame(frame);
    a.flow.fitBounds=original;
    const max=filtered=>Math.max(0,...filtered.map(g=>g.ms));
    const viewport=a.flow.getViewport(),after=a.Save();
    const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
    if(!complete||!exact(before.nodes,after.nodes)||!exact(before.edges,after.edges)||!exact(before.metadata,after.metadata))
     throw Error('Fit changed native geometry or data');
    const paths=[...document.querySelectorAll('.react-flow__edge[data-id]')].map(edge=>
     [edge.dataset.id,edge.querySelector('.react-flow__edge-path')?.getAttribute('d')]).sort((a,b)=>a[0].localeCompare(b[0]));
    if(paths.length<1000||paths.some(([,path])=>!path))throw Error('Expected actual visible paths after Fit');
    const bytes=new TextEncoder().encode(JSON.stringify(paths));
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    return {elapsed,visualElapsed,compute:applied-start,maxFrameGap:max(gaps),preApply:max(gaps.filter(g=>g.end<applied)),
     atOrAfterApply:max(gaps.filter(g=>g.end>=applied)),viewport,paths:paths.length,pathSHA256:hash,physicalSelection:observed.clicked};
   })();
  });
  await page.mouse.click(point.x+point.width/2,point.y+point.height/2);
  const result=await page.evaluate(()=>closureFit.result);
  if(!result.physicalSelection)throw Error('Physical selection did not complete during Fit');
  rows.push({variant,...result});
  if(variant==='final'&&i===5)await page.screenshot({path:'dense-fit-maturity3.png'});
 }
 if(rows.some(row=>JSON.stringify(row.viewport)!==JSON.stringify(rows[0].viewport)))throw Error('Fit camera differs');
 if(rows.some(row=>row.pathSHA256!==rows[0].pathSHA256))throw Error('Visible native paths differ: '+JSON.stringify(rows.map(row=>[row.variant,row.paths,row.pathSHA256])));
 return rows;
}
