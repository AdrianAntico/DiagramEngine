import {fail,newNode,validate} from './model';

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
function build(items,view){
 if(!Array.isArray(items)||!items.length||items.length>120)fail('ProjectScene requires one to 120 authored parts');
 const c=camera(view),index=new Map(),world=new Map(),layers=[],groups=[];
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
 const polygon=(id,label,points,style,owner,depth,visible=true)=>{
  const [x,y,w,h]=bounds(points),vertices=points.map(p=>[(p[0]-x)/w,(p[1]-y)/h]);
  const area=vertices.reduce((sum,p,i)=>{const q=vertices[(i+1)%vertices.length];return sum+p[0]*q[1]-p[1]*q[0];},0);
  if(Math.abs(area)<1e-8){
   if(visible)fail('Projected face is too thin for an editable polygon');
   // Keep a stable node for edge-on faces so existing attachments still resolve.
   vertices.splice(0,vertices.length,[0,0],[.001,0],[0,.001]);
  }
  const n=newNode(id,label);
  Object.assign(n.NodeParams,{x,y,width:w,height:h,shape:'polygon',vertices});
  Object.assign(n.NodeStyleParams,style,visible?{}:{opacity:0});
  n.metadata={projectionFace:true,projectedOpacity:visible?1:0,projectedLabel:label,projectedFill:style.fill,projectedFillEnd:style.fill_end??null};
  layers.push({n,owner,depth});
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
   const material=shade(a.material,.53+.47*Math.max(0,dot(normal, [.36,.45,.82])/Math.hypot(...normal)));
   polygon(prefix+'.'+name,name==='top'?a.label:'',p,{fill:material,fill_end:shade(material,.73),
    border_color:a.outline,border_width:.9,shadow:false},prefix,depth,active);
  }
  const attachments=[...a.attachments];
  if(a.equipment!==null&&a.equipment!==undefined){
   const {kind,bays,face}=a.equipment;
   if(!['compute','storage','network','power'].includes(kind)||!Number.isInteger(bays)||bays<1||bays>12||!visible.has(face))
    fail('Invalid EquipmentParams');
   const add=(id,rect,fill,outline,label='')=>attachments.push({id,face,rect,fill,outline,label,label_angle:0});
   const hues={compute:'#7BD5FF',storage:'#7FE2B1',network:'#BAA3FA',power:'#FBC071'};
   const ink=hues[kind],step=.76/bays;
   add('bezel',[.06,.06,.88,.88],'#101E34','#527799');
   for(let i=0;i<bays;i++){
    const y=.12+i*step,h=step*.72;
    add('bay-'+i,[.12,y,.76,h],'#203957',ink);
    const count=kind==='network'?5:kind==='storage'?3:2;
    for(let j=0;j<count;j++)add('module-'+i+'-'+j,[.17+j*.115,y+h*.23,.078,h*.52],kind==='storage'?'#35546B':'#15273F',ink);
    add('indicator-'+i,[.79,y+h*.28,.045,h*.42],ink,ink);
   }
  }
  for(const d of attachments){
   const f=visible.get(d.face);
   if(!ident(d.id)||seen.has(d.id)||Object.hasOwn(faces,d.id)||!f||!tuple(d.rect,4)||
      d.rect[0]<0||d.rect[1]<0||d.rect[2]<=0||d.rect[3]<=0||d.rect[0]+d.rect[2]>1||d.rect[1]+d.rect[3]>1||
      !color(d.fill)||!color(d.outline)||typeof d.label!=='string'||!number(d.label_angle)||Math.abs(d.label_angle)>180)
    fail('Invalid projected surface attachment');
   seen.add(d.id);
   const [u,v,w,h]=d.rect,[p,q,,s]=f.world;
   const at=(x,y)=>c.project(plus(p,plus(scale(sub(q,p),x),scale(sub(s,p),y))));
   polygon(prefix+'.'+d.id,d.label,[at(u,v),at(u+w,v),at(u+w,v+h),at(u,v+h)],{fill:d.fill,
    border_color:d.outline,border_width:.7,label_angle:d.label_angle,font_size:10,shadow:false},prefix,f.depth+.00001+seen.size*1e-8,f.active);
  }
 }
 // Paint order is deterministic. Crossing faces that require per-pixel depth
 // resolution can be authored as separate parts or with an explicit bias.
 layers.sort((a,b)=>a.depth-b.depth||a.n.id.localeCompare(b.n.id,'en'));
 layers.forEach((v,i)=>{v.n.NodeParams.z_index=i-Math.floor(layers.length/2);});
 if(layers.length>1950)fail('Projected scene exceeds native layer capacity');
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
 return output;
}

export function projectScene({parts,camera: view,document=null}){
 const nodes=build(parts,view);
 if(!document)return {nodes,edges:[]};
 const doc=validate(document);
 const old=new Set(doc.nodes.filter(n=>n.metadata?.projectedPart&&n.NodeParams.shape==='group').map(n=>n.id));
 const generated=new Map(nodes.map(n=>[n.id,n]));
 const owned=n=>old.has(n.id)||(old.has(n.NodeParams.parent)&&n.metadata?.projectionFace===true);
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
 return validate({...doc,nodes:[...doc.nodes.filter(n=>!owned(n)),...nodes],
  metadata:{...doc.metadata,projectionCamera:view}});
}
