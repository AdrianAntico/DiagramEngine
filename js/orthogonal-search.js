// Bounded alternate channel search for unusually long automatic detours.
// The caller owns obstacle queries and validates the final native route.
export function shortOrthogonalRoute(start,end,xChannels,yChannels,clear,{workLimit=800}={}){
 const xs=[...new Set([start.x,end.x,...xChannels])].sort((a,b)=>a-b);
 const ys=[...new Set([start.y,end.y,...yChannels])].sort((a,b)=>a-b);
 if(xs.length>20||ys.length>20||!xs.every(Number.isFinite)||!ys.every(Number.isFinite))return null;
 const width=xs.length,encode=(x,y,axis)=>(y*width+x)*2+axis;
 const decode=id=>{const cell=Math.floor(id/2);return {x:cell%width,y:Math.floor(cell/width),axis:id%2};};
 const source={x:xs.indexOf(start.x),y:ys.indexOf(start.y)},target={x:xs.indexOf(end.x),y:ys.indexOf(end.y)};
 const distance=new Map(),previous=new Map(),heap=[];
 let sequence=0,work=0;
 const before=(a,b)=>a.score<b.score||a.score===b.score&&a.sequence<b.sequence;
 const push=(id,score)=>{
  const value={id,score,sequence:sequence++};let i=heap.length;heap.push(value);
  while(i){const parent=(i-1)>>1;if(!before(value,heap[parent]))break;heap[i]=heap[parent];i=parent;}heap[i]=value;
 };
 const pop=()=>{
  const first=heap[0],last=heap.pop();if(heap.length){let i=0;
   while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&before(heap[child+1],heap[child]))child++;
    if(!before(heap[child],last))break;heap[i]=heap[child];i=child;}
   heap[i]=last;
  }return first;
 };
 // Both axes permit a neutral first step; the caller scores endpoint turns.
 for(const axis of [0,1]){const id=encode(source.x,source.y,axis);distance.set(id,0);push(id,0);}
 while(heap.length){
  const current=pop();if(current.score!==distance.get(current.id))continue;
  if(++work>workLimit)return null;
  const at=decode(current.id);
  if(at.x===target.x&&at.y===target.y){
   const path=[];let id=current.id;
   while(id!==undefined){const p=decode(id);path.push({x:xs[p.x],y:ys[p.y]});id=previous.get(id);}
   path.reverse();
   const simplified=[];
   for(const p of path){
    const a=simplified.at(-2),b=simplified.at(-1);
    if(a&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))simplified[simplified.length-1]=p;
    else simplified.push(p);
   }
   return simplified;
  }
  for(const [dx,dy,axis]of [[-1,0,0],[1,0,0],[0,-1,1],[0,1,1]]){
   const x=at.x+dx,y=at.y+dy;if(x<0||y<0||x>=xs.length||y>=ys.length)continue;
   const p={x:xs[at.x],y:ys[at.y]},q={x:xs[x],y:ys[y]};
   if(!clear(p,q))continue;
   const id=encode(x,y,axis),score=current.score+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(axis===at.axis?0:8);
   if(score>=(distance.get(id)??Infinity))continue;
   distance.set(id,score);previous.set(id,current.id);push(id,score);
  }
 }
 return null;
}
