async page=>{
 const cdp=await page.context().newCDPSession(page),rows=[];
 await cdp.send('Network.enable');
 await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
 await page.setViewportSize({width:1440,height:1000});
 await page.addInitScript(()=>{
  const samples=window.startupInput={};
  document.addEventListener('pointerdown',event=>{
   if(event.isTrusted&&event.target.closest('[data-de-node]'))samples.pointerDown=performance.now();
  },{capture:true});
  document.addEventListener('diagramengine:selection',event=>{
   if(event.detail.nodes.includes('n0'))samples.selected=performance.now();
  });
 });
 try{
  for(let i=0;i<12;i++)for(const variant of (i%2?['final','baseline']:['baseline','final'])){
   await page.goto(new URL('/'+variant+'/dense.html',page.url()).href,{waitUntil:'commit'});
   const target=await page.evaluate(async()=>{
    const deadline=performance.now()+15000;
    while(performance.now()<deadline){
     const root=document.querySelector('[data-de-mount]'),node=root&&[...root.querySelectorAll('[data-de-node]')].find(el=>el.dataset.deNode===JSON.stringify('n0'));
     if(root?.diagramEngine?.flow&&node){
      const rect=node.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      if(document.elementFromPoint(x,y)?.closest('[data-de-node]')===node){startupInput.hittable=performance.now();return {x,y};}
     }
     await new Promise(requestAnimationFrame);
    }
    throw Error('Initial node was not physically hittable');
   });
   await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:target.x,y:target.y,button:'left',clickCount:1});
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:target.x,y:target.y,button:'left',clickCount:1});
   await page.waitForFunction(()=>startupInput.selected!==undefined);
   rows.push({variant,...await page.evaluate(()=>{
    const n=performance.getEntriesByType('navigation')[0];
    return {...startupInput,responseStart:n.responseStart,responseEnd:n.responseEnd,transferSize:n.transferSize};
   })});
  }
 }finally{await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});await cdp.detach();}
 return rows;
}
