import {clone,defaultSides,edgePath,edgePorts,fail,key,positions,routeContext,schema,separateCaptions,theme,labelMeasure,validate} from './model';

const directions={LR:'RIGHT',RL:'LEFT',TB:'DOWN',BT:'UP'};
const sides={left:'WEST',right:'EAST',top:'NORTH',bottom:'SOUTH'};
const wireLimit=schema.params.EdgeParams.waypoints.max_items;

export async function arrangeForSlide(document,makeSolver){
 const {nodes,edges,LayoutParams:p}=document;
 if(nodes.length<2||nodes.length>75||nodes.some(n=>n.NodeParams.parent!==null||n.NodeParams.shape==='group'))
  fail('Slide layout requires 2–75 ungrouped shapes');
 if(edges.length>150)fail('Slide layout supports up to 150 connections');
 if(!edges.length||edges.some(e=>e.source===e.target||e.EdgeParams.direction!=='directed'||e.EdgeParams.routing!=='orthogonal'))
  fail('Slide layout requires directed orthogonal connections between distinct shapes');
 if(edges.some(e=>e.EdgeParams.waypoints.length||e.EdgeParams.label_offset_x!==0||e.EdgeParams.label_offset_y!==0))
  fail('Slide layout preserves authored routes and caption positions. Try it on a copy without manual waypoints or caption offsets.');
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
