async (page)=>{
 const base=new URL(page.url()).origin, samples=[];
 await page.setViewportSize({width:1440,height:960});
 for(const objects of [25,60,100,250,500,1000]){
  for(let repeat=0;repeat<5;repeat++){
   for(const variant of repeat%2===0?['baseline','candidate']:['candidate','baseline']){
    await page.goto(base+'/'+(variant==='candidate'?'final':variant)+'/process-'+objects+'.html');
    await page.waitForFunction(n=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===n,Math.ceil(objects/2));
    const row=await page.evaluate(async({variant,objects})=>{
     const api=document.querySelector('[data-de-mount]').diagramEngine;
     const mountMs=performance.now(),saveStart=performance.now(),first=api.Save();
     const saveMs=performance.now()-saveStart,before=performance.now();
     api.Update({target:'step-0',label:'Receive supplied observations'});
     const modelMs=performance.now()-before;
     const isPresent=()=>[...document.querySelectorAll('.react-flow__node')].some(el=>el.textContent.includes('Receive supplied observations'));
     for(let i=0;i<3&&!isPresent();i++)await new Promise(requestAnimationFrame);
     if(!isPresent())throw Error('Label did not render');
     const domMs=performance.now()-before;
     const after=api.Save();
     if(first.nodes.length+first.edges.length!==objects||after.nodes[0].label!=='Receive supplied observations'||
        !Object.is(after.nodes[0].metadata.signed_zero,-0)||after.nodes[0].metadata.ulp!==1.0000000000000002)
      throw Error('Invalid fixture or update');
     const result={mountMs,saveMs,modelMs,domMs};
     if(variant==='candidate'){
      const step=structuredClone(after.nodes[0]);
      step.id='test-review';step.label='Review supplied observations';
      step.NodeParams={...step.NodeParams,x:null,y:null};
      const start=performance.now();
      api.InsertStep('flow-1',step,'test-review-edge','in','out',api.Inspect().revision);
      const insertionMs=performance.now()-start;
      const exists=()=>[...document.querySelectorAll('.react-flow__node')].some(el=>el.textContent.includes('Review supplied observations'));
      for(let i=0;i<3&&!exists();i++)await new Promise(requestAnimationFrame);
      if(!exists())throw Error('Insertion did not render');
      const insertionDomMs=performance.now()-start,undoStart=performance.now();
      api.Undo();
      for(let i=0;i<3&&exists();i++)await new Promise(requestAnimationFrame);
      if(exists())throw Error('Undo did not remove the inserted node');
      Object.assign(result,{insertionMs,insertionDomMs,undoDomMs:performance.now()-undoStart});
     }
     return result;
    },{variant,objects});
    samples.push({objects,repeat,variant,...row});
   }
  }
 }
 return samples;
}
