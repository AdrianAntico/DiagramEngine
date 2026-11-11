async page=>{
 const rows=[];
 for(const language of ['python','r']){
  let step='navigation';
  const errors=[],onError=error=>errors.push(error.message);
  page.on('pageerror',onError);
  try{
   await page.setViewportSize({width:1440,height:1100});
   await page.goto('http://127.0.0.1:58579/ri52-closed-'+language+'/index.html');
   const roots=page.locator('[data-de-mount]');
   if(await roots.count()!==2)throw Error('Expected two host roots');
   for(let i=0;i<2;i++){
    step='deferred mount '+i;
    await roots.nth(i).scrollIntoViewIfNeeded();
    await page.waitForFunction(index=>!!document.querySelectorAll('[data-de-mount]')[index]?.diagramEngine?.flow,i,{timeout:12000});
   }
   step='native change and capture';
   const state=await page.evaluate(async()=>{
    const [a,b]=[...document.querySelectorAll('[data-de-mount]')].map(root=>root.diagramEngine);
    const first=a.Save(),second=b.Save(),aFlow=a.flow,bFlow=b.flow;
    a.Mode('reader');b.Mode('reader');
    a.Update({target:'method',label:'Closure report caption'});
    ReportIntelligence.theme('dark');
    const snapshot=ReportIntelligence.capture();
    a.Update({target:'method',label:'Temporary change'});
    ReportIntelligence.restore(snapshot);
    const restored=a.Save(),companion=b.Save();
    const exact=JSON.stringify(first.metadata)===JSON.stringify(restored.metadata)&&
     JSON.stringify(second)===JSON.stringify(companion);
    if(!exact||a.engineId===b.engineId||a.flow!==aFlow||b.flow!==bFlow||
       restored.nodes.find(n=>n.id==='method').label!=='Closure report caption')throw Error('Host edit changed the wrong state');
    await a.Fit(['method']);
    return {exact,sameDocumentId:first.id===second.id,independent:true,sameFlows:true,restoredLabel:true};
   });
   step='visible target';
   await roots.first().scrollIntoViewIfNeeded();
   await page.locator('#first-card [data-de-node]').filter({hasText:'Closure report caption'}).waitFor({timeout:10000});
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
   await page.screenshot({path:'closed-ri52-'+language+'-phone.png',fullPage:true});
   const phoneNoOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   if(!phoneNoOverflow||errors.length)throw Error('Host error or horizontal page overflow '+JSON.stringify(errors));
   rows.push({language,state,print,phoneNoOverflow});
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
