import {assertLayerEdit,layerView} from './desktop-layers';
import {clone,defaults,edgePorts,fail,key,positions,validate} from './model';
import {canonicalRoutes,routeCrossings,routeLengths,routeOverlaps} from './route-review';

const ends=['source','target'];
const selectionLimit=128;
const routeLimit=2000;
const offsetTolerance=1e-9;
const supportedShapes=new Set(['rectangle','roundrect']);
const localSearchLimit=48;
const sameSidePairs=['top','bottom','left','right'].map(side=>[side,side]);

function measure(document){
 const routes=canonicalRoutes(document);
 const shared=routeOverlaps(document,routes,{fans:true});
 const unrelated=routeOverlaps(document,routes);
 const crossings=routeCrossings(document,routes);
 if(routes.length!==document.edges.length||routes.some(route=>route.collisions===null)||
    !shared.complete||shared.unassessed||!unrelated.complete||!crossings.complete||crossings.unassessed)return null;
 const lengths=routeLengths(routes);
 return {routes,shared,lengths,metrics:{
  sharedPairs:shared.pairs.length,sharedInk:shared.ink,unrelatedSharedPairs:unrelated.pairs.length,
  crossingPairs:crossings.pairs.length,crossingPoints:crossings.pairs.reduce((sum,pair)=>sum+pair.points.length,0),
  obstacleContacts:routes.reduce((sum,route)=>sum+route.collisions,0),
  wireLength:lengths.reduce((sum,length)=>sum+length,0),
 }};
}

function inset(node,side){
 const g=node.NodeParams,s=node.NodeStyleParams;
 const outer=side==='left'||side==='right'?g.height:g.width;
 const radius=g.shape==='roundrect'?Math.min(s.radius,(Math.min(g.width,g.height)-s.border_width)/2):0;
 return (s.border_width/2+radius)/outer;
}

export function endpointSides(edge,document,world,nodes){
 const source=nodes.get(key(edge.source)),target=nodes.get(key(edge.target));
 const a=world.get(key(source.id)),b=world.get(key(target.id));
 const ordinary=edgePorts(edge,source,a,target,b,document.LayoutParams).map(port=>port.position);
 const centers=[[source,a],[target,b]].map(([node,at])=>({
  x:at.x+node.NodeParams.width/2,y:at.y+node.NodeParams.height/2,
 }));
 const dx=centers[1].x-centers[0].x,dy=centers[1].y-centers[0].y;
 const horizontal=dx>=0?['right','left']:['left','right'];
 const vertical=dy>=0?['bottom','top']:['top','bottom'];
 const facing=dx===0&&dy===0?ordinary:Math.abs(dx)>=Math.abs(dy)?horizontal:vertical;
 return {ordinary,facing,horizontal,vertical,centers};
}

function candidate(document,selected,sideChoices,geometry){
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
  const id=key(edge.id),geometryForEdge=geometry.get(id);
  const moving=selected.has(key(edge.id));
  const sides=sideChoices.get(id)??geometryForEdge.ordinary;
  for(const [i,end] of ends.entries()){
   if(edge.EdgeParams[end+'_port']!==null)continue;
   const side=sides[i],peer=geometryForEdge.centers[1-i];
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

function reducesChannels(before,after){
 return after.sharedPairs<before.sharedPairs||after.sharedInk<before.sharedInk-offsetTolerance;
}

function noWorse(before,after){
 return after.crossingPairs<=before.crossingPairs&&after.crossingPoints<=before.crossingPoints&&
  after.sharedPairs<=before.sharedPairs&&after.sharedInk<=before.sharedInk+offsetTolerance&&
  after.unrelatedSharedPairs<=before.unrelatedSharedPairs;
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
 const implicit=document.edges.filter(edge=>ends.some(end=>edge.EdgeParams[end+'_port']===null));
 const geometry=new Map(implicit.map(edge=>[key(edge.id),endpointSides(edge,document,world,nodes)]));
 let best=unchanged;
 let bestChoices=new Map(),bestReview=baseline;
 const evaluate=choices=>{
  const proposal=candidate(document,selected,choices,geometry);
  if(!proposal?.attachments.length)return null;
  const review=measure(proposal.document);
  if(!review||!preservesRoutes(baseline,review,selected)||!noWorse(before,review.metrics))return null;
  return {proposal,review,after:review.metrics};
 };
 const adopt=(candidate,choices)=>{
  best={...candidate.proposal,status:'improved',before,after:candidate.after};
  bestChoices=choices;
  bestReview=candidate.review;
 };
 // Try facing the peer or keeping the side chosen by ordinary routing.
 for(const side of ['facing','ordinary']){
  const choices=new Map([...selected].filter(id=>geometry.has(id)).map(id=>[id,geometry.get(id)[side]]));
  const result=evaluate(choices);
  if(result&&(result.after.sharedPairs<best.after.sharedPairs||
      result.after.sharedPairs===best.after.sharedPairs&&result.after.sharedInk<best.after.sharedInk-offsetTolerance))
   adopt(result,choices);
 }
 // A uniform side policy can send a few reciprocal edges on long returns.
 // Review local alternatives on small diagrams, starting with the longest
 // routes. Keep the accepted overlap, collision and crossing gains.
 if(best.status==='improved'&&document.nodes.length<=64&&document.edges.length<=48&&selected.size<=24){
  const candidates=bestReview.routes.map(({id},i)=>({id:key(id),length:bestReview.lengths[i]}))
   .filter(({id})=>bestChoices.has(id)).sort((a,b)=>b.length-a.length||a.id.localeCompare(b.id));
  let trials=0;
  search:for(const {id} of candidates){
   const edge=edges.get(id),shape=geometry.get(id);
   const current=()=>bestChoices.get(id);
   const token=sides=>ends.map((end,i)=>edge.EdgeParams[end+'_port']===null?sides[i]:'').join('|');
   const tested=new Set([token(current())]);
   for(const pair of [shape.facing,shape.ordinary,shape.horizontal,shape.vertical,...sameSidePairs]){
    const label=token(pair);
    if(tested.has(label))continue;
    tested.add(label);
    if(trials++>=localSearchLimit)break search;
    const choices=new Map(bestChoices).set(id,pair);
    const result=evaluate(choices);
    if(!result||!noWorse(best.after,result.after)||result.after.wireLength>best.after.wireLength+offsetTolerance||
       !preservesRoutes(bestReview,result.review,selected))continue;
    const {after}=best;
    if(reducesChannels(after,result.after)||result.after.crossingPairs<after.crossingPairs||
       result.after.crossingPoints<after.crossingPoints||result.after.wireLength<after.wireLength-offsetTolerance)
     adopt(result,choices);
   }
  }
 }
 if(best.status==='improved'){
  validate(best.document);
  assertLayerEdit(document,best.document);
 }
 return best;
}
