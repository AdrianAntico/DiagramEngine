async page=>{const rows=[];for(const theme of ['paper','ink'])for(const width of [1440,768,390]){
 await page.setViewportSize({width,height:900});await page.goto(new URL('/context-fixtures/'+theme+'.html',page.url()).href);await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);const target=page.locator('.react-flow__node').filter({hasText:'Prepared source'}).first();await target.waitFor();await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine;window.menu8={a,flow:a.flow,before:a.Save()}});
 await target.click({button:'right'});const menu=page.getByRole('menu',{name:'Diagram context actions'});await menu.waitFor();const bounds=await menu.boundingBox();if(bounds.x<0||bounds.y<0||bounds.x+bounds.width>width+1||bounds.y+bounds.height>900+1)throw Error('Context menu escaped viewport');await page.screenshot({path:'context8-'+theme+'-'+width+'.png'});
 await page.getByRole('menuitem',{name:'Edit label',exact:true}).click();await page.getByRole('dialog').getByRole('textbox').fill('Context-edited source');await page.getByRole('dialog').getByRole('textbox').press('Control+Enter');await page.locator('[data-de-node]').filter({hasText:'Context-edited source'}).waitFor();
 const selected=page.locator('.react-flow__node').filter({hasText:'Context-edited source'}).first();await selected.focus();await page.keyboard.press('Shift+F10');await menu.waitFor();await page.keyboard.press('ArrowDown');if(await page.evaluate(()=>document.activeElement.textContent)!=='Copy selection')throw Error('Menu keyboard order');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.waitForFunction(()=>window.menu8.a.Save().nodes.length===3);await page.getByRole('button',{name:'Undo',exact:true}).click();await page.waitForFunction(()=>window.menu8.a.Save().nodes.length===2);
 await selected.click({button:'right'});await menu.waitFor();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});if(!await page.evaluate(()=>document.activeElement.classList.contains('react-flow__node')))throw Error('Escape focus');
 const exact=await page.evaluate(()=>{const t=window.menu8,a=t.a,d=a.Save();if(a.flow!==t.flow||JSON.stringify(d.nodes[1])!==JSON.stringify(t.before.nodes[1])||JSON.stringify(d.edges)!==JSON.stringify(t.before.edges)||!Object.is(d.nodes[0].metadata.zero,-0)||d.nodes[0].metadata.ulp!==1.0000000000000002)throw Error('Context action changed companion/science/instance');a.Mode('reader');return{sameFlow:true,exactCompanions:true,numericSignedZero:true,ULP:true,contextLabelEdit:true,keyboardDuplicate:true,undo:true,escapeFocus:true}});await selected.click({button:'right'});if(await menu.count())throw Error('Reader exposed author actions');if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Page overflow');rows.push({theme,width,bounds,exact,readerRefusesMenu:true});

 }
 await page.setViewportSize({width:1440,height:900});
 await page.goto(new URL('/context-fixtures/ink.html',page.url()).href);
 await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 const node=page.locator('.react-flow__node').filter({hasText:'Supplied review'});
 await node.click({button:'right'});
 const menu=page.getByRole('menu',{name:'Diagram context actions'});
 await menu.waitFor();
 await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine;window.beforeResize={a,flow:a.flow,save:a.Save()};});
 await page.setViewportSize({width:390,height:640});
 await page.waitForFunction(()=>{const menu=document.querySelector('[role=menu]');if(!menu)return false;const r=menu.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;});
 const resizeBounds=await menu.boundingBox();
 await page.keyboard.press('Tab');
 await menu.waitFor({state:'hidden'});
 const exact=await page.evaluate(()=>{const {a,flow,save}=window.beforeResize;const next=a.Save();return a.flow===flow&&JSON.stringify(next)===JSON.stringify(save)&&Object.is(next.nodes[0].metadata.zero,-0)&&next.nodes[0].metadata.ulp===1.0000000000000002;});
 if(!exact)throw Error('Resize or Tab changed native diagram or flow');
 return {rows,resize:{resizeBounds,tabExited:true,exact}};
}
