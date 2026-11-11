async page=>{
 const rows=[];
 const cdp=await page.context().newCDPSession(page);
 try{
  await page.setViewportSize({width:1440,height:1000});
  for(let i=0;i<3;i++)for(const variant of (i%2?['native','final']:['final','native'])){
   await page.goto(new URL('/'+variant+'/dense.html',page.url()).href);
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
   await page.getByRole('button',{name:'Fit',exact:true}).focus();
   await page.evaluate(()=>{
    const a=document.querySelector('[data-de-mount]').diagramEngine,fit=a.flow.fitBounds;
    const start=performance.now(),keys=[],tasks=[];
    const witness=window.inputWitness={start,keys,tasks,apply:null,end:null};
    document.addEventListener('keydown',event=>{
     if(event.key==='F13'&&event.isTrusted)keys.push({arrival:performance.now()-start,event:event.timeStamp-start,
      delay:performance.now()-event.timeStamp,focused:document.activeElement?.textContent.trim()==='Fit'});
    },true);
    const observer=new PerformanceObserver(list=>{
     for(const task of list.getEntries())tasks.push({start:task.startTime-start,ms:task.duration});
    });
    observer.observe({type:'longtask'});
    a.flow.fitBounds=(...args)=>{witness.apply=performance.now()-start;return fit(...args);};
    witness.done=(async()=>{
     const completed=await a.Fit();
     witness.end=performance.now()-start;
     return completed;
    })();
   });
   const t=Date.now();
   for(let k=0;k<35&&Date.now()-t<2300;k++){
    await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'F13',code:'F13',windowsVirtualKeyCode:124,timestamp:Date.now()/1000});
    await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'F13',code:'F13',windowsVirtualKeyCode:124,timestamp:Date.now()/1000});
    await new Promise(r=>setTimeout(r,35));
   }
   const data=await page.evaluate(async()=>{
    const w=inputWitness,completed=await w.done;
    return {completed,apply:w.apply,end:w.end,keys:w.keys.filter(k=>k.event<=w.end),tasks:w.tasks.filter(t=>t.start<=w.end)};
   });
   if(!data.completed||!data.keys.length||data.keys.some(k=>!k.focused))throw Error(JSON.stringify(data));
   rows.push({variant,...data});
  }
  return rows;
 }finally{await cdp.detach();}
}
