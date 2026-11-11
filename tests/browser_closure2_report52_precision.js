async page=>{
 const rows=[];
 for(const host of ['python','r']){
  await page.goto(new URL('/report-final/'+host+'/index.html',page.url()).href);
  const root=page.locator('[data-de-mount]').first();
  await root.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  rows.push(await root.evaluate((root,host)=>{
   const text=root.nextElementSibling.textContent,native=JSON.parse(text);
   const precision=doc=>{
    const m=doc.nodes.find(n=>n.id==='supplied').metadata;
    return {negativeZero:Object.is(m.zero,-0),ulp:m.ulp};
   };
   const blank=document.createElement('div');
   document.body.append(blank);
   const a=DiagramEngineRuntime.mount(blank,text);
   const direct=precision(a.Save());
   a.Destroy();blank.remove();
   const mounted=root.diagramEngine,initial=precision(mounted.Save());
   mounted.Open(native);
   const nativeOpen=precision(mounted.Save());
   const capture=precision(ReportIntelligence.capture().states['first-card'].document);
   ReportIntelligence.theme('dark');
   const afterHostTheme=precision(mounted.Save());
   if(!direct.negativeZero||!nativeOpen.negativeZero||initial.negativeZero||capture.negativeZero||afterHostTheme.negativeZero||
     [direct,initial,nativeOpen,capture,afterHostTheme].some(r=>r.ulp!==1.0000000000000002))
    throw Error('Unexpected host or standalone numeric behavior');
   return {host,originalPayload:precision(native),direct,initial,nativeOpen,capture,afterHostTheme};
  },host));
 }
 return rows;
}
