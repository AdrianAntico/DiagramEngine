import {defaults, equalNative, fail, key, positions, validate} from './model';
import {nativeFingerprint} from './native-fingerprint';
import {assertLayerEdit, layerView} from './desktop-layers';
import {supportsSourceDecompositionStrategy} from './source-hierarchy';

const planFormat='DiagramEngineSourceDecomposition';
const identity=id=>typeof id==='string'||Number.isSafeInteger(id);
const sameIds=(candidate,actual)=>Array.isArray(candidate)&&candidate.length===actual.size&&
 candidate.every(id=>identity(id)&&actual.has(key(id)))&&new Set(candidate.map(key)).size===actual.size;
const sameContent=(a,b)=>equalNative(a,b)||nativeFingerprint(a)===nativeFingerprint(b);

// A plan proposes component boundaries only. Canonical records and their
// owning relationships are read from the bound source.
export function verifySourceHierarchy(source, plan, stored=false) {
 if(plan?.format!==planFormat||plan.version!==1||!identity(plan.documentId)||key(plan.documentId)!==key(source.id)||
    plan.sourceFingerprint!==nativeFingerprint(source))
  fail('Source hierarchy does not match the current native document');
 const options=plan.options;
 if(!options||!supportsSourceDecompositionStrategy(options.strategy)||
    !Number.isInteger(options.max_leaf_nodes)||options.max_leaf_nodes<2||options.max_leaf_nodes>75||
    !Number.isInteger(options.max_depth)||options.max_depth<1||options.max_depth>8||
    !['whole','decomposed'].includes(plan.status))
  fail('Use a verified source hierarchy with valid decomposition options');
 const nodes=new Map(source.nodes.map(n=>[key(n.id),n]));
 const edges=new Map(source.edges.map((edge,order)=>[key(edge.id),{edge,order}]));
 const incident=new Map([...nodes.keys()].map(id=>[id,[]]));
 for(const [id,{edge}] of edges){
  incident.get(key(edge.source)).push(id);
  if(key(edge.target)!==key(edge.source)) incident.get(key(edge.target)).push(id);
 }
 const parts=new Map();
 function visit(part,depth) {
  if(!part||typeof part.id!=='string'||!part.id.trim()||part.id.length>160||parts.has(part.id)||
     typeof part.label!=='string'||!part.label.trim()||!Array.isArray(part.children)||
     depth>options.max_depth||parts.size>=Math.max(1,2*nodes.size))
   fail('Invalid component identity or hierarchy depth');
  const normalized={id:part.id,label:part.label,children:[],members:new Set()};
  parts.set(part.id,normalized);
  for(const child of part.children){
   const next=visit(child,depth+1);
   for(const member of next.members){
    if(normalized.members.has(member)) fail('Source entity is assigned to multiple components');
    normalized.members.add(member);
   }
   normalized.children.push(next);
  }
  if(!normalized.children.length){
   if(!Array.isArray(part.nodeIds)||(!part.nodeIds.length&&(depth!==0||nodes.size!==0))||
      part.nodeIds.some(id=>!identity(id)||!nodes.has(key(id)))) fail('Unknown source entity in component');
   normalized.members=new Set(part.nodeIds.map(key));
   if(normalized.members.size!==part.nodeIds.length) fail('Duplicate source entity in component');
  }
  if((!stored||!normalized.children.length)&&!sameIds(part.nodeIds,normalized.members))
   fail('Component membership does not equal the union of its children');
  const internal=new Set(),boundary=new Set(),scanned=new Set();
  for(const node of normalized.members){
   for(const id of incident.get(node)){
    if(scanned.has(id)) continue;
    scanned.add(id);
    const {edge}=edges.get(id);
    (normalized.members.has(key(edge.source))&&normalized.members.has(key(edge.target))?internal:boundary).add(id);
   }
  }
  if(!stored&&(!sameIds(part.relationships?.internal,internal)||!sameIds(part.relationships?.boundary,boundary)))
   fail('Component relationship receipt differs from the original connections');
  const ordered=ids=>[...ids].map(id=>edges.get(id)).sort((a,b)=>a.order-b.order).map(record=>record.edge);
  normalized.internal=ordered(internal);
  normalized.boundary=ordered(boundary);
  return normalized;
 }
 const root=visit(plan.root,0);
 if(root.members.size!==nodes.size||Boolean(root.children.length)!==(plan.status==='decomposed'))
  fail('Source hierarchy must account for every original entity');
 const compact=part=>({id:part.id,label:part.label,children:part.children.map(compact),
  ...(!part.children.length?{nodeIds:[...part.members].map(id=>nodes.get(id).id)}:{})});
 const order=new Map(source.nodes.map((node,i)=>[key(node.id),i]));
 return {root,parts,nodes,order,receipt:{format:planFormat,version:1,documentId:source.id,
  sourceFingerprint:plan.sourceFingerprint,status:plan.status,options:{
   strategy:options.strategy,max_leaf_nodes:options.max_leaf_nodes,max_depth:options.max_depth,
  },root:compact(root)}};
}

function localWorkspace(source,hierarchy,part) {
 const outside=identity=>!part.members.has(key(identity));
 const externalParents=[];
 const nodes=[...part.members].sort((a,b)=>hierarchy.order.get(a)-hierarchy.order.get(b)).map(id=>{
  const node=hierarchy.nodes.get(id);
  const parent=node.NodeParams.parent;
  if(parent===null||!outside(parent)) return node;
  const protectedLayers=hierarchy.layerFlags??=layerView(source)??false;
  if(protectedLayers&&protectedLayers.nodes.get(id).editable===false)
   fail('Show and unlock the affected layers before opening this component across its parent boundary');
  externalParents.push({id:node.id,parent});
  const world=hierarchy.world??=positions(source);
  return {...node,NodeParams:{...node.NodeParams,...world.get(key(node.id)),parent:null}};
 });
 const boundary=part.boundary.map(edge=>{
  const side=outside(edge.source)?'source':'target';
  const external=hierarchy.nodes.get(key(edge[side]));
  const portId=edge.EdgeParams[side+'_port'];
  return {edge,external:{side,id:external.id,label:external.label,parent:external.NodeParams.parent,
   port:portId===null?null:external.ports.find(port=>port.id===portId)}};
 });
 const document=validate({...source,id:part.id,title:part.label,nodes,edges:part.internal,
  ViewportParams:defaults('ViewportParams'),metadata:{
   sourceWorkspace:{source:source.id,component:part.id,externalParents},
   ...(source.metadata.diagramStudioLayers?{diagramStudioLayers:source.metadata.diagramStudioLayers}:{}),
  }});
 return {document,component:part.id,boundary,fingerprint:nativeFingerprint({document,boundary})};
}

export function sourceWorkspace(document,plan,component=null) {
 const source=validate(document),hierarchy=verifySourceHierarchy(source,plan);
 const part=component===null?hierarchy.root:hierarchy.parts.get(component);
 if(!part) fail('Unknown source component');
 return localWorkspace(source,hierarchy,part);
}

const nodeContent=node=>{
 const {NodeStyleParams,NodeParams:{x,y,width,height,...params},...record}=node;
 return {...record,NodeParams:params};
};
const edgeContent=edge=>{
 const {EdgeStyleParams,EdgeParams:{routing,waypoints,label_offset_x,label_offset_y,...params},...record}=edge;
 return {...record,EdgeParams:params};
};

export function reviewedSourceWorkspaces(source,hierarchy,workspaces) {
 if(!Array.isArray(workspaces)||workspaces.length>hierarchy.parts.size) fail('Use a list of reviewed leaf workspaces');
 const reviewed=new Map();
 for(const item of workspaces){
  const part=hierarchy.parts.get(item?.component);
  if(!part||part.children.length||reviewed.has(part.id)) fail('Choose distinct source leaf workspaces');
  const current=localWorkspace(source,hierarchy,part);
  if(item.fingerprint!==current.fingerprint||!Array.isArray(item.boundary)||!sameContent(item.boundary,current.boundary))
   fail('Source workspace is stale or its boundary receipt has changed');
  const edited=validate(item.document);
  const {nodes,edges,LayoutParams,...header}=edited;
  const {nodes:beforeNodes,edges:beforeEdges,LayoutParams:beforeLayout,...before}=current.document;
  if(!sameContent(header,before)||!sameContent(nodes.map(nodeContent),beforeNodes.map(nodeContent))||
     !sameContent(edges.map(edgeContent),beforeEdges.map(edgeContent)))
   fail('Reviewed workspaces can change presentation while preserving original records and interfaces');
  if(!source.EditorParams.editable&&!sameContent(edited,current.document))
   fail('Editor is read-only');
  const normalized={...before,LayoutParams,
   nodes:nodes.map((node,i)=>sameContent(node,beforeNodes[i])?beforeNodes[i]:node),
   edges:edges.map((edge,i)=>sameContent(edge,beforeEdges[i])?beforeEdges[i]:edge)};
  assertLayerEdit(current.document,normalized);
  reviewed.set(part.id,normalized);
 }
 return reviewed;
}
