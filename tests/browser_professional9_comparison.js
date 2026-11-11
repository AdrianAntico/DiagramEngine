async page=>{
 const base=new URL(page.url()).origin;
 await page.setViewportSize({width:1440,height:850});
 const runs=[];
 for(const variant of ['baseline','candidate']){
  await page.goto(base+'/'+(variant==='baseline'?'crowded-baseline':'crowded')+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  const tool=name=>page.getByRole('button',{name,exact:true});
  const nodes=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes);
  let actions=0;
  const start=Date.now();
  if(variant==='baseline'){
   await tool('Properties').click();actions++;
   for(const [label,x] of [['Approve release',840],['Review exceptions',640],['Validate schema',440]]){
    await page.locator('.react-flow__node').filter({hasText:label}).click();actions++;
    const input=page.getByRole('spinbutton',{name:'x',exact:true});
    await input.fill(String(x));actions++;
    await tool('Apply properties').click();actions++;
   }
  }
  const hit=page.locator('.react-flow__edge').first().locator('path.react-flow__edge-interaction');
  const at=await hit.evaluate(el=>{
   const p=el.getPointAtLength(el.getTotalLength()/2);
   const pt=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
   return {x:pt.x,y:pt.y};
  });
  await page.mouse.click(at.x,at.y);actions++;
  await tool(variant==='baseline'?'Insert step':'Insert step and make room').click();actions++;
  await page.locator('.react-flow__node.selected').filter({hasText:'New step'}).waitFor();
  if(variant==='baseline'){
   await page.getByRole('spinbutton',{name:'y',exact:true}).fill('58');actions++;
   await tool('Apply properties').click();actions++;
  }
  const values=(await nodes()).slice(1).map(n=>[n.NodeParams.x,n.NodeParams.y]);
  if(JSON.stringify(values)!==JSON.stringify([[40,58],[440,58],[640,58],[840,58],[1240,58],[682,330],[240,58]]))
    throw Error(JSON.stringify(values));
  runs.push({variant,actions,wallMs:Date.now()-start,values});
 }
 return runs;
}
