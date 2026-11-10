import {clone,key,fail,validate,arrange,positions,port,edgePath,routeContext,labelMeasure,theme} from './model';

// ELK is a solver, never a second diagram model or persistence authority.
export async function arrangeGraph(document,ids=null,fixed=[],solverFactory=null){
 const source=validate(clone(document)),p=source.LayoutParams;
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
 // Restore every authored anchor, then separate movable siblings around them.
 // ELK supplies an arrangement, not a global pinned-node constraint solution.
 if(pinned.size){const siblings=next.nodes.filter(n=>chosen.has(key(n.id))),placed=siblings.filter(n=>pinned.has(key(n.id))),vertical=['TB','BT'].includes(p.direction),overlap=(a,b)=>a.x<b.x+b.width+p.gap&&a.x+a.width+p.gap>b.x&&a.y<b.y+b.height+p.gap&&a.y+a.height+p.gap>b.y;
  for(const n of siblings.filter(n=>!pinned.has(key(n.id)))){const g=n.NodeParams;for(let attempt=0;attempt<=siblings.length;attempt++){const collision=placed.find(v=>overlap(g,v.NodeParams));if(!collision)break;const q=collision.NodeParams;if(vertical)g.x=q.x+q.width+p.gap;else g.y=q.y+q.height+p.gap;}placed.push(n);}
 }
 // Keep descendants fixed when a selected group is an atomic anchored object.
 // Label offsets remain authored for constrained/selected layouts.
 if(!chosen){const world=positions(next),routing=next.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(next):null,edgeIndex=new Map(next.edges.map(e=>[key(e.id),e]));
  function labels(container){const origin=origins.get(container.id)||{x:0,y:0};for(const r of container.edges||[]){const e=edgeIndex.get(r.id),label=r.labels?.[0],labelOrigin=origins.get(r.container)||origin;if(!e||!label||!Number.isFinite(label.x)||!Number.isFinite(label.y))continue;const from=index.get(key(e.source)),to=index.get(key(e.target)),[,x,y]=edgePath(e,port(from,world.get(key(from.id)),e.EdgeParams.source_port,'source',p.direction),port(to,world.get(key(to.id)),e.EdgeParams.target_port,'target',p.direction),key(from.id)===key(to.id),routing);e.EdgeParams.label_offset_x=labelOrigin.x+label.x+label.width/2+dx-x;e.EdgeParams.label_offset_y=labelOrigin.y+label.y+label.height/2+dy-y;}for(const child of container.children||[])labels(child);}labels(laid);
 }
 return validate(next);
}
