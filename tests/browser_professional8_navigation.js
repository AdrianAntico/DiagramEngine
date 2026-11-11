async page=>{
 const base=new URL(page.url()).origin,samples=[];
 await page.setViewportSize({width:1440,height:960});
 await page.addInitScript(()=>{
  const timings=window.diagramStartup={};
  const observer=new MutationObserver(()=>{
   const root=document.querySelector('[data-de-mount]');
   if(root?.querySelector('.react-flow__node')&&timings.firstNode===undefined)timings.firstNode=performance.now();
   if(root?.querySelector('[data-canvas-state=complete]')){
    timings.canvasComplete=performance.now();
    observer.disconnect();
   }
  });
  observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-canvas-state']});
 });
 for(const objects of [25,60,100,250,500,1000]){
  for(let repeat=0;repeat<3;repeat++){
   for(const variant of repeat===1?['candidate','baseline']:['baseline','candidate']){
    const start=Date.now();
    await page.goto(base+'/'+variant+'/process-'+objects+'.html');
    const afterGoto=Date.now()-start;
    await page.waitForFunction(n=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===n,Math.ceil(objects/2));
    const afterPoll=Date.now()-start;
    await page.waitForFunction(()=>window.diagramStartup.canvasComplete!==undefined);
    const nav=await page.evaluate(()=>{
     const n=performance.getEntriesByType('navigation')[0];
     return {responseStart:n.responseStart,responseEnd:n.responseEnd,
      domInteractive:n.domInteractive,load:n.loadEventEnd,transfer:n.transferSize,server:n.serverTiming.map(row=>[row.name,row.duration]),
      observed:performance.now(),visibility:document.visibilityState,...window.diagramStartup};
    });
    samples.push({objects,repeat,variant,afterGoto,afterPoll,...nav});
   }
  }
 }
 return samples;
}
