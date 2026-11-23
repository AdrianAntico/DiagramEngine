import {key} from './model';
import {publicationReader} from './publication-reader';

// Chromium flattens a filtered shape into a bitmap when printing. Paint the
// soft shadow on its own so the body, stroke and gradients stay vector.
export function separatePrintShadows(picture) {
 const doc=picture.ownerDocument,ns=picture.namespaceURI;
 const primitives=(tag,attrs)=>{
  const node=doc.createElementNS(ns,tag);
  for(const [name,value] of Object.entries(attrs))node.setAttribute(name,value);
  return node;
 };
 const shapes=Array.from(picture.querySelectorAll('rect[filter],ellipse[filter],path[filter],polygon[filter]'));
 for(const filter of picture.querySelectorAll('defs > filter[id]')){
  const drop=filter.firstElementChild;
  if(filter.childElementCount!==1||drop?.localName!=='feDropShadow')continue;
  const reference='url(#'+filter.id+')';
  const targets=shapes.filter(shape=>shape.getAttribute('filter')===reference);
  if(!targets.length)continue;
  const shadowOnly=filter.cloneNode(false);
  shadowOnly.id=filter.id+'-print-only';
  shadowOnly.append(
   primitives('feGaussianBlur',{in:'SourceAlpha',stdDeviation:drop.getAttribute('stdDeviation')??'2'}),
   primitives('feOffset',{dx:drop.getAttribute('dx')??'2',dy:drop.getAttribute('dy')??'2',result:'offset'}),
   primitives('feFlood',{'flood-color':drop.getAttribute('flood-color')??'black','flood-opacity':drop.getAttribute('flood-opacity')??'1'}),
   primitives('feComposite',{in2:'offset',operator:'in'})
  );
  filter.after(shadowOnly);
  for(const shape of targets){
   const shadow=shape.cloneNode(false);
   shadow.removeAttribute('id');
   shadow.setAttribute('aria-hidden','true');
   shadow.setAttribute('data-de-print-shadow','');
   shadow.setAttribute('filter','url(#'+shadowOnly.id+')');
   shape.removeAttribute('filter');
   if(shape.hasAttribute('opacity')){
    const group=primitives('g',{opacity:shape.getAttribute('opacity')});
    shadow.removeAttribute('opacity');
    shape.removeAttribute('opacity');
    shape.replaceWith(group);
    group.append(shadow,shape);
   }else shape.before(shadow);
  }
 }
}

export function printPublicationNavigation(pages, pictures, doc) {
 const publication=pages.length>1?publicationReader(pages):null;
 if(!publication)return null;
 const pageId=index=>'de-print-page-'+(index+1);
 for(const [index,view] of publication.views) {
  if(!view.links.size)continue;
  for(const node of pictures[index].querySelectorAll('g[data-node-id]')) {
   const link=view.links.get(key(JSON.parse(node.getAttribute('data-node-id'))));
   if(!link)continue;
   const anchor=doc.createElementNS(pictures[index].namespaceURI,'a');
   anchor.setAttribute('href','#'+pageId(link.page));
   anchor.setAttribute('aria-label','Open '+pages[link.page].title);
   anchor.style.textDecoration='none';
   const label=node.querySelector('text[data-content-role="header"]')??node.querySelector(':scope > text');
   if(label)label.style.textDecoration='underline';
   node.replaceWith(anchor);
   anchor.append(node);
  }
 }

 return (sheet,heading,index)=>{
  sheet.id=pageId(index);
  const title=doc.createElement('div'),controls=doc.createElement('nav');
  title.className='de-print-heading';
  controls.setAttribute('aria-label','Publication navigation');
  const link=(label,destination)=>{
   const anchor=doc.createElement('a');
   anchor.href='#'+pageId(destination);
   anchor.textContent=label;
   anchor.title=pages[destination].title;
   controls.append(anchor);
  };
  const parent=publication.views.get(index)?.parent;
  if(parent!==null&&parent!==undefined)link('Parent view',parent);
  if(index===publication.source)link('Overview',0);
  else link('Original graph',publication.source);
  title.append(heading,controls);
  return title;
 };
}
