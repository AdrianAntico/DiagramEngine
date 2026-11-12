import {clone,key,fail,validate,arrange,positions,port,edgePath,routeContext,labelMeasure,theme,confineLayoutSelection,carryMovedGroupRoutes,immutableSnapshot,moveOwnedNodes} from './model';

async function arrangeRadial(source,index,chosen,parent,fixedNodes,solverFactory){
 const p=source.LayoutParams, selected=source.nodes.filter(n=>!chosen||chosen.has(key(n.id)))
  .map(n=>({...n,NodeParams:{...n.NodeParams}}));
 if(!selected.length)return source;
 const scope=parent(selected[0]);
 if(selected.some(n=>parent(n)!==scope||n.NodeParams.shape==='group'))
  fail('Radial layout requires a rooted tree of sibling shapes; select the shapes within one group');
 const ids=new Set(selected.map(n=>key(n.id)));
 const children=new Map([...ids].map(id=>[id,[]])), incoming=new Set(), edges=[];
 for(const e of source.edges){
  const a=key(e.source),b=key(e.target),insideA=ids.has(a),insideB=ids.has(b);
  if((insideA||insideB)&&e.EdgeParams.waypoints.length)
   fail('Radial layout would move an endpoint of an authored route; remove its waypoints first');
  if(!insideA||!insideB)continue;
  if(a===b||e.EdgeParams.direction!=='directed'||incoming.has(b))
   fail('Radial layout requires one directed parent per non-root shape');
  incoming.add(b);
  children.get(a).push(b);
  edges.push({id:'edge:'+key(e.id),sources:[a],targets:[b]});
 }
 const roots=[...ids].filter(id=>!incoming.has(id));
 if(roots.length!==1)fail('Radial layout requires exactly one root');
 const root=roots[0], reachable=[root];
 for(let i=0;i<reachable.length;i++)for(const child of children.get(reachable[i]))reachable.push(child);
 if(reachable.length!==selected.length)fail('Radial layout requires one connected tree without cycles');
 if(fixedNodes.length&&(fixedNodes.length!==1||key(fixedNodes[0].id)!==root))
  fail('Radial layout can fix only its root');
 if(selected.length===1)return source;
 if(typeof solverFactory!=='function')fail('ELK solver is unavailable');
 const solver=solverFactory();
 let result;
 try{
  result=await solver.layout({id:'__root',layoutOptions:{
   'elk.algorithm':'radial','elk.spacing.nodeNode':String(p.gap),'elk.randomSeed':'1'
  },children:selected.map(({id,NodeParams:{width,height}})=>({id:key(id),width,height})),edges});
 }finally{solver.dispose?.();}
 const placed=new Map(result.children.map(n=>[n.id,n])), rootAt=placed.get(root);
 if(!rootAt)fail('Radial layout returned incomplete geometry');
 const original=index.get(root).NodeParams;
 const dx=fixedNodes.length?original.x-rootAt.x:Math.min(...selected.map(n=>n.NodeParams.x));
 const dy=fixedNodes.length?original.y-rootAt.y:Math.min(...selected.map(n=>n.NodeParams.y));
 for(const n of selected){
  const id=key(n.id),at=placed.get(id);
  if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y))fail('Radial layout returned incomplete geometry');
  if(fixedNodes.length&&id===root)continue;
  Object.assign(n.NodeParams,{x:at.x+dx,y:at.y+dy});
 }
 if(fixedNodes.length){
  const container=scope===null?null:index.get(scope).NodeParams;
  const obstacles=source.nodes.filter(n=>parent(n)===scope&&!ids.has(key(n.id))).map(n=>n.NodeParams);
  for(const {NodeParams:g} of selected){
   const outside=container&&(g.x<p.padding||g.y<p.padding+p.header||
    g.x+g.width>container.width-p.padding||g.y+g.height>container.height-p.padding);
   const blocked=obstacles.some(o=>g.x<o.x+o.width+p.gap&&g.x+g.width+p.gap>o.x&&
    g.y<o.y+o.height+p.gap&&g.y+g.height+p.gap>o.y);
   if(outside||blocked)fail('Radial layout does not fit around its fixed root');
  }
 }else confineLayoutSelection(source,selected,new Set());
 return moveOwnedNodes(source,new Map(selected.map(n=>[key(n.id),n.NodeParams])));
}

// ELK is a solver, never a second diagram model or persistence authority.
export async function arrangeGraph(document,ids=null,fixed=[],solverFactory=null){
 const source=document?.LayoutParams?.algorithm==='elk-radial'?
  immutableSnapshot(document):validate(clone(document));
 const p=source.LayoutParams;
 if(!p.algorithm.startsWith('elk-'))return arrange(source,ids,fixed);
 if(!Array.isArray(fixed)||new Set(fixed.map(key)).size!==fixed.length)fail('Choose distinct fixed identities');
 if(ids!==null&&(!Array.isArray(ids)||!ids.length||new Set(ids.map(key)).size!==ids.length))fail('Choose distinct layout identities');
 const index=new Map(source.nodes.map(n=>[key(n.id),n])),parent=n=>n.NodeParams.parent===null?null:key(n.NodeParams.parent);
 for(const id of [...(ids||[]),...fixed])if(!index.has(key(id)))fail('Unknown layout identity');
 const fixedNodes=fixed.map(id=>index.get(key(id)));
 if(fixedNodes.some(n=>parent(n)!==parent(fixedNodes[0])))fail('Fixed layout nodes must be siblings');
 if(ids===null&&fixed.length)ids=source.nodes.filter(n=>parent(n)===parent(fixedNodes[0])).map(n=>n.id);
 const chosen=ids===null?null:new Set(ids.map(key));
 if(chosen){const list=ids.map(id=>index.get(key(id)));if(list.some(n=>parent(n)!==parent(list[0])))fail('Selected layout nodes must be siblings');if(fixed.some(id=>!chosen.has(key(id))))fail('Fixed nodes must be in layout selection');}
 if(p.algorithm==='elk-radial')return arrangeRadial(source,index,chosen,parent,fixedNodes,solverFactory);
 const direction={LR:'RIGHT',RL:'LEFT',TB:'DOWN',BT:'UP'}[p.direction],algorithm='layered';
 const options={'elk.algorithm':algorithm,'elk.direction':direction,'elk.edgeRouting':'ORTHOGONAL','elk.hierarchyHandling':'INCLUDE_CHILDREN','elk.spacing.nodeNode':String(p.gap),'elk.layered.spacing.nodeNodeBetweenLayers':String(p.rank_gap),'elk.padding':`[top=${p.padding+p.header},left=${p.padding},bottom=${p.padding},right=${p.padding}]`,'elk.randomSeed':'1','elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES'};
 const nodes=new Map(),roots=[];
 for(const n of source.nodes){if(chosen&&!chosen.has(key(n.id)))continue;const g=n.NodeParams,v={id:key(n.id),width:g.width,height:g.height,children:[],ports:[],layoutOptions:{'elk.padding':options['elk.padding'],'elk.spacing.nodeNode':String(p.gap),'elk.layered.spacing.nodeNodeBetweenLayers':String(p.rank_gap),'elk.portConstraints':'FIXED_POS','elk.nodeSize.constraints':'MINIMUM_SIZE','elk.nodeSize.minimum':`(${g.width},${g.height})`}};
  const sides=n.ports.length?n.ports:[{id:'__source',side:{LR:'right',RL:'left',TB:'bottom',BT:'top'}[p.direction],offset:.5},{id:'__target',side:{LR:'left',RL:'right',TB:'top',BT:'bottom'}[p.direction],offset:.5}];
  for(const a of sides)v.ports.push({id:key(n.id)+'/'+a.id,width:0,height:0,x:a.side==='left'?0:a.side==='right'?g.width:g.width*a.offset,y:a.side==='top'?0:a.side==='bottom'?g.height:g.height*a.offset,layoutOptions:{'elk.port.side':{left:'WEST',right:'EAST',top:'NORTH',bottom:'SOUTH'}[a.side]}});
  nodes.set(v.id,v);
 }
 for(const [id,v] of nodes){const n=index.get(id),pk=parent(n);if(!chosen&&pk!==null)nodes.get(pk).children.push(v);else roots.push(v);}
 // Parent construction must finish before empty child arrays are removed.
 for(const v of nodes.values())if(!v.children?.length)delete v.children;
 const edges=[];for(const e of source.edges){if(!nodes.has(key(e.source))||!nodes.has(key(e.target)))continue;const from=index.get(key(e.source)),to=index.get(key(e.target)),a=e.EdgeParams.source_port,b=e.EdgeParams.target_port;
  // Group attachment ports are solver-dependent; use group identities for those endpoints.
  const endpoint=(n,name,role)=>n.NodeParams.shape==='group'?key(n.id):name!==null?key(n.id)+'/'+name:n.ports.length?key(n.id):key(n.id)+'/'+role;
  const edge={id:key(e.id),sources:[endpoint(from,a,'__source')],targets:[endpoint(to,b,'__target')]};if(e.label)edge.labels=[{text:e.label,...labelMeasure(e.label,e.EdgeStyleParams.font_size,e.EdgeStyleParams.font_family||theme(source).font)}];edges.push(edge);
 }
 if(typeof solverFactory!=='function')fail('ELK solver is unavailable');const solver=solverFactory(),graph={id:'__root',layoutOptions:options,children:roots,edges};let laid;
 try{laid=await solver.layout(graph);}finally{solver.dispose?.();}
 const next=clone(source),result=new Map(),origins=new Map([['__root',{x:0,y:0}]]);
 function visit(node,at){for(const n of node.children||[]){result.set(n.id,n);const world={x:at.x+n.x,y:at.y+n.y};origins.set(n.id,world);visit(n,world);}}visit(laid,{x:0,y:0});
 let dx=0,dy=0;if(chosen){const selection=source.nodes.filter(n=>chosen.has(key(n.id)));dx=Math.min(...selection.map(n=>n.NodeParams.x));dy=Math.min(...selection.map(n=>n.NodeParams.y));}
 if(fixed.length){const anchor=fixedNodes[0],at=result.get(key(anchor.id));dx=anchor.NodeParams.x-at.x;dy=anchor.NodeParams.y-at.y;}
 const pinned=new Set(fixed.map(key));for(const n of next.nodes){const r=result.get(key(n.id));if(!r||pinned.has(key(n.id)))continue;n.NodeParams.x=r.x+(chosen||n.NodeParams.parent===null?dx:0);n.NodeParams.y=r.y+(chosen||n.NodeParams.parent===null?dy:0);if(!chosen&&r.children){if(!p.fit_groups&&(r.width>n.NodeParams.width||r.height>n.NodeParams.height))fail('Compound layout exceeds authored group; enable fit_groups or enlarge group');if(p.fit_groups){n.NodeParams.width=r.width;n.NodeParams.height=r.height;}}}
 // Excluded siblings and authored anchors stay fixed in the solved region.
 if(chosen){
  const selected=next.nodes.filter(n=>chosen.has(key(n.id)));
  confineLayoutSelection(next,selected,pinned);
  return validate(carryMovedGroupRoutes(source,{...next,edges:source.edges},
   selected.filter(n=>n.NodeParams.shape==='group').map(n=>n.id)));
 }
 const world=positions(next),routing=next.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(next):null,edgeIndex=new Map(next.edges.map(e=>[key(e.id),e]));
 function labels(container){const origin=origins.get(container.id)||{x:0,y:0};for(const r of container.edges||[]){const e=edgeIndex.get(r.id),label=r.labels?.[0],labelOrigin=origins.get(r.container)||origin;if(!e||!label||!Number.isFinite(label.x)||!Number.isFinite(label.y))continue;const from=index.get(key(e.source)),to=index.get(key(e.target)),[,x,y]=edgePath(e,port(from,world.get(key(from.id)),e.EdgeParams.source_port,'source',p.direction),port(to,world.get(key(to.id)),e.EdgeParams.target_port,'target',p.direction),key(from.id)===key(to.id),routing);e.EdgeParams.label_offset_x=labelOrigin.x+label.x+label.width/2+dx-x;e.EdgeParams.label_offset_y=labelOrigin.y+label.y+label.height/2+dy-y;}for(const child of container.children||[])labels(child);}labels(laid);
 return validate(next);
}
