async page=>{
 const rows=[];
 for(const variant of ['baseline','qualified']){
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/'+variant+'/5000-2.html',page.url()).href);
  await page.bringToFront();
  const node=page.locator('[data-de-node]').filter({hasText:'Supplied 0'}).first();
  await node.waitFor();
  await page.waitForFunction(()=>document.querySelector('.de-app').dataset.routeState!=='preparing');
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   window.drag92={a,flow:a.flow,before:a.Save()};
  });
  const samples=[];
  for(let i=-2;i<12;i++){
   const box=await node.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2,sign=i%2===0?1:-1;
   await page.mouse.move(x,y);
   await page.evaluate(()=>{
    window.drag92.timing=new Promise(resolve=>{
     window.addEventListener('mouseup',()=>{
      const start=performance.now(),app=document.querySelector('.de-app');
      const obs=new MutationObserver(()=>{
       if(app.querySelector('.de-hint').textContent==='Obstacle routes settle after the move')return;
       obs.disconnect();
       const dom=performance.now()-start;
       requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({dom,twoFrames:performance.now()-start})));
      });
      obs.observe(app,{subtree:true,characterData:true,childList:true,attributes:true});
     },{once:true,capture:true});
    });
   });
   await page.mouse.down();
   await page.mouse.move(x+sign*52,y+sign*38,{steps:6});
   await page.getByText('Obstacle routes settle after the move',{exact:true}).waitFor();
   await page.mouse.up();
   const result=await page.evaluate(()=>Promise.race([drag92.timing,new Promise((_,reject)=>setTimeout(()=>reject(Error('Mouseup settlement observation timed out')),5000))]));
   if(i>=0)samples.push(result);
  }
  const exact=await page.evaluate(()=>{
   const {a,flow,before}=window.drag92,after=a.Save();
   return a.flow===flow&&JSON.stringify(before.nodes.slice(1))===JSON.stringify(after.nodes.slice(1))&&JSON.stringify(before.edges)===JSON.stringify(after.edges)&&JSON.stringify(before.nodes[0].metadata)===JSON.stringify(after.nodes[0].metadata)&&a.Inspect().history.undo>=12;
  });
  if(!exact)throw Error('Drag altered companion data or lost its undo transaction');
  const p95=k=>samples.map(r=>r[k]).sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
  rows.push({variant,samples,p95DOM:p95('dom'),p95TwoFrames:p95('twoFrames'),exact});
 }
 return rows;
}
