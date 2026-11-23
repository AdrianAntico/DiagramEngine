import {createHash} from 'node:crypto';
import {arrange, bpmnExternalLabel, captionRouteObstacles, clone, contentSections, defaults, edgePath, edgePorts, equalNative, estimatedCompartmentWidth, estimatedPlainLabelHeight, fail, fitLabels, key, labelMeasure, newEdge, newNode,
 parseData, positions, routeCaptionGap, routeContext, schema, separateCaptions, stringifyData, theme, validate} from './model';
import {routeCrossings, routeOverlaps, separateEditableCaptions} from './route-review';
import {arrangeBoundStar} from './hub-layout';
import {arrangeDependencyLanes, dependencyLaneVariants} from './dependency-lanes';
import {captionReview} from './caption-review';
import {layerView} from './desktop-layers';
import {applyOperations, compareRevisions, equal, makeOperations, reconcileRevisions} from './revisions';
import {nativeFingerprint} from './native-fingerprint';
import {decomposeSource} from './source-hierarchy';
import {reviewedSourceWorkspaces, verifySourceHierarchy} from './source-workspace';

const digest = value => createHash('sha256').update(stringifyData(value)).digest('hex').slice(0, 32);
const frameFields = {width:[400,3840], height:[300,2160], minimum_label:[10,36], max_pages:[2,500]};
const gap = 44, rankGap = 68, padding = 80;

function checkFrame(frame) {
 if (!frame || Object.keys(frame).some(field=>!Object.hasOwn(frameFields,field)&&field!=='editorial'))
  fail('Use complete PublicationParams');
 for (const [field,[min,max]] of Object.entries(frameFields)) {
  if (!Number.isInteger(frame[field]) || frame[field]<min || frame[field]>max)
   fail('Invalid PublicationParams.' + field);
 }
 if (Object.hasOwn(frame,'editorial')) {
  const value=frame.editorial,fields=['placement','context','heading_style','context_style'];
  if (!value || typeof value!=='object'||Array.isArray(value)||
      Object.keys(value).length!==fields.length || !fields.every(field=>Object.hasOwn(value,field)))
   fail('Use complete PublicationEditorialParams');
  if (!['banner','rail'].includes(value.placement)) fail('Invalid PublicationEditorialParams.placement');
  if (value.context!==null && (typeof value.context!=='string'||!value.context.trim()||value.context.length>450))
   fail('Publication editorial context requires 1 to 450 characters');
  for(const name of ['heading_style','context_style']) {
   if (value[name]!==null&&(typeof value[name]!=='object'||Array.isArray(value[name])))
    fail('Use complete NodeStyleParams for PublicationEditorialParams.'+name);
  }
 }
 return frame;
}

function graphFrame(frame,hasContext=true) {
 if (!frame.editorial) return frame;
 const factor=hasContext ? .75 : .82;
 const field=frame.editorial.placement==='banner'?'height':'width';
 return {...frame,[field]:Math.round(frame[field]*factor)};
}

function namedNode(node) {
 return node.label.split(/\r?\n/)[0].trim() || String(node.id);
}

function sectionTitle(entries) {
 const labels=entries.slice(0,2).map(entry=>entry.title);
 if (entries.length>2) return labels.join(', ') + ' and ' + (entries.length-2) + ' more';
 return labels.join(' and ');
}

function frameLoad(cards, links, frame) {
 if (!cards.length) return 0;
 const area=cards.reduce((sum,card)=>sum+(card.width+gap)*(card.height+rankGap)*Math.max(1,frame.minimum_label/card.font)**2,0);
 const width=Math.max(...cards.map(card=>card.width+padding)),height=Math.max(...cards.map(card=>card.height+padding));
 return Math.max(Math.sqrt(area/((frame.width-padding)*(frame.height-padding)*.76)),
  width/frame.width,height/frame.height,
  links/Math.max(12,Math.min(46,cards.length*2.15)));
}

function ownerIndex(entries) {
 const owners=new Map();
 for (const [i,entry] of entries.entries()) for (const id of entry.members) owners.set(id,i);
 return owners;
}

function traverseNeighbors(adjacency) {
 const ids=adjacency.map((_,i)=>i);
 const seen=new Set(), traversal=[];
 const strength=i=>[...adjacency[i].values()].reduce((sum,n)=>sum+n,0);
 const strengths=ids.map(strength);
 for (const root of [...ids].sort((a,b)=>strengths[b]-strengths[a]||a-b)) {
  if (seen.has(root)) continue;
  const queue=[root];
  seen.add(root);
  for (let i=0;i<queue.length;i++) {
   const peers=[...adjacency[queue[i]]].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
   for (const [peer] of peers) if (!seen.has(peer)) {
    seen.add(peer);
    queue.push(peer);
   }
  }
  traversal.push(...queue);
 }
 return traversal;
}

// Partition the presentation, using authored positions and the supplied connection
// graph as alternative orders. The cuts trade off label/shape footprint and links
// severed by the new boundary. This does not assign domain meanings to arrows.
function splitEntries(entries, edges, owners, frame) {
 const size=entries.length;
 const adjacency=entries.map(()=>new Map());
 const pairs=[];
 for (const edge of edges) {
  const a=owners.get(key(edge.source)),b=owners.get(key(edge.target));
  if (a===undefined || b===undefined || a===b) continue;
  adjacency[a].set(b,(adjacency[a].get(b)||0)+1);
  adjacency[b].set(a,(adjacency[b].get(a)||0)+1);
  pairs.push([a,b]);
 }
 const ids=entries.map((_,i)=>i),traversal=traverseNeighbors(adjacency);
 const coords=(a,b,first,second)=>entries[a][first]-entries[b][first]||entries[a][second]-entries[b][second]||a-b;
 const orders=[
  traversal,
  [...ids].sort((a,b)=>coords(a,b,'x','y')),
  [...ids].sort((a,b)=>coords(a,b,'y','x')),
  ids,
 ];
 let best;
 for (const order of orders) {
  const low=Math.max(1,Math.floor(size*.24)),high=Math.min(size-1,Math.ceil(size*.76));
  const step=Math.max(1,Math.floor((high-low)/16));
  for (let cut=low;cut<=high;cut+=step) {
   const left=order.slice(0,cut),right=order.slice(cut),group=new Set(left);
   let withinLeft=0,withinRight=0,crossing=0;
   for (const [a,b] of pairs) {
    const aLeft=group.has(a),bLeft=group.has(b);
    if (aLeft!==bLeft) crossing++;
    else if (aLeft) withinLeft++;
    else withinRight++;
   }
   const leftLoad=frameLoad(left.map(i=>entries[i]),withinLeft,frame);
   const rightLoad=frameLoad(right.map(i=>entries[i]),withinRight,frame);
   const score=Math.max(leftLoad,rightLoad)+.55*crossing/Math.max(1,pairs.length)+.08*Math.abs(leftLoad-rightLoad);
   if (!best || score<best.score) best={score,left,right};
  }
 }
 const inLeft=new Set(best.left);
 return [entries.filter((_,i)=>inLeft.has(i)), entries.filter((_,i)=>!inLeft.has(i))];
}

function viewCard(id, title, count, font, role='section') {
 const node=newNode(id,title);
 const lines=Math.ceil(title.length/25),width=268;
 Object.assign(node.NodeParams,{width,height:Math.min(190,70+lines*22)});
 Object.assign(node.NodeStyleParams,{font_size:font,font_weight:650,shadow:false});
 // These are lateral links to another view, not connectors in the source.
 node.metadata={publicationRole:role, components:count};
 return node;
}

function publicationCardHeight(node, design) {
 const sections=contentSections(node,design);
 const browserHeight=sections.reduce((sum,section)=>sum+section.height,0);
 const font=node.NodeStyleParams.font_size,width=node.NodeParams.width-24;
 // Preserve explicit paragraphs (including blank ones) at publication type size.
 // The headless fit used to count characters across the breaks as one paragraph.
 if(!sections.length&&['rect','roundrect','note'].includes(node.NodeParams.shape)&&node.label.includes('\n'))
  return estimatedPlainLabelHeight(node.label,Math.max(1,width),font,node.NodeStyleParams.font_weight);
 // Reserve the current R/Python DrawingML text-box estimate as well as
 // the browser's word-aware estimate. This is derived page geometry.
 const officeHeight=sections.reduce((sum,{role,text})=>{
  const lines=text.split('\n').reduce((rows,line)=>rows+Math.max(1,Math.ceil([...line].length*font*.65/width)),0);
  return sum+Math.max(role==='header'?40:0,lines*font*1.4+16);
 },0);
 // Keep a printable browser view when the added reserve cannot fit a native box.
 const admittedOffice=officeHeight<=schema.params.NodeParams.height.max?officeHeight:0;
 return Math.ceil(Math.max(browserHeight,admittedOffice));
}

function fitPublicationLabels(draft,ids=null) {
 const page=fitLabels(draft,ids,{expandContainers:false}),design=theme(page);
 const selected=ids===null?null:new Set(ids.map(key));
 for(const node of page.nodes) {
  if(selected&&!selected.has(key(node.id))) continue;
  const shape=node.NodeParams;
  shape.height=Math.max(shape.height,publicationCardHeight(node,design));
 }
 return page;
}

function projectedNode(original,frame,design) {
 const node=clone(original);
 Object.assign(node.NodeParams,{x:0,y:0,parent:null});
 if (node.NodeParams.shape==='group') {
  Object.assign(node.NodeParams,{shape:'roundrect',width:268,height:112});
  node.NodeStyleParams.shadow=false;
  node.metadata={...node.metadata,publicationRole:'section'};
 }
 if (node.label) node.NodeStyleParams.font_size=Math.max(node.NodeStyleParams.font_size,frame.minimum_label+2);
 const shape=node.NodeParams,font=node.NodeStyleParams.font_size;
 const contentHeight=width=>publicationCardHeight({...node,NodeParams:{...shape,width}},design);
 const current=contentHeight(shape.width);
 let height=Math.max(shape.height,current);
 if(current>shape.height) {
  // A small increase in card width can save several lines at publication
  // type size. Score the fitted footprint before assigning cards to pages.
  const limit=Math.floor(Math.min(frame.width*.5,shape.width+font*16));
  let best=frameLoad([{width:shape.width,height,font}],0,frame);
  const width=shape.width;
  for (const candidate of [...new Set([width+4*font,width+8*font,width+12*font,limit])]) {
   if(candidate<=width||candidate>limit) continue;
   const candidateHeight=Math.max(shape.height,contentHeight(candidate));
   const load=frameLoad([{width:candidate,height:candidateHeight,font}],0,frame);
   if(load<best) {
    best=load;
    shape.width=candidate;
    height=candidateHeight;
   }
  }
 }
 return {node,height};
}

function publicationEdge(original,frame) {
 const edge=clone(original);
 // Page geometry is recomputed. Authored routes and label offsets stay exact
 // in the original appendix along with every original scientific value.
 Object.assign(edge.EdgeParams,{routing:'orthogonal',waypoints:[],label_offset_x:0,label_offset_y:0});
 if(edge.label) edge.EdgeStyleParams.font_size=Math.max(edge.EdgeStyleParams.font_size,frame.minimum_label+1);
 return edge;
}

const summaryCaption=edge=>Boolean(edge.label)&&Array.isArray(edge.metadata.source_connections);
const markerClearance=edge=>edge.EdgeParams.arrow_size*edge.EdgeStyleParams.width+2;

function coversOwnArrow(edge,box,points) {
 const params=edge.EdgeParams;
 if(!points||points.length<2||params.arrowhead==='none'||params.direction==='undirected') return false;
 const halo=markerClearance(edge);
 const covers=(tip,previous)=>{
  const dx=tip.x-previous.x,dy=tip.y-previous.y,length=Math.hypot(dx,dy);
  if(!length)return false;
  const baseX=tip.x-dx/length*halo,baseY=tip.y-dy/length*halo;
  const halfX=Math.abs(dy/length)*halo/2,halfY=Math.abs(dx/length)*halo/2;
  return box.x<Math.max(baseX,tip.x)+halfX&&box.x+box.width>Math.min(baseX,tip.x)-halfX&&
   box.y<Math.max(baseY,tip.y)+halfY&&box.y+box.height>Math.min(baseY,tip.y)-halfY;
 };
 return covers(points.at(-1),points.at(-2))||
  params.direction==='bidirectional'&&covers(points[0],points[1]);
}

function measure(page, frame, relationships=false, bounds=null) {
 const byId=new Map(page.nodes.map(node=>[key(node.id),node]));
 const world=positions(page),context=routeContext(page),font=theme(page).font,routes=[],captionGaps=[];
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,smallest=Infinity,collisions=0,coveredSummaryArrows=0,coveredArrows=0;
 const include=(x,y,w=0,h=0)=>{
  left=Math.min(left,x);
  right=Math.max(right,x+w);
  top=Math.min(top,y);
  bottom=Math.max(bottom,y+h);
 };
 for (const node of page.nodes) {
  const {x,y,width,height}=node.NodeParams;
  include(x,y,width,height);
  if (node.label) smallest=Math.min(smallest,node.NodeStyleParams.font_size);
 }
 for (const edge of page.edges) {
  const a=byId.get(key(edge.source)),b=byId.get(key(edge.target)),loop=a===b;
  const [path,x,y,route]=edgePath(edge,...edgePorts(edge,a,world.get(key(a.id)),b,world.get(key(b.id)),page.LayoutParams),loop,context);
  for (const point of route?.points??[]) include(point.x,point.y);
  collisions+=route?.collisions??0;
  if (edge.label) {
   const style=edge.EdgeStyleParams,params=edge.EdgeParams;
   const label=labelMeasure(edge.label,style.font_size,style.font_family||font);
   const box={x:x+params.label_offset_x-label.width/2,y:y+params.label_offset_y-label.height/2,...label};
   include(box.x,box.y,box.width,box.height);
   if(route?.points){
    captionGaps.push(routeCaptionGap(box,route.points));
    if(coversOwnArrow(edge,box,route.points)){
     coveredArrows++;
     if(summaryCaption(edge))coveredSummaryArrows++;
    }
   }
   smallest=Math.min(smallest,style.font_size);
  }
  routes.push({id:edge.id,path,selfLoop:loop});
 }
 const width=right-left+padding,height=bottom-top+padding;
 if(bounds)Object.assign(bounds,{left,right,top,bottom});
 const scale=Math.min(frame.width/width,frame.height/height);
 const crossings=routeCrossings(page,routes,{workLimit:150000,pairLimit:400});
 const fanCrossings=relationships?routeCrossings(page,routes,{workLimit:150000,pairLimit:400,fans:true}):null;
 const overlaps=routeOverlaps(page,routes),crowd=routeOverlaps(page,routes,{fans:true});
 const count=crossings.pairs.reduce((sum,pair)=>sum+pair.points.length,0);
 const fit=Number.isFinite(smallest)?scale*smallest:null;
 const coverage=Math.min(1,width*height*scale**2/(frame.width*frame.height));
 const score=4*Math.max(0,frame.minimum_label/(fit??frame.minimum_label)-1)
  + .7*(count+.5*overlaps.pairs.length)/Math.max(1,page.edges.length)
  + 2*collisions/Math.max(1,page.edges.length)
  + .17*(1-coverage)+.08/(scale||1);
 const detached=captionGaps.filter(distance=>distance*scale>12).length;
 const captionGap=Math.max(0,...captionGaps)*scale;
 const readability=score+.004*crowd.ink*scale/Math.max(1,page.edges.length)+
  .3*detached/Math.max(1,captionGaps.length)+.0015*captionGap;
 return {fit,coverage,collisions,crossings:count,sharedPairs:crowd.pairs.length,
  ...(fanCrossings?{crossingsWithFans:fanCrossings.pairs.reduce((sum,pair)=>sum+pair.points.length,0)}:{}),
  sharedInk:crowd.ink*scale,detachedCaptions:detached,maxCaptionGap:captionGap,coveredSummaryArrows,coveredArrows,
  incomplete:!crossings.complete||!crowd.complete||crossings.unassessed>0||crowd.unassessed>0||
   Boolean(fanCrossings&&(!fanCrossings.complete||fanCrossings.unassessed)),score,readability};
}

function connectedOrder(page) {
 const indices=new Map(page.nodes.map((node,i)=>[key(node.id),i]));
 const adjacency=page.nodes.map(()=>new Map());
 for(const edge of page.edges) {
  const a=indices.get(key(edge.source)),b=indices.get(key(edge.target));
  if(a===b)continue;
  adjacency[a].set(b,(adjacency[a].get(b)||0)+1);
  adjacency[b].set(a,(adjacency[b].get(a)||0)+1);
 }
 return traverseNeighbors(adjacency).map(i=>page.nodes[i]);
}

function serpentine(nodes,columns) {
 const order=[];
 for(let i=0;i<nodes.length;i+=columns) {
  const row=nodes.slice(i,i+columns);
  if(i/columns%2)row.reverse();
  order.push(...row);
 }
 return order;
}

// A detail containing a serial workflow can turn at the end of each row.
// Keep branch-heavy graphs, authored attachments and captioned routes on the
// existing publication path until their additional constraints can be tested.
function workflowSpine({nodes,edges}) {
 if(nodes.length<5||nodes.length>20||![nodes.length-1,nodes.length].includes(edges.length)||
    nodes.some(node=>node.NodeParams.parent!==null||node.ports.length)) return null;
 if(edges.some(({source,target,label,EdgeParams:p})=>key(source)===key(target)||label||
    p.direction!=='directed'||p.routing!=='orthogonal'||p.source_port!==null||p.target_port!==null||
    p.waypoints.length)) return null;
 const ids=new Map(nodes.map(node=>[key(node.id),node]));
 const targets=new Set(edges.map(edge=>key(edge.target)));
 const starts=nodes.filter(node=>!targets.has(key(node.id)));
 if(starts.length!==1) return null;
 const start=key(starts[0].id);
 for(const feedback of edges.length===nodes.length?edges:[null]) {
  const onward=new Map(),incoming=new Set();
  for(const edge of edges) {
   if(edge===feedback) continue;
   const from=key(edge.source),to=key(edge.target);
   if(onward.has(from)||incoming.has(to)) break;
   onward.set(from,edge);incoming.add(to);
  }
  if(onward.size!==nodes.length-1) continue;
  const order=[],links=[],visited=new Set();
  for(let current=start;current!==undefined&&!visited.has(current);) {
   visited.add(current);order.push(ids.get(current));
   const edge=onward.get(current);
   if(edge) links.push(edge);
   current=edge&&key(edge.target);
  }
  if(order.length!==nodes.length||links.length!==nodes.length-1) continue;
  if(feedback&&order.findIndex(node=>key(node.id)===key(feedback.source))<=
    order.findIndex(node=>key(node.id)===key(feedback.target))) continue;
  return {order,links,feedback};
 }
 return null;
}

function routeEffort(page) {
 const byId=new Map(page.nodes.map(node=>[key(node.id),node]));
 const world=positions(page), context=routeContext(page);
 let length=0,turns=0;
 for(const edge of page.edges) {
  const from=key(edge.source),to=key(edge.target);
  const [,,,route]=edgePath(edge,...edgePorts(edge,byId.get(from),world.get(from),byId.get(to),world.get(to),
   page.LayoutParams),false,context);
  if(!route?.points||route.points.length<2) return null;
  let axis;
  for(let i=1;i<route.points.length;i++) {
   const a=route.points[i-1],b=route.points[i],x=b.x-a.x,y=b.y-a.y;
   if(x&&y) return null;
   if(!x&&!y) continue;
   const next=x?'x':'y';
   if(axis&&next!==axis) turns++;
   axis=next;
   length+=Math.abs(x)+Math.abs(y);
  }
 }
 return {length,turns};
}

const workflowPort=side=>({...defaults('Port'),id:'publication-'+side,side});

function attachWorkflowPorts(page,attachments) {
 const ports=new Map();
 const port=(id,side)=>{
  const node=key(id),name='publication-'+side;
  if(!ports.has(node)) ports.set(node,new Map());
  const additions=ports.get(node);
  additions.set(name,workflowPort(side));
  return name;
 };
 const edges=page.edges.map(edge=>{
  const sides=attachments.get(key(edge.id));
  if(!sides) return edge;
  return {...edge,EdgeParams:{...edge.EdgeParams,
   source_port:port(edge.source,sides[0]),target_port:port(edge.target,sides[1])}};
 });
 return validate({...page,edges,nodes:page.nodes.map(node=>ports.has(key(node.id))?
  {...node,ports:[...node.ports,...ports.get(key(node.id)).values()]}:node),
  metadata:{...page.metadata,publicationWorkflow:1}});
}

function compactWorkflow(spine,columns,current,frame,relationships,propose) {
 const incumbent=current.metrics,effort=routeEffort(current.page);
 if(incumbent.incomplete||!effort||!effort.turns) return current;
 let best=current,bestEffort=effort;
 for(const width of new Set([columns,columns-1])) {
  if(width<2||width>=spine.order.length) continue;
  const order=serpentine(spine.order,width);
  const draft=propose({algorithm:'grid',columns:width,direction:'TB'},order,current.page);
  const facing=new Map(spine.links.map((edge,i)=>{
   const row=Math.floor(i/width);
   const sides=(i+1)%width===0?['bottom','top']:row%2===0?['right','left']:['left','right'];
   return [key(edge.id),sides];
  }));
  const alternatives=[];
  if(!spine.feedback) alternatives.push(facing);
  else {
   const boxes=new Map(draft.page.nodes.map(node=>[key(node.id),node.NodeParams]));
   const {source,target,id}=spine.feedback,from=boxes.get(key(source)),to=boxes.get(key(target));
   const vertical=from.y>to.y?['top','bottom']:['bottom','top'];
   const horizontal=from.x>to.x?['left','right']:['right','left'];
   for(const sides of [vertical,horizontal,['bottom','top']]) {
    // Separate the feedback from the outgoing and incoming spine arrows.
    // Crossing metrics may legitimately ignore near-endpoint fan touches.
    if(spine.links.some(edge=>{
     const [a,b]=facing.get(key(edge.id));
     return [source,target].some((node,i)=>key(edge.source)===key(node)&&a===sides[i]||
      key(edge.target)===key(node)&&b===sides[i]);
    })) continue;
    alternatives.push(new Map([...facing,[key(id),sides]]));
   }
  }
  for(const attachments of alternatives) {
   const page=attachWorkflowPorts(draft.page,attachments),metrics=measure(page,frame,relationships);
   if(metrics.incomplete||metrics.collisions>incumbent.collisions||metrics.crossings>incumbent.crossings||
      metrics.sharedPairs>incumbent.sharedPairs||metrics.sharedInk>incumbent.sharedInk||
      (metrics.fit??Infinity)<(incumbent.fit??Infinity)) continue;
   const next=routeEffort(page);
   if(!next||next.length>=effort.length*.85||next.turns>=effort.turns||next.length>=bestEffort.length)
    continue;
   best={...draft,page,metrics};bestEffort=next;
  }
 }
 return best;
}

function publicationFlowDirections(page) {
 const index=new Map(page.nodes.map(node=>[key(node.id),node]));
 const sources={right:'LR',left:'RL',bottom:'TB',top:'BT'};
 const targets={left:'LR',right:'RL',top:'TB',bottom:'BT'};
 const votes=new Map();
 let total=0;
 for(const edge of page.edges)for(const [role,meaning] of [['source',sources],['target',targets]]){
  const name=edge.EdgeParams[role+'_port'];
  if(name===null)continue;
  const port=index.get(key(edge[role])).ports.find(port=>port.id===name);
  const direction=meaning[port.side];
  votes.set(direction,(votes.get(direction)??0)+1);total++;
 }
 if(total)return [...votes].filter(([,count])=>count*3>=total*2).map(([direction])=>direction);
 return ['LR','TB'];
}

// Keep the original graph on one derived page. Split only its long directed
// rank sequence into neighboring panels, reusing native port geometry.
function foldedStages(page,stages,rows,direction,clearance) {
 const next=clone(page),index=new Map(next.nodes.map(node=>[key(node.id),node.NodeParams]));
 const vertical=direction==='TB'||direction==='BT',reverse=direction==='BT'||direction==='RL';
 const [along,span,cross,depth]=vertical?['y','height','x','width']:['x','width','y','height'];
 const panels=[];
 for(let i=0;i<stages.length;i+=rows)
  panels.push(stages.slice(i,i+rows).map(rank=>rank.map(id=>index.get(id))));
 const extents=Array.from({length:rows},(_,i)=>
  Math.max(...panels.flatMap(panel=>(panel[i]??[]).map(node=>node[span]))));
 let panelStart=0;
 for(const panel of panels){
  const widths=panel.map(group=>group.reduce((sum,node)=>sum+node[depth],clearance*(group.length-1)));
  const panelWidth=Math.max(...widths);
  let alongStart=0;
  for(const [i,group] of panel.entries()){
   let crossStart=panelStart+(panelWidth-widths[i])/2;
   for(const node of group){
    const at=alongStart+(extents[i]-node[span])/2;
    node[along]=reverse?-at-node[span]:at;
    node[cross]=crossStart;
    crossStart+=node[depth]+clearance;
   }
   alongStart+=extents[i]+clearance;
  }
  panelStart+=panelWidth+clearance;
 }
 next.LayoutParams={...next.LayoutParams,direction,algorithm:'grid'};
 return next;
}

function compactBranchingDetail(current,frame) {
 const incumbent=current.metrics,page=current.page;
 if(page.nodes.length<12||page.nodes.length>32||page.edges.length<12||page.edges.length>46||
    incumbent.incomplete||incumbent.crossings<12||page.edges.some(({label,EdgeParams:p})=>
     label||p.waypoints.length||p.routing!=='orthogonal')||
    page.nodes.some(node=>!['rectangle','roundrect'].includes(node.NodeParams.shape)))return current;
 const directions=publicationFlowDirections(page);
 if(!directions.length)return current;
 let stages;
 try { stages=dependencyStages(page); }
 catch(error) {
  if(/^DIAGRAMENGINE: Dependency flow requires /.test(error.message))return current;
  throw error;
 }
 if(stages.length<5)return current;
 const originalEffort=routeEffort(page);
 if(!originalEffort)return current;
 const clearance=Math.max(32,2*frame.minimum_label);
 const sizes=new Set([2,3].map(panels=>Math.ceil(stages.length/panels)));
 let best=current;
 for(const direction of directions)for(const rows of sizes){
  const folded=foldedStages(page,stages,rows,direction,clearance);
  const metrics=measure(folded,frame);
  if(metrics.incomplete||metrics.fit<incumbent.fit||metrics.collisions>incumbent.collisions||
     metrics.crossings>=best.metrics.crossings||metrics.sharedPairs>incumbent.sharedPairs||
     metrics.sharedInk>incumbent.sharedInk||metrics.coverage<incumbent.coverage-.1)continue;
  const nextEffort=routeEffort(folded);
  if(!nextEffort||nextEffort.length>originalEffort.length||nextEffort.turns>originalEffort.turns)continue;
  best={...current,page:folded,metrics};
 }
 return best;
}

function liftTypography(draft,frame,current,propose) {
 const baseline=current.metrics;
 if(!(baseline.fit>0&&baseline.fit<frame.minimum_label)||draft.nodes.length>32||draft.edges.length>64)
  return current;
 const ratio=frame.minimum_label/baseline.fit;
 const requested=Math.min(2,ratio);
 const step=(requested-1)/3;
 // Larger letters can trigger another line or widen a card. Try two
 // intermediate sizes if the direct attempts still miss the fitted target.
 const factors=[...new Set([requested,Math.min(2,ratio*1.18),1+step,requested-step])];
 const fontSize=(size,factor)=>Math.max(size,Math.min(42,Math.ceil(size*factor)));
 const labels=draft.edges.some(edge=>edge.label);
 const baselineCaptions=labels?captionReview(current.page):null;
 const fits=metrics=>metrics.fit>baseline.fit&&metrics.collisions<=baseline.collisions&&
  metrics.crossings<=baseline.crossings&&metrics.sharedPairs<=baseline.sharedPairs&&
  (!metrics.incomplete||baseline.incomplete);
 let best=current;
 for(const factor of factors) {
  const enlarged=clone(draft);
  for(const node of enlarged.nodes) if(node.label)
   node.NodeStyleParams.font_size=fontSize(node.NodeStyleParams.font_size,factor);
  for(const edge of enlarged.edges) if(edge.label)
   edge.EdgeStyleParams.font_size=fontSize(edge.EdgeStyleParams.font_size,factor);
  let prepared;
  try {
   prepared=fitPublicationLabels(enlarged);
  } catch(error) {
   // The larger typography can exceed the native dimension limit on a
   // long label or an event glyph. Keep its established admitted layout.
   if(!/^DIAGRAMENGINE: Invalid NodeParams\.(?:width|height)$/.test(error.message)) throw error;
   continue;
  }
  for(const option of [current.option,{...current.option,gap:32,rank_gap:48}]) {
   let candidate=propose(option,current.order,prepared);
   if(!fits(candidate.metrics)) continue;
   if(labels) {
    const captions=separateCaptions(candidate.page,null,{attachToRoute:true});
    if(captions.moved) {
     candidate={...candidate,page:captions.document,metrics:{
      ...measure(captions.document,frame),captionConflicts:captions.remaining}};
    }
    const review=captionReview(candidate.page);
    if(!fits(candidate.metrics)||candidate.metrics.detachedCaptions>baseline.detachedCaptions||
      (baselineCaptions.complete&&!review.complete)||
      review.problems.length>baselineCaptions.problems.length) continue;
   }
   const fit=Math.min(frame.minimum_label,candidate.metrics.fit);
   const bestFit=Math.min(frame.minimum_label,best.metrics.fit);
   if(fit>bestFit||fit===bestFit&&candidate.metrics.readability<best.metrics.readability)
    best=candidate;
  }
  if(best.metrics.fit>=frame.minimum_label)break;
 }
 return best;
}

function arrangePage(draft,frame,relationships=false,preserveTypography=false,tryWorkflow=false) {
 const initial=fitPublicationLabels(draft);
 const n=draft.nodes.length;
 const mean=field=>initial.nodes.reduce((sum,node)=>sum+node.NodeParams[field],0)/n;
 const columns=Math.max(1,Math.min(n,8,Math.round(Math.sqrt(n*frame.width/frame.height*
  (mean('height')+rankGap)/(mean('width')+gap)))));
 const options=[{algorithm:'grid',columns,direction:'LR'}];
 if(n>2) options.push({algorithm:'grid',columns:Math.max(1,columns-1),direction:'LR'});
 if (n>1 && draft.edges.length && n<=32 && draft.edges.length<=64) {
  options.push({algorithm:'dagre',direction:'LR'},{algorithm:'dagre',direction:'TB'});
 }
 const rank=new Map(draft.nodes.map((node,i)=>[key(node.id),i]));
 const propose=(option,order=initial.nodes,prepared=initial)=>{
  const nodes=order.map(node=>prepared.nodes[rank.get(key(node.id))]);
  const page=arrange({...prepared,nodes,LayoutParams:{...prepared.LayoutParams,...option}});
  // A visual grid order does not change the book's canonical record order.
  page.nodes.sort((a,b)=>rank.get(key(a.id))-rank.get(key(b.id)));
  return {page,metrics:measure(page,frame,relationships),option,order};
 };
 const candidates=options.map(option=>propose(option));
 const prior=candidates.reduce((best,next)=>next.metrics.score<best.metrics.score?next:best);
 if(n>=4&&draft.edges.length>=3){
  const ordered=connectedOrder(initial);
  candidates.push(propose({algorithm:'grid',columns,direction:'TB'}));
  for(const direction of ['LR','TB'])
   candidates.push(propose({algorithm:'grid',columns,direction},ordered));
  if(columns>1)candidates.push(propose({algorithm:'grid',columns,direction:'LR'},serpentine(ordered,columns)));
 }
 // Keep the original proposal's shape clearance and crossing count, and
 // never trade a sub-target fitted caption for a smaller one.
 const permitted=({metrics})=>metrics.collisions<=prior.metrics.collisions&&
  metrics.crossings<=prior.metrics.crossings&&
  (!metrics.incomplete||prior.metrics.incomplete)&&
  (metrics.fit??Infinity)>=Math.min(frame.minimum_label,prior.metrics.fit??Infinity);
 let best=candidates.filter(permitted).reduce((before,next)=>
  next.metrics.readability<before.metrics.readability?next:before,prior);
 if(best.page.edges.some(edge=>edge.label)) {
  const captions=separateCaptions(best.page,null,{attachToRoute:true});
  if(captions.moved) {
   const metrics=measure(captions.document,frame,relationships);
   if(permitted({metrics})&&metrics.detachedCaptions<=best.metrics.detachedCaptions)
    best={...best,page:captions.document,metrics:{...metrics,captionConflicts:captions.remaining}};
  }
 }
 if(!preserveTypography) best=liftTypography(draft,frame,best,propose);
 const spine=tryWorkflow?workflowSpine(draft):null;
 if(spine) best=compactWorkflow(spine,columns,best,frame,relationships,propose);
 else if(tryWorkflow) best=compactBranchingDetail(best,frame);
 const markerMetric=relationships?'coveredArrows':'coveredSummaryArrows';
 if(best.metrics[markerMetric]&&n<=32&&draft.edges.length<=64) {
  const {page,metrics}=best,font=theme(page).font;
  const corridors=page.edges.filter(edge=>relationships?edge.label:summaryCaption(edge)).map(edge=>{
   const style=edge.EdgeStyleParams,plate=labelMeasure(edge.label,style.font_size,style.font_family||font);
   const clearance=2*markerClearance(edge)+8;
   return {width:plate.width+clearance,height:plate.height+clearance};
  });
  const gapBound=schema.params.LayoutParams;
  const horizontal=Math.min(gapBound.gap.max,Math.ceil(Math.max(page.LayoutParams.gap,...corridors.map(item=>item.width))));
  const vertical=Math.min(gapBound.rank_gap.max,Math.ceil(Math.max(page.LayoutParams.rank_gap,...corridors.map(item=>item.height))));
  // Compare detached alternatives so the arrow direction remains readable
  // without sacrificing the page's fitted type or creating route contacts.
  const options=Object.fromEntries(Object.entries({gap:horizontal,rank_gap:vertical})
   .filter(([field,value])=>value!==page.LayoutParams[field]));
  const alternatives=Object.entries(options).map(([name,value])=>({[name]:value}));
  if(alternatives.length>1) alternatives.push(options);
  const eligible=alternatives
   .map(option=>propose({...best.option,...option},best.order,page))
   .filter(({metrics:next})=>next[markerMetric]<metrics[markerMetric]);
  for(const candidate of eligible)
   if(candidate.metrics[markerMetric]<best.metrics[markerMetric]||
    candidate.metrics[markerMetric]===best.metrics[markerMetric]&&
    candidate.metrics.readability<best.metrics.readability){
    // Reposition plates after opening a routing corridor. A spacing proposal
    // can expose the arrow and temporarily put a caption on a different wire.
    const repaired=relationships?repairSplitCaptions(candidate.page,frame,true):null;
    const placed=repaired?.page??candidate.page;
    const reviewed=retainedCaptionMetrics(page,placed,frame,relationships);
    if(reviewed&&(!relationships||reviewed.crossingsWithFans<=metrics.crossingsWithFans))
     best={...candidate,page:placed,metrics:reviewed};
   }
 }
 if(relationships&&best.metrics.crossingsWithFans>0){
  const page=arrangeBoundStar(best.page);
  if(page){
   const metrics=measure(page,frame,true);
   if(!metrics.incomplete&&metrics.crossingsWithFans<best.metrics.crossingsWithFans&&
      metrics.collisions<=best.metrics.collisions&&metrics.crossings<=best.metrics.crossings&&
      metrics.sharedPairs<=best.metrics.sharedPairs&&metrics.sharedInk<=best.metrics.sharedInk&&
      (metrics.fit??Infinity)>=Math.min(frame.minimum_label,best.metrics.fit??Infinity))
    return {...best,page,metrics};
  }
 }
 return best;
}

function publicationEditorial(plan, title, frame, identify, design) {
 const options=frame.editorial;
 const heading=newNode(identify('editorial-heading',plan.id),plan.kind==='overview'?title||plan.title:plan.title);
 heading.metadata={publicationRole:'editorial-heading'};
 heading.NodeStyleParams=options.heading_style
  ? clone(options.heading_style)
  : {...heading.NodeStyleParams,fill:design.node,color:design.foreground,
   border_color:design.accent,font_size:Math.max(30,frame.minimum_label+12),font_weight:700,shadow:false};
 if(plan.kind!=='overview'||options.context===null) return [heading];
 const context=newNode(identify('editorial-context',plan.id),options.context);
 context.metadata={publicationRole:'editorial-context'};
 context.NodeStyleParams=options.context_style
  ? clone(options.context_style)
  : {...context.NodeStyleParams,fill:design.background,color:design.foreground,
   border_color:design.grid,font_size:Math.max(17,frame.minimum_label),shadow:false};
 return [heading,context];
}

function editorialPanels(page, editorial, rail, width, sideBySide, left, top) {
 const headingGap=16,graphGap=36;
 const headingWidth=sideBySide?Math.round((width-headingGap)*.58):width;
 const panels=editorial.map((record,i)=>{
  const node=clone(record);
  Object.assign(node.NodeParams,{
   width:i&&sideBySide?width-headingWidth-headingGap:headingWidth,
   height:i ? 48 : 64,
  });
  return node;
 });
 const {nodes}=fitPublicationLabels({...page,nodes:panels,edges:[]});
 for(const node of nodes) {
  if(!node.label.includes('\n')) continue;
  const box=node.NodeParams, style=node.NodeStyleParams;
  box.height=Math.max(box.height,estimatedPlainLabelHeight(node.label,box.width-24,style.font_size,style.font_weight));
  if(box.height>schema.params.NodeParams.height.max) {
   if(sideBySide) return null;
   fail('Publication editorial copy exceeds native panel height. Shorten the copy or use a smaller font');
  }
 }
 const maxHeight=Math.max(...nodes.map(node=>node.NodeParams.height));
 const combinedHeight=sideBySide?maxHeight:nodes.reduce((sum,node)=>sum+node.NodeParams.height,0)+headingGap*(nodes.length-1);
 const offsetX=rail?left-width-graphGap:left;
 let offsetY=rail?top:top-graphGap-combinedHeight;
 for(const [i,node] of nodes.entries()){
  const box=node.NodeParams;
  Object.assign(box,{x:offsetX+(sideBySide&&i?headingWidth+headingGap:0),y:offsetY});
  if(sideBySide)box.height=maxHeight;
  else offsetY+=box.height+headingGap;
 }
 return nodes;
}

function arrangeReviewedPage(draft,frame,relationships,reviewed,tryWorkflow=false) {
 if(!reviewed) return arrangePage(draft,frame,relationships,false,tryWorkflow);
 const nodes=new Map(reviewed.nodes.map(node=>[key(node.id),node]));
 const edges=new Map(reviewed.edges.map(edge=>[key(edge.id),edge]));
 if(draft.nodes.length!==nodes.size||draft.edges.length!==edges.size||
    draft.nodes.some(node=>!nodes.has(key(node.id)))||draft.edges.some(edge=>!edges.has(key(edge.id))))
  fail('Reviewed component has multiple publication pages. Use a smaller leaf before reviewing its workspace');
 const styled={...draft,LayoutParams:reviewed.LayoutParams,
  nodes:draft.nodes.map(node=>({...node,NodeStyleParams:nodes.get(key(node.id)).NodeStyleParams})),
  edges:draft.edges.map(edge=>({...edge,EdgeStyleParams:edges.get(key(edge.id)).EdgeStyleParams}))};
 const world=positions(reviewed);
 const placed={...styled,
  nodes:styled.nodes.map(node=>{
   const id=key(node.id),{width,height}=nodes.get(id).NodeParams;
   return {...node,NodeParams:{...node.NodeParams,...world.get(id),width,height}};
  }),
  edges:styled.edges.map(edge=>({...edge,EdgeParams:edges.get(key(edge.id)).EdgeParams}))};
 const boxes=placed.nodes.map(node=>node.NodeParams);
 const overlap=boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height));
 if(!overlap){
  const fitted=fitPublicationLabels(placed);
  if(fitted.nodes.every((node,i)=>equalNative(node.NodeParams,boxes[i]))){
   const metrics=measure(placed,frame,relationships),captions=captionReview(placed);
   if(!metrics.incomplete&&!metrics.collisions&&!metrics.crossings&&!metrics.sharedPairs&&
      !metrics.detachedCaptions&&(metrics.fit??Infinity)>=frame.minimum_label&&
      captions.complete&&!captions.problems.length)
    return {page:placed,metrics,workspacePlacement:'retained'};
  }
 }
 return {...arrangePage(styled,frame,relationships,true),workspacePlacement:'reflowed'};
}

function arrangeEditorialPage(draft,frame,relationships,editorial,reviewed=null,lanes=null,stages=null,tryWorkflow=false) {
 const arrange=(content,space)=>{
  if(stages)return arrangeDependencyFlow(content,space,stages);
  if(content.metadata.publicationRole==='dependency-directory')
   return {page:validate(content),metrics:measure(content,space,relationships)};
  const candidate=lanes&&!reviewed?arrangeDependencyLanes(content,space,{variant:lanes}):null;
  return candidate?{page:candidate,metrics:measure(candidate,space,relationships),laneVariant:lanes}:
   arrangeReviewedPage(content,space,relationships,reviewed,tryWorkflow);
 };
 if(!editorial.length) return arrange(draft,frame);
 const {page,workspacePlacement,laneVariant}=arrange({...draft,nodes:draft.nodes.slice(0,-editorial.length)},
  graphFrame(frame,editorial.length===2));
 const extents={};
 measure(page,frame,relationships,extents);
 const left=Math.floor(extents.left),top=Math.floor(extents.top);
 const bodyWidth=Math.ceil(extents.right)-left;
 const rail=frame.editorial.placement==='rail';
 const width=rail ? Math.min(480,Math.max(275,Math.round(bodyWidth*.33)))
  : Math.min(schema.params.NodeParams.width.max,Math.max(320,bodyWidth));
 let panels=editorialPanels(page,editorial,rail,width,false,left,top);
 if(!rail&&editorial.length===2&&width>=560) {
  const paired=editorialPanels(page,editorial,rail,width,true,left,top);
  const topOf=nodes=>Math.min(...nodes.map(node=>node.NodeParams.y));
  // Pair short heading and overview copy when wrapping does not erase the
  // height saved by putting them on the same row.
  if(paired&&topOf(paired)>=topOf(panels)+28) panels=paired;
 }
 page.nodes.push(...panels);
 return {page,metrics:measure(page,frame,relationships),workspacePlacement,laneVariant};
}

function relationshipBatches(edges,nodes,frame,edgeLimit=Infinity) {
 if(!edges.length) return [];
 const records=edges.map((edge,i)=>({edge,i,a:key(edge.source),b:key(edge.target)}));
 function pack(order,lookback) {
  const pages=[];
  for(const record of order) {
   const {a,b}=record;
   const endpoints=a===b?[a]:[a,b];
   let best;
   for(const page of pages.slice(-lookback)) {
    if(page.edges.length>=edgeLimit) continue;
    const added=endpoints.filter(id=>!page.nodes.has(id));
    const load=frameLoad([...page.nodes,...added].map(id=>nodes.get(id)),page.edges.length+1,frame);
    if(load>.87) continue;
    if(!best||added.length<best.added.length||added.length===best.added.length&&load>best.load)
     best={page,added,load};
   }
   if(best) {
    best.page.edges.push(record);
    for(const id of best.added)best.page.nodes.add(id);
   }else pages.push({edges:[record],nodes:new Set(endpoints)});
  }
  return {batches:pages.map(page=>page.edges),cards:pages.reduce((sum,page)=>sum+page.nodes.size,0)};
 }
 const authored=pack(records,1);
 if(authored.batches.length===1) return [edges];

 // Keep the exact typed connections together around shared neighbors where
 // that consumes fewer views. Leave the established visual grouping intact
 // when the page count cannot improve.
 const ids=[...new Set(records.flatMap(({a,b})=>[a,b]))];
 const indices=new Map(ids.map((id,i)=>[id,i]));
 const adjacency=ids.map(()=>new Map());
 for(const {a,b} of records) {
  const left=indices.get(a),right=indices.get(b);
  if(left===right)continue;
  adjacency[left].set(right,(adjacency[left].get(right)||0)+1);
  adjacency[right].set(left,(adjacency[right].get(left)||0)+1);
 }
 const ranks=new Map(traverseNeighbors(adjacency).map((i,rank)=>[ids[i],rank]));
 const adjacent=records.map(record=>{
  const a=ranks.get(record.a),b=ranks.get(record.b);
  return {...record,near:Math.min(a,b),far:Math.max(a,b)};
 }).sort((a,b)=>a.near-b.near||a.far-b.far||a.i-b.i);
 const better=(a,b)=>a.batches.length<b.batches.length||
  a.batches.length===b.batches.length&&a.batches.length<authored.batches.length&&a.cards<b.cards;
 // Reuse spare room on nearby relationship pages without an all-page scan.
 const best=[pack(adjacent,1),pack(adjacent,4),pack(records,4)].reduce((a,b)=>better(b,a)?b:a,authored);
 return best.batches.map(batch=>
  batch.sort((a,b)=>a.i-b.i).map(({edge})=>edge));
}

function summaryEdges(plan, edgeHomes, identify, frame) {
 const buckets=new Map();
 for (const edge of plan.related) {
  if (edgeHomes.get(key(edge.id))===plan.id) continue;
  let a=plan.owners.get(key(edge.source)),b=plan.owners.get(key(edge.target)),reversed=false;
  if (a===undefined||b===undefined||a===b) continue;
  if (a>b) { [a,b]=[b,a]; reversed=true; }
  const pair=a+'|'+b;
  if(!buckets.has(pair)) buckets.set(pair,{a,b,ids:[],forward:false,backward:false});
  const record=buckets.get(pair),direction=edge.EdgeParams.direction;
  record.ids.push(edge.id);
  if(direction==='bidirectional'||direction==='directed'&&!reversed) record.forward=true;
  if(direction==='bidirectional'||direction==='directed'&&reversed) record.backward=true;
 }
 return [...buckets.values()].map(({a,b,ids,forward,backward})=>{
  const start=plan.entries[backward&&!forward?b:a].node.id;
  const end=plan.entries[backward&&!forward?a:b].node.id;
  const edge=newEdge(identify('summary',plan.id,start,end),start,end);
  edge.label=ids.length+(ids.length===1?' link':' links');
  Object.assign(edge.EdgeParams,{routing:'orthogonal',direction:forward&&backward?'bidirectional':forward||backward?'directed':'undirected'});
  edge.EdgeStyleParams.font_size=frame.minimum_label;
  edge.metadata={source_connections:ids};
  return edge;
 });
}

function checkArchitecture(value) {
 if(value===null)return null;
 if(!value||Object.keys(value).length!==3||
    (value.version!==1&&!(value.version===2&&value.kind==='dependency-atlas'))||
    !['dependency-pages','dependency-atlas','dependency-catalog','relationship-sheets','dependency-flow'].includes(value.kind)||
    (!['lanes','columns'].includes(value.variant)&&
     !(value.kind==='dependency-atlas'&&value.version===2&&value.variant==='direct')))
  fail('Invalid native publication architecture');
 return value;
}

function dependencyStages(source) {
 if(source.nodes.length<6||source.nodes.length>80||source.edges.length>160||
    source.nodes.some(node=>node.NodeParams.parent!==null||node.NodeParams.shape==='group')||
    source.edges.some(edge=>edge.EdgeParams.direction!=='directed'||key(edge.source)===key(edge.target)))
  fail('Dependency flow requires a flat directed graph of six to 80 original nodes and at most 160 connections');
 const ids=source.nodes.map(node=>key(node.id)).sort();
 const successors=new Map(ids.map(id=>[id,[]]));
 const predecessors=new Map(ids.map(id=>[id,[]]));
 const incoming=new Map(ids.map(id=>[id,0]));
 for(const edge of source.edges) {
  const a=key(edge.source),b=key(edge.target);
  successors.get(a).push(b);
  predecessors.get(b).push(a);
  incoming.set(b,incoming.get(b)+1);
 }
 const connected=new Set([ids[0]]);
 for(const id of connected) {
  for(const next of successors.get(id))connected.add(next);
  for(const before of predecessors.get(id))connected.add(before);
 }
 if(connected.size!==ids.length)fail('Dependency flow requires one connected source');
 const queue=[...incoming].filter(([,count])=>!count).map(([id])=>id);
 const ranks=new Map(ids.map(id=>[id,0]));
 for(let i=0;i<queue.length;i++){
  const current=queue[i];
  for(const next of successors.get(current)){
   ranks.set(next,Math.max(ranks.get(next),ranks.get(current)+1));
   const remaining=incoming.get(next)-1;
   incoming.set(next,remaining);
   if(!remaining)queue.push(next);
  }
 }
 if(queue.length!==ids.length)fail('Dependency flow requires a source with no directed cycles');
 const count=Math.max(...ranks.values())+1;
 if(count<3||count>8)fail('Dependency flow requires three to eight directed stages');
 const stages=Array.from({length:count},()=>[]);
 for(const id of ids)stages[ranks.get(id)].push(id);
 const order=new Map();
 const indexStage=stage=>stage.forEach((id,i)=>order.set(id,(i+.5)/stage.length));
 for(const stage of stages)indexStage(stage);
 // An alternating sweep uses actual predecessor and successor positions.
 // Retain empty-side order and typed identity order when scores are tied.
 function sweep(groups, neighbors) {
  for(const stage of groups) {
   const modeled=stage.map((id,i)=>{
    const adjacent=neighbors.get(id);
    const score=adjacent.length?adjacent.reduce((sum,peer)=>sum+order.get(peer),0)/adjacent.length:order.get(id);
    return {id,i,score};
   }).sort((a,b)=>a.score-b.score||a.i-b.i);
   stage.splice(0,stage.length,...modeled.map(record=>record.id));
   indexStage(stage);
  }
 }
 for(let i=0;i<3;i++) {
  sweep(stages,predecessors);
  sweep(stages.toReversed(),successors);
 }
 return stages;
}

function arrangeDependencyFlow(draft,frame,stages) {
 const fitted=fitPublicationLabels(draft);
 const directionCandidates=['LR','TB'].flatMap(direction=>[false,true].map(compact=>{
  const page=clone(fitted), index=new Map(page.nodes.map(node=>[key(node.id),node]));
  const [axis,span,cross,depth]=direction==='LR'?['x','width','y','height']:['y','height','x','width'];
  const gutter=compact?Math.max(22,Math.ceil(frame.minimum_label*1.375)):28;
  const design=theme(page),font=design.font;
  // Only plain labels can give up unused source dimensions on this derived page.
  // Stencil, image, clipping, section and port geometry use their original footprints.
  if(compact)for(const node of page.nodes){
   const shape=node.NodeParams,style=node.NodeStyleParams;
   if(!['rect','roundrect'].includes(shape.shape)||node.ports.length||
      contentSections(node,design).length||style.label_angle||node.ImageParams.src||
      shape.clip_path||style.mask_path||shape.width<=24||!node.label)continue;
   const label=labelMeasure(node.label,style.font_size,style.font_family||font,style.font_weight);
   const width=Math.min(shape.width,Math.ceil(Math.max(5*style.font_size,label.width+24)));
   const fittedLabel=labelMeasure(node.label,style.font_size,style.font_family||font,
    style.font_weight,width-24);
   const height=Math.max(Math.ceil(fittedLabel.height+24),
    publicationCardHeight({...node,NodeParams:{...shape,width}},design));
   if(height<=shape.height)Object.assign(shape,{width,height});
  }
  Object.assign(page.LayoutParams,{algorithm:'grid',direction});
  const columns=stages.map(stage=>stage.map(id=>index.get(id).NodeParams));
  const sizes=columns.map(column=>column.reduce((sum,shape)=>sum+shape[depth],gutter*(column.length-1)));
  const spacing=Array.from({length:columns.length},()=>compact?Math.max(32,2*frame.minimum_label):rankGap);
  if(compact){
   const rank=new Map(stages.flatMap((stage,i)=>stage.map(id=>[id,i])));
   for(const edge of page.edges)if(edge.label){
    const style=edge.EdgeStyleParams,caption=labelMeasure(edge.label,style.font_size,style.font_family||font);
    const from=rank.get(key(edge.source)),to=rank.get(key(edge.target));
    if(to===from+1)spacing[from]=Math.max(spacing[from],Math.ceil(caption[span]+18));
   }
  }
  const depthLimit=Math.max(...sizes);
  let at=0;
  for(const [i,column] of columns.entries()){
   const width=Math.max(...column.map(shape=>shape[span]));
   let cursor=(depthLimit-sizes[i])/2;
   for(const shape of column) {
    shape[axis]=at+(width-shape[span])/2;
    shape[cross]=cursor;
    cursor+=shape[depth]+gutter;
   }
   at+=width+spacing[i];
  }
  const captions=separateCaptions(page,null,{attachToRoute:true});
  const arranged=captions.document;
  const metrics=measure(arranged,frame);
  return {page:arranged,metrics};
 }));
 return directionCandidates.reduce((earlier,next)=>
  (earlier.metrics.incomplete||!next.metrics.incomplete)&&next.metrics.readability<earlier.metrics.readability
   ?next:earlier);
}

function dependencyAtlas(source, hierarchy, frame, nodes, identify, addPlan, nodeHomes, edgeHomes, overviewId, architecture, design) {
 const {variant,version}=architecture;
 const direct=variant==='direct';
 // An atlas can represent a shared dependency interface only where every
 // displayed relationship has the same actual endpoint and its own peer.
 if(source.edges.length<6||source.nodes.some(node=>node.NodeParams.parent!==null))
  fail('Dependency atlas requires a flat group of at least six distinct dependencies');
 let hubCandidates=[key(source.edges[0].source),key(source.edges[0].target)];
 for(const edge of source.edges) {
  const a=key(edge.source),b=key(edge.target);
  hubCandidates=hubCandidates.filter(id=>a!==b&&(id===a||id===b));
  if(!hubCandidates.length)break;
 }
 if(hubCandidates.length!==1) fail('Dependency atlas requires one common original endpoint');
 const [hub]=hubCandidates, spokes=new Map(source.edges.map(edge=>[
  key(edge.source)===hub?key(edge.target):key(edge.source),edge,
 ]));
 if(spokes.size!==source.edges.length||spokes.size!==nodes.size-1)
  fail('Dependency atlas requires one relationship per peer');
 const all=[...spokes.keys()];
 const scopes=hierarchy?.root.children.map(part=>({
  id:part.id,title:part.label,members:all.filter(id=>part.members.has(id)),
 })).filter(scope=>scope.members.length)??[];
 const sections=scopes.length&&scopes.length<=8?scopes:[{id:'dependencies',title:'Declared relationships',members:all}];
 const hubEntry=nodes.get(hub),lead=direct?{...hubEntry,node:clone(hubEntry.node)}:hubEntry,directory=[];
 const overview={id:overviewId,title:direct?'Dependency index':'Dependency overview',parent:null,kind:'overview',
  entries:[lead],links:[],edges:[],related:direct?[]:source.edges,lanes:direct?null:'lanes'};
 addPlan(overview);
 nodeHomes.set(hub,overviewId);

 const columns=variant==='columns'?2:1;
 const rows=Math.max(2,Math.min(7,Math.floor((frame.height-110)/(106*frame.minimum_label/16))));
 const capacity=rows*columns;
 const sectionCard=(role,scope,label,members)=>({
  node:viewCard(identify(role,scope),label,members.length,frame.minimum_label+4),
  members,synthetic:true,
 });
 for(const scope of sections) {
  const groups=[];
  for(let start=0;start<scope.members.length;start+=capacity)
   groups.push(scope.members.slice(start,start+capacity));
  // Newly reviewed atlases share an undersized last sheet with its neighbour.
  // Saved version 1 atlases retain their original page and attachment layouts.
  if(version===2&&groups.length>1&&groups.at(-1).length<=Math.floor(capacity/3)) {
   const tail=groups.at(-2).concat(groups.at(-1));
   const split=Math.ceil(tail.length/2);
   groups.splice(groups.length-2,2,tail.slice(0,split),tail.slice(split));
  }
  const scopeId=identify('dependency-scope-view',scope.id);
  const entries=[];
  if(!direct) {
   const scopeCard=sectionCard('dependency-scope',scope.id,scope.title,scope.members);
   overview.entries.push(scopeCard);
   overview.links.push({node:scopeCard.node.id,page:scopeId});
  }
  const index=!direct&&groups.length>1?{
   id:scopeId,title:scope.title,parent:overviewId,kind:'subsystem',entries:[],links:[],edges:[],related:[],
  }:null;
  if(index)addPlan(index);
  let offset=0;
  for(const members of groups) {
   const range=(version===2&&members.length===1?offset+1:(offset+1)+'–'+(offset+members.length))+' of '+scope.members.length;
   offset+=members.length;
   const id=groups.length>1?identify('dependency-sheet',scope.id,nodes.get(members[0]).node.id):scopeId;
   const title=groups.length===1?scope.title:scope.title+' · '+range;
   if(index) {
    const card=sectionCard('dependency-sheet-link',id,'Relationships '+range,members);
    index.entries.push(card);
    index.links.push({node:card.node.id,page:id});
   }
   if(direct) {
    const label=members.length===1?String(offset):`${offset-members.length+1}–${offset}`;
    const card=sectionCard('dependency-sheet-link',id,'Relationships '+label,members);
    overview.entries.push(card);
    overview.links.push({node:card.node.id,page:id});
    entries.push({node:card.node,label,count:members.length});
   }
   const records=members.map(member=>spokes.get(member));
   const sheet={id,title,parent:index?.id??overviewId,kind:'relationships',entries:[nodes.get(hub),...members.map(member=>nodes.get(member))],
    links:[{node:nodes.get(hub).node.id,page:overviewId,target:nodes.get(hub).node.id}],
    edges:records.map(edge=>publicationEdge(edge,frame)),related:[],lanes:direct?'lanes':variant};
   addPlan(sheet);
   for(const member of members)nodeHomes.set(member,id);
   for(const edge of records)edgeHomes.set(key(edge.id),id);
  }
  if(direct) {
   const perRow=Math.ceil(entries.length/Math.ceil(entries.length/4));
   for(let start=0;start<entries.length;start+=perRow) {
    const links=entries.slice(start,start+perRow);
    directory.push({title:scope.title,count:links.reduce((sum,entry)=>sum+entry.count,0)+' relationships',links});
   }
  }
 }
 if(direct&&(!directory.some(section=>section.links.length>1)||
   !layoutDependencyDirectory(overview,directory,[],null,frame,identify,design,lead.node)))
  fail('Dependency atlas requires a readable direct index with at least one split scope');
 overview.owners=ownerIndex(overview.entries);
}

function sharedDependencyProfiles(edges, anchor, peer, sections) {
 const byPeer=new Map(),bySubject=new Map(sections.filter(section=>section.subject!==undefined)
  .map(section=>[section.subject,section]));
 for(const edge of edges) {
  const id=key(edge[peer]);
  if(!byPeer.has(id))byPeer.set(id,[]);
  byPeer.get(id).push(edge);
 }
 const equivalent=new Map();
 for(const records of byPeer.values()) {
  const used=[...new Set(records.map(edge=>key(edge[anchor])))];
  if(used.length<2||used.length>7||used.some(id=>!bySubject.has(id)))continue;
  // Use typed targets and exact visible captions. The original records
  // retain differences in declaration-level metadata and conditions.
  const signature=stringifyData(records.map(edge=>stringifyData([edge[anchor],edge.label])).sort());
  if(!equivalent.has(signature))equivalent.set(signature,{members:[],relationships:[],subjects:used.map(id=>bySubject.get(id))});
  const group=equivalent.get(signature);
  group.members.push(records[0][peer]);
  group.relationships.push(...records.map(edge=>edge.id));
 }
 return [...equivalent.values()].filter(group=>group.members.length>=3&&group.relationships.length>=edges.length*.1&&
  group.subjects.every(section=>section.name.length<=20))
  .sort((a,b)=>b.relationships.length-a.relationships.length).slice(0,2);
}

function layoutDependencyDirectory(root, sections, profiles, anchor, frame, identify, design, lead=null) {
 const maximumLinks=Math.max(...sections.map(section=>section.links.length));
 if(sections.length>16||maximumLinks>4||sections.some(section=>section.title.length>36))return;
 const font=frame.minimum_label,badgeWidth=Math.max(83,font*5.5);
 const headingWidths=lead?sections.flatMap(({title,count})=>[title,count]
  .map(text=>Math.ceil(labelMeasure(text,font+3,design.font).width*1.15)+40)):[];
 const headingWidth=Math.max(205,font*12,...headingWidths);
 const vertical=15,horizontal=12;
 const headings=lead?sections.map(({title,count})=>{
  const heading=viewCard('measure-heading',title+'\n'+count,0,font+3);
  heading.NodeParams.width=headingWidth;
  heading.NodeStyleParams.font_weight=700;
  return publicationCardHeight(heading,design);
 }):[];
 const height=Math.max(70,font*4.35,lead?(font+3)*4.6+10:0,...headings);
 const columnWidth=headingWidth+(badgeWidth+horizontal)*maximumLinks;
 const columns=sections.length>=7&&frame.width>=2*columnWidth+92?2:1;
 const rows=Math.ceil(sections.length/columns),width=columns*columnWidth+(columns-1)*44;
 const fits=(w,h)=>Math.min(frame.width/(w+128),frame.height/(h+80))*(font+2)>=font;
 const subjectWidth=subject=>Math.max(badgeWidth,Math.ceil(labelMeasure(subject.name,font+2,design.font).width)+30);
 const profileWidth=Math.max(0,...profiles.map(profile=>headingWidth+
  profile.subjects.reduce((sum,subject)=>sum+subjectWidth(subject)+horizontal,0)));
 const step=height+vertical,leadHeight=lead?Math.max(height,lead.NodeParams.height)+vertical:0,indexHeight=rows*step+leadHeight;
 const top=profiles.length&&fits(Math.max(width,profileWidth),indexHeight+profiles.length*step+16)?profiles.length*step+16:0;
 if(!fits(width,indexHeight))return false;
 if(lead)Object.assign(lead.NodeParams,{x:0,y:0,width:Math.max(lead.NodeParams.width,width)});
 if(top)for(const [i,profile] of profiles.entries()) {
  const y=i*step,heading=viewCard(identify('catalog-shared-profile',profile.members[0]),
   profile.members.length+(anchor==='target'?' sources':' targets')+'\n'+
   profile.subjects.length+(anchor==='target'?' shared targets':' shared sources'),0,font+3);
  Object.assign(heading.NodeParams,{x:0,y,width:headingWidth,height});
  Object.assign(heading.NodeStyleParams,{fill:design.node,fill_end:design.accent,fill_end_opacity:.12,
   color:design.foreground,border_color:design.accent,border_width:2.5});
  heading.metadata={publicationRole:'reference',source_entities:profile.members,source_connections:profile.relationships};
  root.entries.push({node:heading,members:[],synthetic:true});
  let x=headingWidth+horizontal;
  for(const subject of profile.subjects) {
   const node=viewCard(identify('catalog-profile-link',heading.id,subject.subject),subject.name,0,font+2);
   const width=subjectWidth(subject);
   Object.assign(node.NodeParams,{x,y:y+(height-48)/2,width,height:48});
   node.NodeStyleParams.border_color=design.accent;
   root.entries.push({node,members:[],synthetic:true});
   root.links.push({node:node.id,page:subject.links[0].page});
   x+=width+horizontal;
  }
 }
 for(const [i,{title,count,links}] of sections.entries()) {
  const x=Math.floor(i/rows)*(columnWidth+44),y=leadHeight+top+(i%rows)*step;
  const heading=viewCard(identify('catalog-heading',links[0].node.id),title+'\n'+count,0,font+3);
  Object.assign(heading.NodeParams,{x,y,width:headingWidth,height});
  Object.assign(heading.NodeStyleParams,{fill:design.node,color:design.foreground,
   border_color:design.accent,font_weight:700});
  root.entries.push({node:heading,members:[],synthetic:true});
  for(const [j,{node,label}] of links.entries()) {
   node.label=label;
   Object.assign(node.NodeParams,{x:x+headingWidth+horizontal+j*(badgeWidth+horizontal),y:y+(height-48)/2,
    width:badgeWidth,height:48});
   Object.assign(node.NodeStyleParams,{font_size:font+2,font_weight:650,border_color:design.accent});
  }
 }
 root.positioned=true;
 return true;
}

function dependencyCatalog(source, frame, nodes, identify, addPlan, nodeHomes, edgeHomes, overviewId, variant) {
 if(source.edges.length<24||source.nodes.some(node=>node.NodeParams.parent!==null)||
    source.edges.some(edge=>edge.EdgeParams.direction!=='directed'||key(edge.source)===key(edge.target)))
  fail('Dependency catalog requires a flat graph with at least 24 directed connections and no loops');
 const sources=new Set(source.edges.map(edge=>key(edge.source)));
 const targets=new Set(source.edges.map(edge=>key(edge.target)));
 const anchor=targets.size<=sources.size?'target':'source',peer=anchor==='target'?'source':'target';
 const numberOfAnchors=Math.min(targets.size,sources.size);
 if(numberOfAnchors<2||numberOfAnchors>Math.min(60,Math.ceil(source.edges.length/4)))
  fail('Dependency catalog requires multiple shared connection endpoints');
 const groups=new Map();
 for(const edge of source.edges) {
  const id=key(edge[anchor]);
  if(!groups.has(id)) groups.set(id,[]);
  groups.get(id).push(edge);
 }
 const root={id:overviewId,title:'Dependency directory',parent:null,kind:'overview',
  entries:[],links:[],edges:[],related:[]};
 addPlan(root);
 const sheets=[],sections=[];
 const capacity=Math.max(4,Math.min(24,Math.floor((frame.height-100)/
  ((variant==='columns'?40:64)*frame.minimum_label/16))));
 const addSheet=(id, title, entries, records, corridors=false)=>{
  const sheet={id,title,parent:overviewId,kind:records.length?'relationships':'detail',entries,
   edges:records.map(edge=>publicationEdge(edge,frame)),links:[],related:[],
   lanes:corridors?'catalog-'+variant:null};
  addPlan(sheet);
  sheets.push(sheet);
  const card=viewCard(identify('catalog-link',id),title,records.length,frame.minimum_label+4);
  root.entries.push({node:card,members:[],synthetic:true});
  root.links.push({node:card.id,page:id});
  for(const entry of entries) {
   const typed=key(entry.node.id);
   if(!nodeHomes.has(typed))nodeHomes.set(typed,id);
  }
  for(const edge of records)edgeHomes.set(key(edge.id),id);
  return card;
 };
 const ordered=[...groups].sort((a,b)=>b[1].length-a[1].length);
 const remaining=[];
 for(const [id,records] of ordered) {
  if(records.length<=3) {
   remaining.push(...records);
   continue;
  }
  const batches=[];
  let batch=[],members=new Set();
  for(const edge of records) {
   const endpoint=key(edge[peer]);
   // Parallel declarations use independent sheets to keep their captions and
   // attachment identities separate from another edge to the same peer.
   if(batch.length>=capacity||members.has(endpoint)) {
    batches.push(batch);
    batch=[];
    members=new Set();
   }
   batch.push(edge);
   members.add(endpoint);
  }
  if(batch.length)batches.push(batch);
  const hub=nodes.get(id),label=(anchor==='target'?'To ':'From ')+hub.title;
  const section={title:label,name:hub.title,subject:id,count:records.length+' connections',links:[]};
  sections.push(section);
  let first=1;
  for(const [index,edges] of batches.entries()) {
   const title=batches.length===1?label:label+' · '+(index+1)+' of '+batches.length;
   const page=identify('catalog-sheet',hub.node.id,edges[0].id);
   const node=addSheet(page,title,
    [hub,...edges.map(edge=>nodes.get(key(edge[peer])))],edges,true);
   section.links.push({node,page,label:first+'–'+(first+edges.length-1)});
   first+=edges.length;
  }
 }
 const isolates=[...nodes].filter(([id])=>!sources.has(id)&&!targets.has(id)).map(([,entry])=>entry);
 // Tiny groups rarely warrant separate pages. Keep the original attached
 // edges together in a bounded secondary view, along with spare entities.
 for(let start=0;start<remaining.length;start+=6) {
  const records=remaining.slice(start,start+6);
  const entered=[...new Set(records.flatMap(edge=>[key(edge.source),key(edge.target)]))];
  const spare=isolates.splice(0,Math.min(4,Math.max(0,11-entered.length)));
  const label=spare.length?'Other connections and unconnected entities':'Other connections';
  const title=remaining.length<=6?label:label+' · '+(start+1)+'–'+(start+records.length);
  const node=addSheet(identify('catalog-other',records[0].id),title,[...entered.map(id=>nodes.get(id)),...spare],records);
  sections.push({title:'Other connections',count:records.length+' connections',links:[{node,label:'Open'}]});
 }
 for(let start=0;start<isolates.length;start+=10) {
  const entries=isolates.slice(start,start+10),label='Unconnected entities';
  const title=isolates.length<=10?label:label+' · '+(start+1)+'–'+(start+entries.length);
  const node=addSheet(identify('catalog-isolates',entries[0].node.id),title,entries,[]);
  sections.push({title:label,count:entries.length+' entities',links:[{node,label:'Open'}]});
 }
 for(const sheet of sheets)
  sheet.links=sheet.entries.flatMap(({node})=>{
   const home=nodeHomes.get(key(node.id));
   return home===sheet.id?[]:[{node:node.id,page:home,target:node.id}];
  });
 if(variant==='columns')layoutDependencyDirectory(root,sections,sharedDependencyProfiles(source.edges,anchor,peer,sections),
  anchor,frame,identify,theme(source));
 root.owners=ownerIndex(root.entries);
}

function publicationDraft(source,id,title,nodes,edges,metadata={}) {
 return {format:source.format,version:source.version,id,title,nodes,edges,
  ThemeParams:source.ThemeParams,LayoutParams:{...defaults('LayoutParams'),gap,rank_gap:rankGap,snap:false},
  EditorParams:source.EditorParams,InteractionParams:source.InteractionParams,
  ViewportParams:defaults('ViewportParams'),metadata};
}

function planPublication(document,frame,hierarchy=null,architecture=null,readability=null) {
 const source=validate(document);
 checkFrame(frame);
 checkArchitecture(architecture);
 const bodyFrame=graphFrame(frame,Boolean(frame.editorial?.context));
 if (!source.nodes.length) fail('Publication requires at least one original node');
 const layers=source.metadata.diagramStudioLayers;
 if (Array.isArray(layers)&&layers.some(layer=>layer?.visible!==true))
  fail('Show every declared Studio layer before publication');
 const known=new Set([key(source.id),...source.nodes.map(n=>key(n.id)),...source.edges.map(e=>key(e.id))]);
 const identify=(role,...parts)=>{
  const seed='publication-'+digest([source.id,role,...parts]);
  let id=seed;
  while (known.has(key(id))) id+='p';
  known.add(key(id));
  return id;
 };
 const sourceWorld=positions(source),design=theme(source);
 const nodes=new Map(),children=new Map();
 for (const item of source.nodes) {
  const identity=key(item.id), parent=item.NodeParams.parent===null?null:key(item.NodeParams.parent);
  const {node,height}=projectedNode(item,bodyFrame,design);
  const at=sourceWorld.get(identity);
  const entry={node,title:namedNode(item),...at,members:[identity],...node.NodeParams,
   height,font:node.NodeStyleParams.font_size};
  // Keep source positions for spatial partition candidates. Nodes on the
  // generated page start from local zero before serving a new layout.
  Object.assign(entry,at);
  nodes.set(identity,entry);
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(entry);
 }
 function collect(entry) {
  entry.children=children.get(key(entry.node.id))||[];
  for(const child of entry.children) entry.members.push(...collect(child));
  return entry.members;
 }
 let roots=children.get(null);
 const flow=architecture?.kind==='dependency-flow'?dependencyStages(source):null;
 if(hierarchy?.receipt.status==='decomposed'&&!flow) {
  const entryFor=part=>{
   const node=viewCard(identify('source-component',part.id),part.label,part.members.size,frame.minimum_label+4);
   const entries=part.children.length?part.children.map(entryFor):
    [...part.members].sort((a,b)=>hierarchy.order.get(a)-hierarchy.order.get(b)).map(id=>nodes.get(id));
   return {node,title:part.label,members:[...part.members],children:entries,synthetic:true,
    width:node.NodeParams.width,height:node.NodeParams.height,font:node.NodeStyleParams.font_size,component:part.id};
  };
  roots=hierarchy.root.children.map(entryFor);
 } else for(const root of roots) collect(root);

 const overviewId=identify('overview'),plans=[], byPage=new Map(),nodeHomes=new Map(),edgeHomes=new Map();
 const splitForReadability=[];
 function addPlan(plan) {
  if(plans.length+1>=frame.max_pages) fail('Publication exceeds max_pages including the original appendix');
  plans.push(plan);
  byPage.set(plan.id,plan);
 }
 function slice(entries, related, id, title, parent, kind, component=null) {
  let owners=ownerIndex(entries);
  const rollup=new Set();
  let direct=0;
  for(const edge of related) {
   const a=owners.get(key(edge.source)),b=owners.get(key(edge.target));
   if(a===undefined||b===undefined) continue;
   if(edge.source===entries[a].node.id&&edge.target===entries[b].node.id) direct++;
   else if(a!==b) rollup.add(Math.min(a,b)+'|'+Math.max(a,b));
  }
  const nominalLoad=frameLoad(entries,direct+rollup.size,bodyFrame);
  let preview=null,underfit=false;
  // Area is a useful cheap first gate, but it misses the scale lost to long
  // routing channels and uneven rows. Reuse the actual page layout if it fits.
  if(nominalLoad<=1&&entries.length>=8&&entries.length<=32&&related.length<=46&&
     !entries.some(entry=>entry.children?.length)&&!frame.editorial&&!architecture) {
   if(readability?.retained.has(id))underfit=true;
   else if(readability?.fresh&&!readability.existing.has(id)&&!readability.workspaces.has(component)&&
           frame.max_pages-plans.length>=4) {
    const input=publicationDraft(source,id,title,entries.map(entry=>entry.node),related.map(edge=>publicationEdge(edge,frame)));
    const placed=arrangePage(input,bodyFrame,false,false,kind==='detail');
    underfit=placed.metrics.fit!==null&&placed.metrics.fit<frame.minimum_label;
    if(!underfit)preview={input,placed};
   }
  }
  if(entries.length>1&&(nominalLoad>1||underfit)) {
   if(underfit)splitForReadability.push(id);
   entries=splitEntries(entries,related,owners,bodyFrame).map(members=>{
    const memberIds=members.flatMap(entry=>entry.members), title=sectionTitle(members);
    // Anchor a display section to its first authored sibling. New siblings can
    // join that section without changing its stable page or summary identity.
    const node=viewCard(identify('section',id,members[0].node.id),title,memberIds.length,frame.minimum_label+4);
    return {node, title, members:memberIds, children:members, synthetic:true, width:node.NodeParams.width,
     height:node.NodeParams.height,font:node.NodeStyleParams.font_size};
   });
   owners=ownerIndex(entries);
  }
  const plan={id,title,parent,kind,entries,owners,related,links:[],edges:[],boundary:[],component,preview};
  addPlan(plan);
  const inside=entries.map(()=>[]);
  for(const edge of related) {
   const a=owners.get(key(edge.source)),b=owners.get(key(edge.target));
   if(a!==undefined&&a===b) inside[a].push(edge);
  }
  for(const [i,entry] of entries.entries()) {
   if(!entry.synthetic) nodeHomes.set(key(entry.node.id),id);
   if(entry.children?.length) {
    const child=identify('view',entry.node.id);
    plan.links.push({node:entry.node.id,page:child});
    const title=entry.title;
    slice(entry.children,inside[i],child,title,id,entry.children.some(item=>item.children?.length)?'subsystem':'detail',
     entry.component??null);
   }
  }
  if(kind!=='overview'&&entries.some(entry=>entry.children?.length)) plan.kind='subsystem';
 }
 if(architecture?.kind==='dependency-atlas')
  dependencyAtlas(source,hierarchy,bodyFrame,nodes,identify,addPlan,nodeHomes,edgeHomes,overviewId,architecture,design);
 else if(architecture?.kind==='dependency-catalog')
  dependencyCatalog(source,bodyFrame,nodes,identify,addPlan,nodeHomes,edgeHomes,overviewId,architecture.variant);
 else if(flow) {
  const entries=source.nodes.map(node=>nodes.get(key(node.id)));
  for(const {node} of entries)nodeHomes.set(key(node.id),overviewId);
  for(const edge of source.edges)edgeHomes.set(key(edge.id),overviewId);
  addPlan({id:overviewId,title:'Dependency flow',parent:null,kind:'overview',entries,links:[],related:[],
   edges:source.edges.map(edge=>publicationEdge(edge,frame)),stages:flow});
 } else {
 slice(roots,source.edges,overviewId,'Overview',null,'overview',hierarchy?.root.id??null);

 function commonPage(a,b) {
  const earlier=new Set();
  for(let at=a;at!==null;at=byPage.get(at).parent) earlier.add(at);
  for(let at=b;at!==null;at=byPage.get(at).parent) if(earlier.has(at)) return at;
  return overviewId;
 }
 for(const edge of source.edges) {
  const a=nodeHomes.get(key(edge.source)),b=nodeHomes.get(key(edge.target));
  if (a===b && byPage.get(a).edges.length<46) {
   byPage.get(a).edges.push(publicationEdge(edge,frame));
   edgeHomes.set(key(edge.id),a);
  } else {
   byPage.get(commonPage(a,b)).boundary.push(edge);
  }
 }
 const edgeLimit=architecture?.kind==='relationship-sheets'?(architecture.variant==='columns'?24:16):Infinity;
 for(const plan of [...plans]) {
  const batches=relationshipBatches(plan.boundary,nodes,bodyFrame,edgeLimit);
  const related=batches.map((records,i)=>{
   const id=identify('relationships',plan.id,records[0].id),title='Relationships - '+plan.title+
    (batches.length>1?' ('+(i+1)+' of '+batches.length+')':'');
   const entries=[...new Set(records.flatMap(edge=>[key(edge.source),key(edge.target)]))].map(id=>nodes.get(id));
   const links=entries.map(({node})=>({node:node.id,page:nodeHomes.get(key(node.id)),target:node.id}));
   for(const edge of records) edgeHomes.set(key(edge.id),id);
   const relation={id,title,parent:plan.id,kind:'relationships',entries,links,edges:records.map(edge=>publicationEdge(edge,frame))};
   addPlan(relation);
   return relation;
  });
  if(related.length) {
   const link=viewCard(identify('relationship-link',plan.id),'Cross-page relationships',plan.boundary.length,frame.minimum_label+3,'relationship-link');
   plan.links.push({node:link.id,page:related[0].id});
   plan.navigationCard=link;
   for(let i=0;i+1<related.length;i++) {
    const next=viewCard(identify('relationship-next',related[i].id),'More relationships',0,frame.minimum_label+2,'relationship-link');
    related[i].navigationCard=next;
    related[i].links.push({node:next.id,page:related[i+1].id});
   }
  }
 }
 }
 const index={version:1,source:source.id,
  ...(splitForReadability.length?{readabilitySplits:splitForReadability}:{}),
  ...(hierarchy?{sourceHierarchy:hierarchy.receipt}:{}),
  ...(architecture?{sourceArchitecture:clone(architecture)}:{}),
  nodes:source.nodes.map(({id})=>({id,page:nodeHomes.get(key(id))})),
  edges:source.edges.map(({id})=>({id,page:edgeHomes.get(key(id))}))};
 const splitPages=new Set(splitForReadability);
 const drafts=plans.map(plan=>{
  const display=plan.entries.map(({node})=>node);
  if(plan.navigationCard) display.push(plan.navigationCard);
  const editorial=frame.editorial
   ? publicationEditorial(plan,source.title,frame,identify,design)
   : [];
  const metadata={publication:{kind:plan.kind,parent:plan.parent,links:plan.links},
   ...(plan.component?{sourceComponent:plan.component}:{})};
  const edges=plan.kind==='relationships'?plan.edges:[...plan.edges,...summaryEdges(plan,edgeHomes,identify,frame)];
  const pageMetadata=plan.stages?{publicationRole:'dependency-flow'}:
   plan.positioned?{publicationRole:'dependency-directory'}:{};
  const draft=publicationDraft(source,plan.id,plan.title,[...display,...editorial],edges,pageMetadata);
  const lanes=plan.lanes??(architecture?.kind==='dependency-pages'&&plan.kind!=='overview'?architecture.variant:null);
  const preview=plan.preview&&equalNative(plan.preview.input,draft)?plan.preview.placed:null;
  let splitScope=false;
  if(splitPages.size)
   for(let id=plan.id;id!==null&&!splitScope;id=byPage.get(id).parent) splitScope=splitPages.has(id);
  return {draft,metadata,editorial,component:plan.component??null,lanes,stages:plan.stages??null,preview,splitScope};
 });
 return {source,index,drafts};
}

function pageContent(page) {
 // Native ports introduced by a detail layout are presentation geometry.
 // Leave edited ports and original source port definitions in the source comparison.
 const derived=new Map();
 const nodes=page.nodes.map(({id,label,NodeContentParams,ports,metadata})=>{
  if(page.metadata.publicationWorkflow===1&&ports.length) {
   const generated=ports.filter(port=>equalNative(port,workflowPort(port.side)));
   if(generated.length) {
    derived.set(key(id),new Set(generated.map(port=>port.id)));
    ports=ports.filter(port=>!derived.get(key(id)).has(port.id));
   }
  }
  return {id,label,NodeContentParams,ports,metadata};
 });
 const authoredPort=(id,port)=>derived.get(key(id))?.has(port)?null:port;
 const edges=page.edges.map(({id,source,target,label,EdgeParams,metadata})=>({id,source,target,label,
  source_port:authoredPort(source,EdgeParams.source_port),target_port:authoredPort(target,EdgeParams.target_port),
  direction:EdgeParams.direction,metadata}));
 return {nodes,edges};
}

function layoutInputs(page) {
 // Node labels and edge captions can be refreshed in place when their
 // measured footprints still fit. Other presentation inputs remain exact.
 return {...page,nodes:page.nodes.map(node=>({...node,label:'',
  metadata:{bpmn:node.metadata.bpmn??null,publicationRole:node.metadata.publicationRole??null}})),
  edges:page.edges.map(edge=>({...edge,label:'',metadata:{bpmn:edge.metadata.bpmn??null,
   source_connections:edge.metadata.source_connections??null}}))};
}

const draftFingerprint=(frame,draft,lanes)=>digest(lanes?{frame,draft,lanes}:{frame,draft});
const savedLanes=page=>dependencyLaneVariants.includes(page?.metadata?.dependencyLaneVariant)?page.metadata.dependencyLaneVariant:null;

function retainedCaptionMetrics(previous, page, frame, relationships) {
 const prior=captionReview(previous),current=captionReview(page);
 if(!prior.complete||!current.complete) return null;
 const existing=new Map(prior.problems.map(issue=>[key(issue.id),issue]));
 for(const issue of current.problems) {
  const before=existing.get(key(issue.id));
  if(!before) return null;
  for(const field of ['nodes','captions','connections']) {
   const contacts=new Set(before[field].map(key));
   if(issue[field].some(id=>!contacts.has(key(id)))) return null;
  }
 }
 const before=measure(previous,frame,relationships),after=measure(page,frame,relationships);
 const fitFloor=Math.min(before.fit??frame.minimum_label,frame.minimum_label);
 if(before.incomplete||after.incomplete||(after.fit!==null&&after.fit+.01<fitFloor)||
    after.collisions>before.collisions||after.crossings>before.crossings||after.sharedPairs>before.sharedPairs||
    after.detachedCaptions>before.detachedCaptions||after.maxCaptionGap>Math.max(12,before.maxCaptionGap)+.01)
  return null;
 return {...after,captionConflicts:current.problems.length};
}

function repairSplitCaptions(page,frame,relationships){
 const review=captionReview(page,{includeMarkers:true});
 if(!review.complete||!review.problems.length||review.count>32)return null;
 const bounds={},before=measure(page,frame,relationships,bounds);
 const width=bounds.right-bounds.left+padding,height=bounds.bottom-bounds.top+padding;
 const scale=Math.min(frame.width/width,frame.height/height);
 const frameWidth=frame.width/scale,frameHeight=frame.height/scale;
 const routeFrame={left:bounds.right-frameWidth+padding,right:bounds.left+frameWidth-padding,
  top:bounds.bottom-frameHeight+padding,bottom:bounds.top+frameHeight-padding};
 const fixedLabels=captionRouteObstacles(page).markers;
 const repair=separateCaptions(page,null,{reassociate:true,repairConflicts:true,routeFrame,fixedLabels});
 if(!repair.moved||repair.remaining||!repair.routeReviewComplete)return null;
 const metrics=retainedCaptionMetrics(page,repair.document,frame,relationships);
 if(!metrics||metrics.fit+.01<before.fit)return null;
 const after=captionReview(repair.document,{includeMarkers:true});
 const contacts=report=>report.problems.reduce((sum,issue)=>sum+issue.connections.length+issue.nodes.length+issue.captions.length,0);
 return after.complete&&contacts(after)<contacts(review)?{page:repair.document,metrics}:null;
}

// A short link can fit its text or its arrowhead alone but lack room for
// both. Open the local gap on a freshly derived relationship sheet before
// moving an entire rank. Reviewed layouts and the original appendix bypass it.
function clearRelationshipMarkers(page,frame,before){
 if(!before.coveredArrows||page.nodes.length>32||page.edges.length>64)return null;
 const review=captionReview(page,{includeMarkers:true});
 if(!review.complete)return null;
 const records=new Map(page.nodes.map(node=>[key(node.id),node]));
 const blocked=new Set(review.problems.filter(p=>p.connections.some(id=>key(id)===key(p.id))).map(p=>key(p.id)));
 let trials=0;
 for(const edge of page.edges){
  if(!blocked.has(key(edge.id))||edge.EdgeParams.waypoints.length)continue;
  const ends=[records.get(key(edge.source)),records.get(key(edge.target))];
  if(ends[0]===ends[1]||ends.some(n=>n.NodeParams.parent!==null||n.NodeParams.shape==='group'))continue;
  const [a,b]=ends.map(n=>n.NodeParams);
  const dx=b.x+b.width/2-a.x-a.width/2,dy=b.y+b.height/2-a.y-a.height/2;
  const axis=Math.abs(dx)>=Math.abs(dy)?'x':'y',sign=Math.sign(axis==='x'?dx:dy);
  for(const step of [.5,1])for(const [index,node] of ends.entries()){
   if(++trials>24)return null;
   const geometry={...node.NodeParams};
   geometry[axis]+=Math.ceil(markerClearance(edge)*step)*sign*(index?1:-1);
   if(page.nodes.some(other=>{
    if(other===node)return false;
    const q=other.NodeParams;
    return geometry.x<q.x+q.width&&geometry.x+geometry.width>q.x&&geometry.y<q.y+q.height&&geometry.y+geometry.height>q.y;
   }))continue;
   const shifted={...page,nodes:page.nodes.map(n=>n===node?{...node,NodeParams:geometry}:n)};
   const repaired=repairSplitCaptions(shifted,frame,true);
   const proposed=repaired?.page??shifted;
   const metrics=retainedCaptionMetrics(page,proposed,frame,true);
   if(metrics&&metrics.coveredArrows<before.coveredArrows&&metrics.crossingsWithFans<=before.crossingsWithFans&&
      metrics.sharedInk<=before.sharedInk+.01)return {page:proposed,metrics};
  }
 }
 return null;
}

function carryReviewedLayout(old, previousPlan, draft, frame, relationships) {
 const previousDraft=previousPlan?.draft;
 if(!previousDraft||old.metadata.publicationLayout!==draftFingerprint(frame,previousDraft,previousPlan.lanes)||
    !equal(pageContent(old),pageContent(previousDraft))||
    !equal(layoutInputs(previousDraft),layoutInputs(draft))) return null;
 const nodes=old.nodes.map((node,i)=>({...node,label:draft.nodes[i].label,metadata:draft.nodes[i].metadata}));
 const changed=nodes.filter((node,i)=>node.label!==old.nodes[i].label);
 if(changed.some(node=>node.NodeStyleParams.label_angle||bpmnExternalLabel(node))) return null;
 const edges=old.edges.map((edge,i)=>({...edge,label:draft.edges[i].label,metadata:draft.edges[i].metadata}));
 const result={...old,nodes,edges};
 if(changed.length) {
  const ids=changed.map(node=>node.id),selected=new Set(ids.map(key));
  let before,after;
  try {
   before=fitPublicationLabels(old,ids);
   after=fitPublicationLabels(result,ids);
  } catch(error) {
   if(/^DIAGRAMENGINE: Invalid NodeParams\.(?:width|height)$/.test(error.message)) return null;
   throw error;
  }
  for(const [i,node] of after.nodes.entries()) {
   if(!selected.has(key(node.id))) continue;
   if(['width','height'].some(field=>node.NodeParams[field]>before.nodes[i].NodeParams[field])) return null;
  }
 }
 if(edges.some((edge,i)=>edge.label!==old.edges[i].label)) {
  const metrics=retainedCaptionMetrics(old,result,frame,relationships);
  return metrics?{page:result,metrics}:null;
 }
 return {page:result};
}

const reviewedPaint={
 nodes:{params:'NodeStyleParams',groups:[
  ['fill','color','fill_end','fill_middle','fill_middle_position','fill_angle','fill_opacity',
   'fill_end_opacity','fill_kind','fill_stops','pattern_path','pattern_size','pattern_color','pattern_opacity'],
  ['border_color','stroke_end'],
 ]},
 edges:{params:'EdgeStyleParams',groups:[['color','stroke_end','label_color']]},
};

function paintSubject(record,kind) {
 if(kind==='nodes') return [record.NodeParams.shape,record.NodeContentParams.kind,record.metadata.publicationRole??null];
 const {source_port,target_port,direction}=record.EdgeParams;
 return [record.source,record.target,source_port,target_port,direction,record.metadata.source_connections??null];
}

// Replay explicit paint edits against the same drawn subjects after the new
// layout is established. Generator-owned dimensions, text and paths stay fresh.
function carryReviewedPaint(old, previousPlan, draft, result, frame) {
 const previousDraft=previousPlan?.draft;
 if(!previousDraft||old.metadata.publicationLayout!==draftFingerprint(frame,previousDraft,previousPlan.lanes)||
    !equal(pageContent(old),pageContent(previousDraft))) return null;
 const retained=[],sourceOverlaps=[];
 for(const [kind,{params,groups}] of Object.entries(reviewedPaint)) {
  const recordIndex=page=>new Map(page[kind].map(record=>[key(record.id),record]));
  const baseline=recordIndex(previousDraft),reviewed=recordIndex(old),fresh=recordIndex(draft);
  for(const record of result[kind]) {
   const id=key(record.id),before=baseline.get(id),edited=reviewed.get(id),incoming=fresh.get(id);
   if(!before||!edited||!incoming) continue;
   const identity=paintSubject(before,kind);
   if(!equal(identity,paintSubject(edited,kind))||!equal(identity,paintSubject(incoming,kind))) continue;
   const applied=[],blocked=[];
   for(const fields of groups) {
    const changed=fields.filter(field=>!equal(before[params][field],edited[params][field]));
    if(!changed.length) continue;
    if(fields.some(field=>!equal(before[params][field],incoming[params][field]))) {
     if(fields.some(field=>!equal(edited[params][field],incoming[params][field]))) blocked.push(...changed);
     continue;
    }
    for(const field of changed) record[params][field]=clone(edited[params][field]);
    applied.push(...changed);
   }
   if(applied.length) retained.push({kind,id:record.id,fields:applied});
   if(blocked.length) sourceOverlaps.push({kind,id:record.id,fields:blocked});
  }
 }
 return retained.length||sourceOverlaps.length?{page:draft.id,retained,sourceOverlaps}:null;
}

function publicationAppearance(page) {
 return digest({theme:page.ThemeParams,layout:page.LayoutParams,
  styles:page.nodes.map(node=>[node.NodeParams,node.NodeStyleParams]),
  paths:page.edges.map(edge=>[edge.EdgeParams,edge.EdgeStyleParams])});
}

export function composePublication(document, frame, previous=null, hierarchy=null, workspaces=new Map(),architecture=null) {
 const prior=new Map();
 const readability={fresh:true,retained:new Set(),existing:new Set(),workspaces};
 let oldInputs=null,oldSource=null,oldHierarchy=null,oldArchitecture=null;
 if(previous!==null) {
  const header=previous?.pages?.[0]?.metadata?.publicationIndex;
  if(previous?.format!=='DiagramEngineDocument'||header?.version!==1||key(header.source)!==key(document?.id))
   fail('Reuse requires a publication of the same original diagram');
  for(const page of previous.pages) prior.set(key(page.id),page);
  if(equal(frame,header.frame)) {
   oldSource=prior.get(key(header.source));
   oldHierarchy=header.sourceHierarchy??null;
   oldArchitecture=header.sourceArchitecture??null;
   for(const page of previous.pages) readability.existing.add(page.id);
   if(Array.isArray(header.readabilitySplits))
    for(const id of header.readabilitySplits) readability.retained.add(id);
  }
 }
 let planned;
 try { planned=planPublication(document,frame,hierarchy,architecture,readability); }
 catch(error) {
  // Readability subdivision is optional when the caller's page limit is
  // already committed to required views. Preserve the established topology.
  if(!/^DIAGRAMENGINE: Publication exceeds max_pages including the original appendix$/.test(error.message)) throw error;
  planned=planPublication(document,frame,hierarchy,architecture,{...readability,fresh:false});
 }
 const {source,index,drafts}=planned;
 const previousDraft=draft=>{
  if(!oldSource) return null;
  // Reconstruct the original projection before positioning. This also
  // works for existing saved books with only their original layout digest.
  if(oldInputs===null) {
   try {
    const historical=oldHierarchy?verifySourceHierarchy(oldSource,oldHierarchy,true):null;
    oldInputs=new Map(planPublication(oldSource,frame,historical,oldArchitecture,{...readability,fresh:false})
     .drafts.map(plan=>[key(plan.draft.id),plan]));
   } catch(error) {
    if(!/^DIAGRAMENGINE: (Publication exceeds max_pages|Show every declared Studio layer|Source hierarchy does not match)/.test(error.message)) throw error;
    oldInputs=new Map();
   }
  }
  return oldInputs.get(key(draft.id));
 };
 const reused=[],retainedLayouts=[],rebuiltLayouts=[],paintReview=[],workspaceReview=[];
 const pages=drafts.map(({draft,metadata,editorial,component,lanes,stages,preview,splitScope})=>{
  const fingerprint=draftFingerprint(frame,draft,lanes),old=prior.get(key(draft.id));
  const relationships=metadata.publication.kind==='relationships';
  const unchanged=old?.metadata.publicationLayout===fingerprint && equal(pageContent(old),pageContent(draft));
  let result,metrics,laneVariant=null;
  const reviewed=workspaces.get(component);
  if(reviewed) {
   const arranged=arrangeEditorialPage(draft,frame,relationships,editorial,reviewed);
   ({page:result,metrics}=arranged);
   workspaceReview.push({component,page:draft.id,placement:arranged.workspacePlacement});
  } else if (unchanged) {
   result=old;
   laneVariant=savedLanes(old);
   const priorMetrics=old.metadata.publicationMetrics;
   metrics=Number.isFinite(priorMetrics?.sharedInk)&&(!relationships||Number.isFinite(priorMetrics.crossingsWithFans))&&
    old.metadata.publicationAppearance===publicationAppearance(old)?priorMetrics:null;
   metrics??=measure(old,frame,relationships);
   if(equalNative(old.metadata.publication,metadata.publication)) reused.push(draft.id);
  } else {
   const oldDraft=old&&previousDraft(draft);
   const carried=old&&oldDraft?.lanes===lanes&&carryReviewedLayout(old,oldDraft,draft,frame,relationships);
   if(carried) {
    retainedLayouts.push(draft.id);
    laneVariant=savedLanes(old);
    result=carried.page;
    metrics=carried.metrics??measure(result,frame,relationships);
   } else {
    if(old) rebuiltLayouts.push(draft.id);
    const tryWorkflow=metadata.publication.kind==='detail';
    ({page:result,metrics,laneVariant}=preview??arrangeEditorialPage(draft,frame,relationships,editorial,null,
     lanes??savedLanes(old),stages,tryWorkflow));
    if(!old&&(splitScope||relationships)&&result.edges.some(edge=>edge.label)){
     const repair=repairSplitCaptions(result,frame,relationships);
     if(repair)({page:result,metrics}=repair);
     if(relationships){
      const cleared=clearRelationshipMarkers(result,frame,metrics);
      if(cleared)({page:result,metrics}=cleared);
     }
    }
    const paint=old&&carryReviewedPaint(old,oldDraft,draft,result,frame);
    if(paint) paintReview.push(paint);
   }
  }
  const {dependencyLaneVariant,...retained}=result.metadata;
  return validate({...result,metadata:{...retained,...metadata,...(laneVariant?{dependencyLaneVariant:laneVariant}:{}),publicationLayout:fingerprint,
   publicationAppearance:publicationAppearance(result),publicationMetrics:metrics}});
 });
 if(workspaceReview.length!==workspaces.size) fail('Reviewed source leaf has no matching publication page');
 const belowMinimum=[];
 for(const {id,metadata} of pages){
  const fitted=metadata.publicationMetrics.fit;
  if(fitted!==null&&fitted<frame.minimum_label)belowMinimum.push({page:id,fitted,minimum:frame.minimum_label});
 }
 pages[0].metadata.publicationIndex={...index,reusedPages:reused,frame:clone(frame),
  ...(belowMinimum.length?{belowMinimum}:{}),
  ...(retainedLayouts.length?{retainedLayouts}:{}),...(rebuiltLayouts.length?{rebuiltLayouts}:{}),
  ...(paintReview.length?{paintReview}:{}),...(workspaceReview.length?{workspaceReview}:{})};
 return {format:'DiagramEngineDocument',version:1,title:source.title,pages:[...pages,source]};
}

export function composeSourcePublication(document,plan,frame,previous=null,workspaces=[]) {
 const source=validate(document),hierarchy=verifySourceHierarchy(source,plan);
 const reviewed=reviewedSourceWorkspaces(source,hierarchy,workspaces);
 return composePublication(source,frame??previous?.pages?.[0]?.metadata?.publicationIndex?.frame,
  previous,hierarchy,reviewed);
}

export function composeSourceArchitecture(document,plan,frame,previous,architecture) {
 const source=validate(document),hierarchy=plan===null?null:verifySourceHierarchy(source,plan);
 return composePublication(source,frame,previous,hierarchy,new Map(),checkArchitecture(architecture));
}

export function recomposeDependencyPages(publication,ids,variant) {
 const index=publication?.pages?.[0]?.metadata?.publicationIndex;
 if(publication?.format!=='DiagramEngineDocument'||index?.version!==1||
    !Array.isArray(ids)||!ids.length||!['lanes','columns'].includes(variant))
  fail('Recomposition requires a native indexed publication and explicit dependency pages');
 const frame=checkFrame(index.frame),selected=new Set(ids.map(key)),changed=[];
 const pages=publication.pages.map((value,i)=>{
  if(i===publication.pages.length-1||!selected.has(key(value.id)))return value;
  const page=validate(value);
  if(!page.EditorParams.editable)return page;
  const editorial=frame.editorial?page.nodes.filter(node=>['editorial-heading','editorial-context'].includes(node.metadata.publicationRole)):[];
  const graph=editorial.length?{...page,nodes:page.nodes.slice(0,-editorial.length)}:page;
  const space=editorial.length?graphFrame(frame,editorial.length===2):frame;
  const next=arrangeDependencyLanes(graph,space,{variant});
  if(!next)return page;
  const relationships=value.metadata.publication.kind==='relationships';
  let result=next,metrics=measure(next,frame,relationships);
  if(editorial.length) {
   const arranged=arrangeEditorialPage(page,frame,relationships,editorial,null,variant);
   ({page:result,metrics}=arranged);
  }
  if(publicationAppearance(result)===publicationAppearance(page))return page;
  changed.push(page.id);
  return validate({...result,metadata:{...page.metadata,
   publicationAppearance:publicationAppearance(result),publicationMetrics:metrics,dependencyLaneVariant:variant}});
 });
 return {publication:{...publication,pages},changed};
}

function briefingClearance(page,frame,measurements) {
 const {captions,splitNodes}=measurements??{};
 if(!Array.isArray(captions)||captions.length>64||!Array.isArray(splitNodes)||splitNodes.length>32||
    splitNodes.some(id=>typeof id!=='string'&&!Number.isSafeInteger(id))||
    captions.some(plate=>!plate||!Number.isFinite(plate.width)||plate.width<=0||plate.width>240||
     !Number.isFinite(plate.height)||plate.height<=0||plate.height>4096))
  fail('Use measured opening-page caption and label evidence');
 const split=new Set(splitNodes.map(key));
 const nodes=page.nodes.map(node=>{
  if(!split.has(key(node.id)))return node;
  const {font_size:size,font_weight:weight}=node.NodeStyleParams;
  const longest=Math.max(...node.label.split(/\s+/u).map(word=>estimatedCompartmentWidth(word,size,weight)));
  const width=Math.max(node.NodeParams.width,Math.min(Math.floor(frame.width*.5),Math.ceil(longest+24)));
  return {...node,NodeParams:{...node.NodeParams,width}};
 });
 const spacing=Math.max(0,...captions.map(plate=>Math.ceil(plate.width+24)));
 const vertical=Math.max(0,...captions.map(plate=>Math.ceil(plate.height+24)));
 const LayoutParams={...page.LayoutParams,gap:Math.max(page.LayoutParams.gap,spacing),
  rank_gap:Math.max(page.LayoutParams.rank_gap,spacing,Math.min(180,vertical))};
 const draft={...page,nodes,LayoutParams};
 const editorial=frame.editorial?nodes.filter(node=>['editorial-heading','editorial-context'].includes(node.metadata.publicationRole)):[];
 return editorial.length?arrangeEditorialPage(draft,frame,false,editorial).page:arrangePage(draft,frame,false,true).page;
}

export function refineSourceDeliveryPage(document,frame,{kind='captions',ids=null,measurements=null}={}) {
 const page=validate(document),role=page.metadata.publication?.kind;
 if(!['overview','subsystem','detail','relationships'].includes(role)||typeof page.metadata.publicationLayout!=='string')
  fail('Refinement requires a derived source publication page');
 checkFrame(frame);
 if(!['captions','typography','opening-clearance'].includes(kind)) fail('Choose a supported publication refinement');
 const unchanged=reason=>({page,changedIds:[],reason});
 if(!page.EditorParams.editable) return unchanged('The page is read-only');
 const layers=layerView(page),relationships=role==='relationships';
 let next,changedIds;
 if(kind==='captions'){
  const eligible=page.edges.filter(edge=>edge.label&&layers?.edges.get(key(edge.id))?.editable!==false);
  const intended=ids===null?eligible.map(edge=>edge.id):ids;
  if(!Array.isArray(intended)||intended.length>48) return unchanged('Caption trial exceeds its scope');
  const byId=new Set(eligible.map(edge=>key(edge.id)));
  const selected=intended.filter(id=>byId.has(key(id)));
  if(!selected.length) return unchanged('There are no eligible connection captions');
  const result=separateEditableCaptions(page,selected,{attachToRoute:true,measurements:measurements?.captions??null,
   viewBox:measurements?.viewBox??null});
  next=result.document;
  changedIds=page.edges.filter((edge,i)=>{
   const before=edge.EdgeParams,after=next.edges[i].EdgeParams;
   return before.label_offset_x!==after.label_offset_x||before.label_offset_y!==after.label_offset_y;
  }).map(edge=>edge.id);
 }else if(kind==='opening-clearance'){
  if(role!=='overview'||page.nodes.length>32||page.edges.length>64||layers||
     page.metadata.dependencyLaneVariant||page.metadata.publicationRole==='dependency-directory')
   return unchanged('Opening-page spacing trial exceeds its scope or the page has protected placement');
  next=briefingClearance(page,frame,measurements);
  changedIds=[...next.nodes.filter((node,i)=>!equalNative(node.NodeParams,page.nodes[i].NodeParams)).map(node=>node.id),
   ...next.edges.filter((edge,i)=>!equalNative(edge.EdgeParams,page.edges[i].EdgeParams)).map(edge=>edge.id)];
 }else{
  if(page.nodes.length>32||page.edges.length>64||layers)
   return unchanged('Typography trial exceeds its scope or the page has protected layers');
  const enlarge=style=>({...style,font_size:Math.max(style.font_size,Math.min(42,Math.ceil(style.font_size*1.15)))});
  const nodes=page.nodes.map(node=>node.label?{...node,NodeStyleParams:enlarge(node.NodeStyleParams)}:node);
  const edges=page.edges.map(edge=>edge.label?{...edge,EdgeStyleParams:enlarge(edge.EdgeStyleParams)}:edge);
  changedIds=[...nodes.filter((node,i)=>node.NodeStyleParams.font_size!==page.nodes[i].NodeStyleParams.font_size).map(node=>node.id),
   ...edges.filter((edge,i)=>edge.EdgeStyleParams.font_size!==page.edges[i].EdgeStyleParams.font_size).map(edge=>edge.id)];
  if(!changedIds.length) return unchanged('There are no labels within the typography trial range');
  const draft={...page,nodes,edges};
  const editorial=frame.editorial?nodes.filter(node=>['editorial-heading','editorial-context'].includes(node.metadata.publicationRole)):[];
  try{
   next=editorial.length?arrangeEditorialPage(draft,frame,relationships,editorial).page:
    arrangePage(draft,frame,relationships,true).page;
  }catch(error){
   if(!/^DIAGRAMENGINE: Invalid NodeParams\.(?:width|height)$/.test(error.message)) throw error;
   return unchanged('Larger labels exceed the frame geometry limits');
  }
 }
 if(!changedIds.length) return unchanged('There is no eligible placement improvement');
 const metadata={...next.metadata,publicationAppearance:publicationAppearance(next),
  publicationMetrics:measure(next,frame,relationships)};
 return {page:validate({...next,metadata}),changedIds,reason:null};
}

function previousSource(appendix,receipt) {
 if(receipt===undefined) return appendix;
 const invalid=()=>fail('Publication source receipt does not match the saved appendix');
 if(receipt?.version!==1||typeof receipt.restore!=='string'||typeof receipt.sha256!=='string'||
    !/^[a-f0-9]{64}$/.test(receipt.sha256))
  invalid();
 let base;
 try {
  const operations=parseData(receipt.restore);
  if(Array.isArray(operations)&&operations.length) base=applyOperations(appendix,operations);
 } catch { invalid(); }
 if(!base||nativeFingerprint(base)!==receipt.sha256) invalid();
 return base;
}

const reportFields=['status','sourceChanges','reviewedChanges','changedPages','removedPages','conflict'];
const reportOf=value=>Object.fromEntries(
 [...reportFields,...(Object.hasOwn(value,'conflicts')?['conflicts']:[])].map(field=>[field,value[field]]),
);
const resultFingerprint=(previousSha256,report,publication)=>nativeFingerprint({previousSha256,...report,publication});

function bindReview(previous,proposal) {
 const previousSha256=nativeFingerprint(previous);
 const reviewReceipt={version:1,previousSha256,
  resultSha256:resultFingerprint(previousSha256,reportOf(proposal),proposal.publication)};
 return {...proposal,reviewReceipt};
}

export function verifyPublicationReview(previous,proposal) {
 if(previous?.format!=='DiagramEngineDocument'||previous.pages?.[0]?.metadata?.publicationIndex?.version!==1)
  fail('Review needs an indexed multi-scale publication');
 if(!proposal||!['ready','conflict'].includes(proposal.status)||
    !reportFields.slice(1,5).every(field=>Array.isArray(proposal[field]))||
    !Object.hasOwn(proposal,'conflict')||!Object.hasOwn(proposal,'publication'))
  fail('Use a result from RefreshPublication');
 const receipt=proposal.reviewReceipt;
 if(receipt?.version!==1||
    ![receipt.previousSha256,receipt.resultSha256].every(digest=>typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)))
  fail('Use a refresh result with a current publication review receipt');
 if(nativeFingerprint(previous)!==receipt.previousSha256)
  fail('Publication review receipt does not match the previous book');
 const report=reportOf(proposal);
 if(resultFingerprint(receipt.previousSha256,report,proposal.publication)!==receipt.resultSha256)
  fail('Publication review receipt does not match the proposed result');
 if(Object.hasOwn(report,'conflicts')&&(!Array.isArray(report.conflicts)||report.conflicts.length<2||
    report.conflicts.length>32||!equal(report.conflicts[0],report.conflict)))
  fail('Publication review has an invalid conflict list');
 const pages=(report.status==='ready'?proposal.publication:previous).pages;
 const titles=new Map(previous.pages.map(page=>[key(page.id),page.title]));
 return {...report,
  newPages:pages.filter(page=>!titles.has(key(page.id))).map(page=>page.id),
  removedPageTitles:report.removedPages.map(id=>({id,title:titles.get(key(id))}))};
}

export function finalizePublicationReview(previous,proposal,selected) {
 verifyPublicationReview(previous,proposal);
 const refuse=()=>fail('Rendered refinement changed the reviewed publication structure or protected pages');
 if(proposal.status!=='ready'||!Array.isArray(selected?.pages)) refuse();
 const {pages:before,...prior}=proposal.publication,{pages:after,...incoming}=selected;
 if(!equal(prior,incoming)||before.length!==after.length) refuse();
 const saved=new Set(previous.pages.map(page=>key(page.id)));
 const approved={
  document:{LayoutParams:['algorithm','columns','direction'],metadata:['publicationAppearance','publicationMetrics']},
  nodes:{NodeParams:['x','y','width','height'],NodeStyleParams:['font_size']},
  edges:{EdgeParams:['label_offset_x','label_offset_y'],EdgeStyleParams:['font_size']},
 };
 for(const [i,page] of before.entries()){
  const refined=after[i];
  if(equal(page,refined)) continue;
  if(!Object.is(page.id,refined?.id)||i===before.length-1||saved.has(key(page.id))) refuse();
  const present=makeOperations(page,refined).every(({kind,path})=>
   path.length>=2&&Object.hasOwn(approved,kind)&&Object.hasOwn(approved[kind],path[0])&&
   approved[kind][path[0]].includes(path[1]));
  if(!present) refuse();
 }
 return bindReview(previous,{...reportOf(proposal),publication:selected}).reviewReceipt;
}

export function refreshPublication(previous,incoming,reviewed,frame,decisions) {
 const index=previous?.pages?.[0]?.metadata?.publicationIndex;
 if(previous?.format!=='DiagramEngineDocument'||index?.version!==1) fail('Supply a native multi-scale publication');
 const original=previous.pages.find(page=>key(page.id)===key(index.source));
 if(!original) fail('Publication is missing its original diagram');
 const base=previousSource(original,index.sourceReceipt);
 incoming=validate(incoming);
 reviewed=reviewed==null?null:validate(reviewed);
 const choiceInputs=()=>({previous:nativeFingerprint(previous),incoming:nativeFingerprint(incoming),
  reviewed:reviewed===null?null:nativeFingerprint(reviewed)});
 if(decisions&&!Array.isArray(decisions)){
  if(Object.keys(decisions).length!==4||decisions.format!=='DiagramEnginePublicationChoices'||
     decisions.version!==1||!Array.isArray(decisions.decisions))
   fail('Supply a valid publication choice file or a list of native decisions');
  if(!equalNative(decisions.inputs,choiceInputs()))
   fail('Publication choice file belongs to a different source or review. Run without decisions to review this revision.');
  decisions=decisions.decisions;
 }
 const proposed=reconcileRevisions(base,reviewed??original,incoming,decisions,true);
 const sourceChanges=compareRevisions(base,incoming);
 if(proposed.status==='conflict')
  return {...bindReview(previous,{status:'conflict',publication:null,sourceChanges,reviewedChanges:[],
   changedPages:[],removedPages:[],conflict:proposed.conflict,
   ...(proposed.conflicts?{conflicts:proposed.conflicts}:{})}),choiceInputs:choiceInputs()};
 const selectedFrame=frame??index.frame;
 const plan=index.sourceHierarchy?decomposeSource(proposed.document,index.sourceHierarchy.options):null;
 const ordinary=()=>plan?composeSourcePublication(proposed.document,plan,selectedFrame,previous):
  composePublication(proposed.document,selectedFrame,previous);
 let publication;
 if(index.sourceArchitecture){
  try{
   publication=composeSourceArchitecture(proposed.document,plan,selectedFrame,previous,index.sourceArchitecture);
  }catch(error){
   if(!/^DIAGRAMENGINE: (Dependency (atlas|catalog|flow) requires |Publication exceeds max_pages including the original appendix$)/
    .test(error.message))throw error;
   // A changed source or frame can exceed the accepted architecture's scope.
   // Retain compatible views through the ordinary publisher and review the new book.
   publication=ordinary();
   const page=publication.pages[0],publicationIndex=page.metadata.publicationIndex;
   const architectureReview={status:'needs-review',previous:clone(index.sourceArchitecture),
    reason:error.message.replace(/^DIAGRAMENGINE: /,'')};
   publication.pages[0]=validate({...page,metadata:{...page.metadata,
    publicationIndex:{...publicationIndex,architectureReview}}});
  }
 }else publication=ordinary();
 const overview=publication.pages[0],publicationIndex=overview.metadata.publicationIndex;
 if(proposed.changes.length) {
  const restore=makeOperations(proposed.document,incoming);
  const sourceReceipt={version:1,sha256:nativeFingerprint(incoming),restore:stringifyData(restore)};
  publication.pages[0]=validate({...overview,metadata:{...overview.metadata,publicationIndex:{...publicationIndex,sourceReceipt}}});
 }
 const reused=new Set(publicationIndex.reusedPages);
 const changedPages=publication.pages.filter(page=>!reused.has(page.id)&&
  !(key(page.id)===key(original.id)&&equal(original,page))).map(page=>page.id);
 const active=new Set(publication.pages.map(page=>key(page.id)));
 const removedPages=previous.pages.filter(page=>!active.has(key(page.id))).map(page=>page.id);
 return bindReview(previous,{status:'ready',publication,sourceChanges,reviewedChanges:proposed.changes,
  changedPages,removedPages,conflict:null});
}
