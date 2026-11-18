// Run through Playwright CLI against the maintained Enterprise AI comparison page.
async page=>{
 await page.setViewportSize({width:2200,height:1120});await page.goto(new URL('comparison.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
 const hide=page.getByRole('button',{name:'Hide panel',exact:true});if(await hide.isVisible())await hide.click();
 await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Select(['title']));
 await page.getByRole('button',{name:'Edit label',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Edit node label',exact:true});await modal.waitFor();
 await modal.getByRole('textbox',{name:'Direct label',exact:true}).fill('Enterprise AI Platform - editable witness');
 await modal.getByRole('button',{name:'Save label',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#diagram').diagramEngine.Save().nodes.find(n=>n.id==='title').label==='Enterprise AI Platform - editable witness');
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify('title'))?.querySelector('.de-node-label')?.textContent==='Enterprise AI Platform - editable witness');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#diagram').diagramEngine.Save().nodes.find(n=>n.id==='title').label==='Enterprise AI Platform Architecture');
 await page.waitForFunction(()=>[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify('title'))?.querySelector('.de-node-label')?.textContent==='Enterprise AI Platform Architecture');
 await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Select(['title']));
 await page.getByRole('button',{name:'Fit',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
 await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(()=>document.querySelector('.reference').complete&&document.querySelector('.reference').naturalWidth>0);
 const result=await page.evaluate(()=>{
  const original=JSON.parse(document.querySelector('#native').textContent),actual=document.querySelector('#diagram').diagramEngine.Save();
  const exact=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
  const a=structuredClone(actual),b=structuredClone(original);delete a.ViewportParams;delete b.ViewportParams;
  if(!exact(a,b))throw Error('Native values changed after editing and Undo');
  const handles=[...document.querySelectorAll('[data-de-implicit-port]')];
  return {nodes:actual.nodes.length,edges:actual.edges.length,labelEditedThroughUI:true,undo:true,allNativeFieldsExactExceptView:true,overflow:document.documentElement.scrollWidth-innerWidth,selectedTitle:document.querySelectorAll('.react-flow__node.selected').length,implicitHandles:handles.length,visibleImplicitHandles:handles.filter(h=>Number(getComputedStyle(h).opacity)>0).length};
 });
 return result;
}
