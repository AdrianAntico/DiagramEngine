async page=>{
 const base=new URL('../',page.url()).href,results=[];
 for(const host of ['svg-baseline','svg-candidate','svg-r'])for(const name of ['base','shifted','port-only']){
  await page.goto(base+host+'/'+name+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const result=await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,before=api.Save(),raw=api.Export('svg');
   const picture=new DOMParser().parseFromString(raw,'image/svg+xml').documentElement;
   const exact=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
   if(!exact(before,JSON.parse(picture.querySelector('metadata').textContent))||!exact(before,api.Save()))throw Error('SVG export changed native values');
   if(Object.hasOwn(before.metadata,'zero')&&(!Object.is(before.metadata.zero,-0)||before.metadata.ulp!==1.0000000000000002))throw Error('Supplied precision witness changed');
   const staging=document.createElement('div');staging.style.cssText='position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none';
   const measured=document.importNode(picture,true);staging.append(measured);document.body.append(staging);
   const clipped=[];
   try{
    const view=measured.viewBox.baseVal;
    for(const element of measured.querySelectorAll('text,[data-edge-id]')){
     if(element.tagName==='text'&&!element.textContent.trim())continue;
     const b=element.getBBox(),matrix=measured.getScreenCTM().inverse().multiply(element.getScreenCTM());
     const corners=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
     if(corners.some(p=>p.x<view.x-1e-6||p.x>view.x+view.width+1e-6||p.y<view.y-1e-6||p.y>view.y+view.height+1e-6))clipped.push(element.textContent||element.getAttribute('data-edge-id'));
    }
   }finally{staging.remove();}
   if(!exact(before,api.Save()))throw Error('Measuring SVG changed the source diagram');
   return {width:Number(picture.getAttribute('width')),height:Number(picture.getAttribute('height')),viewBox:picture.getAttribute('viewBox'),sourceExact:true,clipped,raw};
  });
  results.push({host,name,...result});
  if(host!=='svg-baseline'&&result.clipped.length)throw Error('Export clips geometry or text: '+JSON.stringify({host,name,clipped:result.clipped}));
 }
 for(const host of ['svg-candidate','svg-r']){
  const [a,b]=results.filter(row=>row.host===host&&row.name!=='port-only');
  // Presentation bounds may differ by floating subtraction round-off. Native
  // scientific values above require Object.is, with no numerical tolerance.
  if(Math.abs(a.width-b.width)>1e-8||Math.abs(a.height-b.height)>1e-8)throw Error('Frame depends on the diagram origin');
 }
 return results;
}
