async page=>{
 const base=new URL('/',page.url());
 const cases=[
  ['py','executive-process'],['r','cross-functional-bpmn'],['py','software-architecture'],
  ['r','database-erd'],['py','class-uml'],['r','organization'],
  ['py','scientific-relationships'],['r','strategy-map']
 ];
 const rows=[];
 for(const [host,example] of cases){
  await page.setViewportSize({width:1280,height:900});
  const mode=example==='database-erd'?'':'-reader';
  await page.goto(new URL(host+'/'+example+mode+'.html',base).href);
  const ready=await page.waitForFunction(()=>Boolean(document.querySelector('[data-de-mount]')?.diagramEngine?.flow));
  await ready.dispose();
  const before=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect());
  const opened=page.waitForEvent('popup');
  await page.getByRole('button',{name:'Print / PDF',exact:true}).click();
  const preview=await opened;
  try{
   await preview.setViewportSize({width:1280,height:950});
   await preview.locator('main svg').waitFor();
   const result=await preview.evaluate(()=>{
    const svg=document.querySelector('main svg'),sheet=document.querySelector('main');
    const {width,height}=sheet.getBoundingClientRect();
    return {title:document.querySelector('h1').textContent,
      nodes:svg.querySelectorAll('[data-node-id]').length,edges:svg.querySelectorAll('[data-edge-id]').length,
      metadata:svg.querySelectorAll('metadata').length,opener:window.opener===null,width,height};
   });
   if(result.metadata||!result.opener||result.nodes!==before.document.nodes.length||
      result.edges!==before.document.edges.length||result.title!==before.document.title)throw Error('Print scope differs from source');
   await preview.locator('main').screenshot({path:'gallery-'+example+'.png'});
   if(example==='database-erd'){
    await preview.getByLabel('Paper size').selectOption('Letter');
    await preview.getByLabel('Orientation').selectOption('Portrait');
    await preview.pdf({path:'database-erd-letter.pdf',preferCSSPageSize:true,printBackground:true});
    await preview.setViewportSize({width:390,height:800});
    await preview.screenshot({path:'print-preview-390.png'});
    const overflow=await preview.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    if(overflow)throw Error('Phone print preview overflows');
   }
   if(example==='cross-functional-bpmn'){
    await preview.pdf({path:'cross-functional-a4.pdf',preferCSSPageSize:true,printBackground:true});
   }
   const after=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect());
   if(JSON.stringify(after)!==JSON.stringify(before))throw Error('Print changed the editor');
   rows.push({host,example,...result,mode:before.mode});
  }finally{await preview.close();}
 }
 return rows;
}
