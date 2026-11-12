import {unzipSync} from 'fflate';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {defaults,fail,newNode,newEdge,validate} from './model';

export const vsdxLimit=10_000_000;
const units=96;
const visioNS='http://schemas.microsoft.com/office/visio/2012/main';
const relationNS='http://schemas.microsoft.com/visio/2010/relationships/';
const xml=new XMLParser({ignoreAttributes:false,parseAttributeValue:false,parseTagValue:false,trimValues:false,ignoreDeclaration:true});
const array=value=>value===undefined?[]:Array.isArray(value)?value:[value];
const a=(o,name)=>o?.['@_'+name];
const refuse=message=>fail('VSDX: '+message);

function parts(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>vsdxLimit||bytes[0]!==80||bytes[1]!==75)refuse('Expected a ZIP drawing within the 10 MB input limit');
 const names=new Set();
 let expanded=0,files;
 try{
  files=unzipSync(bytes,{filter:part=>{
   if(names.has(part.name)||names.size>=2048)refuse('Duplicate or excessive package entries');
   names.add(part.name);
   if(!/^(?:\[Content_Types\]\.xml|_rels\/\.rels|visio\/[A-Za-z0-9_./-]+\.(?:xml|rels))$/.test(part.name)||part.name.split('/').some(p=>p==='..'))return false;
   expanded+=part.originalSize;
   if(expanded>vsdxLimit)refuse('XML package parts exceed the 10 MB expanded limit');
   return true;
  }});
 }catch(error){if(error.message.includes('VSDX:'))throw error;refuse('Invalid or unsupported ZIP container');}
 return (path,root)=>{
  if(!Object.hasOwn(files,path))refuse('Missing package part '+path);
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(files[path]);}
  catch{refuse('Expected UTF-8 in '+path);}
  if(/<!DOCTYPE|<!ENTITY/i.test(text)||XMLValidator.validate(text)!==true)refuse('Invalid or unsafe XML in '+path);
  const value=xml.parse(text)[root];
  const ns={Relationships:'http://schemas.openxmlformats.org/package/2006/relationships',
   Types:'http://schemas.openxmlformats.org/package/2006/content-types'}[root]??visioNS;
  if(a(value,'xmlns')!==ns)refuse('Unexpected '+root+' namespace in '+path);
  return value;
 };
}

function related(read,path,type,id=null){
 const slash=path.lastIndexOf('/')+1,dir=path.slice(0,slash);
 const filename=path.slice(slash);
 const rels=read(dir+'_rels/'+filename+'.rels','Relationships');
 const matches=array(rels.Relationship).filter(r=>a(r,'Type')===relationNS+type&&(id===null||a(r,'Id')===id));
 if(matches.length!==1)refuse('Expected one '+type+' relationship in '+(path||'package root'));
 const r=matches[0],target=a(r,'Target');
 if(a(r,'TargetMode')==='External'||!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(target??'')||target.split('/').some(p=>p==='.'||p==='..'))
  refuse('Unsupported relationship target for '+type);
 return dir+target;
}

function index(rows,name,where){
 const result=new Map();
 for(const row of array(rows)){
  const key=a(row,name);
  if(!key||result.has(key))refuse('Missing or duplicate '+name+' in '+where);
  result.set(key,row);
 }
 return result;
}
function number(value,where){
 if(typeof value!=='string'||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value)||!Number.isFinite(Number(value)))
  refuse('Missing or invalid cached '+where);
 return Number(value);
}
function label(shape,id){
 if(shape.Text===undefined)return '';
 if(typeof shape.Text==='string')return shape.Text.replace(/\r\n?/g,'\n');
 refuse('Shape '+id+' uses rich text or text fields');
}
function shapeData(shape,id){
 const properties=array(shape.Section).filter(section=>a(section,'N')==='Property');
 const rows=[];
 for(const section of properties)for(const row of array(section.Row)){
  const name=a(row,'N')??a(row,'IX');
  if(name===undefined)refuse('Shape '+id+' has a Shape Data row without identity');
  const source=index(row.Cell,'N','Shape Data '+name+' on shape '+id);
  const type=a(source.get('Type'),'V')??'0',valueCell=source.get('Value');
  const cached=a(valueCell,'V'),error=a(valueCell,'E'),deleted=a(row,'Del')==='1';
  let value=null;
  if(!deleted&&error===undefined&&cached!==undefined){
   if(type==='2'&&cached!=='')value=number(cached,'Shape Data '+name);
   else if(type==='3'&&cached!==''){
    const text=cached.toLowerCase();
    if(!['0','1','false','true'].includes(text))refuse('Invalid cached Boolean in Shape Data '+name);
    value=text==='1'||text==='true';
   }else if(type!=='2'&&type!=='3')value=cached;
  }
  const cells=[...source].map(([cellName,cell])=>({
   name:cellName,raw:a(cell,'V')??null,unit:a(cell,'U')??null,formula:a(cell,'F')??null,error:a(cell,'E')??null
  }));
  rows.push({name,type,deleted,value,cells});
 }
 return rows;
}
const axisAligned=(cells,id)=>{
 for(const key of ['Angle','FlipX','FlipY']){
  const value=a(cells.get(key),'V');
  if(value!==undefined&&number(value,key)!==0)refuse('Shape '+id+' uses rotation or reflection');
 }
};
function rectangle(shape,id,group){
 const sections=array(shape.Section).filter(s=>a(s,'N')==='Geometry');
 if(group&&!sections.length)return;
 const geometry=sections[0];
 if(sections.length!==1||array(geometry?.Cell).some(c=>['NoFill','NoLine','NoShow'].includes(a(c,'N'))&&a(c,'V')!=='0'))
  refuse('Shape '+id+' does not have one visible rectangular geometry section');
 const expected=[[0,0],[1,0],[1,1],[0,1],[0,0]];
 const rows=array(geometry.Row);
 if(rows.length!==expected.length||rows.some((row,i)=>{
  const cells=index(row.Cell,'N','shape '+id+' geometry');
  return a(row,'T')!==(i?'RelLineTo':'RelMoveTo')||cells.size!==2||
   expected[i].some((value,axis)=>number(a(cells.get(axis?'Y':'X'),'V'),'rectangle coordinate')!==value);
 }))refuse('Shape '+id+' uses unsupported stencil geometry');
}

function styleValues(sheets,shape,cells,master,masterCells){
 return (name,kind)=>{
  for(const table of [cells,masterCells]){
   const value=a(table?.get(name),'V');
   if(value!==undefined&&value!=='Themed'&&a(table.get(name),'F')!=='Inh')return value;
  }
  const seen=new Set();
  let id=a(shape,kind)??a(master,kind)??'0';
  while(id!==undefined){
   if(seen.has(id))refuse('Cyclic '+kind+' inheritance');
   seen.add(id);
   const sheet=sheets.get(id);
   if(!sheet)refuse('Missing '+kind+' '+id);
   const cell=array(sheet.Cell).find(c=>a(c,'N')===name);
   const value=a(cell,'V');
   if(value!==undefined&&value!=='Themed'&&a(cell,'F')!=='Inh')return value;
   id=a(sheet,kind);
  }
  return undefined;
 };
}
function color(value,colors,where){
 if(value===undefined)return null;
 const hex=colors.get(value)??({0:'#000000',1:'#FFFFFF'})[value]??value;
 if(!/^#[0-9a-f]{6}$/i.test(hex))refuse('Unsupported '+where+' color '+value);
 return hex;
}
function appearance(target,get,colors,edge=false){
 const line=get('LineColor','LineStyle'),weight=get('LineWeight','LineStyle'),pattern=get('LinePattern','LineStyle');
 if(pattern!==undefined&&!['0','1','2','3'].includes(pattern))refuse('Unsupported line pattern '+pattern);
 if(edge&&pattern==='0')refuse('Invisible connectors are unsupported');
 const ink=color(line,colors,'line');
 if(edge){
  if(ink)target.color=ink;
  if(weight!==undefined)target.width=number(weight,'line weight')*units;
  if(pattern==='2'||pattern==='3')target.dash=pattern==='2'?'dashed':'dotted';
 }else{
  if(ink)target.border_color=ink;
  if(pattern==='0')target.border_width=0;
  else if(weight!==undefined)target.border_width=number(weight,'line weight')*units;
  if(pattern==='2'||pattern==='3')target.border_style=pattern==='2'?'dashed':'dotted';
  const fill=get('FillPattern','FillStyle');
  if(fill!==undefined&&!['0','1'].includes(fill))refuse('Unsupported fill pattern '+fill);
  const paint=color(get('FillForegnd','FillStyle'),colors,'fill');
  if(fill==='0')refuse('Transparent Visio fills are unsupported for editable shapes');
  else if(paint)target.fill=paint;
 }
}

function namedPort(node,frame,point,id,role){
 const [x,y]=point.map((v,i)=>(v-frame[i])/frame[i+2]);
 const sides=[['left',Math.abs(x),y],['right',Math.abs(1-x),y],
  ['bottom',Math.abs(y),x],['top',Math.abs(1-y),x]].sort((p,q)=>p[1]-q[1]);
 const [side,distance,fraction]=sides[0];
 if(distance>1e-5||fraction< -1e-5||fraction>1+1e-5)refuse('Connector '+id+' '+role+' does not attach to a supported rectangle perimeter');
 const offset=Math.max(0,Math.min(1,side==='left'||side==='right'?1-fraction:fraction));
 const port={...defaults('Port'),id:'visio-'+id+'-'+role,side,offset};
 node.ports.push(port);
 return port.id;
}

function drawing(bytes){
 const read=parts(bytes);
 const documentPath=related(read,'','document');
 const types=read('[Content_Types].xml','Types');
 if(!array(types.Override).some(row=>a(row,'PartName')==='/'+documentPath&&a(row,'ContentType')==='application/vnd.ms-visio.drawing.main+xml'))
  refuse('Expected a non-macro VSDX drawing document');
 const document=read(documentPath,'VisioDocument');
 const pagesPath=related(read,documentPath,'pages');
 const pages=array(read(pagesPath,'Pages').Page);
 if(!pages.length)refuse('The drawing has no pages');
 const names=index(pages,'Name','drawing pages');
 return {read,documentPath,document,pagesPath,pages,names};
}
export function vsdxPageNames(bytes){return [...drawing(bytes).names.keys()];}

export function importVsdx(bytes,pageName=null){
 const {read,documentPath,document,pagesPath,pages,names}=drawing(bytes);
 if(pageName!==null&&(typeof pageName!=='string'||!pageName))refuse('page must be a nonempty Visio page name');
 if(pageName===null&&pages.length!==1)refuse('Choose page by name: '+pages.map(p=>a(p,'Name')).join(', '));
 const page=pageName===null?pages[0]:names.get(pageName);
 if(!page)refuse('Expected one page named '+pageName);
 if(a(page,'Background')==='1'||a(page,'BackPage')!==undefined)refuse('Background pages are unsupported');
 const pageHeight=number(a(index(page.PageSheet?.Cell,'N','page cells').get('PageHeight'),'V'),'page height');
 const relation=a(page.Rel,'r:id');
 if(!relation)refuse('Missing page relationship identity');
 const contents=read(related(read,pagesPath,'page',relation),'PageContents');
 const sheets=index(document.StyleSheets?.StyleSheet,'ID','style sheets');
 const colors=new Map(array(document.Colors?.ColorEntry).map(c=>[a(c,'IX'),a(c,'RGB')]));
 const connections=new Map();
 for(const row of array(contents.Connects?.Connect)){
  const id=a(row,'FromSheet'),cell=a(row,'FromCell'),target=a(row,'ToSheet');
  if(!id||!target||!['BeginX','EndX'].includes(cell)||a(row,'ToCell')!=='PinX')
   refuse('Unsupported attachment on connector '+(id??'(unknown)'));
  if(!connections.has(id))connections.set(id,new Map());
  if(connections.get(id).has(cell))refuse('Duplicate '+cell+' on connector '+id);
  connections.get(id).set(cell,target);
 }
 const nodes=[],edges=[],frames=new Map(),byId=new Map(),pending=[],used=new Set();
 function visit(shapes,parent=null,height=pageHeight,origin=[0,0],depth=0){
  if(depth>32)refuse('Group nesting exceeds the supported depth');
  for(const [id,shape] of index(shapes,'ID','page shapes')){
   if(used.has(id)||!/^\d+$/.test(id))refuse('Duplicate or invalid shape ID '+id);
   used.add(id);
   const cells=index(shape.Cell,'N','shape '+id),get=name=>number(a(cells.get(name),'V'),'shape '+id+' '+name);
   if(connections.has(id)||cells.has('BeginX')||cells.has('EndX')){
    pending.push({id,shape,cells,get,parent,origin});continue;
   }
   const group=a(shape,'Type')==='Group';
   if(a(shape,'Master')!==undefined||a(shape,'MasterShape')!==undefined||(!group&&a(shape,'Type')!=='Shape')||shape.ForeignData)
    refuse('Shape '+id+' uses an unsupported master or foreign object');
   axisAligned(cells,id);
   rectangle(shape,id,group);
   const width=get('Width'),h=get('Height'),pin=[get('PinX'),get('PinY')],localPin=[get('LocPinX'),get('LocPinY')];
   const [left,bottom]=pin.map((v,i)=>v-localPin[i]);
   if(!(width>0&&h>0))refuse('Shape '+id+' has nonpositive dimensions');
   const n=newNode(id,label(shape,id),left*units,(height-bottom-h)*units,group?'group':'rectangle');
   Object.assign(n.NodeParams,{width:width*units,height:h*units,parent});
   appearance(n.NodeStyleParams,styleValues(sheets,shape,cells),colors);
   n.metadata.visio={boundsInches:[left,bottom,width,h],pinInches:pin,localPinInches:localPin};
   const properties=shapeData(shape,id);
   if(properties.length)n.metadata.visio.shapeData=properties;
   const frame=[left+origin[0],bottom+origin[1],width,h];
   frames.set(id,frame);byId.set(id,n);nodes.push(n);
   if(group)visit(shape.Shapes?.Shape,id,h,frame.slice(0,2),depth+1);
   else if(shape.Shapes)refuse('Unexpected nested shapes in '+id);
  }
 }
 visit(contents.Shapes?.Shape);
 const inside=(id,group)=>{
  for(let parent=byId.get(id).NodeParams.parent;parent!==null;parent=byId.get(parent).NodeParams.parent)
   if(parent===group)return true;
  return false;
 };
 let mastersPath,masters;
 for(const {id,shape,cells,get,parent,origin} of pending){
  const attached=connections.get(id),source=attached?.get('BeginX'),target=attached?.get('EndX');
  if(!byId.has(source)||!byId.has(target))refuse('Connector '+id+' requires two supported attached endpoints');
  if(parent!==null&&(!inside(source,parent)||!inside(target,parent)))
   refuse('Connector '+id+' crosses its declared group boundary');
  const masterId=a(shape,'Master');
  let master,masterCells;
  if(masterId!==undefined){
   if(!masters){mastersPath=related(read,documentPath,'masters');masters=index(read(mastersPath,'Masters').Master,'ID','masters');}
   const info=masters.get(masterId),rel=a(info?.Rel,'r:id');
   if(a(info,'NameU')?.toLowerCase()!=='dynamic connector'||!rel)refuse('Connector '+id+' uses unsupported master '+masterId);
   const records=array(read(related(read,mastersPath,'master',rel),'MasterContents').Shapes?.Shape);
   if(records.length!==1)refuse('Connector '+id+' has a compound master');
   [master]=records;masterCells=index(master.Cell,'N','connector master');
  }
  axisAligned(cells,id);
  const sections=array(shape.Section).filter(s=>a(s,'N')==='Geometry');
  const rows=array(sections[0]?.Row).filter(row=>a(row,'Del')!=='1');
  if(sections.length!==1||rows.length<2||rows.length>66||rows.some((row,i)=>a(row,'T')!==(i?'LineTo':'MoveTo')))
   refuse('Connector '+id+' uses unsupported curve or non-polyline geometry');
  const begin=[get('BeginX'),get('BeginY')],end=[get('EndX'),get('EndY')];
  const toWorld=point=>point.map((value,axis)=>origin[axis]?value+origin[axis]:value);
  const worldBegin=toWorld(begin),worldEnd=toWorld(end);
  let localPoints=[];
  if(rows.length>2){
   localPoints=rows.map(row=>{
    const point=index(row.Cell,'N','connector '+id+' polyline');
    return ['X','Y'].map(axis=>number(a(point.get(axis),'V'),'connector '+id+' polyline '+axis));
   });
   if(localPoints.at(-1).some((value,axis)=>Math.abs(value-localPoints[0][axis]-(end[axis]-begin[axis]))>1e-5))
    refuse('Connector '+id+' polyline does not match its cached endpoints');
  }
  const e=newEdge(id,source,target);
  e.label=label(shape,id);
  const style=styleValues(sheets,shape,cells,master,masterCells);
  appearance(e.EdgeStyleParams,style,colors,true);
  const arrows=['BeginArrow','EndArrow'].map(name=>style(name,'LineStyle')??'0');
  if(arrows.some(value=>!['0','1','2','4','5','13'].includes(value)))refuse('Connector '+id+' uses an unsupported arrow');
  // Native directed connectors point at the target. Keep the original Begin/End ordering in provenance.
  const reversed=arrows[0]!=='0'&&arrows[1]==='0';
  if(reversed)[e.source,e.target]=[target,source];
  e.EdgeParams.direction=arrows.every(v=>v!=='0')?'bidirectional':arrows.some(v=>v!=='0')?'directed':'undirected';
  e.EdgeParams.routing='straight';
  const waypoints=localPoints.slice(1,-1).map(([x,y])=>[
   (worldBegin[0]+x-localPoints[0][0])*units,(pageHeight-(worldBegin[1]+y-localPoints[0][1]))*units
  ]);
  e.EdgeParams.waypoints=reversed?waypoints.reverse():waypoints;
  e.EdgeParams.source_port=namedPort(byId.get(e.source),frames.get(e.source),reversed?worldEnd:worldBegin,id,'source');
  e.EdgeParams.target_port=namedPort(byId.get(e.target),frames.get(e.target),reversed?worldBegin:worldEnd,id,'target');
  e.metadata.visio={begin,end,source,target,arrows,localPoints};
  if(parent!==null)Object.assign(e.metadata.visio,{parent,worldBegin,worldEnd});
  const properties=shapeData(shape,id);
  if(properties.length)e.metadata.visio.shapeData=properties;
  edges.push(e);
 }
 for(const id of connections.keys())if(!used.has(id))refuse('Attachment references missing connector '+id);
 const doc={format:'DiagramEngine',version:6,id:'imported-vsdx',title:a(page,'Name')||'Imported Visio page',nodes,edges,
  metadata:{interchange:{format:'vsdx',page:a(page,'Name')??null,pageId:a(page,'ID')??null,pageHeightInches:pageHeight,pixelsPerInch:units}},
  ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,defaults(n)]))};
 return validate(doc);
}
