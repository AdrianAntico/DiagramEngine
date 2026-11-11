async page=>{
 const base=new URL(page.url()).origin;
 await page.setViewportSize({width:1440,height:940});
 await page.goto(base+'/phase2/section-before.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 await page.locator('.react-flow__node').filter({hasText:'Provision identity'}).click();
 await page.locator('.react-flow__node').filter({hasText:'Prepare equipment'}).click({modifiers:['Shift']});
 await page.getByRole('button',{name:'Move section to group',exact:true}).click();
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 const group=page.getByLabel('Destination group',{exact:true});
 await group.focus();
 await page.keyboard.press('h');
 await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Move section here',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save()
    .nodes.find(n=>n.id==='account').NodeParams.parent==='manager');
 const result=await page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
  const a=d.nodes.find(n=>n.id==='account'),b=d.nodes.find(n=>n.id==='equipment');
  return {both:b.NodeParams.parent==='manager',spacing:b.NodeParams.x-a.NodeParams.x,
    internal:d.edges[1].metadata.scope,precision:Object.is(a.metadata.zero,-0)&&a.metadata.ulp===1.0000000000000002};
 });
 if(!result.both||result.spacing!==230||!result.precision||result.internal!=='internal relationship')
   throw Error(JSON.stringify(result));
 await page.locator('[data-de-mount]').screenshot({path:'section-moved.png'});
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save()
    .nodes.find(n=>n.id==='account').NodeParams.parent==='technology');
 await page.getByRole('button',{name:'Redo',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save()
    .nodes.find(n=>n.id==='account').NodeParams.parent==='manager');

 await page.goto(base+'/phase2/split-merge.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 const cut=page.locator('.react-flow__edge').nth(2).locator('.react-flow__edge-interaction');
 const at=await cut.evaluate(el=>{
  const p=el.getPointAtLength(el.getTotalLength()/2),q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
  return {x:q.x,y:q.y};
 });
 await page.mouse.click(at.x,at.y);
 await page.getByRole('button',{name:'Delete',exact:true}).click();
 const edgeCount=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges.length);
 if(await edgeCount()!==2)throw Error('Explicit split changed the wrong edges');
 const add=page.getByRole('button',{name:'Add connection',exact:true});
 const focus=()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent);
 await add.focus();
 await page.keyboard.press('Enter');
 if(await focus()!=='Connection source')throw Error('Connection dialog failed to take focus');
 await page.keyboard.press('Shift+Tab');
 if(!['Create connection','Cancel connection'].includes(await focus()))throw Error('Tab left the connection dialog');
 await page.keyboard.press('Tab');
 if(await focus()!=='Connection source')throw Error('Tab failed to return to first field');
 await page.keyboard.press('Escape');
 if(await focus()!=='Add connection')throw Error('Escape did not restore focus');
 await page.keyboard.press('Enter');
 await page.getByLabel('Connection source',{exact:true}).selectOption({label:'Plan delivery / string plan'});
 await page.getByLabel('Connection target',{exact:true}).selectOption({label:'Publish outcome / string publish'});
 await page.getByLabel('Connection source port',{exact:true}).selectOption('out');
 await page.getByLabel('Connection target port',{exact:true}).selectOption('in');
 await page.getByLabel('Connection routing',{exact:true}).selectOption('orthogonal');
 await page.getByRole('button',{name:'Create connection',exact:true}).click();
 const merged=await page.evaluate(()=>{
  const doc=document.querySelector('[data-de-mount]').diagramEngine.Save(),e=doc.edges.at(-1);
  return [doc.edges.length,e.source,e.target,e.EdgeParams.source_port,e.EdgeParams.target_port,e.EdgeParams.routing];
 });
 if(JSON.stringify(merged)!==JSON.stringify([3,'plan','publish','out','in','orthogonal'])||await focus()!=='Add connection')
  throw Error(JSON.stringify(merged));
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 if(await edgeCount()!==2)throw Error('Undo did not revert the merge');
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 if(await edgeCount()!==3)throw Error('Undo did not restore the split connector');
 await page.goto(base+'/phase2/approval-before.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 await page.locator('.react-flow__node').filter({hasText:'Review request'}).click();
 await page.getByRole('button',{name:'Move to another connection',exact:true}).click();
 await page.getByLabel('Destination connection',{exact:true}).selectOption({label:'Approve? to Record approval / Yes (string flow-3)'});
 await page.getByRole('button',{name:'Move step here',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges[2].target==='review');
 const branch=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges
  .filter(e=>e.id==='flow-3'||e.id==='flow-4').map(e=>[e.label,e.target]));
 if(JSON.stringify(branch)!==JSON.stringify([['Yes','review'],['No','revision']]))throw Error(JSON.stringify(branch));
 await page.locator('[data-de-mount]').screenshot({path:'approval-moved.png'});
 return {...result,undoRedo:true,splitMerge:true,dialogFocus:true,branch};

}
