async page=>{
 const base=new URL('./matched/',page.url()).href, rows=[];
 await page.setViewportSize({width:1440,height:940});
 await page.bringToFront();
 const cdp=await page.context().newCDPSession(page);
 try{
  for(const [i,objects] of [25,60,100,250,500,1000].entries()){
   const order=i%2?['candidate','parent','parent','candidate']:['parent','candidate','candidate','parent'];
   for(const source of order){
    await page.goto(base+source+'-'+objects+'.html');
    await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
    await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.flow.setViewport({x:10,y:10,zoom:.54}));
    await page.waitForFunction(()=>document.querySelector('.react-flow__edge[data-id="s-0069006e007400650072006e0061006c"] .react-flow__edge-path'));
    const memory=async()=>{
     await cdp.send('HeapProfiler.collectGarbage');
     return (await cdp.send('Runtime.getHeapUsage')).usedSize;
    };
    const beforeHeap=await memory();
    const result=await page.evaluate(async({source,objects})=>{
     const api=document.querySelector('[data-de-mount]').diagramEngine,flow=api.flow;
     const key=id=>'s-'+Array.from(id,c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
     const edge=()=>document.querySelector('.react-flow__edge[data-id="'+key('internal')+'"] .react-flow__edge-path');
     const node=()=>document.querySelector('.react-flow__node[data-id="'+key('section')+'"]');
     const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
      Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
     const initial=api.Save(),initialPath=edge()?.getAttribute('d'),samples=[];
     const bounds=()=>node()?.getBoundingClientRect();
     const b=bounds();
     if(initial.nodes.length+initial.edges.length!==objects||!initialPath||!b)throw Error('Missing mounted fixture geometry');
     const frame=()=>new Promise(requestAnimationFrame);
     const observed=async(predicate)=>{
      for(let i=0;i<20;i++){
       if(document.querySelector('[data-route-state=settled]')&&predicate())return;
       await frame();
      }
      throw Error('The actual path or moved group did not settle');
     };
     for(let repeat=-2;repeat<16;repeat++){
      const started=performance.now();
      await api.Layout(['anchor','section'],['anchor']);
      const model=performance.now()-started;
      const arrived=()=>bounds()&&Math.abs(bounds().x-b.x)>1&&edge()?.getAttribute('d')!==initialPath;
      await observed(arrived);
      const applied=performance.now()-started;
      const after=api.Save(),active=after.nodes[2].NodeParams,prior=initial.nodes[2].NodeParams;
      const dx=active.x-prior.x,dy=active.y-prior.y;
      const pin=initial.edges[0].EdgeParams.waypoints.map(([x,y])=>source==='candidate'?[x+dx,y+dy]:[x,y]);
      const modeled={...initial,nodes:initial.nodes.map((n,i)=>i===2?
        {...n,NodeParams:{...n.NodeParams,x:active.x,y:active.y}}:n),
        edges:initial.edges.map((e,i)=>i===0?{...e,EdgeParams:{...e.EdgeParams,waypoints:pin}}:e)};
      if(api.flow!==flow||!exact(after,modeled)||!pin.every(([x,y])=>edge().getAttribute('d').includes(x+','+y)))
       throw Error('Layout changed an unselected object, mounted engine, or authored route');
      const undoAt=performance.now();
      api.Undo();
      await observed(()=>Math.abs(bounds().x-b.x)<1&&edge()?.getAttribute('d')===initialPath);
      const undo=performance.now()-undoAt;
      if(!exact(initial,api.Save()))throw Error('Undo lost supplied records');
      if(repeat>=0)samples.push({repeat,model,applied,undo,dx,dy});
     }
     return samples;
    },{source,objects});
    rows.push({source,objects,beforeHeap,afterHeap:await memory(),samples:result});
   }
  }
 }finally{await cdp.detach();}
 await page.goto(base+'crossing.html');
 await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
 await page.evaluate(()=>{
  const api=document.querySelector('[data-de-mount]').diagramEngine;
  const paths=()=>[...document.querySelectorAll('.react-flow__edge-path')].map(p=>{
   const {x,y}=p.getPointAtLength(0),last=p.getPointAtLength(p.getTotalLength());
   return [[x,y],[last.x,last.y]];
  });
  const crosses=([[a,b],[c,d]])=>{
   const side=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
   return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
  };
  const initial=paths();
  if(initial.length!==2||!crosses(initial))throw Error('The supplied baseline did not cross');
  api.Select(['source-a','source-b','target-a','target-b']);
  window.crossing={api,flow:api.flow,initial,paths,crosses,revision:api.Inspect().revision};
 });
 await page.locator('[data-de-mount]').screenshot({path:'crossing-before.png'});
 await page.getByRole('button',{name:'Arrange selection',exact:true}).click();
 await page.waitForFunction(()=>crossing.api.Inspect().revision===crossing.revision+1&&
  document.querySelector('[data-route-state=settled]')&&crossing.paths().length===2&&!crossing.crosses(crossing.paths()));
 const crossing=await page.evaluate(()=>({before:window.crossing.initial,after:window.crossing.paths(),
  crossings:[1,0],sameFlow:window.crossing.flow===window.crossing.api.flow}));
 await page.locator('[data-de-mount]').screenshot({path:'crossing-after.png'});
 return {rows,crossing};
}
