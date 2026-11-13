import {fail,newEdge,newNode,validate,vectorCommands} from './model';

const radians=x=>x*Math.PI/180;
const plus=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const number=x=>typeof x==='number'&&Number.isFinite(x);
const tuple=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(number);
const color=x=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x);
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,65}$/.test(x);

function rotate([x,y,z],angles){
 const [a,b,c]=angles.map(radians),p=y*Math.cos(a)-z*Math.sin(a),q=y*Math.sin(a)+z*Math.cos(a);
 const u=x*Math.cos(b)+q*Math.sin(b),v=-x*Math.sin(b)+q*Math.cos(b);
 return [u*Math.cos(c)-p*Math.sin(c),u*Math.sin(c)+p*Math.cos(c),v];
}
function camera(c){
 const {mode,azimuth,elevation,zoom,distance,origin,focus}=c;
 if(!['isometric','oblique','perspective'].includes(mode)||!number(azimuth)||!number(elevation)||
    Math.abs(elevation)>=90||!number(zoom)||zoom<=0||!number(distance)||distance<=0||!tuple(origin,2)||!tuple(focus,3))
  fail('Invalid projection camera');
 const a=radians(azimuth),e=radians(elevation);
 const eye=[Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e)];
 const right=[-Math.sin(a),Math.cos(a),0],up=cross(eye,right);
 return {eye,project(p){
  const d=sub(p,focus),depth=dot(d,eye),factor=mode==='perspective'?distance/(distance-depth):1;
  if(mode==='perspective'&&distance-depth<=distance*.001)fail('Projected geometry crosses the perspective near plane');
  const shift=mode==='oblique'?depth*.35:0;
  return [origin[0]+zoom*factor*(dot(d,right)+shift),origin[1]-zoom*factor*(dot(d,up)+shift*.5),depth];
 }};
}
const faces={
 top:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],
 bottom:[[0,1,0],[1,1,0],[1,0,0],[0,0,0]],
 front:[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],
 back:[[0,1,0],[0,0,0],[0,0,1],[0,1,1]],
 right:[[1,1,0],[0,1,0],[0,1,1],[1,1,1]],
 left:[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]
};
function bounds(points){
 const x=Math.min(...points.map(p=>p[0])),y=Math.min(...points.map(p=>p[1]));
 return [x,y,Math.max(36,Math.max(...points.map(p=>p[0]))-x),Math.max(30,Math.max(...points.map(p=>p[1]))-y)];
}
const shade=(hex,factor)=>'#'+hex.slice(1).match(/../g).map(v=>Math.round(Math.min(255,parseInt(v,16)*factor)).toString(16).padStart(2,'0')).join('');
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const extent=points=>[0,1].map(axis=>[Math.min(...points.map(p=>p[axis])),Math.max(...points.map(p=>p[axis]))]);
const intersects=(a,b)=>a.every(([lo,hi],i)=>lo<b[i][1]&&hi>b[i][0]);
const turn=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);

// Clip a projected line to one convex polygon. Depth is affine in screen
// space for parallel cameras and reciprocal camera distance for perspective.
function hiddenInterval(a,b,face,depth){
 const [p,q,r]=face;
 const area=turn(p,q,r);
 if(Math.abs(area)<1e-8)return null;
 let lo=0,hi=1;
 const keep=(x,y)=>{
  if(x<0&&y<0)return false;
  if(x<0)lo=Math.max(lo,x/(x-y));
  else if(y<0)hi=Math.min(hi,x/(x-y));
  return hi-lo>1e-8;
 };
 const sign=Math.sign(area);
 for(let i=0;i<face.length;i++){
  const u=face[i],v=face[(i+1)%face.length];
  if(!keep(sign*turn(u,v,a),sign*turn(u,v,b)))return null;
 }
 const surface=x=>depth(p)+(depth(q)-depth(p))*turn(p,x,r)/area+(depth(r)-depth(p))*turn(p,q,x)/area;
 if(!keep(surface(a)-depth(a)-1e-9,surface(b)-depth(b)-1e-9))return null;
 return [lo,hi];
}
function visibleIntervals(a,b,occluders,depth){
 const spans=occluders.map(face=>hiddenInterval(a,b,face,depth)).filter(Boolean).sort((x,y)=>x[0]-y[0]);
 const result=[];let end=0;
 for(const [lo,hi] of spans){if(lo>end+1e-8)result.push([end,lo]);end=Math.max(end,hi);}
 if(end<1-1e-8)result.push([end,1]);
 return result;
}

// Subtract the convex portion of a foreground face from a polygon. The
// pieces on opposite sides of successive boundaries have disjoint interiors.
function subtractForeground(points, subject, foreground, depth){
 const [p,q,r]=foreground,area=turn(p,q,r),[a,b,c]=subject;
 const base=turn(a,b,c);
 if(Math.abs(area)<1e-8||Math.abs(base)<1e-8)return [points];
 const interpolate=(p,q,r,area,x)=>depth(p)+(depth(q)-depth(p))*turn(p,x,r)/area+(depth(r)-depth(p))*turn(p,q,x)/area;
 const boundaries=foreground.map((u,i)=>x=>Math.sign(area)*turn(u,foreground[(i+1)%foreground.length],x));
 boundaries.push(x=>interpolate(p,q,r,area,x)-interpolate(a,b,c,base,x)-1e-8);
 const clip=(poly,f,sign)=>{
  const output=[];
  for(let i=0;i<poly.length;i++){
   const p=poly[i],q=poly[(i+1)%poly.length],x=sign*f(p),y=sign*f(q);
   if(x>=0)output.push(p);
   if((x<0)!==(y<0))output.push(lerp(p,q,x/(x-y)));
  }
  if(output.length<3)return [];
  const area=output.slice(1,-1).reduce((sum,p,i)=>sum+turn(output[0],p,output[i+2]),0);
  return Math.abs(area)>1e-8?output:[];
 };
 let remaining=points;
 const outside=[];
 for(const test of boundaries){
  const piece=clip(remaining,test,-1);
  if(piece.length)outside.push(piece);
  remaining=clip(remaining,test,1);
  if(!remaining.length)return [points];
 }
 return outside;
}

function build(items,view,routes){
 if(!Array.isArray(items)||!items.length||items.length>120)fail('ProjectScene requires one to 120 authored parts');
 const c=camera(view),index=new Map(),world=new Map(),layers=[],groups=[],occluders=[];
 for(const item of items){
  if(!item||!ident(item.id)||index.has(item.id)||!(item.parent===null||ident(item.parent))||
     !tuple(item.position,3)||!tuple(item.size,3)||item.size.some(v=>v<=0)||!tuple(item.rotation,3)||
     !tuple(item.scale,3)||item.scale.some(v=>v<=0)||!color(item.material)||!color(item.outline)||
     typeof item.label!=='string'||!['solid','group'].includes(item.kind)||!Array.isArray(item.attachments)||
     item.attachments.length>96||!number(item.depth_bias)||!['all','camera'].includes(item.visibility))
   fail('Invalid or duplicate projected part');
  index.set(item.id,item);
 }
 function transform(id,seen=new Set()){
  if(world.has(id))return world.get(id);
  const a=index.get(id);
  if(!a||seen.has(id))fail('Unknown or cyclic projected parent');
  seen.add(id);
  const parent=a.parent===null?x=>x:transform(a.parent,seen);
  const apply=p=>parent(plus(a.position,rotate(p.map((v,i)=>v*a.scale[i]),a.rotation)));
  world.set(id,apply);
  return apply;
 }
 const polygon=(id,label,points,style,owner,depth,visible=true,commands=null)=>{
  const [x,y,w,h]=bounds(points),vertices=points.map(p=>[(p[0]-x)/w,(p[1]-y)/h]);
  const area=vertices.reduce((sum,p,i)=>{const q=vertices[(i+1)%vertices.length];return sum+p[0]*q[1]-p[1]*q[0];},0);
  if(Math.abs(area)<1e-8){
   if(visible)fail('Projected face is too thin for an editable polygon');
   // Keep a stable node for edge-on faces so existing attachments still resolve.
   vertices.splice(0,vertices.length,[0,0],[.001,0],[0,.001]);
  }
  const n=newNode(id,label);
  Object.assign(n.NodeParams,{x,y,width:w,height:h,shape:'polygon',vertices});
  if(commands){
   const point=([u,v])=>[(u-x)/w,(v-y)/h].map(n=>Math.min(1,Math.max(0,n)).toFixed(9)).join(' ');
   Object.assign(n.NodeParams,{shape:'path',vertices:[],
    path:commands.map(([op,...args])=>[op,...args.map(point)].join(' ')).join(' ')});
  }
  Object.assign(n.NodeStyleParams,style,visible?{}:{opacity:0});
  n.metadata={projectionFace:true,projectedOpacity:visible?1:0,projectedLabel:label,projectedFill:style.fill,projectedFillEnd:style.fill_end??null};
  layers.push({n,owner,depth,points,visible});
 };
 for(const a of items){
  const t=transform(a.id),prefix=a.id;
  groups.push({a,t});
  if(a.kind==='group')continue;
  const visible=new Map(),seen=new Set();
  for(const [name,points] of Object.entries(faces)){
   const w=points.map(p=>t(p.map((v,i)=>v*a.size[i]))),p=w.map(c.project);
   const normal=cross(sub(w[1],w[0]),sub(w[2],w[1])),center=scale(w.reduce(plus),.25);
   const eye=view.mode==='perspective'?sub(plus(view.focus,scale(c.eye,view.distance)),center):c.eye;
   const front=dot(normal,eye)>0;
   const active=front||a.visibility==='all';
   const depth=p.reduce((s,v)=>s+v[2],0)/4+a.depth_bias;
   visible.set(name,{world:w,depth,active});
   if(front)occluders.push({points:p,owner:prefix,extent:extent(p)});
   const material=shade(a.material,.53+.47*Math.max(0,dot(normal, [.36,.45,.82])/Math.hypot(...normal)));
   polygon(prefix+'.'+name,name==='top'?a.label:'',p,{fill:material,fill_end:shade(material,.73),
    border_color:a.outline,border_width:.9,shadow:false},prefix,depth,active);
  }
  const attachments=[...a.attachments];
  if(a.equipment!==null&&a.equipment!==undefined){
   const {kind,bays,face,bay_kinds:bayKinds=[],waveform=[],waveform_domain:domain=[0,1],
    bay_gap:gap=.28,panel_fill:panelFill='#203957',bay_inset:inset=.12,recess=0}=a.equipment;
   const types=['compute','storage','network','power'];
   if(!types.includes(kind)||!Number.isInteger(bays)||bays<1||bays>12||!visible.has(face)||
      !Array.isArray(bayKinds)||(bayKinds.length!==0&&bayKinds.length!==bays)||!bayKinds.every(v=>types.includes(v))||
      !number(gap)||gap<0||gap>.75||!number(inset)||inset<.08||inset>.35||
      !number(recess)||recess<0||recess>.24||!color(panelFill)||!tuple(domain,2)||
      domain[1]<=domain[0]||!Number.isFinite(domain[1]-domain[0])||!Array.isArray(waveform)||waveform.length>64||
      waveform.length===1||!waveform.every(v=>number(v)&&v>=domain[0]&&v<=domain[1])||
      (waveform.length>0&&!(bayKinds.length?bayKinds.includes('power'):kind==='power')))
    fail('Invalid EquipmentParams');
   const add=(id,rect,fill,outline,label='',path='',fill_opacity=1)=>
    attachments.push({id,face,rect,fill,outline,label,label_angle:0,path,fill_opacity});
   const hues={compute:'#7BD5FF',storage:'#7FE2B1',network:'#BAA3FA',power:'#FBC071'};
   const step=.76/bays;
   const wave=waveform.length?waveform.map((v,i)=>
    (i?'L':'M')+' '+i/(waveform.length-1)+' '+(1-(v-domain[0])/(domain[1]-domain[0]))).join(' '):'';
   add('bezel',[.06,.06,.88,.88],'#101E34','#527799');
   for(let i=0;i<bays;i++){
    const kind=bayKinds[i]??a.equipment.kind,ink=hues[kind];
    const y=.12+i*step,h=step*(1-gap);
    const start=attachments.length;
    add('bay-'+i,[.12,y,.76,h],panelFill,ink);
    if(recess){
     add('recess-shadow-'+i,[.12,y,.76,h],shade(panelFill,.46),shade(ink,.48),'',
      `M 0 0 L 1 0 L ${1-recess} ${recess} L ${recess} ${recess} L ${recess} ${1-recess} L 0 1 Z`);
     add('recess-rim-'+i,[.12,y,.76,h],shade(panelFill,1.55),shade(ink,.78),'',
      `M 1 0 L 1 1 L 0 1 L ${recess} ${1-recess} L ${1-recess} ${1-recess} L ${1-recess} ${recess} Z`);
    }
    const count=kind==='network'?5:kind==='storage'?3:2;
    for(let j=0;j<count;j++)add('module-'+i+'-'+j,[.17+j*.115,y+h*.23,.078,h*.52],kind==='storage'?'#35546B':'#15273F',ink);
    add('indicator-'+i,[.79,y+h*.28,.045,h*.42],ink,ink);
    if(kind==='compute'){
     add('fan-'+i,[.47,y+h*.15,.12,h*.7],'#1C3349',ink,'',
      'M .5 0 L .84 .15 L 1 .5 L .84 .85 L .5 1 L .16 .85 L 0 .5 L .16 .15 Z M .2 .2 L .8 .8 M .2 .8 L .8 .2');
     add('vents-'+i,[.62,y+h*.23,.12,h*.54],'#15273F',ink,'',
      'M 0 .2 L 1 .2 M 0 .5 L 1 .5 M 0 .8 L 1 .8',0);
    }else if(kind==='storage'){
     add('handle-'+i,[.55,y+h*.26,.18,h*.48],'#101E34',ink,'',
      'M 0 .8 L .16 .25 L .84 .25 L 1 .8',0);
    }else if(kind==='network'){
     add('trace-'+i,[.16,y+h*.09,.62,h*.14],'#101E34',ink,'',
      'M 0 .9 L .16 .9 L .25 .1 L .75 .1 L .84 .9 L 1 .9',0);
    }else{
     add('meter-'+i,[.43,y+h*.16,.3,h*.68],'#0A1823',ink);
     add('wave-'+i,[.45,y+h*.23,.25,h*.51],'#101E34',ink,'',
      wave||'M 0 .74 L .19 .74 L .32 .27 L .53 .27 L .65 .58 L .83 .58 L 1 .12',0);
    }
    const span=(1-2*inset)/.76;
    for(const detail of attachments.slice(start)){
     detail.rect[0]=inset+(detail.rect[0]-.12)*span;
     detail.rect[2]*=span;
    }
   }
  }
  for(const d of attachments){
   const f=visible.get(d.face),path=vectorCommands(d.path??''),opacity=d.fill_opacity??1;
   if(!ident(d.id)||seen.has(d.id)||Object.hasOwn(faces,d.id)||!f||!tuple(d.rect,4)||
      d.rect[0]<0||d.rect[1]<0||d.rect[2]<=0||d.rect[3]<=0||d.rect[0]+d.rect[2]>1||d.rect[1]+d.rect[3]>1||
      !color(d.fill)||!color(d.outline)||typeof d.label!=='string'||!number(d.label_angle)||Math.abs(d.label_angle)>180||
      path===null||!number(opacity)||opacity<0||opacity>1)
    fail('Invalid projected surface attachment');
   seen.add(d.id);
   const [u,v,w,h]=d.rect,[p,q,,s]=f.world;
   const at=(x,y)=>c.project(plus(p,plus(scale(sub(q,p),x),scale(sub(s,p),y))));
   const commands=path.length?path.map(([op,...xy])=>{
    const points=[];
    for(let i=0;i<xy.length;i+=2)points.push(at(u+w*xy[i],v+h*xy[i+1]));
    return [op,...points];
   }):null;
   polygon(prefix+'.'+d.id,d.label,[at(u,v),at(u+w,v),at(u+w,v+h),at(u,v+h)],{fill:d.fill,fill_opacity:opacity,
    border_color:d.outline,border_width:.7,label_angle:d.label_angle,font_size:10,shadow:false},prefix,f.depth+.00001+seen.size*1e-8,f.active,commands);
  }
 }
 if(view.occlusion==='opaque'){
  const depth=p=>view.mode==='perspective'?1/(view.distance-p[2]):p[2];
  for(const item of layers){
   if(!item.visible)continue;
   let pieces=[item.points];
   const box=extent(item.points);
   for(const front of occluders){
    if(front.owner===item.owner||!intersects(box,front.extent))continue;
    pieces=pieces.flatMap(piece=>subtractForeground(piece,item.points,front.points,depth));
    if(pieces.length>128)fail('Projected face exceeds 128 occlusion fragments');
    if(!pieces.length)break;
   }
   if(pieces.length===1&&pieces[0]===item.points)continue;
   if(!pieces.length){
    item.n.NodeStyleParams.opacity=0;
    item.n.metadata.projectedOpacity=0;
    continue;
   }
   const g=item.n.NodeParams;
   const coord=(value,origin,size)=>Number(Math.min(1,Math.max(0,(value-origin)/size)).toFixed(9));
   g.clip_path=pieces.map(piece=>piece.map(([x,y],i)=>
    (i?'L ':'M ')+coord(x,g.x,g.width)+' '+coord(y,g.y,g.height)).join(' ')+' Z').join(' ');
  }
 }else if(view.occlusion!==undefined&&view.occlusion!=='painter')fail('Invalid projected occlusion mode');
 // Paint order remains deterministic for unconstrained or coplanar surfaces.
 layers.sort((a,b)=>a.depth-b.depth||a.n.id.localeCompare(b.n.id,'en'));
 const layer=view.layer??0,first=layer-Math.floor(layers.length/2);
 if(!Number.isInteger(layer)||layer< -1000||layer>1000||layers.length>1950||first< -1000||first+layers.length>1001)
  fail('Projected scene exceeds native layer capacity');
 layers.forEach((v,i)=>{v.n.NodeParams.z_index=first+i;});
 const byParent=new Map(groups.map(({a,t})=>[a.id,{a,t,parts:[],children:[]}]));
 for(const v of layers)byParent.get(v.owner).parts.push(v.n);
 for(const g of byParent.values())if(g.a.parent!==null)byParent.get(g.a.parent).children.push(g);
 const output=[];
 function group(g){
  const descendants=g.children.map(group);
  const origin=c.project(g.t([0,0,0]));
  const boxes=[...g.parts.map(n=>n.NodeParams),...descendants.map(n=>n.NodeParams)];
  const points=boxes.flatMap(b=>[[b.x,b.y],[b.x+b.width,b.y+b.height]]);
  const [x,y,width,height]=bounds(points.length?points:[origin]);
  const parent=newNode(g.a.id,g.a.kind==='group'?g.a.label:'');
  Object.assign(parent.NodeParams,{shape:'group',x,y,width,height});
  Object.assign(parent.NodeStyleParams,{fill_opacity:0,border_width:0,shadow:false});
  parent.metadata={projectedPart:g.a,projectedLabel:parent.label};
  for(const n of [...g.parts,...descendants]){
   const geom=n.NodeParams;
   geom.x-=x;geom.y-=y;geom.parent=parent.id;
  }
  output.push(parent,...g.parts);
  return parent;
 }
 for(const g of byParent.values())if(g.a.parent===null)group(g);
 const edges=[],routeIDs=new Set();
 if(!Array.isArray(routes)||routes.length>64)fail('Use up to 64 projected routes');
 for(const route of routes){
  if(!route||!ident(route.id)||routeIDs.has(route.id)||!ident(route.source)||!ident(route.target)||
     !Array.isArray(route.points)||route.points.length<2||route.points.length>32||!route.points.every(p=>tuple(p,3))||
     !color(route.color)||!number(route.width)||route.width<.5||route.width>15||
     (route.parent!==null&&!index.has(route.parent)))
   fail('Invalid projected route');
  routeIDs.add(route.id);
  const t=route.parent===null?p=>p:transform(route.parent);
  const points=route.points.map(p=>c.project(t(p)));
  const depth=p=>view.mode==='perspective'?1/(view.distance-p[2]):p[2];
  for(let i=0;i<points.length-1;i++){
   const a=points[i],b=points[i+1];
   visibleIntervals(a,b,occluders.map(face=>face.points),depth).forEach(([from,to],j)=>{
    const start=lerp(a,b,from),end=lerp(a,b,to);
    const [x,y,width,height]=bounds([start,end]);
    const point=p=>[(p[0]-x)/width,(p[1]-y)/height].join(' ');
    const n=newNode(route.id+'.segment-'+i+'-'+j);
    Object.assign(n.NodeParams,{x,y,width,height,shape:'path',z_index:990,path:'M '+point(start)+' L '+point(end)});
    Object.assign(n.NodeStyleParams,{border_color:route.color,border_width:route.width,fill_opacity:0,shadow:false});
    n.metadata={projectedRouteSegment:route.id,interval:[from,to]};
    output.push(n);
   });
  }
  const edge=newEdge(route.id,route.source,route.target);
  edge.EdgeParams.arrowhead='none';
  edge.EdgeStyleParams.opacity=0;
  edge.metadata={projectedRoute:route};
  edges.push(edge);
 }
 return {nodes:output,edges};
}

export function projectScene({parts,camera: view,document=null,routes=null}){
 const doc=document?validate(document):null;
 const {nodes,edges}=build(parts,view,routes??(doc?.edges.filter(e=>e.metadata?.projectedRoute).map(e=>e.metadata.projectedRoute)||[]));
 if(!doc)return {nodes,edges};
 const old=new Set(doc.nodes.filter(n=>n.metadata?.projectedPart&&n.NodeParams.shape==='group').map(n=>n.id));
 const generated=new Map(nodes.map(n=>[n.id,n]));
 const owned=n=>old.has(n.id)||typeof n.metadata?.projectedRouteSegment==='string'||(old.has(n.NodeParams.parent)&&n.metadata?.projectionFace===true);
 for(const n of doc.nodes){
  if(!owned(n)){
   if(generated.has(n.id))fail('Projected node collides with a native identity');
   continue;
  }
  const next=generated.get(n.id);
  if(!next)continue;
  const hidden=next.NodeStyleParams.opacity===0;
  const authoredLabel=n.metadata.projectedLabel??n.label;
  next.metadata.projectedLabel=next.label;
  if(n.label!==authoredLabel)next.label=n.label;
  next.ports=n.ports;
  next.metadata={...n.metadata,...next.metadata};
  if(!next.metadata.projectedPart){
   const previous=n.metadata;
   const previousOpacity=previous.projectedOpacity===0?0:previous.authoredOpacity??1;
   const authoredOpacity=n.NodeStyleParams.opacity!==previousOpacity?n.NodeStyleParams.opacity:previous.authoredOpacity??1;
   next.metadata.authoredOpacity=authoredOpacity;
   const {fill,fill_end}=n.NodeStyleParams;
   next.NodeStyleParams={...n.NodeStyleParams,
    fill:fill===previous.projectedFill?next.NodeStyleParams.fill:fill,
    fill_end:fill_end===previous.projectedFillEnd?next.NodeStyleParams.fill_end:fill_end,
    opacity:hidden?0:authoredOpacity};
  }
 }
 const oldEdges=new Map(doc.edges.map(e=>[e.id,e]));
 for(const edge of edges){
  const oldEdge=oldEdges.get(edge.id);
  if(!oldEdge)continue;
  if(!oldEdge.metadata?.projectedRoute)fail('Projected route collides with a native edge identity');
  edge.label=oldEdge.label;
  edge.metadata={...oldEdge.metadata,...edge.metadata};
 }
 return validate({...doc,nodes:[...doc.nodes.filter(n=>!owned(n)),...nodes],
  edges:[...doc.edges.filter(e=>!e.metadata?.projectedRoute),...edges],
  metadata:{...doc.metadata,projectionCamera:view}});
}
