async page=>{
 const base=new URL(page.url()).origin,results=[];
 await page.setViewportSize({width:1440,height:950});
 for(const objects of [25,60,100,250,500,1000]){
  await page.goto(base+'/room/room-'+objects+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]')&&
     document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const rows=await page.evaluate(async objects=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,initial=api.Save(),rows=[];
   function slot(){
    const node=[...document.querySelectorAll('.react-flow__node')].find(node=>node.textContent.includes('Approve release'));
    return node?new DOMMatrix(getComputedStyle(node).transform).m41:null;
   }
   async function observed(x){
    for(let frame=0;frame<5&&slot()!==x;frame++)await new Promise(requestAnimationFrame);
    if(slot()!==x)throw Error('Expected position did not reach DOM: '+slot());
   }
   const originalX=slot();
   if(originalX===null)throw Error("Initial node not mounted");
   for(let repeat=0;repeat<8;repeat++){
    let start=performance.now();
    api.ReorderStep('approve','earlier',api.Inspect().revision);
    await observed(originalX-206);
    const reorder=performance.now()-start;
    const moved=api.Save();
    if(moved.nodes.length+moved.edges.length!==objects||
       moved.edges[1].target!=='approve'||!Object.is(moved.edges[0].metadata.zero,-0))
     throw Error('Invalid reorder');
    start=performance.now();
    api.Undo();
    await observed(originalX);
    const undo=performance.now()-start;
    if(JSON.stringify(api.Save())!==JSON.stringify(initial))throw Error('Undo changed the native value');
    rows.push({objects,repeat,reorder,undo});
   }
   return rows;
  },objects);
  results.push(...rows);
 }
 return results;
}
