async page=>{
 const mode=new URL(page.url()).searchParams.get('mode'),rows=[];
 const base=new URL('.',page.url()).href;
 const sizes=mode==='long'?[1000]:mode==='tail'?[1000,1000]:[25,60,100,250,500,1000];
 await page.setViewportSize({width:1440,height:940});
 await page.bringToFront();
 const cdp=await page.context().newCDPSession(page);
 const heap=async()=>{
  await cdp.send('HeapProfiler.collectGarbage');
  return (await cdp.send('Runtime.getHeapUsage')).usedSize;
 };
 try{
  for(const [i,objects] of sizes.entries()){
   const order=mode==='long'?['parent','candidate']:i%2?['candidate','parent','parent','candidate']:['parent','candidate','candidate','parent'];
   for(const [batch,source] of order.entries()){
    await page.goto(base+'pages/'+source+'-'+objects+'.html');
    await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
    await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.flow.setViewport({x:10,y:10,zoom:.54}));
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-de-node]')].some(e=>e.dataset.deNode===JSON.stringify('section')));
    const memoryBefore=await heap();
    const samples=await page.evaluate(async({objects,source,repeats})=>{
     const api=document.querySelector('[data-de-mount]').diagramEngine,flow=api.flow,before=api.Save();
     const equal=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
      Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k])));
     const locate=id=>[...document.querySelectorAll('[data-de-node]')].find(el=>el.dataset.deNode===JSON.stringify(id));
     const width=()=>locate('anchor')?.getBoundingClientRect().width;
     const originalWidth=width(),anchor=before.nodes.find(n=>n.id==='anchor');
     const samples=[];
     if(before.nodes.length+before.edges.length!==objects||!originalWidth)throw Error('Unexpected fixture or camera');
     window.sessionProof={api,flow,before,equal};
     const observe=async(predicate)=>{
      for(let i=0;i<20;i++){
       if(document.querySelector('[data-route-state=settled]')&&predicate())return;
       await new Promise(requestAnimationFrame);
      }
      throw Error('The physical node or route state did not settle');
     };
     for(let repeat=-2;repeat<repeats;repeat++){
      let at=performance.now();
      api.Update({target:'anchor',NodeParams:{...anchor.NodeParams,width:anchor.NodeParams.width+24}});
      await observe(()=>width()>originalWidth+5);
      const resize=performance.now()-at,modified=api.Save();
      if(!equal(modified,{...before,nodes:before.nodes.map(n=>n.id==='anchor'?
       {...n,NodeParams:{...n.NodeParams,width:n.NodeParams.width+24}}:n)}))throw Error('Resize changed other data');
      at=performance.now();
      api.Undo();
      await observe(()=>Math.abs(width()-originalWidth)<1);
      const resizeUndo=performance.now()-at;
      if(!equal(before,api.Save()))throw Error('Resize Undo lost data');
      at=performance.now();
      const fragment=api.Copy(['section']);
      api.Paste(fragment,{x:96,y:220});
      const selected=api.Inspect().selection.nodes;
      await observe(()=>selected.some(id=>locate(id)));
      const paste=performance.now()-at,added=api.Save();
      if(added.nodes.length!==before.nodes.length+4||added.edges.length!==before.edges.length+1||
       !equal({...added,nodes:added.nodes.slice(0,before.nodes.length),edges:added.edges.slice(0,before.edges.length)},before))
       throw Error('Pasted section damaged an unrelated record');
      const copied=added.edges.at(-1);
      if(!Object.is(copied.metadata.signed,-0)||copied.metadata.ulp!==1.0000000000000002||
         copied.EdgeParams.waypoints.length!==2)throw Error('Pasted connector lost supplied values');
      at=performance.now();
      api.Undo();
      await observe(()=>selected.every(id=>!locate(id)));
      const pasteUndo=performance.now()-at;
      if(!equal(before,api.Save())||flow!==api.flow)throw Error('Paste Undo or engine drift');
      at=performance.now();
      const svg=api.Export('svg');
      const svgMs=performance.now()-at;
      const xml=new DOMParser().parseFromString(svg,'image/svg+xml');
      if(xml.querySelectorAll('[data-node-id]').length!==before.nodes.length||
         !equal(JSON.parse(xml.querySelector('metadata').textContent),before)||
         (source==='candidate'&&xml.querySelectorAll('path[data-edge-id]').length!==before.edges.length))
       throw Error('SVG lost its records or scoped component identities');
      if(repeat>=0)samples.push({repeat,resize,resizeUndo,paste,pasteUndo,svgMs,svgBytes:new Blob([svg]).size});
     }
     return samples;
    },{objects,source,repeats:mode==='long'?128:16});
    const memoryAfter=await heap();
    let started=Date.now();
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save',exact:true}).click();
    const filename=source+'-'+objects+'-'+batch+(mode?'-'+mode+'-'+i:'')+'-session.json';
    await (await download).saveAs(filename);
    const saveWall=Date.now()-started;
    started=Date.now();
    await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(filename);
    await page.waitForFunction(()=>sessionProof.api.Inspect().history.undo===0&&sessionProof.api.Inspect().history.redo===0);
    const openWall=Date.now()-started;
    if(!await page.evaluate(()=>sessionProof.flow===sessionProof.api.flow&&sessionProof.equal(sessionProof.before,sessionProof.api.Save())))
     throw Error('Downloaded file reopened a different document or engine');
    rows.push({objects,source,batch,memoryBefore,memoryAfter,saveWall,openWall,samples});
   }
  }
  return rows;
 }finally{await cdp.detach();}
}
