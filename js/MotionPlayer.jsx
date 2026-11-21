import React,{useEffect,useRef,useState} from 'react';
import {compileMotion,motionRate,sampleMotion} from './motion';
import {prepareMotionSurface} from './motion-surface';

function overridesWith(current,patch,declared,kind) {
 if(patch===undefined)return current;
 if(patch===null)return {};
 if(typeof patch!=='object'||Array.isArray(patch))throw Error('Motion '+kind+' must be a named record or null.');
 const result={...current};
 for(const [name,value] of Object.entries(patch)){
  if(!declared.has(name))throw Error('Unknown motion '+kind+' '+name+'.');
  if(value===null)delete result[name];
  else result[name]=value;
 }
 return result;
}

function gesture(pointers) {
 const [first,second]=pointers.values();
 if(!second)return first;
 return {x:(first.x+second.x)/2,y:(first.y+second.y)/2,
  span:Math.hypot(second.x-first.x,second.y-first.y)};
}

const cueProperties=new Set(['fill','stroke','visible']);

export function MotionPlayer({document,api,downloadFrame}) {
 const surface=useRef(null),slider=useRef(null),liveTime=useRef(null),cueStatus=useRef(null),engine=useRef(null);
 const activeCue=useRef(null);
 const pointers=useRef(new Map());
 const moment=useRef(0),rate=useRef(1),frame=useRef(0),playing=useRef(false);
 const wall=useRef(null),hasProblem=useRef(false);
 const [running,setRunning]=useState(false);
 const [speed,setSpeed]=useState(1);
 const [clockSpeed,setClockSpeed]=useState(null);
 const [problem,setProblem]=useState('');
 const [settings,setSettings]=useState(null);
 const parameters=useRef({}),signals=useRef({});
 const parameterFields=useRef(new Map());

 const pause=()=>{
  playing.current=false;
  wall.current=null;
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
  const cue=snapshot.events.at(-1)??null;
  if(cue!==activeCue.current){
   activeCue.current=cue;
   cueStatus.current.textContent=cue?(cue.label||cue.name):'';
  }
  if(announce){
   const clock=engine.current.plan.definition.clock;
   if(clock)setClockSpeed(snapshot.parameters[clock.parameter]);
  }
  if(announce&&hasProblem.current){hasProblem.current=false;setProblem('');}
 }

 function projectedTime(now) {
  const {plan}=engine.current,{duration,loop}=plan.definition;
  const delta=wall.current===null?0:
   Math.max(0,now-wall.current)*.001*motionRate(plan,parameters.current,rate.current);
  const at=moment.current+delta;
  return {time:loop&&delta>0&&at>=duration?at%duration:Math.min(at,duration),ended:!loop&&at>=duration};
 }

 function syncParameterFields(receipt) {
  for(const [name,input] of parameterFields.current)
   if(input.valueAsNumber!==receipt.parameters[name])input.value=receipt.parameters[name];
 }

 function updateInputs(patch) {
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||
     Object.keys(patch).some(name=>name!=='parameters'&&name!=='signals'))
   throw Error('Motion input updates need a parameters or signals record.');
  const {plan}=engine.current;
  const pendingParameters=overridesWith(parameters.current,patch.parameters,plan.parameters,'parameter');
  const pendingSignals=overridesWith(signals.current,patch.signals,plan.signals,'signal');
  const now=performance.now(),position=projectedTime(now);
  const receipt=sampleMotion(plan,position.time,pendingParameters,pendingSignals);
  draw(receipt,true);
  parameters.current=pendingParameters;
  signals.current=pendingSignals;
  if(playing.current){
   if(position.ended)pause();
   else wall.current=Math.max(now,wall.current);
  }
  syncParameterFields(receipt);
  return receipt;
 }

 function seek(time,announce=false) {
  const current=engine.current;
  if(!current)return false;
  try{
   draw(sampleMotion(current.plan,time,parameters.current,signals.current),announce);
   return true;
  }catch(error){
   pause();
   hasProblem.current=true;
   setProblem(error.message);
   return false;
  }
 }

 useEffect(()=>{
  const pauseWhenHidden=()=>{if(window.document.hidden&&playing.current)pause();};
  const canvas=surface.current;
  const wheel=event=>{
   if((!event.ctrlKey&&!event.metaKey)||!engine.current)return;
   event.preventDefault();
   engine.current.view.zoom(Math.exp(Math.max(-2,Math.min(2,event.deltaY*.002))),
    {x:event.clientX,y:event.clientY});
  };
  canvas.addEventListener('wheel',wheel,{passive:false});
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
   activeCue.current=null;
   cueStatus.current.textContent='';
   setSettings(definition);
   seek(0,true);
   api.SeekMotion=(time,parameterValues={},signalValues={})=>{
    const receipt=sampleMotion(plan,time,parameterValues,signalValues);
    pause();
    parameters.current={...parameterValues};
    signals.current={...signalValues};
    draw(receipt,true);
    syncParameterFields(receipt);
    return receipt;
   };
   api.UpdateMotionInputs=updateInputs;
   api.MotionFrameSVG=view.snapshot;
   api._motionExposureFrame=(time,values,inputs,held=null,paint=true)=>{
    const sample=sampleMotion(plan,time,values,inputs);
    if(paint){
     if(held)sample.changes=sample.changes.map((change,index)=>
      cueProperties.has(change.property)?held.changes[index]:change);
     view.render(sample);
    }
    return sample;
   };
   window.document.addEventListener('visibilitychange',pauseWhenHidden);
  }catch(error){hasProblem.current=true;setProblem(error.message);}
  return ()=>{
   playing.current=false;
   wall.current=null;
   cancelAnimationFrame(frame.current);
   engine.current=null;
   canvas.removeEventListener('wheel',wheel);
   window.document.removeEventListener('visibilitychange',pauseWhenHidden);
   delete api.SeekMotion;
   delete api.UpdateMotionInputs;
   delete api.MotionFrameSVG;
   delete api._motionExposureFrame;
  };
 },[document,api]);

 function advance(now) {
  if(!playing.current||!engine.current||wall.current===null)return;
  const {time,ended}=projectedTime(now);
  wall.current=Math.max(now,wall.current);
  if(ended){pause();seek(time,true);}
  else if(time!==moment.current)seek(time);
 }

 function changeSpeed(value) {
  if(!(value>=.01&&value<=16))return;
  advance(performance.now());
  rate.current=value;
 }

 function play() {
  if(!engine.current)return;
  if(playing.current){advance(performance.now());pause();return;}
  if(moment.current>=engine.current.plan.definition.duration&&!seek(0,true))return;
  playing.current=true;
  wall.current=performance.now();
  setRunning(true);
  const tick=now=>{
   advance(now);
   if(playing.current)frame.current=requestAnimationFrame(tick);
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

 const clock=settings?.clock;
 const tooFast=clock&&Number(speed)*clockSpeed/clock.reference/60>settings.duration/16;
 return <section className="de-motion-player" aria-label="Motion playback">
  <div className="de-motion-picture" ref={surface} tabIndex={0} role="region" aria-label="Animated diagram"
   onKeyDown={event=>{
    const view=engine.current?.view;
    if(!view)return;
    const offset={ArrowLeft:[-32,0],ArrowRight:[32,0],ArrowUp:[0,-32],ArrowDown:[0,32]}[event.key];
    if(offset)view.pan(...offset);
    else if(event.key==='+'||event.key==='=')view.zoom(.75);
    else if(event.key==='-')view.zoom(4/3);
    else if(event.key==='0'||event.key==='Home')view.reset();
    else if(event.key===' ')play();
    else return;
    event.preventDefault();
    event.stopPropagation();
   }}
   onPointerDown={event=>{
    const points=pointers.current;
    if(event.button!==0||!engine.current||points.size>=2)return;
    points.set(event.pointerId,{x:event.clientX,y:event.clientY});
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={event=>{
    const points=pointers.current;
    if(!points.has(event.pointerId)||!engine.current)return;
    const before=gesture(points);
    points.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const after=gesture(points),view=engine.current.view;
    view.pan(before.x-after.x,before.y-after.y);
    if(before.span>1&&after.span>1)view.zoom(before.span/after.span,after);
   }}
   onLostPointerCapture={event=>{pointers.current.delete(event.pointerId);}}/>
  <div className="de-motion-transport">
   <button type="button" onClick={play} disabled={!settings}>{running?'Pause':'Play'}</button>
   <button type="button" onClick={()=>step(-1)} disabled={!settings}>Previous frame</button>
   <button type="button" onClick={()=>step(1)} disabled={!settings}>Next frame</button>
   {clock&&<div className="de-motion-presets" role="group" aria-label="Playback rate presets">
    {[[.025,'Inspect 1/40×'],[.1,'Slow 1/10×'],[1,'Real time 1×']].map(([value,title])=>
     <button key={value} type="button" aria-pressed={Number(speed)===value} onClick={()=>{
      changeSpeed(value);setSpeed(value);
     }}>{title}</button>)}
   </div>}
   <label>{clock?'Playback rate':'Speed'}
    <input type="number" min=".01" max="16" step="any" value={speed}
     onChange={event=>{
      const next=event.currentTarget.valueAsNumber;
      setSpeed(event.currentTarget.value);
      changeSpeed(next);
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
  {clock&&<p className="de-motion-rate-help">{tooFast?
   'Fast motion can appear to jump at 60 Hz. Use a slower rate to inspect the mechanism.':
   'Reference time follows the mechanism. Playback rate controls how fast you see it.'}</p>}
  <label className="de-motion-seek">{clock?'Reference time':'Time'}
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
      try{updateInputs({parameters:{[variable.name]:next}});}
      catch(error){hasProblem.current=true;setProblem(error.message);}
     }}
     onBlur={event=>{event.currentTarget.value=parameters.current[variable.name]??variable.value;}}/>
   </label>)}</div>
  </details>}
  <p ref={cueStatus} role="status" className="de-motion-cue-status"/>
  {problem&&<p role="alert">{problem}</p>}
 </section>;
}
