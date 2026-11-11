import {defaults,fail,newEdge,newNode,validate} from './model';

const examples={
 approval:{
  title:'Approval workflow',
  nodes:[['request','Submit request',32,180],['review','Review request',280,180],
         ['decision','Approve?',530,180,'diamond'],['approved','Record approval',820,76,'document'],
         ['revision','Request revisions',820,285,'document']],
  links:[['request','review'],['review','decision'],['decision','approved','Yes'],['decision','revision','No']]
 },
 pipeline:{
  title:'Prepared data pipeline',
  nodes:[['source','Prepared observations',35,130,'database'],['validate','Validate schema',280,130],
         ['archive','Archive validated rows',530,130,'database'],['report','Publish report',790,130,'document']],
  links:[['source','validate'],['validate','archive'],['archive','report']]
 },
 experiment:{
  title:'Experiment and review',
  nodes:[['collection','Collection',28,32,'group'],['analysis','Analysis and review',590,32,'group'],
         ['input','Record observations',35,90,'document','collection'],['store','Store observations',255,90,'database','collection'],
         ['evaluate','Review supplied results',35,90,'roundrect','analysis'],['record','Publish methods',255,90,'document','analysis']],
  links:[['input','store'],['store','evaluate'],['evaluate','record']]
 }
};
export const templateNames=Object.keys(examples);

export function makeTemplate(name,title=null,appearance=null,id=null){
 if(typeof name!=='string'||!Object.hasOwn(examples,name))fail('Unknown template; choose '+templateNames.join(', '));
 const example=examples[name];
 const nodes=example.nodes.map(([id,label,x,y,shape='roundrect',parent=null])=>{
  const n=newNode(id,label,x,y,shape);
  n.NodeParams.parent=parent;
  if(shape==='group')n.NodeParams.width=475;
  return n;
 });
 const edges=example.links.map(([source,target,label=''],index)=>{
  const e=newEdge('flow-'+(index+1),source,target);
  e.label=label;
  e.EdgeParams.routing='orthogonal';
  return e;
 });
 const config=Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']
  .map(name=>[name,defaults(name)]));
 if(appearance!==null)config.ThemeParams=appearance;
 return validate({format:'DiagramEngine',version:5,id:id??'template-'+name,title:title??example.title,
  nodes,edges,metadata:{template:name},...config});
}
