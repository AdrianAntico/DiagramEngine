async page=>{
 await page.setViewportSize({width:1100,height:820});
 await page.goto(new URL('/final/keyboard.html',page.url()).href);
 await page.locator('[data-de-node]').first().waitFor();
 await page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  const node=a.flow.getNodes()[0],edge=a.flow.getEdges()[0];
  window.projection91={a,node,edge,source:a.Save()};
  a.Update({target:1,label:'Projected node label'});
  a.Update({kind:'edge',target:edge.data.edge.id,label:'Projected edge label'});
 });
 await page.getByText('Projected node label',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Connection caption: Projected edge label'}).waitFor();
 const result=await page.evaluate(()=>{
  const {a,node,edge,source}=window.projection91,after=a.Save();
  if(a.flow.getNodes()[0].data!==node.data||a.flow.getEdges()[0].data!==edge.data||node.data.node.label!=='Projected node label'||edge.data.edge.label!=='Projected edge label')throw Error('Canvas projection changed or lost latest records');
  a.Undo();a.Undo();
  if(JSON.stringify(a.Save())!==JSON.stringify(source))throw Error('Undo mismatch');
  a.Redo();a.Redo();
  if(JSON.stringify(a.Save())!==JSON.stringify(after))throw Error('Redo mismatch');
  const reordered=a.Save();reordered.nodes.reverse();a.Open(reordered);
  if(a.flow.getNodes().find(n=>n.data.node.id===1).data.node.label!=='Projected node label')throw Error('Reordering lost typed record');
  if(!Object.is(a.Save().nodes.find(n=>n.id===1).metadata.zero,-0))throw Error('Signed zero drift');
  return {nodeProjectionStable:true,edgeProjectionStable:true,latestNativeRecords:true,undoRedo:true,reorderedOpen:true,signedZero:true};
 });
 await page.getByText('Projected node label',{exact:true}).waitFor();
 return result;
}
