import {bpmnExternalLabel,clone,defaultSides,edgePath,edgePorts,fail,key,positions,routeContext,schema,sectionOwner,separateCaptions,theme,labelMeasure,translateWaypoints,validate} from './model';

const directions={LR:'RIGHT',RL:'LEFT',TB:'DOWN',BT:'UP'};
const sides={left:'WEST',right:'EAST',top:'NORTH',bottom:'SOUTH'};
const wireLimit=schema.params.EdgeParams.waypoints.max_items;

export async function arrangeForSlide(document,makeSolver){
 const {nodes,edges,LayoutParams:p}=document;
 if(nodes.length<2||nodes.length>75)
  fail('Slide layout requires 2–75 shapes');
 if(edges.length>150)fail('Slide layout supports up to 150 connections');
 if(nodes.some(bpmnExternalLabel))fail('Slide layout cannot verify clearance for external BPMN labels. The original was kept.');
 if(!edges.length||edges.some(e=>e.source===e.target||e.EdgeParams.direction!=='directed'||e.EdgeParams.routing!=='orthogonal'))
  fail('Slide layout requires directed orthogonal connections between distinct shapes');
 if(nodes.some(n=>n.NodeParams.shape==='group')||edges.some(authoredRoute))return arrangeSlideBlocks(document);
 const options={
  'elk.algorithm':'layered','elk.direction':directions[p.direction],'elk.edgeRouting':'ORTHOGONAL',
  'elk.layered.wrapping.strategy':'SINGLE_EDGE','elk.aspectRatio':'1.7777778',
  'elk.spacing.nodeNode':String(p.gap),'elk.layered.spacing.nodeNodeBetweenLayers':String(p.rank_gap),
  'elk.randomSeed':'1','elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES',
  'elk.layered.spacing.edgeNodeBetweenLayers':'24','elk.spacing.edgeNode':'24',
 };
 const implicit=defaultSides(p.direction);
 const children=nodes.map(node=>{
  const {width,height}=node.NodeParams;
  const portSpec=[...node.ports,
   {id:'@source',side:implicit[0],offset:.5},{id:'@target',side:implicit[1],offset:.5}];
  return {id:key(node.id),width,height,layoutOptions:{'elk.portConstraints':'FIXED_POS'},
   ports:portSpec.map(({id,side,offset})=>({
    id:key(node.id)+'/'+id,width:0,height:0,
    x:side==='left'?0:side==='right'?width:width*offset,
    y:side==='top'?0:side==='bottom'?height:height*offset,
    layoutOptions:{'elk.port.side':sides[side]},
   }))};
 });
 const font=theme(document).font;
 const connections=edges.map(edge=>{
  const p=edge.EdgeParams, style=edge.EdgeStyleParams;
  const connection={id:key(edge.id),sources:[key(edge.source)+'/'+(p.source_port??'@source')],
   targets:[key(edge.target)+'/'+(p.target_port??'@target')]};
  if(edge.label)connection.labels=[{text:edge.label,...labelMeasure(edge.label,style.font_size,style.font_family||font)}];
  return connection;
 });
 const solver=makeSolver();
 let result;
 try{result=await solver.layout({id:'slide',layoutOptions:options,children,edges:connections});}
 finally{solver.dispose();}
 const draft=clone(document), placed=new Map(result.children?.map(node=>[node.id,node])), routes=new Map(result.edges?.map(edge=>[edge.id,edge]));
 for(const node of draft.nodes){
  const placedNode=placed.get(key(node.id));
  if(!Number.isFinite(placedNode?.x)||!Number.isFinite(placedNode?.y))fail('Slide layout returned incomplete shape positions');
  Object.assign(node.NodeParams,{x:placedNode.x,y:placedNode.y});
 }
 for(const edge of draft.edges){
  const sections=routes.get(key(edge.id))?.sections;
  if(sections?.length!==1)fail('Slide layout could not preserve an editable route');
  const bends=sections[0].bendPoints??[];
  if(bends.length>wireLimit)fail('Slide layout route exceeds the editable waypoint limit');
  edge.EdgeParams.waypoints=bends.map(({x,y})=>[x,y]);
 }
 const world=positions(draft), context=routeContext(draft);
 for(const edge of draft.edges){
  const source=context.index.get(key(edge.source)),target=context.index.get(key(edge.target));
  const [a,b]=edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),p);
  const [, , ,route]=edgePath(edge,a,b,false,context);
  if(!route||route.collisions)fail('Slide layout could not route '+(edge.label||source.label+' to '+target.label)+' clear of all shapes. The original was kept.');
 }
 const captions=separateCaptions(draft);
 if(captions.remaining)fail('Slide layout could not place every caption clearly');
 return validate(captions.document);
}

const authoredRoute=edge=>{
 const p=edge.EdgeParams;
 return p.waypoints.length||p.label_offset_x!==0||p.label_offset_y!==0;
};

function slideEdgeGeometry(edge,world,context,layout){
 const from=context.index.get(key(edge.source)),to=context.index.get(key(edge.target));
 return edgePath(edge,...edgePorts(edge,from,world.get(key(from.id)),to,world.get(key(to.id)),layout),false,context);
}

function arrangeSlideBlocks(document){
 const {nodes,edges,LayoutParams:layout}=document;
 const roots=nodes.filter(node=>node.NodeParams.parent===null);
 if(roots.length<2)fail('Slide layout needs at least two top-level objects to arrange without changing their contents');
 const rootOwner=sectionOwner(new Map(nodes.map(node=>[node.id,node])),roots.map(node=>node.id));
 const representatives=new Map(roots.map(node=>[node.id,node.id]));
 const representative=id=>{
  while(representatives.get(id)!==id)id=representatives.get(id);
  return id;
 };
 // The endpoints of an authored route must move by the same translation.
 for(const edge of edges){
  if(!authoredRoute(edge))continue;
  const from=representative(rootOwner(edge.source)),to=representative(rootOwner(edge.target));
  if(from!==to)representatives.set(to,from);
 }
 const blocks=roots.filter(node=>representatives.get(node.id)===node.id);
 if(blocks.length<2)fail('Authored routes connect all top-level objects. Slide layout cannot compact them without changing authored geometry.');
 const owner=id=>representative(rootOwner(id));
 const external=edges.filter(edge=>owner(edge.source)!==owner(edge.target));
 const world=positions(document),context=routeContext(document),font=theme(document).font;
 const footprints=new Map(edges.filter(edge=>edge.label).map(edge=>[key(edge.id),
  labelMeasure(edge.label,edge.EdgeStyleParams.font_size,edge.EdgeStyleParams.font_family||font)]));
 const internal=new Map();
 const bounds=new Map(blocks.map(node=>[node.id,{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity}]));
 const include=(id,x,y,width=0,height=0)=>{
  const box=bounds.get(id);
  box.left=Math.min(box.left,x);box.top=Math.min(box.top,y);
  box.right=Math.max(box.right,x+width);box.bottom=Math.max(box.bottom,y+height);
 };
 for(const node of nodes){
  const {x,y}=world.get(key(node.id)),{width,height}=node.NodeParams;
  include(owner(node.id),x,y,width,height);
 }
 // Reserve the actual internal route and caption footprint, including authored overhangs.
 for(const edge of edges){
  const id=owner(edge.source);
  if(id!==owner(edge.target))continue;
  const geometry=slideEdgeGeometry(edge,world,context,layout);
  const [,x,y,route]=geometry;
  internal.set(edge.id,geometry);
  for(const point of route.points)include(id,point.x-12,point.y-12,24,24);
  if(edge.label){
   const {width,height}=footprints.get(key(edge.id));
   include(id,x+edge.EdgeParams.label_offset_x-width/2,y+edge.EdgeParams.label_offset_y-height/2,width,height);
  }
 }
 const horizontal=layout.direction==='LR'||layout.direction==='RL';
 const reverse=layout.direction==='RL'||layout.direction==='BT';
 const items=blocks.map(node=>{
  const box=bounds.get(node.id);
  return {id:node.id,width:box.right-box.left,height:box.bottom-box.top,x:box.left,y:box.top};
 }).sort((a,b)=>(reverse?-1:1)*(horizontal?a.x-b.x:a.y-b.y)||(horizontal?a.y-b.y:a.x-b.x));
 const gap=Math.max(48,layout.rank_gap,layout.gap);
 const candidates=[];
 // Keep original reading order while comparing different numbers of objects per track.
 for(let count=1;count<=items.length;count++){
  const locations=new Map();
  let main=0,cross=0,track=0,extent=0;
  items.forEach((item,i)=>{
   if(i&&i%count===0){main=0;cross+=track+gap;track=0;}
   locations.set(item.id,horizontal?{x:main,y:cross}:{x:cross,y:main});
   main+=(horizontal?item.width:item.height)+gap;
   track=Math.max(track,horizontal?item.height:item.width);
   extent=Math.max(extent,main-gap);
  });
  const [width,height]=horizontal?[extent,cross+track]:[cross+track,extent];
  if(width>12000||height>12000)continue;
  candidates.push({locations,width,height,scale:Math.min(1080/width,608/height)});
 }
 candidates.sort((a,b)=>b.scale-a.scale);
 for(const {locations,width,height} of candidates.slice(0,3)){
  const translations=new Map(blocks.map(node=>{
   const item=bounds.get(node.id),at=locations.get(node.id);
   const x=layout.direction==='RL'?width-at.x-(item.right-item.left):at.x;
   const y=layout.direction==='BT'?height-at.y-(item.bottom-item.top):at.y;
   return [node.id,[x-item.left,y-item.top]];
  }));
  const proposed=nodes.map(node=>{
   const p=node.NodeParams;
   if(p.parent!==null)return node;
   const [dx,dy]=translations.get(owner(node.id));
   return {...node,NodeParams:{...p,x:dx?p.x+dx:p.x,y:dy?p.y+dy:p.y}};
  });
  const routes=edges.map(edge=>{
   if(!internal.has(edge.id)||!edge.EdgeParams.waypoints.length)return edge;
   const [dx,dy]=translations.get(owner(edge.source));
   return dx||dy?translateWaypoints(edge,dx,dy):edge;
  });
  const draft={...document,nodes:proposed,edges:routes};
  const placed=positions(draft),routing=routeContext(draft);
  if(external.some(edge=>slideEdgeGeometry(edge,placed,routing,layout)[3]?.collisions!==0))continue;
  const internalChanged=draft.edges.some(edge=>{
   const before=internal.get(edge.id);
   if(!before)return false;
   const [dx,dy]=translations.get(owner(edge.source));
   const unchanged=(x,y,a,b)=>Math.abs((x+dx)-a)<=1e-6&&Math.abs((y+dy)-b)<=1e-6;
   const [,x,y,route]=slideEdgeGeometry(edge,placed,routing,layout),prior=before[3];
   return route.collisions!==prior.collisions||route.points.length!==prior.points.length||
    route.points.some((p,i)=>!unchanged(prior.points[i].x,prior.points[i].y,p.x,p.y))||
    (edge.label&&!unchanged(before[1],before[2],x,y));
  });
  if(internalChanged)continue;
  const labels=external.filter(edge=>edge.label).map(edge=>edge.id);
  if(!labels.length)return validate(draft);
  const captions=separateCaptions(draft,labels,{automatic:true,footprints});
  if(!captions.remaining)return captions.document;
 }
 fail('Slide layout could not preserve internal routes and clear cross-group connections. The original was kept.');
}
