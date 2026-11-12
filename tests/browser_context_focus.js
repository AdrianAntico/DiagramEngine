async page=>{
 const before=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
 const node=page.getByRole('group',{name:'Source signal',exact:true});
 const menu=page.getByRole('menu',{name:'Diagram context actions'});
 const canvas=page.getByRole('region',{name:'Diagram canvas'});
 const focused=locator=>locator.evaluate(el=>el===document.activeElement);
 const choose=async(key,name)=>{
  await node.focus();
  await page.keyboard.press('Shift+F10');
  await menu.waitFor();
  if(key)await page.keyboard.press(key);
  const item=menu.getByRole('menuitem',{name,exact:true});
  if(!await focused(item))throw Error('Unexpected menu focus for '+name);
  await page.keyboard.press('Enter');
  await menu.waitFor({state:'hidden'});
 };
 await choose('ArrowDown','Copy selection');
 if(!await focused(node))throw Error('Copy lost the original node focus');
 await choose(null,'Edit label');
 const dialog=page.getByRole('dialog',{name:'Edit node label'});
 await dialog.waitFor();
 if(!await focused(dialog.getByRole('textbox')))throw Error('Dialog lost its initial focus');
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden'});
 if(!await focused(node))throw Error('Cancel lost the original node focus');
 await choose('End','Delete selection');
 await node.waitFor({state:'detached'});
 if(!await focused(canvas))throw Error('Delete did not return to the canvas');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await node.waitFor();
 const after=await page.evaluate(()=>{
  const value=document.querySelector('[data-de-mount]').diagramEngine.Save();
  return {value,negativeZero:Object.is(value.nodes[0].metadata.zero,-0)};
 });
 if(JSON.stringify(before)!==JSON.stringify(after.value)||!after.negativeZero)throw Error('Undo lost the supplied state');
 return {copyFocus:true,dialogFocus:true,cancelFocus:true,deleteCanvasFocus:true,exactUndo:true};
}
