import {clearBoxPosition,clone,equalNative,fail,key,positions,separateCaptions,validate} from './model';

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


const roomGap=16;
function makeRoomForStep(document,step,source,target,connection){
 const g=step.NodeParams,a=source.NodeParams,b=target.NodeParams;
 if(g.x!==null||g.y!==null)fail('Room-making requires automatic step coordinates');
 if(a.parent!==b.parent||(g.parent!==null&&g.parent!==a.parent))
  fail('Room-making requires both endpoints in the same container');
 const center=(p,axis)=>p[axis]+p[axis==='x'?'width':'height']/2;
 const axis=center(a,'y')===center(b,'y')?'x':'y',cross=axis==='x'?'y':'x';
 if(center(a,cross)!==center(b,cross)||center(a,axis)===center(b,axis))
  fail('Room-making requires an aligned row or column');
 if([g,a,b].some(p=>p.shape==='group'))fail('Room-making is for process nodes rather than containers');
 const size=axis==='x'?'width':'height',crossSize=axis==='x'?'height':'width';
 const sign=Math.sign(center(b,axis)-center(a,axis));
 const start=p=>sign>0?p[axis]:-p[axis]-p[size];
 const position=(forward,p)=>sign>0?forward:-forward-p[size];
 const grid=document.LayoutParams.snap?document.LayoutParams.grid:1;
 const advance=(value,p)=>sign>0?Math.ceil(value/grid)*grid:Math.ceil((value+p[size])/grid)*grid-p[size];
 const low=start(a)+a[size]+roomGap,high=start(b)-g[size]-roomGap;
 const preferred=advance((low+Math.max(low,high))/2,g);
 const stepStart=high>=low&&preferred>high?advance(low,g):preferred;
 Object.assign(g,{parent:a.parent,[axis]:position(stepStart,g),[cross]:center(a,cross)-g[crossSize]/2});
 const index=new Map(document.nodes.map(node=>[node.id,node]));
 const links=new Map();
 for(const e of document.edges){
  for(const id of [e.source,e.target]){
   if(!links.has(id))links.set(id,[]);
   links.get(id).push(e);
  }
 }
 const moved=new Map();
 let previous=connection,node=target,needed=stepStart+g[size]+roomGap;
 while(node&&start(node.NodeParams)<needed){
  const p=node.NodeParams;
  if(moved.has(node.id)||node===source||p.parent!==g.parent||p.shape==='group'||
     center(p,cross)!==center(a,cross))
   fail('Room-making would move an unaligned node or container; use manual placement');
  const incident=links.get(node.id),out=incident.filter(e=>e.source===node.id);
  if(incident.some(e=>e.EdgeParams.direction!=='directed'||e.source===e.target)||
     incident.filter(e=>e.target===node.id).length!==1||
     !incident.includes(previous))
   fail('Room-making reached a shared node; use manual placement');
  // Off-lane branches remain fixed. Advance only along one forward,
  // aligned connection in the same container.
  const laneEdges=out.filter(e=>{
   const successor=index.get(e.target).NodeParams;
   return successor.parent===g.parent&&center(successor,cross)===center(p,cross);
  });
  if(laneEdges.length>1)fail('Room-making reached an ambiguous aligned branch; use manual placement');
  const continuation=laneEdges[0],next=continuation?index.get(continuation.target):null;
  if(next&&start(next.NodeParams)<start(p)+p[size])
   fail('Room-making reached a backward aligned connection; use manual placement');
  const forward=advance(needed,p);
  moved.set(node.id,{...p,[axis]:position(forward,p)});
  previous=continuation;
  node=next;
  needed=forward+p[size]+roomGap;
 }
 const owners=new Set();
 for(let id=g.parent;id!==null;id=index.get(id).NodeParams.parent)owners.add(id);
 const world=owners.size||document.nodes.some(node=>node.NodeParams.parent!==null)?positions(document):null;
 const origin=g.parent===null?{x:0,y:0}:world.get(key(g.parent));
 const fixed=document.nodes.filter(node=>!owners.has(node.id)&&!moved.has(node.id)).map(node=>{
  if(!world||node.NodeParams.parent===g.parent)return node.NodeParams;
  const at=world.get(key(node.id));
  return {...node.NodeParams,x:at.x-origin.x,y:at.y-origin.y};
 });
 const container=index.get(g.parent)?.NodeParams;
 const clear=p=>fixed.every(n=>p.x>=n.x+n.width+roomGap||p.x+p.width+roomGap<=n.x||
                               p.y>=n.y+n.height+roomGap||p.y+p.height+roomGap<=n.y);
 const fits=p=>!container||(p.x>=roomGap&&p.y>=document.LayoutParams.header&&
                  p.x+p.width+roomGap<=container.width&&p.y+p.height+roomGap<=container.height);
 if(!clear(g)||!fits(g))fail('No clear room for insertion; move the obstruction or use explicit placement');
 for(const [id,p] of moved){
  const before=index.get(id).NodeParams;
  // Test the swept box with zero clearance. Final positions retain the insertion gap.
  const low=Math.min(p[axis],before[axis]),high=Math.max(p[axis],before[axis])+p[size];
  const obstruction=fixed.some(n=>n[cross]<p[cross]+p[crossSize]&&n[cross]+n[crossSize]>p[cross]&&
                                   n[axis]<high&&n[axis]+n[size]>low);
  if(obstruction||!clear(p)||!fits(p))
   fail('Room-making would cross an obstacle or container boundary; use explicit placement');
 }
 return document.nodes.map(node=>moved.has(node.id)?{...node,NodeParams:moved.get(node.id)}:node);
}

export function resizeNode(document,nodeId,width,height,makeRoom=false,fixed=[]){
 document=validate(document);
 if(typeof makeRoom!=='boolean'||!Array.isArray(fixed)||new Set(fixed.map(key)).size!==fixed.length)
  fail('Supply a boolean make_room and distinct fixed node identities');
 const node=document.nodes.find(item=>key(item.id)===key(nodeId));
 if(!node)fail('Unknown node identity');
 const params={...node.NodeParams,width,height},resized={...node,NodeParams:params};
 const changed={...document,nodes:document.nodes.map(item=>item===node?resized:item)};
 const next=validate(changed);
 if(!makeRoom){
  if(fixed.length)fail('Fixed siblings apply only when making room');
  return next;
 }
 const p=next.LayoutParams,parent=params.parent,peers=next.nodes.filter(item=>item.NodeParams.parent===parent&&item!==resized);
 const pinned=new Set(fixed.map(key));
 if(fixed.some(id=>!peers.some(item=>key(item.id)===key(id))))fail('Choose fixed siblings of the resized node');
 const container=parent===null?null:next.nodes.find(item=>item.id===parent).NodeParams;
 const bounds=container?{left:p.padding,top:p.padding+p.header,right:container.width-p.padding,bottom:container.height-p.padding}:{};
 const fits=(g,b)=>g.x>=(b.left??-Infinity)&&g.y>=(b.top??-Infinity)&&g.x+g.width<=(b.right??Infinity)&&g.y+g.height<=(b.bottom??Infinity);
 if(!fits(params,bounds))fail('Resized node does not fit in its current container');
 if(params.shape==='group'){
  const inside={left:0,top:0,right:width,bottom:height};
  if(next.nodes.some(item=>item.NodeParams.parent===resized.id&&!fits(item.NodeParams,inside)))
   fail('Resized group would clip its existing children');
 }
 const overlap=(a,b,gap)=>Math.max(0,Math.min(a.x+a.width+gap,b.x+b.width)-Math.max(a.x-gap,b.x))*
  Math.max(0,Math.min(a.y+a.height+gap,b.y+b.height)-Math.max(a.y-gap,b.y));
 const affected=peers.filter(item=>{
  const g=item.NodeParams;
  return (overlap(params,g,p.gap)>0&&!overlap(node.NodeParams,g,p.gap))||
   overlap(params,g,0)>overlap(node.NodeParams,g,0);
 });
 if(affected.some(item=>pinned.has(key(item.id))))fail('Resizing would move a fixed sibling');
 if(!affected.length)return next;
 const moving=new Set(affected.map(item=>key(item.id))),positions=new Map(),obstacles=[params,
  ...peers.filter(item=>!moving.has(key(item.id))).map(item=>item.NodeParams)];
 for(const item of affected){
  const g=item.NodeParams,at=clearBoxPosition(g,obstacles,{...bounds,gap:p.gap,grid:p.snap?p.grid:1});
  if(!at)fail('No room to resize without moving other shapes or enlarging the group');
  const placed={...g,...at};obstacles.push(placed);positions.set(key(item.id),placed);
 }
 return validate({...next,nodes:next.nodes.map(item=>positions.has(key(item.id))?
  {...item,NodeParams:positions.get(key(item.id))}:item)});
}

export const replacementShapes=['rectangle','roundrect','ellipse','diamond','document','database','terminator','input-output','subprocess','internal-storage','preparation','off-page','cloud','manual-input','manual-operation'];

export function replaceShape(document,nodeId,shape){
 document=validate(document);
 const node=document.nodes.find(item=>item.id===nodeId);
 if(!node)fail('Unknown node identity');
 if(node.NodeContentParams.kind!=='plain'||!replacementShapes.includes(node.NodeParams.shape)||
    !replacementShapes.includes(shape))
  fail('Replace shape supports basic shapes; use the inspector for a different edit');
 if(node.NodeParams.shape===shape)return document;
 const next={...node,NodeParams:{...node.NodeParams,shape}};
 return validate({...document,nodes:document.nodes.map(item=>item===node?next:item)});
}

export function insertStep(document,connection,step,nextId,inputPort=null,outputPort=null,makeRoom=false){
 if(typeof makeRoom!=='boolean')fail('make_room must be boolean');
 document=validate(document);
 const {edge,source,target,sourcePort,targetPort}=stepEndpoints(document,connection);
 if(edge.EdgeParams.waypoints.length)fail("Clear manual waypoints before splitting a connection");
 if(!step?.NodeParams||!Array.isArray(step.ports))fail('Insert step requires a prepared Node');
 if(sourcePort?.value_type&&step.ports.find(port=>port.id===inputPort)?.value_type!==sourcePort.value_type)
  fail('Step input port must match the declared source value type');
 if(targetPort?.value_type&&step.ports.find(port=>port.id===outputPort)?.value_type!==targetPort.value_type)
  fail('Step output port must match the declared target value type');
 const node=clone(step);
 const nodes=makeRoom?makeRoomForStep(document,node,source,target,edge):document.nodes;
 if(!makeRoom)placeStep(document,node,source,target);
 const upstream={...edge,target:node.id,EdgeParams:{...edge.EdgeParams,target_port:inputPort}};
 const downstream={...edge,id:nextId,source:node.id,label:'',metadata:{},
  EdgeParams:{...edge.EdgeParams,source_port:outputPort,label_offset_x:0,label_offset_y:0}};
 const next=validate({...document,nodes:[...nodes,node],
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

function compactRemovedLane(document,source,removed,target){
 const a=source.NodeParams,b=target.NodeParams,step=removed.NodeParams;
 const midpoint=(g,axis)=>g[axis]+g[axis==='x'?'width':'height']/2;
 const axis=midpoint(a,'y')===midpoint(b,'y')?'x':'y',cross=axis==='x'?'y':'x';
 const size=axis==='x'?'width':'height',crossSize=axis==='x'?'height':'width';
 const sign=Math.sign(midpoint(b,axis)-midpoint(a,axis)),start=g=>sign>0?g[axis]:-g[axis]-g[size];
 const aligned=g=>g.parent===a.parent&&g.shape!=='group'&&midpoint(g,cross)===midpoint(a,cross);
 if(!sign||![a,step,b].every(aligned)||start(step)<start(a)+a[size]||start(b)<start(step)+step[size])
  fail('Compacting requires a forward, aligned lane in one container');
 const p=document.LayoutParams,grid=p.snap?p.grid:1;
 const delta=Math.floor((start(b)-start(a)-a[size]-roomGap)/grid)*grid;
 if(delta<=0)return document;

 const index=new Map(document.nodes.map(item=>[key(item.id),item])),links=new Map();
 for(const e of document.edges)for(const id of [e.source,e.target]){
  const k=key(id),edges=links.get(k);
  if(edges)edges.push(e);else links.set(k,[e]);
 }
 const moved=new Map();
 let node=target;
 while(node){
  const k=key(node.id),g=node.NodeParams,incident=links.get(k)||[];
  if(incident.some(e=>e.EdgeParams.direction!=='directed'||e.source===e.target)||
     incident.filter(e=>key(e.target)===k).length!==1){
   if(node===target)fail('Compacting would move a shared or ambiguous destination');
   break;
  }
  if(moved.has(k)||node===source)fail('Compacting would cross a lane cycle');
  moved.set(k,{...g,[axis]:g[axis]-sign*delta});
  const next=incident.filter(e=>key(e.source)===k).map(e=>index.get(key(e.target))).filter(n=>aligned(n.NodeParams));
  if(next.length>1)fail('Compacting reached an ambiguous aligned branch');
  if(next.length&&start(next[0].NodeParams)<start(g)+g[size])fail('Compacting reached a backward aligned connection');
  node=next[0];
 }
 const fixed=document.nodes.filter(n=>n.NodeParams.parent===a.parent&&!moved.has(key(n.id))).map(n=>n.NodeParams);
 const container=a.parent===null?null:index.get(key(a.parent)).NodeParams;
 for(const [id,g] of moved){
  const before=index.get(id).NodeParams,low=Math.min(g[axis],before[axis]),high=Math.max(g[axis],before[axis])+g[size];
  const swept=fixed.some(q=>q[cross]<g[cross]+g[crossSize]&&q[cross]+q[crossSize]>g[cross]&&q[axis]<high&&q[axis]+q[size]>low);
  if(swept||container&&(g.x<roomGap||g.y<p.header||g.x+g.width+roomGap>container.width||g.y+g.height+roomGap>container.height))
   fail('Compacting would cross a fixed shape or container boundary');
 }
 return validate({...document,nodes:document.nodes.map(n=>moved.has(key(n.id))?{...n,NodeParams:moved.get(key(n.id))}:n)});
}

export function removeStep(document,nodeId,compact=false){
 if(typeof compact!=='boolean')fail('compact must be boolean');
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
 if(upstream.EdgeParams.waypoints.length||downstream.EdgeParams.waypoints.length)fail("Clear manual waypoints before reconnecting steps");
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
 const next=validate({...document,nodes:document.nodes.filter(node=>node!==step),
  edges:document.edges.filter(item=>item!==downstream).map(item=>item===upstream?edge:item)});
 return compact?compactRemovedLane(next,source,step,target):next;
}

export function reorderStep(document,nodeId,direction){
 document=validate(document);
 if(direction!=='earlier'&&direction!=='later')fail('Choose earlier or later');
 const node=document.nodes.find(n=>n.id===nodeId);
 if(!node)fail('Unknown step identity');
 const inbound=id=>document.edges.filter(e=>e.target===id);
 const outbound=id=>document.edges.filter(e=>e.source===id);
 const adjacent=direction==='earlier'?inbound(nodeId):outbound(nodeId);
 if(adjacent.length!==1)fail('Choose an interior step with a single connection in each direction');
 const middle=adjacent[0],a=document.nodes.find(n=>n.id===middle.source),b=document.nodes.find(n=>n.id===middle.target);
 const incoming=inbound(a.id),outgoing=outbound(b.id);
 if(incoming.length!==1||outgoing.length!==1||inbound(b.id).length!==1||outbound(a.id).length!==1)
  fail('Reorder requires two interior steps on one linear path');
 const first=incoming[0],last=outgoing[0],segments=[first,middle,last];
 if(new Set([first.source,a.id,b.id,last.target]).size!==4||
    segments.some(e=>e.EdgeParams.direction!=='directed'))
  fail('Reorder requires four distinct nodes on a directed path');
 if(segments.some(e=>e.label||Object.keys(e.metadata).length||
                    e.EdgeParams.waypoints.length||e.EdgeParams.label_offset_x!==0||e.EdgeParams.label_offset_y!==0))
  fail('Resolve authored connector captions, offsets or metadata before changing the process order');
 const p=a.NodeParams,q=b.NodeParams;
 if(p.parent!==q.parent||p.width!==q.width||p.height!==q.height||
    p.shape==='group'||q.shape==='group'||p.shape==='image'||q.shape==='image'||
    ![a,b].every(n=>['plain','bpmn-task'].includes(n.NodeContentParams.kind)))
  fail('Reorder requires same-sized process steps in the same container');
 const left=document.nodes.find(n=>n.id===first.source),right=document.nodes.find(n=>n.id===last.target);
 const axis=p.y===q.y&&p.x!==q.x?'x':p.x===q.x&&p.y!==q.y?'y':null;
 const cross=axis==='x'?'y':'x';
 const track=[left.NodeParams,p,q,right.NodeParams];
 const extent=axis==='x'?'width':'height',crossExtent=axis==='x'?'height':'width';
 const sign=Math.sign(q[axis]-p[axis]);
 if(!axis||track.some((g,i)=>g.parent!==p.parent||
    g[cross]+g[crossExtent]/2!==p[cross]+p[crossExtent]/2||
    (i>0&&(sign>0?track[i-1][axis]+track[i-1][extent]>g[axis]:g[axis]+g[extent]>track[i-1][axis]))))
  fail('Reorder requires four aligned steps with room between their positions');
 const portType=(n,id)=>n.ports.find(p=>p.id===id)?.value_type||null;
 const leftType=portType(left,first.EdgeParams.source_port),rightType=portType(right,last.EdgeParams.target_port);
 const types=[leftType,rightType,portType(a,first.EdgeParams.target_port),portType(a,middle.EdgeParams.source_port),
              portType(b,middle.EdgeParams.target_port),portType(b,last.EdgeParams.source_port)];
 const type=types.find(Boolean);
 if(type&&types.some(t=>t!==type))fail('Reorder requires the same declared type at all six ports');
 const swap=(n,position)=>({...n,NodeParams:{...n.NodeParams,x:position.x,y:position.y}});
 const wire=(e,source,target,sourcePort,targetPort)=>({...e,source,target,
  EdgeParams:{...e.EdgeParams,source_port:sourcePort,target_port:targetPort}});
 const replacement=new Map([
  [first,wire(first,left.id,b.id,first.EdgeParams.source_port,middle.EdgeParams.target_port)],
  [middle,wire(middle,b.id,a.id,last.EdgeParams.source_port,first.EdgeParams.target_port)],
  [last,wire(last,a.id,right.id,middle.EdgeParams.source_port,last.EdgeParams.target_port)]
 ]);
 return validate({...document,nodes:document.nodes.map(n=>n===a?swap(a,q):n===b?swap(b,p):n),
  edges:document.edges.map(e=>replacement.get(e)??e)});
}

export function moveStep(document,nodeId,connection,makeRoom=false,compactOrigin=false){
 document=validate(document);
 const node=document.nodes.find(n=>n.id===nodeId);
 if(!node)fail('Unknown step identity');
 const destination=stepEndpoints(document,connection);
 const incoming=document.edges.filter(e=>e.target===nodeId);
 const outgoing=document.edges.filter(e=>e.source===nodeId);
 if(incoming.length!==1||outgoing.length!==1)
  fail('Choose a linear step with one incoming and one outgoing connection');
 const [before]=incoming,[after]=outgoing;
 if([before,after].includes(destination.edge))
  fail('Choose a destination connection away from this step');
 if([before,after].some(e=>e.label||Object.keys(e.metadata).length||
                            e.EdgeParams.waypoints.length||e.EdgeParams.label_offset_x!==0||e.EdgeParams.label_offset_y!==0)||
    Object.keys(destination.edge.metadata).length)
  fail('Resolve authored connector annotations before moving the step');
 const input=before.EdgeParams.target_port,output=after.EdgeParams.source_port;
 const types=[node.ports.find(p=>p.id===input),node.ports.find(p=>p.id===output),
              destination.sourcePort,destination.targetPort].map(port=>port?.value_type||null);
 const type=types.find(Boolean);
 if(type&&types.some(t=>t!==type))fail('Move requires matching declared types at all four destination ports');
 const shortened=removeStep(document,nodeId,compactOrigin);
 const movable={...node,NodeParams:{...node.NodeParams,x:null,y:null,parent:null}};
 const moved=insertStep(shortened,connection,movable,after.id,input,output,makeRoom);
 const relocated=moved.nodes.at(-1);
 const oldOrder=document.nodes.filter(n=>n.id!==nodeId).map((n,i)=>[n.id,moved.nodes[i]]);
 const positions=new Map([...oldOrder,[nodeId,relocated]]);
 const attached=moved.edges.at(-1);
 const trailing={...after,source:nodeId,target:attached.target,
  EdgeParams:{...after.EdgeParams,target_port:attached.EdgeParams.target_port}};
 const edges=new Map(moved.edges.map(e=>[e.id,e.id===after.id?trailing:e]));
 return validate({...moved,nodes:document.nodes.map(n=>positions.get(n.id)),
  edges:document.edges.map(e=>edges.get(e.id))});
}

function sectionMembership(index,ids){
 const membership=new Map(ids.map(id=>[id,true]));
 function contains(id){
  if(membership.has(id))return membership.get(id);
  const parent=index.get(id).NodeParams.parent;
  const included=parent!==null&&contains(parent);
  membership.set(id,included);
  return included;
 }
 return contains;
}

function translateWaypoints(edge,dx,dy){
 return {...edge,EdgeParams:{...edge.EdgeParams,
  waypoints:edge.EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y])}};
}

// Only rigid translations of the two endpoints carry authored world anchors.
export function carryMovedGroupRoutes(before,after,groupId){
 if(before.edges!==after.edges||!before.edges.some(edge=>edge.EdgeParams.waypoints.length))return after;
 const index=new Map(before.nodes.map(node=>[node.id,node]));
 const contains=sectionMembership(index,[groupId]);
 const internal=before.edges.filter(edge=>edge.EdgeParams.waypoints.length&&contains(edge.source)&&contains(edge.target));
 if(!internal.length)return after;
 const old=positions(before),next=positions(after),group=key(groupId);
 const dx=next.get(group).x-old.get(group).x,dy=next.get(group).y-old.get(group).y;
 if(!dx&&!dy)return after;
 const follows=id=>{
  const prior=old.get(key(id)),current=next.get(key(id));
  return current.x===prior.x+dx&&current.y===prior.y+dy;
 };
 const shifted=new Map(internal.filter(edge=>follows(edge.source)&&follows(edge.target))
  .map(edge=>[edge,translateWaypoints(edge,dx,dy)]));
 if(!shifted.size)return after;
 return validate({...after,edges:after.edges.map(edge=>shifted.get(edge)??edge)});
}

export function moveSection(document,ids,parent,x=null,y=null){
 document=validate(document);
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)
  fail('Choose distinct section nodes');
 const index=new Map(document.nodes.map(n=>[n.id,n]));
 const roots=ids.map(id=>index.get(id));
 if(roots.some(n=>!n))fail('Unknown section node');
 const origin=roots[0].NodeParams.parent;
 if(roots.some(n=>n.NodeParams.parent!==origin))fail('Choose sibling section nodes');
 const destination=parent===null?null:index.get(parent);
 if(parent!==null&&destination?.NodeParams.shape!=='group')fail('Choose a destination group');
 const chosen=new Set(ids);
 for(let ancestor=destination;ancestor;ancestor=index.get(ancestor.NodeParams.parent)){
  if(chosen.has(ancestor.id))fail('Cannot move a section into itself');
 }
 if((x!==null||y!==null)&&(!Number.isFinite(x)||!Number.isFinite(y)))
  fail('Supply both finite section coordinates or neither');
 const left=Math.min(...roots.map(n=>n.NodeParams.x)),top=Math.min(...roots.map(n=>n.NodeParams.y));
 const width=Math.max(...roots.map(n=>n.NodeParams.x+n.NodeParams.width))-left;
 const height=Math.max(...roots.map(n=>n.NodeParams.y+n.NodeParams.height))-top;
 const obstacles=document.nodes.filter(n=>n.NodeParams.parent===parent&&!chosen.has(n.id)).map(n=>n.NodeParams);
 const gap=16,header=destination?document.LayoutParams.header+gap:0;
 const cap=destination?.NodeParams;
 const clear=(x,y)=>(!cap||(x>=gap&&y>=header&&x+width+gap<=cap.width&&y+height+gap<=cap.height))&&
  obstacles.every(p=>x>=p.x+p.width+gap||x+width+gap<=p.x||y>=p.y+p.height+gap||y+height+gap<=p.y);
 if(x===null){
  const grid=document.LayoutParams.snap?document.LayoutParams.grid:1;
  const box={x:Math.ceil(gap/grid)*grid,y:Math.ceil(header/grid)*grid,width,height};
  const bounds=cap?{left:gap,top:header,right:cap.width-gap,bottom:cap.height-gap}:{};
  const placement=clearBoxPosition(box,obstacles,{...bounds,gap,grid});
  if(placement)({x,y}=placement);
 }
 if(x===null||!clear(x,y))fail('Section does not fit clear of existing shapes in the chosen container');
 const nodes=document.nodes.map(n=>chosen.has(n.id)?{...n,
  NodeParams:{...n.NodeParams,parent,x:n.NodeParams.x-left+x,y:n.NodeParams.y-top+y}}:n);
 const movesWithSection=sectionMembership(index,ids);
 const internal=new Set(document.edges.filter(edge=>edge.EdgeParams.waypoints.length&&
  movesWithSection(edge.source)&&movesWithSection(edge.target)));
 if(!internal.size)return validate({...document,nodes});
 const world=positions(document);
 const root={x:0,y:0};
 const from=origin===null?root:world.get(key(origin));
 const to=parent===null?root:world.get(key(parent));
 const dx=to.x+x-(from.x+left),dy=to.y+y-(from.y+top);
 if(!dx&&!dy)return validate({...document,nodes});
 const edges=document.edges.map(edge=>internal.has(edge)?translateWaypoints(edge,dx,dy):edge);
 return validate({...document,nodes,edges});
}
