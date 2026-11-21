import {key, parseData, stringifyData} from './model';

function category(change) {
 if(change.change==='added') return 'Added';
 if(change.change==='removed') return 'Removed';
 if(change.change==='reordered') return 'Order';
 const [root,field]=change.path??[];
 if(change.kind==='edges'&&['source','target'].includes(root)) return 'Relationship';
 if(root==='EdgeParams'&&['source_port','target_port','direction'].includes(field)) return 'Relationship';
 if(root==='NodeParams'&&field==='parent') return 'Group';
 if(root==='NodeParams'||root==='EdgeParams'||root==='LayoutParams') return 'Layout';
 if(['NodeStyleParams','EdgeStyleParams','ThemeParams'].includes(root)) return 'Style';
 return 'Content';
}

export function publicationReview(payload, publication, pages, make, navigate, download) {
 if(typeof payload!=='string'||!publication) return null;
 const review=parseData(payload);
 const panel=make('section'),reveal=make('details');
 panel.className='de-publication-panel de-publication-review';
 panel.setAttribute('aria-label','Publication review');
 reveal.open=true;
 reveal.append(make('summary','Publication review'),make('p',review.status==='conflict'?'Unresolved conflict. The previous publication is open.':'Proposed publication. Review affected views before publishing.'));
 panel.append(reveal);
 const open=(page,selection)=>{
  reveal.open=false;
  navigate(page,selection);
 };
 const exactValues=values=>{
  const list=make('dl');
  list.className='de-publication-values';
  for(const [label,value,present=true] of values) {
   const column=make('div');
   column.append(make('dt',label),make('dd',present?stringifyData(value):'Absent'));
   list.append(column);
  }
  return list;
 };
 const focusChange=change=>{
  if(!Object.hasOwn(change,'id')) return null;
  const kind=change.kind==='nodes'?'node':change.kind==='edges'?'edge':null;
  if(!kind) return null;
  const entries=kind==='node'?publication.components:publication.relationships;
  const item=entries.get(key(change.id));
  if(!item) return null;
  const button=make('button','Locate '+JSON.stringify(change.id));
  button.type='button';
  button.addEventListener('click',()=>open(item.page,{kind,id:change.id}));
  return button;
 };
 if(review.conflict) {
  const notice=make('section'),conflict=review.conflict;
  notice.append(make('h3','Conflict'),make('p',conflict.message));
  if(conflict.operation) {
   const action=focusChange(conflict.operation);
   if(action) notice.append(action);
   const authored=[['Saved base',conflict.operation.before],['Reviewed edit',conflict.operation.after],
    ['Incoming source',conflict.incoming,conflict.incoming_present!==false]];
   if(typeof conflict.metadata_key==='string') {
    const field=conflict.metadata_key;
    const alternatives=authored.map(([label,record])=>{
     const present=record!==null&&typeof record==='object'&&Object.hasOwn(record,field);
     return [label,present?record[field]:null,present];
    });
    notice.append(exactValues(alternatives));
   } else notice.append(exactValues(authored));
  }
  if(review.choiceNote)notice.append(make('p',review.choiceNote));
  if(Array.isArray(review.decisionFiles)&&review.decisionFiles.length){
   const actions=make('div');
   actions.className='de-publication-paging';
   for(const file of review.decisionFiles) {
    if(!['use-incoming.json','keep-reviewed.json'].includes(file?.path)||!conflict.choices?.includes(file.choice)) continue;
    const button=make('button',file.label);
    button.type='button';
    button.addEventListener('click',()=>download(file.path,stringifyData({
     ...review.choiceBundle,decisions:[...review.choiceBundle.decisions,{choice:file.choice,conflict}],
    },2)+'\n','application/json'));
    actions.append(button);
   }
   notice.append(make('p','Download one choice. Run Publish source again with that decision file and a new output folder.'),actions);
  }
  reveal.append(notice);
 }
 for(const [name,changes] of [['Source changes',review.sourceChanges],['Replayed review edits',review.reviewedChanges]]) {
  const fold=make('details'),shown=make('div'),filter=make('select'),bar=make('div');
  if(!changes.length) continue;
  fold.append(make('summary',name+' ('+changes.length+')'));
  for(const group of ['All changes',...new Set(changes.map(category))]) filter.append(make('option',group));
  const label=make('label','Change type ');
  label.append(filter);
  const prev=make('button','Previous changes'),next=make('button','Next changes'),status=make('span');
  prev.type=next.type='button';
  status.setAttribute('aria-live','polite');
  bar.className='de-publication-paging';
  bar.append(prev,status,next);
  let offset=0;
  const limit=12;
  function list() {
   const rows=filter.selectedIndex===0?changes:changes.filter(change=>category(change)===filter.value);
   const items=rows.slice(offset,offset+limit).map(change=>{
    const details=make('details');
    let title=category(change)+' '+(change.kind==='order'?change.field:change.kind);
    if(Object.hasOwn(change,'id')) {
     const current=change.kind==='nodes'?publication.components:publication.relationships;
     const item=current.get(key(change.id));
     const name=change.after?.label||change.before?.label||item?.record.label;
     title+=' '+(name?name+' / ':'')+JSON.stringify(change.id);
    }
    if(change.path?.length) title+=' / '+change.path.join('.');
    details.append(make('summary',title));
    const action=focusChange(change);
    if(action&&change.change!=='removed') details.append(action);
    if(change.change==='added'||change.change==='removed') {
     const record=make('details');
     record.append(make('summary','Native record'),make('pre',stringifyData(change.after??change.before,2)));
     details.append(record);
    }else details.append(exactValues([['Before',change.before],['After',change.after]]));
    return details;
   });
   shown.replaceChildren(...items);
   status.textContent=(offset+1)+' to '+Math.min(offset+limit,rows.length)+' of '+rows.length;
   prev.disabled=offset===0;
   next.disabled=offset+limit>=rows.length;
  }
  filter.addEventListener('change',()=>{offset=0;list();});
  prev.addEventListener('click',()=>{offset-=limit;list();});
  next.addEventListener('click',()=>{offset+=limit;list();});
  fold.append(label,shown,bar);
  fold.addEventListener('toggle',()=>{if(fold.open&&!shown.firstChild)list();});
  reveal.append(fold);
 }
 if(review.changedPages.length||review.removedPages.length) {
  const fold=make('details');
  fold.append(make('summary','Affected pages ('+(review.changedPages.length+review.removedPages.length)+')'));
  const index=pages[0].metadata.publicationIndex;
  const typedPages=items=>new Set(Array.isArray(items)?items.map(key):[]);
  const retained=typedPages(index.retainedLayouts),rebuilt=typedPages(index.rebuiltLayouts);
  const paint=Array.isArray(index.paintReview)?index.paintReview:[];
  for(const id of review.changedPages) {
   const position=pages.findIndex(page=>key(page.id)===key(id));
   if(position<0) continue;
   const identity=key(id);
   const notes=retained.has(identity)?['layout retained']:rebuilt.has(identity)?['layout rebuilt']:[];
   const edits=paint.find(entry=>entry&&key(entry.page)===identity);
   if(edits?.retained?.length) notes.push('reviewed colors kept');
   if(edits?.sourceOverlaps?.length) notes.push('overlapping source colors used');
   const link=make('button',pages[position].title+(notes.length?' ('+notes.join(', ')+')':''));
   link.type='button';
   link.addEventListener('click',()=>open(position));
   fold.append(link);
  }
  for(const id of review.removedPages) fold.append(make('p','Removed page '+JSON.stringify(id)));
  reveal.append(fold);
 }
 return panel;
}
