import {key} from './model';

const kinds=new Set(['overview','subsystem','detail','relationships']);
const indexRecords=items=>new Map(items.map(item=>[key(item.id),item]));
const identity=value=>typeof value==='string'||Number.isSafeInteger(value);
const display=record=>record.label||JSON.stringify(record.id);
const arrows={directed:'\u2192',bidirectional:'\u2194',undirected:'\u2014'};

export function publicationReader(pages){
 const index=pages[0].metadata.publicationIndex;
 if(index?.version!==1||!identity(index.source)||!Array.isArray(index.nodes)||!Array.isArray(index.edges))return null;
 const byPage=new Map(pages.map((page,i)=>[key(page.id),i]));
 const source=byPage.get(key(index.source));
 if(source===undefined||source===0)return null;

 const original=pages[source],nodes=indexRecords(original.nodes),edges=indexRecords(original.edges);
 const contents=pages.map(page=>({nodes:indexRecords(page.nodes),edges:indexRecords(page.edges)}));
 const views=new Map();
 for(const [i,page] of pages.entries()){
  if(i===source)continue;
  const view=page.metadata.publication;
  if(!view||!kinds.has(view.kind)||(i===0)!==(view.kind==='overview')||
     (i===0?view.parent!==null:!identity(view.parent))||!Array.isArray(view.links))return null;
  const parent=i===0?null:byPage.get(key(view.parent)),links=new Map();
  if(parent===undefined||parent===source)return null;
  for(const link of view.links){
   if(!identity(link?.node)||!identity(link?.page))return null;
   const node=key(link.node),destination=byPage.get(key(link.page));
   if(destination===undefined||destination===i||!contents[i].nodes.has(node)||links.has(node))return null;
   if(Object.hasOwn(link,'target')&&(!identity(link.target)||!contents[destination].nodes.has(key(link.target))))return null;
   links.set(node,{page:destination,target:link.target});
  }
  views.set(i,{parent,links});
 }
 const rooted=new Set([0]);
 for(const i of views.keys()){
  const seen=new Set();
  let current=i;
  while(!rooted.has(current)){
   if(seen.has(current))return null;
   seen.add(current);
   current=views.get(current)?.parent;
  }
  for(const position of seen)rooted.add(position);
 }

 const locations={nodes:new Map(),edges:new Map()};
 for(const [kind,records] of [['nodes',nodes],['edges',edges]]){
  const homes=locations[kind];
  if(index[kind].length!==records.size)return null;
  for(const entry of index[kind]){
   if(!identity(entry?.id)||!identity(entry?.page))return null;
   const id=key(entry.id),home=byPage.get(key(entry.page));
   if(!records.has(id)||homes.has(id)||home===undefined||!contents[home][kind].has(id))return null;
   homes.set(id,home);
  }
 }

 const components=new Map(),relationships=new Map(),incident=new Map();
 for(const [id,node] of nodes){
  components.set(id,{record:node,kind:'node',label:display(node),page:locations.nodes.get(id)});
  incident.set(id,[]);
 }
 for(const [id,edge] of edges){
  const from=components.get(key(edge.source)),to=components.get(key(edge.target));
  const relationship=from.label+' '+arrows[edge.EdgeParams.direction]+' '+to.label;
  const label=edge.label?edge.label+' / '+relationship:relationship;
  const item={record:edge,kind:'edge',label,page:locations.edges.get(id),from,to};
  relationships.set(id,item);
  incident.get(key(edge.source)).push(item);
  if(key(edge.source)!==key(edge.target))incident.get(key(edge.target)).push(item);
 }

 const records=[...components.values(),...relationships.values()].map(item=>({
  item,name:item.label.toLowerCase(),id:String(item.record.id).toLowerCase(),
  literal:JSON.stringify(item.record.id).toLowerCase()
 }));
 return {source,views,components,relationships,incident,records};
}

const resultLimit=16;

export function publicationPanel(publication,pages,make,open){
 const panel=make('section'),finder=make('details'),results=make('ul'),count=make('p'),searchPages=make('div');
 panel.className='de-publication-panel';
 panel.setAttribute('aria-label','Publication index');
 const trail=make('p');
 trail.className='de-publication-path';
 const label=make('label','Search publication'),input=make('input');
 input.type='search';
 input.placeholder='Name or ID';
 label.append(input);
 count.setAttribute('aria-live','polite');
 results.className='de-publication-matches';
 results.hidden=true;
 finder.append(make('summary','Find components and relationships'),label,count,results,searchPages);

 const inspection=make('details'),summary=make('summary'),entries=make('div');
 inspection.append(summary,entries);
 entries.className='de-publication-inspection';
 inspection.hidden=true;
 panel.append(trail,finder,inspection);

 const destination=item=>open(item.page,{kind:item.kind,id:item.record.id});
 const action=(title,item,note='')=>{
  const button=make('button');
  button.type='button';
  button.className='de-publication-item';
  const kind=item.kind==='node'?'Component':'Relationship';
  button.append(make('span',title),make('small',(note?note+' / ':'')+kind+' '+JSON.stringify(item.record.id)+' / '+pages[item.page].title));
  button.addEventListener('click',()=>destination(item));
  return button;
 };
 const paginate=(offset,limit,total,label,change)=>{
  const paging=make('div');
  paging.className='de-publication-paging';
  const control=(title,next,disabled)=>{
   const button=make('button',title);
   button.type='button';
   button.disabled=disabled;
   button.addEventListener('click',()=>change(next));
   return button;
  };
  paging.append(control('Previous '+label,offset-limit,offset===0),
   make('span',(offset+1)+'-'+Math.min(offset+limit,total)+' of '+total),
   control('More '+label,offset+limit,offset+limit>=total));
  return paging;
 };
 input.addEventListener('input',()=>{
  const query=input.value.trim().toLowerCase();
  const ranked=[[],[],[]],tokens=query.split(/\s+/);
  if(query)for(const {item,name,id,literal} of publication.records){
   const fields=[name,id,literal];
   if(fields.includes(query))ranked[0].push(item);
   else if(fields.some(value=>value.startsWith(query)))ranked[1].push(item);
   else if(tokens.every(token=>fields.some(value=>value.includes(token))))ranked[2].push(item);
  }
  const matches=ranked.flat();
  function render(offset){
   const items=matches.slice(offset,offset+resultLimit).map(item=>{
    const li=make('li');
    li.append(action(item.label,item));
    return li;
   });
   results.replaceChildren(...items);
   results.hidden=!items.length;
   searchPages.replaceChildren();
   if(matches.length>resultLimit)searchPages.append(paginate(offset,resultLimit,matches.length,'matches',next=>{
    render(next);
    results.querySelector('button')?.focus();
   }));
  }
  render(0);
  count.textContent=!query?'':matches.length?matches.length+(matches.length===1?' match':' matches'):
   'No matching components or relationships';
 });

 function describePath(index,returnTo){
  const names=[pages[index].title];
  let cursor=index===publication.source?returnTo:publication.views.get(index)?.parent;
  while(cursor!==null&&cursor!==undefined){
   names.unshift(pages[cursor].title);
   cursor=publication.views.get(cursor)?.parent;
  }
  trail.textContent=names.join(' / ');
 }

 function inspect(nodes=[],edges=[],expanded=false){
  const selected=nodes.length===1&&!edges.length?publication.components.get(key(nodes[0])):
   edges.length===1&&!nodes.length?publication.relationships.get(key(edges[0])):null;
  inspection.hidden=!selected;
  entries.replaceChildren();
  if(!selected){inspection.open=false;return;}
  if(expanded)inspection.open=true;
  const value=selected.record;
  if(selected.kind==='edge'){
   summary.textContent='Relationship: '+selected.label;
   const port=(label,id)=>id===null?label:label+' at port '+id;
   const direction=value.EdgeParams.direction;
   const [from,to]=direction==='directed'?['Source','Target']:['First endpoint','Second endpoint'];
   entries.append(action(port(from,value.EdgeParams.source_port)+': '+selected.from.label,selected.from),
    action(port(to,value.EdgeParams.target_port)+': '+selected.to.label,selected.to));
   return;
  }
  const connections=publication.incident.get(key(value.id));
  summary.textContent='Relationships for '+selected.label+' ('+connections.length+')';
  if(!connections.length){entries.append(make('p','No original relationships'));return;}
  const limit=24;
  const render=offset=>{
   const items=connections.slice(offset,offset+limit).map(item=>{
    const edge=item.record,source=key(edge.source),target=key(edge.target);
    const direction=source===target?'Self-connection':edge.EdgeParams.direction==='directed'?
     source===key(value.id)?'Outgoing':'Incoming':edge.EdgeParams.direction==='bidirectional'?'Both directions':'Undirected';
    return action(item.label,item,direction);
   });
   if(connections.length>limit)items.push(paginate(offset,limit,connections.length,'relationships',next=>{
    render(next);
    entries.querySelector('button')?.focus();
   }));
   entries.replaceChildren(...items);
  };
  render(0);
 }

 function compactInspection(){
  if(!inspection.contains(panel.ownerDocument.activeElement))inspection.open=false;
 }

 return {panel,describePath,inspect,compactInspection,closeFinder:()=>{finder.open=false;}};
}
