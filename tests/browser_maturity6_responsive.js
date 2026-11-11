async page=>{
 const rows=[],cdp=await page.context().newCDPSession(page);
 try{
  for(const shape of ['sparse','nested'])for(const width of [1440,768,390])for(const variant of ['final','native']){
   await page.setViewportSize({width,height:850});
   await page.goto(new URL('/'+variant+'/'+shape+'.html',page.url()).href);
   await page.waitForFunction(size=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===size,shape==='nested'?10000:3);
   const stamps=[];
   const consume=frame=>{
    stamps.push(frame.metadata.timestamp*1000);
    void cdp.send('Page.screencastFrameAck',{sessionId:frame.sessionId});
   };
   cdp.on('Page.screencastFrame',consume);
   await cdp.send('Page.startScreencast',{format:'png',maxWidth:1440,maxHeight:850});
   const result=await page.evaluate(async()=>{
    const api=document.querySelector('[data-de-mount]').diagramEngine,before=api.Save(),flow=api.flow;
    const origin=api.flow.getViewport(),start=performance.now();
    const paths=()=>[...document.querySelectorAll('.react-flow__edge[data-id]')]
     .filter(el=>getComputedStyle(el).visibility!=='hidden')
     .map(el=>[el.dataset.id,el.querySelector('.react-flow__edge-path')?.getAttribute('d')]).sort((a,b)=>a[0].localeCompare(b[0]));
    let frame,first=null;
    const sample=()=>{
     const view=flow.getViewport();
     if(!first&&Object.entries(view).some(([k,v])=>origin[k]!==v))
      first={at:performance.timeOrigin+performance.now(),paths:paths()};
     frame=requestAnimationFrame(sample);
    };
    frame=requestAnimationFrame(sample);
    const completed=await api.Fit();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    cancelAnimationFrame(frame);
    const after=api.Save(),settled=paths();
    const exact=(a,b)=>Object.is(a,b)||(a&&b&&typeof a==='object'&&typeof b==='object'&&
     Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
    const firstMap=new Map(first?.paths),digest=async data=>
     [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data))))].map(b=>b.toString(16).padStart(2,'0')).join('');
    return {completed,first: first?.paths.length??null,firstAt:first?.at??null,paths:settled.length,
     missing:settled.filter(([id])=>!firstMap.has(id)).length,
     firstExact:settled.filter(([id,path])=>firstMap.get(id)===path).length,
     pathHash:await digest(settled),camera:flow.getViewport(),sameFlow:api.flow===flow,
     native:exact(before.nodes,after.nodes)&&exact(before.edges,after.edges)&&exact(before.metadata,after.metadata),
     overflow:document.documentElement.scrollWidth>innerWidth,elapsed:performance.now()-start};
   });
   await cdp.send('Page.stopScreencast');
   cdp.off('Page.screencastFrame',consume);
   if(!result.completed||!result.sameFlow||!result.native||result.overflow)throw Error(JSON.stringify({shape,width,variant,result}));
   rows.push({shape,width,variant,...result,compositedFrames:stamps.length,destinationFrames:stamps.filter(at=>at>=result.firstAt).length});
   if(variant==='native'&&(width===390||shape==='nested'&&width===1440))await page.screenshot({path:shape+'-native-'+width+'.png'});
  }
  return rows;
 }finally{await cdp.detach();}
}
