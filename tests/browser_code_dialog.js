async page=>{
 const root=new URL('.',page.url()).href,results=[];
 for(const [host,width,height] of [['python',1440,900],['r',768,650],['r',390,500]]){
  await page.setViewportSize({width,height});
  await page.goto(root+'code-'+host+'.html');
  await page.getByLabel('Export format').selectOption(host);
  const trigger=page.getByRole('button',{name:'View code',exact:true});
  await trigger.press('Enter');
  const dialog=page.getByRole('dialog',{name:'Readable code'});
  const field=dialog.getByRole('textbox',{name:'Generated code'});
  if(!await field.evaluate(el=>document.activeElement===el&&el.readOnly&&el.closest('dialog').matches(':modal')))
   throw Error('Generated code did not receive modal focus');
  const client=await page.context().newCDPSession(page);
  const tree=(await client.send('Accessibility.getFullAXTree')).nodes;
  await client.detach();
  if(!tree.some(n=>!n.ignored&&n.role?.value==='textbox'&&n.name?.value==='Generated code')||
     tree.some(n=>!n.ignored&&n.role?.value==='button'&&n.name?.value==='Add node'))
   throw Error('Incorrect modal accessibility tree');
  await page.keyboard.press('Tab');
  const download=dialog.getByRole('button',{name:'Download code'});
  if(!await download.evaluate(el=>document.activeElement===el))throw Error('Download not keyboard reachable');
  const body=await field.inputValue();
  if(!body.includes('Intake')||!body.includes('Review'))throw Error('Generated code lost labels');
  const [file]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Enter')]);
  await file.saveAs('generated-'+host+'-'+width+(host==='r'?'.R':'.py'));
  const footprint=await dialog.boundingBox();
  if(!footprint||footprint.x<0||footprint.y<0||footprint.x+footprint.width>width||footprint.y+footprint.height>height)
   throw Error('Code dialog clipped outside viewport');
  await page.screenshot({path:'code-dialog-'+host+'-'+width+'.png'});
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  if(!await trigger.evaluate(el=>document.activeElement===el))throw Error('Focus did not return to View code');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button',{name:'Close code'}).press('Enter');
  await dialog.waitFor({state:'hidden'});
  if(!await trigger.evaluate(el=>document.activeElement===el))throw Error('Close button did not restore focus');
  results.push({host,width,height,footprint,focusRestored:true,download:true});
 }
 return results;
}