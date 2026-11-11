async page=>{
 const rows=[],directory=new URL('.',page.url()),host=directory.pathname.includes('/final-r/')?'r':'python';
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:800});
  await page.goto(new URL('keyboard.html',directory).href);
  const review=page.locator('.react-flow__node').filter({hasText:'Supplied review'});
  const named=page.getByRole('group',{name:'Supplied review',exact:true}).filter({has:page.locator('[data-de-node]')});
  if(await named.count()!==1)throw Error('Focused node has no native accessible name');
  const edgeName=await page.locator('.react-flow__edge').first().ariaSnapshot();
  if(!edgeName.includes('Supplied relationship')||edgeName.includes('Edge from n-'))throw Error('Connection name exposed renderer identifiers');
  const dialog=page.getByRole('dialog',{name:'Edit node label'});
  const input=dialog.getByRole('textbox');
  const open=async()=>{
   await review.focus();
   await page.keyboard.press('Shift+F10');
   await page.keyboard.press('Enter');
   await input.waitFor();
   if(!await input.evaluate(el=>el===document.activeElement))throw Error('Missing initial dialog focus');
  };
  await open();
  await page.keyboard.press('Shift+Tab');
  if(!await dialog.getByRole('button',{name:'Save label'}).evaluate(el=>el===document.activeElement))throw Error('Reverse Tab escaped dialog');
  await page.keyboard.press('Tab');
  if(!await input.evaluate(el=>el===document.activeElement))throw Error('Tab escaped dialog');
  await page.keyboard.press('Escape');
  await review.evaluate(el=>new Promise((resolve,reject)=>requestAnimationFrame(()=>{
   if(el===document.activeElement)resolve();
   else reject(Error('Focus missing after cancel'));
  })));
  await open();
  await input.fill('Edited by keyboard');
  await page.screenshot({path:'keyboard-dialog-'+host+'-'+width+'.png'});
  await input.press('Control+Enter');
  const edited=page.locator('.react-flow__node').filter({hasText:'Edited by keyboard'});
  await edited.waitFor();
  if(await page.getByRole('group',{name:'Edited by keyboard',exact:true}).filter({has:page.locator('[data-de-node]')}).count()!==1)throw Error('Accessible name did not update');
  await page.waitForFunction(()=>document.activeElement?.textContent.includes('Edited by keyboard'));
  const exact=await page.evaluate(()=>{
   const d=document.querySelector('[data-de-mount]').diagramEngine.Save();
   return d.nodes[0].id===1&&d.nodes[0].label==='Prepared source'&&d.nodes[1].id==='1'&&
    d.nodes[1].label==='Edited by keyboard'&&d.edges[0].source===1&&d.edges[0].target==='1'&&
    Object.is(d.nodes[0].metadata.zero,-0)&&d.nodes[0].metadata.ulp===1.0000000000000002;
  });
  if(!exact)throw Error('Native records changed');
  rows.push({host,width,tabContained:true,focusAfterCancel:true,focusAfterSave:true,exact:true});
 }
 return rows;
}
