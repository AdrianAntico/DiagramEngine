async page=>{
 const phone=await page.context().newPage();
 const cdp=await phone.context().newCDPSession(phone);
 try{
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:2,mobile:true});
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await phone.goto(new URL('/qualified/keyboard.html',page.url()).href);
  await phone.locator('[data-de-node]').first().waitFor();
  await phone.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   window.touch91={a,before:a.Save(),flow:a.flow};
  });
  const add=phone.getByRole('button',{name:'Add node',exact:true});
  await add.scrollIntoViewIfNeeded();
  const box=await add.boundingBox(),point={x:box.x+box.width/2,y:box.y+box.height/2};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await phone.waitForFunction(()=>touch91.a.Save().nodes.length===3);
  const ax=await cdp.send('Accessibility.getFullAXTree');
  const available=ax.nodes.some(n=>n.name?.value==='Add node'&&n.role?.value==='button');
  const result=await phone.evaluate(()=>{
   const {a,before,flow}=touch91,after=a.Save();
   if(a.flow!==flow||JSON.stringify(after.nodes.slice(0,2))!==JSON.stringify(before.nodes)||JSON.stringify(after.edges)!==JSON.stringify(before.edges)||!Object.is(after.nodes[0].metadata.zero,-0))throw Error('Touch action changed companions');
   if(document.documentElement.scrollWidth>innerWidth)throw Error('Phone horizontal overflow');
   return {width:innerWidth,devicePixelRatio,reduceMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,touchPoints:navigator.maxTouchPoints,added:true,sameFlow:true,exactCompanions:true};
  });
  if(!available||Math.abs(result.devicePixelRatio-2)>1e-6||!result.reduceMotion||result.touchPoints<1)throw Error('Emulation or accessible name missing');
  await phone.screenshot({path:'touch91-phone.png'});
  return {...result,accessibleAddNode:true};
 }finally{await cdp.detach();await phone.close();}
}
