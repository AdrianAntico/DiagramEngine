async page=>{
 await page.setViewportSize({width:1440,height:850});
 await page.goto(new URL('/native-python/author.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 return page.evaluate(async()=>{
  const root=document.querySelector('[data-de-mount]'),api=root.diagramEngine,before=api.Save(),flow=api.flow;
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const read=host=>{
   const path=host.querySelector('.react-flow__edge-path');
   if(!path)throw Error('Connection path was not mounted');
   const start=path.getAttribute('marker-start'),end=path.getAttribute('marker-end');
   const definition=ref=>ref&&document.getElementById(ref.slice(5,-1));
   return {start,end,marker:definition(end),path:path.getAttribute('d')};
  };
  await api.Fit();await frame();
  const initial=read(root);
  const other=document.createElement('div');document.body.append(other);
  const companion=DiagramEngineRuntime.mount(other,before);
  try{
   const deadline=performance.now()+4000;
   while(!companion.flow){if(performance.now()>deadline)throw Error('No companion flow');await frame();}
   await companion.Fit();await frame();
   const independent=read(other);
   if(!initial.marker||!independent.marker||initial.end===independent.end||initial.start||independent.start)
    throw Error('Shared default arrow escaped its mount scope');
   const edge=before.edges[0];
   api.Update({kind:'edge',target:edge.id,EdgeParams:{...edge.EdgeParams,arrowhead:'circle',arrow_size:12,direction:'bidirectional'},EdgeStyleParams:{...edge.EdgeStyleParams,color:'#a34425'}});
   await frame();
   const styled=read(root);
   if(!styled.start||styled.start!==styled.end||styled.end===initial.end||
    styled.marker.querySelector('circle')?.getAttribute('fill')!=='#a34425'||
    styled.marker.getAttribute('markerWidth')!=='12'||read(other).end!==independent.end)
    throw Error('Explicit bidirectional marker failed');
   api.Update({ThemeParams:{...before.ThemeParams,mode:'ink'}});
   await frame();
   if(read(root).marker.querySelector('circle')?.getAttribute('fill')!=='#a34425')
    throw Error('Theme overrode explicit marker color');
   const change=api.Save().edges[0];
   api.Update({kind:'edge',target:edge.id,EdgeParams:{...change.EdgeParams,direction:'undirected'}});
   await frame();
   if(read(root).start||read(root).end)throw Error('Undirected connection retained an arrow');
   api.Open(before);
   await frame();
   await api.Fit();await frame();
   let path=read(root);
   const reopenDeadline=performance.now()+1500;
   while((path.path!==initial.path||path.end!==initial.end)&&performance.now()<reopenDeadline){
    await frame();
    path=read(root);
   }
   const reopened=api.Save(),sameFlow=api.flow===flow;
   if(!sameFlow||path.path!==initial.path||path.end!==initial.end||
    !Object.is(reopened.nodes[0].metadata.zero,-0)||reopened.nodes[0].metadata.ulp!==1.0000000000000002||
    reopened.edges[0].source!==1||reopened.edges[0].target!=='1')
    throw Error(JSON.stringify({sameFlow,initialPath:initial.path,reopenedPath:path.path,
     markerExact:path.end===initial.end,signedZero:Object.is(reopened.nodes[0].metadata.zero,-0),
     ulp:reopened.nodes[0].metadata.ulp,endpoints:[reopened.edges[0].source,reopened.edges[0].target]}));
   return {scoped:true,bidirectional:true,explicitThemePriority:true,undirected:true,exactReopen:true,sameFlow:true};
  }finally{companion.Destroy();other.remove();}
 });
}
