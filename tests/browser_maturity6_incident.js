async page=>{
 const rows=[];
 const cdp=await page.context().newCDPSession(page);
 try{
  for(const host of ['python','r'])for(const width of [1440,768,390]){
   await page.setViewportSize({width,height:850});
   await page.goto(new URL('/native-'+host+'/reader.html',page.url()).href);
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
   await page.evaluate(()=>{
    const api=document.querySelector('[data-de-mount]').diagramEngine;
    window.incidentWitness={api,flow:api.flow,before:api.Save(),touches:0};
    document.addEventListener('pointerdown',event=>{
     if(event.isTrusted&&event.pointerType==='touch'&&event.target.closest('.de-incident-connections'))incidentWitness.touches++;
    },true);
   });
   await page.locator('.de-reader-content > summary').press('Enter');
   const search=page.getByRole('searchbox',{name:'Find diagram content'});
   await search.fill('Measured input');
   const links=page.locator('.de-incident-connections');
   if(await links.locator('li').count())throw Error('Closed connection list mounted records eagerly');
   await links.locator('summary').press('Enter');
   await links.getByText('Outgoing',{exact:true}).waitFor();
   const peer=links.getByRole('button',{name:/^Node: Reviewed output/});
   if(width===390){
    await peer.scrollIntoViewIfNeeded();
    const b=await peer.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else await peer.press('Enter');
   await page.waitForFunction(width=>{
    const {api}=incidentWitness,selected=api.Inspect().selection.nodes;
    const node=[...document.querySelectorAll('[data-de-node]')].find(el=>el.dataset.deNode===JSON.stringify('1'));
    return selected.length===1&&selected[0]==='1'&&node?.getBoundingClientRect().width>120&&
     (width===390||document.activeElement===node.closest('.react-flow__node'));
   },width);
   if(width===390)await page.screenshot({path:host+'-declared-connections-phone.png'});
   await search.fill('Reviewed output');
   const reverse=page.locator('.de-incident-connections');
   await reverse.locator('summary').press('Enter');
   await reverse.getByText('Incoming',{exact:true}).waitFor();
   const state=await page.evaluate(()=>{
    const {api,flow,before,touches}=incidentWitness,after=api.Save();
    return {sameFlow:api.flow===flow,touches,exact:JSON.stringify(after)===JSON.stringify(before),
     signedZero:Object.is(after.nodes[0].metadata.zero,-0),ulp:after.nodes[0].metadata.ulp,
     overflow:document.documentElement.scrollWidth>innerWidth};
   });
   if(!state.sameFlow||!state.exact||!state.signedZero||state.ulp!==1.0000000000000002||state.overflow||(width===390&&state.touches!==1))
    throw Error(JSON.stringify({host,width,state}));
   rows.push({host,width,...state});
  }
  return rows;
 }finally{await cdp.detach();}
}
