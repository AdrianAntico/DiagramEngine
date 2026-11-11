async page=>{
 const base=new URL(page.url()).origin;
 await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
 await page.setViewportSize({width:1440,height:850});
 await page.goto(base+'/section-source.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 const group=page.locator('.react-flow__node').filter({hasText:/^Collection$/});
 await group.click({position:{x:20,y:20}});
 await page.getByRole('button',{name:'Copy',exact:true}).click();
 await page.getByRole('button',{name:'Paste',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===9);
 const data=await page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  const doc=api.Save(),[container,source,target]=doc.nodes.slice(-3),edge=doc.edges.at(-1);
  return {nodes:doc.nodes.length,edges:doc.edges.length,internal:edge.source===source.id&&edge.target===target.id,
          hierarchy:source.NodeParams.parent===container.id&&target.NodeParams.parent===container.id,
          exact:Object.is(source.metadata.zero,-0)&&source.metadata.ulp===1.0000000000000002,
          scope:edge.metadata.scope};
 });
 if(data.nodes!==9||data.edges!==4||!data.internal||!data.hierarchy||!data.exact||data.scope!=='internal')
  throw Error(JSON.stringify(data));
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 const size=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length);
 if(size!==6)throw Error('Undo did not restore the source');
 await page.goto(base+'/section-pasted.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 await page.locator('[data-de-mount]').screenshot({path:'section-pasted.png'});
 return {...data,undo:true};
}
