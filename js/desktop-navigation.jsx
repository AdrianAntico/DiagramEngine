import React,{useState} from 'react';
import {key,positions} from './model';

const group=node=>node?.NodeParams.shape==='group';
export const navigationName=node=>node.label.trim()||String(node.id);
const parent=node=>node.NodeParams.parent===null?null:key(node.NodeParams.parent);

export function navigationIndex(document,layers) {
 const nodes=new Map(),children=new Map(),groups=new Set();
 for(const node of document.nodes){
  const id=key(node.id);
  if(layers?.nodes.get(id)?.visible===false||node.metadata?.projectedOpacity===0)continue;
  nodes.set(id,node);
  if(group(node))groups.add(id);
  const owner=parent(node);
  if(!children.has(owner))children.set(owner,[]);
  children.get(owner).push(node);
 }
 const edges=new Map();
 for(const edge of document.edges){
  const id=key(edge.id);
  if(nodes.has(key(edge.source))&&nodes.has(key(edge.target))&&layers?.edges.get(id)?.visible!==false)edges.set(id,edge);
 }
 return {nodes,children,groups,edges,layers,world:positions(document)};
}

export function navigationProjection(index,scope,connection=null) {
 const {nodes,children,groups,edges}=index;
 if(scope!==null&&!groups.has(scope)||connection!==null&&!edges.has(connection))return null;
 const trail=[];
 for(let id=scope;id!==null&&nodes.has(id);id=parent(nodes.get(id)))trail.unshift(nodes.get(id));
 const members=children.get(scope)??[], branch=new Map(),counts=new Map();
 for(const member of members){
  const id=key(member.id),pending=[member];
  for(let i=0;i<pending.length;i++){
   const child=key(pending[i].id);
   branch.set(child,id);
   for(const descendant of children.get(child)??[])pending.push(descendant);
  }
  counts.set(id,pending.length-1);
 }
 if(scope!==null)branch.set(scope,scope);
 const links=[],visibleEdges=new Set(),summary=new Map();
 const targets=connection===null ? members.map(node=>key(node.id)) :
  [key(edges.get(connection).source),key(edges.get(connection).target)];
 if(!targets.length&&scope!==null)targets.push(scope);
 const visibleNodes=new Set(targets),ancestorNodes=new Set();
 for(const id of visibleNodes){
  const node=nodes.get(id),owner=node&&parent(node);
  if(owner!==null&&nodes.has(owner)&&!visibleNodes.has(owner)){
   visibleNodes.add(owner);
   ancestorNodes.add(owner);
  }
 }
 for(const [id,edge] of edges){
  const source=key(edge.source),target=key(edge.target),from=branch.get(source),to=branch.get(target);
  if(connection===null ? visibleNodes.has(source)&&visibleNodes.has(target)&&
     !ancestorNodes.has(source)&&!ancestorNodes.has(target) : id===connection)visibleEdges.add(id);
  if(connection===null&&!visibleEdges.has(id)&&from!==to&&from!==scope&&to!==scope&&
     visibleNodes.has(from)&&visibleNodes.has(to)&&!ancestorNodes.has(from)&&!ancestorNodes.has(to)){
   const direction=edge.EdgeParams.direction,identity=JSON.stringify([from,to,direction]);
   const entry=summary.get(identity)??{identity,from,to,direction,count:0};
   entry.count++;
   summary.set(identity,entry);
  }
  if((from===undefined&&to===undefined)||(from!==undefined&&from===to&&scope!==from&&
     (source!==from||target!==to)))continue;
  links.push({edge,source:nodes.get(source),target:nodes.get(target),boundary:from===undefined||to===undefined});
 }
 return {trail,members,links,counts,summary:[...summary.values()],visibleNodes,ancestorNodes,visibleEdges,targets};
}

export function navigationBounds(index,ids) {
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 for(const id of ids){
  const node=index.nodes.get(id),at=index.world.get(id);
  if(!node||!at)continue;
  left=Math.min(left,at.x);top=Math.min(top,at.y);
  right=Math.max(right,at.x+node.NodeParams.width);bottom=Math.max(bottom,at.y+node.NodeParams.height);
 }
 return left===Infinity?null:{x:left,y:top,width:right-left,height:bottom-top};
}

export function NavigationPanel({index,projection,active,connection,change,trace,select,edit,close,fit}) {
 const [search,setSearch]=useState(''),[page,setPage]=useState(0);
 const [links,setLinks]=useState(false);
 if(!active)return <section className="de-navigation" aria-label="Navigate diagram">
  <p>Browse one level of the diagram at a time. Open a group to see its shapes and follow its connections.</p>
  <button type="button" onClick={()=>change(null)}>Show overview</button>
 </section>;
 const term=search.trim().toLowerCase();
 const objects=projection.members.filter(node=>!term||navigationName(node).toLowerCase().includes(term)||
  (typeof node.id+' '+String(node.id)).toLowerCase().includes(term));
 const rows=links?projection.links.filter(({edge,source,target})=>!term||
  [edge.label,String(edge.id),navigationName(source),navigationName(target)].some(value=>value.toLowerCase().includes(term))):objects;
 const last=Math.max(0,Math.ceil(rows.length/20)-1),current=Math.min(page,last);
 const scoped=(id)=>{setPage(0);setSearch('');setLinks(false);change(id);};
 const traced=connection===null?null:index.edges.get(connection);
 return <section className="de-navigation" aria-label="Navigate diagram">
  <nav aria-label="Diagram levels">
   <button type="button" aria-current={projection.trail.length===0&&!traced?'page':undefined} onClick={()=>scoped(null)}>Overview</button>
   {projection.trail.map((node,i)=><button key={key(node.id)} type="button"
    aria-current={i===projection.trail.length-1&&!traced?'page':undefined}
    onClick={()=>scoped(key(node.id))}>{navigationName(node)}</button>)}
  </nav>
  <div className="de-navigation-actions">
   <button type="button" onClick={fit}>{traced?'Fit connection':'Fit this level'}</button>
   <button type="button" onClick={close}>Return to full diagram</button>
  </div>
  {traced?<div className="de-navigation-trace">
   <strong>{traced.label||'Connection'}</strong>
   <div>Source: {navigationName(index.nodes.get(key(traced.source)))}</div>
   <div>Target: {navigationName(index.nodes.get(key(traced.target)))}</div>
   <div className="de-navigation-actions">
    <button type="button" onClick={()=>trace(null)}>Back to level</button>
    <button type="button" onClick={()=>select('node',traced.source)}>Focus source</button>
    <button type="button" onClick={()=>select('node',traced.target)}>Focus target</button>
    {edit&&<button type="button" disabled={index.layers?.edges.get(connection)?.editable===false}
     onClick={()=>edit('edge',traced.id)}>Edit connection</button>}
   </div>
  </div>:<>
   <label>Filter this level<input aria-label="Filter this diagram level" type="search" value={search}
    onChange={event=>{setSearch(event.target.value);setPage(0);}}/></label>
   <div className="de-navigation-actions">
    <button type="button" aria-pressed={!links} onClick={()=>{setLinks(false);setPage(0);}}>Objects ({projection.members.length})</button>
    <button type="button" aria-pressed={links} onClick={()=>{setLinks(true);setPage(0);}}>Connections ({projection.links.length})</button>
   </div>
   <ul>{rows.slice(current*20,(current+1)*20).map(row=>links?
    <li key={key(row.edge.id)}>
     <button type="button" onClick={()=>trace(key(row.edge.id))}>{row.edge.label||'Trace connection'}</button>
     <span>{navigationName(row.source)} {row.edge.EdgeParams.direction==='directed'?'→':row.edge.EdgeParams.direction==='bidirectional'?'↔':'—'} {navigationName(row.target)}{row.boundary?' · Outside this level':''}</span>
    </li>:<li key={key(row.id)}>
     <button type="button" onClick={()=>group(row)?scoped(key(row.id)):select('node',row.id)}>{navigationName(row)}</button>
     {group(row)?<span>{index.children.get(key(row.id))?.length??0} direct · {projection.counts.get(key(row.id))} inside</span>:
      edit&&<button type="button" disabled={index.layers?.nodes.get(key(row.id))?.editable===false}
       aria-label={'Edit '+navigationName(row)} onClick={()=>edit('node',row.id)}>Edit</button>}
    </li>)}</ul>
   {!rows.length&&<p>No matching {links?'connections':'objects'} at this level.</p>}
   {last>0&&<div className="de-navigation-actions">
    <button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button>
    <span>{current*20+1}–{Math.min(rows.length,(current+1)*20)} of {rows.length}</span>
    <button type="button" disabled={current===last} onClick={()=>setPage(current+1)}>Next</button>
   </div>}
  </>}
 </section>;
}
