async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(new URL('/final/5000-2.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===5000);
 const cdp=await page.context().newCDPSession(page);
 const sample=async(inspectDetached=false)=>{
  await cdp.send('HeapProfiler.collectGarbage');
  const usage=await cdp.send('Runtime.getHeapUsage'),dom=await cdp.send('Memory.getDOMCounters');
  let detachedTrees=null;
  if(inspectDetached)try{
   const {detachedNodes}=await cdp.send('DOM.getDetachedDomNodes');
   detachedTrees=detachedNodes.map(node=>({name:node.treeNode?.nodeName,children:node.treeNode?.childNodeCount}));
  }catch(error){if(!String(error).includes('getDetachedDomNodes'))throw error;}
  return {...usage,...dom,detachedTrees};
 };
 try{
  await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,source=a.Save(),root=document.createElement('div');
   document.body.append(root);
   const b=DiagramEngineRuntime.mount(root,source);
   const deadline=performance.now()+15000;
   while(b.flow?.getNodes().length!==5000){
    if(performance.now()>deadline)throw Error('Companion projection did not mount');
    await new Promise(requestAnimationFrame);
   }
   if(a.engineId===b.engineId||a.Save().id!==b.Save().id)throw Error('Mount scope mismatch');
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.maturityLife={a,b,source,root,exact,flows:[a.flow,b.flow],retired:[]};
  });
  const rows=[{edits:0,heap:await sample()}];
  for(let batch=0;batch<8;batch++){
   await page.setViewportSize({width:[1440,768,390,1440][batch%4],height:900});
   const result=await page.evaluate(async batch=>{
    const {a,b,source,root,exact,flows,retired}=maturityLife;
    const times=[];
    for(let i=0;i<256;i++){
     const active=i%2?a:b,id=source.nodes[i%8].id,start=performance.now();
     const response=active.Update({target:id,label:'Retained '+batch+':'+i});
     if(response.status!=='model_applied')throw Error('Edit did not apply');
     times.push(performance.now()-start);
     if(i%32===31)await new Promise(requestAnimationFrame);
    }
    for(const [i,editor] of [a,b].entries()){
     const d=editor.Save(),undo=editor.Inspect().history.undo;
     if(undo!==64||editor.flow!==flows[i]||!exact(d.edges,source.edges)||!exact(d.nodes.slice(8),source.nodes.slice(8))||
       !exact(d.nodes.slice(0,8).map(n=>n.metadata),source.nodes.slice(0,8).map(n=>n.metadata)))throw Error('Retained companion drift');
     editor.Undo();editor.Redo();
     if(!exact(editor.Save(),d))throw Error('Undo/Redo did not restore exact document');
     editor.Update({ThemeParams:{...d.ThemeParams,mode:batch%2?'ink':'paper'}});
     const themed=editor.Save();editor.Open(themed);
     if(!exact(themed,editor.Save())||editor.flow!==flows[i])throw Error('Themed Save/Open changed native records or flow');
    }
    const smallNodes=source.nodes.slice(0,8),ids=new Set(smallNodes.map(n=>n.id));
    const small={...source,nodes:smallNodes,edges:source.edges.filter(e=>ids.has(e.source)&&ids.has(e.target))};
    for(let i=0;i<8;i++){
     const host=document.createElement('div');
     document.body.append(host);
     const m=DiagramEngineRuntime.mount(host,small);
     const deadline=performance.now()+5000;
     while(!m.flow){if(performance.now()>deadline)throw Error('Small mount did not initialize');await new Promise(requestAnimationFrame);}
     if(i===0){
      const svg=new DOMParser().parseFromString(m.Export('svg'),'image/svg+xml');
      if(!exact(JSON.parse(svg.querySelector('metadata').textContent),small))throw Error('SVG native companion drift');
     }
     m.Destroy();retired.push(m);host.remove();
    }
    if(!root.diagramEngine||a.Save().nodes[0].label===b.Save().nodes[0].label)throw Error('Overlapping IDs did not remain independent');
    return {times,firstRevision:a.Inspect().revision,secondRevision:b.Inspect().revision};
   },batch);
   rows.push({edits:(batch+1)*256,...result,heap:await sample()});
  }
  const end=await page.evaluate(()=>{
   const {a,b,root,retired,source,exact,flows}=maturityLife;
   a.Open(source);b.Open(source);
   if(!exact(a.Save(),source)||!exact(b.Save(),source))throw Error('Original restore failed');
   b.Destroy();root.remove();flows[1]=null;maturityLife.root=null;let refused=0;
   for(const m of retired)try{m.Save();}catch(e){if(e.message.includes('destroyed'))refused++;}
   if(refused!==64||a.Save().nodes.length!==5000)throw Error('Destroy affected another mount');
   return {retired:retired.length,refused,sameNative:true};
  });
  return {rows,end,heapAfterCompanionDestroy:await sample(true)};
 }finally{await cdp.detach();}
}
