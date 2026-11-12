async page=>{
 const base=new URL('.',page.url()).href,rows=[];
 for(const [name,width,expected,physical] of [['parent-source',1440,false,false],
  ['candidate-source',1440,true,false],['candidate-source-r',900,true,false],
  ['candidate-source-r',390,true,true]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  if(physical){
   await page.getByRole('button',{name:'Fit',exact:true}).click();
   await page.getByRole('group',{name:'section',exact:true}).waitFor({state:'visible',timeout:7000});
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect().revision>0);
  }
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   const edge=()=>document.querySelector('.react-flow__edge[data-id="s-0069006e007400650072006e0061006c"] .react-flow__edge-path');
   window.compound={a,flow:a.flow,before:a.Save(),revision:a.Inspect().revision,exact,edge,
    oldNativePath:edge()?.getAttribute('d'),priorRoutes:a.Routing(),now:0};
  });
  if(physical){
   const group=label=>page.getByRole('group',{name:label,exact:true});
   await group('anchor').focus();
   await page.keyboard.press('Space');
   await group('section').focus();
   await page.keyboard.press('Shift+Space');
   await page.waitForFunction(()=>compound.a.Inspect().selection.nodes.length===2,{},{timeout:5000});
  }
  await page.locator('[data-de-mount]').screenshot({path:name+'-'+width+'-before.png'});
  await page.evaluate(()=>compound.now=performance.now());
  if(physical)await page.getByRole('button',{name:'Arrange selection',exact:true}).click();
  else await page.evaluate(()=>compound.a.Layout(['anchor','section'],['anchor']));
  await page.waitForFunction(()=>compound.a.Inspect().revision===compound.revision+1);
  const result=await page.evaluate(({expected,physical})=>{
   const state=compound,{a,before,flow,exact,revision,priorRoutes}=state,after=a.Save();
   const old=before.nodes[2].NodeParams,current=after.nodes[2].NodeParams;
   const dx=current.x-old.x,dy=current.y-old.y;
   const pins=before.edges[0].EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y]);
   const modeled={...before,nodes:before.nodes.map((n,i)=>i===2||(physical&&i===1)?
    {...n,NodeParams:{...n.NodeParams,x:after.nodes[i].NodeParams.x,y:after.nodes[i].NodeParams.y}}:n),
    edges:before.edges.map((e,i)=>expected&&i===0?{...e,EdgeParams:{...e.EdgeParams,waypoints:pins}}:e)};
   if(!(dx||dy)||!exact(after,modeled)||a.flow!==flow||a.Inspect().revision!==revision+1)
    throw Error('Unexpected movement, graph change or history entry');
   const routes=a.Routing(),internal=routes.find(r=>r.id==='internal'),previous=priorRoutes.find(r=>r.id==='internal');
   if(internal.path===previous.path)throw Error('The attached route did not reroute');
   state.after=after;
   return {dx,dy,pins:after.edges[0].EdgeParams.waypoints,oldRoute:previous.path,newRoute:internal.path,
    obstacleCounts:[previous.collisions,internal.collisions],toModelMs:performance.now()-state.now,
    signedZero:Object.is(after.edges[0].metadata.signed,-0),ulp:after.edges[0].metadata.ulp};
  },{expected,physical});
  await page.waitForFunction(pins=>{
   const path=compound.edge()?.getAttribute('d');
   return path&&path!==compound.oldNativePath&&pins.every(([x,y])=>path.includes(x+','+y));
  },result.pins,{timeout:7000});
  result.nativePath=await page.evaluate(()=>compound.edge().getAttribute('d'));
  await page.locator('[data-de-mount]').screenshot({path:name+'-'+width+'-after.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>compound.exact(compound.a.Save(),compound.before)))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>compound.exact(compound.a.Save(),compound.after)))throw Error('Redo drift');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const file=name+'-'+width+'-browser.json';
  await (await download).saveAs(file);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(file);
  await page.waitForFunction(()=>compound.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>compound.a.flow===compound.flow&&compound.exact(compound.a.Save(),compound.after)))
   throw Error('Saved arrangement drift');
  rows.push({name,width,expected,physical,...result,exactUndoRedoAndReopen:true});
 }
 return rows;
}
