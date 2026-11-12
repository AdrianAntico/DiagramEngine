async page=>{
 const base=new URL('.',page.url()).href,rows=[];
 const family=[['process-stencils','start'],['software-stencils','cloud'],['bpmn-stencils','open']];
 for(const [name,chosen] of family)for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:950});
  await page.goto(base+name+'-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  await page.waitForFunction(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   return a.Inspect().revision>0&&document.querySelectorAll('[data-de-node]').length===a.Save().nodes.length;
  });
  const before=await page.evaluate(id=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,doc=api.Save();
   const strict=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&strict(x[k],y[k])));
   const svg=new DOMParser().parseFromString(api.Export('svg'),'image/svg+xml');
   const ids=Array.from(svg.querySelectorAll('[data-node-id]'),n=>JSON.parse(n.getAttribute('data-node-id')));
   if(ids.length!==doc.nodes.length||!doc.nodes.every(n=>ids.some(id=>Object.is(n.id,id))))throw Error('SVG identities differ');
   const edgeIds=Array.from(svg.querySelectorAll('path[data-edge-id]'),e=>JSON.parse(e.getAttribute('data-edge-id')));
   if(edgeIds.length!==doc.edges.length||!doc.edges.every(e=>edgeIds.some(id=>Object.is(e.id,id))))
    throw Error('SVG connector identities differ');
   const elements=Array.from(document.querySelectorAll('[data-de-node]'));
   for(const n of doc.nodes){
    const el=elements.find(e=>e.getAttribute('data-de-node')===JSON.stringify(n.id));
    if(!el||el.getBoundingClientRect().width<=0||!el.textContent.includes(n.label))throw Error('Missing visible stencil '+n.id);
    if(n.NodeParams.shape==='image'){
     const img=el.querySelector('img'),label=el.querySelector('.de-image-label');
     const exported=Array.from(svg.querySelectorAll('[data-node-id]')).find(e=>JSON.parse(e.getAttribute('data-node-id'))===n.id);
     const background=exported.querySelector('[data-image-label-background]');
     if(!img?.complete||!img.naturalWidth||!label||!background)throw Error('Image or its label backing did not render');
     const color=document.createElement('span');
     color.style.backgroundColor=background.getAttribute('fill');
     if(getComputedStyle(label).backgroundColor!==color.style.backgroundColor||
        !background.getAttribute('clip-path')||label.getBoundingClientRect().width>=img.getBoundingClientRect().width)
      throw Error('Image label backing changed its theme or obscured the image');
    }
   }
   const target=doc.nodes.find(n=>n.id===id),find=()=>elements.find(e=>e.getAttribute('data-de-node')===JSON.stringify(id));
   window.stencilProof={api,flow:api.flow,doc,strict,target,find};
   return {nativeNodes:doc.nodes.length,nativeEdges:doc.edges.length,nodeWidth:find().getBoundingClientRect().width};
  },chosen);
  await page.locator('[data-de-mount]').screenshot({path:name+'-'+host+'-browser.png'});
  const target=page.locator('[data-de-node]').filter({hasText: name.startsWith('process')?'New request':name.startsWith('software')?'Worker pool':'Start'});
  await target.click();
  const measured=await page.evaluate(id=>{
   const {api,doc,strict,target,flow}=stencilProof;
   if(!api.Inspect().selection.nodes.some(n=>Object.is(n,id)))throw Error('Pointer did not select stencil');
   const g=target.NodeParams;
   const update={...g,width:g.width+12,height:g.height+(target.NodeContentParams.kind==='bpmn-start'?12:6)};
   api.Update({target:id,NodeParams:update});
   const after=api.Save(),expected={...doc,nodes:doc.nodes.map(n=>Object.is(n.id,id)?{...n,NodeParams:update}:n)};
   if(!strict(after,expected)||api.flow!==flow)throw Error('Resize damaged a different record');
   stencilProof.after=after;
   return {signedZero:doc.id!=='software-stencils'||Object.is(doc.nodes[1].metadata.signed,-0)};
  },chosen);
  await page.waitForFunction(w=>stencilProof.find().getBoundingClientRect().width>w,before.nodeWidth);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  if(!await page.evaluate(()=>stencilProof.strict(stencilProof.doc,stencilProof.api.Save())))throw Error('Undo drift');
  rows.push({name,host,width,...before,...measured,pointerSelection:true,resizeObserved:true,exactUndo:true});
 }
 return rows;
}
