async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});
 const trace=[];cdp.on('Tracing.dataCollected',event=>trace.push(...event.value));
 const done=new Promise(resolve=>cdp.on('Tracing.tracingComplete',resolve));
 await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,v8,cc'});
 await cdp.send('Profiler.start');
 const phase=await page.evaluate(async()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine,fit=a.flow.fitBounds,start=performance.now();
  let apply,frame,last=start;const gaps=[];
  const tick=t=>{gaps.push(t-last);last=t;frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);
  a.flow.fitBounds=(...args)=>{apply=performance.now()-start;performance.mark('de-camera-apply');return fit(...args);};
  performance.mark('de-fit-start');await a.Fit();const completed=performance.now()-start;
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  cancelAnimationFrame(frame);return {apply,completed,maxGap:Math.max(...gaps)};
 });
 const {profile}=await cdp.send('Profiler.stop');
 await cdp.send('Tracing.end');await done;
 const nodes=new Map(profile.nodes.map(n=>[n.id,n.callFrame]));let time=0;
 const sections=[new Map(),new Map()];
 for(let i=0;i<profile.samples.length;i++){
  time+=profile.timeDeltas[i]/1000;
  const n=nodes.get(profile.samples[i]),name=n.functionName+'@'+n.lineNumber+':'+n.columnNumber;
  const section=sections[+(time>=phase.apply)];section.set(name,(section.get(name)||0)+1);
 }
 const camera=trace.find(e=>e.name==='de-camera-apply')?.ts, totals={};
 for(const e of trace)if(e.ts>=camera&&e.ph==='X'&&['Layout','UpdateLayoutTree','Paint','Commit','MinorGC','MajorGC','FunctionCall','RunTask'].includes(e.name))totals[e.name]=(totals[e.name]||0)+e.dur/1000;
 return {phase,cpu:sections.map(s=>[...s].sort((a,b)=>b[1]-a[1]).slice(0,24)),traceEventCount:trace.length,afterCameraEventMs:totals};
}
