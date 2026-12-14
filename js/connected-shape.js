import {connectionContext, defaults, fail, key, newEdge, schema} from './model';
import {placeOnLayer} from './desktop-layers';

const directions={LR:'right',RL:'left',TB:'bottom',BT:'top'};
const opposite={right:'left',left:'right',top:'bottom',bottom:'top'};
const preferredGap=28;

export function connectionSide(layout,port=null) {
 return port?.side??directions[layout.direction];
}

// Walk only the intended lane. Existing siblings are obstacles, including those
// hidden on the canvas, so changing visibility later cannot reveal an overlap.
function place(document,source,node,side) {
 const p=document.LayoutParams,anchor=source.NodeParams,box=node.NodeParams;
 const parent=anchor.parent===null?null:document.nodes.find(item=>key(item.id)===key(anchor.parent)).NodeParams;
 const horizontal=side==='left'||side==='right',positive=side==='right'||side==='bottom';
 const a=horizontal?'x':'y',b=horizontal?'y':'x',size=horizontal?'width':'height',cross=horizontal?'height':'width';
 const gap=Math.max(preferredGap,p.gap),grid=p.snap?p.grid:0;
 const away=value=>grid?(positive?Math.ceil(value/grid):Math.floor(value/grid))*grid:value;
 const bounds=parent?{x:p.padding,y:p.header+p.padding,right:parent.width-p.padding,bottom:parent.height-p.padding}:
  {x:schema.params.NodeParams.x.min,y:schema.params.NodeParams.y.min,
   right:schema.params.NodeParams.x.max,bottom:schema.params.NodeParams.y.max};
 box.parent=anchor.parent;
 // Snapping the cross axis independently can turn an aligned edge into
 // a dogleg when a template starts between grid lines.
 box[b]=anchor[b]+(anchor[cross]-box[cross])/2;
 const crossEnd=horizontal?bounds.bottom:bounds.right;
 if(box[b]<bounds[b]||box[b]+box[cross]>crossEnd)fail('The new shape does not fit in this lane');
 const intervals=document.nodes.filter(item=>item.NodeParams.parent===anchor.parent)
  .map(item=>item.NodeParams)
  .filter(r=>box[b]<r[b]+r[cross]+gap&&box[b]+box[cross]+gap>r[b])
  .sort((l,r)=>positive?l[a]-r[a]:r[a]+r[size]-l[a]-l[size]);
 let start=away(positive?anchor[a]+anchor[size]+gap:anchor[a]-box[size]-gap);
 for(const obstacle of intervals){
  const low=obstacle[a]-gap,high=obstacle[a]+obstacle[size]+gap;
  if(start>=high||start+box[size]<=low)continue;
  start=away(positive?high:low-box[size]);
 }
 const end=horizontal?bounds.right:bounds.bottom;
 if(start<bounds[a]||start+box[size]>end)fail('No room in that direction. Choose another direction or enlarge the group.');
 box[a]=start;
}

export function connectedShape(document,sourceId,portId,node,edgeId,layerId) {
 const source=document.nodes.find(item=>key(item.id)===key(sourceId));
 if(!source)fail('Select a shape before adding a connected shape');
 const port=portId===null?null:source.ports.find(item=>item.id===portId);
 if(!port&&(portId!==null||source.ports.length))fail('Choose an available output port on the source shape');
 if(port?.direction==='input')fail('Choose an output port on the source shape');
 if(port?.max_connections!=null){
  const used=connectionContext(document).connections.get(key(source.id)+'/'+port.id)?.size??0;
  if(used>=port.max_connections)fail('Port capacity exceeded: '+port.id);
 }
 const side=connectionSide(document.LayoutParams,port);
 place(document,source,node,side);
 if(port)node.ports=[{...defaults('Port'),id:'input',side:opposite[side],direction:'input',value_type:port.value_type}];
 const edge=newEdge(edgeId,source.id,node.id,port?.id??null,port?'input':null);
 edge.EdgeParams.routing='orthogonal';
 return {...document,nodes:[...document.nodes,placeOnLayer(node,layerId)],
  edges:[...document.edges,placeOnLayer(edge,layerId)]};
}
