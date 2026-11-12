async page=>{
 const origin=new URL('.',page.url()).href, rows=[];
 const cases=[['candidate-python',1440,'pointer'],['candidate-r',900,'keyboard'],['candidate-autopan',1440,'autopan']];
 for(const [source,width,method] of cases){
  await page.setViewportSize({width,height:900});
  await page.goto(origin+source+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled] .react-flow__edge-path'));
  await page.evaluate(method=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.multi={a,flow:a.flow,before:a.Save(),revision:a.Inspect().revision,exact,events:[]};
   document.querySelector('[data-de-mount]').addEventListener('diagramengine:change',e=>multi.events.push(e.detail.reason));
   if(method!=='pointer')a.Select(['intake','review','note']);
  },method);
  const note=page.locator('.react-flow__node').filter({hasText:'Quality checkpoint'});
  if(method==='pointer'){
   await page.locator('.react-flow__node').filter({hasText:'Intake lane'}).click({position:{x:24,y:15}});
   await page.locator('.react-flow__node').filter({hasText:'Review lane'}).click({position:{x:24,y:15},modifiers:['Control']});
   await note.click({position:{x:30,y:14},modifiers:['Control']});
   await page.waitForFunction(()=>multi.exact(multi.a.Inspect().selection.nodes,['intake','review','note']));
  }
  if(method!=='keyboard'){
   const box=await note.boundingBox();
   await page.mouse.move(box.x+30,box.y+14);
   await page.mouse.down();
   await page.mouse.move(box.x+64,box.y+42,{steps:6});
   await page.mouse.up();
  }else{
   await page.locator('.react-flow__node').filter({hasText:'Intake lane'}).focus();
   await page.keyboard.press('ArrowRight');
  }
  await page.waitForFunction(reason=>multi.events.includes(reason),method==='keyboard'?'keyboard move':'move');
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]'));
  const result=await page.evaluate(method=>{
   const {a,before,flow,revision,exact,events}=multi,after=a.Save();
   const delta=id=>{
    const old=before.nodes.find(n=>n.id===id).NodeParams,next=after.nodes.find(n=>n.id===id).NodeParams;
    return [next.x-old.x,next.y-old.y];
   };
   const groups=['intake','review','note'],moves=groups.map(delta);
   const pins=after.edges.map(e=>e.EdgeParams.waypoints);
   const expectedPins=before.edges.map((e,i)=>i===2?e.EdgeParams.waypoints:
    e.EdgeParams.waypoints.map(([x,y])=>[moves[i][0]?x+moves[i][0]:x,moves[i][1]?y+moves[i][1]:y]));
   const expected={...before,ViewportParams:method==='autopan'?after.ViewportParams:before.ViewportParams,nodes:before.nodes.map(n=>{
    const i=groups.indexOf(n.id);
    return i<0?n:{...n,NodeParams:{...n.NodeParams,x:n.NodeParams.x+moves[i][0],y:n.NodeParams.y+moves[i][1]}};
   }),edges:before.edges.map((e,i)=>i===2?e:{...e,EdgeParams:{...e.EdgeParams,waypoints:expectedPins[i]}})};
   const incidental=events.filter(reason=>reason==='viewport').length;
   const camera=method==='autopan'?incidental>0&&!exact(before.ViewportParams,after.ViewportParams):incidental===0;
   if(!camera||!moves.every(([x,y])=>x||y)||a.flow!==flow||a.Inspect().revision!==revision+1+incidental||
      a.Inspect().history.undo!==1||
      !exact(a.Inspect().selection.nodes,groups))
    throw Error(JSON.stringify({moves,revision:a.Inspect().revision,selection:a.Inspect().selection}));
   multi.after=after;
   return {moves,pins,expectedPins,cameraRevisions:incidental,exact:exact(expected,after),signedZero:after.edges.every(e=>Object.is(e.metadata.zero,-0))};
  },method);
  if(!result.exact||!result.signedZero)throw Error(JSON.stringify({source,method,...result}));
  await page.waitForFunction(pins=>pins.slice(0,2).every(([pin])=>
   [...document.querySelectorAll('.react-flow__edge-path')].some(path=>path.getAttribute('d').includes(pin.join(',')))),result.pins);
  await page.screenshot({path:source+'-'+method+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>multi.exact(multi.a.Save(),multi.before)))throw Error('Undo drift');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>multi.exact(multi.a.Save(),multi.after)))throw Error('Redo drift');
  const saved=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const filename=source+'-'+method+'.json';
  await (await saved).saveAs(filename);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(filename);
  await page.waitForFunction(()=>multi.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>multi.flow===multi.a.flow&&multi.exact(multi.a.Save(),multi.after)))throw Error('Reopen drift');
  rows.push({source,width,method,...result,undoRedo:true,reopen:true});
 }
 return rows;
}
