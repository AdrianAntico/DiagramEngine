async page=>{
 const rows=[];
 const cdp=await page.context().newCDPSession(page);
 try{
  await page.setViewportSize({width:1440,height:1000});
  for(const variant of ['final','native']){
   await page.goto(new URL('/'+variant+'/dense.html',page.url()).href);
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
   const stamps=[];
   const receive=event=>{
    stamps.push({data:event.data,time:event.metadata.timestamp*1000});
    void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId});
   };
   cdp.on('Page.screencastFrame',receive);
   await cdp.send('Page.startScreencast',{format:'png',maxWidth:1440,maxHeight:1000});
   const result=await page.evaluate(async()=>{
    const a=document.querySelector('[data-de-mount]').diagramEngine;
    const before=a.Save(),start=performance.now(),frames=[];
    let frame,firstPaths;
    const tick=()=>{
     const view=a.flow.getViewport();
     if(view.zoom===.15&&!firstPaths)firstPaths=new Map([...document.querySelectorAll('.react-flow__edge[data-id]')].map(edge=>[edge.dataset.id,edge.querySelector('.react-flow__edge-path')?.getAttribute('d')]));
     frames.push({now:performance.timeOrigin+performance.now(),zoom:view.zoom,
      nodes:document.querySelectorAll('.react-flow__node').length,
      paths:document.querySelectorAll('.react-flow__edge-path').length});
     frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
    const completed=await a.Fit(),completion=performance.now()-start;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    cancelAnimationFrame(frame);
    const after=a.Save(),visible=a.flow.getViewport();
    const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
     Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
    const paths=[...document.querySelectorAll('.react-flow__edge[data-id]')].map(edge=>
     [edge.dataset.id,edge.querySelector('.react-flow__edge-path')?.getAttribute('d')]).sort((a,b)=>a[0].localeCompare(b[0]));
    if(paths.length!==1594||paths.some(([,path])=>!path)||!exact(before.nodes,after.nodes)||!exact(before.edges,after.edges)||!exact(before.metadata,after.metadata))
     throw Error('Final paths or native records differ: '+paths.length);
    const bytes=new TextEncoder().encode(JSON.stringify(paths));
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
    const geometry={same:0,missing:0,changed:0,commandCountDifferences:0,maxScreenCoordinateDifference:0};
    const numeric=path=>path.match(/-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi).map(Number);
    for(const [id,path] of paths){
     const original=firstPaths?.get(id);
     if(!original){geometry.missing++;continue;}
     if(original===path){geometry.same++;continue;}
     geometry.changed++;
     const a=numeric(original),b=numeric(path);
     if(a.length!==b.length){geometry.commandCountDifferences++;continue;}
     for(let i=0;i<a.length;i++)geometry.maxScreenCoordinateDifference=Math.max(geometry.maxScreenCoordinateDifference,Math.abs(a[i]-b[i])*visible.zoom);
    }
    const arrows=[...document.querySelectorAll('.react-flow__edge-path[marker-end]')];
    const markerRefs=arrows.every(path=>document.getElementById(path.getAttribute('marker-end').slice(5,-1)));
    return {completion,completed,visible,hash,frames,geometry,arrows:arrows.length,markerRefs};
   });
   await cdp.send('Page.stopScreencast');
   cdp.off('Page.screencastFrame',receive);
   const rendered=stamps.map(frame=>{
    const observed=result.frames.filter(f=>f.now<=frame.time).at(-1);
    return {...frame,observed};
   });
   const target=rendered.filter(f=>f.observed?.zoom===.15);
   const capture=target.find(f=>f.observed.paths>1500)??target.at(-1);
   const save=async(frame,label)=>{
    if(!frame)return;
    const [d]=await Promise.all([page.waitForEvent('download'),page.evaluate(({data,label})=>{
     const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),link=document.createElement('a');
     link.href=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));link.download=label;link.click();
    },{data:frame.data,label})]);
    await d.saveAs(label);
   };
   await save(target[0],variant+'-first-destination.png');
   await save(capture,variant+'-settled.png');
   rows.push({variant,...result,frames:undefined,rafDestination:result.frames.filter(f=>f.zoom===.15),
    screencastDestination:target.map(f=>f.observed),screencastFrames:stamps.length});
  }
  const [baseline,current]=rows;
  if(baseline.hash!==current.hash||current.geometry.same!==1594||!current.markerRefs||
     !current.screencastDestination.length||current.screencastDestination.some(frame=>frame.paths!==1594))
   throw Error('First complete destination geometry differs: '+JSON.stringify(current));
  return rows;
 }finally{await cdp.detach();}
}
