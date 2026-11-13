import {defaults, fail, newEdge, newNode, record} from './model';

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
export function radialInstrument({id,x,y,diameter,segments,rings,gap,start,inner,colors,border,glow,z_index}){
 if(!idPart(id)||!range(start,-360,360)||!range(glow,0,28)||!range(diameter,36,4000)||!Number.isInteger(segments)||!range(segments,1,96)||
    !Number.isInteger(rings)||!range(rings,1,16)||!range(inner,0,.94)||!range(gap,0,360/segments-.01)||
    !Array.isArray(colors)||!colors.length||colors.length>96||!colors.every(hex)||!hex(border))
  fail('Invalid radial instrument dimensions, spacing, identity, or colors');
 const nodes=[],pitch=(1-inner)/rings,angle=360/segments;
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
