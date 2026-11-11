
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 const saved=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
 const pins=async()=>(await saved()).edges[0].EdgeParams.waypoints;
 for(const language of ['python','r'])for(const mode of ['straight','orthogonal','curve']){
  await page.setViewportSize({width:1440,height:960});
  await page.goto(base+language+'-'+mode+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]')&&document.querySelector('.react-flow__edge-path'));
  const edge=page.locator('.react-flow__edge-path').first();
  const screen=async fraction=>edge.evaluate((path,f)=>{
   const p=path.getPointAtLength(path.getTotalLength()*f).matrixTransform(path.getScreenCTM());
   return {x:p.x,y:p.y};
  },fraction);
  const initial=await edge.getAttribute('d'),initialPins=await pins();
  for(const [x,y] of initialPins)if(!initial.includes(x+','+y))throw new Error('Missing path anchor '+[x,y]+' '+initial);
  const at=await screen(.19);
  await page.mouse.click(at.x,at.y);
  const handle=page.getByRole('button',{name:'Waypoint 1',exact:true});
  await handle.waitFor({state:'visible',timeout:4000});
  const rect=await handle.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width/2+43,rect.y+rect.height/2+30,{steps:6});
  const preview=await edge.getAttribute('d');
  if(preview===initial||(await pins())[0][0]!==245)throw new Error('Drag preview/commit distinction failed');
  await page.mouse.up();
  const moved=await pins();
  if(moved[0][0]===245||moved[0][0]%8||moved[0][1]%8||moved[1][0]!==390)throw new Error('Snapped drag '+JSON.stringify(moved));
  await handle.press('ArrowUp');
  const keyboard=await pins();
  if(keyboard[0][0]!==moved[0][0]||keyboard[0][1]!==moved[0][1]-8)throw new Error('Keyboard move');
  await handle.press('Delete');
  if((await pins()).length!==1)throw new Error('Delete removed wrong item');
  const undo=page.getByRole('button',{name:'Undo',exact:true});
  await undo.click();
  if(JSON.stringify(await pins())!==JSON.stringify(keyboard))throw new Error('Undo deletion');
  const addAt=await screen(.67);
  await page.mouse.click(addAt.x,addAt.y,{button:'right'});
  await page.getByRole('menuitem',{name:'Add waypoint here',exact:true}).click({timeout:4000});
  if((await pins()).length!==3)throw new Error('Pointer add');
  await undo.click();
  if(JSON.stringify(await pins())!==JSON.stringify(keyboard))throw new Error('Undo addition');
  const svg=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Export('svg'));
  if(!svg.includes(keyboard[0].join(','))||!svg.includes('marker-start=')||!svg.includes('marker-end='))throw new Error('SVG geometry/markers');
  const edited=await saved(),serialized=JSON.stringify(edited);
  await undo.click();
  if(JSON.stringify(await pins())===JSON.stringify(keyboard))throw new Error('Open test needs distinct current state');
  await page.getByLabel('Open diagram file').setInputFiles({name:'edited-waypoints.json',mimeType:'application/json',buffer:Buffer.from(serialized,'utf8')});
  await page.waitForFunction(expected=>JSON.stringify(document.querySelector('[data-de-mount]').diagramEngine.Save().edges[0].EdgeParams.waypoints)===expected,JSON.stringify(keyboard));
  await page.locator('[data-de-mount]').screenshot({path:'connector-'+language+'-'+mode+'.png'});
  results.push({language,mode,initial,preview,moved,keyboard,svg:true,version:(await saved()).version});
 }
 return results;
}
