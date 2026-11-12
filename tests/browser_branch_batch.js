async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width,height] of [['python',1440,900],['r',390,500]]){
  await page.setViewportSize({width,height});
  await page.goto(base+'branch-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.branch={a,flow:a.flow,original:a.Save(),revision:a.Inspect().revision,exact};
  });
  if(host==='python'){
   await page.getByRole('button',{name:'Connection caption: Current process',exact:true}).click();
  }else{
   await page.evaluate(()=>branch.a.Select([],['direct']));
  }
  const launch=page.getByRole('button',{name:'Add connection',exact:true});
  if(host==='r')await launch.press('Enter');else await launch.click();
  const dialog=page.getByRole('dialog',{name:'Create connection',exact:true});
  const replace=dialog.getByRole('checkbox',{name:'Replace selected connection',exact:true});
  await replace.check();
  const select=(name)=>dialog.getByRole('combobox',{name:'Connection '+name,exact:true});
  const stage=dialog.getByRole('button',{name:'Stage connection',exact:true});
  const paths=[
   ['Prepared record / string entry','Technical review / number 1','Technical path'],
   ['Prepared record / string entry','Quality review / string 1','Quality path'],
   ['Technical review / number 1','Retained result / string archive','Technical result'],
   ['Quality review / string 1','Retained result / string archive','Quality result']
  ];
  const before=()=>page.evaluate(()=>branch.exact(branch.original,branch.a.Save())&&branch.a.Inspect().revision===branch.revision);
  const add=async([source,target,label])=>{
   await select('source').selectOption({label:source});
   await select('target').selectOption({label:target});
   await select('source port').selectOption('out');
   await select('target port').selectOption('in');
   await select('routing').selectOption('orthogonal');
   await dialog.getByRole('textbox',{name:'Connection label',exact:true}).fill(label);
   if(host==='r')await stage.press('Enter');else await stage.click();
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Connection target');
   if(!await before())throw Error('Staging changed the mounted native diagram');
  };
  for(const path of paths)await add(path);
  const staged=dialog.getByRole('list',{name:'Staged connections',exact:true});
  if(await staged.getByRole('listitem').count()!==4)throw Error('Missing staged paths');
  await staged.getByRole('button',{name:'Remove staged connection 4',exact:true}).click();
  await add(paths[3]);
  await replace.uncheck();
  const submit=dialog.getByRole('button',{name:'Create 4 staged connections',exact:true});
  await submit.click();
  await dialog.getByRole('alert').filter({hasText:/capacity|maximum|max connections/i}).last().waitFor();
  if(!await before())throw Error('Invalid staged replacement partly edited the graph');
  await replace.check();
  const geometry=await dialog.evaluate(el=>{
   const body=el.querySelector('.de-authoring-fields'),footer=el.querySelector('footer').getBoundingClientRect(),box=el.getBoundingClientRect();
   return {inside:el.matches(':modal')&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight&&footer.bottom<=box.bottom,
    scrollable:body.scrollHeight>body.clientHeight};
  });
  if(!geometry.inside||(host==='r'&&!geometry.scrollable))throw Error(JSON.stringify(geometry));
  await dialog.screenshot({path:'branch-'+host+'-dialog.png'});
  if(host==='r')await submit.press('Enter');else await submit.click();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.querySelectorAll('.react-flow__edge-path').length===4);
  const verified=await page.evaluate(()=>{
   const {a,flow,original,revision,exact}=branch,after=a.Save();
   const expected=[['entry',1,'Technical path'],['entry','1','Quality path'],[1,'archive','Technical result'],['1','archive','Quality result']];
   const found=after.edges.map(e=>[e.source,e.target,e.label]);
   if(a.flow!==flow||!exact(found,expected)||!exact({...after,edges:original.edges},original)||
      !after.edges.every(e=>e.EdgeParams.source_port==='out'&&e.EdgeParams.target_port==='in'&&e.EdgeParams.routing==='orthogonal')||
      a.Inspect().revision!==revision+1||a.Inspect().history.undo!==1)throw Error(JSON.stringify({found,revision:a.Inspect().revision}));
   branch.after=after;
   return {edges:found,oneUndo:true,signed:Object.is(after.metadata.signed,-0),ulp:after.metadata.exact};
  });
  await page.locator('[data-de-mount]').screenshot({path:'branch-'+host+'-result.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>branch.exact(branch.a.Save(),branch.original)))throw Error('Undo did not restore the original link');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>branch.exact(branch.a.Save(),branch.after)))throw Error('Redo changed branch records');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const path='branch-'+host+'-browser.json';
  await (await download).saveAs(path);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(path);
  await page.waitForFunction(()=>branch.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>branch.a.flow===branch.flow&&branch.exact(branch.a.Save(),branch.after)))throw Error('Reopen drift');
  results.push({host,width,height,...verified,invalidAtomic:true,reopen:true,geometry});
 }
 return results;
}
