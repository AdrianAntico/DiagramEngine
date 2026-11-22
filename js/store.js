import {clone,parseSnapshot,key,fail,immutableSnapshot,equalNative} from './model';
import {assertLayerEdit, changeLayer, layerView} from './desktop-layers';
import {makeOperations, replayOperations} from './revisions';
export function makeStore(root,initial,initialMode,desktopWorkspace=false){let doc=typeof initial==='string'?parseSnapshot(initial):immutableSnapshot(initial),revision=0,openVersion=0,snapshot,selection={nodes:[],edges:[]},undo=[],redo=[],status='Ready',dead=false,mode=initialMode,viewport=clone(doc.ViewportParams);const listeners=new Set();
 let committed=doc;
 const getLayers=value=>desktopWorkspace?layerView(value):null;
 const publish=()=>{snapshot={doc,layers:getLayers(doc),revision,openVersion,selection,undo:undo.length,redo:redo.length,status,mode,viewport};for(const fn of listeners)fn();};
 const emit=reason=>root.dispatchEvent(new CustomEvent('diagramengine:change',{bubbles:true,detail:{id:doc.id,revision,reason,...(reason==='viewport'?{viewport:clone(doc.ViewportParams)}:{})}}));
 const check=()=>{if(dead)fail('Component was destroyed');};
 const emitSelection=()=>root.dispatchEvent(new CustomEvent('diagramengine:selection',{bubbles:true,detail:{id:doc.id,nodes:clone(selection.nodes),edges:clone(selection.edges)}}));
 const accessible=(doc,nodes,edges)=>{
  const layers=getLayers(doc);
  return layers?{nodes:nodes.filter(id=>layers.nodes.get(key(id))?.editable),
                 edges:edges.filter(id=>layers.edges.get(key(id))?.editable)}:{nodes,edges};
 };
 const retainSelection=(previous,next)=>{
  const keep=(ids,prior,items)=>{
   if(!ids.length||items===prior)return ids;
   const remaining=ids.filter(id=>items.some(item=>key(item.id)===key(id)));
   return remaining.length===ids.length?ids:remaining;
  };
  const nodes=keep(selection.nodes,previous.nodes,next.nodes),edges=keep(selection.edges,previous.edges,next.edges);
  const nextSelection=accessible(next,nodes,edges);
  if(!equalNative(selection,nextSelection)){selection=nextSelection;return true;}
  return false;
 };
 function commit(next,reason='update',before=doc,record=true,authorEdit=true){check();next=immutableSnapshot(next,doc);
  if(desktopWorkspace&&authorEdit)assertLayerEdit(doc,next);if(reason!=='open'&&root.hasAttribute('data-de-page')&&key(next.id)!==key(doc.id))fail('Page identities are fixed within a document');if(equalNative(before,next))return {status:'unchanged',revision};
  if(record){undo.push(immutableSnapshot(before));if(undo.length>64)undo.shift();redo=[];}
  if(mode==='reader'&&!equalNative(next.ViewportParams,doc.ViewportParams))viewport=clone(next.ViewportParams);
  const selectionChanged=retainSelection(doc,next);doc=next;committed=doc;revision++;status=reason+' / revision '+revision;publish();emit(reason);if(selectionChanged)emitSelection();return {status:'model_applied',revision};
 }
 const store={get:()=>{check();return doc;},getRevision:()=>revision,isStable:()=>doc===committed||equalNative(doc,committed),subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},snapshot:()=>snapshot,commit,mode:value=>{check();if(!["author","reader"].includes(value))fail("mode must be author or reader");if(mode!==value){mode=value;viewport=clone(doc.ViewportParams);publish();}return {mode,revision};},view:value=>{check();viewport={...value};publish();},
 say:message=>{if(!dead){status=message;publish();}},select:(nodes=[],edges=[])=>{check();const value=accessible(doc,[...nodes],[...edges]);if(!equalNative(value,selection)){selection=value;publish();emitSelection();}},
 changeLayer:(action,id,argument)=>{
  check();
  if(!desktopWorkspace||mode!=='author'||!doc.EditorParams.editable)fail('Editor is read-only');
  return commit(changeLayer(doc,action,id,argument),'layer '+action,doc,true,false);
 },
 live:next=>{check();next=immutableSnapshot(next,doc);if(desktopWorkspace)assertLayerEdit(doc,next);doc=next;publish();},
 history:direction=>{check();const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;if(!from.length)return;to.push(doc);const next=from.pop(), selectionChanged=retainSelection(doc,next);doc=next;committed=doc;revision++;status=direction+' / revision '+revision;publish();emit(direction);if(selectionChanged)emitSelection();},
 pageTitle:title=>{
  check();
  const withTitle=value=>immutableSnapshot({...value,title},value);
  undo=undo.map(withTitle);redo=redo.map(withTitle);
  return commit(withTitle(doc),'rename page',doc,false);
 },
 refreshReconstruction:(prior,incoming)=>{
  check();
  if(!desktopWorkspace||mode!=='author')fail('Open a desktop reconstruction draft for editing');
  if(!equalNative(doc,committed))return {status:'editing',revision};
  const before=parseSnapshot(prior),next=parseSnapshot(incoming);
  if(key(doc.id)!==key(before.id)||key(before.id)!==key(next.id))
   fail('A refinement must preserve the reconstruction identity');
  const rebase=value=>{
   const reviewed={...value,ViewportParams:before.ViewportParams};
   const operations=makeOperations(before,reviewed);
   const merged=operations.length?replayOperations(before,reviewed,next,operations):next;
   return immutableSnapshot({...merged,ViewportParams:value.ViewportParams},value);
  };
  // A refused worker update leaves both the visible value and every manual
  // undo/redo snapshot intact. The worker update is not a user history entry.
  const rebased=rebase(doc),past=undo.map(rebase),future=redo.map(rebase);
  undo=past;redo=future;
  return commit(rebased,'refine reconstruction',doc,false,false);
 },
 open:(value,switchPage=false)=>{check();const next=typeof value==='string'?parseSnapshot(value,doc):immutableSnapshot(value,doc);if(!switchPage&&root.hasAttribute('data-de-page')&&key(next.id)!==key(doc.id))fail('Use Open document to replace pages, or open the diagram separately');openVersion++;viewport=clone(next.ViewportParams);undo=[];redo=[];selection={nodes:[],edges:[]};const result=commit(next,'open',doc,false,false);if(result.status==='unchanged'){committed=doc;publish();}return result;},
 destroy:()=>{dead=true;listeners.clear();doc=null;committed=null;snapshot=null;undo=[];redo=[];selection=null;viewport=null;},inspect:()=>{check();return {revision,document:clone(doc),selection:clone(selection),history:{undo:undo.length,redo:redo.length},mode,viewport:clone(mode==='reader'?viewport:doc.ViewportParams),state:'native retained diagram; change events acknowledge model, not compositor paint'};}};
 publish();return store;
}
