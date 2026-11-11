async page=>{
 const rows=[],folder=page.url().includes('/report-control/')?'report-control':'report-final',negative=folder==='report-final';
 for(const language of ['python','r']){
  let step='navigation';
  const errors=[],onError=error=>errors.push(error.message);
  page.on('pageerror',onError);
  try{
   await page.setViewportSize({width:1440,height:1100});
   const url=new URL('/'+folder+'/'+language+'/index.html',page.url()).href;
   await page.goto(url);
   const roots=page.locator('[data-de-mount]');
   if(await roots.count()!==2)throw Error('Expected two host roots');
   for(let i=0;i<2;i++){
    step='deferred mount '+i;
    await roots.nth(i).scrollIntoViewIfNeeded();
    await page.waitForFunction(index=>!!document.querySelectorAll('[data-de-mount]')[index]?.diagramEngine?.flow,i,{timeout:12000});
   }
   step='native change and capture';
   const state=await page.evaluate(async negative=>{
    const [a,b]=[...document.querySelectorAll('[data-de-mount]')].map(root=>root.diagramEngine);
    const first=a.Save(),second=b.Save(),aFlow=a.flow,bFlow=b.flow;
    a.Mode('reader');b.Mode('reader');
    a.Update({target:'method',label:'Closure report caption'});
    ReportIntelligence.theme('dark');
    const snapshot=ReportIntelligence.capture();
    a.Update({target:'method',label:'Temporary change'});
    ReportIntelligence.restore(snapshot);
    const restored=a.Save(),companion=b.Save();
    const exactValue=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
     Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exactValue(x[k],y[k])));
    const supplied=restored.nodes.find(node=>node.id==='supplied').metadata;
    const exact=exactValue(first.metadata,restored.metadata)&&exactValue(second,companion)&&
     Object.is(supplied.zero,negative?-0:0)&&supplied.ulp===1.0000000000000002;
    if(!exact||a.engineId===b.engineId||a.flow!==aFlow||b.flow!==bFlow||
       restored.nodes.find(n=>n.id==='method').label!=='Closure report caption')throw Error('Host edit changed the wrong state');
    await a.Fit(['method']);
    return {exact,sameDocumentId:first.id===second.id,independent:true,sameFlows:true,restoredLabel:true};
   },negative);
   step='visible target';
   await roots.first().scrollIntoViewIfNeeded();
   await roots.first().locator('[data-de-node]').filter({hasText:'Closure report caption'}).waitFor({timeout:10000});
   step='native print';
   await page.emulateMedia({media:'print'});
   const print=await page.evaluate(async()=>{
    await ReportIntelligence.preparePrint();
    const svgs=[...document.querySelectorAll('.ri-diagram-print svg')];
    const ids=svgs.flatMap(svg=>[...svg.querySelectorAll('[id]')].map(el=>el.id));
    if(svgs.length!==2||new Set(ids).size!==ids.length)throw Error('Scoped print SVG invariant');
    let refs=0;
    for(const svg of svgs)for(const el of svg.querySelectorAll('*'))for(const attr of el.attributes)
     for(const match of attr.value.matchAll(/url\(#([^)]*)\)/g)){
      if(document.getElementById(match[1])?.closest('svg')!==svg)throw Error('Cross-diagram print reference');
      refs++;
     }
    return {nativeSVGs:svgs.length,uniqueIds:true,scopedReferences:refs};
   });
   await page.emulateMedia({media:'screen'});
   step='phone';
   await page.setViewportSize({width:390,height:800});
   await page.waitForFunction(()=>[...document.querySelectorAll('.de-canvas')].every(canvas=>canvas.clientWidth>0&&canvas.clientWidth<390));
   const fitted=await page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const roots=[...document.querySelectorAll('[data-de-mount]')];
    for(const root of roots)await root.diagramEngine.Fit();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return roots.map(root=>{
     const canvas=root.querySelector('.de-canvas').getBoundingClientRect();
     const nodes=[...root.querySelectorAll('[data-de-node]')].map(node=>node.getBoundingClientRect());
     return {width:canvas.width,viewport:root.diagramEngine.flow.getViewport(),nodes:nodes.length,
      horizontalFit:nodes.length===3&&nodes.every(r=>r.left>=canvas.left-1&&r.right<=canvas.right+1)};
    });
   });
   if(fitted.some(row=>!row.horizontalFit))throw Error('Phone Fit clipped a native node: '+JSON.stringify(fitted));
   await page.screenshot({path:'ri52-'+language+'-phone-fit.png',fullPage:true});
   const phoneNoOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   if(!phoneNoOverflow||errors.length)throw Error('Host error or horizontal page overflow '+JSON.stringify(errors));
   step='destroy and fresh remount';
   const destroyed=await page.evaluate(()=>{
    const [first,second]=document.querySelectorAll('[data-de-mount]'),a=first.diagramEngine,b=second.diagramEngine;
    a.Destroy();
    let refused=false;
    try{a.Save();}catch(error){refused=error.message.includes('destroyed');}
    return refused&&!first.diagramEngine&&!first.childNodes.length&&second.diagramEngine===b;
   });
   if(!destroyed)throw Error('Host teardown disturbed another diagram');
   await page.goto(url);
   await roots.first().scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
   const reopened=await page.evaluate(negative=>{
    const d=document.querySelector('[data-de-mount]').diagramEngine.Save();
    const supplied=d.nodes.find(n=>n.id==='supplied').metadata;
    return d.nodes.find(n=>n.id==='method').label==='Review: Declared'&&Object.is(supplied.zero,negative?-0:0)&&
     supplied.ulp===1.0000000000000002;
   },negative);
   if(!reopened)throw Error('Fresh host did not reopen the exact archived source');
   rows.push({language,state,print,phoneNoOverflow,fitted,destroyed,reopened});
  }catch(error){
   await page.emulateMedia({media:'screen'});
   const diagnostics=await page.evaluate(()=>[...document.querySelectorAll('[data-de-mount]')].map(root=>({
    mounted:!!root.diagramEngine,mode:root.diagramEngine?.Inspect().mode,label:root.textContent?.slice(0,120),
    rect:[root.getBoundingClientRect().top,root.getBoundingClientRect().height]
   })));
   rows.push({language,step,error:error.message,errors,diagnostics});
  }finally{page.off('pageerror',onError);}
 }
 return rows;
}
