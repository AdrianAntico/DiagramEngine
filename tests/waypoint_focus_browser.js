
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [language,width] of [['python',1440],['r',390]]){
  await page.setViewportSize({width,height:860});
  await page.goto(base+'single-pin-'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const canvasEdge=page.locator('.react-flow__edge').first();
  await canvasEdge.focus();
  await page.keyboard.press('Enter');
  const selected=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect());
  if(!selected.selection.edges.length)await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Select([],['route']));
  const waypoint=page.getByRole('button',{name:'Waypoint 1',exact:true});
  await waypoint.focus();
  await page.keyboard.press('Delete');
  await page.waitForFunction(()=>document.activeElement.classList.contains('react-flow__edge'));
  const cdp=await page.context().newCDPSession(page);
  const tree=await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const focus=tree.nodes.find(node=>node.role?.value==='group'&&node.properties?.some(prop=>prop.name==='focused'&&prop.value.value===true));
  if(focus?.name?.value!=='Supplied handoff')throw new Error('Focused edge missing accessible name');
  await page.keyboard.press('Shift+F10');
  const add=page.getByRole('menuitem',{name:'Add waypoint here',exact:true});
  await add.focus();
  await page.keyboard.press('Enter');
  await waypoint.waitFor();
  const state=await page.evaluate(()=>{
   const e=document.querySelector('[data-de-mount]').diagramEngine.Save().edges[0];
   return {source:e.source,target:e.target,source_port:e.EdgeParams.source_port,target_port:e.EdgeParams.target_port,waypoints:e.EdgeParams.waypoints};
  });
  if(state.source!==1||state.target!=='1'||state.source_port!=='out'||state.target_port!=='in'||state.waypoints.length!==1)
   throw new Error('Keyboard recreation changed attachments');
  await page.locator('[data-de-mount]').screenshot({path:'keyboard-waypoints-'+language+'.png'});
  results.push({language,width,focusedAccessibleName:focus.name.value,keyboardContextRecreated:true,typedAttachments:true});
 }
 return results;
}
