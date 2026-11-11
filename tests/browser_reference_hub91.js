async page=>{
 await page.setViewportSize({width:1440,height:1000});
 const begin=Date.now();
 await page.goto(new URL('/reactflow-reference/hub.html',page.url()).href);
 await page.waitForFunction(()=>window.reference91?.getNodes().length===10000);
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__edge-path').length===9999);
 const openDriverWallMs=Date.now()-begin;
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('HeapProfiler.collectGarbage');
 const heapAfterGC=(await cdp.send('Runtime.getHeapUsage')).usedSize;
 await cdp.detach();
 const counts=await page.evaluate(()=>({nodes:reference91.getNodes().length,edges:reference91.getEdges().length,renderedNodes:document.querySelectorAll('.react-flow__node').length,renderedEdges:document.querySelectorAll('.react-flow__edge-path').length}));
 await page.screenshot({path:'hub91-raw-reactflow.png'});
 return {openDriverWallMs,heapAfterGC,...counts};
}
