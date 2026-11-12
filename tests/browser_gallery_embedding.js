
async page=>{
 const base=new URL('.',page.url()).href,results=[];
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'flowchart-author.html');
 await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 await page.locator('[data-de-mount]').screenshot({path:'flowchart-author-actual.png'});
 for(const language of ['python','r']){
  await page.goto(base+'embedded-'+language+'.html');
  await page.waitForFunction(()=>document.querySelectorAll('[data-mode=reader][data-canvas-state=complete]').length===2);
  const mounts=page.locator('[data-de-mount]');
  if(await mounts.count()!==2)throw new Error('Host could not mount two independent readers');
  await mounts.first().locator('.react-flow__node').filter({hasText:'Read dataset'}).last().click();
  const result=await page.evaluate(()=>{
   const apis=[...document.querySelectorAll('[data-de-mount]')].map(root=>root.diagramEngine);
   const ids=apis.map(api=>{
    const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
    const set=new Set([...svg.querySelectorAll('[id]')].map(n=>n.id));
    for(const path of svg.querySelectorAll('[marker-end]')){
     const match=/^url\(#(.+)\)$/.exec(path.getAttribute('marker-end'));
     if(!match||!set.has(match[1]))throw new Error('Unscoped arrow');
    }
    return [...set];
   });
   const exact=apis.every(api=>{
    const d=api.Save();
    return d.nodes.length===6&&d.edges.length===4&&Object.is(d.nodes[0].metadata.zero,-0)&&d.nodes[0].metadata.ulp===1.0000000000000002;
   });
   return {exact,assetTags:document.querySelectorAll('script[data-diagramengine-assets=runtime]').length,
    engines:apis.map(api=>api.engineId),selection:apis.map(api=>api.Inspect().selection.nodes),
    svgIdCounts:ids.map(set=>set.length),sharedSvgIds:ids[0].filter(id=>ids[1].includes(id))};
  });
  if(!result.exact||result.assetTags!==1||result.engines[0]===result.engines[1]||
     result.selection[0][0]!=='input-output'||result.selection[1].length||result.sharedSvgIds.length)
   throw new Error(JSON.stringify(result));
  results.push({language,...result});
 }
 return results;
}
