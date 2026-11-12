
async page=>{
 const origin=new URL('.',page.url()).href,results=[];
 const state=()=>page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  return {d:a.Save(),revision:a.Inspect().revision,id:a.engineId,focused:document.activeElement?.className};
 });
 const center=async locator=>{const box=await locator.boundingBox();return {x:box.x+box.width/2,y:box.y+box.height/2};};
 await page.setViewportSize({width:1440,height:900});
 await page.goto(origin+'candidate-python.html');
 await page.waitForFunction(()=>document.querySelector('[data-stencil=cloud]'));
 const cloud=page.locator('.react-flow__node').filter({hasText:'Cloud boundary'});
 const outside=await center(page.getByRole('button',{name:'Add node',exact:true}));
 const before=await state();
 await cloud.dblclick();
 const label=page.getByRole('dialog',{name:'Edit node label',exact:true});
 const field=label.getByRole('textbox',{name:'Direct label',exact:true});
 await field.fill('Cloud gateway');
 await page.mouse.click(outside.x,outside.y);
 const draft=await state();
 if(draft.revision!==before.revision||draft.d.nodes.length!==4)throw Error('Background edit entered the modal');
 if(!await label.evaluate(el=>el.matches(':modal')&&el.contains(document.activeElement)))
  throw Error('Label dialog lost modality or focus');
 const cdp=await page.context().newCDPSession(page);
 const tree=(await cdp.send('Accessibility.getFullAXTree')).nodes;
 await cdp.detach();
 if(!tree.some(n=>!n.ignored&&n.role.value==='dialog'&&n.name.value==='Edit node label')||
    tree.some(n=>!n.ignored&&n.role.value==='button'&&n.name.value==='Add node'))
  throw Error('Modal accessibility tree exposed background controls');
 await label.screenshot({path:'label-modal-desktop.png'});
 await field.press('Control+Enter');
 await label.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.classList.contains('react-flow__node'));
 const saved=await state();
 if(saved.revision!==before.revision+1||saved.d.nodes[2].label!=='Cloud gateway'||saved.d.nodes.length!==4||
    saved.id!==before.id||JSON.stringify(saved.d.edges)!==JSON.stringify(before.d.edges))
  throw Error('Label edit did not preserve the diagram');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await cloud.dblclick();
 await field.fill('Conflicting draft');
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Update({target:'archive',label:'Host updated archive'}));
 const alert=label.getByRole('alert');
 if(!await alert.isVisible()||!await label.getByRole('button',{name:'Save label',exact:true}).isDisabled())
  throw Error('Stale label draft was not explained inside the dialog');
 await field.press('Control+Enter');
 const stale=await state();
 if(stale.d.nodes[2].label!=='Cloud boundary'||stale.d.nodes[3].label!=='Host updated archive')
  throw Error('Stale draft overwrote a live host edit');
 await page.keyboard.press('Escape');
 await label.waitFor({state:'hidden'});
 results.push({host:'python',modal:'label',backgroundInert:true,save:true,staleRefused:true,ax:true,escape:true});

 await page.setViewportSize({width:390,height:500});
 await page.goto(origin+'candidate-r.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 const launch=page.getByRole('button',{name:'Add connection',exact:true});
 const add=await center(page.getByRole('button',{name:'Add node',exact:true}));
 const start=await state();
 await launch.press('Enter');
 const connection=page.getByRole('dialog',{name:'Create connection',exact:true});
 await connection.getByRole('combobox',{name:'Connection source',exact:true}).selectOption({label:'Enter supplied values / string intake'});
 await connection.getByRole('combobox',{name:'Connection target',exact:true}).selectOption({label:'Store record / string archive'});
 await connection.getByRole('combobox',{name:'Connection source port',exact:true}).selectOption({label:'output : record'});
 await connection.getByRole('combobox',{name:'Connection target port',exact:true}).selectOption({label:'input : record'});
 await connection.getByRole('textbox',{name:'Connection label',exact:true}).fill('Verified bypass');
 const routing=connection.getByRole('combobox',{name:'Connection routing',exact:true});
 await routing.selectOption('orthogonal');
 await routing.focus();
 const geometry=await connection.evaluate(el=>{
  const box=el.getBoundingClientRect(),footer=el.querySelector('footer').getBoundingClientRect();
  const field=document.activeElement.getBoundingClientRect();
  return {fits:box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight,
    field:field.bottom<=footer.top+1,active:el.matches(':modal')&&el.contains(document.activeElement)};
 });
 if(!Object.values(geometry).every(Boolean))throw Error(JSON.stringify(geometry));
 await page.mouse.click(add.x,add.y);
 if((await state()).revision!==start.revision)throw Error('Background toolbar edited the phone diagram');
 await connection.screenshot({path:'connection-modal-phone.png'});
 await page.setViewportSize({width:390,height:420});
 await routing.press('Shift+Tab');
 await page.keyboard.press('Tab');
 const short=await connection.evaluate(el=>{
  const body=el.querySelector('.de-authoring-fields'),footer=el.querySelector('footer').getBoundingClientRect();
  const field=document.activeElement.getBoundingClientRect();
  return body.scrollHeight>body.clientHeight&&footer.bottom<=innerHeight&&field.bottom<=footer.top+1&&
   document.documentElement.scrollWidth<=innerWidth;
 });
 if(!short)throw Error('Short connection dialog did not keep the final field and footer reachable');
 await connection.getByRole('button',{name:'Create connection',exact:true}).press('Enter');
 await connection.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.textContent==='Add connection');
 const end=await state(),edge=end.d.edges.at(-1);
 if(end.id!==start.id||end.revision!==start.revision+1||end.d.nodes.length!==4||end.d.edges.length!==4||
    edge.source!=='intake'||edge.target!=='archive'||edge.label!=='Verified bypass'||edge.EdgeParams.routing!=='orthogonal'||
    edge.EdgeParams.source_port!=='output'||edge.EdgeParams.target_port!=='input')
  throw Error(JSON.stringify({end,edge}));
 const native=await page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save();
  return Object.is(d.nodes[0].metadata.zero,-0)&&d.nodes[0].metadata.ulp===1.0000000000000002&&a.Export('svg').includes('Verified bypass');
 });
 if(!native)throw Error('Connection export lost data or its label');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 if(JSON.stringify((await state()).d)!==JSON.stringify(start.d))throw Error('Undo changed source');
 results.push({host:'r',modal:'connection',width:390,height:500,geometry,shortScroll:true,backgroundInert:true,typed:true,undo:true,exact:true});
 return results;
}
