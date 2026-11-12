async page=>{
 const root=new URL('/',page.url()).href;
 const source='.';
 const snapshot=()=>page.evaluate(()=>{
  const editor=document.querySelector('[data-de-mount]').diagramEngine;
  return {state:editor.Save(),engine:editor.engineId,revision:editor.Inspect().revision};
 });
 const results=[];
 for(const [host,width] of [['python',1440],['r',390]]){
  await page.setViewportSize({width,height:850});
  const url=root+'candidate/editor-'+host+'.html';
  await page.goto(url);
  const file=page.getByLabel('Open diagram file',{exact:true});
  await file.setInputFiles(source+'/upstream-simple-connector.vsdx');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===2);
  const single=await snapshot();
  if(single.state.nodes.map(n=>n.id).join()!=='1,5')throw Error('Single-page picker lost nodes');
  await file.setInputFiles(source+'/upstream-attached-connectors.vsdx');
  const dialog=page.getByRole('dialog',{name:'Choose Visio page'});
  const select=dialog.getByLabel('Visio page',{exact:true});
  if(!await select.evaluate(el=>document.activeElement===el&&el.closest('dialog').matches(':modal')))
   throw Error('Page picker did not focus its selector');
  const open=dialog.getByRole('button',{name:'Open selected page'});
  if(!await open.isDisabled())throw Error('A page was selected implicitly');
  await select.selectOption('Page-3');
  await open.press('Enter');
  if(!/unsupported master or foreign object/.test(await dialog.getByRole('alert').textContent()))
   throw Error('Unsupported page did not identify its scope');
  if(JSON.stringify(await snapshot())!==JSON.stringify(single))throw Error('Refused page replaced or edited the document');
  await select.selectOption('Page-1');
  await open.press('Enter');
  await dialog.waitFor({state:'hidden'});
  await page.getByRole('region',{name:'Diagram canvas'}).press('Home');
  const review=page.locator('.react-flow__node').filter({hasText:'Shape B'});
  await review.waitFor();
  await page.locator('.react-flow__edge').nth(1).waitFor();
  const before=await snapshot();
  if(before.engine!==single.engine||before.state.edges.map(e=>[e.id,e.source,e.target].join(':')).join()!=='6:1:2,7:2:5')
   throw Error('VSDX attachment identities changed');
  if(before.state.nodes[1].ports[1].offset!==0.18181818702742414||
     before.state.edges[1].metadata.visio.begin[0]!==3.444881779822796)
   throw Error('VSDX attachment geometry changed');
  await review.dblclick();
  const field=page.getByRole('textbox',{name:'Direct label'});
  await field.fill('Review evidence');
  await field.press('Control+Enter');
  const edited=await snapshot();
  if(edited.engine!==before.engine||edited.state.nodes[1].label!=='Review evidence'||
     JSON.stringify(edited.state.edges)!==JSON.stringify(before.state.edges))throw Error('Label edit changed geometry');
  await page.getByRole('button',{name:'Undo',exact:true}).press('Enter');
  if(JSON.stringify((await snapshot()).state)!==JSON.stringify(before.state))throw Error('Undo changed the source document');
  await page.getByRole('button',{name:'Redo',exact:true}).press('Enter');
  const save=page.getByRole('button',{name:'Save',exact:true});
  const [download]=await Promise.all([page.waitForEvent('download'),save.press('Enter')]);
  const output=source+'/candidate/browser-'+host+'.json';
  await download.saveAs(output);
  await page.reload();
  await file.setInputFiles(output);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges.length===2);
  if(JSON.stringify((await snapshot()).state)!==JSON.stringify(edited.state))throw Error('Fresh browser reopen changed the edited records');
  await page.getByRole('region',{name:'Diagram canvas'}).press('Home');
  await page.screenshot({path:source+'/candidate/vsdx-'+host+'-'+width+'.png'});
  results.push({host,width,unsupportedAtomic:true,nodes:3,edges:2,exactReopen:true});
 }
 return results;
}
