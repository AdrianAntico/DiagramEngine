async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [host,width,authored] of [['python',1440,0],['r',900,17]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+'candidate-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled] [data-edge-caption]'));
  await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   const layers=()=>{
    const label=root.querySelector('[data-edge-caption]'),path=root.querySelector('.react-flow__edge-path');
    const box=label.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    return {label:Number(getComputedStyle(label).zIndex),stroke:Number(getComputedStyle(path.ownerSVGElement).zIndex),
     clickable:hit===label||label.contains(hit)};
   };
   window.layerProof={a,flow:a.flow,prior:a.Save(),revision:a.Inspect().revision,exact,layers};
  });
  const before=await page.evaluate(()=>layerProof.layers());
  if(before.label!==authored||before.stroke!==authored||!before.clickable)throw Error(JSON.stringify(before));
  const node=page.locator('.react-flow__node').filter({hasText:'Confirm units'});
  await node.click({position:{x:22,y:18}});
  await page.waitForFunction(()=>layerProof.a.Inspect().selection.nodes[0]===1&&layerProof.layers().stroke>=1000);
  const selected=await page.evaluate(()=>{
   const {a,flow,prior,revision,exact,layers}=layerProof,value=layers();
   if(a.flow!==flow||!exact(a.Save(),prior)||a.Inspect().revision!==revision||!value.clickable||value.label!==value.stroke)
    throw Error(JSON.stringify(value));
   return value;
  });
  await page.locator('[data-de-mount]').screenshot({path:'caption-selected-'+host+'.png'});
  const caption=page.getByRole('button',{name:'Connection caption: Verified input',exact:true});
  await caption.click();
  await page.waitForFunction(()=>layerProof.a.Inspect().selection.edges[0]==='scientific');
  await caption.press('ArrowRight');
  await page.waitForFunction(()=>layerProof.a.Inspect().revision===layerProof.revision+1);
  if(!await page.evaluate(()=>{
   const {a,flow,prior,exact}=layerProof,edge=prior.edges[0];
   const after={...prior,edges:[{...edge,EdgeParams:{...edge.EdgeParams,label_offset_x:edge.EdgeParams.label_offset_x+1}}]};
   return a.flow===flow&&exact(a.Save(),after)&&layerProof.layers().clickable;
  }))throw Error('Caption interaction altered more than the requested offset');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>layerProof.exact(layerProof.prior,layerProof.a.Save())))throw Error('Caption undo drift');
  results.push({host,width,before,selected,physicalCaptionClick:true,keyboardNudge:true,exactUndo:true});
 }
 return results;
}
