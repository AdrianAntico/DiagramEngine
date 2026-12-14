import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {defaults,newNode,newEdge,positions,key,port,edgePorts,portPoint,routeContext,edgePath,validate,fail,validBpmnTimerDuration} from './model';

const namespaces={
 bpmn:'http://www.omg.org/spec/BPMN/20100524/MODEL',
 bpmndi:'http://www.omg.org/spec/BPMN/20100524/DI',
 dc:'http://www.omg.org/spec/DD/20100524/DC',
 di:'http://www.omg.org/spec/DD/20100524/DI',
 xsi:'http://www.w3.org/2001/XMLSchema-instance'
};
const types={
 startEvent:['ellipse','bpmn-start'],endEvent:['ellipse','bpmn-end'],
 intermediateCatchEvent:['ellipse','bpmn-timer-catch'],
 exclusiveGateway:['diamond','bpmn-gateway'],parallelGateway:['diamond','bpmn-parallel-gateway'],
 inclusiveGateway:['diamond','bpmn-inclusive-gateway'],task:['roundrect','bpmn-task'],
 userTask:['roundrect','bpmn-task'],manualTask:['roundrect','bpmn-task'],
 serviceTask:['roundrect','bpmn-task'],lane:['group','plain'],participant:['group','plain']
};
const fromKind={'bpmn-start':'startEvent','bpmn-end':'endEvent','bpmn-timer-catch':'intermediateCatchEvent','bpmn-gateway':'exclusiveGateway','bpmn-parallel-gateway':'parallelGateway','bpmn-inclusive-gateway':'inclusiveGateway','bpmn-task':'task'};
const gateways=['exclusiveGateway','parallelGateway','inclusiveGateway'];
const conditionalSources=['exclusiveGateway','inclusiveGateway','task','userTask','manualTask','serviceTask'];
const refusal=message=>fail('BPMN: '+message);
const identifier=value=>{
 if(typeof value!=='string'||!/^[A-Za-z_][A-Za-z0-9_.-]{0,95}$/.test(value))refusal('Expected a portable XML identity: '+String(value));
 return value;
};
const escapes={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;','\n':'&#10;','\r':'&#13;','\t':'&#9;'};
const xml=value=>{
 if(typeof value!=='string'||/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value))
  refusal('Expected XML-compatible text');
 return value.replace(/[&<>"'\n\r\t]/g,ch=>escapes[ch]);
};
const attr=(name,value)=>value===undefined||value===null?'':' '+name+'="'+xml(String(value))+'"';
const decimal=(value,label)=>{
 if(typeof value!=='string'||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value)||!Number.isFinite(Number(value)))
  refusal('Expected finite '+label);
 return Number(value);
};
const finite=(value,label)=>{
 if(typeof value!=='number'||!Number.isFinite(value))refusal('Expected finite '+label);
 return Object.is(value,-0)?'-0':String(value);
};
const field=(item,attrNames,childNames)=>{
 for(const name of Object.keys(item.attrs))if(!attrNames.includes(name))refusal('Unsupported '+item.name+' attribute '+name);
 for(const child of item.children)if(!childNames.includes(child.name))refusal('Unsupported '+item.name+' child '+child.name);
 if(item.text.trim()&&!childNames.includes('#text'))refusal('Unexpected text in '+item.name);
};
const entries=(item,name)=>item.children.filter(c=>c.name===name);
function single(item,name,required=true){
 const matches=entries(item,name);
 if(matches.length>1||required&&!matches.length)refusal('Expected '+(required?'one':'at most one')+' '+name+' in '+item.name);
 return matches[0];
}
function decodeText(value){
 return value.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);|&/g,(_match,name)=>{
  if(name===undefined)refusal('Unsupported or malformed XML entity');
  if(name[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[name];
  const point=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
  if(point>0x10ffff)refusal('Invalid XML character reference');
  const char=String.fromCodePoint(point);
  xml(char);
  return char;
 });
}
function parse(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)refusal('Invalid or unsafe XML');
 const parser=new XMLParser({preserveOrder:true,ignoreAttributes:false,ignoreDeclaration:true,
  parseTagValue:false,parseAttributeValue:false,trimValues:false,processEntities:false,cdataPropName:'#cdata'});
 function visit(raw,bindings){
  const tag=Object.keys(raw).find(k=>k!==':@');
  if(!tag||tag.startsWith('?')||tag.startsWith('#'))refusal('Unsupported XML content');
  const attrs=Object.entries(raw[':@']||{}).map(([name,value])=>[name.slice(2),decodeText(value)]);
  const scope=new Map(bindings);
  for(const [name,value] of attrs)if(name==='xmlns'||name.startsWith('xmlns:'))scope.set(name==='xmlns'?'':name.slice(6),value);
  function qualified(name,attribute=false){
   const i=name.indexOf(':'),prefix=i<0?'':name.slice(0,i),local=i<0?name:name.slice(i+1);
   if(attribute&&i<0)return local;
   const ns=Object.keys(namespaces).find(k=>namespaces[k]===scope.get(prefix));
   if(!ns)refusal('Unsupported namespace for '+name);
   return ns+':'+local;
  }
  const children=[],chunks=[];
  for(const child of raw[tag]){
   if(Object.hasOwn(child,'#text'))chunks.push(decodeText(child['#text']));
   else if(Object.hasOwn(child,'#cdata'))chunks.push(...child['#cdata'].map(item=>item['#text']));
   else children.push(visit(child,scope));
  }
  return {name:qualified(tag),attrs:Object.fromEntries(attrs.filter(([name])=>name!=='xmlns'&&!name.startsWith('xmlns:'))
   .map(([name,value])=>[qualified(name,true),value])),children,text:chunks.join(''),scope};
 }
 const roots=parser.parse(text).filter(node=>!(Object.hasOwn(node,'#text')&&!String(node['#text']).trim()));
 if(roots.length!==1)refusal('Expected one definitions element');
 const root=visit(roots[0],new Map());
 if(root.name!=='bpmn:definitions')refusal('Expected BPMN definitions namespace');
 return root;
}
const bounds=(item,name='bounds')=>{
 field(item,['x','y','width','height'],[]);
 const b=Object.fromEntries(['x','y','width','height'].map(k=>[k,decimal(item.attrs[k],name+' '+k)]));
 if(b.width<0||b.height<0||name==='bounds'&&(!b.width||!b.height))refusal('Invalid '+name);
 return b;
};
function documentation(item){
 const doc=single(item,'bpmn:documentation',false);
 if(doc){field(doc,[],['#text']);return doc.text;}
}
function labelBounds(item){
 const label=single(item,'bpmndi:BPMNLabel',false);
 if(!label)return;
 field(label,['labelStyle'],['dc:Bounds']);
 const b=single(label,'dc:Bounds',false);
 return {...(b?{bounds:bounds(b,'label bounds')}:{ }),
  ...(label.attrs.labelStyle===undefined?{}:{style:identifier(label.attrs.labelStyle)})};
}
function namedPort(node,world,at,role,id){
 const {width,height}=node.NodeParams;
 const dx=at[0]-world.x,dy=at[1]-world.y;
 const candidates=[];
 for(const side of ['left','right','top','bottom']){
  const offset=side==='left'||side==='right'?dy/height:dx/width;
  if(offset<0||offset>1)continue;
  const p=portPoint(node.NodeParams,side,offset);
  candidates.push({side,offset,distance:Math.hypot(dx-p.x,dy-p.y)});
 }
 // Diamond tips and ellipse extrema can match three sides exactly.
 // Prefer the centered port so routing and generated captions use the
 // actual side of the shape rather than the first side enumerated.
 const nearest=candidates.sort((a,b)=>a.distance-b.distance||
  Math.abs(a.offset-.5)-Math.abs(b.offset-.5))[0];
 // Snap the visual attachment near the native perimeter. The exact
 // foreign endpoint is retained independently in BPMN DI.
 if(!nearest||nearest.distance>1.5)return null;
 const idValue='bpmn-'+id+'-'+role;
 node.ports.push({...defaults('Port'),id:idValue,side:nearest.side,offset:nearest.offset,
  direction:role==='source'?'output':'input'});
 return idValue;
}
const nodeType=n=>n.metadata.bpmn?.type||fromKind[n.NodeContentParams.kind];
const objectId=(registry,value)=>{
 const id=identifier(value);
 if(registry.has(id))refusal('Duplicate identity '+id);
 registry.add(id);
 return id;
};

function structure(d){
 const nodes=new Map(d.nodes.map(n=>[n.id,n])),edges=new Map(d.edges.map(e=>[e.id,e]));
 const counts=new Map(),pools=[],lanes=[];
 for(const n of d.nodes){
  const type=nodeType(n),shape=Object.hasOwn(types,type)&&types[type];
  if(!shape||shape[0]!==n.NodeParams.shape||shape[1]!==n.NodeContentParams.kind)
   refusal('Unsupported or inconsistent node type at '+n.id);
  const parent=nodes.get(n.NodeParams.parent),parentType=parent&&nodeType(parent);
  if(type==='participant'){
   if(parent)refusal('A pool cannot be nested: '+n.id);
   pools.push(n);
  }else if(type==='lane'){
   if(parent&&parentType!=='participant')refusal('Nested lanes are unsupported: '+n.id);
   lanes.push(n);
  }else if(parent&&!['lane','participant'].includes(parentType))refusal('Unsupported parent at '+n.id);
  counts.set(n.id,{incoming:[],outgoing:[]});
 }
 if(pools.length>1)refusal('Only one process and one pool are supported');
 if(pools.length&&d.nodes.some(n=>n!==pools[0]&&n.NodeParams.parent===null))refusal('All process elements must belong to the declared pool');
 for(const e of d.edges){
  const a=nodes.get(e.source),b=nodes.get(e.target),type=e.metadata.bpmn?.type??'sequenceFlow';
  if(type!=='sequenceFlow'||e.EdgeParams.direction!=='directed'||!a||!b||
     [nodeType(a),nodeType(b)].some(t=>t==='lane'||t==='participant'))
   refusal('Invalid sequence flow '+e.id);
  counts.get(a.id).outgoing.push(e.id);
  counts.get(b.id).incoming.push(e.id);
  const condition=e.metadata.bpmn?.condition;
  if(condition!==undefined&&(typeof condition!=='string'||!condition.trim()||!conditionalSources.includes(nodeType(a))))
   refusal('Invalid condition on '+e.id);
 }
 const starts=[],ends=[];
 for(const n of d.nodes){
  const type=nodeType(n);
  if(type==='lane'||type==='participant')continue;
  const {incoming,outgoing}=counts.get(n.id),def=n.metadata.bpmn?.defaultFlow;
  if(type==='startEvent'){starts.push(n.id);if(incoming.length||!outgoing.length)refusal('Dangling or invalid start event '+n.id);}
  else if(type==='endEvent'){ends.push(n.id);if(!incoming.length||outgoing.length)refusal('Dangling or invalid end event '+n.id);}
  else if(!incoming.length||!outgoing.length)refusal('Missing incoming or outgoing sequence flow at '+n.id);
  if(type==='intermediateCatchEvent'&&(incoming.length!==1||outgoing.length!==1||
     !validBpmnTimerDuration(n.metadata.bpmn?.timerDuration)))
   refusal('Timer catch event requires one incoming and one outgoing flow and a positive literal day/time duration at '+n.id);
  if(gateways.includes(type)){
   const direction=n.metadata.bpmn?.gatewayDirection??'Unspecified';
   if(incoming.length===1&&outgoing.length===1||
      direction==='Converging'&&(incoming.length<2||outgoing.length!==1)||
      direction==='Diverging'&&(incoming.length!==1||outgoing.length<2)||
      direction==='Mixed'&&(incoming.length<2||outgoing.length<2)||
      !['Unspecified','Converging','Diverging','Mixed'].includes(direction))
    refusal(type+' relationships do not match its direction at '+n.id);
  }
  if(def!==undefined&&(!conditionalSources.includes(type)||
     !outgoing.includes(def)||edges.get(def)?.metadata.bpmn?.condition!==undefined))
   refusal('Invalid default flow at '+n.id);
 }
 if(!starts.length||!ends.length)refusal('A process requires at least one start and end event');
 const reachable=(seed,flowRole,nodeRole)=>{
  const found=new Set(seed),pending=[...seed];
  while(pending.length){
   for(const id of counts.get(pending.pop())[flowRole]){
    const next=edges.get(id)[nodeRole];
    if(!found.has(next)){found.add(next);pending.push(next);}
   }
  }
  return found;
 };
 const fromStart=reachable(starts,'outgoing','target'),toEnd=reachable(ends,'incoming','source');
 for(const n of d.nodes)
  if(!['lane','participant'].includes(nodeType(n))&&(!fromStart.has(n.id)||!toEnd.has(n.id)))
   refusal('No start-to-end path through '+n.id);
 return {nodes,edges,counts,pools,lanes,starts,ends};
}

export function bpmnModel(document){
 const d=validate(document),model=structure(d),registry=new Set();
 for(const n of d.nodes)objectId(registry,n.id);
 for(const e of d.edges)objectId(registry,e.id);
 for(const n of d.nodes)if(nodeType(n)==='intermediateCatchEvent'&&n.metadata.bpmn?.timerDefinitionId!==undefined)
  objectId(registry,n.metadata.bpmn.timerDefinitionId);
 return model;
}

export function validateBpmn(document){
 const {nodes,edges,pools,lanes}=bpmnModel(document);
 return {valid:true,pools:pools.length,lanes:lanes.length,flowNodes:nodes.size-pools.length-lanes.length,
  sequenceFlows:edges.size,scope:'structural'};
}

export function importBpmn(text,d){
 const root=parse(text);
 field(root,['id','name','targetNamespace','exporter','exporterVersion','expressionLanguage','typeLanguage','xsi:schemaLocation'],
  ['bpmn:process','bpmn:collaboration','bpmndi:BPMNDiagram']);
 if(root.attrs.targetNamespace===undefined)refusal('Missing targetNamespace');
 const process=single(root,'bpmn:process'),collaboration=single(root,'bpmn:collaboration',false);
 const diagram=single(root,'bpmndi:BPMNDiagram'),plane=single(diagram,'bpmndi:BPMNPlane');
 field(process,['id','name','isExecutable','processType','isClosed'],
  ['bpmn:laneSet','bpmn:sequenceFlow','bpmn:documentation','bpmn:extensionElements',
   ...Object.keys(types).filter(t=>t!=='lane'&&t!=='participant').map(t=>'bpmn:'+t)]);
 if(![undefined,'false','0'].includes(process.attrs.isExecutable)||![undefined,'false','0'].includes(process.attrs.isClosed)||
    ![undefined,'None','Private','Public'].includes(process.attrs.processType))refusal('Executable or unsupported process flags');
 const extension=single(process,'bpmn:extensionElements',false);
 if(extension)field(extension,[],[]);
 field(diagram,['id','name'],['bpmndi:BPMNPlane','bpmndi:BPMNLabelStyle']);
 field(plane,['id','bpmnElement','sourceElement','targetElement'],['bpmndi:BPMNShape','bpmndi:BPMNEdge']);
 const registry=new Set(),register=value=>objectId(registry,value);
 const processId=register(process.attrs.id),diagramId=register(diagram.attrs.id),planeId=register(plane.attrs.id);
 const definitionsId=root.attrs.id===undefined?undefined:register(root.attrs.id);
 let participant,collaborationId;
 if(collaboration){
  field(collaboration,['id'],['bpmn:participant']);
  collaborationId=register(collaboration.attrs.id);
  participant=single(collaboration,'bpmn:participant');
  field(participant,['id','name','processRef'],['bpmn:documentation']);
  if(participant.attrs.processRef!==processId)refusal('Pool references a different process');
 }
 if(plane.attrs.bpmnElement!==(collaborationId??processId))refusal('Diagram plane references a different process or pool');
 const labelStyles=entries(diagram,'bpmndi:BPMNLabelStyle').map(item=>{
  field(item,['id'],['dc:Font']);
  const font=single(item,'dc:Font');
  field(font,['name','size','isBold','isItalic','isUnderline','isStrikeThrough'],[]);
  return {id:register(item.attrs.id),font:font.attrs};
 });
 const styles=new Map(labelStyles.map(style=>[style.id,style.font])),shapes=new Map(),routes=new Map();
 for(const item of plane.children){
  const shape=item.name==='bpmndi:BPMNShape';
  field(item,shape?['id','bpmnElement','isHorizontal','isMarkerVisible']:['id','bpmnElement','sourceElement','targetElement'],
   shape?['dc:Bounds','bpmndi:BPMNLabel']:['di:waypoint','bpmndi:BPMNLabel']);
  const map=shape?shapes:routes,ref=identifier(item.attrs.bpmnElement);
  if(map.has(ref))refusal('Duplicate diagram geometry for '+ref);
  const value={diId:register(item.attrs.id)};
  const label=labelBounds(item);
  if(label){if(label.style&&!styles.has(label.style))refusal('Unknown label style '+label.style);value.label=label;}
  if(shape){
   value.bounds=bounds(single(item,'dc:Bounds'));
   for(const flag of ['isHorizontal','isMarkerVisible'])if(item.attrs[flag]!==undefined){
    if(!['true','false'].includes(item.attrs[flag]))refusal('Invalid '+flag);
    value[flag]=item.attrs[flag];
   }
  }else{
   for(const role of ['sourceElement','targetElement'])if(item.attrs[role]!==undefined)value[role]=identifier(item.attrs[role]);
   value.points=entries(item,'di:waypoint').map(p=>{
    field(p,['x','y','xsi:type'],[]);
    if(p.attrs['xsi:type']!==undefined){
     const [prefix,local]=p.attrs['xsi:type'].split(':');
     if(local!=='Point'||p.scope.get(prefix)!==namespaces.dc)refusal('Unsupported DI point type');
    }
    return [decimal(p.attrs.x,'waypoint x'),decimal(p.attrs.y,'waypoint y')];
   });
   if(value.points.length<2||value.points.length>66)refusal('Expected 2 to 66 DI waypoints for '+ref);
  }
  map.set(ref,value);
 }
 const documentMetadata={processId,diagramId,planeId,targetNamespace:root.attrs.targetNamespace};
 for(const [name,value] of Object.entries({definitionsId,collaborationId,
  processType:process.attrs.processType,diagramName:diagram.attrs.name,documentation:documentation(process),
  expressionLanguage:root.attrs.expressionLanguage,typeLanguage:root.attrs.typeLanguage,labelStyles:labelStyles.length?labelStyles:undefined}))
  if(value!==undefined)documentMetadata[name]=value;
 d.id=processId;d.title=process.attrs.name??'Imported BPMN';d.metadata.bpmn=documentMetadata;
 const membership=new Map(),world=new Map(),byId=new Map(),flowRefs=new Map();
 function add(item,type,parent=null){
  const id=register(item.attrs.id),geometry=shapes.get(id);
  if(!geometry)refusal('Missing BPMNShape for '+id);
  shapes.delete(id);
  const {bounds:b,...metadata}=geometry,at=parent===null?{x:0,y:0}:world.get(parent);
  if(type==='lane'&&metadata.isHorizontal==='false'||type==='participant'&&metadata.isHorizontal==='false')
   refusal('Vertical lanes and pools are unsupported');
  const [shape,kind]=types[type],node=newNode(id,item.attrs.name??'',b.x-at.x,b.y-at.y,shape);
  Object.assign(node.NodeParams,{parent,width:b.width,height:b.height});
  node.NodeContentParams.kind=kind;
  if(kind!=='plain'){
   const font=styles.get(metadata.label?.style);
   const size=Number(font?.size);
   node.NodeStyleParams.font_size=Number.isFinite(size)&&size>=8&&size<=80?size:11;
   node.NodeStyleParams.font_weight=font?.isBold==='true'?700:400;
  }
  node.metadata.bpmn={type,...metadata};
  if(metadata.label)node.metadata.bpmn.label={...metadata.label,origin:{x:b.x,y:b.y}};
  const doc=documentation(item);
  if(doc!==undefined)node.metadata.bpmn.documentation=doc;
  if(item.attrs.default!==undefined)node.metadata.bpmn.defaultFlow=identifier(item.attrs.default);
  if(item.attrs.gatewayDirection!==undefined){
   if(!gateways.includes(type)||!['Unspecified','Converging','Diverging','Mixed'].includes(item.attrs.gatewayDirection))
    refusal('Invalid gateway direction on '+id);
   node.metadata.bpmn.gatewayDirection=item.attrs.gatewayDirection;
  }
  d.nodes.push(node);byId.set(id,node);world.set(id,{x:b.x,y:b.y});
  return id;
 }
 const pool=participant?add(participant,'participant'):null;
 const laneSet=single(process,'bpmn:laneSet',false);
 if(laneSet){
  field(laneSet,['id'],['bpmn:lane']);
  if(laneSet.attrs.id!==undefined)documentMetadata.laneSetId=register(laneSet.attrs.id);
  for(const lane of entries(laneSet,'bpmn:lane')){
   field(lane,['id','name'],['bpmn:flowNodeRef','bpmn:documentation']);
   const id=add(lane,'lane',pool);
   for(const ref of entries(lane,'bpmn:flowNodeRef')){
    field(ref,[],['#text']);
    const value=identifier(ref.text.trim());
    if(membership.has(value))refusal('Conflicting lane membership for '+value);
    membership.set(value,id);
   }
  }
 }
 for(const item of process.children){
  const type=item.name.slice(5);
  if(!Object.hasOwn(types,type))continue;
  const timer=type==='intermediateCatchEvent';
  field(item,timer?['id','name']:['id','name','default','gatewayDirection'],
   ['bpmn:incoming','bpmn:outgoing','bpmn:documentation',...(timer?['bpmn:timerEventDefinition']:[])]);
  const id=add(item,type,membership.get(item.attrs.id)??pool);
  if(timer){
   const definition=single(item,'bpmn:timerEventDefinition');
   field(definition,['id'],['bpmn:timeDuration']);
   const value=single(definition,'bpmn:timeDuration');
   field(value,['xsi:type'],['#text']);
   const annotation=value.attrs['xsi:type'],parts=annotation?.split(':')??[];
   if(annotation!==undefined&&(parts.length>2||parts.at(-1)!=='tFormalExpression'||
      value.scope.get(parts.length===1?'':parts[0])!==namespaces.bpmn))refusal('Unsupported timer duration expression type at '+id);
   const duration=value.text.trim();
   if(!validBpmnTimerDuration(duration))refusal('Unsupported timer duration at '+id);
   const metadata=byId.get(id).metadata.bpmn;
   metadata.timerDuration=duration;
   if(definition.attrs.id!==undefined)metadata.timerDefinitionId=register(definition.attrs.id);
  }
  membership.delete(id);
  flowRefs.set(id,Object.fromEntries(['incoming','outgoing'].map(role=>[role,entries(item,'bpmn:'+role).map(ref=>{
   field(ref,[],['#text']);return identifier(ref.text.trim());
  })])));
 }
 if(membership.size)refusal('Lane contains an unknown flow node '+membership.keys().next().value);
 for(const item of entries(process,'bpmn:sequenceFlow')){
  field(item,['id','name','sourceRef','targetRef'],['bpmn:documentation','bpmn:conditionExpression']);
  const id=register(item.attrs.id),geometry=routes.get(id),source=identifier(item.attrs.sourceRef),target=identifier(item.attrs.targetRef);
  if(!geometry||!byId.has(source)||!byId.has(target))refusal('Missing DI or broken reference for sequence flow '+id);
  for(const [ref,node] of [['sourceElement',source],['targetElement',target]])
   if(geometry[ref]!==undefined&&geometry[ref]!==byId.get(node).metadata.bpmn.diId)refusal('Broken '+ref+' DI reference for '+id);
  routes.delete(id);
  const edge=newEdge(id,source,target),{points,...metadata}=geometry;
  edge.label=item.attrs.name??'';
  edge.EdgeParams.routing='straight';
  edge.EdgeParams.waypoints=points.slice(1,-1);
  edge.metadata.bpmn={type:'sequenceFlow',...metadata};
  for(const [role,point] of [['source',points[0]],['target',points.at(-1)]]){
   const n=byId.get(edge[role]),at=world.get(n.id);
   const name=namedPort(n,at,point,role,d.edges.length);
   edge.EdgeParams[role+'_port']=name;
   edge.metadata.bpmn[role]={id:n.id,port:name,x:at.x,y:at.y,width:n.NodeParams.width,height:n.NodeParams.height,point};
  }
  if(edge.label&&metadata.label?.bounds?.width>0){
   const {x,y,width,height}=metadata.label.bounds;
   const anchors=edgePorts(edge,byId.get(edge.source),world.get(edge.source),byId.get(edge.target),world.get(edge.target),d.LayoutParams);
   const [,cx,cy]=edgePath(edge,...anchors,edge.source===edge.target);
   const offsetX=x+width/2-cx,offsetY=y+height/2-cy;
   edge.EdgeParams.label_offset_x=offsetX;
   edge.EdgeParams.label_offset_y=offsetY;
   edge.metadata.bpmn.label={...metadata.label,offsetX,offsetY};
  }
  const doc=documentation(item),condition=single(item,'bpmn:conditionExpression',false);
  if(doc!==undefined)edge.metadata.bpmn.documentation=doc;
  if(condition){
   field(condition,['xsi:type'],['#text']);
   const type=condition.attrs['xsi:type'],parts=type?.split(':')??[];
   const prefix=parts.length===1?'':parts[0],local=parts.at(-1);
   if(type!==undefined&&(parts.length>2||local!=='tFormalExpression'||condition.scope.get(prefix)!==namespaces.bpmn))
    refusal('Unsupported condition expression type at '+id);
   edge.metadata.bpmn.condition=condition.text;
  }
  d.edges.push(edge);
 }
 if(shapes.size||routes.size)refusal('Unexpected DI object '+[...shapes.keys(),...routes.keys()][0]);
 const {counts}=structure(d);
 for(const [id,refs] of flowRefs)for(const role of ['incoming','outgoing']){
  const declared=refs[role],actual=counts.get(id)[role];
  if(declared.length&&(new Set(declared).size!==actual.length||declared.length!==actual.length||declared.some(e=>!actual.includes(e))))
   refusal('Broken '+role+' references at '+id);
 }
 return validate(d);
}

const textElement=(tag,value,attributes='')=>value===undefined?'':'<'+tag+attributes+'>'+xml(value)+'</'+tag+'>';
const boundsXML=b=>'<dc:Bounds'+['x','y','width','height'].map(k=>attr(k,finite(b[k],k))).join('')+'/>';
function labelXML(label,world=null,edge=null){
 if(!label)return '';
 if(!label.bounds)return '<bpmndi:BPMNLabel'+attr('labelStyle',label.style)+'/>';
 const b={...label.bounds};
 if(world&&label.origin){
  if(world.x!==label.origin.x)b.x+=world.x-label.origin.x;
  if(world.y!==label.origin.y)b.y+=world.y-label.origin.y;
 }
 if(edge&&label.offsetX!==undefined){
  if(edge.label_offset_x!==label.offsetX)b.x+=edge.label_offset_x-label.offsetX;
  if(edge.label_offset_y!==label.offsetY)b.y+=edge.label_offset_y-label.offsetY;
 }
 return '<bpmndi:BPMNLabel'+attr('labelStyle',label.style)+'>'+boundsXML(b)+'</bpmndi:BPMNLabel>';
}
export function exportBpmn(d){
 const {nodes,counts,pools,lanes}=structure(d),source=d.metadata.bpmn??{},world=positions(d);
 const registry=new Set();
 for(const n of d.nodes)objectId(registry,n.id);
 for(const e of d.edges)objectId(registry,e.id);
 for(const n of d.nodes)if(nodeType(n)==='intermediateCatchEvent'&&n.metadata.bpmn?.timerDefinitionId!==undefined)
  objectId(registry,n.metadata.bpmn.timerDefinitionId);
 const fixed=value=>value===undefined?undefined:objectId(registry,value);
 const generated=seed=>{let id=seed,i=1;while(registry.has(id))id=seed+'_'+i++;registry.add(id);return id;};
 const processId=source.processId===undefined?generated('Process_1'):fixed(source.processId);
 const definitionsId=fixed(source.definitionsId),diagramId=fixed(source.diagramId)??generated('Diagram_1'),
  planeId=fixed(source.planeId)??generated('Plane_1'),laneSetId=fixed(source.laneSetId)??(lanes.length?generated('LaneSet_1'):undefined);
 const pool=pools[0],collaborationId=pool?(fixed(source.collaborationId)??generated('Collaboration_1')):undefined;
 const labelStyles=source.labelStyles??[];
 for(const style of labelStyles)fixed(style.id);
 const nodeGeometry=new Map(),edgeGeometry=new Map();
 for(const n of d.nodes)if(n.metadata.bpmn?.diId!==undefined)nodeGeometry.set(n.id,fixed(n.metadata.bpmn.diId));
 for(const e of d.edges)if(e.metadata.bpmn?.diId!==undefined)edgeGeometry.set(e.id,fixed(e.metadata.bpmn.diId));
 const flowNodes=d.nodes.filter(n=>!['lane','participant'].includes(nodeType(n)));
 let process='<bpmn:process'+attr('id',processId)+attr('name',d.title)+attr('processType',source.processType)+' isExecutable="false">'+
  textElement('bpmn:documentation',source.documentation);
 if(lanes.length){
  const laneNodes=new Map(lanes.map(l=>[l.id,[]]));
  for(const n of flowNodes)laneNodes.get(n.NodeParams.parent)?.push(n.id);
  process+='<bpmn:laneSet'+attr('id',laneSetId)+'>'+lanes.map(n=>'<bpmn:lane'+attr('id',n.id)+attr('name',n.label)+'>'+
   textElement('bpmn:documentation',n.metadata.bpmn?.documentation)+
   laneNodes.get(n.id).map(id=>textElement('bpmn:flowNodeRef',id)).join('')+'</bpmn:lane>').join('')+'</bpmn:laneSet>';
 }
 for(const n of flowNodes){
  const tag='bpmn:'+nodeType(n),meta=n.metadata.bpmn??{},refs=counts.get(n.id);
  process+='<'+tag+attr('id',n.id)+attr('name',n.label)+attr('default',meta.defaultFlow)+attr('gatewayDirection',meta.gatewayDirection)+'>'+
   textElement('bpmn:documentation',meta.documentation)+
   ['incoming','outgoing'].flatMap(role=>refs[role].map(id=>textElement('bpmn:'+role,id))).join('')+
   (tag==='bpmn:intermediateCatchEvent'?'<bpmn:timerEventDefinition'+attr('id',meta.timerDefinitionId)+'>'+
    textElement('bpmn:timeDuration',meta.timerDuration,' xsi:type="bpmn:tFormalExpression"')+'</bpmn:timerEventDefinition>':'')+'</'+tag+'>';
 }
 for(const e of d.edges){
  const meta=e.metadata.bpmn??{};
  process+='<bpmn:sequenceFlow'+attr('id',e.id)+attr('name',e.label)+attr('sourceRef',e.source)+attr('targetRef',e.target)+'>'+
   textElement('bpmn:documentation',meta.documentation)+textElement('bpmn:conditionExpression',meta.condition,' xsi:type="bpmn:tFormalExpression"')+'</bpmn:sequenceFlow>';
 }
 process+='</bpmn:process>';
 const collaboration=pool?'<bpmn:collaboration'+attr('id',collaborationId)+'><bpmn:participant'+
  attr('id',pool.id)+attr('name',pool.label)+attr('processRef',processId)+'>'+
  textElement('bpmn:documentation',pool.metadata.bpmn?.documentation)+'</bpmn:participant></bpmn:collaboration>':'';
 const shapes=d.nodes.map(n=>{
  const at=world.get(key(n.id)),g=n.NodeParams,meta=n.metadata.bpmn??{},id=nodeGeometry.get(n.id)??generated('Shape_'+n.id);
  return '<bpmndi:BPMNShape'+attr('id',id)+attr('bpmnElement',n.id)+attr('isHorizontal',meta.isHorizontal??(g.shape==='group'?'true':undefined))+
   attr('isMarkerVisible',meta.isMarkerVisible)+'>'+boundsXML({x:at.x,y:at.y,width:g.width,height:g.height})+labelXML(meta.label,at)+'</bpmndi:BPMNShape>';
 });
 const endpoint=(e,role)=>{
  const n=nodes.get(e[role]),at=world.get(key(n.id)),name=e.EdgeParams[role+'_port'],saved=e.metadata.bpmn?.[role];
  if(saved?.id===n.id&&saved.port===name&&saved.width===n.NodeParams.width&&saved.height===n.NodeParams.height&&Array.isArray(saved.point))
   return [at.x===saved.x?saved.point[0]:saved.point[0]+(at.x-saved.x),at.y===saved.y?saved.point[1]:saved.point[1]+(at.y-saved.y)];
  const p=port(n,at,name,role,d.LayoutParams.direction);
  return [p.x,p.y];
 };
 const routing=d.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(d):null;
 const waypoints=e=>{
  if(e.EdgeParams.routing==='curve')refusal('Curved sequence flow requires a literal or orthogonal route: '+e.id);
  const source=endpoint(e,'source'),target=endpoint(e,'target');
  const loop=e.source===e.target;
  if(e.EdgeParams.routing!=='orthogonal'&&(!loop||e.EdgeParams.waypoints.length))return [source,...e.EdgeParams.waypoints,target];
  const from=nodes.get(e.source),to=nodes.get(e.target);
  const [a,b]=edgePorts(e,from,world.get(key(from.id)),to,world.get(key(to.id)),d.LayoutParams);
  [a.x,a.y]=source;
  [b.x,b.y]=target;
  const points=edgePath(e,a,b,loop,routing)[3]?.points;
  if(!points)refusal('Sequence flow has no representable polyline: '+e.id);
  const route=points.map(({x,y})=>[x,y]);
  if(route.length>66)refusal('Sequence flow has more than 66 DI points: '+e.id);
  return route;
 };
 const edges=d.edges.map(e=>'<bpmndi:BPMNEdge'+attr('id',edgeGeometry.get(e.id)??generated('Edge_'+e.id))+attr('bpmnElement',e.id)+'>'+
  waypoints(e).map(([x,y])=>'<di:waypoint'+attr('x',finite(x,'waypoint x'))+
   attr('y',finite(y,'waypoint y'))+'/>').join('')+labelXML(e.metadata.bpmn?.label,null,e.EdgeParams)+'</bpmndi:BPMNEdge>');
 return '<bpmn:definitions'+Object.entries(namespaces).map(([name,uri])=>attr('xmlns:'+name,uri)).join('')+
  attr('id',definitionsId)+attr('targetNamespace',source.targetNamespace??'https://diagramengine.local/bpmn')+
  attr('expressionLanguage',source.expressionLanguage)+attr('typeLanguage',source.typeLanguage)+'>'+process+collaboration+
  '<bpmndi:BPMNDiagram'+attr('id',diagramId)+attr('name',source.diagramName)+'><bpmndi:BPMNPlane'+attr('id',planeId)+
  attr('bpmnElement',collaborationId??processId)+'>'+shapes.join('')+edges.join('')+'</bpmndi:BPMNPlane>'+labelStyles.map(style=>
   '<bpmndi:BPMNLabelStyle'+attr('id',style.id)+'><dc:Font'+['name','size','isBold','isItalic','isUnderline','isStrikeThrough']
    .map(name=>attr(name,style.font[name])).join('')+'/></bpmndi:BPMNLabelStyle>').join('')+'</bpmndi:BPMNDiagram></bpmn:definitions>';
}
