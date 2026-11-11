async page=>{
 const base=new URL(page.url()).origin,results=[];
 await page.setViewportSize({width:1440,height:950});
 for(const objects of [25,60,100,250,500,1000]){
  await page.goto(base+'/room/room-'+objects+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]')&&
     document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const rows=await page.evaluate(async objects=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,initial=api.Save(),rows=[];
   const inserted=()=>[...document.querySelectorAll('[data-de-node]')]
      .some(el=>el.dataset.deNode===JSON.stringify('bench-step'));
   async function observed(test){
    for(let frame=0;frame<4&&!test();frame++)await new Promise(requestAnimationFrame);
    if(!test())throw Error('Expected change did not reach DOM');
   }
   for(let repeat=0;repeat<8;repeat++){
    const step=structuredClone(initial.nodes[1]);
    step.id='bench-step';
    step.NodeParams={...step.NodeParams,x:null,y:null,parent:null};
    let start=performance.now();
    api.InsertStep(2,step,'bench-edge','in','out',api.Inspect().revision,true);
    await observed(inserted);
    const insertion=performance.now()-start;
    start=performance.now();
    api.ReplaceShape('1','diamond',api.Inspect().revision);
    await observed(()=>!!document.querySelector('.de-shape-diamond'));
    const replacement=performance.now()-start;
    const d=api.Save();
    if(d.nodes.length+d.edges.length!==objects+2||d.nodes[2].NodeParams.x!==440||
       d.nodes[2].NodeParams.shape!=='diamond'||d.nodes[5].NodeParams.x!==1240||
       !Object.is(d.edges[0].metadata.zero,-0))throw Error('Invalid room edit');
    api.Undo();
    api.Undo();
    await observed(()=>!inserted());
    const restored=api.Save();
    if(JSON.stringify(restored)!==JSON.stringify(initial))throw Error('Undo did not restore fixture');
    rows.push({objects,repeat,insertion,replacement});
   }
   return rows;
  },objects);
  results.push(...rows);
 }
 return results;
}
