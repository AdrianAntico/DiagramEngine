async page=>{
 const base=new URL('.',page.url()).href,results=[];
 const nativeId=id=>(typeof id==='number'?'n-':'s-')+Array.from(String(id),c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
 for(const [host,width,height] of [['python',1440,900],['r',390,500]]){
  await page.setViewportSize({width,height});
  await page.goto(base+'branch-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.replaceProof={a,flow:a.flow,original:a.Save(),revision:a.Inspect().revision,exact};
   const root=document.querySelector('[data-de-mount]');
   root.addEventListener('click',event=>{
    if(event.target.closest('button')?.textContent.trim()==='Create 4 staged connections')replaceProof.started=performance.now();
   },true);
   root.addEventListener('diagramengine:change',event=>{
    if(event.detail.reason!=='edit process connections'||replaceProof.started===undefined)return;
    replaceProof.modelMs=performance.now()-replaceProof.started;
    const observe=()=>{
     if(root.querySelectorAll('[data-route-state=settled] .react-flow__edge.selected .react-flow__edge-path').length===4)
      replaceProof.domMs=performance.now()-replaceProof.started;
     else if(performance.now()-replaceProof.started<2500)requestAnimationFrame(observe);
    };
    requestAnimationFrame(observe);
   });
  });
  if(host==='python'){
   for(const id of [4,'4']){
    const key=nativeId(id);
    const hit=await page.locator('.react-flow__edge[data-id="'+key+'"] .react-flow__edge-path').evaluate((path,key)=>{
     const matrix=path.getScreenCTM(),length=path.getTotalLength();
     for(let i=2;i<39;i++){
      const point=path.getPointAtLength(length*i/40).matrixTransform(matrix);
      if(document.elementFromPoint(point.x,point.y)?.closest('.react-flow__edge')?.dataset.id===key)
       return [point.x,point.y];
     }
     throw Error('No visible point on selected connector '+key);
    },key);
    if(typeof id==='string')await page.keyboard.down('Control');
    try{await page.mouse.click(...hit);}finally{if(typeof id==='string')await page.keyboard.up('Control');}
   }
  }else await page.evaluate(()=>replaceProof.a.Select([],[4,'4']));
  await page.waitForFunction(()=>replaceProof.exact(replaceProof.a.Inspect().selection.edges,[4,'4']));
  const launch=page.getByRole('button',{name:'Add connection',exact:true});
  if(host==='r')await launch.press('Enter');else await launch.click();
  const dialog=page.getByRole('dialog',{name:'Create connection',exact:true});
  const replace=dialog.getByRole('checkbox',{name:'Replace selected connections',exact:true});
  if(await replace.isChecked())throw Error('Replacing authored links must be explicit');
  await dialog.getByText('Original intake / number 4, Original release / string 4',{exact:true}).waitFor();
  await replace.check();
  const choose=name=>dialog.getByRole('combobox',{name:'Connection '+name,exact:true});
  const stage=dialog.getByRole('button',{name:'Stage connection',exact:true});
  const paths=[
   ['Prepared record / string entry','Technical review / number 1','Technical path'],
   ['Prepared record / string entry','Quality review / string 1','Quality path'],
   ['Technical review / number 1','Retained result / string archive','Technical result'],
   ['Quality review / string 1','Retained result / string archive','Quality result']
  ];
  const unedited=()=>page.evaluate(()=>replaceProof.a.Inspect().revision===replaceProof.revision&&
   replaceProof.exact(replaceProof.a.Save(),replaceProof.original));
  for(const [source,target,label] of paths){
   await choose('source').selectOption({label:source});
   await choose('target').selectOption({label:target});
   await choose('source port').selectOption('out');
   await choose('target port').selectOption('in');
   await choose('routing').selectOption('orthogonal');
   await dialog.getByRole('textbox',{name:'Connection label',exact:true}).fill(label);
   if(host==='r')await stage.press('Enter');else await stage.click();
   await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Connection target');
   if(!await unedited())throw Error('Staging altered the source');
  }
  if(await dialog.getByRole('alert').count())throw Error('A valid staged set displayed a stale draft alert');
  await replace.uncheck();
  const submit=dialog.getByRole('button',{name:'Create 4 staged connections',exact:true});
  await submit.click();
  await dialog.getByRole('alert').filter({hasText:'Port capacity exceeded'}).waitFor();
  if(!await unedited())throw Error('Invalid replacement changed a connector');
  await replace.check();
  const fits=await dialog.evaluate(el=>{
   const bounds=el.getBoundingClientRect(),footer=el.querySelector('footer').getBoundingClientRect();
   return bounds.left>=0&&bounds.right<=innerWidth&&footer.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth;
  });
  if(!fits)throw Error('Staged replacement controls overflowed the viewport');
  await dialog.screenshot({path:'replace-'+host+'-dialog.png'});
  if(host==='r')await submit.press('Enter');else await submit.click();
  await dialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>replaceProof.domMs!==undefined);
  const result=await page.evaluate(()=>{
   const {a,flow,original,exact,revision}=replaceProof,after=a.Save();
   const endpoints=after.edges.slice(1).map(e=>[e.source,e.target,e.label]);
   const expected=[['entry',1,'Technical path'],['entry','1','Quality path'],[1,'archive','Technical result'],['1','archive','Quality result']];
   if(a.flow!==flow||!exact({...after,edges:original.edges},original)||!exact(after.edges[0],original.edges[2])||
      !exact(endpoints,expected)||after.edges.some(e=>e.id===4||e.id==='4')||
      a.Inspect().history.undo!==1||a.Inspect().revision!==revision+1)throw Error(JSON.stringify(endpoints));
   replaceProof.after=after;
   return {endpoints,retainedPins:after.edges[0].EdgeParams.waypoints,signedZero:Object.is(after.edges[0].metadata.zero,-0),modelMs:replaceProof.modelMs,domMs:replaceProof.domMs};
  });
  await page.locator('[data-de-mount]').screenshot({path:'replace-'+host+'-result.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>replaceProof.exact(replaceProof.a.Save(),replaceProof.original)))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>replaceProof.exact(replaceProof.a.Save(),replaceProof.after)))throw Error('Redo drift');
  const saving=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file='replace-'+host+'-browser.json';
  await (await saving).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>replaceProof.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>replaceProof.a.flow===replaceProof.flow&&replaceProof.exact(replaceProof.a.Save(),replaceProof.after)))throw Error('Reopen drift');
  results.push({host,width,height,...result,physicalStrokeSelection:host==='python',invalidAtomic:true,oneUndo:true,reopen:true});
 }
 return results;
}
