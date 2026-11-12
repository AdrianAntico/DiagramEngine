
async page=>{
 const base=new URL('.',page.url()).href,results=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const state=()=>page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  return {engine:api.engineId,rev:api.Inspect().revision,layout:d.nodes.map(n=>[n.id,n.NodeParams.x,n.NodeParams.y]),
   archive:d.nodes.find(n=>n.id==='archive'),branch:d.edges.find(e=>e.id==='branch'),
   binary64:Object.is(d.edges.find(e=>e.id==='branch').metadata.zero,-0),
   modelRoute:api.Routing().find(e=>e.id==='branch').path,
   branchPath:document.querySelector('.react-flow__edge[data-id="s-006200720061006e00630068"] .react-flow__edge-path')?.getAttribute('d')};
 });
 for(const [name,width,keyboard] of [['branched',1440,false],['branched-r',900,true]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const edge=page.locator('.react-flow__edge').first();
  const before=await state();
  if(!before.branchPath)throw new Error('Branch did not render');
  await page.locator('[data-de-mount]').screenshot({path:name+'-before.png'});
  if(keyboard){
   await edge.focus();
   await page.keyboard.press('Shift+F10');
   await page.getByRole('menuitem',{name:'Insert step and make room',exact:true}).press('Enter');
  }else{
   const at=await edge.locator('.react-flow__edge-interaction').evaluate(path=>{
    const p=path.getPointAtLength(path.getTotalLength()*.48).matrixTransform(path.getScreenCTM());
    return {x:p.x,y:p.y};
   });
   await page.mouse.click(at.x,at.y,{button:'right'});
   await page.getByRole('menuitem',{name:'Insert step and make room',exact:true}).click();
  }
  await page.locator('.react-flow__node.selected').filter({hasText:'New step'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]'));
  const after=await state();
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const samePath=(a,b)=>{
   const values=s=>s?.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)?.map(Number);
   const x=values(a),y=values(b);
   return x&&y&&x.length===y.length&&x.every((value,i)=>Math.abs(value-y[i])<.01);
  };
  const moved=before.layout.filter((n,i)=>!same(n,after.layout[i])).map(n=>n[0]);
  if(after.engine!==before.engine||after.rev!==before.rev+1||!same(moved,['1','inspect','approve'])||
      !same(before.branch,after.branch)||!same(before.archive,after.archive)||!after.binary64||
      !after.branchPath||after.branchPath===before.branchPath)throw new Error(JSON.stringify({before,after,moved}));
  await page.locator('[data-de-mount]').screenshot({path:name+'-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]'));
  const undone=await state();
  if(!same(undone.layout,before.layout)||undone.modelRoute!==before.modelRoute||!samePath(undone.branchPath,before.branchPath))
   throw new Error(JSON.stringify({undo:undone,before}));
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]'));
  const redone=await state();
  if(!same(redone.layout,after.layout)||redone.modelRoute!==after.modelRoute||!samePath(redone.branchPath,after.branchPath))throw new Error(JSON.stringify({redo:redone,after}));
  results.push({name,width,keyboard,unchangedOffLane:true,moved,actualRouteChanged:true,undoRedo:true,signedZero:after.binary64});
 }
 if(errors.length)throw new Error(JSON.stringify(errors));
 return results;
}
