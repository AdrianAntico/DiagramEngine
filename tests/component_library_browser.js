
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [language,width] of [['python',1360],['r',390]]){
  await page.setViewportSize({width,height:860});
  await page.goto(base+'workspace-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  const before=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   return {doc:api.Save(),engine:api.engineId};
  });
  await page.getByRole('button',{name:'Components',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Reusable components'});
  await dialog.getByLabel('Choose component folder').setInputFiles('library');
  await dialog.getByRole('combobox',{name:'Category',exact:true}).selectOption('Operations');
  const choice=dialog.getByRole('combobox',{name:'Component',exact:true});
  if((await choice.locator('option').count())!==2)throw new Error('Category did not filter');
  await dialog.getByLabel('Search components').fill('validation');
  if((await choice.locator('option').count())!==1)throw new Error('Search should exclude unmatched files');
  await dialog.getByRole('combobox',{name:'Category',exact:true}).selectOption('Pipelines');
  await choice.selectOption({label:'Validation pipeline (Pipelines)'});
  const preview=dialog.getByRole('img',{name:'Preview of Validation pipeline'});
  await preview.waitFor();
  if(!await preview.evaluate(img=>img.complete&&img.naturalWidth>0))throw new Error('No real SVG preview');
  const button=dialog.getByRole('button',{name:'Insert selected component'});
  await button.scrollIntoViewIfNeeded();
  const bounds=await button.boundingBox();
  if(!bounds||bounds.x<0||bounds.x+bounds.width>width||bounds.y<0||bounds.y+bounds.height>860)
   throw new Error('Library action clipped');
  const close=await dialog.getByRole('button',{name:'Close',exact:true}).boundingBox();
  if(!close||close.y<0||close.y+close.height>860)throw new Error('Library close control clipped');
  await page.locator('[data-de-mount]').screenshot({path:'component-library-checked-'+language+'.png'});
  if(width===390){await button.focus();await page.keyboard.press('Enter');}else await button.click();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===3);
  const after=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save(),e=d.edges[0];
   return {doc:d,engine:api.engineId,exactZero:Object.is(e.metadata.zero,-0)};
  });
  const d=after.doc,e=d.edges[0];
  if(after.engine!==before.engine||JSON.stringify(d.nodes[0])!==JSON.stringify(before.doc.nodes[0])||
     e.source!==d.nodes[1].id||e.target!==d.nodes[2].id||e.metadata.ulp!==1.0000000000000002||!after.exactZero)
   throw new Error('Insertion altered destination or component records');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const restored=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
  if(JSON.stringify(restored)!==JSON.stringify(before.doc))throw new Error('Undo was not atomic');
  results.push({language,width,category:true,search:true,realSVGPreview:true,keyboard:width===390,retainedEngine:true,undo:true});
 }
 return results;
}
