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
 },
 'purchase-approval':{
  title:'Purchase approval across teams',
  bpmn:true,
  nodes:[
   ['requester','Requester',24,24,'group',null,1300,176],
   ['finance','Finance',24,224,'group',null,1300,176],
   ['procurement','Procurement',24,424,'group',null,1300,176],
   ['start','Start',33,61,'ellipse','requester',74,74,'bpmn-start'],
   ['submit','Submit purchase request',146,66,'roundrect','requester',198,66,'bpmn-task'],
   ['return','Return for revision',835,66,'roundrect','requester',188,66,'bpmn-task'],
   ['returned','End',1118,62,'ellipse','requester',74,74,'bpmn-end'],
   ['review','Check budget and policy',370,65,'roundrect','finance',202,70,'bpmn-task'],
   ['decision','Approve?',620,56,'diamond','finance',160,88,'bpmn-gateway'],
   ['issue','Issue purchase order',875,65,'roundrect','procurement',208,70,'bpmn-task'],
   ['issued','End',1168,63,'ellipse','procurement',74,74,'bpmn-end']
  ],
  links:[['start','submit'],['submit','review'],['review','decision'],['decision','return','No',{label_offset_y:28}],
   ['return','returned'],['decision','issue','Yes',{label_offset_y:28}],['issue','issued']]
 },
 'parallel-review':{
  title:'Parallel budget and risk review',
  bpmn:true,
  nodes:[
   ['requester','Requester',24,24,'group',null,1340,164],
   ['finance','Finance',24,212,'group',null,1340,164],
   ['risk','Risk review',24,400,'group',null,1340,164],
   ['start','Start',28,57,'ellipse','requester',74,74,'bpmn-start'],
   ['submit','Submit request',143,62,'roundrect','requester',176,64,'bpmn-task'],
   ['split','',374,64,'diamond','finance',68,60,'bpmn-parallel-gateway'],
   ['budget','Check budget',520,62,'roundrect','finance',170,64,'bpmn-task'],
   ['assess','Check risk',520,62,'roundrect','risk',170,64,'bpmn-task'],
   ['join','',808,64,'diamond','finance',68,60,'bpmn-parallel-gateway'],
   ['close','Record both reviews',960,62,'roundrect','finance',180,64,'bpmn-task'],
   ['end','End',1213,57,'ellipse','finance',74,74,'bpmn-end']
  ],
  links:[['start','submit'],['submit','split'],['split','budget'],['split','assess'],
   ['budget','join'],['assess','join'],['join','close'],['close','end']]
 },
 'order-erd':{
  title:'Order fulfillment data model',
  nodes:[
   ['customer','Customer',28,44,'rectangle',null,228,138,'erd-entity'],
   ['order','Order',370,44,'rectangle',null,228,166,'erd-entity'],
   ['shipment','Shipment',714,44,'rectangle',null,228,138,'erd-entity'],
   ['line','Order line',370,312,'rectangle',null,228,166,'erd-entity'],
   ['product','Product',28,312,'rectangle',null,228,138,'erd-entity'],
   ['carrier','Carrier',714,312,'rectangle',null,228,138,'erd-entity']
  ],
  details:{
   customer:'PK  customer_id\n       name\n       email',
   order:'PK  order_id\nFK  customer_id\n       created_at\n       status',
   shipment:'PK  shipment_id\nFK  order_id\nFK  carrier_id',
   line:'PK  order_line_id\nFK  order_id\nFK  product_id\n       quantity',
   product:'PK  product_id\n       sku\n       name',
   carrier:'PK  carrier_id\n       name\n       service_level'
  },
  ports:{
   order:[{id:'lines',side:'bottom',direction:'output'}],
   line:[{id:'order',side:'top',direction:'input'}],
   carrier:[{id:'shipments',side:'top',direction:'output'}],
   shipment:[{id:'carrier',side:'bottom',direction:'input'}]
  },
  links:[
   ['customer','order','1 to many'],
   ['order','shipment','1 to many'],
   ['order','line','1 to many',{source_port:'lines',target_port:'order'}],
   ['product','line','1 to many'],
   ['carrier','shipment','1 to many',{source_port:'shipments',target_port:'carrier'}]
  ]
 },
 'release-uml':{
  title:'Release workflow class diagram',
  nodes:[
   ['controller','ReleaseController',24,44,'rectangle',null,246,144,'uml-class'],
   ['service','ReleaseService',374,44,'rectangle',null,246,144,'uml-class'],
   ['repository','ReleaseRepository',724,44,'rectangle',null,246,144,'uml-class'],
   ['policy','ApprovalPolicy',24,305,'rectangle',null,246,144,'uml-class'],
   ['release','Release',374,305,'rectangle',null,246,144,'uml-class'],
   ['audit','AuditLog',724,305,'rectangle',null,246,144,'uml-class']
  ],
  details:{
   controller:'+ submit(candidate)\n+ getStatus(id)',
   service:'+ evaluate(candidate)\n+ publish(release)',
   repository:'+ find(id)\n+ save(release)',
   policy:'+ allows(candidate)\n+ explain(candidate)',
   release:'- id: ReleaseId\n- state: ReleaseState\n+ approve()',
   audit:'+ record(event)\n+ list(releaseId)'
  },
  links:[['controller','service','calls'],['service','repository','persists via'],['policy','release','evaluates'],['release','audit','records events']]
 },
 'strategy-map':{
  title:'Customer retention strategy',
  nodes:[
   ['goal','Improve customer retention',286,26,'roundrect',null,300,70],
   ['experience','Remove onboarding friction',32,190,'roundrect',null,232,70],
   ['support','Resolve issues sooner',321,190,'roundrect',null,232,70],
   ['value','Make progress visible',610,190,'roundrect',null,232,70],
   ['activation','Activation milestone',32,350,'note',null,232,68],
   ['resolution','Time to resolution',321,350,'note',null,232,68],
   ['adoption','Adoption milestones',610,350,'note',null,232,68]
  ],
  direction:'TB',
  links:[['goal','experience'],['goal','support'],['goal','value'],['experience','activation'],['support','resolution'],['value','adoption']]
 },
 'causal-hypothesis':{
  title:'Causal hypothesis with a confounder',
  nodes:[
   ['baseline','Baseline risk',310,30,'rectangle',null,190,68],
   ['exposure','Treatment exposure',30,245,'rectangle',null,190,68],
   ['mediator','Intermediate response',310,245,'rectangle',null,190,68],
   ['outcome','Measured outcome',590,245,'rectangle',null,190,68]
  ],
  ports:{
   baseline:[{id:'to-exposure',side:'bottom',offset:.25,direction:'output'},
             {id:'to-outcome',side:'bottom',offset:.75,direction:'output'}],
   exposure:[{id:'baseline',side:'top',direction:'input'}],
   outcome:[{id:'baseline',side:'top',direction:'input'}]
  },
  links:[['baseline','exposure','',{source_port:'to-exposure',target_port:'baseline',routing:'straight'}],
         ['baseline','outcome','',{source_port:'to-outcome',target_port:'baseline',routing:'straight'}],
         ['exposure','mediator'],['mediator','outcome']]
 }
});
Object.assign(examples,{
 'regional-network':{
  title:'Two-region network',
  nodes:[['users','Clients',24,170,'cloud'],['balancer','Traffic director',274,170],
    ['east','East gateway',535,38],['west','West gateway',535,302],
    ['primary','East cluster',800,38,'subprocess'],['replica','West cluster',800,302,'subprocess']],
  links:[['users','balancer'],['balancer','east'],['balancer','west'],['east','primary'],['west','replica']]
 },
 'forecast-review':{
  title:'Forecast release decision',
  nodes:[['orders','Released sales',20,42,'database'],['events','Promotion plan',20,278,'document'],
    ['forecast','Build forecast',282,160],['review','In range?',540,160,'diamond'],
    ['issue','Issue order',830,42,'terminator'],['check','Planner review',830,278,'subprocess']],
  links:[['orders','forecast'],['events','forecast'],['forecast','review'],['review','issue','Yes'],['review','check','No']]
 }
});
export const templateNames=Object.keys(examples);
export const templateGroups={
 'Processes and decisions':['approval','purchase-approval','parallel-review','incident','eligibility','release'],
 'Teams and handoffs':['onboarding','organization','handoff','strategy-map'],
 'Research and data':['causal-hypothesis','experiment','pipeline','forecast-review'],
 'Technical systems':['service','cloud','regional-network','dependencies','order-erd','release-uml']
};
export const templateLabel=name=>examples[name].title;

export function makeTemplate(name,title=null,appearance=null,id=null){
 if(typeof name!=='string'||!Object.hasOwn(examples,name))fail('Unknown template; choose '+templateNames.join(', '));
 const example=examples[name];
 const nodes=example.nodes.map(([id,label,x,y,shape='roundrect',parent=null,width=null,height=null,kind='plain'])=>{
  const n=newNode(id,label,x,y,shape);
  n.NodeParams.parent=parent;
  n.NodeContentParams.kind=kind;
  if(example.details?.[id])n.NodeContentParams.details=example.details[id];
  if(example.bpmn&&shape==='group')n.metadata.bpmn={type:'lane'};
  n.ports=(example.ports?.[id]||[]).map(port=>({...defaults('Port'),...port}));
  if(shape==='group')n.NodeParams.width=475;
  if(width!==null)n.NodeParams.width=width;
  if(height!==null)n.NodeParams.height=height;
  return n;
 });
 const edges=example.links.map(([source,target,label='',params={}],index)=>{
  const e=newEdge('flow-'+(index+1),source,target);
  e.label=label;
  Object.assign(e.EdgeParams,{routing:'orthogonal'},params);
  return e;
 });
 const config=Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']
  .map(name=>[name,defaults(name)]));
 if(example.direction)config.LayoutParams.direction=example.direction;
 if(appearance!==null)config.ThemeParams=appearance;
 return validate({format:'DiagramEngine',version:6,id:id??'template-'+name,title:title??example.title,
  nodes,edges,metadata:{template:name,...(example.bpmn?{bpmn:{targetNamespace:'https://diagramengine.local/bpmn'}}:{})},...config});
}
