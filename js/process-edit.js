import {clone,equalNative,fail,key,positions,separateCaptions,validate} from './model';

export function stepEndpoints(document,connection){
 const edge=document.edges.find(edge=>key(edge.id)===key(connection));
 if(!edge)fail('Unknown connection identity');
 if(edge.EdgeParams.direction!=='directed'||key(edge.source)===key(edge.target))
  fail('Insert step requires a directed connection between distinct nodes');
 const source=document.nodes.find(node=>key(node.id)===key(edge.source));
 const target=document.nodes.find(node=>key(node.id)===key(edge.target));
 return {edge,source,target,
  sourcePort:source.ports.find(port=>port.id===edge.EdgeParams.source_port),
  targetPort:target.ports.find(port=>port.id===edge.EdgeParams.target_port)};
}

function placeStep(document,step,source,target){
 const g=step.NodeParams,a=source.NodeParams,b=target.NodeParams;
 if(g.x!==null&&g.y!==null)return;
 if(g.x!==null||g.y!==null)fail('Supply both step coordinates or neither');
 let from=a,to=b,obstacles;
 if(a.parent===b.parent){
  if(g.parent!==null&&g.parent!==a.parent)fail('Supply explicit coordinates for the chosen container');
  g.parent=a.parent;
 }else{
  const index=new Map(document.nodes.map(node=>[node.id,node]));
  const ancestors=node=>{
   const chain=[null];
   for(let id=node.NodeParams.parent;id!==null;id=index.get(id).NodeParams.parent)chain.push(id);
   return chain;
  };
  const targetAncestors=new Set(ancestors(target));
  const parent=ancestors(source).slice(1).find(id=>targetAncestors.has(id))??null;
  if(g.parent!==null&&g.parent!==parent)fail('Supply explicit coordinates for the chosen container');
  g.parent=parent;
  const world=positions(document);
  const origin=parent===null?{x:0,y:0}:world.get(key(parent));
  const local=node=>{
   const at=world.get(key(node.id));
   return {...node.NodeParams,x:at.x-origin.x,y:at.y-origin.y};
  };
  from=local(source);
  to=local(target);
  const owners=new Set(parent===null?[]:[parent,...ancestors(index.get(parent))]);
  obstacles=document.nodes.filter(node=>!owners.has(node.id)).map(local);
 }
 const container=g.parent===null?null:document.nodes.find(node=>node.id===g.parent);
 obstacles??=document.nodes.filter(node=>node.NodeParams.parent===g.parent).map(node=>node.NodeParams);
 const ax=from.x+a.width/2,ay=from.y+a.height/2,bx=to.x+b.width/2,by=to.y+b.height/2;
 const vertical=Math.abs(bx-ax)<Math.abs(by-ay);
 const grid=document.LayoutParams.snap?document.LayoutParams.grid:1;
 const gap=16, stride=(vertical?g.width:g.height)+gap;
 for(const slot of [0,1,-1,2,-2]){
  const x=Math.round(((ax+bx-g.width)/2+(vertical?slot*stride:0))/grid)*grid;
  const y=Math.round(((ay+by-g.height)/2+(vertical?0:slot*stride))/grid)*grid;
  if(container&&(x<gap||y<document.LayoutParams.header||x+g.width+gap>container.NodeParams.width||
     y+g.height+gap>container.NodeParams.height))continue;
  const clear=obstacles.every(n=>x>=n.x+n.width+gap||x+g.width+gap<=n.x||
      y>=n.y+n.height+gap||y+g.height+gap<=n.y);
  if(clear){Object.assign(g,{x,y});return;}
 }
 fail('No clear position for the step; supply explicit coordinates or make room');
}

export function insertStep(document,connection,step,nextId,inputPort=null,outputPort=null){
 document=validate(document);
 const {edge,source,target,sourcePort,targetPort}=stepEndpoints(document,connection);
 if(!step?.NodeParams||!Array.isArray(step.ports))fail('Insert step requires a prepared Node');
 if(sourcePort?.value_type&&step.ports.find(port=>port.id===inputPort)?.value_type!==sourcePort.value_type)
  fail('Step input port must match the declared source value type');
 if(targetPort?.value_type&&step.ports.find(port=>port.id===outputPort)?.value_type!==targetPort.value_type)
  fail('Step output port must match the declared target value type');
 const node=clone(step);
 placeStep(document,node,source,target);
 const upstream={...edge,target:node.id,EdgeParams:{...edge.EdgeParams,target_port:inputPort}};
 const downstream={...edge,id:nextId,source:node.id,label:'',metadata:{},
  EdgeParams:{...edge.EdgeParams,source_port:outputPort,label_offset_x:0,label_offset_y:0}};
 const next=validate({...document,nodes:[...document.nodes,node],
  edges:[...document.edges.map(item=>item===edge?upstream:item),downstream]});
 // Reposition only a default caption if automatic insertion created a collision.
 if(step.NodeParams.x===null&&edge.label&&edge.EdgeParams.label_offset_x===0&&edge.EdgeParams.label_offset_y===0){
  const result=separateCaptions(next,[edge.id]);
  if(result.moved){
   const caption=result.document.edges.find(item=>item.id===edge.id).EdgeParams;
   const placed={...upstream,EdgeParams:{...upstream.EdgeParams,
    label_offset_x:caption.label_offset_x,label_offset_y:caption.label_offset_y}};
   return validate({...next,edges:next.edges.map(item=>item===upstream?placed:item)});
  }
 }
 return next;
}

export function removeStep(document,nodeId){
 document=validate(document);
 const step=document.nodes.find(node=>node.id===nodeId);
 if(!step)fail('Unknown step identity');
 if(step.NodeParams.shape==='group'||!['plain','bpmn-task'].includes(step.NodeContentParams.kind))
  fail('Choose a process step rather than a container or a specialized element');
 const incoming=document.edges.filter(edge=>edge.target===nodeId);
 const outgoing=document.edges.filter(edge=>edge.source===nodeId);
 if(incoming.length!==1||outgoing.length!==1)
  fail('Reconnection requires exactly one incoming and one outgoing connection');
 const [upstream]=incoming,[downstream]=outgoing;
 if(upstream===downstream||upstream.source===downstream.target||
    upstream.EdgeParams.direction!=='directed'||downstream.EdgeParams.direction!=='directed')
  fail('Reconnection requires two directed connections and distinct neighbors');
 const {source,sourcePort,targetPort:stepInput}=stepEndpoints(document,upstream.id);
 const {target,targetPort,sourcePort:stepOutput}=stepEndpoints(document,downstream.id);
 if(source.NodeParams.parent!==step.NodeParams.parent||target.NodeParams.parent!==step.NodeParams.parent)
  fail('Choose the replacement connection explicitly across containers');
 if(document.edges.some(edge=>
    edge.source===source.id&&edge.target===target.id||
    edge.EdgeParams.direction!=='directed'&&edge.source===target.id&&edge.target===source.id))
  fail('The neighbors already share a connection in that direction');
 const types=[sourcePort,stepInput,stepOutput,targetPort].map(port=>port?.value_type||null);
 const type=types.find(Boolean);
 if(type&&types.some(value=>value!==type))
  fail('Reconnection requires the same declared type at all four ports');
 if(upstream.label&&downstream.label&&upstream.label!==downstream.label)
  fail('Resolve the conflicting connection captions before reconnecting');
 for(const [name,value] of Object.entries(downstream.metadata)){
  if(Object.hasOwn(upstream.metadata,name)&&!equalNative(upstream.metadata[name],value))
   fail('Resolve conflicting connection metadata: '+name);
 }
 const caption=upstream.label?upstream:downstream;
 const edge={...upstream,target:target.id,label:caption.label,metadata:{...upstream.metadata,...downstream.metadata},
  EdgeParams:{...upstream.EdgeParams,target_port:downstream.EdgeParams.target_port,
   label_offset_x:caption.EdgeParams.label_offset_x,label_offset_y:caption.EdgeParams.label_offset_y}};
 return validate({...document,nodes:document.nodes.filter(node=>node!==step),
  edges:document.edges.filter(item=>item!==downstream).map(item=>item===upstream?edge:item)});
}
