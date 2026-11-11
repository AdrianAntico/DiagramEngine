async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(new URL('/qualified/obstacle.html',page.url()).href);
 const edge=page.locator('.react-flow__edge-path');
 await edge.waitFor({state:'attached'});
 const before=await edge.getAttribute('d');
 const obstacle=page.locator('[data-de-node]').filter({hasText:'Movable obstacle'});
 const box=await obstacle.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);
 await page.mouse.down();
 await page.mouse.move(x,y+225,{steps:6});
 await page.getByText('Obstacle routes settle after the move',{exact:true}).waitFor();
 if(await edge.getAttribute('d')!==before)throw Error('Unrelated route changed during obstacle preview');
 await page.mouse.up();
 await page.getByText('Obstacle routes settle after the move',{exact:true}).waitFor({state:'hidden'});
 await page.waitForFunction(old=>document.querySelector('.react-flow__edge-path')?.getAttribute('d')!==old,before);
 const moved=await page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save();
  const edge=d.edges[0],obstacle=d.nodes.find(n=>n.id==='obstacle');
  return {movedY:obstacle.NodeParams.y,edgePreserved:edge.source==='source'&&edge.target==='target'&&edge.EdgeParams.routing==='orthogonal',zero:Object.is(obstacle.metadata.zero,-0),ulp:obstacle.metadata.ulp===1.0000000000000002};
 });
 if(moved.movedY<=130||!moved.edgePreserved||!moved.zero||!moved.ulp)throw Error('Drag changed scientific values');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await page.waitForFunction(old=>document.querySelector('.react-flow__edge-path')?.getAttribute('d')===old,before);
 return {previewVisible:true,routeSettled:true,undoRestoredPath:true,...moved};
}
