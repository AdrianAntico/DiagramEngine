async page=>{
 const root=new URL('/',page.url()).href,results=[];
 const read=()=>page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;return {d:api.Save(),selection:api.Inspect().selection};});
 for(const [host,width] of [['python',1440],['r',390]]){
  await page.setViewportSize({width,height:850});
  await page.goto(root+'candidate/a11y/a11y-'+host+'.html');
  await page.getByRole('region',{name:'Diagram canvas'}).press('Home');
  if(width===390)await page.getByRole('button',{name:'Properties',exact:true}).press('Enter');
  const edge=page.getByRole('group',{name:'Connection from node source to node check',exact:true});
  await edge.focus();
  await page.keyboard.press('Space');
  const inspector=page.getByRole('complementary',{name:'Diagram inspector'});
  await inspector.getByText('Connection properties',{exact:true}).waitFor({timeout:5000});
  const before=await read();
  if(before.selection.edges[0]!=='e1')throw Error('Wrong connection selected');
  await inspector.getByRole('combobox',{name:'target',exact:true}).press('End');
  const port=inspector.getByRole('combobox',{name:'target port',exact:true});
  const apply=inspector.getByRole('button',{name:'Apply properties',exact:true});
  if(await port.inputValue()!=='@choose'||!await apply.isDisabled())throw Error('Changed attachment was not gated');
  if(JSON.stringify((await read()).d)!==JSON.stringify(before.d))throw Error('Changing the draft changed native state');
  await inspector.getByRole('status').getByText(/Choose a port/).waitFor();
  await port.press('End');
  if(await port.inputValue()!=='in'||await apply.isDisabled())throw Error('New port selection did not resolve draft');
  await apply.press('Enter');
  const attached=await read();
  const changed=attached.d.edges[0];
  if(changed.id!=='e1'||changed.source!=='source'||changed.target!=='report'||changed.EdgeParams.target_port!=='in')throw Error('Wrong endpoint attached');
  if(JSON.stringify(attached.d.edges[1])!==JSON.stringify(before.d.edges[1]))throw Error('Sibling edge changed');
  await inspector.getByRole('button',{name:'Add waypoint',exact:true}).press('Enter');
  const withWaypoint=await read();
  if(withWaypoint.d.edges[0].EdgeParams.waypoints.length!==1)throw Error('Waypoint was not added');
  const waypoint=page.getByRole('button',{name:'Waypoint 1',exact:true});
  await waypoint.press('Shift+ArrowRight');
  const moved=await read();
  if(JSON.stringify(moved.d.edges[0].EdgeParams.waypoints)===JSON.stringify(withWaypoint.d.edges[0].EdgeParams.waypoints))throw Error('Arrow key did not move waypoint');
  await page.getByRole('button',{name:'Undo',exact:true}).press('Enter');
  if(JSON.stringify((await read()).d)!==JSON.stringify(withWaypoint.d))throw Error('Undo lost the attachment or waypoint');
  await page.getByRole('button',{name:'Redo',exact:true}).press('Enter');
  if(JSON.stringify((await read()).d)!==JSON.stringify(moved.d))throw Error('Redo lost the attachment or waypoint');
  await page.screenshot({path:'./candidate/endpoint-'+host+'-'+width+'.png'});
  results.push({host,width,keyboardSelection:true,portGate:true,waypoint:true,undoRedo:true});
 }
 return results;
}
