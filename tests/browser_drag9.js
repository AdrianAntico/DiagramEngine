async page=>{
 const rows=[];
 for(const build of ['baseline','candidate']){
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/'+build+'/5000-2.html',page.url()).href);
  await page.bringToFront();
  const node=page.locator('[data-de-node]').filter({hasText:'Supplied 0'}).first();
  await node.waitFor();
  await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,flow=a.flow,before=a.Save();
   window.dragTrial={a,flow,before,gaps:[],running:true};
   let last=null;
   const frame=now=>{if(!dragTrial.running)return;if(last!==null)dragTrial.gaps.push(now-last);last=now;requestAnimationFrame(frame);};
   requestAnimationFrame(frame);
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   if(document.visibilityState!=='visible')throw Error('Drag page not visible');
  });
  const box=await node.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+64,y+38,{steps:8});
  await page.mouse.up();
  const result=await page.evaluate(async()=>{
   const t=window.dragTrial,a=t.a,before=t.before;
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   t.running=false;
   const after=a.Save();
   const target=after.nodes.find(n=>n.id==='n0');
   if(target.NodeParams.x===before.nodes[0].NodeParams.x||target.NodeParams.y===before.nodes[0].NodeParams.y)throw Error('Drag did not reach the native model');
   if(a.flow!==t.flow||JSON.stringify(after.edges)!==JSON.stringify(before.edges)||
      JSON.stringify(after.nodes.slice(1))!==JSON.stringify(before.nodes.slice(1))||
      JSON.stringify(target.metadata)!==JSON.stringify(before.nodes[0].metadata))throw Error('Drag changed companion records');
   a.Undo();
   if(JSON.stringify(a.Save().nodes)!==JSON.stringify(before.nodes))throw Error('Drag undo failed');
   return {frameSamples:t.gaps,maxFrameGapMs:Math.max(...t.gaps),moved:true,undo:true,sameFlow:true,exactCompanions:true};
  });
  await node.click();
  await node.locator('..').focus();
  await page.keyboard.press('ArrowRight');
  const keyboard=await page.evaluate(()=>{
   const {a,before}=window.dragTrial,after=a.Save();
   return after.nodes[0].NodeParams.x>before.nodes[0].NodeParams.x&&JSON.stringify(after.nodes.slice(1))===JSON.stringify(before.nodes.slice(1));
  });
  if(!keyboard)throw Error('Keyboard move did not affect only the selected node');
  rows.push({build,...result,keyboardMove:true});
 }
 return rows;
}
