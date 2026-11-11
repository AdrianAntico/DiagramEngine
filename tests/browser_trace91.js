async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(new URL('/qualified/5000-2.html',page.url()).href);
 await page.bringToFront();
 const node=page.locator('[data-de-node]').filter({hasText:'Supplied 0'}).first();
 await node.waitFor();
 const cdp=await page.context().newCDPSession(page),events=[];
 cdp.on('Tracing.dataCollected',payload=>events.push(...payload.value));
 await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,input,latencyInfo',transferMode:'ReportEvents'});
 await page.evaluate(async()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  for(let i=0;i<6;i++){
   performance.mark('DiagramEngine label start '+i);
   a.Update({target:'n0',label:'Trace edit '+i});
   performance.mark('DiagramEngine label DOM '+i);
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   performance.mark('DiagramEngine label frames '+i);
  }
 });
 const edited=page.locator('[data-de-node]').filter({hasText:'Trace edit 5'});
 await edited.waitFor();
 const box=await edited.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);
 await page.mouse.down();
 await page.mouse.move(x+60,y+32,{steps:8});
 await page.mouse.up();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const complete=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
 await cdp.send('Tracing.end');
 await complete;
 await cdp.detach();
 return {traceEvents:events};
}
