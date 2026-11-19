import {bpmnModel} from './bpmn';
import {fail} from './model';

const problem=message=>fail('BPMN trace: '+message);
const has=(record,fields)=>record&&typeof record==='object'&&!Array.isArray(record)&&
 Object.keys(record).length===fields.length&&fields.every(field=>Object.hasOwn(record,field));
const chooseKinds=new Set(['bpmn-gateway','bpmn-inclusive-gateway']);

function timerMilliseconds(node) {
 const duration=node.metadata.bpmn.timerDuration;
 const parts=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.(\d+))?S)?)?$/.exec(duration);
 if(!parts)problem('Timer at '+node.id+' needs a literal day/time duration');
 const fraction=(parts[5]||'').replace(/0+$/,'');
 if(fraction.length>3)problem('Timer at '+node.id+' needs whole-millisecond precision');
 const value=parts.slice(1,5).reduce((ms,part,i)=>ms+BigInt(part||'0')*[86400000n,3600000n,60000n,1000n][i],0n)
  +BigInt(fraction.padEnd(3,'0'));
 if(value>BigInt(Number.MAX_SAFE_INTEGER))problem('Timer at '+node.id+' exceeds the trace clock');
 return Number(value);
}

function supported(model) {
 const timers=new Map();
 for(const node of model.nodes.values()) {
  const kind=node.NodeContentParams.kind;
  const {incoming,outgoing}=model.counts.get(node.id);
  if(kind==='bpmn-inclusive-gateway'&&incoming.length>1)
   problem('Inclusive joins are outside the trace scope at '+node.id);
  if(kind==='bpmn-parallel-gateway'&&incoming.length>1&&outgoing.length>1)
   problem('Use distinct parallel split and join objects at '+node.id);
  if(['bpmn-start','bpmn-task'].includes(kind)&&(outgoing.length!==1||
     model.edges.get(outgoing[0]).metadata.bpmn?.condition!==undefined))
   problem('Use one unconditional flow or an explicit downstream gateway at '+node.id);
  if(kind==='bpmn-timer-catch')timers.set(node.id,timerMilliseconds(node));
 }
 return timers;
}

function indexScenario(model,decisions,timings) {
 if(!Array.isArray(decisions)||!Array.isArray(timings))problem('Supply decision and task-time sequences');
 const choices=new Map(),durations=new Map();
 for(const choice of decisions) {
  if(!has(choice,['gateway','flows','occurrence'])||!Number.isSafeInteger(choice.occurrence)||choice.occurrence<1||
    !Array.isArray(choice.flows)||!choice.flows.length||new Set(choice.flows).size!==choice.flows.length)
   problem('Supply distinct flows and a positive occurrence in each BpmnDecision');
  const node=model.nodes.get(choice.gateway),kind=node?.NodeContentParams.kind;
  const outgoing=model.counts.get(choice.gateway)?.outgoing;
  if(!chooseKinds.has(kind)||outgoing.length<2||
    (kind==='bpmn-gateway'&&choice.flows.length!==1)||choice.flows.some(id=>!outgoing.includes(id))||
    (choice.flows.length>1&&choice.flows.includes(node.metadata.bpmn?.defaultFlow)))
   problem('Invalid declared decision at '+String(choice.gateway));
  const used=choices.get(choice.gateway)??new Map();
  if(used.has(choice.occurrence))problem('Duplicate occurrence at '+choice.gateway);
  const selected=new Set(choice.flows);
  used.set(choice.occurrence,outgoing.filter(id=>selected.has(id)));
  choices.set(choice.gateway,used);
 }
 for(const timing of timings) {
  if(!has(timing,['task','milliseconds'])||!Number.isSafeInteger(timing.milliseconds)||timing.milliseconds<0||
    model.nodes.get(timing.task)?.NodeContentParams.kind!=='bpmn-task'||durations.has(timing.task))
   problem('Supply one nonnegative whole-millisecond BpmnTaskTime per task');
  durations.set(timing.task,timing.milliseconds);
 }
 return {choices,durations};
}

// Logical time and authored insertion order make concurrent arrivals reproducible.
function schedule() {
 const values=[];
 const before=(a,b)=>a.at<b.at||a.at===b.at&&a.order<b.order;
 let order=0;
 return {
  get count(){return values.length;},
  add(token){
   const item={...token,order:order++};
   let i=values.length;
   values.push(item);
   while(i>0){
    const parent=(i-1)>>1;
    if(!before(item,values[parent]))break;
    values[i]=values[parent];i=parent;
   }
   values[i]=item;
  },
  take(){
   const first=values[0],last=values.pop();
   if(values.length){
    let i=0;
    while(i*2+1<values.length){
     let child=i*2+1;
     if(child+1<values.length&&before(values[child+1],values[child]))child++;
     if(!before(values[child],last))break;
     values[i]=values[child];i=child;
    }
    values[i]=last;
   }
   return first;
  },
  pending(){return [...values].sort((a,b)=>a.at-b.at||a.order-b.order).map(({order,...value})=>value);},
 };
}

export function traceBpmn(document,start,decisions,timings,maxEvents) {
 if(!Number.isSafeInteger(maxEvents)||maxEvents<1||maxEvents>20000)
  problem('max_events must be between 1 and 20000');
 const model=bpmnModel(document),timers=supported(model);
 const {choices,durations}=indexScenario(model,decisions,timings);
 if(start===null&&model.starts.length===1)start=model.starts[0];
 if(!model.starts.includes(start))problem('Choose one declared start event');
 const queue=schedule(),trace=[],visits=new Map(),joins=new Map(),ends=[];
 let status='completed',decision=null,time=0;
 queue.add({node:start,flow:null,at:0,phase:'arrival'});
 function release(flows,at) {
  if(queue.count+flows.length>20000) {status='limit_reached';return;}
  for(const flow of flows)queue.add({node:model.edges.get(flow).target,flow,at,phase:'arrival'});
 }
 function record(node,flow,phase,next=[]) {
  trace.push({sequence:trace.length+1,time_ms:time,node,flow,phase,next_flows:next});
 }
 function dwell(node,flow,duration) {
  const at=time+duration;
  if(!Number.isSafeInteger(at))problem('Combined duration exceeds the exact trace clock');
  if(queue.count>=20000){status='limit_reached';return;}
  queue.add({node,flow,at,phase:'completion'});
 }
 while(queue.count&&status==='completed') {
  if(trace.length===maxEvents){status='limit_reached';break;}
  const event=queue.take(),{node,flow,phase}=event;
  const kind=model.nodes.get(node).NodeContentParams.kind,{incoming,outgoing}=model.counts.get(node);
  time=event.at;
  if(phase==='completion'){
   record(node,flow,kind==='bpmn-timer-catch'?'timer_fired':'task_completed',outgoing);
   release(outgoing,time);
  }else if(kind==='bpmn-task'||kind==='bpmn-timer-catch'){
   record(node,flow,kind==='bpmn-timer-catch'?'timer_started':'task_started');
   dwell(node,flow,timers.get(node)??durations.get(node)??0);
  }else if(kind==='bpmn-end'){
   record(node,flow,'end');
   ends.push({node,time_ms:time});
  }else if(chooseKinds.has(kind)&&outgoing.length>1) {
   const occurrence=(visits.get(node)||0)+1;
   visits.set(node,occurrence);
   const selected=choices.get(node)?.get(occurrence);
   if(!selected){
    status='decision_required';
    decision={gateway:node,occurrence,available_flows:outgoing};
    record(node,flow,'decision_required');
   }else{
    record(node,flow,'decision',selected);
    release(selected,time);
   }
  }else if(kind==='bpmn-parallel-gateway'&&incoming.length>1) {
   const arrived=joins.get(node)??new Map();
   arrived.set(flow,(arrived.get(flow)||0)+1);
   joins.set(node,arrived);
   if(incoming.every(id=>arrived.get(id)>0)){
    for(const id of incoming)arrived.set(id,arrived.get(id)-1);
    record(node,flow,'parallel_join',outgoing);
    release(outgoing,time);
   }else record(node,flow,'parallel_wait');
  }else{
   record(node,flow,kind==='bpmn-start'?'start':kind==='bpmn-parallel-gateway'?'parallel_split':'merge',outgoing);
   release(outgoing,time);
  }
 }
 const waiting=[...joins].flatMap(([node,tokens])=>{
  const incoming=model.counts.get(node).incoming;
  return incoming.some(flow=>tokens.get(flow)>0)?[{node,flows:incoming.map(flow=>({flow,tokens:tokens.get(flow)||0}))}]:[];
 });
 if(status==='completed'&&waiting.length)status='deadlock';
 return {status,start,elapsed_ms:time,trace,ends,decision,waiting,pending:queue.pending(),
  authored_decisions:decisions.length};
}
