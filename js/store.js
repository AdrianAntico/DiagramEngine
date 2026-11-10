import {clone,validate,parseJSON,key,fail,immutableSnapshot,equalNative} from './model';
export function makeStore(root,initial,initialMode){let doc=immutableSnapshot(initial),revision=0,snapshot,selection={nodes:[],edges:[]},undo=[],redo=[],status='Ready',dead=false,mode=initialMode,viewport=clone(initial.ViewportParams);const listeners=new Set();
 const publish=()=>{snapshot={doc,revision,selection,undo:undo.length,redo:redo.length,status,mode,viewport};for(const fn of listeners)fn();};
 const emit=reason=>root.dispatchEvent(new CustomEvent('diagramengine:change',{bubbles:true,detail:{id:doc.id,revision,reason}}));
 const check=()=>{if(dead)fail('Component was destroyed');};
 function commit(next,reason='update',before=doc,record=true){check();next=immutableSnapshot(next,doc);if(equalNative(before,next))return {status:'unchanged',revision};
  if(record){undo.push(immutableSnapshot(before));if(undo.length>64)undo.shift();redo=[];}
  if(mode==='reader'&&!equalNative(next.ViewportParams,doc.ViewportParams))viewport=clone(next.ViewportParams);
  doc=next;selection={nodes:selection.nodes.filter(id=>doc.nodes.some(n=>key(n.id)===key(id))),edges:selection.edges.filter(id=>doc.edges.some(n=>key(n.id)===key(id)))};revision++;status=reason+' / revision '+revision;publish();emit(reason);return {status:'model_applied',revision};
 }
 const store={get:()=>{check();return doc;},getRevision:()=>revision,subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},snapshot:()=>snapshot,commit,mode:value=>{check();if(!["author","reader"].includes(value))fail("mode must be author or reader");if(mode!==value){mode=value;viewport=clone(doc.ViewportParams);publish();}return {mode,revision};},view:value=>{check();viewport={...value};publish();},
 say:message=>{status=message;publish();},select:(nodes=[],edges=[])=>{check();const value={nodes:[...nodes],edges:[...edges]};if(JSON.stringify(value)!==JSON.stringify(selection)){selection=value;publish();root.dispatchEvent(new CustomEvent("diagramengine:selection",{bubbles:true,detail:{id:doc.id,nodes:clone(nodes),edges:clone(edges)}}));}},
 live:next=>{check();doc=immutableSnapshot(next,doc);publish();},
 history:direction=>{check();const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;if(!from.length)return;to.push(doc);doc=from.pop();selection={nodes:selection.nodes.filter(id=>doc.nodes.some(n=>key(n.id)===key(id))),edges:selection.edges.filter(id=>doc.edges.some(e=>key(e.id)===key(id)))};revision++;status=direction+' / revision '+revision;publish();emit(direction);},
 open:value=>{check();const next=typeof value==='string'?parseJSON(value):validate(value);viewport=clone(next.ViewportParams);undo=[];redo=[];selection={nodes:[],edges:[]};const result=commit(next,'open',doc,false);if(result.status==='unchanged')publish();return result;},
 destroy:()=>{dead=true;listeners.clear();},inspect:()=>{check();return {revision,document:clone(doc),selection:clone(selection),history:{undo:undo.length,redo:redo.length},mode,viewport:clone(mode==='reader'?viewport:doc.ViewportParams),state:'native retained diagram; change events acknowledge model, not compositor paint'};}};
 publish();return store;
}
