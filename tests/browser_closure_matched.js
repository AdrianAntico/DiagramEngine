async page=>{
 const base=new URL('.',page.url()).href,results=[];
 await page.setViewportSize({width:1440,height:950});
 const cdp=await page.context().newCDPSession(page);
 try{
  for(const objects of [25,250,1000])for(let run=0;run<2;run++)for(const variant of run?['candidate','baseline']:['baseline','candidate']){
   await page.goto(base+variant+'/move-'+objects+'.html');
   await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]')&&
     document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
   await page.evaluate(async()=>{
    const api=document.querySelector('[data-de-mount]').diagramEngine;
    await api.flow.setViewport({x:0,y:0,zoom:.75});
    await new Promise(requestAnimationFrame);
   });
   const heapBefore=(await cdp.send('Runtime.getHeapUsage')).usedSize;
   const rows=await page.evaluate(async objects=>{
    const api=document.querySelector('[data-de-mount]').diagramEngine,initial=api.Save(),rows=[];
    const position=()=>{
     const node=[...document.querySelectorAll('.react-flow__node')].find(n=>n.textContent.includes('Review details'));
     return node?new DOMMatrix(getComputedStyle(node).transform).m42:null;
    };
    const first=position();
    if(first===null)throw Error('Review node not mounted');
    async function observed(target){
     for(let i=0;i<5&&position()!==target;i++)await new Promise(requestAnimationFrame);
     if(position()!==target)throw Error('Expected node position did not reach DOM: '+position());
    }
    for(let repeat=0;repeat<16;repeat++){
     let start=performance.now();
     api.MoveStep('review','flow-3',api.Inspect().revision);
     await observed(first+254);
     const move=performance.now()-start;
     const d=api.Save();
     if(d.nodes.length+d.edges.length!==objects||d.edges[2].target!=='review'||
        !Object.is(d.nodes[3].metadata.zero,-0))throw Error('Invalid transfer');
     start=performance.now();
     api.Undo();
     await observed(first);
     const undo=performance.now()-start;
     if(JSON.stringify(api.Save())!==JSON.stringify(initial))throw Error('Undo failed');
     rows.push({objects,repeat,move,undo});
    }
    return rows;
   },objects);
   const heapAfter=(await cdp.send('Runtime.getHeapUsage')).usedSize;
   results.push({variant,run,objects,heapBefore,heapAfter,rows});
  }
  return results;
 }finally{await cdp.detach();}
}
