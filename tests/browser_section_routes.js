
async page=>{
 const base=new URL(page.url()).origin,results=[];
 for(const [name,width] of [['candidate-author',1440],['candidate-r-author',850]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'/'+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]')?.querySelector('.react-flow__edge-path'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.sectionRoutes={a,before:a.Save(),flow:a.flow,exact,revision:a.Inspect().revision};
  });
  const section=page.locator('.react-flow__node').filter({hasText:'Review section'});
  const destination=page.locator('.react-flow__node').filter({hasText:'Review lane'});
  const heading={position:{x:20,y:18}};
  await section.click(heading);
  const move=page.getByRole('button',{name:'Move section to group',exact:true});
  if(width===850)await move.press('Enter');else await move.click();
  await destination.click(heading);
  const insert=page.getByRole('button',{name:'Move section here',exact:true});
  if(width===850)await insert.press('Enter');else await insert.click();
  const settled=await page.evaluate(()=>{
   const state=sectionRoutes,{a,before,exact,flow,revision}=state,after=a.Save();
   const node=after.nodes.find(n=>n.id==='subset');
   const origin=before.nodes.find(n=>n.id==='origin').NodeParams;
   const target=after.nodes.find(n=>n.id==='destination').NodeParams;
   const initial=before.nodes.find(n=>n.id==='subset').NodeParams;
   const dx=target.x+node.NodeParams.x-origin.x-initial.x,dy=target.y+node.NodeParams.y-origin.y-initial.y;
   const pins=before.edges[0].EdgeParams.waypoints.map(([x,y])=>[x+dx,y+dy]);
   const expected={...before.edges[0],EdgeParams:{...before.edges[0].EdgeParams,waypoints:pins}};
   if(node.NodeParams.parent!=='destination'||!exact(after.edges[0],expected)||!exact(after.edges[1],before.edges[1])||
     !exact(after.nodes.filter(n=>n.id!=='subset'),before.nodes.filter(n=>n.id!=='subset'))||
     a.flow!==flow||a.Inspect().revision!==revision+1)throw Error('Section transfer changed protected records');
   state.after=after;
   return {pins,dx,dy,collisions:a.Routing().find(e=>e.id==='internal-supplied-route').collisions};
  });
  await page.waitForFunction(pin=>[...document.querySelectorAll('.react-flow__edge-path')].some(el=>
   el.getAttribute('d').includes(pin[0]+','+pin[1])),settled.pins[0]);
  await page.locator('[data-de-mount]').screenshot({path:name+'-moved.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>sectionRoutes.exact(sectionRoutes.before,sectionRoutes.a.Save())))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>sectionRoutes.exact(sectionRoutes.after,sectionRoutes.a.Save())))throw Error('Redo drift');
  const downloading=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file=name+'-browser.json';
  await (await downloading).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>sectionRoutes.a.Inspect().history.undo===0);
  const reopened=await page.evaluate(()=>sectionRoutes.flow===sectionRoutes.a.flow&&sectionRoutes.exact(sectionRoutes.after,sectionRoutes.a.Save()));
  if(!reopened)throw Error('Browser file reopen drift');
  results.push({name,width,settled,undoRedo:true,reopened:true});
 }
 return results;
}
