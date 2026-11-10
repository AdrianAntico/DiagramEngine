async page=>{
 const assert=(v,m)=>{if(!v)throw Error(m);},results=[];
 for(const [name,target,label]of [['architecture','worker','Revision worker / reviewed'],['hierarchy','editor','Visual authoring / reviewed'],['scientific','prepared','Prepared observations / reviewed']]){
  await page.setViewportSize({width:1440,height:1050});await page.goto(new URL('/'+name+'-5.html',page.url()).href);await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.getByRole('button',{name:'Fit',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.de-status')?.textContent.startsWith('viewport'));
  const before=await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine;window.flag5={a,flow:a.flow,native:a.Save()};return a.Save();});
  const node=page.locator('[data-de-node='+JSON.stringify(JSON.stringify(target))+']');await node.locator('.de-node-label').dblclick();await page.getByRole('textbox',{name:'Direct label',exact:true}).fill(label);await page.getByRole('button',{name:'Save label',exact:true}).click();
  const b=await node.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+14,b.y+b.height/2+10,{steps:8});await page.mouse.up();
  await page.getByRole('button',{name:'Separate captions',exact:true}).click();await page.getByRole('button',{name:'Fit',exact:true}).click();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const output=await page.evaluate(()=>{const a=window.flag5.a;return{json:a.Save(),py:a.Code('python'),R:a.Code('r'),completePy:a.Code('python','complete'),completeR:a.Code('r','complete'),html:a.Export('html'),svg:a.Export('svg'),sameFlow:a.flow===window.flag5.flow};});
  assert(output.sameFlow,'Manual edit remounted native flow');assert(output.json.nodes.find(n=>n.id===target).label===label,'Edited label missing');for(const old of before.nodes)if(old.id!==target)assert(JSON.stringify(old)===JSON.stringify(output.json.nodes.find(n=>n.id===old.id)),'Unrelated node changed');assert(output.json.metadata.quantity==='1.0000000000000002','Exact quantity changed');
  await page.evaluate(()=>window.flag5.a.Select());await page.locator('[data-de-mount]').screenshot({path:name+'-5-editor.png'});
  for(const [ext,value]of Object.entries(output)){if(ext==='sameFlow')continue;const event=page.waitForEvent('download');await page.evaluate(({ext,value})=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([typeof value==='string'?value:JSON.stringify(value)]));a.download=ext;a.click();},{ext,value});await(await event).saveAs(name+'-final-5.'+ext);}
  await page.goto(new URL(name+'-final-5.html',page.url()).href);await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);assert(await page.evaluate(d=>JSON.stringify(document.querySelector('[data-de-mount]').diagramEngine.Save())===JSON.stringify(d),output.json),'Fresh standalone exactness failed');
  results.push({name,nodes:output.json.nodes.length,edges:output.json.edges.length,physicalLabel:true,physicalDrag:true,otherNodesExact:true,sameFlow:true,sourceExport:true,freshStandalone:true});
 }
 return results;
}
