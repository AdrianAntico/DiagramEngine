async page=>{
 const base=new URL(page.url()).origin;
 const rows=[];
 for(const language of ['python','r']){
  await page.setViewportSize({width:1250,height:900});
  await page.goto(base+'/'+language+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.mouse.move(4,4);
  const source=page.locator('.react-flow__node[data-id="n-0031"]'),target=page.locator('.react-flow__node[data-id="s-0031"]');
  const from=source.locator('[data-handleid="p-__source"]'),to=target.locator('[data-handleid="p-__target"]');
  const named=source.locator('[data-handleid="p-named"]');
  const opacity=handle=>handle.evaluate(el=>Number(getComputedStyle(el).opacity));
  const initial=await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;window.quietInitialFlow=api.flow;return api.Save();});
  const shape=await from.boundingBox();if(!shape||shape.width<=0||shape.height<=0)throw Error('Quiet handles must retain measured boxes');
  if(await opacity(from)!==0||await opacity(named)!==1)throw Error('Passive implicit/authored port policy failed');
  await source.hover();if(await opacity(from)!==1)throw Error('Hover must reveal implicit anchors');
  await page.mouse.move(4,4);await source.focus();if(await opacity(from)!==1)throw Error('Keyboard focus must reveal anchors');
  await page.getByRole('button',{name:'Fit',exact:true}).focus();
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Select([1]));
  if(await opacity(from)!==1)throw Error('Selection must reveal anchors');
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Select([]));
  await source.hover();const a=await from.boundingBox(),b=await to.boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
  await page.mouse.move((a.x+b.x)/2,(a.y+b.y)/2+40,{steps:3});
  await page.waitForFunction(()=>document.querySelector('.react-flow__handle.connectingfrom'));
  if(await opacity(to)!==1)throw Error('Connecting must reveal destination anchors');
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:4});await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges.length===1);
  await page.waitForFunction(()=>document.querySelector('.react-flow__edge-path')?.getTotalLength()>0);
  const endpointError=await page.evaluate(()=>{
   const path=document.querySelector('.react-flow__edge-path'),matrix=path.getScreenCTM();
   const endpoints=[path.getPointAtLength(0).matrixTransform(matrix),path.getPointAtLength(path.getTotalLength()).matrixTransform(matrix)];
   return ['.react-flow__node[data-id="n-0031"] [data-handleid="p-__source"]','.react-flow__node[data-id="s-0031"] [data-handleid="p-__target"]'].map((selector,i)=>{const b=document.querySelector(selector).getBoundingClientRect();return Math.hypot(endpoints[i].x-b.x-b.width/2,endpoints[i].y-b.y-b.height/2);});
  });
  if(endpointError.some(error=>error>8))throw Error('Rendered connector detached from retained handle geometry');
  const after=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,d=api.Save();
   if(d.edges[0].source!==1||d.edges[0].target!=='1'||d.edges[0].EdgeParams.source_port!==null||d.edges[0].EdgeParams.target_port!==null)throw Error('Typed endpoints/default attachments changed');
   return d;
  });
  await page.getByRole('button',{name:'Undo',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[data-de-mount]').diagramEngine.Save().edges.length);
  await page.getByRole('button',{name:'Redo',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().edges.length===1);
  const fidelity=await page.evaluate(original=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,saved=api.Save();api.Open(saved);
   const a=structuredClone(api.Save()),b=structuredClone(original);delete a.ViewportParams;delete b.ViewportParams;a.edges=[];
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   if(!exact(a,b)||!Object.is(api.Save().metadata.zero,-0)||api.flow!==window.quietInitialFlow)throw Error('Source geometry/values/instance changed');return true;
  },initial);
  rows.push({language,passiveImplicitHidden:true,namedVisible:true,hover:true,keyboard:true,selection:true,realDrag:true,typedEndpoints:true,renderedEndpointErrorPx:endpointError,undoRedo:true,saveOpen:true,fidelity,handleBoxRetained:shape});
 }
 return rows;
}
