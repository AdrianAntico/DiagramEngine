
async page=>{
 const origin=new URL('.',page.url()).href,results=[];
 for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:900});
  await page.goto(origin+'deployment-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-stencil=cloud]')?.getTotalLength()>0);
  const before=await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save();
   const tags=['manual-input','manual-operation','cloud'];
   const geometry=tags.map(shape=>{
    const path=document.querySelector('[data-stencil='+shape+']'),root=path.closest('.react-flow__node');
    const body=path.getBBox(),length=path.getTotalLength();
    const ports=['input','output'].map(id=>{
     const handle=root.querySelector('[data-handleid=p-'+id+']');
     const x=parseFloat(handle.style.left),y=parseFloat(handle.style.top);
     let nearest=Infinity;
     for(let i=0;i<=512;i++){
      const point=path.getPointAtLength(length*i/512);
      nearest=Math.min(nearest,Math.hypot(point.x-x,point.y-y));
     }
     return nearest;
    });
    return {shape,w:body.width,h:body.height,ports};
   });
   const svg=new DOMParser().parseFromString(a.Export('svg'),'image/svg+xml');
   window.stencilProof={a,d,flow:a.flow};
   return {geometry,svg:tags.every(s=>svg.querySelector('[data-stencil='+s+']')),
     zero:Object.is(d.nodes[0].metadata.zero,-0),ulp:d.nodes[0].metadata.ulp};
  });
  if(!before.svg||!before.zero||before.ulp!==1.0000000000000002||
    !before.geometry.every(g=>g.w>170&&g.h>86&&g.ports.every(p=>p<2)))
   throw Error(JSON.stringify(before));
  await page.locator('[data-de-mount]').screenshot({path:'deployment-'+host+'.png'});
  const cloud=page.locator('.react-flow__node').filter({hasText:'Cloud boundary'});
  await cloud.click();
  await page.getByRole('combobox',{name:'Change shape',exact:true}).selectOption('manual-input');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.find(n=>n.id==='relay').NodeParams.shape==='manual-input');
  const same=await page.evaluate(()=>{
   const {a,d,flow}=stencilProof,next=a.Save(),target=next.nodes.find(n=>n.id==='relay');
   return a.flow===flow&&JSON.stringify(next.edges)===JSON.stringify(d.edges)&&
    JSON.stringify(target.ports)===JSON.stringify(d.nodes.find(n=>n.id==='relay').ports);
  });
  if(!same)throw Error('Shape replacement changed attachments or engine');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await cloud.locator('[data-stencil=cloud]').waitFor({state:'attached'});
  results.push({host,width,before,replaceUndo:true});
 }
 await page.setViewportSize({width:390,height:600});
 await page.goto(origin+'deployment-python.html');
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
 await page.waitForFunction(()=>document.querySelectorAll('.react-flow__node').length===4);
 const phone=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 if(!phone)throw Error('Phone horizontal overflow');
 await page.locator('[data-de-mount]').screenshot({path:'deployment-phone.png'});
 const beforeFocus=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.flow.getZoom());
 await page.locator('.de-reader-content summary').click();
 await page.getByRole('searchbox',{name:'Find diagram content',exact:true}).fill('Cloud boundary');
 await page.getByRole('button',{name:'Cloud boundary',exact:true}).click();
 await page.waitForFunction(zoom=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  return a.Inspect().selection.nodes[0]==='relay'&&a.flow.getZoom()>zoom;
 },beforeFocus);
 await page.locator('[data-de-mount]').screenshot({path:'deployment-phone-focused.png'});
 return {results,phone,focusFromSearch:true};
}
