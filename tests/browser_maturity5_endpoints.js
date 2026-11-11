async page=>{
 const result=[];
 const cdp=await page.context().newCDPSession(page);
 try{
  for(const host of ['python','r'])for(const mode of ['reader','author'])for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:850});
   await page.goto(new URL('/native-'+host+'/'+mode+'.html',page.url()).href);
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
   await page.evaluate(()=>{
    const api=document.querySelector('[data-de-mount]').diagramEngine;
    window.endpointTest={api,flow:api.flow,before:api.Save(),trusted:[]};
    for(const name of ['pointerdown','keydown'])document.addEventListener(name,event=>{
     if(event.isTrusted&&event.target.closest('.de-explorer-endpoints'))
      endpointTest.trusted.push(event.pointerType||event.key);
    },true);
   });
   await page.getByRole('button',{name:'Fit',exact:true}).click();
   await page.locator('.de-reader-content > summary').click();
   await page.getByRole('searchbox',{name:'Find diagram content'}).fill('Declared verification');
   const endpoints=page.locator('.de-explorer-endpoints');
   const read=[];
   for(const [role,id] of [['Source',1],['Target','1']]){
    const control=endpoints.getByRole('button',{name:new RegExp('^'+role+':')});
    if(width===390){
     await control.scrollIntoViewIfNeeded();
     const p=await control.boundingBox(),x=p.x+p.width/2,y=p.y+p.height/2;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else await control.press('Enter');
    await page.waitForFunction(({id,requireFocus})=>{
     const {api}=endpointTest,chosen=api.Inspect().selection.nodes;
     const target=[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify(id));
     return chosen.length===1&&Object.is(chosen[0],id)&&api.flow.getViewport().zoom>=.9&&target?.getBoundingClientRect().width>120&&(!requireFocus||target.closest(".react-flow__node")===document.activeElement);
    },{id,requireFocus:width!==390});
    read.push(await page.evaluate(id=>{
     const {api}=endpointTest;
     const node=[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify(id));
     const box=node.getBoundingClientRect(),canvas=document.querySelector('.de-canvas').getBoundingClientRect();
     return {zoom:api.flow.getViewport().zoom,focused:node.closest('.react-flow__node')===document.activeElement,
      inCanvas:box.left>=canvas.left&&box.right<=canvas.right&&box.top>=canvas.top&&box.bottom<=canvas.bottom};
    },id));
   }
   const state=await page.evaluate(()=>{
    const {api,flow,before,trusted}=endpointTest,after=api.Save();
    const exact=(a,b)=>Object.is(a,b)||(a&&b&&typeof a==='object'&&typeof b==='object'&&
      Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
    return {trusted,sameFlow:api.flow===flow,native:exact(before.nodes,after.nodes)&&exact(before.edges,after.edges)&&exact(before.metadata,after.metadata),
     reader:api.Inspect().mode!=='reader'||exact(before,after),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   const input=width===390?'touch':'Enter';
   if(!state.sameFlow||!state.native||!state.reader||state.overflow||state.trusted.filter(x=>x===input).length!==2||
    read.some(r=>!r.inCanvas||(width!==390&&!r.focused)))throw Error(JSON.stringify({host,mode,width,read,state}));
   if(mode==='reader'&&width===390)await page.screenshot({path:host+'-endpoint-phone.png'});
   result.push({host,mode,width,read,state});
  }
  return result;
 }finally{await cdp.detach();}
}
