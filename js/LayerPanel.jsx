import React, {useState} from 'react';
import {baseLayer, layersOf} from './desktop-layers';
import {key} from './model';

export function LayerPanel({document, view, selected, active, setActive, change, select, focus, editable}) {
 const layers=layersOf(document), layer=layers.find(item=>item.id===active)??layers[0];
 const [name,setName]=useState(''), [limit,setLimit]=useState(40);
 const [problem,setProblem]=useState(''),[open,setOpen]=useState(false);
 const members=collection=>!open?[]:document[collection].filter(item=>(view?.[collection].get(key(item.id))?.layer??baseLayer)===layer.id);
 const nodes=members('nodes'), edges=members('edges');
 const allowed=(collection,item)=>view?.[collection].get(key(item.id))?.editable!==false;
 const objects=[...nodes.map(item=>['nodes',item]),...edges.map(item=>['edges',item])];
 const available=objects.some(([collection,item])=>allowed(collection,item));
 const index=layers.indexOf(layer);
 const move=()=>change('move',layer.id,{nodes:new Set(selected.nodes.map(key)),edges:new Set(selected.edges.map(key))});
 const edit=(action,id,value)=>{
  try {change(action,id,value);setProblem('');return true;}
  catch(error){setProblem(error.message.replace(/^DIAGRAMENGINE:\s*/,''));return false;}
 };
 return <details className="de-layer-panel" data-workspace-section="layers" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Layers <small>{layers.length} · {layer.name}</small></summary>
  {open&&<div className="de-layer-workspace">
   <div>
    <ol className="de-layer-list" aria-label="Layers front to back">
     {[...layers].reverse().map(item=><li key={item.id}>
      <button type="button" aria-pressed={item.id===layer.id} onClick={()=>{setActive(item.id);setLimit(40);setName('');setProblem('');}}>{item.name}</button>
      <label><input type="checkbox" aria-label={item.name+' visible'} checked={item.visible} disabled={!editable}
       onChange={()=>edit('visibility',item.id)}/> Visible</label>
      <label><input type="checkbox" aria-label={item.name+' locked'} checked={item.locked} disabled={!editable}
       onChange={()=>edit('lock',item.id)}/> Lock</label>
     </li>)}
    </ol>
    <form className="de-layer-actions" onSubmit={event=>{event.preventDefault();const id='layer-'+crypto.randomUUID();
     if(edit('add',id,name)){setActive(id);setName('');setLimit(40);}
    }}>
     <input aria-label="Layer name" placeholder="Layer name" maxLength={80} value={name} onChange={event=>setName(event.target.value)}/>
     <button disabled={!editable||!name.trim()}>Add layer</button>
     <button type="button" disabled={!editable||!name.trim()} onClick={()=>{if(edit('rename',layer.id,name))setName('');}}>Rename</button>
    </form>
    <div className="de-layer-actions">
     <button disabled={!editable||index===0||index===layers.length-1} onClick={()=>edit('order',layer.id,1)}>Layer forward</button>
     <button disabled={!editable||index<=1} onClick={()=>edit('order',layer.id,-1)}>Layer backward</button>
     <button disabled={!editable||index===0||layer.locked} onClick={()=>{if(edit('delete',layer.id))setActive(baseLayer);}}
      title="Delete the layer and move its objects to Base">Delete layer → Base</button>
    </div>
   </div>
   <div className="de-layer-contents">
    <strong>{layer.name} · {objects.length} {objects.length===1?'object':'objects'}</strong>
    <div className="de-layer-actions">
     <button disabled={!available||!document.InteractionParams.selection} onClick={()=>select(
      nodes.filter(item=>allowed('nodes',item)).map(item=>item.id),edges.filter(item=>allowed('edges',item)).map(item=>item.id))}>Select layer objects</button>
     <button disabled={!editable||layer.locked||!layer.visible||!(selected.nodes.length||selected.edges.length)}
      onClick={()=>{try{move();setProblem('');}catch(error){setProblem(error.message.replace(/^DIAGRAMENGINE:\s*/,''));}}}>Move selection here</button>
    </div>
    {!!objects.length&&<ul aria-label="Layer objects">
     {objects.slice(0,limit).map(([collection,item])=><li key={collection+key(item.id)}>
      <button disabled={!allowed(collection,item)||!document.InteractionParams.selection}
       onClick={event=>focus(collection==='nodes'?'node':'edge',item.id,event.currentTarget)}
       title={typeof item.id+' '+String(item.id)}>{item.label||String(item.id)}</button>
      <small>{collection==='nodes'?'Shape':'Connection'}</small>
     </li>)}
    </ul>}
    {objects.length>limit&&<button onClick={()=>setLimit(limit+40)}>Show more objects</button>}
    {!layer.visible&&<p>Show this layer to select its objects.</p>}
    {layer.locked&&<p>Unlock this layer to edit its objects.</p>}
   </div>
  </div>}
  {problem&&<p className="de-layer-problem" role="alert">{problem}</p>}
 </details>;
}
