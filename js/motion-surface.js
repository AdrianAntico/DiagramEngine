import {edgePath, edgePorts, edgeSVGCaption, key, nodeSVGLabel, portPoint, positions, projectRouteContext,
 routeContext, stencilPaths, svg, theme} from './model';
import {affineBounds,boxAffine,composeAffine,identityAffine} from './affine';

const ns='http://www.w3.org/2000/svg';
const moving=new Set(['x','y','width','height','rotation','scale','vertices','visible','opacity']);

function endpoint(value,shape) {
 const [a,b,c,d,x,y]=shape.matrix;
 const vector=value.position==='left'?[-1,0]:value.position==='right'?[1,0]:value.position==='top'?[0,-1]:[0,1];
 const u=a*vector[0]+c*vector[1],v=b*vector[0]+d*vector[1];
 return {x:x+a*value.x+c*value.y,y:y+b*value.x+d*value.y,
  position:Math.abs(u)>Math.abs(v)?u<0?'left':'right':v<0?'top':'bottom'};
}

function centered(shape,node) {
 const {width,height}=node.NodeParams;
 return endpoint({x:width/2,y:height/2,position:'right'},shape);
}

function ellipsePort(shape,node,worldVector) {
 const [a,b,c,d]=shape.matrix,{width,height}=node.NodeParams;
 const determinant=a*d-b*c;
 const dx=(d*worldVector.x-c*worldVector.y)/determinant;
 const dy=(a*worldVector.y-b*worldVector.x)/determinant;
 const distance=Math.hypot(dx/(width/2),dy/(height/2));
 if(!distance)return null;
 return endpoint({x:width/2+dx/distance,y:height/2+dy/distance,
  position:Math.abs(dx)>Math.abs(dy)?dx<0?'left':'right':dy<0?'top':'bottom'},shape);
}

function attribute(element,name,value) {
 const text=String(value);
 if(element.getAttribute(name)!==text)element.setAttribute(name,text);
}

function visibility(element,shown,alpha) {
 element.toggleAttribute('data-motion-hidden',!shown);
 if(shown){
  if(element.hasAttribute('display'))element.removeAttribute('display');
 }else attribute(element,'display','none');
 attribute(element,'opacity',alpha);
}

function edgeCaption(root,path,record,design) {
 let caption=root.get('data-edge-label-id').get(key(record.id));
 if(!caption){
  caption=document.createElementNS(ns,'g');
  caption.setAttribute('data-edge-label-id',JSON.stringify(record.id));
  const plate=document.createElementNS(ns,'rect'),label=document.createElementNS(ns,'text');
  plate.setAttribute('rx',5);
  plate.setAttribute('fill',design.node);
  plate.setAttribute('stroke',design.grid);
  label.setAttribute('text-anchor','middle');
  label.setAttribute('font-size',record.EdgeStyleParams.font_size);
  label.setAttribute('font-family',record.EdgeStyleParams.font_family||design.font);
  label.setAttribute('fill',record.EdgeStyleParams.label_color||record.EdgeStyleParams.color||design.accent);
  const midpoint=path.getPointAtLength(path.getTotalLength()/2);
  plate.setAttribute('x',midpoint.x+record.EdgeParams.label_offset_x);
  plate.setAttribute('y',midpoint.y+record.EdgeParams.label_offset_y);
  caption.append(plate,label);
  path.after(caption);
 }
 const plate=caption.querySelector('rect'),label=caption.querySelector('text');
 const x=Number(plate.getAttribute('x'))+Number(plate.getAttribute('width'))/2;
 const y=Number(plate.getAttribute('y'))+Number(plate.getAttribute('height'))/2;
 return {caption,plate,label,x,y,contents:record.label,
  font:record.EdgeStyleParams.font_family||design.font};
}

function setLabelLines(label,contents,lines,x,y,step) {
 attribute(label,'x',x);
 attribute(label,'y',y);
 attribute(label,'aria-label',contents);
 const spans=lines.map((line,i)=>{
  const span=document.createElementNS(ns,'tspan');
  span.setAttribute('x',x);
  span.setAttribute('y',y+i*step);
  span.textContent=line;
  return span;
 });
 label.replaceChildren(...spans);
}

function changeRecords(receipt) {
 const changes={node:new Map(),edge:new Map()};
 for(const {kind,target,property,value,label} of receipt.changes){
  const group=changes[kind],id=key(target);
  if(!group.has(id))group.set(id,{});
  group.get(id)[property==='value'?'label':property]=property==='value'?label:value;
 }
 return changes;
}

export function prepareMotionSurface(container,source,plan) {
 const nodes=new Map(source.nodes.map(record=>[key(record.id),record])),world=positions(source);
 const children=new Map();
 for(const record of nodes.values()){
  if(record.NodeParams.parent===null)continue;
  const parent=key(record.NodeParams.parent);
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(key(record.id));
 }
 const changed=new Set(plan.tracks.filter(track=>track.kind==='node').map(track=>key(track.target)));
 const spatial=new Set(plan.tracks.filter(track=>track.kind==='node'&&moving.has(track.property)).map(track=>key(track.target)));
 for(const id of spatial)for(const child of children.get(id)??[])spatial.add(child);
 const waypointTracks=new Set(plan.tracks.filter(track=>track.kind==='edge'&&track.property==='waypoints')
  .map(track=>key(track.target)));
 const automaticallyRouted=new Set(spatial.size?source.edges.filter(edge=>edge.EdgeParams.routing==='orthogonal'&&
  !edge.EdgeParams.waypoints.length&&!waypointTracks.has(key(edge.id))).map(edge=>key(edge.id)):[]);
 const authoredRouting=automaticallyRouted.size?routeContext(source):null;
 const template=document.createElement('template');
 template.innerHTML=svg(source,false,authoredRouting);
 const picture=template.content.firstElementChild;
 container.replaceChildren(picture);
 picture.removeAttribute('width');
 picture.removeAttribute('height');
 const staticViewBox=picture.getAttribute('viewBox');
 const elements=new Map(['data-node-id','data-edge-id','data-edge-label-id'].map(attribute=>[
  attribute,new Map([...picture.querySelectorAll('['+attribute+']')].map(element=>[
   key(JSON.parse(element.getAttribute(attribute))),element]))]));
 const nodeEdits=new Map([...new Set([...changed,...spatial])].map(id=>{
  const element=elements.get('data-node-id').get(id),record=nodes.get(id);
  const portElements=record.ports.length?[...element.children].slice(-2*record.ports.length):[];
  return [id,{element,record,
   shape:element.querySelector('path[fill],rect[fill],ellipse[fill],polygon[fill]'),
   label:element.querySelector(':scope > text'),contents:record.label,portElements}];
 }));
 const edgeTracks=new Set(plan.tracks.filter(track=>track.kind==='edge').map(track=>key(track.target)));
 const textContext=plan.tracks.some(track=>track.property==='label'||track.property==='value')?
  document.createElement('canvas').getContext('2d'):undefined;
 const design=theme(source);
 const edgeEdits=source.edges.filter(edge=>spatial.has(key(edge.source))||spatial.has(key(edge.target))||
  edgeTracks.has(key(edge.id))||automaticallyRouted.has(key(edge.id))).map(record=>{
  const id=key(record.id),path=elements.get('data-edge-id').get(id);
  const markerId=(path.getAttribute('marker-end')??'').slice(5,-1);
  const marker=markerId?picture.querySelector('#'+markerId)?.firstElementChild:null;
  const wantsLabel=record.label||plan.tracks.some(track=>track.kind==='edge'&&key(track.target)===id&&
   (track.property==='label'||track.property==='value'));
  return {id,record,path,marker,automatic:automaticallyRouted.has(id),
   caption:wantsLabel?edgeCaption(elements,path,record,design):null};
 });
 const render=receipt=>{
  const changes=changeRecords(receipt),geometry=new Map();
  function pose(id){
   if(geometry.has(id))return geometry.get(id);
   const record=nodes.get(id),props=changes.node.get(id)??{};
   let result;
   if(spatial.has(id)){
    const parent=record.NodeParams.parent;
    const above=parent===null?{rigid:identityAffine,visible:true,opacity:1}:pose(key(parent));
    const local=boxAffine(record.NodeParams,props),rigid=composeAffine(above.rigid,local.rigid);
    result={rigid,matrix:composeAffine(rigid,local.ratio),visible:above.visible&&(props.visible??true),
     opacity:above.opacity*(props.opacity??record.NodeStyleParams.opacity)};
   }else{
    const {x,y}=world.get(id);
    const rigid=[1,0,0,1,x,y];
    result={rigid,matrix:rigid,visible:true,opacity:record.NodeStyleParams.opacity};
   }
   geometry.set(id,result);
   return result;
  }
  const routing=authoredRouting?projectRouteContext(authoredRouting,Array.from(spatial,id=>{
   const {width,height}=nodes.get(id).NodeParams,position=pose(id),matrix=position.matrix;
   const bounds=affineBounds(matrix,{x:0,y:0,right:width,bottom:height});
   const header=authoredRouting.headers.get(id);
   const head=header?affineBounds(matrix,{x:header.x-header.originX,y:header.y-header.originY,
    right:header.right-header.originX,bottom:header.bottom-header.originY}):undefined;
   return [id,{bounds,head,occupied:position.visible&&position.opacity>0}];
  })):null;
  for(const [id,entry] of nodeEdits){
   const {element,record,shape,label,portElements}=entry;
   const props=changes.node.get(id)??{},position=pose(id),g=record.NodeParams;
   if(spatial.has(id)){
    attribute(element,'transform','matrix('+position.matrix.join(' ')+')');
    visibility(element,position.visible,position.opacity);
   }
   if(shape&&props.fill!==undefined)attribute(shape,'fill',props.fill);
   if(shape&&props.stroke!==undefined)attribute(shape,'stroke',props.stroke);
   if(props.vertices!==undefined){
    const geometry={...g,vertices:props.vertices};
    const outline=stencilPaths(geometry,record.NodeStyleParams.border_width/2);
    if(shape&&outline?.body)attribute(shape,'d',outline.body);
    for(const [i,port] of record.ports.entries()){
     const at=portPoint(geometry,port.side,port.offset),[dot,text]=portElements.slice(i*2,i*2+2);
     attribute(dot,'cx',at.x);
     attribute(dot,'cy',at.y);
     attribute(text,'x',at.x+(port.side==='right'?-7:7));
     attribute(text,'y',at.y-5);
    }
   }
   if(props.label!==undefined&&props.label!==entry.contents){
    const node={...record,label:props.label},s=node.NodeStyleParams;
    const {lines,x,y,step}=nodeSVGLabel(node,s.font_family||design.font,textContext);
    setLabelLines(label,props.label,lines,x,y,step);
    entry.contents=props.label;
   }
  }
  for(const {id,record,path,marker,automatic,caption} of edgeEdits){
   const props=changes.edge.get(id)??{},from=key(record.source),to=key(record.target);
   const a=pose(from),b=pose(to);
   const vertexNode=identity=>{
    const n=nodes.get(identity),vertices=changes.node.get(identity)?.vertices;
    return vertices===undefined?n:{...n,NodeParams:{...n.NodeParams,vertices}};
   };
   const edge=props.waypoints===undefined?record:{...record,EdgeParams:{...record.EdgeParams,waypoints:props.waypoints}};
   const fromNode=vertexNode(from),toNode=vertexNode(to);
   const [, , , , ax,ay]=a.rigid,[, , , , bx,by]=b.rigid;
   const [localA,localB]=edgePorts(edge,fromNode,{x:ax,y:ay},toNode,{x:bx,y:by},source.LayoutParams);
   let sourcePort=endpoint({...localA,x:localA.x-ax,y:localA.y-ay},a);
   let targetPort=endpoint({...localB,x:localB.x-bx,y:localB.y-by},b);
   if(from!==to&&edge.EdgeParams.routing==='straight'&&!edge.EdgeParams.waypoints.length){
    const ac=centered(a,fromNode),bc=centered(b,toNode);
    if(edge.EdgeParams.source_port===null&&fromNode.NodeParams.shape==='ellipse')
     sourcePort=ellipsePort(a,fromNode,{x:bc.x-ac.x,y:bc.y-ac.y})??sourcePort;
    if(edge.EdgeParams.target_port===null&&toNode.NodeParams.shape==='ellipse')
     targetPort=ellipsePort(b,toNode,{x:ac.x-bc.x,y:ac.y-bc.y})??targetPort;
   }
   if(from===to){
    const g=nodes.get(from).NodeParams;
    const box=affineBounds(a.matrix,{x:0,y:0,right:g.width,bottom:g.height});
    sourcePort.owner={x:box.x,y:box.y,width:box.right-box.x,height:box.bottom-box.y};
   }
   const reroute=automatic||spatial.has(from)||spatial.has(to)||props.waypoints!==undefined;
   const [route,x,y]=reroute?edgePath(edge,sourcePort,targetPort,from===to,automatic?routing:null):[];
   if(reroute)attribute(path,'d',route);
   const alpha=props.opacity??record.EdgeStyleParams.opacity,shown=(props.visible??true)&&a.visible&&b.visible;
   visibility(path,shown,alpha);
   if(props.stroke!==undefined){
    attribute(path,'stroke',props.stroke);
    for(const color of ['stroke','fill'])
     if(marker?.hasAttribute(color)&&marker.getAttribute(color)!=='none')attribute(marker,color,props.stroke);
   }
   if(caption){
    const {caption:group,plate,label,x:textX,y:textY,font}=caption;
    const visible=shown&&(props.label??record.label)!=='';
    visibility(group,visible,alpha);
    const centerX=reroute?x+record.EdgeParams.label_offset_x:textX;
    const centerY=reroute?y+record.EdgeParams.label_offset_y:textY;
    attribute(group,'transform','translate('+(centerX-textX)+' '+(centerY-textY)+')');
    if(props.label!==undefined&&props.label!==caption.contents){
     const size=record.EdgeStyleParams.font_size;
     const {lines,width,height,step}=edgeSVGCaption(props.label,size,font,textContext),top=textY-height/2;
     attribute(plate,'x',textX-width/2);
     attribute(plate,'y',top);
     attribute(plate,'width',width);
     attribute(plate,'height',height);
     setLabelLines(label,props.label,lines,textX,top+3+size,step);
     caption.contents=props.label;
    }
   }
  }
  picture.dataset.motionTime=String(receipt.time);
 };
 const fit=()=>{
  const box=picture.getBBox();
  if(box.width&&box.height)picture.setAttribute('viewBox',[box.x-32,box.y-32,box.width+64,box.height+64].join(' '));
 };
 const zoom=(factor,anchor)=>{
  const {x,y,width,height}=picture.viewBox.baseVal;
  const [, , startWidth]=staticViewBox.split(' ').map(Number);
  const wide=Math.min(startWidth*4,Math.max(startWidth/16,width*factor));
  const tall=height*wide/width;
  let dx=0,dy=0;
  if(anchor){
   const rect=picture.getBoundingClientRect();
   if(rect.width&&rect.height){
    const delta=Math.max(width/rect.width,height/rect.height)*(1-wide/width);
    dx=(anchor.x-rect.left-rect.width/2)*delta;
    dy=(anchor.y-rect.top-rect.height/2)*delta;
   }
  }
  picture.setAttribute('viewBox',[x+(width-wide)/2+dx,y+(height-tall)/2+dy,wide,tall].join(' '));
 };
 const pan=(dx,dy)=>{
  const {x,y,width,height}=picture.viewBox.baseVal,viewport=picture.getBoundingClientRect();
  if(!viewport.width||!viewport.height)return;
  const units=Math.max(width/viewport.width,height/viewport.height);
  picture.setAttribute('viewBox',[x+dx*units,y+dy*units,width,height].join(' '));
 };
 const snapshot=(width=null,height=null)=>{
  const output=picture.cloneNode(true),view=picture.viewBox.baseVal;
  const dimensions=[['width',width??view.width],['height',height??view.height]];
  for(const [dimension,value] of dimensions){
   if(!Number.isFinite(value)||value<=0)throw Error('Motion frame requires positive finite dimensions.');
   output.setAttribute(dimension,value);
  }
  return new XMLSerializer().serializeToString(output);
 };
 return {render,fit,zoom,pan,snapshot,reset:()=>picture.setAttribute('viewBox',staticViewBox)};
}
