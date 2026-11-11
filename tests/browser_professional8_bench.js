async page=>{
 const base=new URL(page.url()).origin, rows=[];
 await page.setViewportSize({width:1440,height:950});
 for(const objects of [25,60,100,250,500,1000]){
  await page.goto(base+'/final/process-'+objects+'.html');
  await page.waitForFunction(n=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===n,Math.ceil(objects/2));
  const samples=await page.evaluate(async objects=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine, results=[];
   const initial=api.Save();
   const dom=id=>[...document.querySelectorAll('[data-de-node]')].some(node=>node.dataset.deNode===JSON.stringify(id));
   async function until(check){
    for(let i=0;i<4&&!check();i++)await new Promise(requestAnimationFrame);
    if(!check())throw Error('DOM edit not observed');
   }
   for(let i=0;i<5;i++){
    const id='measure-step-'+i;
    const step=structuredClone(initial.nodes[0]);
    step.id=id;
    step.label='Review supplied observations';
    step.NodeParams={...step.NodeParams,x:null,y:null};
    let started=performance.now();
    api.InsertStep('flow-1',step,'measure-edge-'+i,'in','out',api.Inspect().revision);
    await until(()=>dom(id));
    const insert=performance.now()-started;
    started=performance.now();
    api.RemoveStep(id,api.Inspect().revision);
    await until(()=>!dom(id));
    const remove=performance.now()-started;
    started=performance.now();
    const saved=api.Save();
    const save=performance.now()-started;
    const first=saved.edges.find(e=>e.id==='flow-1');
    if(saved.nodes.length+saved.edges.length!==objects||first.target!=='step-1'||
       !Object.is(saved.nodes[0].metadata.signed_zero,-0)||saved.nodes[0].metadata.ulp!==1.0000000000000002)
     throw Error('Process integrity changed');
    started=performance.now();
    api.Open(initial);
    await until(()=>dom('step-1'));
    const reopen=performance.now()-started;
    results.push({objects,i,insert,remove,save,reopen});
   }
   return results;
  },objects);
  rows.push(...samples);
 }
 return rows;
}
