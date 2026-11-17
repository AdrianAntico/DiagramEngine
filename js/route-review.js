import {key} from './model';

// Read-only review of exact collinear geometry. Bound crowded-channel work.
export function routeOverlaps(document,routes){
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 const lines=new Map(),pairs=new Map();
 let checks=0,unassessed=0;
 for(const route of routes){
  if(route.selfLoop){unassessed++;continue;}
  const edge=edges.get(key(route.id));
  if(!edge)continue;
  const tokens=/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi;
  const points=[...route.path.matchAll(tokens)].map(match=>({x:Number(match[1]),y:Number(match[2])}));
  if(route.path.replace(tokens,'').trim()){unassessed++;continue;}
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
