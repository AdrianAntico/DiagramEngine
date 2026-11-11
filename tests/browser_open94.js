async page=>{
 const rows=[],cdp=await page.context().newCDPSession(page);
 await cdp.send('Network.enable');
 await page.setViewportSize({width:1440,height:1000});
 await page.addInitScript(()=>{
  window.selection94=null;
  document.addEventListener('diagramengine:selection',event=>{
   if(selection94===null&&event.detail.nodes.includes('n0'))selection94=performance.now();
  });
 });
 async function measure(variant,cache){
  await page.goto(new URL('/'+variant+'/dense.html',page.url()).href,{waitUntil:'commit'});
  await page.bringToFront();
  const node=page.locator('[data-de-node]').filter({hasText:/^Supplied 0$/});
  await node.click({timeout:45000});
  await page.waitForFunction(()=>selection94!==null&&document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
  const state=await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),d=root.diagramEngine.Save(),nav=performance.getEntriesByType('navigation')[0];
   if(d.nodes.length!==10000||d.edges.length!==19998||!Object.is(d.nodes[0].metadata.zero,-0)||d.nodes[0].metadata.ulp!==1.0000000000000002)throw Error('Native fidelity');
   return {selected:selection94,firstContentfulPaint:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,
    responseEnd:nav.responseEnd,transferSize:nav.transferSize,encodedBodySize:nav.encodedBodySize,
    packed:root.parentElement.querySelector('[data-de-value]').type==='application/octet-stream'};
  });
  if(cache==='cold'&&state.transferSize<state.encodedBodySize)throw Error('Cold response used cached bytes');
  rows.push({variant,cache,...state});
 }
 try{
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  for(let i=0;i<4;i++)for(const variant of (i%2?['final','baseline']:['baseline','final']))await measure(variant,'cold');
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});
  for(const variant of ['baseline','final'])await measure(variant,'prime');
  for(let i=0;i<5;i++)for(const variant of (i%2?['final','baseline']:['baseline','final']))await measure(variant,'warm');
  return rows;
 }finally{await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});await cdp.detach();}
}