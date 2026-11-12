async page => {
 const assert=(value,message)=>{if(!value)throw Error(message);};
 await page.setViewportSize({width:1280,height:900});
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine,doc=api.Save();doc.nodes=[];doc.edges=[];doc.EditorParams={...doc.EditorParams,inspector:true,toolbar:true,palette:true,editable:true};api.Open(doc);api.Mode('author');});
 const regions='header.de-header button, nav.de-tools button, .de-context button';
 const read=()=>page.locator(regions).evaluateAll(elements=>elements.filter(element=>{const details=element.closest('details');return !details||details.open;}).map(element=>({
  text:(element.childNodes.length?Array.from(element.childNodes).filter(node=>node.nodeType===3).map(node=>node.textContent).join(''):element.textContent).replace(/\s+/g,' ').trim(),
  label:element.getAttribute('aria-label'),
  disabled:element.disabled,
  ariaDisabled:element.getAttribute('aria-disabled'),
  pressed:element.getAttribute('aria-pressed')
 })));
 const namesOf=async()=>{
  const session=await page.context().newCDPSession(page);
  await session.send('Accessibility.enable');
  const tree=await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return tree.nodes.filter(node=>node.role?.value==='button').map(node=>node.name?.value||'');
 };
 const expectNamed=async(where)=>{
  const buttons=await read();
  assert(buttons.length>0,'No buttons in '+where);
  for(const button of buttons){
   assert(button.label,'Missing aria-label on '+button.text+' in '+where);
   assert(button.ariaDisabled===(button.disabled?'true':'false'),'aria-disabled does not match disabled for '+button.label);
  }
  const accessible=await namesOf();
  for(const button of buttons)assert(accessible.includes(button.label),'Chromium accessibility tree did not name '+button.label);
  return buttons;
 };
 const blank=await expectNamed('author toolbar');
 assert(blank.some(button=>button.label==='Start from template'),'Start from template was not named');
 assert(blank.some(button=>button.label==='Properties'&&button.pressed==='true'),'Properties toggle was not pressed while the inspector is open');
 await page.getByRole('button',{name:'Add node',exact:true}).click();
 await page.getByRole('button',{name:'Add node',exact:true}).click();
 await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;api.Select(api.Save().nodes.map(node=>node.id));});
 const summary=page.locator('nav.de-tools summary');
 await summary.focus();
 await page.keyboard.press('Shift+Tab');
 await page.keyboard.press('Tab');
 assert(await page.evaluate(()=>document.activeElement?.tagName==='SUMMARY'),'Tab did not return to Align & layers');
 await page.keyboard.press('Enter');
 assert(await page.evaluate(()=>document.querySelector('.de-tool-details').open===true),'Enter did not open Align & layers');
 await page.keyboard.press('Tab');
 const order=[];
 for(let step=0;step<12;step++){
  order.push(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')));
  if(step<11)await page.keyboard.press('Tab');
 }
 assert(JSON.stringify(order)===JSON.stringify(['Check connector routes','Arrange around selection','Align left','Align right','Align top','Align bottom','Center horizontally','Center vertically','Distribute horizontally','Distribute vertically','Bring selection to front','Send selection to back']),'Align & layers focus order was '+order.join(' | '));
 const openButtons=await expectNamed('open align menu');
 assert(openButtons.some(button=>button.text==='Front'&&button.label==='Bring selection to front'),'Front was not named Bring selection to front');
 assert(openButtons.some(button=>button.text==='Back'&&button.label==='Send selection to back'),'Back was not named Send selection to back');
 await page.keyboard.press('Escape');
 assert(await page.evaluate(()=>document.activeElement?.tagName==='SUMMARY'&&document.querySelector('.de-tool-details').open===false),'Escape did not close the menu and return focus to the summary');
 await summary.focus();
 await page.keyboard.press('Space');
 assert(await page.evaluate(()=>document.querySelector('.de-tool-details').open===true),'Space did not open Align & layers');
 await page.keyboard.press('Escape');
 await summary.focus();
 await page.keyboard.press('Enter');
 await page.keyboard.press('Tab');
 await page.keyboard.press('Enter');
 assert(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')==='Check connector routes'),'Activating Check connector routes left focus');
 await page.getByRole('button',{name:'Add connection',exact:true}).click();
 await page.getByLabel('Connection source',{exact:true}).selectOption({index:0});
 await page.getByLabel('Connection target',{exact:true}).selectOption({index:1});
 await page.getByRole('button',{name:'Create connection',exact:true}).click();
 await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;api.Select([],[api.Save().edges[0].id]);});
 const inserted=await expectNamed('selected connection');
 assert(inserted.some(button=>button.label==='Insert step'),'Insert step was not named');
 assert(inserted.some(button=>button.label==='Insert step and make room'),'Insert step and make room was not named');
 await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;api.Select([api.Save().nodes[0].id]);});
 const removed=await expectNamed('selected step');
 for(const label of ['Remove step and reconnect','Move to another connection','Move step earlier','Move step later','Edit label'])
  assert(removed.some(button=>button.label===label),label+' was not named');
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Mode('reader'));
 const reader=await expectNamed('reader header');
 assert(reader.some(button=>button.label==='Fit')&&reader.some(button=>button.label==='Home'),'Reader Fit and Home were not named');
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Mode('author'));
 return {automated:true,buttons:blank.length,alignOrder:order,reader:reader.map(button=>button.label),selection:removed.map(button=>button.label)};
}
