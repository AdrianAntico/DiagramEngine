async page => {
  const assert=(v,m)=>{if(!v)throw Error(m);};
  await page.setViewportSize({width:1280,height:900});
  await page.getByRole('textbox',{name:'Label',exact:true}).fill('Reviewed supplied observations');
  await page.getByRole('spinbutton',{name:'width',exact:true}).fill('205');
  await page.getByRole('combobox',{name:'shape',exact:true}).selectOption('ellipse');
  await page.locator('summary').filter({hasText:/^NodeStyleParams$/}).click();
  await page.getByRole('spinbutton',{name:'font_size',exact:true}).fill('16');
  await page.getByRole('button',{name:'Apply properties',exact:true}).click();
  let value=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
  assert(value.nodes.find(n=>n.id===1).label==='Reviewed supplied observations','Manual label not applied');
  assert(value.nodes.find(n=>n.id===1).NodeParams.width===205,'Width not applied');
  // Real native pointer drag, not a programmatic position patch.
  const node=page.locator('[data-de-node="1"]');const box=await node.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+60,box.y+box.height/2+40,{steps:12});await page.mouse.up();
  const after=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
  assert(after.nodes.find(n=>n.id===1).NodeParams.x!==value.nodes.find(n=>n.id===1).NodeParams.x,'Native drag did not change supplied node');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const undone=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
  assert(undone.nodes.find(n=>n.id===1).NodeParams.x===value.nodes.find(n=>n.id===1).NodeParams.x,'Undo did not restore position');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  // Persist canonical model and both readable programs through actual export controls.
  for(const [format,name] of [['json','browser-edited.json'],['python','browser-edited.py'],['r','browser-edited.R'],['svg','browser-edited.svg'],['html','browser-edited.html'],['png','browser-edited.png']]){
    await page.getByRole('combobox',{name:'Export format',exact:true}).selectOption(format);
    const event=page.waitForEvent('download');await page.getByRole('button',{name:'Export',exact:true}).click();const file=await event;await file.saveAs(name);
  }
  await page.screenshot({path:'browser-edited-desktop.png'});
  const checks=[];
  for(const width of [768,390,1280]){
    await page.setViewportSize({width,height:800});
    await page.getByRole('button',{name:'Fit',exact:true}).click();
    const c=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,nodes:document.querySelectorAll('[data-de-node]').length,engine:document.querySelector('[data-de-mount]').diagramEngine.engineId}));
    assert(c.scroll<=width,'Horizontal overflow at '+width);checks.push(c);await page.screenshot({path:'browser-editor-'+width+'.png'});
  }
  assert(checks.every(c=>c.engine===checks[0].engine),'Instance replaced during resize');
  console.log(JSON.stringify({manualEditing:true,nativeDrag:true,undoRedo:true,exports:6,responsive:checks}));
}
