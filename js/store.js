import {clone,parseSnapshot,key,fail,immutableSnapshot,equalNative} from './model';
export function makeStore(root,initial,initialMode){let doc=typeof initial==='string'?parseSnapshot(initial):immutableSnapshot(initial),revision=0,openVersion=0,snapshot,selection={nodes:[],edges:[]},undo=[],redo=[],status='Ready',dead=false,mode=initialMode,viewport=clone(doc.ViewportParams);const listeners=new Set();
 const publish=()=>{snapshot={doc,revision,openVersion,selection,undo:undo.length,redo:redo.length,status,mode,viewport};for(const fn of listeners)fn();};
 const emit=reason=>root.dispatchEvent(new CustomEvent('diagramengine:change',{bubbles:true,detail:{id:doc.id,revision,reason,...(reason==='viewport'?{viewport:clone(doc.ViewportParams)}:{})}}));
 const check=()=>{if(dead)fail('Component was destroyed');};
 const retainSelection=(previous,next)=>{
  const keep=(ids,prior,items)=>{
   if(!ids.length||items===prior)return ids;
   const remaining=ids.filter(id=>items.some(item=>key(item.id)===key(id)));
   return remaining.length===ids.length?ids:remaining;
  };
  const nodes=keep(selection.nodes,previous.nodes,next.nodes),edges=keep(selection.edges,previous.edges,next.edges);
  if(nodes!==selection.nodes||edges!==selection.edges)selection={nodes,edges};
 };
 function commit(next,reason='update',before=doc,record=true){check();next=immutableSnapshot(next,doc);if(reason!=='open'&&root.hasAttribute('data-de-page')&&key(next.id)!==key(doc.id))fail('Page identities are fixed within a document');if(equalNative(before,next))return {status:'unchanged',revision};
  if(record){undo.push(immutableSnapshot(before));if(undo.length>64)undo.shift();redo=[];}
  if(mode==='reader'&&!equalNative(next.ViewportParams,doc.ViewportParams))viewport=clone(next.ViewportParams);
  retainSelection(doc,next);doc=next;revision++;status=reason+' / revision '+revision;publish();emit(reason);return {status:'model_applied',revision};
 }
 const store={get:()=>{check();return doc;},getRevision:()=>revision,subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},snapshot:()=>snapshot,commit,mode:value=>{check();if(!["author","reader"].includes(value))fail("mode must be author or reader");if(mode!==value){mode=value;viewport=clone(doc.ViewportParams);publish();}return {mode,revision};},view:value=>{check();viewport={...value};publish();},
 say:message=>{if(!dead){status=message;publish();}},select:(nodes=[],edges=[])=>{check();const value={nodes:[...nodes],edges:[...edges]};if(JSON.stringify(value)!==JSON.stringify(selection)){selection=value;publish();root.dispatchEvent(new CustomEvent("diagramengine:selection",{bubbles:true,detail:{id:doc.id,nodes:clone(nodes),edges:clone(edges)}}));}},
 live:next=>{check();doc=immutableSnapshot(next,doc);publish();},
 history:direction=>{check();const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;if(!from.length)return;to.push(doc);const next=from.pop();retainSelection(doc,next);doc=next;revision++;status=direction+' / revision '+revision;publish();emit(direction);},
 pageTitle:title=>{
  check();
  const withTitle=value=>immutableSnapshot({...value,title},value);
  undo=undo.map(withTitle);redo=redo.map(withTitle);
  return commit(withTitle(doc),'rename page',doc,false);
 },
 open:(value,switchPage=false)=>{check();const next=typeof value==='string'?parseSnapshot(value,doc):immutableSnapshot(value,doc);if(!switchPage&&root.hasAttribute('data-de-page')&&key(next.id)!==key(doc.id))fail('Use Open document to replace pages, or open the diagram separately');openVersion++;viewport=clone(next.ViewportParams);undo=[];redo=[];selection={nodes:[],edges:[]};const result=commit(next,'open',doc,false);if(result.status==='unchanged')publish();return result;},
 destroy:()=>{dead=true;listeners.clear();doc=null;snapshot=null;undo=[];redo=[];selection=null;viewport=null;},inspect:()=>{check();return {revision,document:clone(doc),selection:clone(selection),history:{undo:undo.length,redo:redo.length},mode,viewport:clone(mode==='reader'?viewport:doc.ViewportParams),state:'native retained diagram; change events acknowledge model, not compositor paint'};}};
 publish();return store;
}
