async page=>{
 const rows=[];
 await page.setViewportSize({width:1440,height:1000});
 for(const variant of ['baseline','final']){
  await page.goto(new URL('/'+variant+'/5000-2.html',page.url()).href);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===5000);
  const cdp=await page.context().newCDPSession(page);
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   window.session94={a,flow:a.flow,before:a.Save()};
  });
  const selected=page.locator('[data-de-node]').filter({hasText:/^(Supplied 0|Session label [0-9]+)$/});
  const measure=async phase=>{
   await cdp.send('HeapProfiler.collectGarbage');
   const {usedSize}=await cdp.send('Runtime.getHeapUsage');
   const state=await page.evaluate(()=>{
    const {a,flow,before}=session94,after=a.Save();
    const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
    if(a.flow!==flow||!exact(after.edges,before.edges)||!exact(after.nodes.slice(1),before.nodes.slice(1))||!exact(after.nodes[0].metadata,before.nodes[0].metadata))throw Error('Retained data drift');
    return {revision:a.Inspect().revision,history:a.Inspect().history,label:after.nodes[0].label};
   });
   return {phase,usedSize,...state};
  };
  const samples=[await measure('start')];
  const save=async name=>{
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:'Save',exact:true}).click();
   await (await download).saveAs(name);
  };
  for(let batch=0;batch<5;batch++){
   for(let i=0;i<30;i++){
    await selected.dblclick();
    const field=page.getByRole('dialog').getByRole('textbox');
    await field.fill('Session label '+(batch*30+i));
    await field.press('Control+Enter');
    await selected.waitFor();
    if(i%3===0){
     const box=await selected.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
     const direction=(i/3)%2===0?1:-1;
     await page.mouse.move(x,y);
     await page.mouse.down();
     await page.mouse.move(x+direction*28,y+direction*24,{steps:4});
     await page.mouse.up();
    }
   }
   const box=await selected.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await page.mouse.wheel(0,-80);
   await page.waitForTimeout(250);
   await page.mouse.wheel(0,80);
   await page.waitForTimeout(250);
   await page.getByRole('button',{name:'Undo',exact:true}).click();
   await page.getByRole('button',{name:'Redo',exact:true}).click();
   await save('closure-session-'+variant+'-'+(batch+1)+'.json');
   samples.push(await measure('batch '+(batch+1)));
  }
  for(const batch of [2,4,5]){
   await page.locator('input[type=file]').setInputFiles('closure-session-'+variant+'-'+batch+'.json');
   await page.waitForFunction(label=>session94.a.Inspect().history.undo===0&&session94.a.Inspect().document.nodes[0].label===label,'Session label '+(batch*30-1));
  }
  samples.push(await measure('reopen'));
  if(samples[5].history.undo!==64||samples.at(-1).label!=='Session label 149')throw Error('History bound or reopen fidelity');
  await cdp.detach();
  rows.push({variant,samples});
 }
 return rows;
}
