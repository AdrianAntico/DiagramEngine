import React,{useEffect,useRef,useState} from 'react';
import {compileMotion,sampleMotion} from './motion';
import {prepareMotionSurface} from './motion-surface';

export function MotionPlayer({document,api,downloadFrame}) {
 const surface=useRef(null),slider=useRef(null),liveTime=useRef(null),engine=useRef(null);
 const drag=useRef(null);
 const moment=useRef(0),rate=useRef(1),frame=useRef(0),playing=useRef(false);
 const [running,setRunning]=useState(false);
 const [speed,setSpeed]=useState(1);
 const [problem,setProblem]=useState('');
 const [summary,setSummary]=useState('');
 const [settings,setSettings]=useState(null);
 const parameters=useRef({}),signals=useRef({});
 const parameterFields=useRef(new Map());

 const pause=()=>{
  playing.current=false;
  cancelAnimationFrame(frame.current);
  setRunning(false);
 };

 function draw(snapshot,announce) {
  engine.current.view.render(snapshot);
  const time=snapshot.time,formatted=time.toFixed(3);
  moment.current=time;
  slider.current.value=String(time);
  slider.current.setAttribute('aria-valuetext',formatted+' seconds');
  liveTime.current.textContent=formatted+' s';
  if(announce)setSummary(snapshot.events.at(-1)?.label||'');
  setProblem('');
 }

 function seek(time,announce=false) {
  const current=engine.current;
  if(!current)return false;
  try{
   draw(sampleMotion(current.plan,time,parameters.current,signals.current),announce);
   return true;
  }catch(error){
   pause();
   setProblem(error.message);
   return false;
  }
 }

 useEffect(()=>{
  const pauseWhenHidden=()=>{if(window.document.hidden&&playing.current)pause();};
  try{
   const plan=compileMotion(document);
   const view=prepareMotionSurface(surface.current,document,plan);
   const {definition}=plan;
   slider.current.max=String(definition.duration);
   parameters.current={};
   signals.current={};
   rate.current=definition.rate;
   setSpeed(definition.rate);
   engine.current={plan,view};
   setSettings(definition);
   seek(0,true);
   api.SeekMotion=(time,parameterValues={},signalValues={})=>{
    const receipt=sampleMotion(plan,time,parameterValues,signalValues);
    pause();
    parameters.current={...parameterValues};
    signals.current={...signalValues};
    draw(receipt,true);
    for(const [name,input] of parameterFields.current)input.value=receipt.parameters[name];
    return receipt;
   };
   api.MotionFrameSVG=view.snapshot;
   window.document.addEventListener('visibilitychange',pauseWhenHidden);
  }catch(error){setProblem(error.message);}
  return ()=>{
   playing.current=false;
   cancelAnimationFrame(frame.current);
   engine.current=null;
   window.document.removeEventListener('visibilitychange',pauseWhenHidden);
   delete api.SeekMotion;
   delete api.MotionFrameSVG;
  };
 },[document,api]);

 function play() {
  if(!engine.current)return;
  if(playing.current){pause();return;}
  const {duration,loop}=engine.current.plan.definition;
  if(moment.current>=duration&&!seek(0,true))return;
  playing.current=true;
  setRunning(true);
  let previous=performance.now();
  const tick=now=>{
   if(!playing.current||!engine.current)return;
   const elapsed=(now-previous)*.001*rate.current;
   previous=now;
   const at=moment.current+elapsed;
   if(!seek(loop?at%duration:Math.min(at,duration)))return;
   if(!loop&&at>=duration){pause();seek(duration,true);return;}
   frame.current=requestAnimationFrame(tick);
  };
  frame.current=requestAnimationFrame(tick);
 }

 function step(direction) {
  pause();
  if(!settings)return;
  const {fps,duration}=settings,time=moment.current;
  const exact=time*fps,rounded=Math.round(exact);
  const nextFrame=Math.abs(exact-rounded)<1e-9?rounded+direction:
   direction>0?Math.ceil(exact):Math.floor(exact);
  seek(Math.max(0,Math.min(duration,nextFrame/fps)),true);
 }

 return <section className="de-motion-player" aria-label="Motion playback">
  <div className="de-motion-picture" ref={surface} tabIndex={0} role="region" aria-label="Animated diagram"
   onKeyDown={event=>{
    const offset={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]}[event.key];
    if(!offset||!engine.current)return;
    event.preventDefault();
    engine.current.view.pan(...offset);
   }}
   onPointerDown={event=>{
    if(event.button!==0||!engine.current)return;
    drag.current={id:event.pointerId,x:event.clientX,y:event.clientY};
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={event=>{
    const before=drag.current;
    if(before?.id!==event.pointerId)return;
    engine.current.view.pan(before.x-event.clientX,before.y-event.clientY);
    drag.current={id:event.pointerId,x:event.clientX,y:event.clientY};
   }}
   onLostPointerCapture={()=>{drag.current=null;}}/>
  <div className="de-motion-transport">
   <button type="button" onClick={play} disabled={!settings}>{running?'Pause':'Play'}</button>
   <button type="button" onClick={()=>step(-1)} disabled={!settings}>Previous frame</button>
   <button type="button" onClick={()=>step(1)} disabled={!settings}>Next frame</button>
   <label>Speed
    <input type="number" min=".01" max="16" step="any" value={speed}
     onChange={event=>{
      const next=event.currentTarget.valueAsNumber;
      setSpeed(event.currentTarget.value);
      if(next>=.01&&next<=16)rate.current=next;
     }}
     onBlur={()=>setSpeed(rate.current)}/>
   </label>
   <button type="button" onClick={()=>engine.current?.view.fit()} disabled={!settings}>Fit frame</button>
   <button type="button" onClick={()=>engine.current?.view.zoom(.75)} disabled={!settings}>Zoom in</button>
   <button type="button" onClick={()=>engine.current?.view.zoom(4/3)} disabled={!settings}>Zoom out</button>
   <button type="button" onClick={()=>engine.current?.view.reset()} disabled={!settings}>Reset view</button>
   <button type="button" onClick={()=>{
    pause();
    downloadFrame(engine.current.view.snapshot());
   }} disabled={!settings}>Download SVG frame</button>
  </div>
  <label className="de-motion-seek">Time
   <input ref={slider} type="range" min={0} max={1} step="any" defaultValue={0}
    disabled={!settings} onInput={event=>{pause();seek(event.currentTarget.valueAsNumber,true);}}/>
   <span ref={liveTime}>0.000 s</span>
  </label>
  {settings?.events.length>0&&<details className="de-motion-cues">
   <summary>Timeline cues</summary>
   <ul>{settings.events.toSorted((a,b)=>a.time-b.time).map(event=><li key={event.name}>
    <button type="button" onClick={()=>{pause();seek(event.time,true);}}>
     {event.label||event.name} · {event.time} s
    </button>
   </li>)}</ul>
  </details>}
  {settings?.parameters.length>0&&<details className="de-motion-parameters">
   <summary>Simulation parameters</summary>
   <div>{settings.parameters.map(variable=><label key={variable.name}>
    {variable.label||variable.name}{variable.unit?' ('+variable.unit+')':''}
    <input type="number" min={variable.minimum} max={variable.maximum} step="any" defaultValue={variable.value}
     ref={input=>{
      if(input){
       parameterFields.current.set(variable.name,input);
       input.value=parameters.current[variable.name]??variable.value;
      }else parameterFields.current.delete(variable.name);
     }}
     onChange={event=>{
      const next=event.currentTarget.valueAsNumber;
      if(!Number.isFinite(next)||next<variable.minimum||next>variable.maximum)return;
      const prior=parameters.current;
      parameters.current={...prior,[variable.name]:next};
      if(!seek(moment.current,true))parameters.current=prior;
     }}
     onBlur={event=>{event.currentTarget.value=parameters.current[variable.name]??variable.value;}}/>
   </label>)}</div>
  </details>}
  {summary&&<p role="status">{summary}</p>}
  {problem&&<p role="alert">{problem}</p>}
 </section>;
}
