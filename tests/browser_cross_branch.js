async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'cross-branch-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.cross={a,flow:a.flow,prior:a.Save(),exact};
   root.addEventListener('click',event=>{
    if(event.target.closest('button')?.textContent==='Move step here')cross.started=performance.now();
   },true);
   root.addEventListener('diagramengine:change',event=>{
    if(event.detail.reason==='move process step')cross.modelMs=performance.now()-cross.started;
   });
  });
  const edits=[];
  for(const mode of ['keep','destination']){
   await page.locator('.react-flow__node').filter({hasText:'Inspect measurements'}).click();
   const revision=await page.evaluate(()=>cross.a.Inspect().revision);
   const launch=page.getByRole('button',{name:'Move to another connection',exact:true});
   if(host==='r')await launch.press('Enter');else await launch.click();
   const panel=page.getByRole('group',{name:'Move selection',exact:true});
   await panel.getByRole('combobox',{name:'Destination connection',exact:true})
    .selectOption({label:'Prepare quality to Verify quality (string b-target)'});
   const spacing=panel.getByRole('combobox',{name:'Lane spacing',exact:true});
   if(await spacing.inputValue()!=='keep')throw Error('Default spacing unexpectedly changed');
   if(mode==='destination')await spacing.selectOption('destination');
   const apply=panel.getByRole('button',{name:'Move step here',exact:true});
   await apply.click();
   await page.waitForFunction(revision=>cross.a.Inspect().revision===revision+1&&document.querySelector('[data-route-state=settled]'),revision);
   const result=await page.evaluate(async mode=>{
    const {a,flow,prior,exact}=cross,d=a.Save();
    const expected=await(await fetch(mode==='keep'?'./cross-branch-keep.json':'./cross-branch-expected.json')).json();
    expected.ViewportParams=prior.ViewportParams;
    if(!exact(d,expected)||!exact(d.edges.at(-1),prior.edges.at(-1))||a.flow!==flow)throw Error('Cross-branch move altered supplied data');
    const node=id=>d.nodes.find(n=>n.id===id).NodeParams;
    if(mode==='destination')cross.after=d;
    return {mode,moved:[node(1).x,node(1).y],targetX:node('check-b').x,modelMs:cross.modelMs};
   },mode);
   edits.push(result);
   await page.locator('[data-de-mount]').screenshot({path:'cross-'+host+'-'+mode+'.png'});
   await page.getByRole('button',{name:'Undo',exact:true}).click();
   if(!await page.evaluate(()=>cross.exact(cross.prior,cross.a.Save())))throw Error('Undo drift');
  }
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>cross.exact(cross.after,cross.a.Save())))throw Error('Redo drift');
  const saving=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file='cross-branch-browser-'+host+'.json';
  await (await saving).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>cross.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>cross.a.flow===cross.flow&&cross.exact(cross.after,cross.a.Save())))throw Error('Reopen drift');
  results.push({host,width,edits,exact:true,undoRedo:true,reopen:true});
 }
 return results;
}
