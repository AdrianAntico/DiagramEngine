import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {parseData} from './model';
import {equal} from './revisions';
import {compareFlowTraversals} from './bpmn-trace';

const statusLabels={
 completed:'Completed',
 decision_required:'Branch choice needed',
 deadlock:'Waiting for missing flows',
 limit_reached:'Event limit reached',
};
const eventLabels={
 start:'Start',end:'End',task_started:'Task started',task_completed:'Task finished',
 timer_started:'Timer started',timer_fired:'Timer elapsed',parallel_split:'Parallel split',
 parallel_wait:'Waiting at parallel join',parallel_join:'Parallel join',merge:'Merge',
 inclusive_wait:'Waiting at inclusive join',inclusive_join:'Inclusive join',
 decision:'Branch chosen',decision_required:'Branch choice needed',
};
const pageSize=25;
const reportSize=8*1024*1024;
const nodeName=node=>node.label.trim()||node.id;
const flowName=edge=>edge.label.trim()||edge.id;

function replayReport(saved,trace){
 const scenario=saved?.scenario;
 if(typeof scenario?.start!=='string'||!Array.isArray(scenario.decisions)||!Array.isArray(scenario.task_times))
  throw Error('Choose a saved trace or comparison JSON file.');
 const {start,decisions,task_times}=scenario;
 const inputs={start,decisions,task_times};
 const result=trace(inputs);
 if(!equal(result,saved.result))throw Error('The saved trace differs from the result on this process.');
 return {scenario:inputs,result};
}

function replayScenario(value,diagramId,trace){
 if(value?.format!=='DiagramEngineBpmnComparison')return {report:replayReport(value,trace),baseline:null};
 if(value.version!==1||value.diagram_id!==diagramId)
  throw Error('The saved comparison belongs to another process or format version.');
 const baseline=replayReport(value.baseline,trace),report=replayReport(value.current,trace);
 if(baseline.result.status!=='completed'||report.result.status!=='completed')
  throw Error('A comparison requires two completed traces.');
 if(Object.hasOwn(value,'flow_changes')&&!equal(value.flow_changes,
    compareFlowTraversals(baseline.result.trace,report.result.trace)))
  throw Error('The saved sequence flow changes differ from the replayed traces.');
 return {report,baseline};
}

function comparisonInputs(baseline,current,nodesById,edgesById){
 const result=[];
 const node=id=>nodeName(nodesById.get(id))+' ('+id+')';
 const flow=id=>flowName(edgesById.get(id))+' ('+id+')';
 if(baseline.start!==current.start)
  result.push(['Start event',node(baseline.start),node(current.start)]);
 const beforeTimes=new Map(baseline.task_times.map(time=>[time.task,time.milliseconds]));
 const afterTimes=new Map(current.task_times.map(time=>[time.task,time.milliseconds]));
 for(const id of new Set([...beforeTimes.keys(),...afterTimes.keys()])){
  const before=beforeTimes.get(id),after=afterTimes.get(id);
  const duration=time=>time===undefined?'Not supplied':time+' ms';
  if(before!==after)result.push(['Duration · '+node(id),duration(before),duration(after)]);
 }
 const index=choices=>new Map(choices.map(choice=>[JSON.stringify([choice.gateway,choice.occurrence]),choice]));
 const beforeChoices=index(baseline.decisions),afterChoices=index(current.decisions);
 for(const id of new Set([...beforeChoices.keys(),...afterChoices.keys()])){
  const before=beforeChoices.get(id),after=afterChoices.get(id);
  if(JSON.stringify(before?.flows.slice().sort())===JSON.stringify(after?.flows.slice().sort()))continue;
  const {gateway,occurrence}=before??after;
  const outcome=choice=>choice?choice.flows.map(flow).join(', '):'Not supplied';
  result.push(['Choice · '+node(gateway)+' · visit '+occurrence,outcome(before),outcome(after)]);
 }
 return result;
}

function FlowChanges({changes,edgesById}){
 const [page,setPage]=useState(0);
 if(!changes.length)return <small>No sequence flow counts changed.</small>;
 const lastPage=Math.ceil(changes.length/pageSize)-1;
 const activePage=Math.min(page,lastPage),offset=activePage*pageSize;
 return <details open>
  <summary>Sequence flow changes ({changes.length})</summary>
  <table className="de-scenario-events" aria-label="Sequence flow changes">
   <thead><tr><th scope="col">Flow</th><th scope="col">Baseline</th><th scope="col">Current</th></tr></thead>
   <tbody>{changes.slice(offset,offset+pageSize).map(({flow,baseline,current})=>{
    const edge=edgesById.get(flow),name=flowName(edge);
    return <tr key={flow}><th scope="row">{name===flow?flow:name+' ('+flow+')'}</th>
     <td>{baseline}</td><td>{current}</td></tr>;
   })}</tbody>
  </table>
  {lastPage>0&&<nav className="de-scenario-pagination" aria-label="Sequence flow change pages">
   <button type="button" disabled={activePage===0} onClick={()=>setPage(activePage-1)}>Previous</button>
   <span role="status">Flows {offset+1}–{Math.min(offset+pageSize,changes.length)} of {changes.length}</span>
   <button type="button" disabled={activePage===lastPage} onClick={()=>setPage(activePage+1)}>Next</button>
  </nav>}
 </details>;
}

function RunComparison({baseline,current,nodesById,edgesById,flowChanges}){
 const [page,setPage]=useState(0);
 const changes=useMemo(()=>comparisonInputs(baseline.scenario,current.scenario,nodesById,edgesById),
  [baseline,current,nodesById,edgesById]);
 const lastPage=Math.max(0,Math.ceil(changes.length/pageSize)-1);
 const activePage=Math.min(page,lastPage);
 const offset=activePage*pageSize;
 const quantities=[
  ['Elapsed (ms)',baseline.result.elapsed_ms,current.result.elapsed_ms],
  ['Events',baseline.result.trace.length,current.result.trace.length],
  ['End arrivals',baseline.result.ends.length,current.result.ends.length],
 ];
 return <>
  <table className="de-scenario-events">
   <caption>Completed run comparison</caption>
   <thead><tr><th scope="col">Measure</th><th scope="col">Baseline</th><th scope="col">Current</th><th scope="col">Change</th></tr></thead>
   <tbody>{quantities.map(([label,before,after])=><tr key={label}>
    <th scope="row">{label}</th><td>{before}</td><td>{after}</td><td>{after>before?'+':''}{after-before}</td>
   </tr>)}</tbody>
  </table>
  <FlowChanges changes={flowChanges} edgesById={edgesById}/>
  {changes.length?<details>
   <summary>Supplied input differences ({changes.length})</summary>
   <table className="de-scenario-events" aria-label="Supplied input differences">
    <thead><tr><th scope="col">Input</th><th scope="col">Baseline</th><th scope="col">Current</th></tr></thead>
    <tbody>{changes.slice(offset,offset+pageSize).map(([label,before,after],i)=><tr key={offset+i}>
     <th scope="row">{label}</th><td>{before}</td><td>{after}</td>
    </tr>)}</tbody>
   </table>
   {lastPage>0&&<nav className="de-scenario-pagination" aria-label="Input difference pages">
    <button type="button" disabled={activePage===0} onClick={()=>setPage(activePage-1)}>Previous</button>
    <span role="status">Inputs {offset+1}–{Math.min(offset+pageSize,changes.length)} of {changes.length}</span>
    <button type="button" disabled={activePage===lastPage} onClick={()=>setPage(activePage+1)}>Next</button>
   </nav>}
  </details>:<small>Both runs use the same supplied inputs.</small>}
 </>;
}

function Scenario({source,current,Dialog,trace,selectNode,canSelectNode,download,close,reset,visible}){
 const {nodes,edges}=source;
 const [startChoices,tasks,nodesById,edgesById]=useMemo(()=>[
  nodes.filter(node=>node.NodeContentParams.kind==='bpmn-start'),
  nodes.filter(node=>node.NodeContentParams.kind==='bpmn-task'),
  new Map(nodes.map(node=>[node.id,node])),
  new Map(edges.map(edge=>[edge.id,edge])),
 ],[nodes,edges]);
 const [start,setStart]=useState(startChoices.length===1?startChoices[0].id:'');
 const [durations,setDurations]=useState(new Map());
 const [task,setTask]=useState('');
 const [milliseconds,setMilliseconds]=useState('');
 const [report,setReport]=useState(null);
 const [baseline,setBaseline]=useState(null);
 const runButton=useRef(null);
 const pinButton=useRef(null);
 const [flows,setFlows]=useState([]);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [page,setPage]=useState(0);
 const fileRead=useRef(0);
 const branchName=useId();
 useEffect(()=>()=>{fileRead.current++;},[visible,current]);
 if(!visible)return null;
 const result=current?report?.result:null;
 const completed=result?.status==='completed';
 const comparison=baseline&&completed&&baseline!==report;
 const flowChanges=comparison?compareFlowTraversals(baseline.result.trace,report.result.trace):[];
 const decision=result?.decision;
 const gateway=decision&&nodesById.get(decision.gateway);
 const inclusive=gateway?.NodeContentParams.kind==='bpmn-inclusive-gateway';
 const lastPage=Math.max(0,Math.ceil((result?.trace.length??0)/pageSize)-1);

 const clearReport=()=>{
  fileRead.current++;
  setReport(null);
  setError('');
  setNotice('');
  setFlows([]);
 };
 const setDuration=()=>{
  if(!/^\d+$/.test(milliseconds)||!Number.isSafeInteger(Number(milliseconds))){
   setError('Enter a nonnegative whole-millisecond duration within the exact clock range.');
   return;
  }
  setDurations(new Map(durations).set(task,Number(milliseconds)));
  setTask('');
  setMilliseconds('');
  clearReport();
 };
 const removeDuration=id=>{
  const next=new Map(durations);
  next.delete(id);
  setDurations(next);
  if(task===id)setMilliseconds('');
  clearReport();
 };
 const run=(decisions=[])=>{
  fileRead.current++;
  setNotice('');
  try{
   const scenario={start,decisions,task_times:[...durations].map(([task,milliseconds])=>({task,milliseconds}))};
   const next=trace(scenario);
   setReport({scenario,result:next});
   setPage(0);
   setFlows([]);
   setError('');
  }catch(problem){setError(problem.message);}
 };
 const load=async event=>{
  const input=event.currentTarget,file=input.files[0],request=++fileRead.current;
  input.value='';
  if(!file)return;
  setNotice('');
  setError('');
  try{
   if(file.size>reportSize)throw Error('Choose a trace or comparison file smaller than 8 MiB.');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(request!==fileRead.current)return;
   const replay=replayScenario(parseData(text),source.id,trace);
   const {start,task_times}=replay.report.scenario;
   setStart(start);
   setDurations(new Map(task_times.map(({task,milliseconds})=>[task,milliseconds])));
   setTask('');
   setMilliseconds('');
   setReport(replay.report);
   setBaseline(replay.baseline);
   setPage(0);
   setFlows([]);
   setNotice(replay.baseline?'Both saved traces reproduced on this process.':'The saved trace reproduced on this process.');
  }catch(problem){if(request===fileRead.current)setError(problem.message);}
 };
 const continueTrace=()=>run([...report.scenario.decisions,{
  gateway:decision.gateway,occurrence:decision.occurrence,flows,
 }]);
 const chooseFlow=id=>{
  const defaultFlow=gateway.metadata.bpmn?.defaultFlow;
  if(!inclusive)return setFlows([id]);
  if(flows.includes(id))return setFlows(flows.filter(flow=>flow!==id));
  setFlows(id===defaultFlow?[id]:[...flows.filter(flow=>flow!==defaultFlow),id]);
 };
 const pickNode=id=>{
  selectNode(id);
  close();
 };

 return <Dialog label="Trace workflow" cancel={close} className="de-scenario-dialog" initialFocus="[data-trace-first]">
  <header><strong>Trace workflow</strong><button type="button" data-trace-first onClick={close}>Close</button></header>
  <div className="de-scenario-content">
   {!current?<p role="status">The process changed. Start a new scenario for the current process.</p>:<>
    <div className="de-scenario-start">
     {startChoices.length>1?<label>Start event
      <select value={start} onChange={event=>{setStart(event.target.value);clearReport();}}>
       <option value="">Choose a start event</option>
       {startChoices.map(node=><option key={node.id} value={node.id}>{nodeName(node)} ({node.id})</option>)}
      </select>
     </label>:<div><small>Start event</small><strong>{nodeName(startChoices[0])}</strong></div>}
     <button type="button" ref={runButton} className="de-primary" disabled={!start} onClick={()=>run()}>
      {result?'Restart trace':'Run trace'}
     </button>
    </div>
    <details>
     <summary>Replay saved results</summary>
     <label>Load trace or comparison <input type="file" accept=".json,application/json" onChange={load}/></label>
    </details>
    {tasks.length>0&&<details className="de-scenario-durations">
     <summary>Task durations{durations.size>0?' ('+durations.size+')':''}</summary>
     <p>Tasks use zero milliseconds unless you supply a duration.</p>
     <div className="de-scenario-inputs">
      <label>Task <select value={task} onChange={event=>{
       const next=event.target.value;
       setTask(next);setMilliseconds(String(durations.get(next)??''));
      }}>
       <option value="">Choose a task</option>
       {tasks.map(node=><option key={node.id} value={node.id}>{nodeName(node)} ({node.id})</option>)}
      </select></label>
      <label>Duration (ms) <input value={milliseconds} onChange={event=>setMilliseconds(event.target.value)} inputMode="numeric" disabled={!task}/></label>
      <button type="button" onClick={setDuration} disabled={!task}>Set duration</button>
     </div>
     {durations.size>0&&<ul className="de-scenario-values">
      {[...durations].map(([id,value])=><li key={id}>
       <span>{nodeName(nodesById.get(id))} <strong>{value} ms</strong></span>
       <button type="button" aria-label={'Remove duration for '+nodeName(nodesById.get(id))} onClick={()=>removeDuration(id)}>Remove</button>
      </li>)}
     </ul>}
    </details>}
    {error&&<p className="de-scenario-error" role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {result&&<div className="de-scenario-metrics" role="status">
      <div><small>Outcome</small><strong>{statusLabels[result.status]}</strong></div>
      <div><small>Elapsed</small><strong>{result.elapsed_ms} ms</strong></div>
      <div><small>Events</small><strong>{result.trace.length}</strong></div>
    </div>}
    {(completed||baseline)&&<section className="de-scenario-comparison" aria-label="Scenario comparison">
     <div className="de-scenario-comparison-actions">
      {completed&&<button type="button" ref={pinButton} aria-pressed={baseline===report}
       onClick={()=>setBaseline(baseline===report?null:report)}>Pin current run as baseline</button>}
      {baseline&&<button type="button" onClick={()=>{
       setBaseline(null);
       (pinButton.current??runButton.current)?.focus();
      }}>Clear baseline</button>}
      {!comparison&&<small role="status">{baseline&&'Baseline · '+baseline.result.elapsed_ms+' ms'}</small>}
     </div>
     {comparison&&<>
      <RunComparison baseline={baseline} current={report} nodesById={nodesById} edgesById={edgesById}
       flowChanges={flowChanges}/>
      <button type="button" onClick={()=>download({
       format:'DiagramEngineBpmnComparison',version:1,diagram_id:source.id,baseline,current:report,
       flow_changes:flowChanges,
      },'bpmn-comparison.json')}>Download comparison</button>
     </>}
    </section>}
    {result&&<>
     {decision&&<fieldset className="de-scenario-branch">
      <legend>{nodeName(gateway)} · visit {decision.occurrence}</legend>
      <p>{inclusive?'Choose one or more outgoing flows.':'Choose one outgoing flow.'}</p>
      {decision.available_flows.map(id=>{
       const edge=edgesById.get(id);
       return <label key={id}>
        <input type={inclusive?'checkbox':'radio'} name={branchName} checked={flows.includes(id)} onChange={()=>chooseFlow(id)}/>
        <span><strong>{flowName(edge)}</strong> → {nodeName(nodesById.get(edge.target))}
         {id===gateway.metadata.bpmn?.defaultFlow&&<small>Declared default</small>}
         {edge.metadata.bpmn?.condition&&<small>Condition text · {edge.metadata.bpmn.condition}</small>}
        </span>
       </label>;
      })}
      <button type="button" className="de-primary" disabled={!flows.length} onClick={continueTrace}>Continue trace</button>
     </fieldset>}
     {result.waiting.length>0&&<details open={result.status==='deadlock'}>
      <summary>Waiting joins ({result.waiting.length})</summary>
      <ul>{result.waiting.map(item=><li key={item.node+':'+(item.occurrence??0)}>
       {nodeName(nodesById.get(item.node))}{item.occurrence>1?' · visit '+item.occurrence:''} · {item.flows.map(({flow,tokens})=>
        flowName(edgesById.get(flow))+': '+(tokens?tokens+' waiting':'awaited')).join(', ')}
      </li>)}</ul>
     </details>}
     {result.pending.length>0&&<p>{result.pending.length} pending {result.pending.length===1?'event':'events'}</p>}
     <table className="de-scenario-events">
      <caption>Event timeline</caption>
      <thead><tr><th scope="col">Time (ms)</th><th scope="col">Event</th><th scope="col">Diagram node</th></tr></thead>
      <tbody>{result.trace.slice(page*pageSize,(page+1)*pageSize).map(event=><tr key={event.sequence}>
       <td>{event.time_ms}</td><td>{eventLabels[event.phase]}
        {event.next_flows.length>0&&<small>Via {event.next_flows.map(id=>flowName(edgesById.get(id))).join(', ')}</small>}
       </td>
       <td><button type="button" disabled={!canSelectNode(event.node)}
        aria-label={'Select '+nodeName(nodesById.get(event.node))+' on diagram'}
        onClick={()=>pickNode(event.node)}>{nodeName(nodesById.get(event.node))}</button></td>
      </tr>)}</tbody>
     </table>
     {lastPage>0&&<nav className="de-scenario-pagination" aria-label="Timeline pages">
      <button type="button" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</button>
      <span role="status">Events {page*pageSize+1}–{Math.min((page+1)*pageSize,result.trace.length)} of {result.trace.length}</span>
      <button type="button" disabled={page===lastPage} onClick={()=>setPage(page+1)}>Next</button>
     </nav>}
    </>}
   </>}
  </div>
  {(!current||result)&&<footer>
   {current?<button type="button" onClick={()=>download(report)}>Download trace</button>:
    <button type="button" className="de-primary" onClick={reset}>Start new scenario</button>}
  </footer>}
 </Dialog>;
}

export function BpmnScenario({diagram,openVersion,...props}){
 const [session,setSession]=useState(null);
 const [visible,setVisible]=useState(false);
 const trigger=useRef(null);
 const available=useMemo(()=>diagram.nodes.some(node=>node.NodeContentParams.kind==='bpmn-start'),[diagram.nodes]);
 useEffect(()=>{if(!available)setVisible(false);},[available]);
 const target=trigger.current?.closest('.de-app');
 const current=session?.nodes===diagram.nodes&&session.edges===diagram.edges&&session.openVersion===openVersion;
 const reset=()=>setSession({id:diagram.id,nodes:diagram.nodes,edges:diagram.edges,openVersion,version:(session?.version??0)+1});
 const close=()=>{
  setVisible(false);
  requestAnimationFrame(()=>trigger.current?.focus());
 };
 if(!available)return null;
 return <>
  <button type="button" ref={trigger} className="de-workflow-trigger" data-studio-command="Diagram"
   aria-haspopup="dialog" onClick={()=>{if(!current)reset();setVisible(true);}}>Trace workflow</button>
  {session&&target&&createPortal(
   <Scenario key={session.version} {...props} source={session} current={current} reset={reset} close={close} visible={visible}/>,
   target,
  )}
 </>;
}
