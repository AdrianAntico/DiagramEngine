async page=>{
 const rows=[];
 await page.addInitScript(()=>{
  window.open92={visible:null,flowReady:null,selected:null,routesSettled:null,initialProjection:null,fullProjection:null};
  const check=now=>{
   const root=document.querySelector('[data-de-mount]'),a=root?.diagramEngine,node=root?.querySelector('[data-de-node]');
   if(node&&node.getBoundingClientRect().width>0&&open92.visible===null)open92.visible=performance.now();
   if(a?.flow&&open92.flowReady===null){open92.flowReady=performance.now();open92.initialProjection=a.flow.getNodes().length;}
   if(a?.flow?.getNodes().length===10000&&open92.fullProjection===null)open92.fullProjection=performance.now();
   if(a?.flow&&root.querySelector('.de-app')?.dataset.canvasState!=='preparing'&&root.querySelector('.de-app')?.dataset.routeState!=='preparing'&&open92.routesSettled===null)open92.routesSettled=performance.now();
   if(open92.visible===null||open92.flowReady===null||open92.routesSettled===null||open92.fullProjection===null)requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
  document.addEventListener('diagramengine:selection',()=>{if(open92.selected===null)open92.selected=performance.now();});
 });
 for(const variant of ['baseline','final','final','baseline']){
  await page.setViewportSize({width:1440,height:1000});
  const began=Date.now();
  await page.goto(new URL('/'+variant+'/dense.html',page.url()).href,{waitUntil:'commit'});
  await page.bringToFront();
  const node=page.locator('[data-de-node]').filter({hasText:'Supplied 0'}).first();
  await node.waitFor();
  await page.waitForFunction(()=>open92.visible!==null&&open92.flowReady!==null);
  const driverWallMs=Date.now()-began;
  await node.click();
  await page.waitForFunction(()=>open92.selected!==null&&open92.routesSettled!==null&&open92.fullProjection!==null);
  const state=await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine,doc=a.Save(),nav=performance.getEntriesByType('navigation')[0];
   const paint=Object.fromEntries(performance.getEntriesByType('paint').map(v=>[v.name,v.startTime]));
   if(doc.nodes.length!==10000||doc.edges.length!==19998||!Object.is(doc.nodes[0].metadata.zero,-0))throw Error('Native load changed supplied values');
   return {...open92,firstPaint:paint['first-paint']??null,firstContentfulPaint:paint['first-contentful-paint']??null,responseEnd:nav.responseEnd,nodes:doc.nodes.length,edges:doc.edges.length,rendered:root.querySelectorAll('[data-de-node]').length};
  });
  rows.push({variant,driverWallMs,...state});
 }
 return rows;
}
