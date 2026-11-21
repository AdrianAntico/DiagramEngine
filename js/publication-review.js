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
 const positions=new Map(pages.map((page,i)=>[key(page.id),i]));
 const count=(length,one,many=one+'s')=>length+' '+(length===1?one:many);
 panel.className='de-publication-panel de-publication-review';
 panel.setAttribute('aria-label','Publication review');
 reveal.open=true;
 reveal.append(make('summary','Publication review'));
 if(review.status==='conflict') {
  reveal.append(make('p','Unresolved conflict. The previous publication is open.'));
 } else {
  const affected=review.changedPages.length,removed=review.removedPages.length;
  const introduced=review.newPages?.length??0,unchanged=pages.length-affected;
  const changed=affected-introduced;
  const pageSummary=[[introduced,'new page'],[changed,'updated page'],[removed,'removed page'],
   [unchanged,'unchanged page']].filter(([length])=>length>0).map(([length,one])=>count(length,one));
  reveal.append(make('p',pageSummary.join(' · ')));
  if(!review.sourceChanges.length&&!review.reviewedChanges.length&&!affected&&!removed) {
   reveal.append(make('p','The source and publication are unchanged.'));
  }
  if(review.renderReview?.selectionStatus==='needs-review'){
   const needs=make('details'),findings=make('ul');
   needs.open=true;
   needs.append(make('summary','Visual findings to review'));
   for(const finding of review.renderReview.findings){
    findings.append(make('li',finding.count+' · '+finding.message));
   }
   needs.append(findings);
   const views=make('ul');
   for(const finding of review.renderReview.pages){
    const position=positions.get(key(finding.id));
    if(position===undefined)continue;
    const action=make('button',pages[position].title+' ('+count(finding.labels,'label to inspect','labels to inspect')+')');
    action.type='button';
    action.addEventListener('click',()=>open(position));
    const view=make('li');
    view.append(action);
    views.append(view);
   }
   if(views.childElementCount)needs.append(views);
   reveal.append(needs);
  }
 }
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
 const entryForChange=change=>{
  if(!Object.hasOwn(change,'id')) return null;
  if(change.kind==='nodes')return publication.components.get(key(change.id));
  if(change.kind==='edges')return publication.relationships.get(key(change.id));
  return null;
 };
 const focusChange=change=>{
  const item=entryForChange(change);
  if(!item) return null;
  const button=make('button','Locate '+item.label);
  button.type='button';
  button.title=JSON.stringify(change.id);
  button.addEventListener('click',()=>open(item.page,{kind:item.kind,id:change.id}));
  return button;
 };
 if(review.conflict) {
  const notice=make('section'),conflict=review.conflict;
  notice.append(make('h3','Conflict'));
  const entry=conflict.operation&&entryForChange(conflict.operation);
  if(entry){
   const field=conflict.metadata_key??conflict.operation.path?.at(-1);
   notice.append(make('p',entry.label+(field?' · '+field:'')));
   const technical=make('details');
   technical.append(make('summary','Native conflict detail'),make('p',conflict.message));
   notice.append(technical);
  }else notice.append(make('p',conflict.message));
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
     const item=entryForChange(change);
     const name=change.after?.label||change.before?.label||item?.record.label;
     title+=' '+(name||JSON.stringify(change.id));
     details.title=JSON.stringify(change.id);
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
   bar.hidden=rows.length<=limit;
   prev.disabled=offset===0;
   next.disabled=offset+limit>=rows.length;
  }
  filter.addEventListener('change',()=>{offset=0;list();});
  prev.addEventListener('click',()=>{offset-=limit;list();});
  next.addEventListener('click',()=>{offset+=limit;list();});
  if(filter.options.length>2)fold.append(label);
  fold.append(shown,bar);
  fold.addEventListener('toggle',()=>{if(fold.open&&!shown.firstChild)list();});
  reveal.append(fold);
 }
 if(review.changedPages.length||review.removedPages.length) {
  const fold=make('details');
  fold.append(make('summary','Affected pages ('+(review.changedPages.length+review.removedPages.length)+')'));
  const index=pages[0].metadata.publicationIndex;
  const typedPages=items=>new Set(Array.isArray(items)?items.map(key):[]);
  const retained=typedPages(index.retainedLayouts),rebuilt=typedPages(index.rebuiltLayouts);
  const introduced=typedPages(review.newPages),previousTitles=new Map(
   (review.removedPageTitles??[]).map(page=>[key(page.id),page.title]));
  const paint=new Map((Array.isArray(index.paintReview)?index.paintReview:[]).map(entry=>[key(entry.page),entry]));
  const listed=make('ul');
  for(const id of review.changedPages) {
   const identity=key(id);
   const position=positions.get(identity);
   if(position===undefined) continue;
   const notes=introduced.has(identity)?['new page']:retained.has(identity)?['layout retained']:
    rebuilt.has(identity)?['layout rebuilt']:[];
   const edits=paint.get(identity);
   if(edits?.retained?.length) notes.push('reviewed colors kept');
   if(edits?.sourceOverlaps?.length) notes.push('overlapping source colors used');
   const link=make('button',pages[position].title+(notes.length?' ('+notes.join(', ')+')':''));
   link.type='button';
   link.addEventListener('click',()=>open(position));
   const item=make('li');
   item.append(link);
   listed.append(item);
  }
  for(const id of review.removedPages) {
   listed.append(make('li','Removed · '+(previousTitles.get(key(id))??JSON.stringify(id))));
  }
  fold.append(listed);
  reveal.append(fold);
 }
 return panel;
}
