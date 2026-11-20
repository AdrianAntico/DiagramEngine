import {arrange,clone,defaultSides,defaults,edgePorts,key,positions,validate} from './model';

function routeBank(terminals,railAt,vertical=false){
 const down=[],up=[];
 for(const terminal of terminals)(terminal.leaf<terminal.hub?down:up).push(terminal);
 // Reverse rails returning towards earlier rows so they approach the hub
 // in port order, using a separate turn for each relationship.
 [...down,...up.reverse()].forEach(({edge,leaf,hub,role},i)=>{
  const rail=railAt(i),points=vertical?[[leaf,rail],[hub,rail]]:[[rail,leaf],[rail,hub]];
  edge.EdgeParams.waypoints=role==='source'?points.reverse():points;
 });
}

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
  const spokes=terminals.map((terminal,i)=>{
   const offset=.1+.8*(i+.5)/terminals.length;
   attach(terminal.bridge,terminal.role,outside,offset);
   return {edge:terminal.bridge,role:terminal.role,leaf:terminal.y,hub:h.y+h.height*offset};
  });
  routeBank(spokes,i=>west?h.x-14-i*railGap:h.x+h.width+14+i*railGap);
 }
 return validate(draft);
}

// Relationship pages can contain a single hub with explicit attachment
// names inherited from the source. Place its arms against those terminals
// without manufacturing ports or changing any supplied relationship.
export function arrangeBoundStar(document){
 const {nodes,edges}=document;
 if(edges.length<3||edges.some(edge=>edge.label||edge.source===edge.target))return null;
 const hub=[edges[0].source,edges[0].target].find(id=>edges.every(e=>e.source===id||e.target===id));
 if(hub===undefined)return null;
 const peers=edges.map(edge=>edge.source===hub?edge.target:edge.source);
 if(new Set(peers).size!==edges.length||nodes.length>peers.length+2)return null;
 const page=clone(document),index=new Map(page.nodes.map(node=>[node.id,node])),center=index.get(hub);
 const counterpart={left:'right',right:'left',top:'bottom',bottom:'top'};
 for(const direction of ['LR','RL','TB','BT']){
  const vertical=direction==='TB'||direction==='BT',along=vertical?'y':'x',cross=vertical?'x':'y';
  const length=vertical?'height':'width',breadth=vertical?'width':'height';
  const groupSides=vertical?['top','bottom']:['left','right'],implicit=defaultSides(direction);
  const banks=[[],[]];
  const attachment=(node,edge,role)=>{
   const name=edge.EdgeParams[role+'_port'];
   return name===null?{side:implicit[role==='source'?0:1],offset:.5}:node.ports.find(port=>port.id===name);
  };
  let eligible=true;
  for(const edge of page.edges){
   const role=edge.source===hub?'source':'target',node=index.get(edge.source===hub?edge.target:edge.source);
   const central=attachment(center,edge,role),outer=attachment(node,edge,role==='source'?'target':'source');
   const bank=groupSides.indexOf(central.side);
   if(bank<0||outer.side!==counterpart[central.side]){eligible=false;break;}
   banks[bank].push({edge,node,role,offset:central.offset});
  }
  if(!eligible)continue;
  const hubBox=center.NodeParams,railGap=Math.max(4,Math.ceil(Math.max(...edges.map(edge=>edge.EdgeStyleParams.width)))+2);
  const rowGap=12,corridor=28+Math.max(...banks.map(bank=>bank.length))*railGap;
  const extents=banks.map(bank=>bank.reduce((sum,point)=>sum+point.node.NodeParams[breadth]+rowGap,0));
  const extent=Math.max(hubBox[breadth],...extents);
  hubBox[along]=0;hubBox[cross]=(extent-hubBox[breadth])/2;
  for(const [i,bank] of banks.entries()){
   let cursor=(extent-extents[i])/2;
   bank.sort((a,b)=>a.offset-b.offset);
   for(const {node} of bank){
    const g=node.NodeParams;
    g[along]=i===0?-corridor-g[length]:corridor+hubBox[length];
    g[cross]=cursor;cursor+=g[breadth]+rowGap;
   }
  }
  const alone=page.nodes.find(node=>node.id!==hub&&!peers.includes(node.id));
  if(alone){
   alone.NodeParams[along]=(hubBox[length]-alone.NodeParams[length])/2;
   alone.NodeParams[cross]=extent+rowGap;
  }
  page.LayoutParams={...page.LayoutParams,direction};
  const world=positions(page);
  for(const [i,bank] of banks.entries()){
   const terminals=bank.map(({edge,role})=>{
    const from=index.get(edge.source),to=index.get(edge.target);
    const [start,end]=edgePorts(edge,from,world.get(key(from.id)),to,world.get(key(to.id)),page.LayoutParams);
    return {edge,role,leaf:(role==='source'?end:start)[cross],hub:(role==='source'?start:end)[cross]};
   });
   routeBank(terminals,j=>i===0?-14-j*railGap:hubBox[length]+14+j*railGap,vertical);
  }
  return validate(page);
 }
 return null;
}
