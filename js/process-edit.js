import {clone,fail,key,separateCaptions,validate} from './model';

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
 if(a.parent!==b.parent||(g.parent!==null&&g.parent!==a.parent))
  fail('Supply explicit step coordinates across containers');
 g.parent=a.parent;
 const container=g.parent===null?null:document.nodes.find(node=>key(node.id)===key(g.parent));
 const siblings=document.nodes.filter(node=>node.NodeParams.parent===g.parent);
 const ax=a.x+a.width/2,ay=a.y+a.height/2,bx=b.x+b.width/2,by=b.y+b.height/2;
 const vertical=Math.abs(bx-ax)<Math.abs(by-ay);
 const grid=document.LayoutParams.snap?document.LayoutParams.grid:1;
 const gap=16, stride=(vertical?g.width:g.height)+gap;
 for(const slot of [0,1,-1,2,-2]){
  const x=Math.round(((ax+bx-g.width)/2+(vertical?slot*stride:0))/grid)*grid;
  const y=Math.round(((ay+by-g.height)/2+(vertical?0:slot*stride))/grid)*grid;
  if(container&&(x<gap||y<document.LayoutParams.header||x+g.width+gap>container.NodeParams.width||
     y+g.height+gap>container.NodeParams.height))continue;
  const clear=siblings.every(({NodeParams:n})=>x>=n.x+n.width+gap||x+g.width+gap<=n.x||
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
