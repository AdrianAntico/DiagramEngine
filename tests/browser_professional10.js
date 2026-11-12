async page=>{
 const base=new URL(page.url()).origin,errors=[],results=[];
 const read=()=>page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save();
  return {revision:a.Inspect().revision,engine:a.engineId,id:d.id,
   nodes:d.nodes.map(n=>[n.id,n.NodeParams.x,n.NodeParams.shape]),
   edges:d.edges.map(e=>[e.id,e.source,e.target]),
   zero:Object.is(d.edges[0]?.metadata.zero,-0),ulp:d.edges[0]?.metadata.ulp};
 });
 const open=async(file,width)=>{
  await page.setViewportSize({width,height:850});
  await page.goto(base+'/'+file+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 };
 page.on('pageerror',error=>errors.push(error.message));
 for(const [file,width] of [['sequence',1440],['sequence-r',900]]){
  await open(file,width);
  const node=page.locator('.react-flow__node').filter({hasText:'Approve release'});
  const before=await read();
  if(width===1440){
   await node.click();
   await page.locator('[data-de-mount]').screenshot({path:'reorder-before.png'});
   await page.getByRole('button',{name:'Move step earlier',exact:true}).click();
  }else{
   await node.focus();
   await page.keyboard.press('Shift+F10');
   const menu=page.getByRole('menuitem',{name:'Move step earlier',exact:true});
   await menu.focus();
   await page.keyboard.press('Enter');
  }
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save()
      .nodes.find(n=>n.id==='approve').NodeParams.x===452);
  const after=await read();
  if(after.revision!==before.revision+1||after.engine!==before.engine||!after.zero||
     after.ulp!==1.0000000000000002||JSON.stringify(after.edges)!==
       JSON.stringify([[2,1,'1'],['2','1','approve'],['approval','approve','inspect'],['publish','inspect','publish']]))
   throw Error(JSON.stringify({before,after}));
  if(width===1440)await page.locator('[data-de-mount]').screenshot({path:'reorder-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undo=await read();
  if(JSON.stringify(undo.nodes)!==JSON.stringify(before.nodes)||JSON.stringify(undo.edges)!==JSON.stringify(before.edges))
   throw Error('Undo changed the authored sequence');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redo=await read();
  if(JSON.stringify(redo.nodes)!==JSON.stringify(after.nodes)||JSON.stringify(redo.edges)!==JSON.stringify(after.edges))
   throw Error('Redo changed the reordered sequence');
  results.push({file,width,reorder:true,undoRedo:true,precision:true});
 }
 await open('empty',1440);
 const palette=page.getByRole('button',{name:'Create document',exact:true});
 if(await palette.locator('path').count()!==1||
    await page.getByRole('button',{name:'Create database',exact:true}).locator('path').count()!==2)
  throw Error('The palette icons do not match their stencils');
 await palette.click();
 await page.locator('.react-flow__node [data-stencil=document]').waitFor({state:'attached'});
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 if((await read()).nodes.length)throw Error('Palette insertion was not undoable');
 const blank=await read(),trigger=page.getByRole('button',{name:'Start from template',exact:true});
 await trigger.click();
 const dialog=page.getByRole('dialog',{name:'Start from template',exact:true});
 await dialog.getByRole('combobox',{name:'Template',exact:true}).selectOption('pipeline');
 await dialog.getByRole('img',{name:'Prepared data pipeline',exact:true}).waitFor();
 if(JSON.stringify(await read())!==JSON.stringify(blank))throw Error('Template preview changed the document');
 await dialog.getByRole('button',{name:'Use template',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().metadata.template==='pipeline');
 const created=await read();
 const rendered=await page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
  let refused=false;
  try{api.LoadTemplate('approval');}catch(e){refused=/empty diagram/.test(e.message);}
  return {svg:svg.querySelectorAll('[data-stencil]').length,dom:document.querySelectorAll('[data-stencil]').length,
          refused,focus:document.activeElement.getAttribute('aria-label')};
 });
 if(created.id!==blank.id||created.revision!==blank.revision+1||created.engine!==blank.engine||
    rendered.dom!==3||rendered.svg!==3||!rendered.refused||rendered.focus!=='Diagram canvas')
  throw Error(JSON.stringify({blank,created,rendered}));
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 if((await read()).nodes.length!==0)throw Error('Template could not be undone');
 await open('pipeline',1440);
 await page.locator('[data-de-mount]').screenshot({path:'pipeline.png'});
 await open('approval',1440);
 await page.locator('[data-de-mount]').screenshot({path:'approval.png'});
 await open('experiment',1440);
 await page.locator('[data-de-mount]').screenshot({path:'experiment.png'});
 await open('pipeline',390);
 const phone=await page.evaluate(async()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  api.Mode('reader');
  await api.Fit();
  return {overflow:document.documentElement.scrollWidth>innerWidth,reader:document.querySelector('.de-app').dataset.mode==='reader'};
 });
 if(phone.overflow||!phone.reader||errors.length)throw Error(JSON.stringify({phone,errors}));
 await page.locator('[data-de-mount]').screenshot({path:'pipeline-phone.png'});
 results.push({template:rendered,undo:true,phone});
 return results;
}
