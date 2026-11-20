import {bpmnExternalLabel,bpmnLabelObstacles,captionAssociationLimit,edgePath,edgePorts,fail,key,positions,routeContext,separateCaptions,svgCaptionPadding,theme} from './model';
import {captionReview} from './caption-review';
import {layerView} from './desktop-layers';

const routeLimit=2000;
const captionLimit=500;
const shareEndpoint=(a,b)=>a.source===b.source||a.source===b.target||a.target===b.source||a.target===b.target;

export function canonicalRoutes(document,limit=Infinity){
 const edges=document.edges.filter(edge=>edge.EdgeParams.routing==='orthogonal').slice(0,limit);
 if(!edges.length)return [];
 const context=routeContext(document),world=positions(document);
 return edges.map(edge=>{
  const from=context.index.get(key(edge.source)),to=context.index.get(key(edge.target));
  const selfLoop=key(from.id)===key(to.id);
  const [path,,,route]=edgePath(edge,...edgePorts(edge,from,world.get(key(from.id)),to,
   world.get(key(to.id)),document.LayoutParams),selfLoop,context);
  return {id:edge.id,path,collisions:route?.collisions??null,selfLoop};
 });
}

function measuredCaptionFootprints(measurements,captions){
 if(!Array.isArray(measurements)||measurements.length>150)fail('Expected bounded rendered caption measurements');
 const footprints=new Map();
 for(const record of measurements){
  const {id,width,height}=record??{},token=key(id);
  if(!captions.has(token)||footprints.has(token)||!Number.isFinite(width)||width<=0||width>240||
     !Number.isFinite(height)||height<=0||height>4096)fail('Invalid rendered caption measurements');
  footprints.set(token,{width,height});
 }
 return footprints;
}

export function reviewRoutes(document,measurements=null){
 const routes=canonicalRoutes(document,routeLimit);
 const total=document.edges.length,orthogonal=document.edges.filter(edge=>edge.EdgeParams.routing==='orthogonal').length;
 const result={
  routes,
  coverage:{total,orthogonal,reviewed:routes.length,unassessed:total-routes.filter(route=>route.collisions!==null).length,
   complete:routes.length===orthogonal},
  overlaps:routeOverlaps(document,routes),
  intersections:routeCrossings(document,routes),
  captions:{...captionReview(document,{limit:captionLimit}),footprints:'estimated'},
 };
 if(measurements!==null){
  const captions=new Set(document.edges.filter(edge=>edge.label).map(edge=>key(edge.id)));
  const footprints=measuredCaptionFootprints(measurements,captions);
  if(footprints.size===captions.size)
   result.measuredCaptions=captionReview(document,{footprints,limit:captionLimit});
 }
 return result;
}

export function separateEditableCaptions(document,ids=null,{attachToRoute=false,measurements=null,viewBox=null}={}){
 if(!document.EditorParams.editable)fail('Editor is read-only');
 if(typeof attachToRoute!=='boolean')fail('Choose true or false for attach_to_route');
 const view=layerView(document);
 const captions=new Map(document.edges.filter(edge=>edge.label).map(edge=>[key(edge.id),edge.id]));
 if(ids===null)ids=[...captions].filter(([id])=>view?.edges.get(id)?.editable!==false).map(([,id])=>id);
 if(!Array.isArray(ids)||!ids.length)fail('Choose distinct known connection captions');
 if(ids.length>captionLimit)fail('Choose at most '+captionLimit+' connection captions per call');
 if(ids.some(id=>typeof id!=='string'&&!Number.isSafeInteger(id)||!captions.has(key(id)))||new Set(ids.map(key)).size!==ids.length)
  fail('Choose distinct known connection captions');
 if(ids.some(id=>view?.edges.get(key(id))?.editable===false))
  fail('Show and unlock every chosen connection layer before separating captions');
 if(!attachToRoute)return separateCaptions(document,ids);

 const selected=new Set(ids.map(key));
 const chosen=document.edges.filter(edge=>selected.has(key(edge.id)));
 const routable=chosen.filter(edge=>edge.EdgeParams.routing==='orthogonal'&&key(edge.source)!==key(edge.target));
 if(routable.length>captionAssociationLimit)fail('Choose at most '+captionAssociationLimit+' orthogonal captions for route attachment');
 const fixedLabels=document.nodes.some(bpmnExternalLabel)?bpmnLabelObstacles(document,positions(document),theme(document).font):[];
 if(measurements!==null){
  const footprints=measuredCaptionFootprints(measurements,captions);
  const {x,y,width,height}=viewBox??{},padding=svgCaptionPadding;
  if(![x,y,width,height].every(Number.isFinite)||width<=2*padding||height<=2*padding)
   fail('Invalid rendered caption frame');
  const routeFrame={left:x+padding,top:y+padding,right:x+width-padding,bottom:y+height-padding};
  const measured=routable.filter(edge=>footprints.has(key(edge.id))).map(edge=>edge.id);
  if(measured.length)
   return separateCaptions(document,measured,{routeFrame,repairConflicts:true,fixedLabels,footprints});
 }
 const prepared=separateCaptions(document,ids,{fixedLabels,closeWireSpacing:true});
 if(!prepared.routeReviewComplete||!routable.length)return prepared;
 const result=separateCaptions(prepared.document,routable.map(edge=>edge.id),{reassociate:true,fixedLabels});
 if(!result.moved)return prepared;
 const review=captionReview(result.document);
 if(!review.complete)return prepared;
 const original=new Map(chosen.map(edge=>[key(edge.id),edge.EdgeParams]));
 const moved=result.document.edges.filter(edge=>{
  const before=original.get(key(edge.id));
  return before&&(before.label_offset_x!==edge.EdgeParams.label_offset_x||before.label_offset_y!==edge.EdgeParams.label_offset_y);
 }).length;
 return {...result,moved,remaining:review.problems.filter(problem=>selected.has(key(problem.id))).length};
}

function orthogonalPoints(route){
 const tokens=/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi;
 const points=[...route.path.matchAll(tokens)].map(match=>({x:Number(match[1]),y:Number(match[2])}));
 return route.path.replace(tokens,'').trim()||points.length<2||points.some((p,i)=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||i&&p.x!==points[i-1].x&&p.y!==points[i-1].y)?null:points;
}


function straightSpans(points) {
 const bends=[];
 for(const point of points) {
  const last=bends.at(-1),previous=bends.at(-2);
  if(last?.x===point.x&&last.y===point.y)continue;
  const inline=previous&&(
   previous.x===last.x&&last.x===point.x&&(last.y-previous.y)*(point.y-last.y)>=0||
   previous.y===last.y&&last.y===point.y&&(last.x-previous.x)*(point.x-last.x)>=0
  );
  if(inline)bends[bends.length-1]=point;
  else bends.push(point);
 }
 return bends;
}

export function routeLengths(routes) {
 return routes.map(route=>{
  const points=orthogonalPoints(route);
  if(!points)return null;
  return points.slice(1).reduce((length,point,i)=>
   length+Math.abs(point.x-points[i].x)+Math.abs(point.y-points[i].y),0);
 });
}

// Read-only review of exact collinear geometry. Bound crowded-channel work.
export function routeOverlaps(document,routes,{fans=false}={}){
 const lead=24;
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 const lines=new Map(),pairs=new Map();
 let checks=0,unassessed=0,ink=0;
 const report=complete=>({pairs:[...pairs.values()],complete,unassessed,...(fans?{ink}:{})});
 for(const route of routes){
  const geometry=orthogonalPoints(route);
  if(!geometry){unassessed++;continue;}
  const points=fans?straightSpans(geometry):geometry;
  const edge=edges.get(key(route.id));
  if(!edge)continue;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],vertical=a.x===b.x;
   if(!vertical&&a.y!==b.y)continue;
   const low=Math.min(vertical?a.y:a.x,vertical?b.y:b.x),high=Math.max(vertical?a.y:a.x,vertical?b.y:b.x);
   if(high-low<=8)continue;
   const line=(vertical?'x:':'y:')+(vertical?a.x:a.y);
   if(!lines.has(line))lines.set(line,[]);
   const contacts=fans?[]:null;
   if(fans&&i===1)contacts.push({id:key(edge.source),at:vertical?a.y:a.x});
   if(fans&&i===points.length-1)contacts.push({id:key(edge.target),at:vertical?b.y:b.x});
   lines.get(line).push({edge,low,high,contacts});
  }
 }
 for(const intervals of lines.values()){
  intervals.sort((a,b)=>a.low-b.low);
  let active=[];
  for(const next of intervals){
   active=active.filter(item=>item.high-next.low>8);
   for(const prior of active){
    if(++checks>100000)return report(false);
    const a=prior.edge,b=next.edge;
    if(a===b||!fans&&shareEndpoint(a,b))continue;
    const high=Math.min(prior.high,next.high),low=next.low;
    let overlap=high-low;
    if(fans){
     // Branches can share the short lead immediately adjacent to the exact
     // same attachment point. Beyond it, repeated ink hides separate wires.
     let left=low,right=high;
     for(const first of prior.contacts)for(const second of next.contacts) {
      if(first.id!==second.id||first.at!==second.at)continue;
      if(first.at===low)left=Math.max(left,low+lead);
      if(first.at===high)right=Math.min(right,high-lead);
     }
     overlap=right-left;
    }
    if(overlap<=8)continue;
    if(fans)ink+=overlap;
    const ids=[a.id,b.id].sort((a,b)=>key(a).localeCompare(key(b)));
    pairs.set(JSON.stringify(ids),ids);
    if(pairs.size>=200)return report(false);
   }
   active.push(next);
  }
 }
 return report(true);
}

// Crossings are review findings, not invented junctions or semantic errors.
// Shared endpoint relationships and collinear channels are handled separately.
export function routeCrossings(document,routes,{routeLimit=2000,segmentLimit=10000,workLimit=100000,pairLimit=200,fans=false}={}){
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 const horizontal=[],vertical=[],pairs=new Map();
 const terminals=fans?new Map():null;
 let unassessed=0,assessed=0,segments=0,checks=0,complete=true;
 for(const route of routes){
  if(assessed+unassessed>=routeLimit){complete=false;break;}
  const points=orthogonalPoints(route),edge=edges.get(key(route.id));
  if(!points||!edge){unassessed++;continue;}
  if(segments+points.length-1>segmentLimit){complete=false;break;}
  if(terminals)terminals.set(edge,[[edge.source,points[0]],[edge.target,points.at(-1)]]);
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(a.x===b.x&&a.y!==b.y)vertical.push({edge,x:a.x,low:Math.min(a.y,b.y),high:Math.max(a.y,b.y)});
   else if(a.y===b.y&&a.x!==b.x)horizontal.push({edge,y:a.y,low:Math.min(a.x,b.x),high:Math.max(a.x,b.x)});
   segments++;
  }
  assessed++;
 }
 horizontal.sort((a,b)=>a.low-b.low);vertical.sort((a,b)=>a.x-b.x);
 const finish=()=>({pairs:[...pairs.values()].map(pair=>({ids:pair.ids,points:[...pair.points.values()].sort((a,b)=>a.x-b.x||a.y-b.y)})).sort((a,b)=>key(a.ids[0]).localeCompare(key(b.ids[0]))||key(a.ids[1]).localeCompare(key(b.ids[1]))),complete,unassessed,assessed,checks});
 for(const v of vertical)for(const h of horizontal){
  if(h.low>v.x)break;
  if(++checks>workLimit){complete=false;return finish();}
  if(h.high<v.x||h.y<v.low||h.y>v.high)continue;
  if(v.edge===h.edge)continue;
  if(shareEndpoint(v.edge,h.edge)&&(!terminals||terminals.get(v.edge).some(([id,point])=>
   point.x===v.x&&point.y===h.y&&terminals.get(h.edge).some(([peer,other])=>peer===id&&other.x===v.x&&other.y===h.y))))continue;
  const ids=[v.edge.id,h.edge.id].sort((a,b)=>key(a).localeCompare(key(b))),token=JSON.stringify(ids);
  if(!pairs.has(token)){
   if(pairs.size>=pairLimit){complete=false;return finish();}
   pairs.set(token,{ids,points:new Map()});
  }
  pairs.get(token).points.set(v.x+'|'+h.y,{x:v.x,y:h.y});
 }
 return finish();
}
