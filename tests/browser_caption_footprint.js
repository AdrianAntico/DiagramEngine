async page=>{
 const base=new URL('.',page.url()).href,results=[];
 for(const [file,width] of [['candidate',1440],['candidate-r',900],['candidate-r',390]]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+file+'.html');
  await page.waitForFunction(()=>document.querySelectorAll('[data-edge-caption]').length===2);
  if(width===390)await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  await page.waitForFunction(()=>document.querySelector('[data-route-state=settled]')&&
   document.querySelectorAll('[data-edge-caption]:not([data-de-fit-stage])').length===2);
  await page.evaluate(width=>{
   const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine;
   const captions=()=>[...root.querySelectorAll('[data-edge-caption]:not([data-de-fit-stage])')].map(e=>e.getBoundingClientRect());
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   const overlap=([a,b])=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
   window.cap={a,flow:a.flow,initial:a.Save(),captions,exact,overlap,prior:overlap(captions()),revision:a.Inspect().revision};
   if(width!==1440)a.Select([],['trailing']);
  },width);
  const fit=page.getByRole('button',{name:'Separate captions',exact:true});
  await fit.click();
  await page.waitForFunction(()=>cap.a.Inspect().revision>cap.revision);
  await page.waitForFunction(()=>cap.overlap(cap.captions())===0);
  const result=await page.evaluate(()=>{
   const {a,flow,initial,exact,captions,overlap,prior,revision}=cap,after=a.Save();
   const [leading,trailing]=after.edges,expected={...after,edges:[leading,{...trailing,EdgeParams:{...trailing.EdgeParams,
    label_offset_x:initial.edges[1].EdgeParams.label_offset_x,label_offset_y:initial.edges[1].EdgeParams.label_offset_y}}]};
   const group=[...document.querySelectorAll('.react-flow__node')].find(node=>node.textContent.includes('Scientific validation')).getBoundingClientRect();
   const inside=captions().every(box=>box.left>=group.left&&box.right<=group.right&&box.top>=group.top&&box.bottom<=group.bottom);
   if(!prior||a.flow!==flow||!exact(expected,initial)||!inside||a.Inspect().revision!==revision+1)
    throw Error(JSON.stringify({prior,overlap:overlap(captions()),inside,revision:a.Inspect().revision}));
   cap.after=after;
   return {prior,next:overlap(captions()),inside,exact:true,offsets:after.edges.map(e=>[e.EdgeParams.label_offset_x,e.EdgeParams.label_offset_y])};
  });
  await page.locator('[data-de-mount]').screenshot({path:file+'-'+width+'.png'});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>cap.exact(cap.a.Save(),cap.initial)))throw Error('Undo did not recover the native record');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  if(!await page.evaluate(()=>cap.exact(cap.a.Save(),cap.after)))throw Error('Redo did not recover the adjusted record');
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const saved=file+'-'+width+'.json';
  await (await download).saveAs(saved);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(saved);
  await page.waitForFunction(()=>cap.a.Inspect().history.undo===0&&cap.overlap(cap.captions())===0);
  if(!await page.evaluate(()=>cap.a.flow===cap.flow&&cap.exact(cap.a.Save(),cap.after)))throw Error('Reopen drift');
  results.push({file,width,...result,undoRedo:true,reopen:true});
 }
 return results;
}
