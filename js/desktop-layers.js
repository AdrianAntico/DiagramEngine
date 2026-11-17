import {equalNative, fail, key} from './model';

const definitions = 'diagramStudioLayers';
const membership = 'diagramStudioLayer';
export const baseLayer = 'base';
const base = {id:baseLayer, name:'Base', visible:true, locked:false};
const cache = new WeakMap();

export function layersOf(document) {
 const layers = document.metadata[definitions];
 if (!Array.isArray(layers) || !layers.length || layers.length>64 || layers[0]?.id!==baseLayer) return [base];
 const ids = new Set();
 for (const layer of layers) {
  if (!layer || typeof layer.id!=='string' || !layer.id || ids.has(layer.id) ||
      typeof layer.name!=='string' || !layer.name.trim() || typeof layer.visible!=='boolean' ||
      typeof layer.locked!=='boolean') return [base];
  ids.add(layer.id);
 }
 return layers;
}

export function placeOnLayer(item, layer) {
 const metadata = {...item.metadata};
 if (layer===baseLayer) delete metadata[membership];
 else metadata[membership] = layer;
 return {...item, metadata};
}

export function layerView(document) {
 const sequence = layersOf(document);
 if (sequence.length===1 && sequence[0].visible && !sequence[0].locked) return null;
 let byEdges=cache.get(document.nodes);
 if(!byEdges){byEdges=new WeakMap();cache.set(document.nodes,byEdges);}
 let byMetadata=byEdges.get(document.edges);
 if(!byMetadata){byMetadata=new WeakMap();byEdges.set(document.edges,byMetadata);}
 const previous=byMetadata.get(document.metadata);
 if(previous)return previous;
 const order = new Map(sequence.map((layer,i)=>[layer.id,i]));
 const own = item => {
  const rank = order.get(item.metadata[membership])??0, layer=sequence[rank];
  return {layer:layer.id, rank, visible:layer.visible, editable:layer.visible&&!layer.locked, locked:layer.locked};
 };
 const nodes = new Map(), index = new Map(document.nodes.map(node=>[key(node.id),node]));
 for (const node of document.nodes) {
  const pending=[];
  let current=node;
  while (current && !nodes.has(key(current.id))) {
   pending.push(current);
   current=current.NodeParams.parent===null?null:index.get(key(current.NodeParams.parent));
  }
  let parent=current?nodes.get(key(current.id)):null;
  while (pending.length) {
   const item=pending.pop(), flags=own(item);
   if (parent) {
    flags.visible &&= parent.visible;
    flags.editable &&= parent.editable;
    flags.locked ||= parent.locked;
   }
   nodes.set(key(item.id),flags);
   parent=flags;
  }
 }
 const edges = new Map(document.edges.map(edge=>{
  const flags=own(edge), from=nodes.get(key(edge.source)), to=nodes.get(key(edge.target));
  flags.visible &&= from.visible&&to.visible;
  flags.editable &&= from.editable&&to.editable;
  flags.locked ||= from.locked||to.locked;
  return [key(edge.id),flags];
 }));
 const view={nodes,edges};
 byMetadata.set(document.metadata,view);
 return view;
}

// Layer commands edit only their own native metadata. Ordinary authoring may not
// change inaccessible records or implicitly move a locked child with its parent.
export function assertLayerEdit(before,next) {
 if (before.nodes===next.nodes && before.edges===next.edges && before.metadata===next.metadata) return;
 const prior=layerView(before), after=layerView(next);
 if (!equalNative(before.metadata[definitions]??null,next.metadata[definitions]??null))
  fail('Edit layer settings in the Layers panel');
 if (!prior && !after) return;
 const blocked=()=>fail('Show and unlock the affected layers before editing');
 const nextNodes = new Map(next.nodes.map(node=>[key(node.id),node]));
 const oldNodes = new Map(before.nodes.map(node=>[key(node.id),node]));
 for (const collection of ['nodes','edges']) {
  if (before[collection]===next[collection] && collection==='edges') continue;
  const nextRecords=collection==='nodes'?nextNodes:new Map(next.edges.map(edge=>[key(edge.id),edge]));
  const oldKeys=new Set();
  for (const record of before[collection]) {
   const id=key(record.id), following=nextRecords.get(id), original=prior?.[collection].get(id);
   oldKeys.add(id);
   if (following && original?.layer!==after?.[collection].get(id)?.layer) fail('Move objects through the Layers panel');
   if (original?.editable===false && !equalNative(record,following??null)) blocked();
   if (following && original?.editable && after?.[collection].get(id)?.editable===false) blocked();
   if (collection==='nodes' && original?.editable===false) {
    let parent=record.NodeParams.parent;
    while (parent!==null) {
     const oldParent=oldNodes.get(key(parent)), newParent=nextNodes.get(key(parent));
     const a=oldParent.NodeParams,b=newParent?.NodeParams;
     if (!b || !['x','y','parent'].every(field=>Object.is(a[field],b[field]))) blocked();
     parent=a.parent;
    }
   }
  }
  for (const [id] of nextRecords) if (!oldKeys.has(id) && after?.[collection].get(id)?.editable===false) blocked();
 }
}

export function changeLayer(document, action, id, argument) {
 const sequence=layersOf(document), index=sequence.findIndex(layer=>layer.id===id), layer=sequence[index];
 let layers=sequence.slice(), nodes=document.nodes, edges=document.edges;
 const checkedName=value=>{
  const name=value.trim();
  if (!name || name.length>80) fail('Enter a layer name up to 80 characters');
  if (sequence.some(item=>item.id!==id&&item.name.toLowerCase()===name.toLowerCase())) fail('A layer already has that name');
  return name;
 };
 if (action==='add') {
  if (layer || sequence.length>=64) fail('Layer limit reached');
  layers.push({id,name:checkedName(argument),visible:true,locked:false});
 } else {
  if (!layer) fail('Choose an existing layer');
  if (action==='move') {
   if (!layer.visible || layer.locked) fail('Show and unlock the destination layer first');
   const view=layerView(document);
   const assign=(collection,items)=>items.map(item=>{
    const id=key(item.id);
    if (!argument[collection].has(id)) return item;
    if (view?.[collection].get(id)?.editable===false) fail('Show and unlock the selected objects first');
    return placeOnLayer(item,layer.id);
   });
   nodes=assign('nodes',nodes);
   edges=assign('edges',edges);
  } else if (action==='delete') {
   if (index===0 || layer.locked) fail('The Base layer must remain and locked layers must be unlocked first');
   layers.splice(index,1);
   const release=item=>item.metadata[membership]===id?placeOnLayer(item,baseLayer):item;
   nodes=nodes.map(release);edges=edges.map(release);
  } else if (action==='order') {
   const target=index+argument;
   if (index===0 || target<1 || target>=layers.length) return document;
   [layers[index],layers[target]]=[layers[target],layers[index]];
  } else if (action==='rename') layers[index]={...layer,name:checkedName(argument)};
  else if (action==='visibility') layers[index]={...layer,visible:!layer.visible};
  else if (action==='lock') layers[index]={...layer,locked:!layer.locked};
  else fail('Unknown layer action');
 }
 return {...document,nodes,edges,metadata:{...document.metadata,[definitions]:layers}};
}
