async page=>{
 const cdp=await page.context().newCDPSession(page);
 const begin=async()=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/final/dense.html',page.url()).href);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
 };
 try{
  await begin();
  const target=await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,app=document.querySelector('.de-app');
   window.fitWitness={a,during:[],trusted:false};
   document.addEventListener('pointerdown',event=>{
    if(app.dataset.fitState==='drawing'&&event.isTrusted)fitWitness.trusted=true;
   },{capture:true});
   document.addEventListener('diagramengine:selection',event=>{
    if(app.dataset.fitState==='drawing')fitWitness.during.push(...event.detail.nodes);
   });
   fitWitness.promise=a.Fit();
   const limit=performance.now()+8000;
   while(performance.now()<limit){
    if(app.dataset.fitState==='drawing'&&a.flow.getViewport().zoom===.15){
     for(const node of document.querySelectorAll('[data-de-node]')){
      const r=node.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      if(document.elementFromPoint(x,y)?.closest('[data-de-node]')===node)return {x,y,id:JSON.parse(node.dataset.deNode)};
     }
    }
    await new Promise(requestAnimationFrame);
   }
   throw Error('No physically visible destination node during draw');
  });
  await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:target.x,y:target.y,button:'left',clickCount:1});
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:target.x,y:target.y,button:'left',clickCount:1});
  const selected=await page.evaluate(async id=>{
   const w=fitWitness,result=await w.promise,selection=w.a.Inspect().selection.nodes;
   if(!result||!w.trusted||!selection.includes(id)||!w.during.includes(id))
    throw Error('Destination selection timing: '+JSON.stringify({result,selection,during:w.during,trusted:w.trusted}));
   return true;
  },target.id);
  await begin();
  const cancelled=await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,app=document.querySelector('.de-app');
   const before=a.Save(),promise=a.Fit(),limit=performance.now()+8000;
   while(app.dataset.fitState!=='drawing'||a.flow.getViewport().zoom!==.15){
    if(performance.now()>limit)throw Error('No destination draw to cancel');
    await new Promise(requestAnimationFrame);
   }
   a.Update({target:'n0',label:'Superseding edit during draw'});
   const value=await promise,after=a.Save();
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const paths=document.querySelectorAll('.react-flow__edge-path').length;
   if(value!==false||app.dataset.fitState!=='ready'||paths<1000||
      after.nodes[0].label!=='Superseding edit during draw'||!Object.is(after.nodes[0].metadata.zero,-0)||
      JSON.stringify(after.edges)!==JSON.stringify(before.edges))throw Error('Superseded draw left hidden edges or changed native records');
   return {paths,modelExact:true};
  });
  return {selected,cancelled};
 }finally{await cdp.detach();}
}
