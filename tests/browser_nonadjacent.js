async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'nonadjacent-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.moveWitness={a,flow:a.flow,exact,prior:a.Save(),revision:a.Inspect().revision};
  });
  const moving=page.locator('.react-flow__node').filter({hasText:'Inspect observations'});
  const peer=page.locator('.react-flow__node').filter({hasText:'Review quality'});
  await moving.click();
  const action=page.getByRole('button',{name:'Move to another connection',exact:true});
  if(host==='r')await action.press('Enter');else await action.click();
  const panel=page.getByRole('group',{name:'Move selection',exact:true});
  await panel.getByRole('combobox',{name:'Destination connection',exact:true}).selectOption({label:'Review quality to Publish result / Accepted review (string d)'});
  if(await panel.getByRole('combobox',{name:'Lane spacing',exact:true}).inputValue()!=='keep')throw Error('Existing spacing default changed');
  const apply=panel.getByRole('button',{name:'Move step here',exact:true});
  if(host==='r')await apply.press('Enter');else await apply.click();
  await page.waitForFunction(()=>moveWitness.a.Inspect().revision===moveWitness.revision+1&&document.querySelector('[data-route-state=settled]'));
  const result=await page.evaluate(async()=>{
   const {a,flow,prior,exact}=moveWitness;
   const expected=await(await fetch('./nonadjacent-expected.json')).json(),after=a.Save();
   expected.ViewportParams=prior.ViewportParams;
   if(a.flow!==flow||!exact(after,expected)||!exact(after.edges[5],prior.edges[5]))throw Error('Nonadjacent move altered supplied structure');
   const label=[...document.querySelectorAll('[data-edge-caption]')].find(e=>e.textContent==='Accepted review');
   const box=label.getBoundingClientRect(),center=[(box.left+box.right)/2,(box.top+box.bottom)/2];
   const distances=[...document.querySelectorAll('.react-flow__edge-path')].map(path=>{
    const matrix=path.getScreenCTM(),length=path.getTotalLength();
    let nearest=Infinity;
    for(let i=0;i<=120;i++){
     const point=path.getPointAtLength(length*i/120).matrixTransform(matrix);
     nearest=Math.min(nearest,Math.hypot(point.x-center[0],point.y-center[1]));
    }
    return [path.closest('.react-flow__edge').dataset.id,nearest];
   }).sort((a,b)=>a[1]-b[1]);
   if(distances[0][0]!=='s-0064'||distances[0][1]>60)
    throw Error('The automatic caption is closer to an unrelated connector: '+JSON.stringify(distances));
   moveWitness.after=after;
   return {x:after.nodes[2].NodeParams.x,captionDistance:distances[0][1],nextNearest:distances[1][1],pins:after.edges[5].EdgeParams.waypoints,signedZero:Object.is(after.edges[5].metadata.zero,-0)};
  });
  if((await moving.boundingBox()).x<=(await peer.boundingBox()).x)throw Error('Moved step did not settle after its requested peer');
  await page.locator('[data-de-mount]').screenshot({path:'nonadjacent-'+host+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>moveWitness.exact(moveWitness.prior,moveWitness.a.Save())))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>moveWitness.exact(moveWitness.after,moveWitness.a.Save())))throw Error('Redo drift');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file='nonadjacent-browser-'+host+'.json';
  await (await download).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>moveWitness.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>moveWitness.a.flow===moveWitness.flow&&moveWitness.exact(moveWitness.after,moveWitness.a.Save())))throw Error('Reopen drift');
  results.push({host,width,...result,exact:true,undoRedo:true,reopen:true});
 }
 return results;
}
