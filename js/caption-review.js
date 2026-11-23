import {key,positions,theme,edgePath,edgePorts,routeContext,labelMeasure,captionRouteObstacles} from './model';

// The native route anchor and measured CSS footprint are shared with caption separation.
export function captionGeometry(document,footprints=null,limit=Infinity){
 const world=positions(document),index=new Map(document.nodes.map(node=>[key(node.id),node]));
 const context=document.edges.some(edge=>edge.EdgeParams.routing==='orthogonal')?routeContext(document):null;
 const font=theme(document).font,result=[];
 let count=0;
 for(const edge of document.edges){
  if(!edge.label)continue;
  count++;
  if(result.length>=limit)continue;
  const source=index.get(key(edge.source)),target=index.get(key(edge.target));
  const [,x,y]=edgePath(edge,...edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),document.LayoutParams),key(source.id)===key(target.id),context);
  const size=footprints?.get(key(edge.id))??labelMeasure(edge.label,edge.EdgeStyleParams.font_size,edge.EdgeStyleParams.font_family||font);
  result.push({id:edge.id,x:x+edge.EdgeParams.label_offset_x-size.width/2,y:y+edge.EdgeParams.label_offset_y-size.height/2,...size});
 }
 return {captions:result,count,world,index};
}

export function captionReview(document,{footprints=null,limit=500,workLimit=100000,includeMarkers=false}={}){
 const {captions,count,world}=captionGeometry(document,footprints,limit);
 const routes=captions.length?captionRouteObstacles(document,{world}):{boxes:[],assessed:0,count:0,complete:true};
 const obstacles=document.nodes.map(node=>{
  const p=node.NodeParams,at=world.get(key(node.id));
  return {id:node.id,x:at.x,y:at.y,width:p.width,height:p.shape==='group'?Math.min(p.height,document.LayoutParams.header):p.height};
 }).sort((a,b)=>a.x-b.x);
 const issues=new Map(),entry=id=>{
  const token=key(id);
  if(!issues.has(token))issues.set(token,{id,nodes:[],captions:[],connections:[]});
  return issues.get(token);
 };
 const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
 let checks=0;
 const finish=complete=>({count,assessed:captions.length,complete:complete&&captions.length===count&&routes.complete,checks,routesAssessed:routes.assessed,routesCount:routes.count,problems:[...issues.values()]});
 for(let i=0;i<captions.length;i++){
  const caption=captions[i];
  for(const obstacle of obstacles){
   if(obstacle.x>=caption.x+caption.width)break;
   if(++checks>workLimit)return finish(false);
   if(overlap(caption,obstacle))entry(caption.id).nodes.push(obstacle.id);
  }
  for(let j=0;j<i;j++){
   if(++checks>workLimit)return finish(false);
   const other=captions[j];
   if(overlap(caption,other)){
    entry(caption.id).captions.push(other.id);entry(other.id).captions.push(caption.id);
   }
  }
  const hit=new Set();
  if(includeMarkers)for(const marker of routes.markers??[]){
   if(++checks>workLimit)return finish(false);
   if(overlap(caption,marker)&&!hit.has(key(marker.id))){
    entry(caption.id).connections.push(marker.id);hit.add(key(marker.id));
   }
  }
  for(const obstacle of routes.boxes){
   if(obstacle.owner===key(caption.id)||hit.has(obstacle.owner))continue;
   if(++checks>workLimit)return finish(false);
   if(overlap(caption,obstacle)){entry(caption.id).connections.push(obstacle.id);hit.add(obstacle.owner);}
  }
 }
 return finish(true);
}
