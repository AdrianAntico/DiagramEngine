import {key} from './model';

function orthogonalPoints(route){
 if(route.selfLoop)return null;
 const tokens=/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi;
 const points=[...route.path.matchAll(tokens)].map(match=>({x:Number(match[1]),y:Number(match[2])}));
 return route.path.replace(tokens,'').trim()||points.length<2||points.some((p,i)=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||i&&p.x!==points[i-1].x&&p.y!==points[i-1].y)?null:points;
}

// Read-only review of exact collinear geometry. Bound crowded-channel work.
export function routeOverlaps(document,routes){
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 const lines=new Map(),pairs=new Map();
 let checks=0,unassessed=0;
 for(const route of routes){
  const points=orthogonalPoints(route);
  if(!points){unassessed++;continue;}
  const edge=edges.get(key(route.id));
  if(!edge)continue;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],vertical=a.x===b.x;
   if(!vertical&&a.y!==b.y)continue;
   const low=Math.min(vertical?a.y:a.x,vertical?b.y:b.x),high=Math.max(vertical?a.y:a.x,vertical?b.y:b.x);
   if(high-low<=8)continue;
   const line=(vertical?'x:':'y:')+(vertical?a.x:a.y);
   if(!lines.has(line))lines.set(line,[]);
   lines.get(line).push({edge,low,high});
  }
 }
 for(const intervals of lines.values()){
  intervals.sort((a,b)=>a.low-b.low);
  let active=[];
  for(const next of intervals){
   active=active.filter(item=>item.high-next.low>8);
   for(const prior of active){
    if(++checks>100000)return {pairs:[...pairs.values()],complete:false,unassessed};
    const a=prior.edge,b=next.edge;
    if(new Set([a.source,a.target,b.source,b.target].map(key)).size<4)continue;
    if(Math.min(prior.high,next.high)-next.low<=8)continue;
    const ids=[a.id,b.id].sort((a,b)=>key(a).localeCompare(key(b)));
    pairs.set(JSON.stringify(ids),ids);
    if(pairs.size>=200)return {pairs:[...pairs.values()],complete:false,unassessed};
   }
   active.push(next);
  }
 }
 return {pairs:[...pairs.values()],complete:true,unassessed};
}

// Crossings are review findings, not invented junctions or semantic errors.
// Shared endpoint relationships and collinear channels are handled separately.
export function routeCrossings(document,routes,{routeLimit=2000,segmentLimit=10000,workLimit=100000,pairLimit=200}={}){
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 const horizontal=[],vertical=[],pairs=new Map();
 let unassessed=0,assessed=0,segments=0,checks=0,complete=true;
 for(const route of routes){
  if(assessed+unassessed>=routeLimit){complete=false;break;}
  const points=orthogonalPoints(route),edge=edges.get(key(route.id));
  if(!points||!edge){unassessed++;continue;}
  if(segments+points.length-1>segmentLimit){complete=false;break;}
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
  if(new Set([v.edge.source,v.edge.target,h.edge.source,h.edge.target].map(key)).size<4)continue;
  const ids=[v.edge.id,h.edge.id].sort((a,b)=>key(a).localeCompare(key(b))),token=JSON.stringify(ids);
  if(!pairs.has(token)){
   if(pairs.size>=pairLimit){complete=false;return finish();}
   pairs.set(token,{ids,points:new Map()});
  }
  pairs.get(token).points.set(v.x+'|'+h.y,{x:v.x,y:h.y});
 }
 return finish();
}
