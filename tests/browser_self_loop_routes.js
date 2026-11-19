async (page, baseline=false)=>{
 const fixture='[data-de-mount]';
 const loop='s-006c006f006f0070', owner='n-0031';
 const edge='.react-flow__edge[data-id="'+loop+'"] .react-flow__edge-path';
 const expectPath=()=>page.waitForSelector(edge,{state:'attached'});
 await page.waitForFunction(selector=>document.querySelector(selector)?.diagramEngine?.flow,fixture);
 await expectPath();
 const read=()=>page.evaluate(({fixture,edge,loop,owner})=>{
  const api=document.querySelector(fixture).diagramEngine;
  const path=document.querySelector(edge);
  const caption=document.querySelector('[data-edge-caption="'+loop+'"]');
  const box=document.querySelector('.react-flow__node[data-id="'+owner+'"] .de-node-shape');
  const node=api.flow.getInternalNode(owner);
  const {x,y}=node.internals.positionAbsolute,{width,height}=node.measured;
  const overlapped=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
  const sample=(p)=>{
   const length=p.getTotalLength(),off=Math.min(5,length/10);
   const at=distance=>{const point=p.getPointAtLength(distance);return [point.x,point.y];};
   let interior=0;
   for(let i=1;i<400;i++){
    const [a,b]=at(i*length/400);
    if(a>x+.01&&a<x+width-.01&&b>y+.01&&b<y+height-.01)interior++;
   }
   return {interior,length,start:at(0),exit:at(off),entry:at(length-off),end:at(length),d:p.getAttribute('d')};
  };
  const documentBefore=api.Save();
  const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml').documentElement;
  svg.style.cssText='position:absolute;left:-20000px;top:0;visibility:hidden';
  document.body.append(svg);
  try {
   const extracted=[...svg.querySelectorAll('[data-edge-id]')].find(p=>JSON.parse(p.dataset.edgeId)==='loop');
   const svgCaption=[...svg.querySelectorAll('text')].find(n=>n.textContent.trim()==='Explicit recheck');
   const c=svgCaption.parentElement.querySelector('rect').getBBox();
   const exported=JSON.parse(svg.querySelector('metadata').textContent);
   return {live:sample(path),svg:sample(extracted),captionOverlap:overlapped(box.getBoundingClientRect(),caption.getBoundingClientRect()),
    svgCaptionOverlap:overlapped({left:x,top:y,right:x+width,bottom:y+height},{left:c.x,top:c.y,right:c.x+c.width,bottom:c.y+c.height}),
    identity:api.engineId,revision:api.Inspect().revision,ports:documentBefore.edges.find(e=>e.id==='loop').EdgeParams,
    valuesPreserved:Object.is(exported.metadata.zero,-0)&&exported.metadata.ulp===1.0000000000000002&&
      JSON.stringify(exported)===JSON.stringify(documentBefore)&&JSON.stringify(documentBefore)===JSON.stringify(api.Save())};
  } finally {svg.remove();}
 },{fixture,edge,loop,owner});
 const initial=await read();
 if(baseline){
  if(!initial.live.interior||!initial.svg.interior)throw Error('Prior routing failure did not reproduce');
  return {initial};
 }
 const verify=({live,svg,captionOverlap,svgCaptionOverlap,valuesPreserved})=>{
  if(captionOverlap||svgCaptionOverlap||!valuesPreserved)throw Error('Caption overlaps owner or export changed supplied data');
  for(const route of [live,svg]){
   if(route.interior||route.exit[1]>=route.start[1]||route.entry[0]>=route.end[0])
    throw Error('Self-loop crosses its owner or approaches incorrectly: '+JSON.stringify(route));
  }
 };
 verify(initial);
 const caption=page.locator('[data-edge-caption="'+loop+'"]');
 await caption.press('ArrowUp');
 const keyboard=await read();
 if(keyboard.identity!==initial.identity||keyboard.ports.label_offset_y!==initial.ports.label_offset_y-1)
  throw Error('Keyboard edit did not move the native loop caption');
 await page.evaluate(selector=>document.querySelector(selector).diagramEngine.Undo(),fixture);
 await page.evaluate(selector=>{
  const api=document.querySelector(selector).diagramEngine;
  const node=api.Save().nodes.find(n=>n.id===1);
  api.Update({target:1,kind:'node',NodeParams:{...node.NodeParams,width:240,x:350}},api.Inspect().revision);
 },fixture);
 await page.waitForFunction(({edge,d})=>document.querySelector(edge)?.getAttribute('d')!==d,{edge,d:initial.live.d});
 const resized=await read();
 verify(resized);
 if(resized.identity!==initial.identity||resized.ports.source_port!=='out'||resized.ports.target_port!=='return'||
    resized.ports.label_offset_y!==initial.ports.label_offset_y)throw Error('Retained resize changed the engine or declared state');
 await page.evaluate(selector=>document.querySelector(selector).diagramEngine.Undo(),fixture);
 await page.waitForFunction(({edge,start})=>{
  const point=document.querySelector(edge)?.getPointAtLength(0);
  return point&&Math.hypot(point.x-start[0],point.y-start[1])<.1;
 },{edge,start:initial.live.start});
 const restored=await read();
 verify(restored);
 if(restored.svg.d!==initial.svg.d)throw Error('Undo did not restore exact authored geometry');
 return {initial,keyboard,resized,restored};
}
