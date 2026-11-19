import {assertLayerEdit,layerView} from './desktop-layers';
import {clone,defaults,edgePorts,fail,key,positions,validate} from './model';
import {canonicalRoutes,routeCrossings,routeOverlaps} from './route-review';

const ends=['source','target'];
const selectionLimit=128;
const routeLimit=2000;
const offsetTolerance=1e-9;
const supportedShapes=new Set(['rectangle','roundrect']);

function measure(document){
 const routes=canonicalRoutes(document);
 const shared=routeOverlaps(document,routes,{fans:true});
 const unrelated=routeOverlaps(document,routes);
 const crossings=routeCrossings(document,routes);
 if(routes.length!==document.edges.length||routes.some(route=>route.collisions===null)||
    !shared.complete||shared.unassessed||!unrelated.complete||!crossings.complete||crossings.unassessed)return null;
 return {routes,shared,metrics:{
  sharedPairs:shared.pairs.length,sharedInk:shared.ink,unrelatedSharedPairs:unrelated.pairs.length,
  crossingPairs:crossings.pairs.length,crossingPoints:crossings.pairs.reduce((sum,pair)=>sum+pair.points.length,0),
  obstacleContacts:routes.reduce((sum,route)=>sum+route.collisions,0),
 }};
}

function inset(node,side){
 const g=node.NodeParams,s=node.NodeStyleParams;
 const outer=side==='left'||side==='right'?g.height:g.width;
 const radius=g.shape==='roundrect'?Math.min(s.radius,(Math.min(g.width,g.height)-s.border_width)/2):0;
 return (s.border_width/2+radius)/outer;
}

function candidate(document,selected,world,nodes,keepSides){
 const draft=clone(document);
 const editableNodes=new Map(draft.nodes.map(node=>[key(node.id),node]));
 const groups=new Map();
 const group=(identity,side)=>{
  const token=key(identity)+'/'+side;
  if(!groups.has(token)){
   const node=editableNodes.get(key(identity));
   const reserved=new Set(node.ports.filter(port=>port.side===side).map(port=>port.offset));
   groups.set(token,{node,side,reserved,attachments:[]});
  }
  return groups.get(token);
 };
 for(const edge of draft.edges){
  if(ends.every(end=>edge.EdgeParams[end+'_port']!==null))continue;
  const source=nodes.get(key(edge.source)),target=nodes.get(key(edge.target));
  const a=world.get(key(source.id)),b=world.get(key(target.id));
  const ordinary=edgePorts(edge,source,a,target,b,document.LayoutParams);
  const moving=selected.has(key(edge.id));
  const geometry=[[source,a],[target,b]].map(([node,at])=>
   ({x:at.x+node.NodeParams.width/2,y:at.y+node.NodeParams.height/2}));
  for(const [i,end] of ends.entries()){
   if(edge.EdgeParams[end+'_port']!==null)continue;
   const here=geometry[i],peer=geometry[1-i],dx=peer.x-here.x,dy=peer.y-here.y;
   const facing=Math.abs(dx)>=Math.abs(dy)?dx>0?'right':'left':dy>0?'bottom':'top';
   const side=moving&&!keepSides&&(dx!==0||dy!==0)?facing:ordinary[i].position;
   const slots=group(edge[end],side);
   if(!moving){slots.reserved.add(.5);continue;}
   slots.attachments.push({edge,end,order:side==='left'||side==='right'?peer.y:peer.x});
  }
 }
 const result=[];
 for(const {node,side,reserved,attachments} of groups.values()){
  if(!attachments.length)continue;
  const margin=inset(node,side),step=(1-2*margin)/(attachments.length+1);
  if(step<=0)return null;
  attachments.sort((a,b)=>a.order-b.order||key(a.edge.id).localeCompare(key(b.edge.id))||a.end.localeCompare(b.end));
  const used=new Set(node.ports.map(port=>port.id));
  let next=1;
  for(const [i,{edge,end}] of attachments.entries()){
   const middle=margin+(i+1)*step;
   const offset=[middle,middle-step/4,middle+step/4].find(site=>
    [...reserved].every(existing=>Math.abs(site-existing)>offsetTolerance));
   if(offset===undefined)return null;
   reserved.add(offset);
   let name;
   do {name='channel-'+next++;} while(used.has(name));
   used.add(name);
   node.ports.push({...defaults('Port'),id:name,side,offset});
   edge.EdgeParams[end+'_port']=name;
   result.push({id:edge.id,end,node:node.id,port:name});
  }
 }
 return {document:draft,attachments:result};
}

function preservesRoutes(before,after,selected){
 return after.routes.every((route,i)=>{
  const previous=before.routes[i];
  return route.collisions<=previous.collisions&&(selected.has(key(route.id))||route.path===previous.path);
 });
}

export function separateChannels(document,ids){
 if(!document.EditorParams.editable)fail('Editor is read-only');
 if(!Array.isArray(ids)||!ids.length||ids.length>selectionLimit||
    ids.some(id=>typeof id!=='string'&&!Number.isSafeInteger(id)))
  fail('Choose 1 to '+selectionLimit+' distinct known connection identities');
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge])),selected=new Set(ids.map(key));
 if(selected.size!==ids.length||[...selected].some(id=>!edges.has(id)))
  fail('Choose distinct known connection identities');
 if(document.edges.length>routeLimit||document.edges.some(edge=>edge.EdgeParams.routing!=='orthogonal'||key(edge.source)===key(edge.target)))
  fail('Channel separation requires at most '+routeLimit+' orthogonal connections between distinct nodes');
 const layers=layerView(document),nodes=new Map(document.nodes.map(node=>[key(node.id),node]));
 for(const id of selected){
  const edge=edges.get(id);
  if(layers?.edges.get(id)?.editable===false)fail('Show and unlock every chosen connection layer before separating channels');
  if(edge.EdgeParams.waypoints.length)fail('Channel separation preserves authored waypoints. Select automatically routed connections.');
  for(const end of ends)if(edge.EdgeParams[end+'_port']===null&&!supportedShapes.has(nodes.get(key(edge[end])).NodeParams.shape))
   fail('Channel separation supports automatic attachments on rectangles and rounded rectangles');
 }
 const baseline=measure(document);
 if(!baseline)fail('Cannot verify every route within the channel separation review bounds');
 const before=baseline.metrics;
 const unchanged={document,status:'unchanged',attachments:[],before,after:before};
 if(!baseline.shared.pairs.some(pair=>pair.some(id=>selected.has(key(id)))))return unchanged;
 const world=positions(document);
 let best=unchanged;
 // Try facing the peer or keeping the side chosen by ordinary routing.
 for(const keepSides of [false,true]){
  const proposal=candidate(document,selected,world,nodes,keepSides);
  if(!proposal||!proposal.attachments.length)continue;
  const review=measure(proposal.document);
  if(!review||!preservesRoutes(baseline,review,selected))continue;
  const after=review.metrics;
  if(after.crossingPairs>before.crossingPairs||after.crossingPoints>before.crossingPoints||
     after.sharedPairs>before.sharedPairs||after.sharedInk>before.sharedInk+offsetTolerance||
     after.unrelatedSharedPairs>before.unrelatedSharedPairs)continue;
  if(after.sharedPairs>best.after.sharedPairs||
     after.sharedPairs===best.after.sharedPairs&&after.sharedInk>=best.after.sharedInk-offsetTolerance)continue;
  validate(proposal.document);
  assertLayerEdit(document,proposal.document);
  best={...proposal,status:'improved',before,after};
 }
 return best;
}
