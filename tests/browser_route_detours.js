// Matched parent/candidate installed pages with the same prepared native fixture.
async page=>{
 const base=new URL(page.url()).origin,results=[];
 for(const version of ['parent','candidate'])for(const language of ['python','r']){
  await page.setViewportSize({width:1250,height:1000});await page.goto(`${base}/${version}-${language}.html`);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  const actual=await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),api=root.diagramEngine;
   const native=api.Save(),flow=api.flow,route=api.Routing()[0],edge=native.edges[0];
   const path=document.querySelector('.react-flow__edge-path').getAttribute('d');
   const points=[...path.matchAll(/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi)].map(m=>({x:Number(m[1]),y:Number(m[2])}));
   const inspected=[...route.path.matchAll(/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi)].map(m=>({x:Number(m[1]),y:Number(m[2])}));
   // React Flow's handle centers include a 3-unit border inset. That changes
   // channel ties too, so compare endpoints, clearance and total length rather
   // than demand identical turns from different input port coordinates.
   if([0,-1].some(i=>Math.abs(points.at(i).x-inspected.at(i).x)>3.1||Math.abs(points.at(i).y-inspected.at(i).y)>3.1))throw Error('Painted endpoints differ beyond their measured handle inset');
   const span=ps=>ps.reduce((s,p,i)=>s+(i?Math.abs(p.x-ps[i-1].x)+Math.abs(p.y-ps[i-1].y):0),0);
   const length=span(inspected),paintedLength=span(points);
   if(Math.abs(length-paintedLength)>8)throw Error('Painted route length differs beyond the endpoint inset');
   for(const node of native.nodes.filter(n=>n.id!==edge.source&&n.id!==edge.target)){
    const r=node.NodeParams;
    for(let i=1;i<points.length;i++){
     const p=points[i-1],q=points[i];
     const hits=p.x===q.x?p.x>r.x&&p.x<r.x+r.width&&Math.max(p.y,q.y)>r.y&&Math.min(p.y,q.y)<r.y+r.height:p.y>r.y&&p.y<r.y+r.height&&Math.max(p.x,q.x)>r.x&&Math.min(p.x,q.x)<r.x+r.width;
     if(hits)throw Error('Actual painted route crosses supplied infrastructure');
    }
   }
   if(route.collisions!==0)throw Error('Candidate intersects obstacles');
   const equal=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k])));
   api.Update({target:edge.id,kind:'edge',EdgeParams:{...edge.EdgeParams,waypoints:[[240,-1100],[1450,-1100]]}});
   if(!api.Routing()[0].path.includes('-1100'))throw Error('Authored waypoints were replaced');
   api.Undo();if(!equal(api.Save(),native))throw Error('Undo changed native values');
   api.Redo();if(api.Save().edges[0].EdgeParams.waypoints.length!==2)throw Error('Redo lost authored route');api.Undo();
   const saved=api.Save();api.Open(saved);if(!equal(api.Save(),saved))throw Error('Reopen changed native values');
   if(api.flow!==flow)throw Error('Editor instance was recreated');
   if(!Object.is(saved.metadata.zero,-0)||saved.metadata.ulp!==1.0000000000000002)throw Error('Scientific values changed');
   return {length,paintedLength,points,collisions:route.collisions,nodes:saved.nodes.length,sourceId:saved.edges[0].source,targetId:saved.edges[0].target,undoRedo:true,manualPinsPreserved:true,reopenExact:true,retainedFlow:true};
  });
  if(actual.length!==(version==='parent'?4550:2010))throw Error('Matched native route length changed unexpectedly');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  results.push({version,language,...actual});
 }
 return results;
}
