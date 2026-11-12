async page=>{
 const base=new URL('.',page.url()).href,rows=[];
 for(const [source,width,height] of [['parent-paper',390,520],['candidate-paper',390,520],
  ['candidate-ink-r',820,750],['candidate-paper',1440,940]]){
  await page.setViewportSize({width,height});
  await page.goto(base+source+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  const palette=page.getByRole('navigation',{name:'Shape palette'});
  const search=palette.getByRole('searchbox',{name:'Find a shape'});
  const cloud=palette.getByRole('button',{name:'Create cloud',exact:true});
  const visibleGap=async()=>await cloud.evaluate(el=>{
   const bar=el.closest('nav').getBoundingClientRect(),card=el.getBoundingClientRect();
   return Math.max(0,card.right-bar.right);
  });
  const initialGap=await visibleGap();
  if(source.startsWith('parent')){
   if(await search.count()!==0||initialGap<200)throw Error('The narrow predecessor did not reproduce the buried shape');
   await page.locator('[data-de-mount]').screenshot({path:'predecessor-phone.png'});
   await cloud.click();
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===2);
   rows.push({source,width,initialGap,existingScrollPathWorks:true});
   continue;
  }
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const equal=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k])));
   window.paletteProof={a,flow:a.flow,before:a.Save(),equal};
  });
  const old=await page.evaluate(()=>paletteProof.a.Inspect().revision);
  await search.fill('no matching stencil');
  await palette.getByText('No matching shapes',{exact:true}).waitFor({state:'visible'});
  await search.press('Enter');
  await search.press('Escape');
  if(await search.inputValue()!==''||await page.evaluate(()=>paletteProof.a.Inspect().revision)!==old)
   throw Error('An empty search edited the document');
  await search.fill('MANUAL');
  if(await palette.getByRole('button').count()!==2)throw Error('Manual stencil search did not retain both choices');
  await search.press('Enter');
  if(await page.evaluate(()=>paletteProof.a.Inspect().revision)!==old)throw Error('An ambiguous search created a shape');
  await search.press('Tab');
  if(!await palette.getByRole('button',{name:'Create manual-input',exact:true}).evaluate(e=>e===document.activeElement))
   throw Error('Filtered shape is not keyboard reachable');
  await search.fill('cLoUD');
  if(await palette.getByRole('button').count()!==1||await visibleGap()>0)
   throw Error('The requested stencil is outside the narrow view');
  if(await palette.getByRole('status').innerText()!=='Matching shapes: 1')
   throw Error('Search result count is absent');
  await page.locator('[data-de-mount]').screenshot({path:source+'-'+width+'-search.png'});
  if(width===390){
   const session=await page.context().newCDPSession(page);
   try{
    await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    const {x,y,width,height}=await cloud.boundingBox();
    await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
    await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }finally{await session.detach();}
  }else if(width===1440){
   const canvas=page.getByRole('region',{name:'Diagram canvas'}),box=await canvas.boundingBox();
   await cloud.dragTo(canvas,{targetPosition:{x:Math.round(box.width*.5),y:Math.round(box.height*.45)}});
  }else await search.press('Enter');
  await page.waitForFunction(()=>paletteProof.a.Save().nodes.length===2);
  await page.locator('[data-stencil=cloud]').waitFor({state:'visible'});
  const state=await page.evaluate(()=>{
   const {a,before,flow,equal}=paletteProof,d=a.Save(),added=d.nodes[1];
   if(a.flow!==flow||added.NodeParams.shape!=='cloud'||!equal({...d,nodes:d.nodes.slice(0,1)},before)||
      !Object.is(d.nodes[0].metadata.zero,-0)||d.nodes[0].metadata.ulp!==1.0000000000000002)
    throw Error('Shape insertion changed a supplied record or engine');
   paletteProof.saved=d;
   return {shape:added.NodeParams.shape,revision:a.Inspect().revision,signedZero:true};
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Undo').click();
  if(!await page.evaluate(()=>paletteProof.equal(paletteProof.a.Save(),paletteProof.before)))throw Error('Undo drift');
  await button('Redo').click();
  if(!await page.evaluate(()=>paletteProof.equal(paletteProof.a.Save(),paletteProof.saved)))throw Error('Redo drift');
  const download=page.waitForEvent('download');
  await button('Save').click();
  const file=source+'-'+width+'-created.json';
  await (await download).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>paletteProof.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>paletteProof.a.flow===paletteProof.flow&&paletteProof.equal(paletteProof.a.Save(),paletteProof.saved)))
   throw Error('Shape file drift');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  if(overflow)throw Error('Horizontal page overflow');
  rows.push({source,width,initialGap,...state,filterReachedShape:true,emptyAndAmbiguousSafe:true,reopenExact:true,overflow});
 }
 await page.goto(base+'candidate-paper-reader.html');
 await page.waitForFunction(()=>document.querySelector('[data-mode=reader][data-canvas-state=complete]'));
 if(await page.getByRole('navigation',{name:'Shape palette'}).count()!==0)
  throw Error('Reader displays an authoring control');
 return {rows,readerStillReadOnly:true};
}
