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
const closedPath=points=>points.map(([x,y],i)=>(i?'L':'M')+' '+x+' '+y).join(' ')+' Z';
const unit=value=>number(value)&&value>=0&&value<=1;
const mix=(a,b,t)=>'#'+a.slice(1).match(/../g).map((v,i)=>{
 const channel=parseInt(v,16),target=parseInt(b.slice(1+2*i,3+2*i),16);
 return Math.round(channel+(target-channel)*t).toString(16).padStart(2,'0');
}).join('');
const generatedPaint=['fill','fill_end','fill_middle','fill_middle_position','fill_angle','fill_opacity',
 'fill_end_opacity','border_color','stroke_end'];
const rectangle=rect=>tuple(rect,4)&&rect[0]>=0&&rect[1]>=0&&rect[2]>0&&rect[3]>0&&
 rect[0]+rect[2]<=1&&rect[1]+rect[3]<=1;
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
function pointHidden(point,face,depth){
 const [p,q,r]=face,area=turn(p,q,r);
 if(Math.abs(area)<1e-8)return false;
 const sign=Math.sign(area);
 if(face.some((a,i)=>sign*turn(a,face[(i+1)%face.length],point)<-1e-8))return false;
 const faceDepth=depth(p)+(depth(q)-depth(p))*turn(p,point,r)/area+
  (depth(r)-depth(p))*turn(p,q,point)/area;
 return faceDepth-depth(point)>1e-8;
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
 let remaining=points;
 const outside=[];
 for(const test of boundaries){
  const inside=[],part=[];
  let p=remaining.at(-1),x=test(p);
  for(const q of remaining){
   const y=test(q);
   if((x<0)!==(y<0)){
    const at=lerp(p,q,x/(x-y));
    inside.push(at);
    part.push(at);
   }
   (y<0?part:inside).push(q);
   p=q;
   x=y;
  }
  remaining=cleanPolygon(inside);
  if(!remaining.length)return [points];
  const piece=cleanPolygon(part);
  if(piece.length)outside.push(piece);
 }
 return outside;
}

function cleanPolygon(points){
 if(points.length<3)return [];
 const unique=points.filter((p,i)=>Math.hypot(p[0]-points[(i+1)%points.length][0],
  p[1]-points[(i+1)%points.length][1])>1e-8);
 if(unique.length<3)return [];
 const corners=unique.filter((p,i)=>Math.abs(turn(unique.at(i-1),p,unique[(i+1)%unique.length]))>1e-8);
 if(corners.length<3)return [];
 const area=corners.slice(1,-1).reduce((sum,p,i)=>sum+turn(corners[0],p,corners[i+2]),0);
 return Math.abs(area)>1e-8?corners:[];
}

function apertureClip(points, aperture){
 const sign=Math.sign(turn(...aperture.slice(0,3)));
 for(let i=0;i<aperture.length&&points.length;i++){
  const a=aperture[i],b=aperture[(i+1)%aperture.length],next=[];
  for(let j=0;j<points.length;j++){
   const p=points[j],q=points[(j+1)%points.length];
   const x=sign*turn(a,b,p),y=sign*turn(a,b,q);
   if(x>=0)next.push(p);
   if((x<0)!==(y<0))next.push(lerp(p,q,x/(x-y)));
  }
  points=next;
 }
 return points.length>=3?points:[];
}

function silhouette(points){
 const sorted=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const half=points=>{
  const chain=[];
  for(const point of points){
   while(chain.length>=2&&turn(chain.at(-2),chain.at(-1),point)<=1e-8)chain.pop();
   chain.push(point);
  }
  return chain.slice(0,-1);
 };
 return [...half(sorted),...half(sorted.reverse())];
}

function build(items,view,routes){
 if(!Array.isArray(items)||!items.length||items.length>120)fail('ProjectScene requires one to 120 authored parts');
 const c=camera(view),index=new Map(),world=new Map(),layers=[],groups=[],occluders=[],junctions=new Map(),surfacePorts=new Map();
 const {direction=[.36,.45,.82],ambient=.53,diffuse=.47}=view.lighting??{};
 const magnitude=tuple(direction,3)?Math.hypot(...direction):0;
 if(!Number.isFinite(magnitude)||magnitude===0||!number(ambient)||ambient<0||ambient>1||
    !number(diffuse)||diffuse<0||diffuse>1||ambient+diffuse>1)
  fail('Invalid ProjectionLightParams');
 const light=scale(direction,1/magnitude);
 const shadow=view.lighting?.shadow;
 if(shadow!=null&&(!number(shadow.elevation)||!color(shadow.color)||!unit(shadow.opacity)||
    !Number.isInteger(shadow.layer)||shadow.layer< -1000||shadow.layer>1000||light[2]<.1))
  fail('Invalid ProjectionShadowParams');
 const shadows=[];
 const depth=p=>view.mode==='perspective'?1/(view.distance-p[2]):p[2];
 const materialStyle=(a,normal,material,projected)=>{
  const finish=a.finish;
  if(finish==null)return {fill:material,fill_end:shade(material,.73),border_color:a.outline};
  const {reflection,rim,opacity,tint}=finish;
  if(!unit(reflection)||!unit(rim)||!unit(opacity)||!color(tint))fail('Invalid ProjectionMaterialParams');
  const facing=scale(normal,1/Math.hypot(...normal));
  const reflect=Math.max(0,dot(facing,light));
  const angle=(Math.atan2(projected[1][1]-projected[0][1],projected[1][0]-projected[0][0])*180/Math.PI+450)%360;
  return {fill:shade(material,.81),fill_middle:mix(material,tint,reflection*(.3+.7*reflect)),
   fill_middle_position:.29,fill_end:shade(material,.62),fill_angle:angle,fill_opacity:opacity,
   fill_end_opacity:opacity,border_color:mix(a.outline,tint,rim),stroke_end:shade(a.outline,.54)};
 };
 const authoredEmitters=view.lighting?.emitters??[];
 if(!Array.isArray(authoredEmitters)||authoredEmitters.length>24||authoredEmitters.some(e=>!e||!tuple(e.position,3)||
    !color(e.color)||!number(e.radius)||e.radius<=0||!number(e.intensity)||e.intensity<0||e.intensity>1||(e.parent!=null&&!ident(e.parent))))
  fail('Invalid ProjectionEmitterParams');
 const channels=hex=>hex.slice(1).match(/../g).map(channel=>parseInt(channel,16));
 const litMaterial=(material,center,normal)=>{
  const facing=scale(normal,1/Math.hypot(...normal));
  const base=ambient+diffuse*Math.max(0,dot(facing,light));
  if(!emitters.length)return shade(material,base);
  const result=channels(material).map(channel=>channel*base);
  for(const source of emitters){
   const delta=sub(source.position,center),distance=Math.hypot(...delta);
   if(distance===0||distance>=source.radius)continue;
   const strength=source.intensity*(1-distance/source.radius)**2*Math.max(0,dot(facing,scale(delta,1/distance)));
   if(strength===0)continue;
   channels(source.color).forEach((value,i)=>{result[i]+=strength*value;});
  }
  return '#'+result.map(value=>Math.round(Math.min(255,value)).toString(16).padStart(2,'0')).join('');
 };
 for(const item of items){
  if(!item||!ident(item.id)||index.has(item.id)||!(item.parent===null||ident(item.parent))||
     !tuple(item.position,3)||!tuple(item.size,3)||item.size.some(v=>v<=0)||!tuple(item.rotation,3)||
     !tuple(item.scale,3)||item.scale.some(v=>v<=0)||!color(item.material)||!color(item.outline)||
     typeof item.label!=='string'||!['solid','group','junction'].includes(item.kind)||!Array.isArray(item.attachments)||
     item.attachments.length>96||!number(item.depth_bias)||!['all','camera'].includes(item.visibility))
   fail('Invalid or duplicate projected part');
  index.set(item.id,item);
 }
 for(const item of items)if(index.get(item.parent)?.kind==='junction')fail('A projected junction cannot contain parts');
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
 const emitters=authoredEmitters.map(source=>source.parent==null?source:
  {...source,position:transform(source.parent)(source.position)});
 const surfaceWorld=({world:[p,q,,s],inward},u,v,d=0)=>
  plus(p,plus(scale(sub(q,p),u),plus(scale(sub(s,p),v),scale(inward,d))));
 const surfacePoint=(surface,u,v,d)=>c.project(surfaceWorld(surface,u,v,d));
 const surfaces=new Map();
 const setPath=(node,commands)=>{
  const {x,y,width,height}=node.NodeParams;
  const point=([u,v])=>[(u-x)/width,(v-y)/height].map(n=>Math.min(1,Math.max(0,n)).toFixed(9)).join(' ');
  Object.assign(node.NodeParams,{shape:'path',vertices:[],
   path:commands.map(([op,...args])=>[op,...args.map(point)].join(' ')).join(' ')});
 };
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
  if(commands)setPath(n,commands);
  Object.assign(n.NodeStyleParams,style,visible?{}:{opacity:0});
  n.metadata={projectionFace:true,projectedOpacity:visible?1:0,projectedLabel:label,projectedFill:style.fill,projectedFillEnd:style.fill_end??null,projectedPaint:Object.fromEntries(generatedPaint.map(key=>[key,n.NodeStyleParams[key]]))};
  const layer={n,owner,depth,points,visible};
  layers.push(layer);
  return layer;
 };
 for(const a of items){
  const t=transform(a.id),prefix=a.id;
  groups.push({a,t});
  if(a.kind!=='solid'&&a.surface_ports?.length)fail('Surface ports require a solid part');
  if(a.kind==='group')continue;
  if(a.kind==='junction'){
   junctions.set(prefix,c.project(t([0,0,0])));
   continue;
  }
  if(shadow?.opacity>0&&a.finish?.opacity!==0){
   const corners=[...faces.top,...faces.bottom].map(p=>t(p.map((v,i)=>v*a.size[i])));
   if(corners.every(p=>p[2]>=shadow.elevation-1e-8)){
    const hull=silhouette(corners.map(([x,y,z])=>c.project([
     x-light[0]*(z-shadow.elevation)/light[2],y-light[1]*(z-shadow.elevation)/light[2],shadow.elevation
    ])));
    if(hull.length>=3){
     const item=polygon(prefix+'.cast-shadow','',hull,{fill:shadow.color,fill_opacity:shadow.opacity,
      border_width:0,shadow:false},prefix,0);
     layers.pop();
     item.n.NodeParams.z_index=shadow.layer;
     item.n.metadata.projectedShadow=prefix;
     shadows.push(item.n);
    }
   }
  }
  const visible=new Map(),seen=new Set();
  surfaces.set(prefix,visible);
  for(const [name,points] of Object.entries(faces)){
   const w=points.map(p=>t(p.map((v,i)=>v*a.size[i]))),p=w.map(c.project);
   const normal=cross(sub(w[1],w[0]),sub(w[2],w[1])),center=scale(w.reduce(plus),.25);
   const eye=view.mode==='perspective'?sub(plus(view.focus,scale(c.eye,view.distance)),center):c.eye;
   const front=dot(normal,eye)>0;
   const active=front||a.visibility==='all';
   const depth=p.reduce((s,v)=>s+v[2],0)/4+a.depth_bias;
   const axis=points[0].findIndex((value,i)=>points.every(p=>p[i]===value));
   const opposite=[...points[0]];
   opposite[axis]=1-opposite[axis];
   const inward=sub(t(opposite.map((v,i)=>v*a.size[i])),w[0]);
   const occluder=front&&(a.finish?.opacity??1)===1?{points:p,owner:prefix,extent:extent(p),
    depth:p.reduce((sum,v)=>sum+v[2],0)/4}:null;
   if(occluder)occluders.push(occluder);
   const material=litMaterial(a.material,center,normal);
   const layer=polygon(prefix+'.'+name,name==='top'?a.label:'',p,{
    ...materialStyle(a,normal,material,p),border_width:.9,shadow:false
   },prefix,depth,active);
   visible.set(name,{world:w,inward,depth,active,layer,occluder});
  }
  const ports=a.surface_ports??[];
  if(!Array.isArray(ports)||ports.length>32)fail('Use up to 32 surface ports per solid');
  for(const port of ports){
   const face=visible.get(port?.face),id=prefix+'.'+port?.id;
   if(!face||!ident(port.id)||!ident(id)||Object.hasOwn(faces,port.id)||
      seen.has(port.id)||index.has(id)||!tuple(port.uv,2)||!port.uv.every(unit)||!color(port.color))
    fail('Invalid or duplicate SurfacePort');
   seen.add(port.id);
   const point=surfacePoint(face,...port.uv),n=newNode(id,'');
   // A left-midpoint native connection site coincides with the projected UV point.
   Object.assign(n.NodeParams,{shape:'path',x:point[0],y:point[1]-15,width:36,height:30,
    path:'M 0 .5 L .083333333 .4 L .166666667 .5 L .083333333 .6 Z'});
   Object.assign(n.NodeStyleParams,{fill:port.color,border_color:port.color,shadow:false});
   n.ports.push({id:'surface',side:'left',offset:.5,label:'',direction:'both',
    value_type:'',max_connections:null});
   n.metadata={projectedSurfacePort:true,projectedLabel:'',projectedOpacity:face.active?1:0,
    projectedPaint:{fill:port.color,border_color:port.color}};
   surfacePorts.set(id,{n,point,owner:prefix,active:face.active,occluder:face.occluder});
  }
  const attachments=[...a.attachments];
  const circuits=a.circuits??[];
  if(!Array.isArray(circuits)||circuits.length>4)fail('Use up to four surface circuits per solid');
  for(const circuit of circuits){
   if(!circuit||!ident(circuit.id)||!visible.has(circuit.face)||!rectangle(circuit.rect)||
      !Number.isInteger(circuit.branches)||circuit.branches<2||circuit.branches>8||!color(circuit.color))
    fail('Invalid CircuitParams');
   const [x,y,w,h]=circuit.rect;
   const place=(suffix,rect,path,fillOpacity=0)=>{
    const [u,v,width,height]=rect;
    attachments.push({id:circuit.id+'.'+suffix,face:circuit.face,
     rect:[x+u*w,y+v*h,width*w,height*h],path,label:'',label_angle:0,
     fill:circuit.color,outline:circuit.color,fill_opacity:fillOpacity});
   };
   place('bus',[.13,.08,.74,.84],'M .5 0 L .5 1');
   for(let i=0;i<circuit.branches;i++){
    const lane=.1+.76*i/(circuit.branches-1),left=i%2===0;
    place('trace-'+i,[.13,lane,.74,.035],left?'M .5 1 L .3 1 L .21 .1 L .02 .1':'M .5 1 L .7 1 L .79 .1 L .98 .1');
    place('via-'+i,[.48,lane+.018,.04,.035],'M .5 0 L 1 .5 L .5 1 L 0 .5 Z',1);
    place('pad-'+i,[left?.11:.83,lane-.006,.06,.046],'M .17 0 L .83 0 L 1 .25 L 1 .75 L .83 1 L .17 1 L 0 .75 L 0 .25 Z',1);
   }
  }
  if(a.equipment!==null&&a.equipment!==undefined){
   const {kind,bays,face,bay_kinds:bayKinds=[],waveform=[],waveform_domain:domain=[0,1],displays=[],
    bay_gap:gap=.28,panel_fill:panelFill='#203957',bay_inset:inset=.12,recess=0,
    bay_depth:bayDepth=0,module_scale:moduleScale=[1,1]}=a.equipment;
   const types=['compute','storage','network','power'];
   if(!types.includes(kind)||!Number.isInteger(bays)||bays<1||bays>12||!visible.has(face)||
      !Array.isArray(bayKinds)||(bayKinds.length!==0&&bayKinds.length!==bays)||!bayKinds.every(v=>types.includes(v))||
      !number(gap)||gap<0||gap>.75||!number(inset)||inset<.08||inset>.35||
      !number(recess)||recess<0||recess>.24||!number(bayDepth)||bayDepth<0||bayDepth>.3||
      !tuple(moduleScale,2)||moduleScale.some(value=>value<.35||value>1.4)||
      !color(panelFill)||!tuple(domain,2)||
      domain[1]<=domain[0]||!Number.isFinite(domain[1]-domain[0])||!Array.isArray(waveform)||waveform.length>64||
      waveform.length===1||!waveform.every(v=>number(v)&&v>=domain[0]&&v<=domain[1])||
      (waveform.length>0&&!(bayKinds.length?bayKinds.includes('power'):kind==='power')))
    fail('Invalid EquipmentParams');
   const add=(id,rect,fill,outline,label='',path='',fill_opacity=1)=>
    attachments.push({id,face,rect,fill,outline,label,label_angle:0,path,fill_opacity});
   const hues={compute:'#7BD5FF',storage:'#7FE2B1',network:'#BAA3FA',power:'#FBC071'};
   if(!Array.isArray(displays))fail('Invalid EquipmentParams displays');
   const instruments=new Map();
   for(const d of displays){
    if(!d||!Number.isInteger(d.bay)||d.bay<1||d.bay>bays||instruments.has(d.bay)||
       !['gauge','counter','status','waveform'].includes(d.kind)||!Array.isArray(d.values)||
       !tuple(d.domain,2)||d.domain[1]<=d.domain[0]||!Number.isFinite(d.domain[1]-d.domain[0])||
       !d.values.every(v=>number(v)&&v>=d.domain[0]&&v<=d.domain[1])||
       typeof d.text!=='string'||d.text.length>24||!color(d.color)||
       (d.kind==='status'?d.values.length!==0||!d.text:d.kind==='waveform'?d.values.length<2||d.values.length>64:d.values.length!==1))
     fail('Invalid InstrumentParams');
    instruments.set(d.bay,d);
   }
   const step=.76/bays;
   const wave=waveform.length?waveform.map((v,i)=>
    (i?'L':'M')+' '+i/(waveform.length-1)+' '+(1-(v-domain[0])/(domain[1]-domain[0]))).join(' '):'';
   const housing=visible.get(face);
   const openings=[];
   const bezel=[.06,.06,.88,.88];
   if(!bayDepth)add('bezel',bezel,'#101E34','#527799');
   for(let i=0;i<bays;i++){
    const kind=bayKinds[i]??a.equipment.kind,ink=hues[kind];
    const y=.12+i*step,h=step*(1-gap);
    const start=attachments.length;
    add('bay-'+i,[.12,y,.76,h],panelFill,ink);
    if(recess&&!bayDepth){
     add('recess-shadow-'+i,[.12,y,.76,h],shade(panelFill,.46),shade(ink,.48),'',
      `M 0 0 L 1 0 L ${1-recess} ${recess} L ${recess} ${recess} L ${recess} ${1-recess} L 0 1 Z`);
     add('recess-rim-'+i,[.12,y,.76,h],shade(panelFill,1.55),shade(ink,.78),'',
      `M 1 0 L 1 1 L 0 1 L ${recess} ${1-recess} L ${1-recess} ${1-recess} L ${1-recess} ${recess} Z`);
    }
    const count=kind==='network'?5:kind==='storage'?3:2;
    for(let j=0;j<count;j++){
     const width=.078*moduleScale[0],height=h*.52*moduleScale[1];
     add('module-'+i+'-'+j,[.209+j*.115-width/2,y+h*.49-height/2,width,height],
      kind==='storage'?'#35546B':'#15273F',ink);
    }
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
    const display=instruments.get(i+1);
    if(display){
     const {kind,values,domain,text,color}=display;
     const normalize=v=>(v-domain[0])/(domain[1]-domain[0]);
     const path=kind==='waveform'?values.map((v,j)=>(j?'L':'M')+' '+j/(values.length-1)+' '+(1-normalize(v))).join(' '):
      kind==='gauge'&&normalize(values[0])>0?closedPath([[0,.2],[normalize(values[0]),.2],[normalize(values[0]),.8],[0,.8]]):'';
     add('display-'+i,[.44,y+h*.14,.32,h*.72],'#071521',color,
      kind==='counter'?(text||String(values[0])):kind==='status'?text:'');
     attachments.at(-1).fontSize=6;
     if(path||kind==='gauge')add('display-mark-'+i,[.46,y+h*.26,.28,h*.48],color,color,'',
      path||'M 0 .2 L 0 .8',kind==='gauge'&&path?1:0);
    }
    const span=(1-2*inset)/.76;
    const opening=[[inset,y],[1-inset,y],[1-inset,y+h],[inset,y+h]];
    if(bayDepth)openings.push(opening);
    for(const detail of attachments.slice(start)){
     detail.rect[0]=inset+(detail.rect[0]-.12)*span;
     detail.rect[2]*=span;
     if(bayDepth){detail.opening=opening;detail.recessDepth=bayDepth;}
    }
    if(bayDepth){
     const at=(u,v,d)=>surfacePoint(housing,u,v,d);
     const rim=opening.map(([u,v])=>at(u,v,0)),floor=opening.map(([u,v])=>at(u,v,bayDepth));
     for(let side=0;side<4;side++){
      const next=(side+1)%4, wall=[rim[side],rim[next],floor[next],floor[side]];
      const visibleWall=housing.active&&Math.abs(turn(...wall.slice(0,3)))>=1e-8;
      const layer=polygon(prefix+'.well-'+i+'-'+side,'',wall,{fill:shade(panelFill,[.48,.7,1.25,.58][side]),
       border_width:0,shadow:false},prefix,housing.depth+.0002+side*1e-8,visibleWall);
      layer.aperture=rim;
      if(visibleWall){
       const silhouette=apertureClip(wall,rim);
       if(silhouette.length)occluders.push({points:silhouette,owner:prefix,extent:extent(silhouette)});
      }
     }
    }
   }
   if(bayDepth){
    const [x,y,w,h]=bezel;
    const path=closedPath([[0,0],[1,0],[1,1],[0,1]])+' '+openings.map(opening=>
     closedPath([...opening].reverse().map(([u,v])=>[(u-x)/w,(v-y)/h]))).join(' ');
    add('bezel',bezel,'#101E34','#527799','',path);
    const shell=housing.layer;
    const points=[[0,0],[1,0],[1,1],[0,1]];
    const commands=[points,...openings.map(opening=>[...opening].reverse())].flatMap(loop=>[
     ...loop.map(([u,v],i)=>[i?'L':'M',surfacePoint(housing,u,v)]),['Z']
    ]);
    setPath(shell.n,commands);
    if(housing.occluder){
     occluders.splice(occluders.indexOf(housing.occluder),1);
     const addOccluder=points=>occluders.push({points,owner:prefix,extent:extent(points)});
     const rect=(left,top,right,bottom,depth=0)=>[[left,top],[right,top],[right,bottom],[left,bottom]]
      .map(([u,v])=>surfacePoint(housing,u,v,depth));
     let top=0;
     for(const [[u,v],,,[,bottom]] of openings){
      if(v>top)addOccluder(rect(0,top,1,v));
      addOccluder(rect(0,v,u,bottom));
      addOccluder(rect(1-u,v,1,bottom));
      addOccluder(rect(u,v,1-u,bottom,bayDepth));
      top=bottom;
     }
     if(top<1)addOccluder(rect(0,top,1,1));
    }
   }
  }
  for(const d of attachments){
   const f=visible.get(d.face),path=vectorCommands(d.path??''),opacity=d.fill_opacity??1;
   if(!ident(d.id)||seen.has(d.id)||Object.hasOwn(faces,d.id)||!f||!rectangle(d.rect)||
      !color(d.fill)||!color(d.outline)||typeof d.label!=='string'||!number(d.label_angle)||Math.abs(d.label_angle)>180||
      path===null||!number(opacity)||opacity<0||opacity>1)
    fail('Invalid projected surface attachment');
   seen.add(d.id);
   const [u,v,w,h]=d.rect;
   const at=(x,y)=>surfacePoint(f,x,y,d.recessDepth);
   const commands=path.length?path.map(([op,...xy])=>{
    const points=[];
    for(let i=0;i<xy.length;i+=2)points.push(at(u+w*xy[i],v+h*xy[i+1]));
    return [op,...points];
   }):null;
   const layer=polygon(prefix+'.'+d.id,d.label,[at(u,v),at(u+w,v),at(u+w,v+h),at(u,v+h)],{fill:d.fill,fill_opacity:opacity,
    border_color:d.outline,border_width:.7,label_angle:d.label_angle,font_size:d.fontSize??10,shadow:false},prefix,f.depth+.00001+seen.size*1e-8,f.active,commands);
   if(d.opening)layer.aperture=d.opening.map(([u,v])=>surfacePoint(f,u,v));
  }
 }
 if(view.occlusion!==undefined&&!['painter','opaque'].includes(view.occlusion))fail('Invalid projected occlusion mode');
 {

  // Cover larger pieces with nearer faces first. This changes only the order
  // of subtraction, not the per-point depth comparison.
  const foreground=occluders.slice().sort((a,b)=>b.depth-a.depth);
  for(const item of layers){
   if(!item.visible)continue;
   let pieces=item.aperture?[apertureClip(item.points,item.aperture)].filter(p=>p.length):[item.points];
   if(item.aperture&&!pieces.length){
    item.n.NodeStyleParams.opacity=0;
    item.n.metadata.projectedOpacity=0;
    continue;
   }
   const box=extent(item.points);
   const depthFloor=Math.min(...item.points.map(depth));
   for(const front of view.occlusion==='opaque'?foreground:[]){
    if(front.owner===item.owner||!intersects(box,front.extent)||
       front.points.every(point=>depth(point)<=depthFloor+1e-8))continue;
    pieces=pieces.flatMap(piece=>intersects(extent(piece),front.extent)?
     subtractForeground(piece,item.points,front.points,depth):[piece]);
    if(pieces.length>384)fail('Projected face exceeds 384 occlusion fragments');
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
   if(!vectorCommands(g.clip_path))fail('Projected face exceeds editable clip path capacity');
  }
 }
 // Paint order remains deterministic for unconstrained or coplanar surfaces.
 layers.sort((a,b)=>a.depth-b.depth||a.n.id.localeCompare(b.n.id,'en'));
 const visibleLayers=layers.filter(v=>v.n.metadata.projectedOpacity!==0);
 const layer=view.layer??0;
 const step=view.layer_step??1,first=layer-Math.floor(visibleLayers.length/2)*step;
 if(!Number.isInteger(layer)||layer< -1000||layer>1000||!number(step)||step<=0||step>1||
    layers.length>1950||first< -1000||first+visibleLayers.length*step>1001)
  fail('Projected scene exceeds native layer capacity');
 for(const v of layers)v.n.NodeParams.z_index=-1000;
 visibleLayers.forEach((v,i)=>{v.n.NodeParams.z_index=Math.round(first+i*step);});
 const byParent=new Map(groups.map(({a,t})=>[a.id,{a,t,parts:[],children:[]}]));
 for(const v of layers)byParent.get(v.owner).parts.push(v.n);
 for(const port of surfacePorts.values()){
  const {n,point,owner,active,occluder}=port;
  const hidden=!active||occluders.some(front=>front!==occluder&&pointHidden(point,front.points,depth));
  n.metadata.projectedOpacity=hidden?0:1;
  n.NodeStyleParams.opacity=hidden?0:1;
  n.NodeParams.z_index=995;
  byParent.get(owner).parts.push(n);
 }
 for(const g of byParent.values())if(g.a.parent!==null)byParent.get(g.a.parent).children.push(g);
 const output=[...shadows];
 function group(g){
  const descendants=g.children.map(group);
  const origin=c.project(g.t([0,0,0]));
  const boxes=[...g.parts.map(n=>n.NodeParams),...descendants.map(n=>n.NodeParams)];
  const points=boxes.flatMap(b=>[[b.x,b.y],[b.x+b.width,b.y+b.height]]);
  const [x,y,width,height]=bounds(points.length?points:[origin]);
  const parent=newNode(g.a.id,g.a.kind==='solid'?'':g.a.label);
  Object.assign(parent.NodeParams,{shape:'group',x,y,width,height});
  Object.assign(parent.NodeStyleParams,{fill_opacity:0,border_width:0,shadow:false});
  if(g.a.kind==='junction'){
   const radius=Math.min(15,g.a.size[0]/2);
   const ring=[[0,-1],[.71,-.71],[1,0],[.71,.71],[0,1],[-.71,.71],[-1,0],[-.71,-.71]];
   Object.assign(parent.NodeParams,{shape:'path',x:origin[0]-18,y:origin[1]-15,width:36,height:30,z_index:995,
    path:closedPath(ring.map(([x,y])=>[(18+x*radius)/36,(15+y*radius)/30]))});
   Object.assign(parent.NodeStyleParams,{fill:g.a.material,fill_opacity:1,border_color:g.a.outline,border_width:1.3});
  }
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
 if(!Array.isArray(routes)||routes.length>96)fail('Use up to 96 projected routes');
 for(const route of routes){
  const waypoints=route?.surface_points??[], authored=route?.points;
  if(!Array.isArray(waypoints))fail('Invalid surface waypoints');
  const followsSurface=waypoints.length>0;
  const source=surfacePorts.get(route?.source),target=surfacePorts.get(route?.target);
  const anchored=Boolean(source||target);
  const anchors=Number(Boolean(source))+Number(Boolean(target));
  if(!route||!ident(route.id)||routeIDs.has(route.id)||!ident(route.source)||!ident(route.target)||
     !Array.isArray(authored)||(followsSurface?authored.length!==0||route.parent!==null||
      anchored||waypoints.length<2||waypoints.length>32:
      authored.length+anchors<2||authored.length>32||!authored.every(p=>tuple(p,3)))||
     !color(route.color)||!number(route.width)||route.width<.5||route.width>15||
     (route.glow!=null&&(!number(route.glow)||route.glow<0||route.glow>20))||
     (route.end_color!=null&&!color(route.end_color))||
     (route.parent!==null&&!index.has(route.parent)))
   fail('Invalid projected route');
  routeIDs.add(route.id);
  const t=route.parent===null?p=>p:transform(route.parent);
  const spatial=followsSurface?waypoints.map(point=>{
   const f=surfaces.get(point?.part)?.get(point?.face);
   if(!f||!tuple(point.uv,2)||point.uv.some(value=>value<0||value>1))fail('Invalid surface waypoint');
   return surfaceWorld(f,...point.uv);
  }):authored.map(t);
  const seams=new Set();
  for(let i=1;i<waypoints.length;i++){
   const a=waypoints[i-1],b=waypoints[i];
   if(a.part===b.part&&a.face===b.face)continue;
   if(Math.hypot(...sub(spatial[i],spatial[i-1]))>1e-8)fail('Surface changes require coincident seam waypoints');
   seams.add(i-1);
  }
  if(followsSurface&&(junctions.has(route.source)||junctions.has(route.target)))
   fail('Surface routes require native face or attachment endpoints');
  const points=spatial.map(c.project);
  if(source)points.unshift(source.point);
  if(target)points.push(target.point);
  if(junctions.has(route.source))points[0]=junctions.get(route.source);
  if(junctions.has(route.target))points[points.length-1]=junctions.get(route.target);
  for(let i=0;i<points.length-1;i++){
   if(seams.has(i)||(followsSurface&&!surfaces.get(waypoints[i].part).get(waypoints[i].face).active))continue;
   const a=points[i],b=points[i+1];
   const box=extent([a,b]),floor=Math.min(depth(a),depth(b));
   const candidates=occluders.filter(face=>face.extent.every(([lo,hi],axis)=>hi>=box[axis][0]&&lo<=box[axis][1])&&
    face.points.some(point=>depth(point)>floor+1e-9));
   visibleIntervals(a,b,candidates.map(face=>face.points),depth).forEach(([from,to],j)=>{
    const start=lerp(a,b,from),end=lerp(a,b,to);
    const [x,y,width,height]=bounds([start,end]);
    const point=p=>[(p[0]-x)/width,(p[1]-y)/height].join(' ');
    const n=newNode(route.id+'.segment-'+i+'-'+j,'');
    Object.assign(n.NodeParams,{x,y,width,height,shape:'path',z_index:990,path:'M '+point(start)+' L '+point(end)});
    // Use the position along the authored route so a hidden gap never restarts the gradient.
    const startColor=route.end_color?mix(route.color,route.end_color,(i+from)/(points.length-1)):route.color;
    const endColor=route.end_color?mix(route.color,route.end_color,(i+to)/(points.length-1)):null;
    Object.assign(n.NodeStyleParams,{border_color:startColor,border_width:route.width,fill_opacity:0,shadow:false,
     glow_color:route.glow?startColor:null,glow_radius:route.glow??0,stroke_end:endColor});
    n.metadata={projectedRouteSegment:route.id,interval:[from,to],projectedPaint:
     Object.fromEntries([...generatedPaint,'glow_color','glow_radius','border_width'].map(key=>[key,n.NodeStyleParams[key]]))};
    output.push(n);
   });
  }
  const edge=newEdge(route.id,route.source,route.target,source?'surface':null,target?'surface':null);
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
 const old=new Set(doc.nodes.filter(n=>n.metadata?.projectedPart&&(n.NodeParams.shape==='group'||n.metadata.projectedPart.kind==='junction')).map(n=>n.id));
 const generated=new Map(nodes.map(n=>[n.id,n]));
 const owned=n=>old.has(n.id)||n.metadata?.projectedSurfacePort===true||typeof n.metadata?.projectedRouteSegment==='string'||old.has(n.metadata?.projectedShadow)||(old.has(n.NodeParams.parent)&&n.metadata?.projectionFace===true);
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
  if(!next.metadata.projectedSurfacePort)next.ports=n.ports;
  next.metadata={...n.metadata,...next.metadata};
  if(!next.metadata.projectedPart){
   const previous=n.metadata;
   const previousOpacity=previous.projectedOpacity===0?0:previous.authoredOpacity??1;
   const authoredOpacity=n.NodeStyleParams.opacity!==previousOpacity?n.NodeStyleParams.opacity:previous.authoredOpacity??1;
   next.metadata.authoredOpacity=authoredOpacity;
   const priorPaint=previous.projectedPaint??{fill:previous.projectedFill,fill_end:previous.projectedFillEnd};
   const retainedStyle={...n.NodeStyleParams,opacity:hidden?0:authoredOpacity};
   for(const key of Object.keys(priorPaint)){
    if(Object.hasOwn(priorPaint,key)&&retainedStyle[key]===priorPaint[key])retainedStyle[key]=next.NodeStyleParams[key];
   }
   next.NodeStyleParams=retainedStyle;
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
