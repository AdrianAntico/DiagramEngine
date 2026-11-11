async page => {
 const open = async () => {
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/native/dense.html',page.url()).href);
  await page.waitForFunction(() => document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
 };
 await open();
 const source = page.locator('[data-de-node]').filter({hasText:/^Supplied 0$/});
 const point = await source.boundingBox();
 if(!point)throw Error('Origin selection is not hittable');
 await page.evaluate(() => {
  const api = document.querySelector('[data-de-mount]').diagramEngine;
  const origin = api.flow.getViewport(),before = api.Save(),flow = api.flow,events = [];
  const atOrigin = () => Object.entries(origin).every(([k,v]) => api.flow.getViewport()[k]===v);
  for(const name of ['pointerdown','keydown'])document.addEventListener(name,event=>{
   if(event.isTrusted)events.push({name,atOrigin:atOrigin()});
  },true);
  window.fit5 = {api,flow,before,events,request:api.Fit()};
 });
 await page.mouse.click(point.x+point.width/2,point.y+point.height/2);
 await page.keyboard.press('Tab');
 const transition = await page.evaluate(async () => {
  const {api,flow,before,events,request}=fit5,completed=await request,after=api.Save();
  const exact=(a,b)=>Object.is(a,b)||(a&&b&&typeof a==='object'&&typeof b==='object'&&
   Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
  return {completed,events,sameFlow:api.flow===flow,selection:api.Inspect().selection.nodes,
   native:exact(before.nodes,after.nodes)&&exact(before.edges,after.edges)&&exact(before.metadata,after.metadata),
   paths:document.querySelectorAll('.react-flow__edge-path').length,
   probes:document.querySelectorAll('.react-flow__viewport[aria-hidden=true]').length};
 });
 if(!transition.completed||!transition.sameFlow||!transition.native||transition.paths!==1594||transition.probes||
    !transition.selection.includes('n0')||!['pointerdown','keydown'].every(name=>transition.events.some(e=>e.name===name&&e.atOrigin)))
  throw Error(JSON.stringify(transition));

 const destination=await page.evaluate(()=>{
  const api=fit5.api;
  for(const node of document.querySelectorAll('[data-de-node]')){
   const box=node.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2;
   if(document.elementFromPoint(x,y)?.closest('[data-de-node]')!==node)continue;
   const id=JSON.parse(node.dataset.deNode),before=api.Save().nodes.find(record=>Object.is(record.id,id));
   return {x,y,id,before:before.NodeParams};
  }
  throw Error('No physically hittable destination node');
 });
 await page.mouse.move(destination.x,destination.y);
 await page.mouse.down();
 await page.mouse.move(destination.x+24,destination.y+18,{steps:6});
 await page.mouse.up();
 const editing=await page.evaluate(({id,before})=>{
  const {api,flow}=fit5,position=()=>api.Save().nodes.find(node=>Object.is(node.id,id)).NodeParams;
  const moved=position(),different=moved.x!==before.x||moved.y!==before.y;
  api.Undo();
  const undone=position();
  api.Redo();
  const redone=position();
  return {different,restored:undone.x===before.x&&undone.y===before.y,
   repeated:redone.x===moved.x&&redone.y===moved.y,sameFlow:api.flow===flow};
 },destination);
 if(!Object.values(editing).every(Boolean))throw Error(JSON.stringify(editing));

 await open();
 const cancellation=await page.evaluate(async()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,origin=api.flow.getViewport(),before=api.Save();
  const request=api.Fit();
  await new Promise(requestAnimationFrame);
  api.Update({target:'n0',label:'Superseding origin edit'});
  const completed=await request,after=api.Save(),viewport=api.flow.getViewport();
  return {cancelled:completed===false,sameCamera:Object.entries(origin).every(([k,v])=>viewport[k]===v),
   sameEdges:JSON.stringify(before.edges)===JSON.stringify(after.edges),
   signedZero:Object.is(after.nodes[0].metadata.zero,-0),label:after.nodes[0].label,
   probes:document.querySelectorAll('.react-flow__viewport[aria-hidden=true]').length};
 });
 if(!cancellation.cancelled||!cancellation.sameCamera||!cancellation.sameEdges||!cancellation.signedZero||
    cancellation.label!=='Superseding origin edit'||cancellation.probes)throw Error(JSON.stringify(cancellation));
 return {transition,editing,cancellation};
}
