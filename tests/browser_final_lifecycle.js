async page=>{
 const results=[];
 for(const variant of ['baseline','final']){
  await page.goto(new URL('/'+variant+'/5000-2.html',page.url()).href);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===5000);
  const cdp=await page.context().newCDPSession(page);
  const heap=async()=>{await cdp.send('HeapProfiler.collectGarbage');return (await cdp.send('Runtime.getHeapUsage')).usedSize;};
  await page.evaluate(()=>{
   const source=document.querySelector('[data-de-mount]').diagramEngine.Save();
   window.closureLife={source,retired:[],events:[],awaitFrame:()=>new Promise(resolve=>requestAnimationFrame(resolve))};
  });
  const samples=[await heap()];
  for(let batch=0;batch<2;batch++){
   await page.evaluate(async()=>{
    const {source,retired,events,awaitFrame}=closureLife;
    for(let i=0;i<4;i++){
     const root=document.createElement('div');
     root.setAttribute('data-host','owned');
     document.body.append(root);
     root.addEventListener('diagramengine:destroy',event=>events.push(event.detail),{once:true});
     const a=DiagramEngineRuntime.mount(root,source,{mode:i%2?'reader':'author'});
     const limit=performance.now()+15000;
     while(a.flow?.getNodes().length!==5000){
      if(performance.now()>limit)throw Error('Mount never projected full graph');
      await awaitFrame();
     }
     if(i%2===0){
      const edge=a.Save().edges[0];
      a.Update({target:edge.id,kind:'edge',label:'Reviewed relationship'});
      if(a.Save().edges[0].label!=='Reviewed relationship')throw Error('Edge update missing');
      a.Undo();
     }
     const saved=a.Save();
     if(JSON.stringify(saved.edges)!==JSON.stringify(source.edges)||JSON.stringify(saved.nodes)!==JSON.stringify(source.nodes))throw Error('Mount cycle changed native records');
     a.Destroy();
     if(root.diagramEngine||root.childNodes.length||root.getAttribute('data-host')!=='owned')throw Error('Host attributes or mount survived teardown');
     retired.push(a);
     root.remove();
    }
   });
   samples.push(await heap());
  }
  const result=await page.evaluate(async variant=>{
   const {source,retired,events}=closureLife,small={...source,nodes:source.nodes.slice(0,2),edges:[]};
   let refused=0;
   for(const a of retired)try{a.Save();}catch(e){if(e.message.includes('destroyed'))refused++;}
   const root=document.createElement('div');document.body.append(root);
   const a=DiagramEngineRuntime.mount(root,small);
   let duplicateRefused=false;
   try{await DiagramEngineRuntime.mountPacked(root,'AAAA',{mode:'author'});}catch(e){duplicateRefused=e.message.includes('unmounted');}
   const mountIntact=root.diagramEngine===a&&root.childElementCount===1&&root.getAttribute('role')!=='alert';
   if(variant==='final'&&(!duplicateRefused||!mountIntact||refused!==8||events.length!==8))throw Error('Lifecycle failed');
   return {duplicateRefused,mountIntact,refused,events,heldRetiredHandles:retired.length};
  },variant);
  await cdp.detach();
  results.push({variant,samples,...result});
 }
 return results;
}