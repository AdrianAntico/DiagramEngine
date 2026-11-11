async page=>{
 const rows=[];
 for(const width of [1440,768,390]){
  await page.setViewportSize({width,height:800});
  await page.goto(new URL('/final/keyboard.html',page.url()).href);
  const first=page.locator('.react-flow__node').filter({hasText:'Prepared source'});
  const second=page.locator('.react-flow__node').filter({hasText:'Supplied review'});
  const menu=page.getByRole('menu',{name:'Diagram context actions'});
  await first.click();
  await second.focus();
  await page.keyboard.press('Shift+F10');
  await menu.waitFor();
  await page.keyboard.press('Escape');
  if(!await second.evaluate(el=>el===document.activeElement))throw Error('Focus was not restored to the target');
  await first.click();
  await second.focus();
  await page.keyboard.press('Shift+F10');
  await menu.getByRole('menuitem',{name:'Edit label',exact:true}).click();
  const dialog=page.getByRole('dialog').getByRole('textbox');
  if(await dialog.inputValue()!=='Supplied review')throw Error('Edited wrong object');
  await dialog.fill('Keyboard-reviewed target');
  await dialog.press('Control+Enter');
  await page.locator('.react-flow__node').filter({hasText:'Keyboard-reviewed target'}).waitFor();
  const exact=await page.evaluate(()=>{
   const doc=document.querySelector('[data-de-mount]').diagramEngine.Save();
   return doc.nodes[0].id===1&&doc.nodes[0].label==='Prepared source'&&
    Object.is(doc.nodes[0].metadata.zero,-0)&&doc.nodes[0].metadata.ulp===1.0000000000000002&&
    doc.nodes[1].id==='1'&&doc.nodes[1].label==='Keyboard-reviewed target'&&doc.edges[0].source===1&&doc.edges[0].target==='1';
  });
  if(!exact)throw Error('Changed a companion or a typed identity');
  await page.screenshot({path:'keyboard9-'+width+'.png'});
  rows.push({width,focusRestored:true,focusedNodeEdited:true,exactCompanions:true});
 }
 return rows;
}
