import {arrange,clone,defaultSides,defaults,validate} from './model';

// Fold a flat tree around its branching hub while keeping each connected
// arm intact. The proposal uses ordinary shapes, ports and waypoints.
export function foldHubTree(document,frame){
 const {nodes,edges,LayoutParams:layout}=document;
 if(edges.length!==nodes.length-1||nodes.some(node=>node.ports.length||
    node.NodeParams.parent!==null||!['rectangle','roundrect','ellipse','diamond'].includes(node.NodeParams.shape))||
    edges.some(edge=>edge.label||edge.source===edge.target))return null;
 const index=new Map(nodes.map(node=>[node.id,node])),adjacent=new Map(nodes.map(node=>[node.id,[]]));
 for(const edge of edges){
  adjacent.get(edge.source).push({id:edge.target,edge});
  adjacent.get(edge.target).push({id:edge.source,edge});
 }
 const hub=nodes.reduce((a,b)=>adjacent.get(a.id).length>=adjacent.get(b.id).length?a:b);
 const spokes=adjacent.get(hub.id);
 if(spokes.length<8)return null;
 const seen=new Set([hub.id]),parts=[];
 for(const {id:root,edge:bridge} of spokes){
  if(seen.has(root))return null;
  const members=[root],connections=[];
  seen.add(root);
  for(const id of members)for(const neighbor of adjacent.get(id)){
   if(seen.has(neighbor.id))continue;
   members.push(neighbor.id);seen.add(neighbor.id);connections.push(neighbor.edge);
  }
  parts.push({root,bridge,members,connections});
 }
 if(seen.size!==nodes.length)return null;

 const draft=clone(document),draftNodes=new Map(draft.nodes.map(node=>[node.id,node]));
 const draftEdges=new Map(draft.edges.map(edge=>[edge.id,edge])),h=draftNodes.get(hub.id).NodeParams;
 const ink=Math.max(...edges.map(edge=>edge.EdgeStyleParams.width));
 const gap=8,railGap=Math.max(4,Math.ceil(ink)+2),capacity=Math.floor(.8*h.height/(ink+1));
 // Only spread along the face when adjacent terminals can stay distinct.
 if(capacity<Math.ceil(spokes.length/2)||h.shape==='diamond')return null;
 const arranged=parts.map(part=>{
  const direction=part.bridge.source===hub.id?'LR':'RL';
  const placement=arrange({...document,nodes:part.members.map(id=>index.get(id)),edges:part.connections,
   LayoutParams:{...layout,algorithm:'dagre',direction}});
  const boxes=placement.nodes.map(node=>node.NodeParams);
  const left=Math.min(...boxes.map(g=>g.x)),top=Math.min(...boxes.map(g=>g.y));
  const right=Math.max(...boxes.map(g=>g.x+g.width)),bottom=Math.max(...boxes.map(g=>g.y+g.height));
  return {...part,placement,left,top,width:right-left,height:bottom-top,direction};
 });
 const footprint=plan=>{
  const corridor=Math.max(...plan.map(bank=>bank.parts.length))*railGap+28;
  const width=plan[0].width+plan[1].width+h.width+2*corridor+80,height=Math.max(...plan.map(bank=>bank.height))+80;
  return Math.max(width/frame.width,height/frame.height);
 };
 function pack(byWidth){
  let plan=[{parts:[],width:0,height:0},{parts:[],width:0,height:0}];
  const ordered=[...arranged].sort((a,b)=>byWidth?b.width-a.width||b.height-a.height:b.height-a.height||b.width-a.width);
  for(const part of ordered){
   const choices=[0,1].filter(side=>plan[side].parts.length<capacity).map(side=>plan.map((bank,i)=>i!==side?bank:{
    parts:[...bank.parts,part],width:Math.max(bank.width,part.width),height:bank.height+part.height+gap,
   }));
   choices.sort((a,b)=>byWidth?footprint(a)-footprint(b):
    Math.max(...a.map(bank=>bank.height))-Math.max(...b.map(bank=>bank.height)));
   plan=choices[0];
  }
  return plan;
 }
 // Two long arms on opposite sides can make a shallow document needlessly
 // wide. Compare a height-balanced split with a footprint-aware split.
 const plan=[pack(false),pack(true)].sort((a,b)=>footprint(a)-footprint(b))[0];
 const corridor=Math.max(...plan.map(bank=>bank.parts.length))*railGap+28;
 const height=Math.max(...plan.map(bank=>bank.height));
 Object.assign(h,{x:plan[0].width+corridor,y:(height-h.height)/2});
 const implicit=defaultSides(layout.direction);
 const attach=(edge,role,side,offset=.5)=>{
  if(side===implicit[role==='source'?0:1]&&offset===.5)return;
  const node=draftNodes.get(edge[role]),id='fold-'+(node.ports.length+1);
  node.ports.push({...defaults('Port'),id,side,offset,direction:role==='source'?'output':'input'});
  edge.EdgeParams[role+'_port']=id;
 };

 for(const [side,bank] of plan.entries()){
  const west=side===0,outside=west?'left':'right',inside=west?'right':'left';
  let top=(height-bank.height)/2;
  const terminals=[];
  for(const part of bank.parts){
   for(const {id,NodeParams:g} of part.placement.nodes){
    const relative=g.x-part.left;
    Object.assign(draftNodes.get(id).NodeParams,{
     x:west?h.x-corridor-relative-g.width:h.x+h.width+corridor+relative,
     y:top+g.y-part.top,
    });
   }
   const [source,target]=defaultSides(west?(part.direction==='LR'?'RL':'LR'):part.direction);
   for(const connection of part.connections){
    const edge=draftEdges.get(connection.id);
    attach(edge,'source',source);attach(edge,'target',target);
   }
   const bridge=draftEdges.get(part.bridge.id),at=draftNodes.get(part.root).NodeParams;
   const role=bridge.source===hub.id?'source':'target';
   attach(bridge,role==='source'?'target':'source',inside);
   terminals.push({bridge,role,y:at.y+at.height/2});
   top+=part.height+gap;
  }
  terminals.sort((a,b)=>a.y-b.y);
  const down=[],up=[];
  terminals.forEach((terminal,i)=>{
   const offset=.1+.8*(i+.5)/terminals.length;
   attach(terminal.bridge,terminal.role,outside,offset);
   terminal.at=h.y+h.height*offset;
   (terminal.y<terminal.at?down:up).push(terminal);
  });
  // Approach from each bank in terminal order. Reverse rails returning
  // upwards so each one can reach the terminal on its own track.
  [...down,...up.reverse()].forEach(({bridge,y,at,role},i)=>{
   const rail=west?h.x-14-i*railGap:h.x+h.width+14+i*railGap;
   const points=[[rail,y],[rail,at]];
   bridge.EdgeParams.waypoints=role==='source'?points.reverse():points;
  });
 }
 return validate(draft);
}
