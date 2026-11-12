
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width,method] of [['python',1440,'pointer'],['r',900,'pointer'],
  ['python',1440,'keyboard'],['r',900,'keyboard']]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'candidate-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled] .react-flow__edge-path'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.groupDrag={a,before:a.Save(),flow:a.flow,exact,revision:a.Inspect().revision};
  });
  const group=page.locator('.react-flow__node').filter({hasText:'Review section'});
  if(method==='pointer'){
   const box=await group.boundingBox(),x=box.x+20,y=box.y+15;
   await page.mouse.move(x,y);
   await page.mouse.down();
   await page.mouse.move(x+40,y,{steps:5});
   await page.mouse.up();
  }else{
   await group.focus();
   await page.keyboard.press('Space');
   await page.keyboard.press('ArrowRight');
  }
  await page.waitForFunction(()=>groupDrag.a.Inspect().revision===groupDrag.revision+1);
  const result=await page.evaluate(()=>{
   const state=groupDrag,{a,before,flow,exact,revision}=state,after=a.Save();
   const prior=before.nodes.find(n=>n.id==='subset').NodeParams;
   const current=after.nodes.find(n=>n.id==='subset').NodeParams;
   const dx=current.x-prior.x,dy=current.y-prior.y;
   const pins=before.edges[0].EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y]);
   const expected={...before,
    nodes:before.nodes.map(n=>n.id==='subset'?{...n,NodeParams:{...n.NodeParams,x:current.x,y:current.y}}:n),
    edges:[{...before.edges[0],EdgeParams:{...before.edges[0].EdgeParams,waypoints:pins}},before.edges[1]]};
   if(!dx||!exact(after,expected)||a.flow!==flow||a.Inspect().revision!==revision+1)
    throw Error(JSON.stringify({dx,dy,pins,actual:after.edges[0].EdgeParams.waypoints,revision:a.Inspect().revision}));
   state.after=after;
   return {dx,dy,pins,zero:Object.is(after.edges[0].metadata.zero,-0),ulp:after.edges[0].metadata.ulp};
  });
  await page.waitForFunction(pin=>[...document.querySelectorAll('.react-flow__edge-path')].some(e=>
    e.getAttribute('d').includes(pin[0]+','+pin[1])),result.pins[0]);
  await page.locator('[data-de-mount]').screenshot({path:(method==='pointer'?'dragged-':'keyboard-')+host+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>groupDrag.exact(groupDrag.a.Save(),groupDrag.before)))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>groupDrag.exact(groupDrag.a.Save(),groupDrag.after)))throw Error('Redo drift');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file=(method==='pointer'?'dragged-':'keyboard-')+host+'.json';
  await (await download).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>groupDrag.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>groupDrag.a.flow===groupDrag.flow&&groupDrag.exact(groupDrag.a.Save(),groupDrag.after)))
   throw Error('Reopened route drift');
  results.push({host,width,method,result,undoRedo:true,reopen:true});
 }
 return results;
}
