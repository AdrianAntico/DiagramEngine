import {automaticChannelAlternatives,bpmnExternalLabel,bpmnLabelObstacles,captionAssociationLimit,clone,defaultSides,defaults,edgePath,edgePorts,estimatedCompartmentWidth,estimatedPlainLabelHeight,fail,fitContainers,fitLabels,key,positions,routeCaptionGap,routeContext,schema,sectionOwner,separateCaptions,theme,labelMeasure,translateWaypoints,validate} from './model';
import {arrangeGraph} from './layout';
import {foldHubTree} from './hub-layout';
import {arrangeAdjacentStages} from './stage-layout';
import {endpointSides} from './channel-refinement';
import {routeCrossings,routeOverlaps} from './route-review';
import {captionReview} from './caption-review';

const directions={LR:'RIGHT',RL:'LEFT',TB:'DOWN',BT:'UP'};
const sides={left:'WEST',right:'EAST',top:'NORTH',bottom:'SOUTH'};
const wireLimit=schema.params.EdgeParams.waypoints.max_items;
const rectangularPortShapes=new Set(['rectangle','roundrect']);
const framePadding=40;

export async function arrangeForSlide(document,makeSolver,{width=1080,height=608,reflow=false,minimumFontSize=0}={}){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<160||height<160||width>4000||height>4000||typeof reflow!=='boolean')fail('Choose a viewing frame between 160 and 4000 pixels');
 if(!Number.isFinite(minimumFontSize)||minimumFontSize!==0&&(minimumFontSize<6||minimumFontSize>100))fail('Choose a minimum native font size from 6 to 100, or 0 to preserve authored sizes');
 if(minimumFontSize&&!reflow)fail('Text enlargement requires explicit content reflow');
 const frame={width,height};
 const {nodes,edges,LayoutParams:p}=document;
 if(nodes.length<2||nodes.length>75)
  fail('Slide layout requires 2–75 shapes');
 if(edges.length>150)fail('Slide layout supports up to 150 connections');
 const external=nodes.map(bpmnExternalLabel).filter(Boolean);
 if(external.some(label=>!label.generated))fail('Slide layout cannot verify clearance for authored BPMN label bounds or native timer labels. The original was kept.');
 const check=draft=>external.length?measurePlacement(draft,frame).document:draft;
 const importedPolyline=e=>e.EdgeParams.routing==='straight'&&e.metadata.bpmn?.type==='sequenceFlow'&&typeof e.metadata.bpmn.diId==='string';
 if(edges.some(e=>e.EdgeParams.routing!=='orthogonal'&&!(reflow&&importedPolyline(e))||
   e.source===e.target&&(!reflow||e.EdgeParams.routing!=='orthogonal'||e.EdgeParams.waypoints.length)))
  fail('Slide layout requires orthogonal connections. Automatic orthogonal self-loops require explicit reflow.');
 if(reflow){
  const prepared=publicationTypography(document,minimumFontSize);
  for(const edge of prepared.edges)if(importedPolyline(edge))edge.EdgeParams.routing='orthogonal';
  const compact=minimumFontSize&&compactTypography(document,prepared,minimumFontSize);
  if(compact)return chooseTypographyReflow(prepared,compact,makeSolver,frame);
  const ordinary=await reflowForFrame(prepared,makeSolver,frame,Boolean(external.length),minimumFontSize===0?document:null);
  return minimumFontSize?chooseDisconnectedFrame(document,prepared,ordinary,makeSolver,frame):ordinary;
 }
 // Pack independent sections intact before considering any route changes.
 const intact=arrangeSlideBlocks(document,frame,true,true);
 if(intact)return check(intact);
 if(nodes.some(n=>n.NodeParams.shape==='group')||edges.some(authoredRoute))return check(arrangeSlideBlocks(document,frame));
 return check(await chooseFlatLayout(document,makeSolver,frame));
}

async function chooseFlatLayout(document,makeSolver,frame){
 const ordinary=await arrangeFlatLayout(document,makeSolver,frame);
 if(!offersDistinctPorts(document))return ordinary;
 try{
  const routed=await arrangeFlatLayout(document,makeSolver,frame,{spread:true});
  const original=measurePlacement(ordinary,frame),alternative=measurePlacement(routed,frame);
  if(alternative.scale<original.scale)return ordinary;
  const before=visualScore(original),after=visualScore(alternative);
  if(before&&after&&after.pairs<=before.pairs&&after.crossing<=before.crossing&&after.overlap<=before.overlap&&
     after.detached<=before.detached&&after.worst<=before.worst&&
     (after.pairs<before.pairs||after.crossing<before.crossing||after.overlap<before.overlap))return routed;
 }catch(error){
  if(/cancelled/i.test(error.message))throw error;
 }
 return ordinary;
}

function offersDistinctPorts({nodes,edges},mixedShapes=false,allowLoops=false){
 // Bounded solver proposals may assign automatic ports on flat rectangles.
 if(edges.length<2||edges.length>80||!allowLoops&&edges.some(edge=>edge.source===edge.target)||
    nodes.some(n=>n.ports.length||(!rectangularPortShapes.has(n.NodeParams.shape)&&
     !(mixedShapes&&['ellipse','diamond'].includes(n.NodeParams.shape)))))return false;
 const degree=new Set();
 return edges.some(edge=>edge.source!==edge.target&&['source','target'].some(role=>{
  const attachment=role+key(edge[role]);
  if(degree.has(attachment))return true;
  degree.add(attachment);
  return false;
 }));
}

async function arrangeFlatLayout(document,makeSolver,frame,{spread=false,compact=false,layering=null}={}){
 const {nodes,edges,LayoutParams:p}=document;
 const options={
  'elk.algorithm':'layered','elk.direction':directions[p.direction],'elk.edgeRouting':'ORTHOGONAL',
  'elk.layered.wrapping.strategy':'SINGLE_EDGE','elk.aspectRatio':String(frame.width/frame.height),
  'elk.spacing.nodeNode':String(p.gap),'elk.layered.spacing.nodeNodeBetweenLayers':String(p.rank_gap),
  'elk.randomSeed':'1','elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES',
  'elk.layered.spacing.edgeNodeBetweenLayers':'24','elk.spacing.edgeNode':'24',
 };
 if(spread)Object.assign(options,{
  'elk.layered.considerModelOrder.strategy':'NONE',
  'elk.layered.nodePlacement.strategy':'NETWORK_SIMPLEX',
  'elk.layered.thoroughness':'24',
  'elk.spacing.portPort':'6','elk.layered.spacing.edgeEdgeBetweenLayers':'12',
 });
 if(compact){
  // Compact the solver's empty tracks. Keep the input's spacing settings
  // for future arrangements, and keep independent paths wider than the ink.
  const edgeGap=Math.max(3,Math.ceil(Math.max(...edges.map(e=>e.EdgeStyleParams.width)))+1);
  const clearance=Math.max(16,edgeGap*2);
  Object.assign(options,{
   'elk.spacing.nodeNode':String(Math.min(p.gap,12)),
   'elk.layered.spacing.nodeNodeBetweenLayers':String(Math.min(p.rank_gap,20)),
   'elk.layered.spacing.edgeNodeBetweenLayers':String(clearance),'elk.spacing.edgeNode':String(clearance),
   'elk.layered.spacing.edgeEdgeBetweenLayers':String(edgeGap),
   'elk.layered.compaction.postCompaction.strategy':'EDGE_LENGTH',
  });
 }
 if(layering)options['elk.layered.layering.strategy']=layering;
 const implicit=defaultSides(p.direction);
 // An ellipse exposes exact contour anchors. Diamond ports remain at their
 // cardinal positions to avoid placing terminals off the visible shape.
 const shouldSpread=node=>spread&&node.NodeParams.shape!=='diamond';
 const children=nodes.map(node=>{
  const {width,height}=node.NodeParams;
  const portSpec=[...node.ports,
   {id:'@source',side:implicit[0],offset:.5},{id:'@target',side:implicit[1],offset:.5}];
  return {id:key(node.id),width,height,layoutOptions:{'elk.portConstraints':shouldSpread(node)?'FIXED_SIDE':'FIXED_POS'},
   ports:shouldSpread(node)?[]:portSpec.map(({id,side,offset})=>({
    id:key(node.id)+'/'+id,width:0,height:0,
    x:side==='left'?0:side==='right'?width:width*offset,
    y:side==='top'?0:side==='bottom'?height:height*offset,
    layoutOptions:{'elk.port.side':sides[side]},
   }))};
 });
 const childrenById=spread?new Map(children.map(node=>[node.id,node])):null;
 const solverPort=(edge,role)=>key(edge[role])+'/'+key(edge.id)+'/'+role;
 const font=theme(document).font;
 const connections=edges.map(edge=>{
  const p=edge.EdgeParams, style=edge.EdgeStyleParams;
  const connection={id:key(edge.id)};
  for(const [i,role] of ['source','target'].entries()){
   const node=key(edge[role]);
   if(edge.source===edge.target){
    // ELK reserves exterior space; native routing owns the loop's actual arms.
    connection[role+'s']=[node];
    continue;
   }
   const movable=spread&&childrenById.get(node).layoutOptions['elk.portConstraints']==='FIXED_SIDE';
   const id=movable?solverPort(edge,role):node+'/'+(p[role+'_port']??'@'+role);
   connection[role+'s']=[id];
   if(movable)childrenById.get(node).ports.push({id,width:0,height:0,
    layoutOptions:{'elk.port.side':sides[implicit[i]]}});
  }
  if(edge.label)connection.labels=[{text:edge.label,...labelMeasure(edge.label,style.font_size,style.font_family||font)}];
  return connection;
 });
 const solver=makeSolver();
 let result;
 try{result=await solver.layout({id:'slide',layoutOptions:options,children,edges:connections});}
 finally{solver.dispose?.();}
 const draft=clone(document), placed=new Map(result.children?.map(node=>[node.id,node])), routes=new Map(result.edges?.map(edge=>[edge.id,edge]));
 const draftNodes=spread?new Map(draft.nodes.map(node=>[key(node.id),node])):null;
 for(const node of draft.nodes){
  const placedNode=placed.get(key(node.id));
  if(!Number.isFinite(placedNode?.x)||!Number.isFinite(placedNode?.y))fail('Slide layout returned incomplete shape positions');
  if(spread&&(placedNode.width!==node.NodeParams.width||placedNode.height!==node.NodeParams.height))
   fail('Slide layout did not preserve shape dimensions');
  Object.assign(node.NodeParams,{x:placedNode.x,y:placedNode.y});
 }
 for(const edge of draft.edges){
  // Native orthogonal loops stay attached and use the same clearance checks as other routes.
  if(edge.source===edge.target)continue;
  const sections=routes.get(key(edge.id))?.sections;
  if(sections?.length!==1)fail('Slide layout could not preserve an editable route');
  const bends=sections[0].bendPoints??[];
  if(bends.length>wireLimit)fail('Slide layout route exceeds the editable waypoint limit');
  edge.EdgeParams.waypoints=bends.map(({x,y})=>[x,y]);
  if(spread)for(const [i,role] of ['source','target'].entries()){
   const node=draftNodes.get(key(edge[role])),side=implicit[i],g=node.NodeParams;
   if(!shouldSpread(node))continue;
   const port=placed.get(key(node.id)).ports?.find(p=>p.id===solverPort(edge,role));
   const offset=side==='left'||side==='right'?port?.y/g.height:port?.x/g.width;
   if(!Number.isFinite(offset)||offset<0||offset>1)fail('Slide layout returned an incomplete port position');
   if(offset===.5)continue;
   const id='frame-'+(node.ports.length+1);
   node.ports.push({...defaults('Port'),id,side,offset});
   edge.EdgeParams[role+'_port']=id;
  }
 }
 if(spread)attachCompactLoops(draft);
 const world=positions(draft), context=routeContext(draft);
 for(const edge of draft.edges){
  const source=context.index.get(key(edge.source)),target=context.index.get(key(edge.target));
  const [a,b]=edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),p);
  const [, , ,route]=edgePath(edge,a,b,edge.source===edge.target,context);
  if(!route||route.collisions)fail('Slide layout could not route '+(edge.label||source.label+' to '+target.label)+' clear of all shapes. The original was kept.');
 }
 const captions=separateSlideCaptions(draft);
 if(captions.remaining)fail('Slide layout could not place every caption clearly');
 return validate(captions.document);
}

function attachCompactLoops(document){
 const loops=document.edges.filter(edge=>edge.source===edge.target);
 if(!loops.length)return;
 const world=positions(document),context=routeContext(document);
 const horizontal=['LR','RL'].includes(document.LayoutParams.direction);
 const preferences=horizontal?['top','bottom','right','left']:['right','left','bottom','top'];
 const used=new Map();
 for(const edge of loops){
  const node=context.index.get(key(edge.source));
  if(node.NodeParams.shape==='diamond')continue;
  if(!used.has(node.id))used.set(node.id,new Set());
  const claimed=used.get(node.id),at=world.get(key(node.id));
  let best=null;
  for(const side of preferences){
   if(claimed.has(side))continue;
   const ports=[.25,.75].map((offset,i)=>({...defaults('Port'),id:'frame-'+(node.ports.length+i+1),side,offset}));
   const endpoint={...node,ports:[...node.ports,...ports]};
   const params={...edge.EdgeParams,source_port:ports[0].id,target_port:ports[1].id};
   const proposed={...edge,EdgeParams:params};
   const route=edgePath(proposed,...edgePorts(proposed,endpoint,at,endpoint,at,document.LayoutParams),true,context)[3];
   if(!route||route.collisions)continue;
   const axis=side==='left'||side==='right'?'x':'y';
   const extent=Math.max(...route.points.map(point=>point[axis]))-Math.min(...route.points.map(point=>point[axis]));
   if(!best||extent<best.extent)best={ports,params,extent,side};
  }
  if(best){
   claimed.add(best.side);
   node.ports.push(...best.ports);
   edge.EdgeParams=best.params;
  }
 }
}

function publicationTypography(document,minimum){
 // An explicit preview option, never part of ordinary export or protected layout.
 const draft=clone(document),font=theme(draft).font;
 for(const node of draft.nodes)if(node.label||node.NodeContentParams.kind!=='plain')
  node.NodeStyleParams.font_size=Math.max(node.NodeStyleParams.font_size,minimum);
 for(const edge of draft.edges)if(edge.label)
  edge.EdgeStyleParams.font_size=Math.max(edge.EdgeStyleParams.font_size,minimum);
 for(const node of draft.nodes)if(node.NodeParams.shape==='group'&&node.label){
  const style=node.NodeStyleParams;
  const size=labelMeasure(node.label,style.font_size,style.font_family||font,style.font_weight,node.NodeParams.width-28);
  draft.LayoutParams.header=Math.max(draft.LayoutParams.header,Math.ceil(size.height-6+8));
 }
 // Calculate intrinsic shape sizes before arrangement. The subsequent solver
 // allocates container space and moves neighboring groups together.
 return fitLabels(draft,null,{expandContainers:false});
}

const plainWordWidth=(word,style)=>estimatedCompartmentWidth(word,style.font_size,style.font_weight);
const widestWord=(label,style)=>Math.max(...label.split(/\s+/u).map(word=>plainWordWidth(word,style)));

function compactTypography(original,prepared,minimum){
 // A second, content-sized layout is useful for plain imported card graphs.
 // Keep custom outlines, named attachments, captions, and manual waypoints on
 // the ordinary path. The additional solver pass is bounded to small graphs.
 if(original.nodes.length>32||original.edges.length>60||original.edges.some(edge=>authoredRoute(edge)||edge.label)||
    original.nodes.some(node=>{
     const g=node.NodeParams,s=node.NodeStyleParams;
     return g.parent!==null||!rectangularPortShapes.has(g.shape)||g.clip_path||s.mask_path||s.label_angle||
      node.NodeContentParams.kind!=='plain'||node.ImageParams.src||node.ports.length||!node.label.trim()||s.font_size>=minimum;
    }))return null;
 const draft=clone(prepared);
 for(const node of draft.nodes){
  const g=node.NodeParams,s=node.NodeStyleParams;
  const maxTextWidth=s.font_size*18;
  if(widestWord(node.label,s)>maxTextWidth)return null;
  const preferred=Math.max(...node.label.split('\n').map(line=>plainWordWidth(line,s)));
  // Match the renderer's 12 px inset on each side and use the same wrapping
  // estimate in both installed hosts. A small allowance covers glyph bearings.
  g.width=Math.max(82,Math.ceil(Math.min(maxTextWidth,preferred)*1.035)+24);
  g.height=estimatedPlainLabelHeight(node.label,g.width-24,s.font_size,s.font_weight);
 }
 return validate(draft);
}

async function chooseTypographyReflow(standard,compact,makeSolver,frame){
 let baseline,alternative,refusal,best=null;
 try{baseline=await reflowForFrame(standard,makeSolver,frame);}
 catch(error){
  if(/cancelled/i.test(error.message)||!error.message.startsWith('DIAGRAMENGINE:'))throw error;
  refusal=error;
 }
 const before=baseline&&measurePlacement(baseline,frame);
 const prior=before&&visualScore(before);
 const oldFans=prior&&routeOverlaps(baseline,before.routes,{fans:true});
 const avoidsBreaks=baseline?.nodes.some(node=>widestWord(node.label,node.NodeStyleParams)>node.NodeParams.width-24);
 const review=oldFans?.complete&&!oldFans.unassessed?after=>{
  // A modest scale trade can keep long identifiers intact. Evaluate each
  // compact solver route against the standard layout, even when the compact
  // layout's largest alternative is too crowded to keep.
  if(after.scale<before.scale*(avoidsBreaks?.90:1.01)||best&&after.scale<=best.scale)return;
  const next=visualScore(after);
  if(!next||next.pairs>prior.pairs||next.crossing>prior.crossing||next.overlap>prior.overlap)return;
  const newFans=routeOverlaps(after.document,after.routes,{fans:true});
  if(newFans.complete&&!newFans.unassessed&&newFans.pairs.length<=oldFans.pairs.length&&
     newFans.ink*after.scale<=oldFans.ink*before.scale)best=after;
 }:null;
 try{alternative=await reflowForFrame(compact,makeSolver,frame,false,null,review);}
 catch(error){
  if(/cancelled/i.test(error.message)||!error.message.startsWith('DIAGRAMENGINE:'))throw error;
  if(!baseline)throw refusal??error;
 }
 if(!baseline)return alternative;
 if(review&&alternative)review(measurePlacement(alternative,frame));
 return best?.document??baseline;
}

const authoredRoute=edge=>{
 const p=edge.EdgeParams;
 return p.waypoints.length||p.label_offset_x!==0||p.label_offset_y!==0;
};

function frameComponents(nodes,edges){
 const neighbors=new Map(nodes.map(node=>[key(node.id),[]]));
 for(const edge of edges){
  const source=key(edge.source),target=key(edge.target);
  neighbors.get(source).push(target);
  neighbors.get(target).push(source);
 }
 const visited=new Map(),components=[];
 for(const node of nodes){
  const start=key(node.id);
  if(visited.has(start))continue;
  const members=[start],component={nodes:[],edges:[]};
  visited.set(start,component);components.push(component);
  for(const id of members)for(const next of neighbors.get(id)){
   if(visited.has(next))continue;
   visited.set(next,component);members.push(next);
  }
 }
 for(const node of nodes)visited.get(key(node.id)).nodes.push(node);
 for(const edge of edges)visited.get(key(edge.source)).edges.push(edge);
 return components;
}

async function chooseDisconnectedFrame(original,prepared,ordinary,makeSolver,frame){
 // Independently arranged sections keep their solved routes and captions.
 // Only explicit typography reflow can change these plain card dimensions.
 if(!original.edges.some(edge=>edge.label)||original.edges.length>60||
    original.edges.some(edge=>authoredRoute(edge)||edge.source===edge.target||edge.EdgeParams.routing!=='orthogonal')||
    original.nodes.some(node=>{
     const g=node.NodeParams,s=node.NodeStyleParams;
     return g.parent!==null||!rectangularPortShapes.has(g.shape)||g.clip_path||s.mask_path||s.label_angle||
      node.NodeContentParams.kind!=='plain'||node.ImageParams.src||node.ports.length||!node.label.trim();
    }))return ordinary;
 const draft=clone(prepared);
 for(const node of draft.nodes){
  const g=node.NodeParams,s=node.NodeStyleParams,lines=node.label.split('\n');
  const preferred=Math.max(...lines.map(line=>plainWordWidth(line,s)));
  if(lines.length>4||preferred>s.font_size*30)return ordinary;
  // Reserve the SVG text insets and conservative line height, independent of
  // source node padding. Underestimated glyph bounds must never drive packing.
  g.width=Math.max(82,Math.ceil(preferred*1.035)+24);
  g.height=Math.max(s.radius*2,Math.ceil(lines.length*s.font_size*1.4+12));
 }
 const components=frameComponents(draft.nodes,draft.edges);
 if(components.length<2||components.length>24)return ordinary;
 const gap=Math.max(6,...draft.nodes.map(node=>Math.ceil(node.NodeStyleParams.border_width*2)));
 const layout=draft.LayoutParams;
 try{
  const before=measurePlacement(ordinary,frame),prior=visualScore(before);
  if(!prior)return ordinary;
  const positionsById=new Map(),routesById=new Map();
  let y=0;
  for(const component of components){
   const solved=await arrangeGraph({...draft,...component,LayoutParams:{...layout,
    algorithm:'elk-layered',gap,rank_gap:Math.min(layout.rank_gap,48)}},null,[],makeSolver);
   const box=measurePlacement({...solved,LayoutParams:layout},frame);
   const dx=framePadding-box.left,dy=y+framePadding-box.top;
   for(const node of solved.nodes){
    const g=node.NodeParams;
    positionsById.set(key(node.id),{...node,NodeParams:{...g,x:g.x+dx,y:g.y+dy}});
   }
   for(const edge of solved.edges)routesById.set(key(edge.id),translateWaypoints(edge,dx,dy));
   y+=box.bottom-box.top-framePadding*2+gap;
  }
  const placed={...draft,nodes:draft.nodes.map(node=>positionsById.get(key(node.id))),
   edges:draft.edges.map(edge=>routesById.get(key(edge.id)))};
  const packed=arrangeSlideBlocks(placed,frame,false,true,gap);
  let selected=ordinary,fitted=before.smallest*before.scale*1.05;
  for(const candidate of [packed,placed].filter(Boolean)){
   const separated=separateSlideCaptions(candidate);
   if(separated.remaining)continue;
   const after=measurePlacement(separated.document,frame),next=visualScore(after);
   // A few fitted pixels of air between caption and connector may avoid
   // an overlap without weakening the association.
   if(!next||next.pairs>prior.pairs||next.crossing>prior.crossing||next.overlap>prior.overlap||
      next.detached>prior.detached||next.worst>Math.max(5,prior.worst+1))continue;
   const size=after.smallest*after.scale;
   if(size>fitted){selected=after.document;fitted=size;}
  }
  return selected;
 }catch(error){
  if(/cancelled/i.test(error.message)||!error.message.startsWith('DIAGRAMENGINE:'))throw error;
 }
 return ordinary;
}

function slideEdgeGeometry(edge,world,context,layout,index=context.index){
 const from=index.get(key(edge.source)),to=index.get(key(edge.target));
 return edgePath(edge,...edgePorts(edge,from,world.get(key(from.id)),to,world.get(key(to.id)),layout),false,context);
}

function separateSlideCaptions(document,ids=null,options={}){
 const hasExternal=document.nodes.some(bpmnExternalLabel);
 const fixedLabels=hasExternal?bpmnLabelObstacles(document,positions(document),theme(document).font):[];
 return separateCaptions(document,ids,{...options,fixedLabels});
}

function measurePlacement(document,frame,sharedRouting=null){
 const world=sharedRouting?.world??positions(document),context=sharedRouting?.context??routeContext(document);
 const index=sharedRouting?new Map(document.nodes.map(node=>[key(node.id),node])):context.index;
 const font=theme(document).font;
 const routes=[],gaps=[],fixed=bpmnLabelObstacles(document,world,font),obstacles=[];
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,smallest=Infinity;
 const include=(x,y,width=0,height=0)=>{
  left=Math.min(left,x-framePadding);top=Math.min(top,y-framePadding);
  right=Math.max(right,x+width+framePadding);bottom=Math.max(bottom,y+height+framePadding);
 };
 for(const node of document.nodes){
  const at=world.get(key(node.id)),g=node.NodeParams;include(at.x,at.y,g.width,g.height);
  if(fixed.length)obstacles.push({...at,width:g.width,height:g.shape==='group'?Math.min(g.height,document.LayoutParams.header):g.height,id:node.id});
  if(node.label||node.NodeContentParams.kind!=='plain')smallest=Math.min(smallest,node.NodeStyleParams.font_size);
  if(node.ports.some(port=>port.label))smallest=Math.min(smallest,9);
 }
 const overlaps=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
 for(const label of fixed){
  const obstacle=obstacles.find(box=>overlaps(label,box));
  if(obstacle)fail('Slide layout could not clear the BPMN label for '+label.id+' near '+obstacle.id);
  obstacles.push(label);include(label.x,label.y,label.width,label.height);
 }
 for(const edge of document.edges){
  const [path,x,y,route]=slideEdgeGeometry(edge,world,context,document.LayoutParams,index);
  if(route?.collisions!==0)fail('Reflow could not clear every connector from shapes');
  if(fixed.some(label=>routeCaptionGap(label,route.points)<Math.max(1,edge.EdgeStyleParams.width/2)+2))
   fail('Slide layout could not keep every route clear of BPMN labels');
  routes.push({id:edge.id,path});
  for(const point of route.points)include(point.x,point.y);
  if(edge.label){
   const {width,height}=labelMeasure(edge.label,edge.EdgeStyleParams.font_size,edge.EdgeStyleParams.font_family||font);
   const left=x+edge.EdgeParams.label_offset_x-width/2,top=y+edge.EdgeParams.label_offset_y-height/2;
   if(fixed.some(label=>overlaps(label,{x:left,y:top,width,height})))
    fail('Slide layout could not keep every caption clear of BPMN labels');
   include(left,top,width,height);
   gaps.push(routeCaptionGap({x:left,y:top,width,height},route.points));
   smallest=Math.min(smallest,edge.EdgeStyleParams.font_size);
  }
 }
 return {document,routes,gaps,scale:Math.min(frame.width/(right-left),frame.height/(bottom-top)),smallest,left,top,right,bottom};
}

const opposingSides=[['left','right'],['right','left'],['top','bottom'],['bottom','top']];
const terminalPairs=Object.keys(sides).flatMap(source=>Object.keys(sides).map(target=>[source,target]));

function withAttachmentSides(document,edgeId,pair,revisit=false){
 const edge=document.edges.find(edge=>edge.id===edgeId),params={...edge.EdgeParams};
 const ordinary=defaultSides(document.LayoutParams.direction),replacements=new Map();
 let changed=false;
 for(const [i,role] of ['source','target'].entries()){
  const field=role+'_port',side=pair[i];
  if(!revisit&&params[field]!==null)continue;
  const node=replacements.get(edge[role])??document.nodes.find(node=>node.id===edge[role]);
  const declared=node.ports.find(port=>port.id===params[field]);
  if((declared?.side??ordinary[i])===side)continue;
  if(revisit&&ordinary[i]===side){
   params[field]=null;
  }else{
   const reusable=revisit&&node.ports.find(port=>port.side===side&&port.offset===.5);
   if(reusable)params[field]=reusable.id;
   else{
    const id='reflow-'+side,used=new Set(node.ports.map(port=>port.id));
    let name=id,suffix=1;
    while(used.has(name))name=id+'-'+suffix++;
    replacements.set(node.id,{...node,ports:[...node.ports,{...defaults('Port'),id:name,side}]});
    params[field]=name;
   }
  }
  changed=true;
 }
 if(!changed)return null;
 const patch={...edge,EdgeParams:{...params,label_offset_x:0,label_offset_y:0}};
 return {...document,nodes:replacements.size?document.nodes.map(node=>replacements.get(node.id)??node):document.nodes,
  edges:document.edges.map(other=>other===edge?patch:other)};
}

function trimUnusedReflowPorts(document){
 const used=new Map();
 for(const edge of document.edges)for(const role of ['source','target']){
  const id=edge.EdgeParams[role+'_port'],node=edge[role];
  if(id===null)continue;
  if(!used.has(node))used.set(node,new Set());
  used.get(node).add(id);
 }
 return {...document,nodes:document.nodes.map(node=>{
  const ports=node.ports.filter(port=>used.get(node.id)?.has(port.id));
  return ports.length===node.ports.length?node:{...node,ports};
 })};
}

function visualScore(p){
 // Frame proposals have at most 150 connections. Use a separate bounded
 // score so the public review's reporting limit does not stop refinement.
 const cross=routeCrossings(p.document,p.routes,{pairLimit:1200,workLimit:250000});
 const overlap=routeOverlaps(p.document,p.routes);
 if(!cross.complete||cross.unassessed||!overlap.complete||overlap.unassessed)return null;
 return {
  pairs:cross.pairs.length,
  crossing:cross.pairs.reduce((n,p)=>n+p.points.length,0),
  overlap:overlap.pairs.length,
  detached:p.gaps.filter(g=>g*p.scale>16).length,
  worst:Math.max(0,...p.gaps)*p.scale,
 };
}

function refineDenseAttachments(initial,frame,quality,source){
 const document=initial.document;
 const compound=document.nodes.some(node=>node.NodeParams.parent!==null);
 const captions=document.edges.filter(edge=>edge.label).length;
 const captionedFlat=!compound&&captions>0;
 const checkCaptions=compound||captionedFlat;
 const declaredNodes=captionedFlat?source.nodes:document.nodes;
 if((checkCaptions?!quality.crossing&&!quality.overlap:quality.pairs<40)||
    captions>(compound?12:captionAssociationLimit)||
    document.edges.some(edge=>checkCaptions?edge.EdgeParams.waypoints.length:authoredRoute(edge))||
    declaredNodes.some(node=>node.ports.length||!compound&&!rectangularPortShapes.has(node.NodeParams.shape)))return initial;
 const crowd=routeOverlaps(document,initial.routes,{fans:true});
 if(!crowd.complete||crowd.unassessed)return initial;
 const index=new Map(document.nodes.map(node=>[key(node.id),node])),world=positions(document);
 const edges=new Map(document.edges.map(edge=>[key(edge.id),edge]));
 // Node geometry, routing obstacles and lane definitions stay fixed. The route
 // cache checks endpoint coordinates and sides for every path.
 const sharedRouting={world,context:routeContext(document)};
 let best=initial,score=quality,shared=crowd;

 function search(limit,revisit=false){
  const crossings=routeCrossings(best.document,best.routes,{workLimit:250000,pairLimit:1200});
  const hits=new Map();
  for(const pair of crossings.pairs)for(const id of pair.ids)
   hits.set(id,(hits.get(id)||0)+pair.points.length);
  if(compound||revisit)for(const pair of shared.pairs)for(const id of pair)
   hits.set(id,(hits.get(id)||0)+1);
  let changed=false;
  for(const [id] of [...hits].sort((a,b)=>b[1]-a[1]).slice(0,limit)){
   const start=best,basis=start.document,edge=edges.get(key(id));
   // These shapes have exact cardinal ports. Group boundaries, loops and
   // any authored terminal configuration stay on the ordinary route path.
   if((revisit||compound)&&(key(edge.source)===key(edge.target)||[edge.source,edge.target].some(id=>{
    const shape=index.get(key(id)).NodeParams.shape;
    return shape!=='diamond'&&!rectangularPortShapes.has(shape);
   })))continue;
   const {ordinary,horizontal,vertical}=endpointSides(edge,document,world,index);
   const pairs=revisit?terminalPairs:[horizontal,vertical,[horizontal[0],ordinary[1]],[ordinary[0],horizontal[1]],
    [vertical[0],ordinary[1]],[ordinary[0],vertical[1]],...(compound?opposingSides:[])];
   const tested=new Set();
   for(const pair of pairs){
    const token=pair.join('|');
    if(tested.has(token))continue;
    tested.add(token);
    const proposed=withAttachmentSides(basis,id,pair,revisit);
    if(!proposed)continue;
    try{
     if(captionedFlat){
      // Skip caption placement when the candidate routes cannot improve the
      // diagram. Route geometry is independent of caption offsets.
      const preview=measurePlacement(proposed,frame,sharedRouting);
      const next=visualScore(preview);
      if(!next||next.pairs>score.pairs||next.crossing>score.crossing||next.overlap>score.overlap)continue;
      const fans=routeOverlaps(proposed,preview.routes,{fans:true});
      if(!fans.complete||fans.unassessed||fans.pairs.length>shared.pairs.length)continue;
      if(next.crossing===score.crossing&&next.overlap===score.overlap&&
         fans.pairs.length===shared.pairs.length&&fans.ink>=shared.ink)continue;
     }
     const checked=captions?separateSlideCaptions(proposed):null;
     if(checked&&(checked.remaining||!checked.routeReviewComplete))continue;
     const measured=measurePlacement(checked?.document??proposed,frame,sharedRouting);
     const placement=captionedFlat?refineCaptions(measured,frame):measured;
     if(placement.scale<best.scale||placement.gaps.some((gap,i)=>gap*placement.scale>Math.max(8,best.gaps[i]*best.scale)))continue;
     const next=visualScore(placement);
     if(!next||next.pairs>score.pairs||next.crossing>score.crossing||next.overlap>score.overlap||
        !compound&&!revisit&&next.crossing===score.crossing)continue;
     const channels=routeOverlaps(placement.document,placement.routes,{fans:true});
     if(!channels.complete||channels.unassessed||channels.pairs.length>shared.pairs.length||
        channels.ink*placement.scale>shared.ink*best.scale)continue;
     if(next.crossing===score.crossing&&next.overlap===score.overlap&&
        channels.pairs.length===shared.pairs.length&&channels.ink*placement.scale===shared.ink*best.scale)continue;
     best=placement;score=next;shared=channels;
    }catch(error){
     if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
    }
   }
   changed||=start!==best;
  }
  return changed;
 }
 if(captionedFlat){
  // Revisit a bounded subset of automatic attachments and reassociate their
  // captions together. Initial proposals can already have generated ports.
  search(6,true);
  return best===initial?initial:{...best,document:trimUnusedReflowPorts(best.document)};
 }
 search(compound?12:18);
 // One repaired connector can expose a different crowded channel. Re-rank
 // from the retained native routes and revisit earlier automatic attachments.
 // Bound the additional work for small compound and dense flat publications.
 const retry=compound?(score.pairs||score.overlap?captions?6:10:0):
  (document.edges.length>=60&&score.pairs>=40?20:0);
 if(retry&&search(retry,true)){
  search(retry,true);
  best={...best,document:trimUnusedReflowPorts(best.document)};
 }
 return best;
}

function refineFixedFrameChannels(initial,frame){
 const document=initial.document;
 if(document.nodes.length>40||document.edges.length<12||document.edges.length>40||
    document.nodes.some(node=>node.NodeParams.parent!==null||!rectangularPortShapes.has(node.NodeParams.shape))||
    !document.edges.some(edge=>edge.label)||document.edges.some(edge=>key(edge.source)===key(edge.target)))return initial;
 const counts=routeCrossings(document,initial.routes);
 if(!counts.complete||counts.unassessed||!counts.pairs.length)return initial;
 const overlap=routeOverlaps(document,initial.routes),fans=routeOverlaps(document,initial.routes,{fans:true});
 const review=captionReview(document);
 if(!overlap.complete||overlap.unassessed||!fans.complete||fans.unassessed||
    !review.complete||review.problems.length)return initial;

 const order=new Map(document.edges.map(({id},index)=>[key(id),index]));
 const hits=new Map();
 for(const pair of counts.pairs)for(const id of pair.ids) {
  const token=key(id);
  hits.set(token,(hits.get(token)??0)+pair.points.length);
 }
 const columns=frame.width/initial.scale,rows=frame.height/initial.scale;
 const routeFrame={left:initial.right-columns+framePadding,top:initial.bottom-rows+framePadding,
  right:initial.left+columns-framePadding,bottom:initial.top+rows-framePadding};
 const world=positions(document),context=routeContext(document);
 let best=initial,quality=visualScore(initial),channels=fans,accepted=0;
 if(!quality)return initial;
 for(const [id] of [...hits].sort((a,b)=>b[1]-a[1]||order.get(a[0])-order.get(b[0])).slice(0,6)){
  if(accepted>=3)break;
  const index=order.get(id),edge=best.document.edges[index];
  if(edge.EdgeParams.waypoints.length)continue;
  const from=context.index.get(key(edge.source)),to=context.index.get(key(edge.target));
  const ports=edgePorts(edge,from,world.get(key(from.id)),to,world.get(key(to.id)),document.LayoutParams);
  const variants=automaticChannelAlternatives(edge,...ports,context);
  const screened=[],seen=new Set();
  for(const points of variants){
   const waypoints=points.slice(1,-1).map(({x,y})=>[x,y]);
   if(!waypoints.length||waypoints.length>wireLimit)continue;
   const alternate={...edge,EdgeParams:{...edge.EdgeParams,waypoints,label_offset_x:0,label_offset_y:0}};
   const [path,,,geometry]=edgePath(alternate,...ports,false,context);
   if(geometry?.collisions!==0||seen.has(path))continue;
   seen.add(path);
   const routes=best.routes.map((route,i)=>i===index?{id:edge.id,path}:route);
   const crossings=routeCrossings(document,routes);
   if(!crossings.complete||crossings.unassessed||crossings.pairs.length>quality.pairs)continue;
   const count=crossings.pairs.reduce((total,pair)=>total+pair.points.length,0);
   if(count>=quality.crossing)continue;
   const separate=routeOverlaps(document,routes),shared=routeOverlaps(document,routes,{fans:true});
   if(!separate.complete||separate.unassessed||separate.pairs.length>quality.overlap||
      !shared.complete||shared.unassessed||shared.pairs.length>channels.pairs.length||shared.ink>channels.ink)continue;
   screened.push({alternate,count,shared});
  }
  screened.sort((a,b)=>a.count-b.count||a.shared.ink-b.shared.ink);
  for(const {alternate,shared} of screened.slice(0,3)){
   const candidate={...best.document,edges:best.document.edges.map((edge,i)=>i===index?alternate:edge)};
   try{
    const options={attachToRoute:true,repairConflicts:true,routeFrame};
    let repaired=separateSlideCaptions(candidate,null,options);
    if(repaired.remaining||!repaired.routeReviewComplete)continue;
    let captions=captionReview(repaired.document);
    if(captions.complete&&captions.problems.length){
     repaired=separateSlideCaptions(repaired.document,captions.problems.map(({id})=>id),options);
     captions=captionReview(repaired.document);
    }
    if(repaired.remaining||!captions.complete||captions.problems.length)continue;
    const measured=measurePlacement(repaired.document,frame),next=visualScore(measured);
    if(!next||measured.scale<best.scale||next.crossing>=quality.crossing||
       next.pairs>quality.pairs||next.overlap>quality.overlap||next.detached>quality.detached||
       measured.gaps.some((gap,i)=>gap*measured.scale>Math.max(8,best.gaps[i]*best.scale+1))||
       measured.routes.some(({path},i)=>i!==index&&path!==best.routes[i].path)||
       shared.ink*measured.scale>channels.ink*best.scale)continue;
    best=measured;quality=next;channels=shared;accepted++;
    break;
   }catch(error){
    if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
   }
  }
 }
 return best;
}

function reorderPackedTracks(document,reverse){
 const horizontal=['LR','RL'].includes(document.LayoutParams.direction);
 const along=horizontal?'x':'y',cross=horizontal?'y':'x';
 const draft=clone(document),tracks=new Map(),slots=new Map(),neighbors=new Map();
 for(const {id,NodeParams:slot} of draft.nodes){
  if(!tracks.has(slot[cross]))tracks.set(slot[cross],[]);
  tracks.get(slot[cross]).push(id);
  slots.set(id,slot);
  neighbors.set(id,[]);
 }
 if(tracks.size<2||[...tracks.values()].filter(track=>track.length>1).length<2)return null;
 for(const edge of draft.edges){
  if(slots.get(edge.source)[cross]===slots.get(edge.target)[cross])continue;
  neighbors.get(edge.source).push(edge.target);
  neighbors.get(edge.target).push(edge.source);
 }
 const ordered=[...tracks].sort(([a],[b])=>(reverse?b-a:a-b));
 let changed=false;
 for(const [,ids] of ordered){
  const positions=ids.map(id=>slots.get(id)[along]).sort((a,b)=>a-b);
  const ranked=ids.map(id=>{
   const targets=neighbors.get(id);
   const prior=slots.get(id)[along];
   const center=targets.length?targets.reduce((sum,to)=>sum+slots.get(to)[along],0)/targets.length:prior;
   return {id,prior,center};
  }).sort((a,b)=>a.center-b.center||a.prior-b.prior);
  ranked.forEach(({id,prior},i)=>{
   if(prior!==positions[i])changed=true;
   slots.get(id)[along]=positions[i];
  });
 }
 return changed?draft:null;
}

function legibilityScaleFloor({scale,smallest}){
 const labelPx=scale*smallest;
 // Review similarly legible proposals only. Protect the full integer pixel
 // level of the smallest label and allow at most half a fitted pixel or 3%.
 return Number.isFinite(labelPx)
  ?Math.max(scale*.97,Math.max(Math.floor(labelPx),labelPx-.5)/smallest)
  :scale*.97;
}

function tightenEmptyStrips(document){
 // Solver routes are editable waypoints. Translate the occupied bands
 // together, leaving shape clearances and the ink around each turn intact.
 // Captioned or grouped placements use the existing measured layout path.
 if(document.edges.some(edge=>edge.label)||!document.edges.some(edge=>edge.EdgeParams.waypoints.length))
  return null;
 const axes=[['x','width'],['y','height']].map(([axis,extent],i)=>{
  const occupied=document.nodes.map(({NodeParams:n})=>[n[axis]-8,n[axis]+n[extent]+8]);
  for(const edge of document.edges){
   const pad=edge.EdgeStyleParams.width/2+1;
   for(const point of edge.EdgeParams.waypoints)occupied.push([point[i]-pad,point[i]+pad]);
  }
  occupied.sort(([a],[b])=>a-b);
  const shifts=[];
  let end=occupied[0][1],total=0;
  for(const [left,right] of occupied){
   const reduction=Math.min(24,Math.floor((left-end)/3));
   if(reduction>0){
    total+=reduction;
    shifts.push([left,total]);
   }
   end=Math.max(end,right);
  }
  return shifts.reverse();
 });
 if(!axes.some(shifts=>shifts.length))return null;
 const move=(value,i)=>{
  const previous=axes[i].find(([start])=>start<=value);
  return previous?value-previous[1]:value;
 };
 const draft=clone(document);
 for(const {NodeParams:g} of draft.nodes)Object.assign(g,{x:move(g.x,0),y:move(g.y,1)});
 for(const {EdgeParams:p} of draft.edges)p.waypoints=p.waypoints.map(([x,y])=>[move(x,0),move(y,1)]);
 return draft;
}

function choosePlacement(candidates){
 candidates.sort((a,b)=>b.scale-a.scale);
 const largest=candidates[0],scaleFloor=legibilityScaleFloor(largest);
 if(candidates.length===1||candidates[1].scale<scaleFloor)return largest;
 let best=largest,bestCrossings=Infinity,bestOverlaps=Infinity;
 for(const candidate of candidates){
  if(candidate!==largest&&candidate.scale<scaleFloor)break;
  const crossings=routeCrossings(candidate.document,candidate.routes);
  const overlaps=routeOverlaps(candidate.document,candidate.routes);
  if(!crossings.complete||crossings.unassessed||!overlaps.complete||overlaps.unassessed){
   if(candidate===largest)return largest;
   continue;
  }
  const count=crossings.pairs.reduce((total,pair)=>total+pair.points.length,0);
  if(count<=bestCrossings&&overlaps.pairs.length<=bestOverlaps&&(count<bestCrossings||overlaps.pairs.length<bestOverlaps)){
   best=candidate;bestCrossings=count;bestOverlaps=overlaps.pairs.length;
   if(!bestCrossings&&!bestOverlaps)break;
  }
 }
 return best;
}

async function reflowForFrame(document,makeSolver,frame,considerSourcePlacement=false,authored=null,reviewRouted=null){
 // Reflow is separately authorized by the preview checkbox. It deliberately
 // replaces placement and pins in the proposal; the actual source stays intact.
 const base=clone(document);
 for(const edge of base.edges)Object.assign(edge.EdgeParams,{waypoints:[],label_offset_x:0,label_offset_y:0});
 const vertical=base.LayoutParams.direction==='TB'||base.LayoutParams.direction==='BT';
 const reverse=base.LayoutParams.direction==='RL'||base.LayoutParams.direction==='BT';
 const alternate=vertical?(reverse?'RL':'LR'):(reverse?'BT':'TB');
 const hasFeedback=base.edges.some(edge=>edge.source===edge.target);
 const candidates=[],errors=[];
 function addPlacement(placement){
  try{
   const separated=separateSlideCaptions(placement);
   if(separated.remaining)fail('Reflow could not clear every caption');
   const proposal=separated.document,font=theme(proposal).font;
   if(proposal.nodes.some(node=>node.NodeParams.shape==='group'&&labelMeasure(node.label,node.NodeStyleParams.font_size,node.NodeStyleParams.font_family||font,node.NodeStyleParams.font_weight,node.NodeParams.width-28).height-6+8>proposal.LayoutParams.header))
    fail('Reflow needs more group-heading space; increase the header or shorten its label');
   candidates.push(measurePlacement(proposal,frame));
  }catch(error){errors.push(error.message);}
 }
 // The imported placement can already be compact. Evaluate freshly routed,
 // fitted shapes in that arrangement before discarding its spatial balance.
 if(considerSourcePlacement)addPlacement(fitContainers(base));
 for(const algorithm of ['dagre','elk-layered'])for(const direction of [base.LayoutParams.direction,alternate]){
  try{
   const input={...base,LayoutParams:{...base.LayoutParams,algorithm,direction,fit_groups:true}};
   let draft=fitContainers(await arrangeGraph(input,null,[],makeSolver));
   const roots=draft.nodes.filter(node=>node.NodeParams.parent===null);
   const owner=sectionOwner(new Map(draft.nodes.map(node=>[node.id,node])),roots.map(node=>node.id));
   draft={...draft,edges:draft.edges.map(edge=>owner(edge.source)===owner(edge.target)?edge:
    {...edge,EdgeParams:{...edge.EdgeParams,waypoints:[],label_offset_x:0,label_offset_y:0}})};
   // Compare the solver's arrangement as well as optional track packing.
   // A blocked compact track must not discard an otherwise clear layout.
   const placements=[draft];
   if(roots.length>1){
    try{
     // Keep the layered connection geometry together in components with
     // feedback. Packing individual shapes can hide the loop hierarchy.
     const packed=arrangeSlideBlocks(draft,frame,false,hasFeedback);
     if(packed)placements.unshift(packed);
    }catch(error){errors.push(error.message);}
   }
   for(const placement of placements)addPlacement(placement);
  }catch(error){
   if(/cancelled/i.test(error.message))throw error;
   errors.push(error.message);
  }
 }
 if(!candidates.length)fail('No clear reflow proposal: '+(errors[0]||'adjust the layout spacing'));
 let selected=refineCaptions(choosePlacement(candidates),frame),current=visualScore(selected);
 function consider(candidate,{compareFans=false,allowRoutingTrade=false}={}){
  const fitted=candidate.smallest*candidate.scale,prior=selected.smallest*selected.scale;
  const typeTrade=candidate.scale<selected.scale*.97||fitted<Math.floor(prior);
  if(typeTrade&&(!allowRoutingTrade||fitted<Math.max(17.5,prior*.875)))return;
  const improved=refineCaptions(candidate,frame),next=visualScore(improved);
  if(!next||improved.gaps.some((gap,i)=>gap*improved.scale>Math.max(8,selected.gaps[i]*selected.scale+1))||
     next.pairs>current.pairs||next.crossing>current.crossing||next.overlap>current.overlap||
     next.detached>current.detached||next.worst>current.worst+1||
     typeTrade&&next.pairs>current.pairs/4)return;
  if(next.pairs<current.pairs||next.crossing<current.crossing||next.overlap<current.overlap||
     next.detached<current.detached||next.worst<current.worst-2){
   if(compareFans){
    const before=routeOverlaps(selected.document,selected.routes,{fans:true});
    const after=routeOverlaps(improved.document,improved.routes,{fans:true});
    if(!before.complete||before.unassessed||!after.complete||after.unassessed||
       after.pairs.length>before.pairs.length||after.ink*improved.scale>before.ink*selected.scale)return;
   }
   selected=improved;current=next;
  }
 }
 if(current){
  // Compare editable solver routes against the selected reflow. Authored
  // waypoints, caption offsets, or ports keep the existing proposal path.
  if(offersDistinctPorts(document,true,true)&&!document.edges.some(authoredRoute)){
   const tryRouted=async (direction,layering=null)=>{
    try{
     const input={...base,LayoutParams:{...base.LayoutParams,direction}};
     const placement=await arrangeFlatLayout(input,makeSolver,frame,{spread:true,compact:true,layering});
     let candidate=measurePlacement(placement,frame);
     const floor=legibilityScaleFloor(selected);
     // In a severely crowded simple diagram, compare the clearer routing
     // with a bounded fitted-type cost. Labeled, grouped, and authored routes
     // keep the strict legibility gate.
     const allowRoutingTrade=current.pairs>=16&&!base.edges.some(edge=>edge.label);
     if(candidate.scale<floor&&candidate.scale>=floor*(allowRoutingTrade?.86:.9)){
      const tightened=tightenEmptyStrips(placement);
      if(tightened){
       try{
        const compacted=measurePlacement(tightened,frame);
        if(compacted.scale>candidate.scale)candidate=compacted;
       }catch(error){
        if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
       }
      }
     }
     if(candidate.scale>=floor||allowRoutingTrade)
      consider(candidate,{compareFans:true,allowRoutingTrade});
     reviewRouted?.(candidate);
    }catch(error){
     if(/cancelled/i.test(error.message))throw error;
    }
   };
   const preferred=base.LayoutParams.direction;
   await tryRouted(preferred);
   if(current.pairs)await tryRouted(alternate);
   if(base.edges.length>=base.nodes.length){
    // Placement and routing must be solved together. An alternate ranking
    // can fit one flow axis but run out of space on the other.
    for(const direction of [preferred,alternate]){
     if(current.pairs<10)break;
     await tryRouted(direction,'COFFMAN_GRAHAM');
    }
    // Longest-path layering produces a different cross-axis footprint.
    // Apply the same frame and routing checks to its geometry.
    if(current.pairs>=10)await tryRouted(alternate,'LONGEST_PATH');
   }
  }
  if(current.pairs&&!document.edges.some(authoredRoute)){
   try{
    const folded=foldHubTree(base,frame);
    if(folded){
     const candidate=measurePlacement(folded,frame);
     if(candidate.scale>=selected.scale)consider(candidate);
    }
   }catch(error){
    if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
   }
  }
  // Reuse identical box slots, keeping the exact fitted type size while
  // arranging each track nearer to the shapes it actually connects to.
  const packed=selected.document,first=packed.nodes[0].NodeParams;
  if((current.crossing||current.overlap)&&!document.edges.some(authoredRoute)&&
     !packed.edges.some(edge=>edge.label||edge.EdgeParams.waypoints.length)&&
     packed.nodes.every(node=>{
      const slot=node.NodeParams;
      return slot.parent===null&&!node.ports.length&&['rectangle','roundrect'].includes(slot.shape)&&
       slot.width===first.width&&slot.height===first.height;
     })){
   for(const reverse of [false,true]){
    const draft=reorderPackedTracks(packed,reverse);
    if(!draft)continue;
    try{
     const candidate=measurePlacement(draft,frame);
     if(candidate.scale>=selected.scale)consider(candidate);
    }catch(error){
     if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
    }
   }
  }
  if(current.pairs>=10&&authored){
   try{
    const staged=arrangeAdjacentStages(authored);
    if(staged){
     const candidate=measurePlacement(staged,frame);
     const before=routeOverlaps(selected.document,selected.routes,{fans:true});
     const after=routeOverlaps(candidate.document,candidate.routes,{fans:true});
     if(candidate.scale>=selected.scale&&before.complete&&after.complete&&!before.unassessed&&!after.unassessed&&
        after.pairs.length<=before.pairs.length&&after.ink*candidate.scale<=before.ink*selected.scale)consider(candidate);
    }
   }catch(error){
    if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
   }
  }
  const pinned=new Set(document.edges.filter(authoredRoute).map(edge=>key(edge.id)));
  const captions=selected.document.edges.filter(edge=>edge.label);
  const trouble=captions.map((edge,i)=>({edge,gap:selected.gaps[i]}))
   .filter(({edge})=>!pinned.has(key(edge.id))&&(edge.EdgeParams.source_port===null||edge.EdgeParams.target_port===null))
   .sort((a,b)=>b.gap-a.gap).filter(({gap})=>gap*selected.scale>5).slice(0,3);
  for(const {edge} of trouble){
   const source=selected.document;
   for(const pair of opposingSides){
    const draft=withAttachmentSides(source,edge.id,pair);
    if(!draft)continue;
    try{
     const placed=separateSlideCaptions(draft);
     if(!placed.remaining)consider(measurePlacement(placed.document,frame));
    }catch(error){
     if(!error.message.startsWith('DIAGRAMENGINE:'))throw error;
    }
   }
  }
 }
 if(current&&!document.edges.some(authoredRoute)){
  selected=refineDenseAttachments(selected,frame,current,document);
  selected=refineFixedFrameChannels(selected,frame);
 }
 return selected.document;
}

function refineCaptions(selected,frame){
 if(!selected.document.edges.some(e=>e.label&&(e.EdgeParams.label_offset_x||e.EdgeParams.label_offset_y)))return selected;
 // Caption association is a secondary objective. Keep the clear, larger
 // proposal whenever moving a label would cost fitted readability.
 const attached=separateSlideCaptions(selected.document,null,{attachToRoute:true});
 let best=selected;
 if(attached.moved&&!attached.remaining){
  const measured=measurePlacement(attached.document,frame);
  if(measured.scale>=selected.scale)best=measured;
 }
 // Allocate spare space on the unconstrained axis of this viewing frame.
 const width=frame.width/best.scale,height=frame.height/best.scale;
 const routeFrame={left:best.right-width+40,right:best.left+width-40,top:best.bottom-height+40,bottom:best.top+height-40};
 const joint=separateSlideCaptions(best.document,null,{routeFrame});
 if(joint.moved){
  const proposed=measurePlacement(joint.document,frame);
  if(proposed.scale>=best.scale)return proposed;
 }
 return best;
}

function arrangeSlideBlocks(document,frame={width:1080,height:608},separateExternal=true,keepConnected=false,blockGap=null){
 const {nodes,edges,LayoutParams:layout}=document;
 const roots=nodes.filter(node=>node.NodeParams.parent===null);
 if(roots.length<2){
  if(keepConnected)return null;
  fail('Slide layout needs at least two top-level objects to arrange without changing their contents');
 }
 const rootOwner=sectionOwner(new Map(nodes.map(node=>[node.id,node])),roots.map(node=>node.id));
 const representatives=new Map(roots.map(node=>[node.id,node.id]));
 const representative=id=>{
  while(representatives.get(id)!==id)id=representatives.get(id);
  return id;
 };
 // Endpoints move together for protected sections or a route authored by the user.
 for(const edge of edges){
  if(!keepConnected&&!authoredRoute(edge))continue;
  const from=representative(rootOwner(edge.source)),to=representative(rootOwner(edge.target));
  if(from!==to)representatives.set(to,from);
 }
 const blocks=roots.filter(node=>representatives.get(node.id)===node.id);
 if(blocks.length<2){
  if(keepConnected)return null;
  fail('Authored routes connect all top-level objects. Slide layout cannot compact them without changing authored geometry.');
 }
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
 const gap=blockGap??Math.max(48,layout.rank_gap,layout.gap);
 const currentWidth=Math.max(...items.map(item=>item.x+item.width))-Math.min(...items.map(item=>item.x));
 const currentHeight=Math.max(...items.map(item=>item.y+item.height))-Math.min(...items.map(item=>item.y));
 const fittedScale=(width,height)=>Math.min(frame.width/(width+80),frame.height/(height+80));
 const minimumScale=keepConnected?fittedScale(currentWidth,currentHeight)*1.08:0;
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
  const scale=keepConnected?fittedScale(width,height):Math.min(frame.width/width,frame.height/height);
  if(scale>=minimumScale)candidates.push({locations,width,height,scale});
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
  if(!labels.length||!separateExternal)return validate(draft);
  const captions=separateSlideCaptions(draft,labels,{automatic:true,footprints});
  if(!captions.remaining)return captions.document;
 }
 if(keepConnected)return null;
 fail('Slide layout could not preserve internal routes and clear cross-group connections. The original was kept.');
}
