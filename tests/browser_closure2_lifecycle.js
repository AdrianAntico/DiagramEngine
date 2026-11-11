async page=>{
 const rows=[];
 for(const variant of ['baseline','final']){
  await page.goto(new URL('/'+variant+'/5000-2.html',page.url()).href);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===5000);
  const cdp=await page.context().newCDPSession(page);
  const sample=async(cycles)=>{
   await cdp.send('HeapProfiler.collectGarbage');
   return {cycles,...await cdp.send('Runtime.getHeapUsage'),...await cdp.send('Memory.getDOMCounters')};
  };
  await page.evaluate(()=>{
   const host=document.querySelector('[data-de-mount]').diagramEngine;
   window.closureLifecycle={source:host.Save(),retired:[],destroyed:0};
  });
  const samples=[await sample(0)];
  for(let batch=0;batch<4;batch++){
   await page.evaluate(async()=>{
    const life=closureLifecycle,source=life.source;
    for(let i=0;i<8;i++){
     const root=document.createElement('div');
     root.dataset.host='closure2';
     document.body.append(root);
     const mode=i%2?'reader':'author',a=DiagramEngineRuntime.mount(root,source,{mode});
     root.addEventListener('diagramengine:destroy',event=>{
      if(event.detail.id!==source.id)throw Error('Wrong destroy identity');
      life.destroyed++;
     },{once:true});
     const end=performance.now()+15000;
     while(a.flow?.getNodes().length!==5000){
      if(performance.now()>end)throw Error('Full projection did not mount');
      await new Promise(requestAnimationFrame);
     }
     if(mode==='author'){
      const id=source.nodes[0].id;
      a.Update({target:id,label:'Reversible host edit'});
      a.Undo();
      a.Redo();
      if(a.Save().nodes[0].label!=='Reversible host edit')throw Error('Redo changed edit');
      a.Open(source);
     }
     const saved=a.Save();
     if(saved.id!==source.id||JSON.stringify(saved.nodes)!==JSON.stringify(source.nodes)||
        JSON.stringify(saved.edges)!==JSON.stringify(source.edges))throw Error('Native records changed');
     a.Destroy();
     if(root.childNodes.length||root.diagramEngine||root.dataset.host!=='closure2')throw Error('Teardown retained DOM');
     life.retired.push(a);
     root.remove();
    }
   });
   samples.push(await sample((batch+1)*8));
  }
  const mixed=await page.evaluate(async()=>{
   const nodes=closureLifecycle.source.nodes.slice(0,12),ids=new Set(nodes.map(node=>node.id));
   const source={...closureLifecycle.source,nodes,edges:closureLifecycle.source.edges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target))};
   const root=document.createElement('div');
   document.body.append(root);
   const a=DiagramEngineRuntime.mount(root,source);
   try{
    const deadline=performance.now()+5000;
    while(!a.flow){
     if(performance.now()>deadline)throw Error('Small interchange canvas did not mount');
     await new Promise(requestAnimationFrame);
    }
    const flow=a.flow,formats=['mermaid','dot','drawio'];
    for(let i=0;i<12;i++){
     await a.Layout();
     const arranged=a.Save(),raw=await a.Export(formats[i%formats.length]);
     await a.Import(raw,formats[i%formats.length]);
     if(JSON.stringify(a.Save())!==JSON.stringify(arranged)||a.flow!==flow)throw Error('Interchange changed arranged records or canvas');
     const svg=new DOMParser().parseFromString(a.Export('svg'),'image/svg+xml');
     if(svg.querySelector('parsererror')||!svg.querySelector('metadata'))throw Error('Missing native SVG export');
     a.Open(source);
     const supplied=a.Save().nodes[0].metadata,original=source.nodes[0].metadata;
     if(!Object.is(supplied.zero,original.zero)||!Object.is(supplied.value,original.value))
      throw Error('Prepared metadata changed on reopen');
    }
    return {layouts:12,imports:12,svgExports:12,reopens:12,sameFlow:true};
   }finally{a.Destroy();root.remove();}
  });
  samples.push(await sample(32));
  samples.at(-1).afterMixed=true;
  const checked=await page.evaluate(()=>{
   const {retired,destroyed}=closureLifecycle;
   let refused=0;
   for(const handle of retired)try{handle.Save();}catch(e){if(e.message.includes('destroyed'))refused++;}
   if(refused!==32||destroyed!==32)throw Error('Stale host handle or destroy event');
   return {refused,destroyed};
  });
  await cdp.detach();
  rows.push({variant,samples,mixed,...checked});
 }
 return rows;
}
