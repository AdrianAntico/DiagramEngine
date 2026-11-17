async page=>{
 page.setDefaultTimeout(6500);
 const capture=()=>page.evaluate(()=>{
  const paths=root=>Object.fromEntries([...root.querySelectorAll('.react-flow__edge')].map(edge=>
   [edge.getAttribute('data-id'),edge.querySelector('.react-flow__edge-path')?.getAttribute('d')]).filter(([,path])=>path));
  return {live:paths(document.querySelector('#diagram')),fresh:paths(document.querySelector('#reference'))};
 });
 const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const compare=async()=>{
  await page.evaluate(()=>{
   const root=document.querySelector('#reference');
   root.diagramEngine?.Destroy();
   DiagramEngineRuntime.mount(root,document.querySelector('#diagram').diagramEngine.Save());
  });
  await settle();
  const paths=await capture();
  if(!Object.keys(paths.live).length||JSON.stringify(paths.live)!==JSON.stringify(paths.fresh))
   throw Error('Retained routing differs from a fresh native mount');
  return paths.live;
 };
 const initial=await page.evaluate(()=>{
  const api=document.querySelector('#diagram').diagramEngine;
  window.retainedFlow=api.flow;window.retainedEngine=api.engineId;
  return api.Save();
 });
 const before=await compare();
 const cases=[
  {label:'Technical infrastructure and service ownership / recovery region'},
  {NodeStyleParams:{...initial.nodes.find(n=>n.id==='lane-1').NodeStyleParams,font_size:27}},
  {NodeStyleParams:{...initial.nodes.find(n=>n.id==='lane-1').NodeStyleParams,font_family:'Courier New'}},
  {NodeStyleParams:{...initial.nodes.find(n=>n.id==='lane-1').NodeStyleParams,font_weight:700}},
 ];
 const records=[];
 for(const patch of cases){
  await page.evaluate(patch=>document.querySelector('#diagram').diagramEngine.Update({target:'lane-1',...patch}),patch);
  const paths=await compare();
  const retained=await page.evaluate(()=>{
   const api=document.querySelector('#diagram').diagramEngine;
   return api.flow===window.retainedFlow&&api.engineId===window.retainedEngine;
  });
  if(!retained)throw Error('A header edit rebuilt the chart instance');
  records.push({fields:Object.keys(patch),retained:true,pathsMatchFresh:true});
 }
 await page.evaluate(()=>{
  const api=document.querySelector('#diagram').diagramEngine;
  api.Update({ThemeParams:{...api.Save().ThemeParams,font_family:'Courier New'}});
 });
 await compare();
 const changed=await capture();
 if(JSON.stringify(changed.live)===JSON.stringify(before))throw Error('The heading fixture did not exercise changed routes');
 await page.evaluate(()=>{
  for(const id of ['diagram','reference'])document.querySelector('#'+id).diagramEngine.Destroy();
 });
 return {cases:records,themeFont:true,initialEdges:Object.keys(before).length,retainedMatchesFresh:true};
}
