async page => {
 const rows=[];
 for(const size of [100,1000,5000]) for(const density of [1,2]) for(const build of (density===1?['baseline','candidate']:['candidate','baseline'])){
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/'+build+'/'+size+'-'+density+'.html',page.url()).href);
  await page.bringToFront();
  const target=page.locator('[data-de-node]').first();
  await target.waitFor();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const memoryBefore=await cdp.send('Runtime.getHeapUsage');
  const result=await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,flow=a.flow,before=a.Save();
   const target=[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify('n0'));
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const sync=[],observed=[];
   for(let i=-4;i<30;i++){
    const label='Measured label '+i,t=performance.now();
    const update=a.Update({target:'n0',label});
    const model=performance.now()-t;
    if(update.status!=='model_applied'||!target.isConnected||!target.textContent.includes(label))throw Error('Retained DOM change missing');
    await frames();
    if(target.getBoundingClientRect().width<=0)throw Error('Updated node not rendered');
    if(i>=0){sync.push(model);observed.push(performance.now()-t);}
   }
   const after=a.Save();
   if(!exact({...after,nodes:[{...after.nodes[0],label:before.nodes[0].label},...after.nodes.slice(1)]},before)||a.flow!==flow)throw Error('Supplied data or mounted instance changed');
   a.Undo();if(a.Save().nodes[0].label!=='Measured label 28')throw Error('Undo failed');
   a.Redo();if(!exact(a.Save(),after))throw Error('Redo failed');
   const stats=values=>{const s=values.toSorted((a,b)=>a-b);return {p50:s[14],p95:s[28],p99:s[29],raw:values};};
   return {nodes:before.nodes.length,edges:before.edges.length,renderedNodes:document.querySelectorAll('[data-de-node]').length,
     syncWithDOM:stats(sync),domPlusTwoFrameOpportunities:stats(observed),sameInstance:true,sameNodeElement:true,exactValues:true,undoRedo:true};
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const memoryAfter=await cdp.send('Runtime.getHeapUsage');
  await cdp.detach();
  rows.push({build,size,density,result,memoryBefore,memoryAfter});
 }
 return rows;
}
