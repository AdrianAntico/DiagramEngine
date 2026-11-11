
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 const apiState=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  return {doc:d,engine:api.engineId};
 });
 for(const language of ['python','r']){
  const prefix=language==='r'?'r-':'',filename=language+'-saved-component.diagram.json';
  await page.setViewportSize({width:1280,height:900});
  await page.goto(base+prefix+'component-source.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  const before=await apiState();
  await page.locator('.react-flow__node').filter({hasText:'Validation'}).first().click({position:{x:40,y:24}});
  await page.getByRole('button',{name:'Components',exact:true}).click();
  await page.getByLabel('Component name').fill('Reusable validation');
  const [download]=await Promise.all([
   page.waitForEvent('download'),page.getByRole('button',{name:'Save selection as component'}).click()
  ]);
  if(download.suggestedFilename()!=='Reusable validation.diagram.json')throw new Error('Unexpected file name');
  await download.saveAs(filename);
  if(JSON.stringify(await apiState())!==JSON.stringify(before))throw new Error('Saving component changed the source');
  await page.goto(base+prefix+'component-destination.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete]'));
  const start=await apiState();
  await page.getByRole('button',{name:'Components',exact:true}).click();
  const [initialChooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Insert component',exact:true}).click()]);
  await initialChooser.setFiles(filename);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===4);
  const after=await apiState(),d=after.doc;
  if(after.engine!==start.engine||d.title!==start.doc.title||JSON.stringify(d.nodes[0])!==JSON.stringify(start.doc.nodes[0])||
    JSON.stringify(d.ThemeParams)!==JSON.stringify(start.doc.ThemeParams)||d.edges.length!==1)
   throw new Error('Destination was replaced or source boundary leaked');
  const [edge]=d.edges;
  if(edge.source!==d.nodes[2].id||edge.target!==d.nodes[3].id||d.nodes[2].NodeParams.parent!==d.nodes[1].id||
     edge.metadata.ulp!==1.0000000000000002||1/edge.metadata.zero!==-Infinity)
   throw new Error('Component relationships or data changed');
  const pins=edge.EdgeParams.waypoints[0],root=d.nodes[1].NodeParams;
  if(Math.abs(pins[0]-root.x-200)>1e-9||Math.abs(pins[1]-root.y-75)>1e-9)throw new Error('Manual route detached from component');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if((await apiState()).doc.nodes.length!==1)throw new Error('Insert is not a single undo step');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redone=await apiState();
  if(JSON.stringify(redone.doc)!==JSON.stringify(d))throw new Error('Redo did not restore exact component');
  const canvas=page.locator('.react-flow__pane'),box=await canvas.boundingBox();
  await page.mouse.click(box.x+box.width*.78,box.y+box.height*.8,{button:'right'});
  const item=page.getByRole('menuitem',{name:'Insert component here'});
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),item.click()]);
  await chooser.setFiles(filename);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===7);
  const repeated=await apiState();
  if(new Set(repeated.doc.nodes.map(n=>n.id)).size!==7||repeated.doc.nodes[1].NodeParams.x===repeated.doc.nodes[4].NodeParams.x)
   throw new Error('Repeated insert reused identity or position');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.setViewportSize({width:390,height:850});
  await page.getByRole('button',{name:'Components',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Reusable components'});
  const button=panel.getByRole('button',{name:'Insert component',exact:true});
  const bounds=await button.boundingBox();
  if(!bounds||bounds.x<0||bounds.x+bounds.width>390||bounds.y<0||bounds.y+bounds.height>850)throw new Error('Component control clipped on narrow screen');
  await button.focus();
  await page.keyboard.press('Escape');
  if(await panel.isVisible())throw new Error('Escape did not close component panel');
  await page.getByRole('button',{name:'Components',exact:true}).click();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  if(overflow)throw new Error('Narrow component controls overflow');
  await page.locator('[data-de-mount]').screenshot({path:language+'-component-390.png'});
  results.push({language,download:download.suggestedFilename(),retainedEngine:true,typedRelations:true,exactMetadata:true,repeatedDistinct:true,undoRedo:true,narrowOverflow:overflow});
 }
 await page.evaluate(values=>console.info('COMPONENT-ACCEPTANCE '+JSON.stringify(values)),results);
 return results;
}
