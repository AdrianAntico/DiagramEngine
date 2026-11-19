import {key} from './model';
import {publicationReader} from './publication-reader';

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
