async page=>{
 const base=new URL('.',page.url()).href,rows=[];
 for(const [name,width,blocked] of [['candidate-clear',1440,false],['candidate-r-blocked',900,true],['candidate-r-clear',390,false]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  if(width===390)await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.labels={a,flow:a.flow,prior:a.Save(),exact,revision:a.Inspect().revision};
  });
  const child=page.locator('.react-flow__node').filter({hasText:'Confirm units'});
  if(width===1440)await child.click({position:{x:22,y:18}});
  else await page.evaluate(()=>labels.a.Select([1]));
  const fit=page.getByRole('button',{name:'Fit labels',exact:true});
  if(width===1440)await fit.click();else await fit.press('Enter');
  if(blocked){
   await page.getByRole('status').filter({hasText:'Fit labels would overlap'}).waitFor();
   if(!await page.evaluate(()=>labels.a.flow===labels.flow&&labels.exact(labels.prior,labels.a.Save())&&
     labels.a.Inspect().revision===labels.revision&&labels.a.Inspect().history.undo===0))
    throw Error('Blocked fit changed the native diagram');
   await page.locator('[data-de-mount]').screenshot({path:name+'.png'});
   rows.push({name,width,refusedAtomically:true});
   continue;
  }
  await page.waitForFunction(()=>labels.a.Inspect().revision===labels.revision+1&&document.querySelector('[data-route-state=settled]'));
  const result=await page.evaluate(()=>{
   const {a,flow,prior,exact}=labels,after=a.Save(),heights=after.nodes.slice(0,3).map(n=>n.NodeParams.height);
   const expected={...prior,nodes:prior.nodes.map((n,i)=>i<3?{...n,NodeParams:{...n.NodeParams,height:heights[i]}}:n)};
   const box=text=>[...document.querySelectorAll('.react-flow__node')].find(n=>n.textContent.includes(text)).getBoundingClientRect();
   const outer=box('Analytical workflow'),inner=box('Validation lane'),child=box('Confirm units');
   if(a.flow!==flow||!exact(after,expected)||!exact(heights,[343,245,122])||
      child.bottom>inner.bottom||inner.bottom>outer.bottom)
    throw Error(JSON.stringify({heights,outer:outer.bottom,inner:inner.bottom,child:child.bottom}));
   labels.after=after;
   return {heights,gaps:[outer.bottom-inner.bottom,inner.bottom-child.bottom],signedZero:Object.is(after.nodes[2].metadata.zero,-0)};
  });
  await page.locator('[data-de-mount]').screenshot({path:name+'-'+width+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>labels.exact(labels.prior,labels.a.Save())))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>labels.exact(labels.after,labels.a.Save())))throw Error('Redo drift');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file=name+'-'+width+'.json';
  await (await download).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>labels.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>labels.a.flow===labels.flow&&labels.exact(labels.after,labels.a.Save())))throw Error('Reopen drift');
  rows.push({name,width,...result,exact:true,undoRedo:true,reopen:true});
 }
 return rows;
}
