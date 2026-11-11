async page=>{
 const exercise=async(action)=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/native/dense.html',page.url()).href);
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
  await page.getByRole('button',{name:'Fit',exact:true}).focus();
  return page.evaluate(async action=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine,flow=api.flow,origin=flow.getViewport();
   const visible=()=>[...document.querySelectorAll('.react-flow__node[data-id],.react-flow__edge[data-id]')]
    .filter(el=>getComputedStyle(el).visibility!=='hidden').map(el=>el.classList[0]+':'+el.dataset.id).sort();
   const oldVisible=visible();
   let done=false;
   const first=api.Fit().then(value=>{done=true;return value;});
   const deadline=performance.now()+10000;
   let shield,staged=[];
   while(!staged.length&&!done&&performance.now()<deadline){
    await new Promise(requestAnimationFrame);
    shield=document.querySelector('style[data-de-fit-shield]');
    if(shield)staged=[...document.querySelectorAll('[data-de-fit-stage="'+shield.dataset.deFitShield+'"]')];
   }
   if(!staged.length)throw Error('No staged preparation frame: '+JSON.stringify({done,origin,view:flow.getViewport()}));
   if(action==='edit'){
    const active=document.activeElement;
    staged[0].focus();
    const hidden=staged.every(el=>getComputedStyle(el).visibility==='hidden')&&document.activeElement===active;
    const originExact=JSON.stringify(visible())===JSON.stringify(oldVisible);
    api.Update({target:'n0',label:'Cancel a staged destination'});
    const cancelled=await first===false,now=api.Save();
    return {hidden,originExact,cancelled,originCamera:JSON.stringify(origin)===JSON.stringify(flow.getViewport()),
     clean:!document.querySelector('style[data-de-fit-shield]'),sameFlow:api.flow===flow,
     label:now.nodes[0].label,signedZero:Object.is(now.nodes[0].metadata.zero,-0)};
   }
   if(action==='destroy'){
    api.Destroy();
    const cancelled=await first===false;
    let refused=false;
    try{api.Save();}catch(error){refused=error.message.includes('destroyed');}
    return {cancelled,refused,clean:!document.querySelector('style[data-de-fit-shield],.react-flow__viewport')};
   }
   const second=api.Fit(),cancelled=await first===false,completed=await second;
   const paths=document.querySelectorAll('.react-flow__edge-path');
   return {cancelled,completed,sameFlow:api.flow===flow,paths:paths.length,
    clean:!document.querySelector('style[data-de-fit-shield]')&&[...paths].every(el=>getComputedStyle(el).visibility!=='hidden'),
    focus:document.activeElement?.textContent.trim()};
  },action);
 };
 const edited=await exercise('edit');
 if(edited.label!=='Cancel a staged destination'||Object.entries(edited).some(([name,value])=>name!=='label'&&!value))
  throw Error(JSON.stringify(edited));
 const repeated=await exercise('repeat');
 if(!repeated.cancelled||!repeated.completed||!repeated.sameFlow||repeated.paths!==1594||!repeated.clean||repeated.focus!=='Fit')
  throw Error(JSON.stringify(repeated));
 const destroyed=await exercise('destroy');
 if(!Object.values(destroyed).every(Boolean))throw Error(JSON.stringify(destroyed));
 return {edited,repeated,destroyed};
}
