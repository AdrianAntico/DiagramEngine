import {defaults,align, arrange, clone, connectionContext, editSelection, equalNative, fail, fitLabels, group,
 immutableSnapshot, key, newEdge, newNode, schema, stringifyData, update} from './model';
import {assertLayerEdit, layerView} from './desktop-layers';
import {moveSection} from './process-edit';

const version='1.0.0', maxActions=20, maxIds=50, maxFind=100, maxRequest=65536;
const targetKinds=['node','edge'];
const baseShapes=['rectangle','roundrect','ellipse','diamond','document','database','note','path','polygon','sector'];
const layoutAlgorithms=schema.params.LayoutParams.algorithm.choices.filter(value=>!value.startsWith('elk-'));
const operations={
 discover:{execution_class:'read',required:[],optional:[],purpose:'List operations and action fields'},
 inspect:{execution_class:'read',required:[],optional:['kind','ids'],purpose:'Read document summary or explicitly named typed records'},
 find:{execution_class:'read',required:['query'],optional:['kind','limit'],purpose:'Find labels, IDs or connection endpoints'},
 inspect_selection:{execution_class:'read',required:[],optional:[],purpose:'Read current editor selection'},
 preview:{execution_class:'review',required:['expected','actions'],optional:['scope','checks','include_document'],purpose:'Validate and stage one native edit; show per-object changes and optional inspected facts'},
 apply:{execution_class:'edit',required:['expected','preview_id'],optional:[],purpose:'Apply this exact staged preview as one undoable edit'},
 undo:{execution_class:'edit',required:['expected'],optional:[],purpose:'Undo through the existing editor history'},
 redo:{execution_class:'edit',required:['expected'],optional:[],purpose:'Redo through the existing editor history'},
 save:{execution_class:'read',required:[],optional:[],purpose:'Return exact native JSON for the host to persist'},
 export:{execution_class:'read',required:['format'],optional:[],purpose:'Return the requested native export content'}
};
const actions={
 add_node:{required:['id','label','x','y'],optional:['shape','width','height','parent','z_index','path','vertices','sector_start','sector_sweep','sector_inner','style']},
 add_connection:{required:['id','source','target'],optional:['label','source_port','target_port','routing','direction','source_anchor','target_anchor','waypoints','traced_stroke']},
 set_label:{required:['kind','id','label'],optional:[]},
 set_style:{required:['kind','ids','style'],optional:[]},
 set_geometry:{required:['id','geometry'],optional:[]},
 set_route:{required:['id','route'],optional:[]},
 fit_labels:{required:['ids'],optional:[]},
 align:{required:['ids','mode'],optional:[]},
 move_section:{required:['ids','parent','x','y'],optional:[]},
 group:{required:['ids','id','label'],optional:['bounds']},
 arrange:{required:['ids'],optional:['fixed']}
};

function checkFields(input,required,optional) {
 if(!input||typeof input!=='object'||Array.isArray(input)||
    required.some(name=>!Object.hasOwn(input,name)))fail('Missing required operator fields: '+required.join(', '));
 const unexpected=Object.keys(input).find(name=>!required.includes(name)&&!optional.includes(name));
 if(unexpected!==undefined)fail('Unsupported operator field: '+unexpected);
}
function identity(value) {
 if(!Number.isSafeInteger(value)&&!(typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(value)))
  fail('Use a typed ASCII identity or safe integer');
 return value;
}
function typedIds(value,empty=false) {
 if(!Array.isArray(value)||value.length>maxIds||(!empty&&!value.length))
  fail('Supply '+(empty?'at most ':'1 to ')+maxIds+' typed identities');
 const ids=value.map(identity);
 if(new Set(ids.map(key)).size!==ids.length)fail('Typed identities must be distinct');
 return ids;
}
function kindOf(value) {
 if(!targetKinds.includes(value))fail('Kind must be node or edge');
 return value;
}
function labelText(value) {
 if(typeof value!=='string')fail('Label must be text');
 return value;
}
function objectIndex(items){return new Map(items.map(item=>[key(item.id),item]));}

function refusePlan(code, message, details={}) {
 const error=new Error('DIAGRAMENGINE: '+message);
 error.operator={code,...details};
 throw error;
}

function checkScope(scope, changes, before) {
 checkFields(scope,['nodes','edges'],[]);
 const selected={
  node: new Set(typedIds(scope.nodes,true).map(key)),
  edge: new Set(typedIds(scope.edges,true).map(key)),
 };
 const known={node: objectIndex(before.nodes),edge: objectIndex(before.edges)};
 for(const kind of targetKinds) for(const id of scope[kind+'s']) {
  if(!known[kind].has(key(id)))refusePlan('unknown_scope','Unknown scoped '+kind+' '+JSON.stringify(id));
 }
 for(const change of changes) {
  const identity=key(change.id),kind=change.kind;
  if(change.change==='added')selected[kind].add(identity);
  else if(!selected[kind].has(identity))refusePlan('out_of_scope','The plan modifies an unselected '+kind+' '+JSON.stringify(change.id),{kind,id:change.id});
 }
 for(const change of changes) {
  if(change.kind==='edge'&&change.change==='added') {
   for(const role of ['source','target']) {
    const id=change.after[role];
    if(!selected.node.has(key(id)))refusePlan('out_of_scope','The connection uses an unselected '+role+' '+JSON.stringify(id),{kind:'node',id,role});
   }
  }
  if(change.kind==='node'&&Object.hasOwn(change.after,'NodeParams')) {
   const parent=change.after.NodeParams.parent;
   const prior=change.before?.NodeParams?.parent??null;
   if(parent!==null&&parent!==prior&&!selected.node.has(key(parent)))
    refusePlan('out_of_scope','The plan places an object in an unselected group '+JSON.stringify(parent),{kind:'node',id:parent,role:'parent'});
  }
 }
}

function edit(doc,action,desktopWorkspace) {
 const name=action?.action_type;
 if(!Object.hasOwn(actions,name))fail('Unknown operator action');
 const spec=actions[name];
 checkFields(action,['action_type',...spec.required],spec.optional);
 if(name==='add_node') {
  const {id,label,x,y,shape='roundrect',width,height,parent=null}=action;
  if(!Number.isFinite(x)||!Number.isFinite(y))fail('Supply both finite node coordinates');
  if(!baseShapes.includes(shape))fail('Choose a built-in operator shape');
  const node=newNode(identity(id),labelText(label),x,y,shape);
  for(const field of ['path','vertices','sector_start','sector_sweep','sector_inner','z_index']){
   if(!Object.hasOwn(action,field))continue;
   if(field!=='z_index'&&shape!==(field==='path'?'path':field==='vertices'?'polygon':'sector'))
    fail(field+' requires the matching shape');
   node.NodeParams[field]=clone(action[field]);
  }
  if(Object.hasOwn(action,'style')){
   checkFields(action.style,[],Object.keys(schema.params.NodeStyleParams));
   node.NodeStyleParams={...node.NodeStyleParams,...clone(action.style)};
  }
  if(width!==undefined)node.NodeParams.width=width;
  if(height!==undefined)node.NodeParams.height=height;
  if(parent!==null) {
   identity(parent);
   if(desktopWorkspace&&layerView(doc)?.nodes.get(key(parent))?.editable===false)
    fail('Show and unlock the destination layer before editing');
   node.NodeParams.parent=parent;
  }
  return immutableSnapshot({...doc,nodes:[...doc.nodes,node]},doc);
 }
 if(name==='add_connection') {
  if(!doc.InteractionParams.connectable)fail('Connection editing is disabled');
  const {id,source,target,label='',source_port=null,target_port=null,routing,direction}=action;
  identity(source);identity(target);
  if(desktopWorkspace) {
   const layers=layerView(doc);
   if([source,target].some(id=>layers?.nodes.get(key(id))?.editable===false))
    fail('Show and unlock both endpoint layers before connecting');
  }
  const ports={source:source_port,target:target_port};
  for(const role of ['source','target']){
   const anchor=action[role+'_anchor'];
   if(anchor===undefined)continue;
   checkFields(anchor,['side','offset'],[]);
   if(ports[role]!==null)fail('Choose an existing port or a measured anchor per endpoint');
   const node=doc.nodes.find(n=>Object.is(n.id,action[role]));
   if(!node)fail('Unknown anchor endpoint');
   const matches=node.ports.filter(p=>p.side===anchor.side&&p.offset===anchor.offset);
   if(matches.length>1)fail('Ambiguous anchor. Supply an explicit port.');
   if(matches.length){ports[role]=matches[0].id;continue;}
   const port={...defaults('Port'),...anchor,id:'trace-'+typeof id+'-'+id+'-'+role,direction:'both'};
   const nodes=doc.nodes.map(n=>n===node?{...n,ports:[...n.ports,port]}:n);
   doc=immutableSnapshot({...doc,nodes},doc);
   ports[role]=port.id;
  }
  const error=connectionContext(doc).error(source,target,ports.source,ports.target);
  if(error)fail(error);
  const edge=newEdge(identity(id),source,target,ports.source,ports.target);
  if(action.waypoints!==undefined)edge.EdgeParams.waypoints=clone(action.waypoints);
  if(action.traced_stroke!==undefined){
   if(typeof action.traced_stroke!=='boolean')fail('Supply a boolean for traced_stroke');
   if(action.traced_stroke)edge.metadata.tracedStroke=true;
  }
  edge.label=labelText(label);
  if(routing!==undefined)edge.EdgeParams.routing=routing;
  if(direction!==undefined)edge.EdgeParams.direction=direction;
  return immutableSnapshot({...doc,edges:[...doc.edges,edge]},doc);
 }
 if(name==='set_label')return update(doc,{kind:kindOf(action.kind),target:identity(action.id),label:labelText(action.label)});
 if(name==='set_style') {
  const kind=kindOf(action.kind),param=kind==='node'?'NodeStyleParams':'EdgeStyleParams';
  checkFields(action.style,[],Object.keys(schema.params[param]));
  return editSelection(doc,typedIds(action.ids),kind,{[param]:action.style});
 }
 if(name==='set_geometry'||name==='set_route') {
  const node=name==='set_geometry', values=node?action.geometry:action.route;
  const fields=node?['x','y','width','height']:['routing','label_offset_x','label_offset_y'];
  checkFields(values,[],fields);
  if(!Object.keys(values).length)fail('Supply at least one field to change');
  return editSelection(doc,[identity(action.id)],node?'node':'edge',
   {[node?'NodeParams':'EdgeParams']:values});
 }
 const ids=typedIds(action.ids);
 if(name==='fit_labels')return fitLabels(doc,ids,{expandContainers:false});
 if(name==='align')return align(doc,ids,action.mode);
 if(name==='group'){
  const result=group(doc,ids,identity(action.id),labelText(action.label));
  if(action.bounds===undefined)return result;
  checkFields(action.bounds,['x','y','width','height'],[]);
  const container=result.nodes[0].NodeParams;
  if(container.parent!==null)fail('Explicit bounds require a top-level group');
  const {x,y}=action.bounds;
  for(const n of result.nodes)if(Object.is(n.NodeParams.parent,action.id)){
   n.NodeParams.x+=container.x-x;
   n.NodeParams.y+=container.y-y;
  }
  Object.assign(container,action.bounds);
  return result;
 }
 if(name==='move_section') {
  if(!Number.isFinite(action.x)||!Number.isFinite(action.y))fail('Supply both finite section coordinates');
  if(action.parent!==null&&desktopWorkspace&&layerView(doc)?.nodes.get(key(identity(action.parent)))?.editable===false)
   fail('Show and unlock the destination layer before editing');
  return moveSection(doc,ids,action.parent===null?null:identity(action.parent),action.x,action.y);
 }
 if(!layoutAlgorithms.includes(doc.LayoutParams.algorithm))fail('This selection uses a background layout algorithm; use the editor Arrange command');
 return arrange(doc,ids,Object.hasOwn(action,'fixed')?typedIds(action.fixed,true):[]);
}

function changesBetween(before,after) {
 const changes=[];
 for(const kind of targetKinds) {
  const prior=objectIndex(before[kind+'s']);
  for(const next of after[kind+'s']) {
   const previous=prior.get(key(next.id));
   if(!previous)changes.push({kind,id:next.id,change:'added',after:next});
   else if(!equalNative(previous,next)) {
    const fields=Object.keys(next).filter(name=>!equalNative(previous[name],next[name]));
    const changed=item=>Object.fromEntries(fields.map(name=>[name,item[name]]));
    changes.push({kind,id:next.id,change:'updated',before:changed(previous),after:changed(next)});
   }
  }
 }
 return clone(changes);
}

export function planOperatorActions(doc,plan,{desktopWorkspace=false,scope}={}) {
 if(!Array.isArray(plan)||!plan.length||plan.length>maxActions||stringifyData(plan).length>maxRequest)
  fail('Supply 1 to '+maxActions+' bounded operator actions');
 let next=doc;
 for(const [i,action] of plan.entries()) {
  if(!Object.hasOwn(actions,action?.action_type))
   refusePlan('unknown_action','Action '+(i+1)+': Unknown operator action',{action_index:i,allowed_actions:Object.keys(actions)});
  try {
   const updated=immutableSnapshot(edit(next,action,desktopWorkspace),next);
   if(desktopWorkspace)assertLayerEdit(next,updated);
   next=updated;
  } catch(error) {
   refusePlan('invalid_action','Action '+(i+1)+': '+String(error.message).replace(/^DIAGRAMENGINE: /,''),
    {action_index:i,action_type:action.action_type,fields:actions[action.action_type],identity:'Preserve string versus integer identity.'});
  }
 }
 const changes=changesBetween(doc,next);
 if(scope!==undefined)checkScope(scope,changes,doc);
 return {document:next,changes};
}

export function operatorActionFields() { return clone(actions); }
export {changesBetween as operatorChanges};

const goalFields = {
 node:{label:node=>node.label,parent:node=>node.NodeParams.parent,shape:node=>node.NodeParams.shape,
  x:node=>node.NodeParams.x,y:node=>node.NodeParams.y,width:node=>node.NodeParams.width,height:node=>node.NodeParams.height},
 edge:{label:edge=>edge.label,source:edge=>edge.source,target:edge=>edge.target,
  direction:edge=>edge.EdgeParams.direction,routing:edge=>edge.EdgeParams.routing},
};

function inspectFacts(checks,document,changes,source) {
 if(!Array.isArray(checks)||checks.length>24)fail('Supply at most 24 goal checks');
 const tables={node:objectIndex(document.nodes),edge:objectIndex(document.edges)};
 const evidence=[];
 for(const check of checks) {
  checkFields(check,['id','predicate','args','expect'],[]);
  if(typeof check.predicate!=='string'||!Array.isArray(check.args))fail('Use a named diagram predicate and argument array');
  let value;
  if(check.predicate==='document.changed_only') {
   if(check.args.length!==2)fail('changed_only needs allowed node and edge IDs');
   const allowed={node:new Set(typedIds(check.args[0],true).map(key)),edge:new Set(typedIds(check.args[1],true).map(key))};
   value=changes.every(change=>allowed[change.kind].has(key(change.id)));
  } else {
   const [kind,field,...extra]=check.predicate.split('.');
   if(extra.length||!targetKinds.includes(kind))fail('Unsupported diagram predicate');
   const [id,styleField]=check.args;
   const config=kind==='node'?'NodeStyleParams':'EdgeStyleParams';
   const style=field==='style';
   if(check.args.length!==(style?2:1)||(style&&!Object.hasOwn(schema.params[config],styleField))||
      (!style&&field!=='exists'&&!Object.hasOwn(goalFields[kind],field)))fail('Unsupported diagram predicate or arguments');
   const item=tables[kind].get(key(identity(id)));
   if(field==='exists')value=Boolean(item);
   else if(item)value=style?item[config][styleField]:goalFields[kind][field](item);
  }
  if(value!==undefined)evidence.push({predicate:check.predicate,args:check.args,value,source,kind:'inspection'});
 }
 return clone({schema:'rsn_state_v1',evidence});
}

function brief(kind,item,nodes) {
 const result={kind,id:item.id,label:item.label};
 if(kind==='node')return {...result,shape:item.NodeParams.shape,parent:item.NodeParams.parent};
 return {...result,source:item.source,target:item.target,
  source_label:nodes.get(key(item.source)).label,target_label:nodes.get(key(item.target)).label};
}

// One ephemeral preview per mount. The native store owns document revision,
// history, access, and events, including the commit of every accepted plan.
export function createOperator(store,{engineId,desktopWorkspace,commit,history,exportContent}) {
 let staged=null,serial=0;
 const context=()=>({engineId,documentId:store.get().id,revision:store.getRevision(),
  openVersion:store.snapshot().openVersion});
 const response=(status,result)=>({schema_version:version,status,context:context(),result});
 const current=expected=>{
  checkFields(expected,['engineId','documentId','revision','openVersion'],[]);
  const now=context();
  if(Object.keys(now).some(field=>!Object.is(now[field],expected[field])))refusePlan('stale_revision','Stale operator revision; inspect before editing');
  if(store.snapshot().mode!=='author'||!store.get().EditorParams.editable)fail('Editing requires author mode and editable document');
  if(!store.isStable())fail('Finish the current canvas interaction first');
 };
 return request=>{
  if(stringifyData(request).length>maxRequest)fail('Operator request exceeds 65,536 JSON text code units');
  const operation=request?.operation;
  if(!Object.hasOwn(operations,operation))fail('Unknown operator operation');
  const spec=operations[operation];
  checkFields(request,['operation',...spec.required],spec.optional);
  const doc=store.get(),state=store.snapshot();
  if(operation==='discover')return response('ok',clone({operations,actions,limits:{maxActions,maxIds,maxFind,maxRequest},
   types:{kinds:targetKinds,identity:'ASCII identifier string or safe integer; preserve type',shapes:baseShapes,geometry:schema.params.NodeParams,
    layoutAlgorithms,routing:schema.params.EdgeParams.routing.choices,direction:schema.params.EdgeParams.direction.choices,
    style:{node:schema.params.NodeStyleParams,edge:schema.params.EdgeStyleParams},
    exportFormats:['svg','python','r']}}));
  if(operation==='inspect') {
   if(!Object.hasOwn(request,'ids')&&!Object.hasOwn(request,'kind'))return response('ok',{title:doc.title,mode:state.mode,
    editable:doc.EditorParams.editable,counts:{nodes:doc.nodes.length,edges:doc.edges.length},
    layout:doc.LayoutParams.algorithm,history:{undo:state.undo,redo:state.redo}});
   const kind=kindOf(request.kind),index=objectIndex(doc[kind+'s']);
   const records=typedIds(request.ids).map(id=>{
    const value=index.get(key(id));
    if(!value)fail('Unknown '+kind+' identity: '+JSON.stringify(id));
    return value;
   });
   return response('ok',clone({kind,records}));
  }
  if(operation==='find'||operation==='inspect_selection') {
   const selected=operation==='inspect_selection',nodes=objectIndex(doc.nodes);
   if(!selected&&(typeof request.query!=='string'||!request.query.trim()||request.query.length>160))
    fail('Supply search text from 1 to 160 characters');
   const limit=Object.hasOwn(request,'limit')?request.limit:maxFind;
   if(!Number.isInteger(limit)||limit<1||limit>maxFind)fail('Find limit must be between 1 and '+maxFind);
   const kinds=Object.hasOwn(request,'kind')?[kindOf(request.kind)]:targetKinds;
   const query=request.query?.trim().toLowerCase(),matches=[];
   let total=0;
   for(const kind of kinds) {
    const selection=new Set(state.selection[kind+'s'].map(key));
    for(const item of doc[kind+'s']) {
     if(selected&&!selection.has(key(item.id)))continue;
     const result=brief(kind,item,nodes);
     if(!selected&&![result.id,result.label,result.source,result.target,result.source_label,result.target_label]
         .some(value=>String(value??'').toLowerCase().includes(query)))continue;
     total++;
     if(matches.length<limit)matches.push(result);
    }
   }
   return response('ok',{total,matches});
  }
  if(operation==='save')return response('ok',{format:'json',content:stringifyData(doc)});
  if(operation==='export') {
   if(!['svg','python','r'].includes(request.format))fail('Operator export supports svg, python or r');
   return response('ok',{format:request.format,content:exportContent(request.format)});
  }
  current(request.expected);
  if(operation==='undo'||operation==='redo') {
   staged=null;
   const changed=store.getRevision();
   history(operation);
   return response(store.getRevision()===changed?'unchanged':'model_applied',null);
  }
  if(operation==='preview') {
   staged=null;
   if(Object.hasOwn(request,'include_document')&&typeof request.include_document!=='boolean')fail('Use a boolean for include_document');
   const {document:next,changes}=planOperatorActions(doc,request.actions,{desktopWorkspace,scope:request.scope});
   const checks=Object.hasOwn(request,'checks')?clone(request.checks):null;
   const facts=checks===null?null:inspectFacts(checks,next,changes,'native-preview:'+state.revision);
   const initial=checks===null?null:inspectFacts(checks,doc,[],'native-before:'+state.revision);
   staged={id:'preview-'+(++serial),before:doc,next,checks,openVersion:state.openVersion,revision:state.revision};
   return response('previewed',{preview_id:staged.id,changes,...(request.include_document&&{document:stringifyData(next)}),...(facts&&{facts,initial})});
  }
  if(!staged||staged.id!==request.preview_id||staged.before!==doc||staged.revision!==state.revision||
     staged.openVersion!==state.openVersion)fail('Missing or stale operator preview; review the changes again');
  const {next,before,checks}=staged;
  const result=commit(next);
  staged=null;
  if(checks!==null) {
   const actual=store.get();
   const facts=inspectFacts(checks,actual,changesBetween(before,actual),'native-applied:'+store.getRevision());
   return response(result.status,{facts});
  }
  return response(result.status,null);
 };
}
