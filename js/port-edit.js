import {fail,key,record,validate} from './model';

function portOwner(document,id) {
 const node=document.nodes.find(node=>key(node.id)===key(id));
 if(!node)fail('Unknown node identity');
 return node;
}

// The inspector keeps the original identity of each retained row. A removed
// row and a newly added row never imply a relationship reassignment.
export function editNodePorts(document,current,replacement,origins) {
 if(!Array.isArray(origins)||origins.length!==replacement.ports.length)fail('Port edit identities are incomplete');
 const original=new Set(current.ports.map(port=>port.id)),seen=new Set(),mapping=new Map();
 for(const [i,port] of replacement.ports.entries()) {
  record(port,'Port');
  if(seen.has(port.id))fail('Duplicate port: '+port.id);
  seen.add(port.id);
  const from=origins[i];
  if(from===null)continue;
  if(!original.has(from)||mapping.has(from))fail('Unknown or repeated original port: '+from);
  mapping.set(from,port.id);
 }
 const id=key(current.id),changed=[...original].some(name=>mapping.get(name)!==name);
 const edges=changed?document.edges.map(edge=>{
  let params=edge.EdgeParams;
  for(const role of ['source','target']) {
   const field=role+'_port',from=params[field];
   if(key(edge[role])!==id||from===null)continue;
   const to=mapping.get(from);
   if(to===undefined)fail('Reconnect or remove the connections attached to port '+from+' before removing it');
   if(to!==from)params={...params,[field]:to};
  }
  return params===edge.EdgeParams?edge:{...edge,EdgeParams:params};
 }):document.edges;
 return validate({...document,nodes:document.nodes.map(node=>node===current?replacement:node),edges});
}

export function renamePort(document,id,from,to) {
 document=validate(document);
 const current=portOwner(document,id);
 if(typeof from!=='string'||!current.ports.some(port=>port.id===from))fail('Unknown port: '+from);
 const ports=current.ports.map(port=>port.id===from?{...port,id:to}:port);
 return editNodePorts(document,current,{...current,ports},current.ports.map(port=>port.id));
}

export function portConnectionCounts(document,id) {
 const counts=new Map(),owner=key(id);
 for(const edge of document.edges) {
  const names=new Set();
  for(const role of ['source','target']) {
   const name=edge.EdgeParams[role+'_port'];
   if(key(edge[role])===owner&&name!==null)names.add(name);
  }
  for(const name of names)counts.set(name,(counts.get(name)||0)+1);
 }
 return counts;
}
