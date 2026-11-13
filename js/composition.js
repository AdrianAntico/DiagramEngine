import {defaults, fail, newEdge, newNode, record, sectorSegments} from './model';

const range=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const hex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const idPart=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,65}$/.test(id);
function paint(fill,border,glow=0){
 return {...defaults('NodeStyleParams'),fill,border_color:border,border_width:1,shadow:false,
         glow_color:glow?border:null,glow_radius:glow};
}
function node(id,label,geometry,style){
 const n=newNode(id,label);
 Object.assign(n.NodeParams,geometry);
 Object.assign(n.NodeStyleParams,style);
 record(n.NodeParams,'NodeParams');
 record(n.NodeStyleParams,'NodeStyleParams');
 return n;
}
function polarElements({id,x,y,diameter,scales,readings,placements,z_index}){
 if(!Array.isArray(scales)||scales.length>12||!Array.isArray(readings)||readings.length>48||
    !Array.isArray(placements)||placements.length>120)fail('Invalid radial instrument elements');
 const nodes=[],seen=new Set();
 const key=value=>{
  if(!idPart(value)||seen.has(value))fail('Invalid or duplicate polar element ID');
  seen.add(value);
  return id+'.polar.'+value;
 };
 const point=(radius,angle)=>{
  const a=angle*Math.PI/180;
  return [.5+radius*Math.cos(a)/2,.5+radius*Math.sin(a)/2];
 };
 const format=point=>point.map(value=>Math.min(1,Math.max(0,value)).toFixed(9)).join(' ');
 const angle=(s,i)=>s.start+s.sweep*i/s.divisions;
 const orientation=a=>((a+180)%180+180)%180-90;
 const place=(n,r,a,rotate)=>{
  const [u,v]=point(r,a),g=n.NodeParams;
  g.x=x+u*diameter-g.width/2;
  g.y=y+v*diameter-g.height/2;
  if(rotate)n.NodeStyleParams.label_angle=orientation(a);
  nodes.push(n);
 };
 for(const p of placements){
  if(!p||!p.node?.NodeParams||!p.node?.NodeStyleParams||p.node.NodeParams.parent!==null||
     !range(p.radius,0,2)||!range(p.angle,-360,360)||typeof p.tangent!=='boolean')
   fail('Invalid PolarPlacement');
  const n=structuredClone(p.node);
  key(n.id);
  place(n,p.radius,p.angle,p.tangent);
 }
 for(const s of scales){
  if(!s||!range(s.radius,.1,1)||!range(s.start,-360,360)||!range(s.sweep,1,360)||
     !Number.isInteger(s.divisions)||!range(s.divisions,2,144)||
     !Number.isInteger(s.major_every)||!range(s.major_every,1,s.divisions)||
     !range(s.tick_length,.005,.2)||s.tick_length>=s.radius||!hex(s.color)||
     !Array.isArray(s.labels)||!s.labels.every(v=>typeof v==='string'&&v.length<=36)||
     s.labels.length>Math.floor((s.divisions-(s.sweep===360?1:0))/s.major_every)+1||
     !range(s.label_radius,0,2)||!range(s.font_size,5,32)||typeof s.arc!=='boolean'||typeof s.arc_caption!=='string'||Array.from(s.arc_caption).length>48)fail('Invalid PolarScaleParams');
  const prefix=key(s.id), paths=[[],[]],count=s.divisions+(s.sweep===360?0:1);
  for(let i=0;i<count;i++){
   const a=angle(s,i),major=i%s.major_every===0;
   const inner=s.radius-s.tick_length*(major?1:.56);
   paths[Number(major)].push('M '+format(point(inner,a))+' L '+format(point(s.radius,a)));
   const label=major?s.labels[i/s.major_every]:null;
   if(label){
    const n=node(prefix+'.label-'+i,label,{width:Math.max(36,s.font_size*label.length*.67),height:30,z_index:z_index+2},
     {...paint(null,s.color),fill_opacity:0,border_width:0,color:s.color,font_size:s.font_size});
    place(n,s.label_radius,a,true);
   }
  }
  const glyphs=Array.from(s.arc_caption);
  if(glyphs.length){
   const spacing=s.font_size*1.22/(diameter*s.label_radius/2)*180/Math.PI;
   if(!Number.isFinite(spacing)||spacing*glyphs.length>Math.min(160,s.sweep))
    fail('Polar arc caption does not fit the scale');
   const middle=s.start+s.sweep/2;
   const leftToRight=Math.sin(middle*Math.PI/180)<=0;
   glyphs.forEach((glyph,i)=>{
    if(glyph===' ')return;
    const a=middle+(leftToRight?1:-1)*(i-(glyphs.length-1)/2)*spacing;
    const n=node(prefix+'.glyph-'+i,glyph,{width:36,height:30,z_index:z_index+2},
     {...paint(null,s.color),fill_opacity:0,border_width:0,color:s.color,font_size:s.font_size});
    place(n,s.label_radius,a,true);
   });
  }
  if(s.arc){
   const arc=sectorSegments(s.start,s.sweep,0).filter(command=>command[0]==='M'||command[0]==='C');
   const path=arc.map(([op,...coords])=>op+' '+coords.map(v=>Math.min(1,Math.max(0,.5+(v-.5)*s.radius)).toFixed(9)).join(' ')).join(' ');
   nodes.push(node(prefix+'.arc','',{x,y,width:diameter,height:diameter,shape:'path',path,z_index},
    {...paint(null,s.color),fill_opacity:0,border_width:.7}));
  }
  paths.forEach((path,i)=>{
   if(path.length)nodes.push(node(prefix+'.ticks-'+i,'',{x,y,width:diameter,height:diameter,shape:'path',
    path:path.join(' '),z_index:z_index+1},{...paint(null,s.color),fill_opacity:0,border_width:i?1.35:.6}));
  });
 }
 for(const r of readings){
  if(!r||!range(r.radius,.1,1)||!range(r.thickness,.005,r.radius)||!range(r.start,-360,360)||
     !range(r.sweep,1,360)||!Array.isArray(r.domain)||r.domain.length!==2||!r.domain.every(Number.isFinite)||
     !(r.domain[1]>r.domain[0])||!Number.isFinite(r.domain[1]-r.domain[0])||!range(r.value,...r.domain)||
     !hex(r.color)||typeof r.caption!=='string'||r.caption.length>36)fail('Invalid PolarReadingParams');
  const prefix=key(r.id),size=diameter*r.radius,offset=(diameter-size)/2;
  if(size<36)fail('Polar readout diameter must be at least 36 pixels');
  const fraction=(r.value-r.domain[0])/(r.domain[1]-r.domain[0]);
  const geometry={x:x+offset,y:y+offset,width:size,height:size,shape:'sector',
   sector_start:((r.start%360)+360)%360,sector_inner:Math.min(.99,1-r.thickness/r.radius),z_index};
  nodes.push(node(prefix+'.track','',{...geometry,sector_sweep:r.sweep},
   {...paint(r.color,r.color),fill_opacity:.13,border_width:0}));
  const reading=node(prefix+'.value','',{...geometry,sector_sweep:Math.max(.01,r.sweep*fraction),z_index:z_index+1},
   {...paint(r.color,r.color,2),opacity:fraction===0?0:1,border_width:0});
  reading.metadata={value:r.value,domain:r.domain};
  nodes.push(reading);
  if(r.caption){
   const label=node(prefix+'.readout',r.caption,{width:100,height:30,z_index:z_index+3},
    {...paint(null,r.color),fill_opacity:0,border_width:0,color:r.color,font_size:12});
   place(label,Math.max(0,r.radius-r.thickness-.07),r.start+r.sweep*.5,false);
  }
 }
 return nodes;
}

export function radialInstrument({id,x,y,diameter,segments,rings,gap,start,inner,colors,border,glow,z_index,
 scales=[],readings=[],placements=[]}){
 if(!idPart(id)||!range(start,-360,360)||!range(glow,0,28)||!range(diameter,36,4000)||!Number.isInteger(segments)||!range(segments,1,96)||
    !Number.isInteger(rings)||!range(rings,0,16)||!range(inner,0,.94)||!range(gap,0,360/segments-.01)||
    !Array.isArray(colors)||!colors.length||colors.length>96||!colors.every(hex)||!hex(border))
  fail('Invalid radial instrument dimensions, spacing, identity, or colors');
 const nodes=[],pitch=rings?(1-inner)/rings:0,angle=360/segments;
 for(let ring=0;ring<rings;ring++){
  const radius=inner+pitch*(ring+1),box=diameter*radius,inset=(diameter-box)/2;
  if(box<36)fail('Innermost ring diameter must be at least 36 diagram pixels');
  for(let i=0;i<segments;i++){
   const begin=((start+i*angle+gap/2)%360+360)%360;
   nodes.push(node(id+'.'+(ring+1)+'.'+(i+1),'',{x:x+inset,y:y+inset,width:box,height:box,
     shape:'sector',sector_start:begin,sector_sweep:angle-gap,
     sector_inner:Math.min(.99,(radius-pitch*.84)/radius),z_index},paint(colors[i%colors.length],border,glow)));
  }
 }
 nodes.push(...polarElements({id,x,y,diameter,scales,readings,placements,z_index}));
 return {nodes,edges:[]};
}
export function isometricBlock({id,label,x,y,width,depth,height,top,left,right,border,glow,z_index,slots,detail='plain',tiers=1,bevel=0,grouped=false}){
 if(!idPart(id)||!range(glow,0,28)||typeof label!=='string'||!range(width,72,4000)||!range(depth,36,2000)||
    !range(height,1,2000)||!Number.isInteger(slots)||!range(slots,0,12)||
    !Number.isInteger(tiers)||!range(tiers,1,8)||!range(bevel,0,40)||typeof grouped!=='boolean'||!['plain','equipment'].includes(detail)||![top,left,right,border].every(hex))fail('Invalid isometric block dimensions, identity, or colors');
 const sideHeight=depth/2+height,sideBox=Math.max(30,sideHeight),a=depth/2/sideBox,b=height/sideBox,c=sideHeight/sideBox;
 const face=(suffix,xx,yy,w,h,vertices,fill,z,caption='',radius=0)=>node(suffix? id+'.'+suffix:id,caption,
   {x:xx,y:yy,width:w,height:h,shape:'polygon',vertices,z_index:z},paint(fill,border,radius));
 const nodes=[
  face('left',x,y+depth/2,width/2,sideBox,[[0,0],[1,a],[1,c],[0,b]],left,z_index),
  face('right',x+width/2,y+depth/2,width/2,sideBox,[[0,a],[1,0],[1,b],[0,c]],right,z_index),
  face('',x,y,width,depth,[[0,.5],[.5,0],[1,.5],[.5,1]],top,z_index+1,label,glow),
 ];
 // Tiers are drawn in local coordinates below the equipment cap.
 // Render each separator as a native face so it remains independently editable.
 if(tiers>1||bevel>0){
  const lip=Math.min(bevel,height/(tiers*3));
  for(let i=0;i<tiers;i++){
   const shift=i*height/tiers, band=Math.max(1,lip),h=Math.max(30,depth/2+band);
   const d=depth/2/h,b=band/h;
   const lift=shift+depth/2;
   nodes.push(face('seam.'+(i+1)+'.left',x,y+lift,width/2,h,[[0,0],[1,d],[1,d+b],[0,b]],border,z_index+2));
   nodes.push(face('seam.'+(i+1)+'.right',x+width/2,y+lift,width/2,h,[[0,d],[1,0],[1,b],[0,d+b]],border,z_index+2));
  }
  if(bevel>0){
   const cap=nodes[2].NodeStyleParams;
   Object.assign(cap,{stroke_end:right,fill_end:left,fill_angle:70,halo_color:border,halo_radius:Math.min(20,glow+4)});
   for(const n of nodes.slice(0,2))Object.assign(n.NodeStyleParams,{fill_end:right,stroke_end:top,fill_angle:120});
  }
 }
 for(let i=0;i<slots;i++){
  const start=(i+.55)*height/(slots+.5),thickness=Math.min(3,height/(slots+2)/3);
  const mark=width/2*.72,w=Math.max(36,mark),h=Math.max(30,depth*.36+thickness);
  const slope=depth*.36/h,line=thickness/h,end=mark/w;
  nodes.push(face('slot.'+(i+1),x+width*.065,y+depth*.565+start,w,h,[[0,0],[end,slope],[end,slope+line],[0,line]],border,z_index+2));
 }
 if(detail==='equipment'){
  // Project a local unit-square motif onto each visible face. A motif is one
  // editable compound path, regardless of how many grooves or lamps it has.
  const surface=(suffix,xx,yy,w,h,project,paths,color,opacity)=>{
   const boxW=Math.max(36,w),boxH=Math.max(30,h);
   const point=pair=>project(...pair).map((v,i)=>Number(Math.max(0,Math.min(1,v*(i?h/boxH:w/boxW))).toFixed(8))).join(' ');
   const path=paths.map(line=>line.map((pair,i)=>(i?'L ':'M ')+point(pair)).join(' ')).join(' ');
   nodes.push(node(id+'.'+suffix,'',{x:xx,y:yy,width:boxW,height:boxH,shape:'path',path,z_index:z_index+3},
    {...paint(null,color),border_width:.68,fill_opacity:0,opacity}));
  };
  const leftMap=(u,v)=>[u,(u*depth/2+v*height)/sideBox];
  const rightMap=(u,v)=>[u,((1-u)*depth/2+v*height)/sideBox];
  const topMap=(u,v)=>[(u+v)/2,(1+u-v)/2];
  const bezel=[[.10,.09],[.90,.09],[.90,.91],[.10,.91],[.10,.09]];
  const vents=Array.from({length:8},(_,i)=>{const u=.17+i*.085;return [[u,.18],[u,.80]];});
  const rails=[.18,.38,.58,.78].map(v=>[[.20,v],[.79,v]]);
  const square=k=>[[k,k],[1-k,k],[1-k,1-k],[k,1-k],[k,k]];
  const lamps=[.22,.42,.62,.82].map(v=>[[.82,v],[.87,v]]);
  surface('bezel',x,y+depth/2,width/2,sideBox,leftMap,[bezel,...rails],border,.62);
  surface('lamps',x,y+depth/2,width/2,sideBox,leftMap,lamps,'#CDF8FF',.9);
  surface('vents',x+width/2,y+depth/2,width/2,sideBox,rightMap,[bezel,...vents],border,.52);
  surface('lid',x,y,width,depth,topMap,[square(.12),square(.25),square(.36)],border,.7);
 }
 if(grouped){
  const groupId=id+'.assembly';
  const group=node(groupId,'',{x,y,width:Math.max(...nodes.map(n=>n.NodeParams.x+n.NodeParams.width-x)),
   height:Math.max(...nodes.map(n=>n.NodeParams.y+n.NodeParams.height-y)),shape:'group',z_index},
   {...paint(null,null),border_width:0,fill_opacity:0});
  for(const n of nodes){
   const g=n.NodeParams;
   g.x-=x;g.y-=y;g.parent=groupId;
  }
  nodes.unshift(group);
 }
 return {nodes,edges:[]};
}
export function signalBundle({id,source,target,waypoints,colors,spacing,width,glow,z_index}){
 if(!idPart(id)||!Array.isArray(colors)||!colors.length||colors.length>16||!colors.every(hex)||
    !Array.isArray(waypoints)||waypoints.length<2||waypoints.length>64||
    !range(spacing,0,200)||!range(glow,0,28))fail('A signal bundle requires 2–64 route points, colors, and bounded spacing');
 record({...defaults('EdgeParams'),waypoints},'EdgeParams');
 const offset=(point,i,shift)=>{
  const before=waypoints[Math.max(0,i-1)],after=waypoints[Math.min(waypoints.length-1,i+1)];
  const dx=after[0]-before[0],dy=after[1]-before[1],length=Math.hypot(dx,dy);
  if(!length)fail('Signal route has coincident or reversing points');
  return [point[0]-dy*shift/length,point[1]+dx*shift/length];
 };
 const edges=colors.map((color,i)=>{
  const e=newEdge(id+'.'+(i+1),source,target);
  Object.assign(e.EdgeParams,{routing:'curve',arrowhead:'none',z_index,
   waypoints:waypoints.map((point,j)=>offset(point,j,(i-(colors.length-1)/2)*spacing))});
  Object.assign(e.EdgeStyleParams,{color,width,glow_color:color,glow_radius:glow});
  record(e.EdgeParams,'EdgeParams');record(e.EdgeStyleParams,'EdgeStyleParams');
  return e;
 });
 return {nodes:[],edges};
}
