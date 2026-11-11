async page=>{
 const rows=[],cdp=await page.context().newCDPSession(page);
 await cdp.send('Network.enable');
 await page.setViewportSize({width:1440,height:1000});
 await page.addInitScript(()=>{
  const phases={longTasks:[]},mount=()=>document.querySelector('[data-de-mount]');
  window.closureStartup=phases;
  const observer=new MutationObserver(()=>{
   const root=mount();
   if(!root)return;
   if(phases.packedStarted===undefined&&root.getAttribute('aria-busy')==='true')phases.packedStarted=performance.now();
   if(phases.firstMountedDOM===undefined&&root.querySelector('[data-de-node]'))phases.firstMountedDOM=performance.now();
   if(phases.fullProjection===undefined&&root.diagramEngine?.flow?.getNodes().length===10000)phases.fullProjection=performance.now();
   if(phases.fullProjection!==undefined)observer.disconnect();
  });
  observer.observe(document,{subtree:true,attributes:true,childList:true});
  new PerformanceObserver(list=>{for(const e of list.getEntries())phases.longTasks.push([e.startTime,e.duration]);})
   .observe({type:'longtask',buffered:true});
  document.addEventListener('diagramengine:selection',event=>{
   if(phases.selected===undefined&&event.detail.nodes.includes('n0'))phases.selected=performance.now();
  });
 });
 async function measure(variant,cache){
  await page.goto(new URL('/'+variant+'/dense.html',page.url()).href,{waitUntil:'commit'});
  await page.bringToFront();
  await page.locator('[data-de-node]').filter({hasText:/^Supplied 0$/}).click({timeout:45000});
  await page.waitForFunction(()=>closureStartup.selected!==undefined&&document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
  const result=await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save(),nav=performance.getEntriesByType('navigation')[0];
   if(d.nodes.length!==10000||d.edges.length!==19998||!Object.is(d.nodes[0].metadata.zero,-0)||d.nodes[0].metadata.ulp!==1.0000000000000002)
    throw Error('Native fidelity');
   return {...closureStartup,timeOrigin:performance.timeOrigin,fetchStart:nav.fetchStart,
    connectStart:nav.connectStart,connectEnd:nav.connectEnd,requestStart:nav.requestStart,
    responseStart:nav.responseStart,responseEnd:nav.responseEnd,
    transferSize:nav.transferSize,encodedBodySize:nav.encodedBodySize,
    paint:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null};
  });
  if(cache==='cold'&&result.transferSize<result.encodedBodySize)throw Error('Cold run used cached bytes');
  rows.push({variant,cache,...result});
 }
 try{
  for(const cache of ['cold','warm']){
   await cdp.send('Network.setCacheDisabled',{cacheDisabled:cache==='cold'});
   if(cache==='warm')for(const variant of ['baseline','final'])await measure(variant,'prime');
   for(let i=0;i<20;i++)for(const variant of (i%2?['final','baseline']:['baseline','final']))await measure(variant,cache);
  }
  return rows;
 }finally{
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});
  await cdp.detach();
 }
}
