import {defaults,fail,newEdge,newNode,validate} from './model';

const examples={
 approval:{
  title:'Approval workflow',
  nodes:[['request','Submit request',32,180],['review','Review request',280,180],
         ['decision','Approve?',530,180,'diamond'],['approved','Record approval',820,76,'document'],
         ['revision','Request revisions',820,285,'document']],
  links:[['request','review'],['review','decision'],['decision','approved','Yes'],['decision','revision','No']]
 },
 pipeline:{
  title:'Prepared data pipeline',
  nodes:[['source','Prepared observations',35,130,'database'],['validate','Validate schema',280,130],
         ['archive','Archive validated rows',530,130,'database'],['report','Publish report',790,130,'document']],
  links:[['source','validate'],['validate','archive'],['archive','report']]
 },
 experiment:{
  title:'Experiment and review',
  nodes:[['collection','Collection',28,32,'group'],['analysis','Analysis and review',590,32,'group'],
         ['input','Record observations',35,90,'document','collection'],['store','Store observations',255,90,'database','collection'],
         ['evaluate','Review supplied results',35,90,'roundrect','analysis'],['record','Publish methods',255,90,'document','analysis']],
  links:[['input','store'],['store','evaluate'],['evaluate','record']]
 }
};
Object.assign(examples,{
 incident:{
  title:"Incident triage and resolution",
  nodes:[["signal","Receive incident",36,160],
         ["triage","Escalate?",290,160,"diamond"],
         ["respond","Activate response",560,35],
         ["local","Resolve locally",560,275],
         ["close","Record resolution",840,160,"document"]],
  links:[["signal","triage"],["triage","respond","Yes"],["triage","local","No"],["respond","close"],["local","close"]]
 },
 onboarding:{
  title:"Employee onboarding swimlanes",
  nodes:[["people","People operations",24,30,"group",null,1060,205],
         ["technology","IT and access",24,260,"group",null,1060,205],
         ["manager","Hiring manager",24,490,"group",null,1060,205],
         ["offer","Confirm start date",40,72,"document","people"],
         ["account","Provision identity",315,72,"roundrect","technology"],
         ["equipment","Prepare equipment",545,72,"roundrect","technology"],
         ["welcome","Hold first-day review",815,72,"roundrect","manager"]],
  links:[["offer","account"],["account","equipment"],["equipment","welcome"]]
 },
 organization:{
  title:"Operations organization",direction:"TB",
  nodes:[["director","Operations director",368,30],
         ["delivery","Delivery lead",140,195],
         ["quality","Quality lead",595,195],
         ["planning","Planning",32,365],
         ["field","Field operations",245,365],
         ["standards","Standards",485,365],
         ["audit","Audit",700,365]],
  links:[["director","delivery"],["director","quality"],["delivery","planning"],["delivery","field"],["quality","standards"],["quality","audit"]]
 },
 eligibility:{
  title:"Eligibility decision tree",direction:"TB",
  nodes:[["complete","Complete application?",360,35,"diamond"],
         ["qualified","Meets criteria?",120,235,"diamond"],
         ["request","Request documents",630,235,"document"],
         ["accept","Accept application",15,450],
         ["refuse","Record reason",260,450,"document"]],
  links:[["complete","qualified","Yes"],["complete","request","No"],["qualified","accept","Yes"],["qualified","refuse","No"]]
 },
 service:{
  title:"Service and data architecture",
  nodes:[["clients","Client applications",20,180],
         ["gateway","API gateway",280,180],
         ["identity","Identity service",545,35],
         ["api","Application service",545,205],
         ["store","Primary datastore",820,205,"database"],
         ["cache","Read cache",820,360,"database"]],
  links:[["clients","gateway"],["gateway","identity","Verify access"],["gateway","api","Route request"],["api","store"],["api","cache"]]
 },
 cloud:{
  title:"Cloud deployment zones",
  nodes:[["network","Private network",255,30,"group",null,890,530],
         ["zonea","Zone A",36,68,"group","network",365,360],
         ["zoneb","Zone B",480,68,"group","network",365,360],
         ["edge","Ingress gateway",24,210],
         ["app","Application A",76,108,"roundrect","zonea"],
         ["data","Replicated store",76,108,"database","zoneb"],
         ["backup","Backup worker",76,235,"roundrect","zoneb"]],
  links:[["edge","app"],["app","data"],["data","backup"]]
 },
 release:{
  title:"Release readiness workflow",
  nodes:[["candidate","Release candidate",25,170,"document"],
         ["tests","Run integration checks",285,48],
         ["docs","Review release notes",285,293,"document"],
         ["gate","Release approved?",570,170,"diamond"],
         ["ship","Publish release",850,48],
         ["revise","Resolve review items",850,293]],
  links:[["candidate","tests"],["candidate","docs"],["tests","gate"],["docs","gate"],["gate","ship","Yes"],["gate","revise","No"]]
 },
 dependencies:{
  title:"Application dependency map",
  nodes:[["application","Application",25,190],
         ["logic","Domain services",275,80],
         ["adapter","Data adapter",275,300],
         ["policy","Policy definitions",540,30,"document"],
         ["schema","Shared schema",540,225,"document"],
         ["storage","Storage driver",540,410,"database"]],
  links:[["application","logic"],["application","adapter"],["logic","policy"],["logic","schema"],["adapter","schema"],["adapter","storage"]]
 },
 handoff:{
  title:"Cross-team handoff",
  nodes:[["intake","Intake lane",25,30,"group",null,1110,208],
         ["delivery","Delivery lane",25,276,"group",null,1110,208],
         ["receive","Receive request",45,72,"roundrect","intake"],
         ["review","Review details",305,72,"roundrect","intake"],
         ["record","Record intake",755,72,"document","intake"],
         ["plan","Plan delivery",45,72,"roundrect","delivery"],
         ["publish","Publish outcome",755,72,"document","delivery"]],
  links:[["receive","review"],["review","record"],["plan","publish"]]
 }
});
export const templateNames=Object.keys(examples);
export const templateGroups={
 'Processes and decisions':['approval','incident','eligibility','release'],
 'Teams and handoffs':['onboarding','organization','handoff'],
 'Data and systems':['pipeline','experiment','service','cloud','dependencies']
};
export const templateLabel=name=>examples[name].title;

export function makeTemplate(name,title=null,appearance=null,id=null){
 if(typeof name!=='string'||!Object.hasOwn(examples,name))fail('Unknown template; choose '+templateNames.join(', '));
 const example=examples[name];
 const nodes=example.nodes.map(([id,label,x,y,shape='roundrect',parent=null,width=null,height=null])=>{
  const n=newNode(id,label,x,y,shape);
  n.NodeParams.parent=parent;
  if(shape==='group')n.NodeParams.width=475;
  if(width!==null)n.NodeParams.width=width;
  if(height!==null)n.NodeParams.height=height;
  return n;
 });
 const edges=example.links.map(([source,target,label=''],index)=>{
  const e=newEdge('flow-'+(index+1),source,target);
  e.label=label;
  e.EdgeParams.routing='orthogonal';
  return e;
 });
 const config=Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']
  .map(name=>[name,defaults(name)]));
 if(example.direction)config.LayoutParams.direction=example.direction;
 if(appearance!==null)config.ThemeParams=appearance;
 return validate({format:'DiagramEngine',version:6,id:id??'template-'+name,title:title??example.title,
  nodes,edges,metadata:{template:name},...config});
}
