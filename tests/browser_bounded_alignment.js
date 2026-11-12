
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'candidate-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled] .react-flow__edge-path'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.alignmentProof={a,flow:a.flow,before:a.Save(),revision:a.Inspect().revision,exact};
  });
  const node=label=>page.locator('.react-flow__node').filter({hasText:label});
  const select=async(a,b,position)=>{
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>alignmentProof.a.Inspect().selection.nodes.length===0);
   await node(a).click({position});
   await node(b).click({position,modifiers:['Shift']});
  };
  await select('Read observations','Read review');
  await page.getByText('Align & layers',{exact:true}).click();
  await page.getByRole('button',{name:'Align left',exact:true}).click();
  const refused=await page.evaluate(()=>{
   const s=alignmentProof;
   return s.exact(s.before,s.a.Save())&&s.revision===s.a.Inspect().revision&&
    document.querySelector('.de-status').textContent.includes('outside its group');
  });
  if(!refused)throw Error('Cross-lane refusal did not preserve exact state');
  if(host==='python')await page.locator('[data-de-mount]').screenshot({path:'alignment-refused.png'});
  await select('Read observations','Write observations');
  await page.getByRole('button',{name:'Align left',exact:true}).click();
  const siblings=await page.evaluate(async url=>{
   const expected=await(await fetch(url)).json(),s=alignmentProof;
   return s.exact(s.a.Save(),expected)&&s.a.flow===s.flow;
  },base+'aligned-siblings.json');
  if(!siblings)throw Error('Browser and installed Align disagree on siblings');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>alignmentProof.exact(alignmentProof.a.Save(),alignmentProof.before)))throw Error('Sibling Undo drift');
  await select('Ingest lane','Review lane',{x:20,y:17});
  await page.getByRole('button',{name:'Align top',exact:true}).click();
  await page.waitForFunction(()=>[...document.querySelectorAll('.react-flow__edge-path')]
   .some(path=>path.getAttribute('d').includes('644.25,180')));
  const groups=await page.evaluate(async url=>{
   const expected=await(await fetch(url)).json(),s=alignmentProof;
   return s.exact(s.a.Save(),expected)&&s.a.flow===s.flow;
  },base+'aligned-groups.json');
  if(!groups)throw Error('Group alignment changed routes, exact values or the engine');
  await page.locator('[data-de-mount]').screenshot({path:'alignment-groups-'+host+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>alignmentProof.exact(alignmentProof.a.Save(),alignmentProof.before)))throw Error('Group Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  const redo=await page.evaluate(async url=>{
   const expected=await(await fetch(url)).json(),s=alignmentProof;
   return s.exact(s.a.Save(),expected)&&s.a.flow===s.flow;
  },base+'aligned-groups.json');
  if(!redo)throw Error('Group Redo drift');
  results.push({host,width,refused,siblings,groups,redo});
 }
 return results;
}
