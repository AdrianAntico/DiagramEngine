import {createHash} from 'node:crypto';
import {clone,fail,key,validate} from './model';
import {nativeFingerprint} from './native-fingerprint';

const methods=['authored','source','scc','community'];
const redesignMethods=['dependency-scope','dependency-role'];
const strategies=['adaptive','whole',...methods,...redesignMethods];
const declaredKinds=new Set([
 'python-module-import','javascript-module-declaration','sqlite-foreign-key','compose-declared-service-relationship',
 'openapi-inline-body','openapi-local-component-reference','r-description-declaration','pdf-bookmark-hierarchy',
 'pdf-internal-link',
]);
const nodePointers=['source','source_path','source_directory','source_pointer','source_sha256','source_dialect',
 'module','package','path','kind','method','operation_id','pdf_bookmark','pdf_page','r_package'];
const edgePointers=['kind','source','source_path','source_pointer','relationship','field','description','sqlite',
 'evidence_status','inferred','child_path','source_page','target_page','relation'];
const rootPointers=['source','source_sha256','npm_lock_source','go_source','arrow_meaning','origin','sha256',
 'source_commit','source_tree','relationship_scope'];
const stableByKey=(a,b)=>a===b?0:a<b?-1:1;
const sorted=(items,field)=>items.map(item=>[key(item[field]),item]).sort((a,b)=>stableByKey(a[0],b[0])).map(([,item])=>item);

export const supportsSourceDecompositionStrategy=strategy=>strategies.includes(strategy);

function pointerFields(metadata,include){
 return Object.fromEntries(include.filter(field=>Object.hasOwn(metadata,field)).map(field=>[field,clone(metadata[field])]));
}

function provenanceBasis(metadata){
 if(metadata.inferred===true||metadata.evidence_status==='inferred')return 'inferred';
 if(metadata.evidence_status==='declared'||declaredKinds.has(metadata.kind))return 'declared';
 return 'native';
}

export function sourceHierarchyFingerprint(document){
 return nativeFingerprint(validate(document));
}

export function buildSourceIndex(document){
 const value=validate(document);
 const entities=sorted(value.nodes,'id').map(node=>{
  const source=pointerFields(node.metadata,nodePointers);
  // Field lists and arbitrary source data stay on the canonical record.
  if(typeof node.metadata.sqlite?.name==='string')source.sqlite={name:node.metadata.sqlite.name};
  return {id:node.id,label:node.label,parent:node.NodeParams.parent,shape:node.NodeParams.shape,source,
   interfaces:node.ports.map(({id,label,side,offset,direction,value_type,max_connections})=>
    ({id,label,side,offset,direction,value_type,max_connections}))};
 });
 const basisCounts={declared:0,inferred:0,native:0};
 const relationships=sorted(value.edges,'id').map(edge=>{
  const basis=provenanceBasis(edge.metadata),p=edge.EdgeParams;
  basisCounts[basis]++;
  const provenance={...pointerFields(edge.metadata,edgePointers),basis};
  // A consumer can read the untouched declaration records by this edge ID.
  if(Array.isArray(edge.metadata.declarations)){
   provenance.declarationCount=edge.metadata.declarations.length;
   const types=new Map();
   for(const declaration of edge.metadata.declarations){
    const kind=declaration?.kind;
    if(typeof kind==='string')types.set(kind,(types.get(kind)??0)+1);
   }
   if(types.size)provenance.declarationTypes=Object.fromEntries([...types].sort((a,b)=>stableByKey(a[0],b[0])));
  }
  if(Array.isArray(edge.metadata.references))provenance.referenceCount=edge.metadata.references.length;
  return {id:edge.id,source:edge.source,target:edge.target,label:edge.label,direction:p.direction,
   sourcePort:p.source_port,targetPort:p.target_port,provenance};
 });
 const roots=entities.filter(entity=>entity.parent===null).map(entity=>entity.id);
 const provenance=pointerFields(value.metadata,rootPointers);
 if(Array.isArray(value.metadata.locks))provenance.lockCount=value.metadata.locks.length;
 return {format:'DiagramEngineSourceIndex',version:1,documentId:value.id,sourceFingerprint:nativeFingerprint(value),
  entities,relationships,roots,provenance,
  statistics:{nodes:entities.length,edges:relationships.length,roots:roots.length,
   groups:entities.filter(entity=>entity.shape==='group').length,relationshipBasis:basisCounts}};
}

function normalize(options){
 if(!options||![Object.prototype,null].includes(Object.getPrototypeOf(options))||
    Object.getOwnPropertySymbols(options).length||Object.entries(Object.getOwnPropertyDescriptors(options)).some(([field,d])=>
     !['strategy','max_leaf_nodes','max_depth'].includes(field)||d.get||d.set))
  fail('Choose named source decomposition options');
 const {strategy='adaptive',max_leaf_nodes=24,max_depth=4}=options;
 if(!supportsSourceDecompositionStrategy(strategy))fail('Unknown source decomposition strategy');
 if(!Number.isInteger(max_leaf_nodes)||max_leaf_nodes<2||max_leaf_nodes>75)
  fail('Source decomposition max_leaf_nodes must be 2 to 75');
 if(!Number.isInteger(max_depth)||max_depth<1||max_depth>8)
  fail('Source decomposition max_depth must be 1 to 8');
 return {strategy,max_leaf_nodes,max_depth};
}

function sourceDirectory(metadata){
 const directory=metadata.source_directory??metadata.source?.directory;
 const file=metadata.source_path??metadata.source?.path??metadata.source?.file;
 const path=typeof directory==='string'?directory:typeof file==='string'?file.replace(/\\/g,'/').split('/').slice(0,-1).join('/'):null;
 return path===null?null:path.replace(/\\/g,'/').split('/').filter(segment=>segment&&segment!=='.');
}

const countBuckets=(map,bucket,value)=>{
 if(!map.has(bucket))map.set(bucket,[]);
 map.get(bucket).push(value);
};
const plainGroup=(members,label,anchor=null,scopeIndex=null)=>({members,label,anchor,scopeIndex});

function authoredGroups(graph,part){
 const {nodes,parents}=graph;
 let current=part.scopeIndex;
 const membership=new Set(part.members);
 // If every node belongs to the only top-level container, skip that
 // redundant level and look at its direct authored subgroups.
 while(true){
  const owners=new Map(),groups=new Map(),loose=[];
  for(const n of part.members){
   if(n===current){loose.push(n);continue;}
   let root=n;
   const path=[];
   while(parents[root]!==current&&membership.has(parents[root])&&!owners.has(root)){
    path.push(root);
    root=parents[root];
   }
   root=owners.get(root)??root;
   for(const member of path)owners.set(member,root);
   if(nodes[root].NodeParams.shape==='group')countBuckets(groups,root,n);
   else loose.push(n);
  }
  if(groups.size===1&&!loose.length){
   current=groups.keys().next().value;
   continue;
  }
  if(!groups.size)return [];
  const result=[...groups].map(([i,members])=>plainGroup(members,nodes[i].label||String(nodes[i].id),
   {kind:'group',value:nodes[i].id},i));
  if(loose.length)result.push(plainGroup(loose,current===null?'Ungrouped entities':'Direct members'));
  return result;
 }
}

function sourceGroups(graph,part){
 const attached=part.members.filter(i=>graph.directories[i]!==null);
 if(!attached.length)return [];
 const first=graph.directories[attached[0]];
 let common=first.length;
 for(const i of attached){
  const dir=graph.directories[i];
  common=Math.min(common,dir.length);
  let j=0;
  while(j<common&&dir[j]===first[j])j++;
  common=j;
 }
 const buckets=new Map(),unplaced=[];
 for(const i of part.members){
  const path=graph.directories[i];
  if(path===null){unplaced.push(i);continue;}
  countBuckets(buckets,path.slice(0,common+1).join('/')||'.',i);
 }
 const result=[...buckets.entries()].map(([directory,members])=>
  plainGroup(members,directory==='.'?'Source root':directory,{kind:'source-directory',value:directory}));
 if(unplaced.length)result.push(plainGroup(unplaced,'Entities without a source directory'));
 return result;
}

function dependencyNamespace(metadata){
 const name=metadata.module??metadata.package;
 if(typeof name==='string'&&/^[@\w][\w@./-]*$/u.test(name)){
  const parts=name.includes('/')?name.split('/'):name.split('.');
  if(parts.length>1&&parts.every(Boolean))return parts.slice(0,-1);
 }
 const directory=sourceDirectory(metadata)?.filter(part=>part.trim());
 return directory?.length?directory:null;
}

function dependencyAnchor(part,kind,value){
 return {kind,value:createHash('sha256').update(JSON.stringify([part.anchor,value])).digest('hex')};
}

function dependencyLabel(label){
 return label.length<=72?label:label.slice(0,47)+' … '+label.slice(-22);
}

function namespaceGroups(graph,part,capacity,limit){
 const {namespaces}=graph,names=part.members.filter(i=>namespaces[i]!==null);
 const scopes=new Map(),unclassified=[];
 if(names.length){
  const first=namespaces[names[0]];
  let common=first.length;
  for(const i of names){
   const path=namespaces[i];
   common=Math.min(common,path.length);
   let equal=0;
   while(equal<common&&path[equal]===first[equal])equal++;
   common=equal;
  }
  for(const i of part.members){
   const path=namespaces[i];
   if(path===null)unclassified.push(i);
   else countBuckets(scopes,path.slice(0,common+1).join('/'),i);
  }
  const ranked=[...scopes].sort(([a,left],[b,right])=>right.length-left.length||stableByKey(a,b));
  if(ranked.length+(unclassified.length?1:0)>1){
   // Keep established names at the front. A long tail of singleton
   // namespaces belongs in a bounded peer group, not one page per owner.
   const leading=ranked.length+(unclassified.length?1:0)<=limit?ranked:
    ranked.filter(([,members])=>members.length>1).slice(0,limit-1);
   if(leading.length){
    const accepted=new Set(leading.map(([name])=>name)),other=[...unclassified];
    for(const [name,members] of ranked)if(!accepted.has(name))other.push(...members);
    const groups=leading.map(([name,members])=>plainGroup(members,dependencyLabel(name),
     dependencyAnchor(part,'dependency-namespace',name)));
    if(other.length)groups.push(plainGroup(other.sort((a,b)=>a-b),'Other namespaces',
     dependencyAnchor(part,'dependency-other','namespaces')));
    return groups;
   }
  }
 }
 if(part.members.length<=capacity)return [];
 // Some declared scopes are indivisible by namespace. Keep neighboring
 // labels together in named reference ranges without inventing submodules.
 const nameOf=i=>graph.nodes[i].label.trim()||String(graph.nodes[i].id);
 const members=[...part.members].sort((a,b)=>stableByKey(nameOf(a).toLowerCase(),nameOf(b).toLowerCase())||a-b);
 const width=Math.ceil(members.length/Math.min(limit,Math.ceil(members.length/capacity)));
 const groups=[];
 for(let i=0;i<members.length;i+=width){
  const band=members.slice(i,i+width),head=nameOf(band[0]),tail=nameOf(band.at(-1));
  const label=head===tail?head.slice(0,56):head.slice(0,28)+' … '+tail.slice(0,28);
  groups.push(plainGroup(band.sort((a,b)=>a-b),label,
   dependencyAnchor(part,'dependency-range',graph.nodes[members[i]].id)));
 }
 return groups;
}

const roleLabels=Object.freeze({
 direct:'Direct requirements',indirect:'Indirect requirements',
 outgoing:'Outgoing dependencies',incoming:'Incoming dependencies',
 bidirectional:'Bidirectional connections',undirected:'Undirected connections',mixed:'Mixed connections',
});

function dependencyRole(edge,fromHub){
 const declarations=edge.metadata.declarations;
 if(fromHub&&edge.metadata.relationship==='require'&&Array.isArray(declarations)&&declarations.length&&
    declarations.every(item=>item?.directive==='require'&&typeof item.indirect==='boolean')){
  if(declarations.every(item=>item.indirect))return 'indirect';
  if(declarations.every(item=>!item.indirect))return 'direct';
  return 'mixed';
 }
 return edge.EdgeParams.direction==='directed'?(fromHub?'outgoing':'incoming'):edge.EdgeParams.direction;
}

function dominantDependency(graph,part){
 const neighbors=new Map();
 for(const index of part.internal){
  const {edge,source,target}=graph.links[index];
  if(source===target)continue;
  for(const [at,other,fromHub] of [[source,target,true],[target,source,false]]){
   if(!neighbors.has(at))neighbors.set(at,new Map());
   const links=neighbors.get(at);
   if(!links.has(other))links.set(other,new Set());
   links.get(other).add(dependencyRole(edge,fromHub));
  }
 }
 let hub=null,degree=Math.max(8,Math.ceil((part.members.length-1)*.5))-1;
 for(const [i,links] of neighbors){
  if(links.size>degree||links.size===degree&&hub!==null&&i<hub){hub=i;degree=links.size;}
 }
 return hub===null?null:{hub,neighbors:neighbors.get(hub)};
}

function redesignGroups(graph,part,method,capacity){
 const authored=authoredGroups(graph,part);
 if(authored.length>1)return authored;
 const hub=dominantDependency(graph,part);
 if(!hub)return part.members.length>capacity&&part.anchor?.kind.startsWith('dependency-')?
  namespaceGroups(graph,part,capacity,6):[];
 const owner=graph.nodes[hub.hub];
 const context={anchor:{kind:'dependency-hub',value:owner.id}};
 const remaining=part.members.filter(i=>i!==hub.hub&&!hub.neighbors.has(i));
 const groups=[plainGroup([hub.hub],dependencyLabel(owner.label.trim()||String(owner.id)),context.anchor)];
 if(method==='dependency-role'){
  const byRole=new Map();
  for(const [i,roles] of hub.neighbors)countBuckets(byRole,roles.size===1?[...roles][0]:'mixed',i);
  if(byRole.size>1){
   for(const role of Object.keys(roleLabels)){
    const members=byRole.get(role);
    if(members)groups.push(plainGroup(members.sort((a,b)=>a-b),roleLabels[role],
     dependencyAnchor(context,'dependency-role',role)));
   }
  }
 }
 if(groups.length===1){
  const members=[...hub.neighbors.keys()].sort((a,b)=>a-b);
  const scopes=namespaceGroups(graph,{...context,members},capacity,remaining.length?4:5);
  if(scopes.length>1)groups.push(...scopes);
  else groups.push(plainGroup(members,'Connected entities',dependencyAnchor(context,'dependency-neighbors','all')));
 }
 if(remaining.length)groups.push(plainGroup(remaining,'Other source entities',dependencyAnchor(context,'dependency-other','source')));
 return groups;
}

function strongComponents(members,links){
 const outgoing=new Map(members.map(i=>[i,[]]));
 const incoming=new Map(members.map(i=>[i,[]]));
 for(const {source,target,edge} of links){
  if(source===target||edge.EdgeParams.direction==='undirected')continue;
  outgoing.get(source).push(target);
  incoming.get(target).push(source);
  if(edge.EdgeParams.direction==='bidirectional'){
   outgoing.get(target).push(source);
   incoming.get(source).push(target);
  }
 }
 // Iterative two-pass depth-first search. Long XML, schema or code chains
 // do not consume the JS call stack.
 const seen=new Set(),order=[];
 for(const start of members){
  if(seen.has(start))continue;
  seen.add(start);
  const stack=[[start,0]];
  while(stack.length){
   const frame=stack.at(-1),neighbors=outgoing.get(frame[0]);
   if(frame[1]===neighbors.length){order.push(stack.pop()[0]);continue;}
   const next=neighbors[frame[1]++];
   if(!seen.has(next)){seen.add(next);stack.push([next,0]);}
  }
 }
 const groups=[];
 seen.clear();
 for(let i=order.length-1;i>=0;i--){
  const start=order[i],group=[];
  if(seen.has(start))continue;
  const stack=[start];
  seen.add(start);
  while(stack.length){
   const current=stack.pop();
   group.push(current);
   for(const next of incoming.get(current))if(!seen.has(next)){seen.add(next);stack.push(next);}
  }
  groups.push(group.sort((a,b)=>a-b));
 }
 return groups;
}

function dependencyGroups(graph,part,method,capacity){
 const links=part.internal.map(i=>graph.links[i]);
 const scored=links.filter(({source,target})=>source!==target);
 const set=new Set(part.members);
 const adjacency=scored.map(({source,target})=>[source,target,1]);
 for(const i of part.members){
  const parent=graph.parents[i];
  if(set.has(parent))adjacency.push([i,parent,3]);
 }
 if(!adjacency.length)return [];
 let clusters=method==='scc'?strongComponents(part.members,links):part.members.map(i=>[i]);
 const degree=new Map();
 for(const [a,b,weight] of adjacency){
  degree.set(a,(degree.get(a)??0)+weight);
  degree.set(b,(degree.get(b)??0)+weight);
 }
 // Repeated capacity-aware heavy-edge matching. A strong component is an
 // indivisible seed under the SCC strategy, even when it exceeds capacity.
 const rounds=Math.ceil(Math.log2(capacity))+2;
 for(let round=0;round<rounds&&clusters.length>1;round++){
  clusters.sort((a,b)=>a.length-b.length||a[0]-b[0]);
  const parent=new Map();
  clusters.forEach((members,i)=>members.forEach(node=>parent.set(node,i)));
  const affinities=clusters.map(()=>new Map());
  for(const [source,target,weight] of adjacency){
   const i=parent.get(source),j=parent.get(target);
   if(i===j||clusters[i].length+clusters[j].length>capacity)continue;
   affinities[i].set(j,(affinities[i].get(j)??0)+weight);
   affinities[j].set(i,(affinities[j].get(i)??0)+weight);
  }
  const spent=new Set(),next=[];
  for(const [i,cluster] of clusters.entries()){
   if(spent.has(i))continue;
   let winner=-1,best=0;
   for(const [j,weight] of affinities[i]){
    if(spent.has(j))continue;
    const affinity=weight/Math.sqrt(clusters[j].length);
    if(affinity>best||affinity===best&&clusters[j][0]<clusters[winner][0]){
     winner=j;
     best=affinity;
    }
   }
   spent.add(i);
   if(winner>=0)spent.add(winner);
   next.push(winner<0?cluster:[...cluster,...clusters[winner]].sort((a,b)=>a-b));
  }
  if(next.length===clusters.length)break;
  clusters=next;
 }
 const isolated=[],groups=[];
 for(const cluster of clusters){
  if(cluster.length===1&&!degree.has(cluster[0])){
   isolated.push(cluster[0]);
   continue;
  }
  const representative=cluster.reduce((a,b)=>(degree.get(a)??0)>=(degree.get(b)??0)?a:b);
  const node=graph.nodes[representative],caption=node.label||String(node.id);
  groups.push(plainGroup(cluster,cluster.length===1?caption:'Dependencies near '+caption));
 }
 if(isolated.length)groups.push(plainGroup(isolated.sort((a,b)=>a-b),'Independent entities'));
 return groups;
}

function makeGraph(document){
 const nodes=sorted(document.nodes,'id');
 const byId=new Map(nodes.map(({id},i)=>[key(id),i]));
 const parents=nodes.map(node=>node.NodeParams.parent===null?null:byId.get(key(node.NodeParams.parent)));
 const directories=nodes.map(node=>sourceDirectory(node.metadata));
 const links=sorted(document.edges,'id').map(edge=>({edge,source:byId.get(key(edge.source)),target:byId.get(key(edge.target))}));
 return {id:document.id,title:document.title||String(document.id),nodes,parents,directories,links};
}

function partId(graph,part,isRoot){
 const identity=isRoot?[graph.id,'root']:part.anchor?
  [graph.id,part.anchor.kind,part.anchor.value]:[graph.id,'members',...part.members.map(i=>graph.nodes[i].id)];
 return 'source-part-'+createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,24);
}

function childEdges(graph,part,buckets){
 const members=new Map(),inside=buckets.map(()=>[]),external=buckets.map(()=>[]);
 buckets.forEach((group,i)=>group.members.forEach(node=>members.set(node,i)));
 for(const edge of part.internal){
  const span=graph.links[edge],a=members.get(span.source),b=members.get(span.target);
  if(a===b)inside[a].push(edge);
  else {external[a].push(edge);external[b].push(edge);}
 }
 for(const edge of part.boundary){
  const span=graph.links[edge],i=members.get(span.source)??members.get(span.target);
  external[i].push(edge);
 }
 return buckets.map((group,i)=>({...group,internal:inside[i],boundary:external[i].sort((a,b)=>a-b)}));
}

function makePlan(graph,method,options){
 const root={...plainGroup(graph.nodes.map((_,i)=>i),graph.title),internal:graph.links.map((_,i)=>i),boundary:[]};
 function divide(part,depth){
  const next={...part,strategy:'whole',children:[]};
  if(method==='whole'||part.members.length<2||depth>=options.max_depth)return next;
  const authored=method==='authored',source=method==='source',redesign=redesignMethods.includes(method);
  if(depth&&part.members.length<=options.max_leaf_nodes&&!authored&&!source&&!redesign)return next;
  const target=Math.max(2,part.members.length<=options.max_leaf_nodes?Math.ceil(part.members.length/2):
   Math.max(options.max_leaf_nodes,Math.ceil(part.members.length/6)));
  const groups=authored?authoredGroups(graph,part):source?sourceGroups(graph,part):
   redesign?redesignGroups(graph,part,method,options.max_leaf_nodes):dependencyGroups(graph,part,method,target);
  if(groups.length<2)return next;
  // A source-directory anchor repeated below itself would reuse a part ID.
  // The direct residual members use their exact membership instead.
  for(const group of groups){
   if(group.anchor?.kind==='source-directory'&&group.anchor.value===part.anchor?.value)group.anchor=null;
  }
  if(!redesign)groups.sort((a,b)=>a.members[0]-b.members[0]);
  next.strategy=method;
  next.children=childEdges(graph,part,groups).map(group=>divide(group,depth+1));
  return next;
 }
 return divide(root,0);
}

function describe(graph,plan,options){
 const parts=[{part:plan,depth:0}],leaves=[];
 let depth=0;
 for(let i=0;i<parts.length;i++){
  const item=parts[i];
  if(item.part.children.length)for(const child of item.part.children)parts.push({part:child,depth:item.depth+1});
  else {
   leaves.push(item.part);
   depth=Math.max(depth,item.depth);
  }
 }
 const byLeaf=new Map();
 const counts=leaves.map(leaf=>leaf.members.length);
 leaves.forEach((leaf,i)=>leaf.members.forEach(node=>byLeaf.set(node,i)));
 const total=graph.nodes.length,maxLeafNodes=Math.max(...counts);
 const containmentTotal=graph.parents.filter(parent=>parent!==null).length;
 const containmentCuts=graph.parents.reduce((sum,parent,child)=>sum+Number(parent!==null&&byLeaf.get(parent)!==byLeaf.get(child)),0);
 const cutEdges=graph.links.reduce((sum,{source,target})=>sum+Number(byLeaf.get(source)!==byLeaf.get(target)),0);
 const nodesOverCapacity=counts.reduce((sum,size)=>sum+Math.max(0,size-options.max_leaf_nodes),0);
 const workReduction=total?1-counts.reduce((sum,size)=>sum+(size/total)**2,0):0;
 const cutRatio=cutEdges/(graph.links.length||1);
 const containmentCutRatio=containmentCuts/(containmentTotal||1);
 const scopeCost=leaves.length>1?Math.min(.35,(leaves.length-1)/(total||1)) : 0;
 const score=leaves.length>1?
  workReduction-1.35*cutRatio-.45*containmentCutRatio-.35*nodesOverCapacity/(total||1)-scopeCost:0;
 return {nodes:total,edges:graph.links.length,parts:parts.length,leaves:leaves.length,depth,maxLeafNodes,
  maxLeafIncidentEdges:Math.max(...leaves.map(leaf=>leaf.internal.length+leaf.boundary.length)),
  maxLeafBoundaryEdges:Math.max(...leaves.map(leaf=>leaf.boundary.length)),
  overCapacityLeaves:counts.filter(size=>size>options.max_leaf_nodes).length,nodesOverCapacity,
  cutEdges,internalEdges:graph.links.length-cutEdges,containmentCuts,cutRatio,cohesion:1-cutRatio,
  estimatedWorkReduction:workReduction,score};
}

function offer(plan,statistics,options){
 if(plan.children.length===0)return 'No meaningful split under this strategy';
 if(statistics.nodes<=options.max_leaf_nodes)return 'Whole source already fits the local size target';
 if(statistics.cutRatio>.45)return 'Too many declared relationships cross component boundaries';
 if(statistics.maxLeafNodes>statistics.nodes*.85)return 'Largest component remains close to the whole source';
 if(statistics.score<.15)return 'Boundary and workspace costs outweigh the estimated local work reduction';
 return null;
}

function materialize(graph,part,isRoot=false){
 return {id:partId(graph,part,isRoot),label:part.label,strategy:part.strategy,anchor:part.anchor,
  nodeIds:part.members.map(i=>graph.nodes[i].id),children:part.children.map(child=>materialize(graph,child)),
  relationships:{internal:part.internal.map(i=>graph.links[i].edge.id),boundary:part.boundary.map(i=>graph.links[i].edge.id)}};
}

function partitionChoices(graph,policy){
 const baseline=makePlan(graph,'whole',policy);
 const choices=[{strategy:'whole',plan:baseline,statistics:describe(graph,baseline,policy),reason:null}];
 if(policy.strategy==='whole')return choices;
 const requested=redesignMethods.includes(policy.strategy)?[policy.strategy]:methods;
 for(const strategy of requested){
  const plan=makePlan(graph,strategy,policy),statistics=describe(graph,plan,policy);
  choices.push({strategy,plan,statistics,reason:redesignMethods.includes(strategy)?
   (hasDependencyScope(plan)?null:'No dependency hub could be separated'):offer(plan,statistics,policy)});
 }
 return choices;
}

function planReceipt(graph,sourceFingerprint,policy,choices,selected,reason){
 return {format:'DiagramEngineSourceDecomposition',version:1,documentId:graph.id,sourceFingerprint,
  options:policy,strategy:selected.strategy,status:selected.strategy==='whole'?'whole':'decomposed',reason,
  root:materialize(graph,selected.plan,true),statistics:selected.statistics,
  candidates:choices.map(choice=>({strategy:choice.strategy,statistics:choice.statistics,
   eligible:choice.reason===null,reason:choice.reason,selected:choice===selected}))};
}

function adaptiveChoice(choices){
 return choices.reduce((best,candidate)=>candidate.reason===null&&candidate.statistics.score>best.statistics.score?candidate:best);
}

export function decomposeSource(document,options={}){
 const value=validate(document),policy=normalize(options),graph=makeGraph(value);
 if(redesignMethods.includes(policy.strategy))graph.namespaces=graph.nodes.map(node=>dependencyNamespace(node.metadata));
 const choices=partitionChoices(graph,policy),original=choices[0];
 let selected=original,reason='Whole-source strategy requested';
 if(policy.strategy==='adaptive'){
  selected=adaptiveChoice(choices);
  reason=selected===original?(graph.nodes.length<=policy.max_leaf_nodes?
   'Whole source already fits the local size target':'No candidate demonstrated enough cohesion and local work reduction'):
   'The selected candidate improves estimated local work while retaining most relationships within components';
 }else if(policy.strategy!=='whole'){
  const candidate=choices.find(choice=>choice.strategy===policy.strategy);
  if(candidate.plan.children.length&&(!redesignMethods.includes(candidate.strategy)||candidate.reason===null)){
   selected=candidate;
   reason=candidate.reason??'Explicit strategy selected';
  }else reason=candidate.reason;
 }
 return planReceipt(graph,nativeFingerprint(value),policy,choices,selected,reason);
}

const hasDependencyScope=part=>part.anchor?.kind==='dependency-hub'||part.children.some(hasDependencyScope);

// These alternatives are offered only to the rendered redesign workflow.
// A star can have every edge across partition boundaries and still benefit
// from linked scopes, so the legacy cut-ratio gate does not decide here.
export function sourceRedesignPlans(document,options={}){
 const value=validate(document),policy=normalize(options),graph=makeGraph(value);
 if(policy.strategy!=='adaptive')fail('Source redesign compares its own dependency strategies');
 graph.namespaces=graph.nodes.map(node=>dependencyNamespace(node.metadata));
 const sourceFingerprint=nativeFingerprint(value),candidates=[],screened=[],seen=new Map();
 const membership=part=>part.children.length?
  part.children.map(membership).sort((a,b)=>stableByKey(JSON.stringify(a),JSON.stringify(b))):
  [...part.members].sort((a,b)=>a-b);
 for(const strategy of redesignMethods){
  const settings={...policy,strategy},choices=partitionChoices(graph,settings),choice=choices[1];
  if(choice.reason){
   screened.push({strategy,reason:choice.reason});
   continue;
  }
  const signature=JSON.stringify(membership(choice.plan));
  if(seen.has(signature)){
   screened.push({strategy,reason:'Equivalent recursive dependency scopes',equivalentTo:seen.get(signature)});
   continue;
  }
  seen.set(signature,strategy);
  candidates.push({strategy,plan:planReceipt(graph,sourceFingerprint,settings,choices,choice,
   strategy==='dependency-scope'?'Dependency hub organized by source namespace':'Dependency hub organized by declared relationship role')});
 }
 return {candidates,screened};
}

// A structural preference is a useful starting point for rendering, not a
// reason to rule out a composition with a different organization.
export function sourceDeliveryPlans(document){
 const value=validate(document),graph=makeGraph(value),policy=normalize({});
 const choices=partitionChoices(graph,policy),original=choices[0],adaptive=adaptiveChoice(choices);
 const index=buildSourceIndex(value);
 const signatures=new Map(),candidates=[],screened=[];
 const shape=part=>[part.label,part.children.length?part.children.map(shape):part.members];
 const admit=choice=>{
  const {strategy,plan,reason}=choice;
  if(choice!==original&&!plan.children.length){
   screened.push({strategy,reason});
   return;
  }
  const signature=JSON.stringify(shape(plan)),duplicate=signatures.get(signature);
  if(duplicate){
   screened.push({strategy,reason:'Same recursively grouped membership and page labels',equivalentTo:duplicate});
   return;
  }
  signatures.set(signature,strategy);
  candidates.push({strategy,plan:planReceipt(graph,index.sourceFingerprint,{...policy,strategy},choices,choice,
   reason??(choice===original?'Whole-source baseline':'Candidate for rendered comparison'))});
 };
 admit(original);
 if(adaptive!==original)admit(adaptive);
 const remaining=choices.filter(choice=>choice!==original&&choice!==adaptive)
  .sort((a,b)=>b.statistics.score-a.statistics.score||a.statistics.cutEdges-b.statistics.cutEdges);
 // Include a cohesion-based community option when genuinely distinct. Its
 // visual result can differ from the human-authored containment candidate.
 const community=remaining.find(choice=>choice.strategy==='community');
 if(community)admit(community);
 for(const choice of remaining)if(choice!==community)admit(choice);
 return {index,candidates,screened,structuralStrategy:adaptive.strategy};
}
