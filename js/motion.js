export const motionField = 'diagramEngineMotion';

const timeLimit = 86_400;
const trackLimit = 256;
const sampleLimit = 20_000;
const namePattern = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const hexColor = /^#[0-9a-f]{6}$/i;
export const motionProperties = {
 node: new Set(['x','y','width','height','rotation','scale','opacity','fill','stroke','label','value',
  'visible','vertices']),
 edge: new Set(['opacity','stroke','label','value','visible','waypoints']),
};

function refuse(message) {
 throw Error('DIAGRAMENGINE: Motion '+message);
}

function finite(value) {
 if(typeof value!=='number'||!Number.isFinite(value))refuse('needs a finite number');
 return value;
}

function bounded(value,first,last,description) {
 if(finite(value)<first||value>last)refuse(description);
 return value;
}

function fields(record,names,description) {
 if(!record||typeof record!=='object'||Array.isArray(record)||
    Object.keys(record).length!==names.length||names.some(name=>!Object.hasOwn(record,name)))
  refuse(description);
}

function sequence(value,maximum,description) {
 if(!Array.isArray(value)||value.length>maximum)refuse(description);
 return value;
}

function name(value) {
 if(typeof value!=='string'||!namePattern.test(value))refuse('names must be short identifiers');
 return value;
}

function text(value,maximum=120) {
 if(typeof value!=='string'||value.length>maximum)refuse('text exceeds its declared bounds');
 return value;
}

function key(value) {
 if(typeof value==='string')return 's:'+value;
 if(Number.isSafeInteger(value))return 'n:'+String(value);
 refuse('requires an original typed target identity');
}

function mode(value) {
 if(value!=='linear'&&value!=='step')refuse('interpolation must be linear or step');
 return value;
}

function modulo(a,b) {
 if(b<=0)refuse('modulo requires a positive period');
 const remainder=a%b;
 return remainder<0?remainder+b:remainder;
}

const mathOperations = new Map([
 ['add', [2,(a,b)=>a+b]], ['sub', [2,(a,b)=>a-b]], ['mul', [2,(a,b)=>a*b]], ['div', [2,(a,b)=>a/b]],
 ['neg', [1,a=>-a]], ['sin', [1,Math.sin]], ['cos', [1,Math.cos]], ['sqrt', [1,Math.sqrt]],
 ['atan2', [2,Math.atan2]], ['abs', [1,Math.abs]], ['floor', [1,Math.floor]],
 ['min', [2,Math.min]], ['max', [2,Math.max]], ['mod', [2,modulo]],
 ['lt', [2,(a,b)=>a<b]], ['lte', [2,(a,b)=>a<=b]],
]);

const crankComponents = new Set(['pin_lateral','pin_axial','piston_axial','piston_displacement','rod_angle','rod_axial']);

function sliderCrank(component,angle,radius,length) {
 if(radius<=0||length<=radius)refuse('slider-crank needs a positive radius and a longer connecting rod');
 const lateral=radius*Math.sin(angle),axial=radius*Math.cos(angle);
 const rise=length*Math.sqrt(1-(lateral/length)**2);
 switch(component){
 case 'pin_lateral':return lateral;
 case 'pin_axial':return axial;
 case 'piston_axial':return axial+rise;
 case 'piston_displacement':return radius-axial+(lateral/length)*lateral/(1+rise/length);
 case 'rod_angle':return Math.atan2(rise,lateral);
 case 'rod_axial':return rise;
 }
}

function camLift(angle,opening,duration,peak,period) {
 if(period<=0||duration<=0||duration>period||peak<0)
  refuse('cam lift requires a nonnegative lift and an opening interval within a positive period');
 const phase=modulo(angle-opening,period);
 if(phase>=duration)return 0;
 const rise=Math.sin(Math.PI*phase/duration);
 return peak*rise*rise;
}

const poseComponents = new Set(['x','y','rotation']);
const fourBarComponents = new Set(['crank_pin_x','crank_pin_y','rocker_pin_x','rocker_pin_y',
 'coupler_angle','rocker_angle']);

function rigidPose(component,originX,originY,angle,offsetX,offsetY,localAngle) {
 if(component==='rotation')return angle+localAngle;
 const sine=Math.sin(angle),cosine=Math.cos(angle);
 return component==='x'?originX+(offsetX*cosine-offsetY*sine):originY+(offsetX*sine+offsetY*cosine);
}

const jointOperations = new Map([
 ['fixed-joint',[6,rigidPose]],
 ['revolute-joint',[5,(component,angle,x,y,dx,dy)=>rigidPose(component,x,y,angle,dx,dy,0)]],
 ['prismatic-joint',[4,(component,distance,angle,x,y)=>rigidPose(component,x,y,angle,distance,0,0)]],
]);

function fourBar(component,assembly,angle,ground,crank,coupler,rocker) {
 const lengths=[ground,crank,coupler,rocker];
 if(lengths.some(length=>length<=0))refuse('four-bar needs four positive link lengths');
 // Use ratios within the triangle to avoid squaring supplied link lengths.
 const scale=Math.max(...lengths);
 const [g,c,b,r]=lengths.map(length=>length/scale);
 if(!g||!c||!b||!r)refuse('four-bar link proportions exceed numeric resolution');
 const crankX=c*Math.cos(angle),crankY=c*Math.sin(angle);
 const dx=g-crankX,dy=-crankY,distance=Math.hypot(dx,dy);
 if(!distance)refuse('four-bar crank pin and rocker pivot coincide');
 const sum=b+r;
 // Calculate the signed length difference before normalization to retain near-equal lengths.
 const outer=distance/sum,inner=((coupler-rocker)/scale)/distance;
 const tolerance=4*Number.EPSILON;
 if(outer>1+tolerance||Math.abs(inner)>1+tolerance)refuse('four-bar cannot close at this crank angle');
 const chordRatio=Math.min(1,outer),skew=Math.max(-1,Math.min(1,inner));
 const along=(distance+skew*sum)/2;
 const height=(assembly==='open'?1:-1)*sum/2*
  Math.sqrt((1-chordRatio)*(1+chordRatio)*(1-skew)*(1+skew));
 const ux=dx/distance,uy=dy/distance;
 const couplerX=along*ux-height*uy,couplerY=along*uy+height*ux;
 switch(component){
 case 'crank_pin_x':return crankX*scale;
 case 'crank_pin_y':return crankY*scale;
 case 'rocker_pin_x':return (crankX+couplerX)*scale;
 case 'rocker_pin_y':return (crankY+couplerY)*scale;
 case 'coupler_angle':return Math.atan2(couplerY,couplerX);
 case 'rocker_angle':return Math.atan2((along-distance)*uy+height*ux,(along-distance)*ux-height*uy);
 }
}

function compileExpression(value,parameters,signals,events,limit,depth=0) {
 if(++limit.count>8192||depth>22)refuse('expression exceeds the supported complexity');
 if(typeof value==='number'){finite(value);return ()=>value;}
 if(typeof value==='boolean'||typeof value==='string'){if(typeof value==='string')text(value,240);return ()=>value;}
 if(!Array.isArray(value)||typeof value[0]!=='string')refuse('expression must use an explicit operation');
 const [operation,...args]=value;
 if(operation==='time'&&!args.length)return context=>context.time;
 if((operation==='parameter'||operation==='signal')&&args.length===1){
  const variable=name(args[0]),members=operation==='parameter'?parameters:signals;
  if(!members.has(variable))refuse('expression references undeclared '+operation+' '+variable);
  return context=>context[operation].get(variable);
 }
 if(operation==='event'&&args.length===1){
  const id=name(args[0]),event=events.get(id);
  if(!event)refuse('expression references undeclared event '+id);
  return context=>context.time>=event.time;
 }
 const compile=item=>compileExpression(item,parameters,signals,events,limit,depth+1);
 if(operation==='points'&&args.length<=64&&args.length%2===0){
  const inputs=args.map(compile);
  return context=>Array.from({length:inputs.length/2},(_,index)=>[
   finite(inputs[2*index](context)),finite(inputs[2*index+1](context)),
  ]);
 }
 if(operation==='if'&&args.length===3){
  const [condition,yes,no]=args.map(compile);
  return context=>{
   const test=condition(context);
   if(typeof test!=='boolean')refuse('conditional requires a Boolean comparison');
   return (test?yes:no)(context);
  };
 }
 if(operation==='slider-crank'&&args.length===4&&crankComponents.has(args[0])){
  const [component,...operands]=args,inputs=operands.map(compile);
  return context=>finite(sliderCrank(component,...inputs.map(input=>finite(input(context)))));
 }
 if(operation==='cam-lift'&&args.length===5){
  const inputs=args.map(compile);
  return context=>finite(camLift(...inputs.map(input=>finite(input(context)))));
 }
 const joint=jointOperations.get(operation);
 if(joint&&args.length===joint[0]+1&&poseComponents.has(args[0])){
  const [component,...operands]=args,inputs=operands.map(compile);
  return context=>finite(joint[1](component,...inputs.map(input=>finite(input(context)))));
 }
 if(operation==='four-bar'&&args.length===7&&fourBarComponents.has(args[0])&&
    (args[1]==='open'||args[1]==='crossed')){
  const [component,assembly,...operands]=args,inputs=operands.map(compile);
  return context=>finite(fourBar(component,assembly,...inputs.map(input=>finite(input(context)))));
 }
 const contract=mathOperations.get(operation);
 if(!contract||args.length!==contract[0])refuse('unknown operation or argument count for '+operation);
 const inputs=args.map(compile);
 return context=>{
  const result=contract[1](...inputs.map(input=>finite(input(context))));
  return typeof result==='boolean'?result:finite(result);
 };
}

function valueFor(property,value) {
 if(property==='visible'){
  if(typeof value!=='boolean')refuse('visibility needs a Boolean');
 }else if(property==='label')text(value,1000);
 else if(property==='fill'||property==='stroke'){
  if(typeof value!=='string'||!hexColor.test(value))refuse('color must use six hexadecimal RGB digits');
 }else if(property==='vertices'||property==='waypoints'){
  sequence(value,32,'geometry must be a sequence of at most 32 coordinate pairs');
  if(property==='vertices'&&value.length<3)refuse('a polygon needs at least three vertices');
  for(const pair of value){
   if(!Array.isArray(pair)||pair.length!==2)refuse('geometry must contain coordinate pairs');
   for(const coordinate of pair)bounded(coordinate,property==='vertices'?0:-1e9,property==='vertices'?1:1e9,
    'geometry coordinate is outside its supported range');
  }
  if(property==='vertices'){
   const area=value.reduce((sum,[x,y],i)=>{
    const [a,b]=value[(i+1)%value.length];
    return sum+x*b-y*a;
   },0);
   if(Math.abs(area)<1e-8)refuse('polygon vertices must enclose a nonzero area');
  }
 }else if(property==='opacity')bounded(value,0,1,'opacity must be between zero and one');
 else if(property==='width'||property==='height')bounded(value,1,10_000,'size must be between 1 and 10,000');
 else if(property==='scale')bounded(value,.01,100,'scale must be between 0.01 and 100');
 else if(property==='x'||property==='y')bounded(value,-1e9,1e9,'position is outside its supported range');
 else finite(value);
 return value;
}

function between(a,b,fraction) {
 if(a===b)return a;
 if(typeof a==='number')return a*(1-fraction)+b*fraction;
 if(typeof a==='string'){
  const parts=[1,3,5].map(i=>Math.round(between(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),fraction)));
  return '#'+parts.map(channel=>channel.toString(16).padStart(2,'0')).join('');
 }
 return a.map((part,i)=>between(part,b[i],fraction));
}

function compileSamples(records,interpolation,duration,property,budget) {
 sequence(records,4096,'has too many keyframes in one channel');
 budget.samples+=records.length;
 if(!records.length||budget.samples>sampleLimit)refuse('requires keyframes within the supported sample budget');
 mode(interpolation);
 if(interpolation==='linear'&&(property==='visible'||property==='label'))
  refuse('visibility and label tracks require step interpolation');
 let previous=-Infinity;
 const normalized=records.map(record=>{
  fields(record,['time','value'],'keyframes require time and value');
  const time=bounded(record.time,0,duration,'keyframe is outside the timeline');
  if(time<=previous)refuse('keyframe times must be strictly increasing');
  previous=time;
  const value=valueFor(property,record.value);
  if(Array.isArray(value)&&interpolation==='linear'&&value.length!==records[0].value.length)
   refuse('linear geometry keyframes must have the same number of coordinate pairs');
  return {time,value};
 });
 return time=>{
  let first=0,last=normalized.length;
  while(first<last){
   const middle=Math.floor((first+last)/2);
   if(normalized[middle].time<=time)first=middle+1;
   else last=middle;
  }
  const before=normalized[Math.max(0,first-1)],after=normalized[first];
  if(!first||!after||time===before.time||interpolation==='step')return before.value;
  return between(before.value,after.value,(time-before.time)/(after.time-before.time));
 };
}

function compileVariables(variables) {
 const result=new Map();
 for(const variable of sequence(variables,64,'has too many parameters')){
  fields(variable,['name','value','minimum','maximum','label','unit'],'parameter record is incomplete');
  const id=name(variable.name);
  if(result.has(id))refuse('parameter name is duplicated: '+id);
  const minimum=finite(variable.minimum),maximum=finite(variable.maximum);
  if(minimum>maximum)refuse('parameter minimum exceeds maximum: '+id);
  bounded(variable.value,minimum,maximum,'default is outside the declared range for '+id);
  text(variable.label);
  text(variable.unit,24);
  result.set(id,variable);
 }
 return result;
}

function compileTrack(track,index,targets,duration,parameters,signals,events,budget) {
 fields(track,['kind','target','property','keyframes','expression','interpolation','prefix','suffix','decimals'],
  'track record is incomplete');
 const {kind,target,property,interpolation,expression,keyframes,prefix,suffix,decimals}=track;
 if(!Object.hasOwn(motionProperties,kind)||!motionProperties[kind].has(property))
  refuse('unsupported property for the selected object');
 const identity=key(target);
 const object=index[kind].get(identity);
 if(!object)refuse('target is absent: '+JSON.stringify(target));
 if(property==='vertices'&&object.NodeParams.shape!=='polygon')refuse('vertices require a polygon');
 const subject=kind+' '+identity+' '+(property==='value'?'label':property);
 if(targets.has(subject))refuse('duplicate track for '+property+' on '+JSON.stringify(target));
 targets.add(subject);
 text(prefix,40);
 text(suffix,40);
 if(!Number.isInteger(decimals)||decimals<0||decimals>8)refuse('decimals must be an integer from zero to eight');
 if(property!=='value'&&(prefix||suffix||decimals))refuse('formatting requires an indicator value track');
 mode(interpolation);
 if(expression!==null&&(!Array.isArray(keyframes)||keyframes.length))
  refuse('track must choose one expression or a set of keyframes');
 const sampler=expression===null?compileSamples(keyframes,interpolation,duration,property,budget):
  compileExpression(expression,parameters,signals,events,budget);
 return {kind,target,property,
  sample:context=>valueFor(property,sampler(expression===null?context.time:context)),
  display:property==='value'?value=>prefix+value.toFixed(decimals)+suffix:null};
}

export function compileMotion(document,definition=document.metadata[motionField]) {
 const timelineFields=['version','duration','fps','rate','loop','parameters','signals','tracks','events'];
 if(definition&&Object.hasOwn(definition,'clock'))timelineFields.push('clock');
 fields(definition,timelineFields,'requires a typed versioned timeline');
 if(definition.version!==1)refuse('timeline version is unsupported');
 const duration=bounded(definition.duration,.001,timeLimit,'duration must be between 0.001 and 86,400 seconds');
 if(!Number.isInteger(definition.fps)||definition.fps<1||definition.fps>120)
  refuse('step rate must be an integer from 1 to 120');
 bounded(definition.rate,.01,16,'playback rate must be between 0.01 and 16');
 if(typeof definition.loop!=='boolean')refuse('loop must be Boolean');
 const parameters=compileVariables(definition.parameters);
 const clock=definition.clock;
 if(clock!==undefined){
  fields(clock,['parameter','reference'],'clock needs a speed parameter and its reference value');
  const variable=parameters.get(name(clock.parameter));
  if(!variable)refuse('clock speed parameter must be declared');
  bounded(clock.reference,.000001,1e9,'clock reference must be between 0.000001 and one billion');
  if(variable.minimum<0||variable.maximum/clock.reference>1e6)
   refuse('clock speed range must be nonnegative and at most one million times the reference');
 }
 const signals=new Map(),budget={samples:0,count:0};
 for(const signal of sequence(definition.signals,64,'has too many external signals')){
  fields(signal,['name','keyframes','interpolation'],'signal record is incomplete');
  const id=name(signal.name);
  if(signals.has(id)||parameters.has(id))refuse('signal name is duplicated: '+id);
  signals.set(id,compileSamples(signal.keyframes,signal.interpolation,duration,'value',budget));
 }
 const eventIndex=new Map();
 const events=sequence(definition.events,512,'has too many events').map(event=>{
  fields(event,['name','time','label'],'event needs a name, time and label');
  const id=name(event.name);
  if(eventIndex.has(id))refuse('event name is duplicated: '+id);
  eventIndex.set(id,event);
  bounded(event.time,0,duration,'event is outside the timeline');
  text(event.label);
  return event;
 }).sort((a,b)=>a.time-b.time);
 const index={node:new Map(document.nodes.map(record=>[key(record.id),record])),
  edge:new Map(document.edges.map(record=>[key(record.id),record]))};
 const targets=new Set();
 const tracks=sequence(definition.tracks,trackLimit,'has too many tracks').map(track=>
  compileTrack(track,index,targets,duration,parameters,signals,eventIndex,budget));
 if(!tracks.length&&!events.length)refuse('requires at least one track or event');
 return {definition,parameters,signals,tracks,events};
}

// The authored coordinate stays the same when a speed changes. Only future
// wall-clock intervals use the newly selected playback rate.
export function motionRate(plan,overrides,rate) {
 const clock=plan.definition.clock;
 if(!clock)return rate;
 const variable=plan.parameters.get(clock.parameter);
 return rate*(Object.hasOwn(overrides,clock.parameter)?overrides[clock.parameter]:variable.value)/clock.reference;
}

function supplied(overrides,declared,description) {
 if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))refuse(description+' must be a named record');
 for(const id of Object.keys(overrides))if(!declared.has(id))refuse('unknown '+description+' '+id);
 return overrides;
}

export function sampleMotion(plan,time,overrides={},live={}) {
 bounded(time,0,plan.definition.duration,'time is outside the timeline');
 supplied(overrides,plan.parameters,'parameter');
 supplied(live,plan.signals,'signal');
 const parameter=new Map([...plan.parameters].map(([id,{value,minimum,maximum}])=>[id,
  Object.hasOwn(overrides,id)?bounded(overrides[id],minimum,maximum,'override is outside the range for '+id):value]));
 const signal=new Map([...plan.signals].map(([id,sample])=>[id,Object.hasOwn(live,id)?finite(live[id]):sample(time)]));
 const context={time,parameter,signal};
 const changes=plan.tracks.map(({kind,target,property,sample,display})=>{
  const value=sample(context);
  return {kind,target,property,value,...(display?{label:display(value)}:{})};
 });
 return {time,parameters:Object.fromEntries(parameter),signals:Object.fromEntries(signal),changes,
  events:plan.events.filter(event=>event.time<=time)};
}

export function replaceMotion(document,timeline) {
 if(timeline===undefined)refuse('requires an explicit timeline or null');
 const metadata={...document.metadata};
 if(timeline===null)delete metadata[motionField];
 else{
  sampleMotion(compileMotion(document,timeline),0);
  metadata[motionField]=timeline;
 }
 return {...document,metadata};
}

export function renameMotionTarget(document,kind,target,replacement) {
 const timeline=document.metadata[motionField];
 if(!timeline)return;
 for(const track of timeline.tracks)
  if(track.kind===kind&&key(track.target)===key(target))track.target=replacement;
}

export function pruneMotionTargets(document) {
 const timeline=document.metadata[motionField];
 if(!timeline)return;
 const ids={node:new Set(document.nodes.map(node=>key(node.id))),edge:new Set(document.edges.map(edge=>key(edge.id)))};
 timeline.tracks=timeline.tracks.filter(track=>ids[track.kind].has(key(track.target)));
 if(!timeline.tracks.length&&!timeline.events.length)delete document.metadata[motionField];
}
