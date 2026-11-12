
async page=>{
 const base=new URL(page.url()).origin,results=[];
 for(const [lang,width] of [['python',1440],['r',850]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'/candidate'+(lang==='r'?'-r':'')+'-author.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(async()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.transferWitness={a,flow:a.flow,exact,revision:a.Inspect().revision,before:a.Save()};
  });
  await page.locator('.react-flow__node').filter({hasText:'Inspect rows'}).click();
  const start=page.getByRole('button',{name:'Move to another connection',exact:true});
  if(lang==='r')await start.press('Enter');else await start.click();
  const panel=page.getByRole('group',{name:'Move selection',exact:true});
  const destination=panel.getByRole('combobox',{name:'Destination connection',exact:true});
  await destination.selectOption({label:'Receive review to Publish review (string review)'});
  const spacing=panel.getByRole('combobox',{name:'Lane spacing',exact:true});
  if(await spacing.inputValue()!=='keep')throw Error('Spacing changed by default');
  const execute=panel.getByRole('button',{name:'Move step here',exact:true});
  await execute.click();
  const refused=await page.evaluate(()=>{
   const {a,before,exact,revision}=transferWitness;
   return exact(a.Save(),before)&&a.Inspect().revision===revision;
  });
  if(!refused)throw Error('Failed destination fit modified document');
  await spacing.selectOption('both');
  if(lang==='r')await execute.press('Enter');else await execute.click();
  const result=await page.evaluate(async()=>{
   const {a,flow,exact,revision,before}=transferWitness,after=a.Save();
   const expected=await(await fetch('/candidate-after.json')).json();
   expected.ViewportParams=before.ViewportParams;
   if(!exact(after,expected)||a.Inspect().revision!==revision+1||a.flow!==flow)throw Error('Compound transfer is not atomic or exact');
   transferWitness.after=after;
   return {positions:after.nodes.filter(n=>n.id===1||['approve','publish','end','close'].includes(n.id))
    .map(n=>[n.id,n.NodeParams.parent,n.NodeParams.x]),
    zero:Object.is(after.edges.at(-1).metadata.zero,-0),ulp:after.edges.at(-1).metadata.ulp};
  });
  await page.waitForFunction(()=>{
   const nodes=[...document.querySelectorAll('.react-flow__node')];
   const moved=nodes.find(node=>node.textContent.includes('Inspect rows'));
   const old=nodes.find(node=>node.textContent.includes('Approve rows'));
   return moved&&old&&moved.getBoundingClientRect().top>old.getBoundingClientRect().top+70&&
    !!document.querySelector('[data-route-state=settled] .react-flow__edge-path');
  });
  await page.locator('[data-de-mount]').screenshot({path:'transfer-'+lang+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>transferWitness.exact(transferWitness.before,transferWitness.a.Save())))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>transferWitness.exact(transferWitness.after,transferWitness.a.Save())))throw Error('Redo drift');
  const downloading=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file='transfer-'+lang+'.json';
  await (await downloading).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>transferWitness.a.Inspect().history.undo===0);
  const reopened=await page.evaluate(()=>transferWitness.a.flow===transferWitness.flow&&
   transferWitness.exact(transferWitness.after,transferWitness.a.Save()));
  if(!reopened)throw Error('Reopen drift');
  results.push({lang,width,refused,result,reopened,undoRedo:true});
 }
 return results;
}
