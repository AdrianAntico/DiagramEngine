import dot from '@dagrejs/graphlib-dot';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {clone,defaults,newNode,newEdge,stringifyData,validate,parseJSON,key,fail,theme,contentHeader,positions,sectionOwner,translateWaypoints,schema,arrange,defaultSides,portPoint} from './model';

import {importBpmn,exportBpmn} from './bpmn';
const formats=['mermaid','dot','drawio','bpmn'];
const clean=s=>String(s).replaceAll('\r\n','\n').trim();
const quote=s=>JSON.stringify(String(s));
const visibleLabel=n=>n.NodeContentParams.kind==='plain'?n.label:[contentHeader(n.NodeContentParams,n.label),n.NodeContentParams.details,n.NodeContentParams.footer].filter(Boolean).join('\n');
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','&#10;').replaceAll('\r','&#13;').replaceAll('\t','&#9;');
const encode=text=>{const a=new TextEncoder().encode(text);let s='';for(const v of a)s+=String.fromCharCode(v);return btoa(s);};
const decode=text=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(text),c=>c.charCodeAt(0)));}catch{fail('Invalid native interchange envelope');}};
async function digest(text){if(!globalThis.crypto?.subtle)fail('Interchange requires Web Crypto (secure browser context or Node.js18+)');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(clean(text))))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function scope(format){if(!formats.includes(format))fail('Interchange format must be mermaid, dot, drawio or bpmn');}
function base(format){return{format:'DiagramEngine',version:6,id:'imported-'+format,title:'Imported '+format,nodes:[],edges:[],metadata:{interchange:{format,scope:'Imported supported structure and literal labels; no executable content or inferred relationships'}},...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,defaults(n)]))};}
const interchangeLimit=10000000;
function limited(text){if(typeof text!=='string'||text.length>interchangeLimit)fail('Interchange must be text within the 10MB transport bound');if(/<!DOCTYPE|<!ENTITY/i.test(text))fail('XML entities and document types are forbidden');}
async function inflateBrowser(bytes,limit){
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)return text+decoder.decode();
   size+=value.byteLength;
   if(size>limit)fail('Compressed drawio page exceeds the interchange bound');
   text+=decoder.decode(value,{stream:true});
  }
 }finally{
  await reader.cancel().catch(()=>{});
 }
}
async function decodeDrawioPage(payload,inflate){
 try{
  const compact=payload.trim();
  if(compact.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(compact))throw Error();
  return decodeURIComponent(await inflate(Uint8Array.from(atob(compact),c=>c.charCodeAt(0)),interchangeLimit));
 }catch{
  fail('Invalid compressed drawio page or expanded content exceeds the interchange bound');
 }
}
function parseDrawioXML(text){
 limited(text);
 if(XMLValidator.validate(text)!==true)fail('Invalid drawio XML');
 return new XMLParser({htmlEntities:{amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"},ignoreAttributes:false,
  parseTagValue:false,parseAttributeValue:false,trimValues:false,ignoreDeclaration:true}).parse(text);
}
const fixedAttachmentFields=['X','Y','Dx','Dy','Perimeter'];
const fixedAttachmentKeys=['exit','entry'].flatMap(prefix=>fixedAttachmentFields.map(field=>prefix+field));
const fixedAttachmentShapes=new Set(['rectangle','roundrect','diamond']);
const attachmentTolerance=8*Number.EPSILON;
const drawioCoordinate=value=>Object.is(value,-0)?'-0.0':String(value);
function drawioFixedPort(node,id,prefix){
 const {shape}=node.NodeParams;
 if(id===null||!fixedAttachmentShapes.has(shape))return '';
 const p=node.ports.find(port=>port.id===id);
 const {x,y}=portPoint({shape,width:1,height:1},p.side,p.offset);
 return prefix+'X='+drawioCoordinate(x)+';'+prefix+'Y='+drawioCoordinate(y)+';'+prefix+'Perimeter=0;';
}
function importDrawioFixedPort(node,style,prefix,id,rhombusPerimeter){
 if(!fixedAttachmentFields.some(field=>Object.hasOwn(style,prefix+field)))return null;
 const shape=node?.NodeParams.shape;
 if(!fixedAttachmentShapes.has(shape))fail('Fixed drawio attachment requires a rectangle, rounded rectangle or diamond');
 const coordinate=field=>{
  const raw=style[prefix+field];
  if(typeof raw!=='string'||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw))fail('Missing or invalid '+prefix+field+' attachment coordinate');
  const value=Number(raw);
  if(!(value>=0&&value<=1))fail(prefix+field+' attachment coordinate must be between 0 and 1');
  return value;
 };
 let x=coordinate('X'),y=coordinate('Y');
 const perimeter=style[prefix+'Perimeter']??'1';
 if(!['0','1'].includes(perimeter))fail('Fixed drawio attachment requires Perimeter=0 or 1');
 for(const field of ['Dx','Dy']){
  if(Object.hasOwn(style,prefix+field)&&!/^[-+]?(?:0+\.?0*|\.0+)(?:e[-+]?\d+)?$/i.test(style[prefix+field]))
   fail('Fixed drawio attachment requires zero offsets');
 }
 if(perimeter==='1'){
  const dx=x-.5,dy=y-.5;
  if(rhombusPerimeter&&dx===0)y=dy<0?0:1;
  else if(rhombusPerimeter&&dy===0)x=dx<0?0:1;
  else if(dx===0&&dy===0)x=1;
  else{
   const radius=rhombusPerimeter?Math.abs(dx)+Math.abs(dy):Math.max(Math.abs(dx),Math.abs(dy));
   // Drawio intersects the diamond with the segment to its center. An
   // interior diagonal point falls back to center, which has no native site.
   if(rhombusPerimeter&&radius<.5)fail('Fixed drawio attachment resolves inside the diamond');
   if(radius!==.5){
    x=.5+dx*.5/radius;
    y=.5+dy*.5/radius;
   }
  }
 }
 const horizontal=Math.abs(x-.5)>=Math.abs(y-.5);
 const side=horizontal?(x<.5?'left':'right'):(y<.5?'top':'bottom');
 const offset=horizontal?y:x;
 const point=portPoint({shape,width:1,height:1},side,offset);
 const tolerance=perimeter==='1'||shape==='diamond'?attachmentTolerance:0;
 if(Math.abs(point.x-x)>tolerance||Math.abs(point.y-y)>tolerance)
  fail('Fixed drawio attachment cannot be represented on the native shape perimeter');
 node.ports.push({...defaults('Port'),id,side,offset});
 return id;
}
function readDrawioStyle(text,vertex){
 if(text.startsWith(';'))fail('Drawio styles with disabled defaults are unsupported');
 const style=Object.create(null);
 let namedRhombus=false;
 for(const item of text.split(';').filter(Boolean)){
  const i=item.indexOf('=');
  if(i<0&&!(vertex&&item==='rhombus'))fail('Unsupported named drawio style');
  const key=i<0?'shape':item.slice(0,i),value=i<0?item:item.slice(i+1);
  if(Object.hasOwn(style,key))fail('Duplicate drawio style');
  if(i<0){
   if(Object.hasOwn(style,'perimeter')&&style.perimeter!=='rhombusPerimeter')fail('Unsupported drawio perimeter before named rhombus style');
   namedRhombus=true;
  }
  style[key]=value;
 }
 if(namedRhombus&&!Object.hasOwn(style,'perimeter'))style.perimeter='rhombusPerimeter';
 requireKeys(style,['shape','shapeInside','html','whiteSpace','rounded','fillColor','strokeColor','fontColor','fontSize','fontFamily','strokeWidth','dashed','edgeStyle','startArrow','endArrow','fontStyle','boundedLbl','backgroundOutline','size','dx','dy','perimeter','arcSize','flipV','orthogonalLoop','jettySize','defaultLabelBackgroundColor','labelPadding',...(!vertex?fixedAttachmentKeys:[])],'drawio style');
 if(Object.hasOwn(style,'shapeInside')&&!(vertex&&style.shape==='rhombus'&&style.shapeInside==='1'))
  fail('Unsupported drawio inside-label style');
 for(const [name,value] of [['orthogonalLoop','1'],['jettySize','auto'],['defaultLabelBackgroundColor','page'],['labelPadding','0 4']])
  if(Object.hasOwn(style,name)&&(vertex||style.edgeStyle!=='orthogonalEdgeStyle'||style[name]!==value))
   fail('Unsupported drawio connector style: '+name);
 return style;
}
function readDrawioLabel(value,style){
 const label=labels(value);
 if(style.html==='1'){
  if(/[<>]|&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.test(label))fail('Rich HTML drawio labels are unsupported');
 }else if(style.html!==undefined&&style.html!=='0')fail('Unsupported drawio HTML style');
 return label;
}
function requireKeys(value,allowed,where){for(const k of Object.keys(value))if(!(k==='#text'&&typeof value[k]==='string'&&!value[k].trim())&&!allowed.includes(k))fail('Unsupported '+where+' property: '+k);}
function edge(id,a,b,label=''){const e=newEdge(id,a,b);e.label=label;return e;}
function dotText(value){return String(value).replace(/\\([\\nlr])/g,(_,c)=>c==='\\'?'\\':'\n');}
async function dotIdentities(ids){
 const valid=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;
 const original=new Map(ids.filter(id=>valid.test(id)).map(id=>[id,id]));
 const used=new Set(original.keys());
 for(const raw of ids.filter(id=>!original.has(id)).sort()){
  // Quoting before hashing retains spaces and line endings in the literal ID.
  const prefix='dot:'+await digest(JSON.stringify(raw));
  let id=prefix,suffix=1;
  while(used.has(id))id=prefix+':'+(++suffix);
  used.add(id);
  original.set(raw,id);
 }
 return original;
}
function labels(value){if(typeof value!=='string')fail('Expected literal label');return value;}
function num(value,where){if(value===undefined)return undefined;const n=Number(value);if(!Number.isFinite(n))fail('Nonfinite '+where);return n;}

// Exact source is a companion, bound to the visible interchange body. Stale companions
// refuse rather than silently undo edits made in another diagramming application.
const mermaidFlowchart={
 terminator:'stadium','input-output':'lean-r',subprocess:'fr-rect','internal-storage':'win-pane',
 preparation:'hex',document:'doc',database:'cyl','manual-input':'sl-rect','manual-operation':'trap-t'
};
const flowchartFromMermaid=Object.fromEntries(Object.entries(mermaidFlowchart).map(([shape,native])=>[native,shape]));
const dotShapes={diamond:'diamond',ellipse:'ellipse',note:'note',database:'cylinder',
 'input-output':'parallelogram',preparation:'hexagon','off-page':'invhouse','manual-operation':'invtrapezium'};
const shapeFromDot={box:'rectangle',rect:'rectangle',rectangle:'rectangle',circle:'ellipse',
 ...Object.fromEntries(Object.entries(dotShapes).map(([shape,native])=>[native,shape]))};
const drawioFlowchart={
 terminator:'mxgraph.flowchart.terminator','input-output':'parallelogram',subprocess:'process',
 'internal-storage':'internalStorage',preparation:'hexagon','off-page':'offPageConnector',
 cloud:'cloud','manual-input':'manualInput','manual-operation':'trapezoid'
};
const flowchartFromDrawio=Object.fromEntries(Object.entries(drawioFlowchart).map(([shape,native])=>[native,shape]));
function drawioFlowchartGeometry(g){
 switch(g.shape){
  case 'diamond':return 'perimeter=rhombusPerimeter;';
  case 'input-output':return 'size=0.2;perimeter=parallelogramPerimeter;';
  case 'subprocess':return 'size=0.125;';
  case 'internal-storage':return 'dx='+g.width/8+';dy='+g.height/8+';';
  case 'preparation':return 'size=0.2;perimeter=hexagonPerimeter2;';
  case 'off-page':return 'size=0.2;';
  case 'manual-input':return 'size='+g.height/5+';';
  case 'manual-operation':return 'size=0.2;perimeter=trapezoidPerimeter;flipV=1;';
  default:return '';
 }
}
function validateDrawioFlowchartStyle(style,vertex){
 const native=vertex&&Object.hasOwn(flowchartFromDrawio,style.shape)?style.shape:null;
 const accepted={
  parallelogram:{size:[0,.5],arcSize:[0,100],perimeter:'parallelogramPerimeter'},
  process:{size:[0,.5],arcSize:[0,100]},
  internalStorage:{dx:[0,4000],dy:[0,4000],arcSize:[0,100]},
  hexagon:{size:[0,.5],arcSize:[0,100],perimeter:'hexagonPerimeter2'},
  offPageConnector:{size:[0,1]},
  manualInput:{size:[0,4000],arcSize:[0,100]},
  trapezoid:{size:[0,.5],arcSize:[0,100],perimeter:'trapezoidPerimeter'}
 }[native]||{};
 if(native==='trapezoid'?style.flipV!=='1':Object.hasOwn(style,'flipV'))fail('Unsupported drawio vertical shape flip');
 for(const name of ['size','dx','dy','perimeter','arcSize']){
  if(!Object.hasOwn(style,name)||vertex&&style.shape==='cylinder3'&&name==='size')continue;
  if(name==='perimeter'&&vertex){
   const shape=style.shape??'rectangle';
   if((shape==='rectangle'||shape==='rhombus')&&style.perimeter==='rectanglePerimeter'||
       shape==='rhombus'&&style.perimeter==='rhombusPerimeter')continue;
  }
  const rule=accepted[name];
  if(typeof rule==='string'){
   if(style[name]!==rule)fail('Unsupported drawio flowchart perimeter');
  }else if(!rule||!style[name].trim()||!Number.isFinite(Number(style[name]))||
           Number(style[name])<rule[0]||Number(style[name])>rule[1])fail('Unsupported drawio flowchart geometry: '+name);
 }
}

function drawioWaypoints(points){
 if(!points.length)return '';
 return '<Array as="points">'+points.map(([x,y])=>'<mxPoint x="'+drawioCoordinate(x)+'" y="'+drawioCoordinate(y)+'"/>').join('')+'</Array>';
}
function readDrawioWaypoints(value){
 if(value===undefined)return [];
 if(!value||typeof value!=='object'||Array.isArray(value)||value['@_as']!=='points')fail('Unsupported drawio waypoint array');
 requireKeys(value,['@_as','mxPoint'],'drawio waypoint array');
 const points=Array.isArray(value.mxPoint)?value.mxPoint:[value.mxPoint];
 return points.map(point=>{
  if(!point||typeof point!=='object'||Array.isArray(point))fail('Malformed drawio waypoint');
  requireKeys(point,['@_x','@_y'],'drawio waypoint');
  if(!point['@_x']?.trim()||!point['@_y']?.trim())fail('Drawio waypoints need both coordinates');
  const x=num(point['@_x'],'drawio waypoint x'),y=num(point['@_y'],'drawio waypoint y');
  if(x===undefined||y===undefined)fail('Drawio waypoints need both coordinates');
  return [x,y];
 });
}

const mermaidDirection=value=>value==='TD'?'TB':value;
function mermaidSubgraph(line) {
 const match=line.match(/^subgraph\s+([A-Za-z_][\w-]*)(?:\s*\[(?:"([^"]*)"|([^\[\]"]+))\])?$/);
 if(!match)fail('Use a literal Mermaid subgraph identifier and optional label');
 const [,id,quoted,unquoted]=match;
 return {id,label:quoted??unquoted?.trim()??id};
}

function arrangeMermaidGroups(document, nodes, directions) {
 const root=document.LayoutParams.direction, ancestors=new Map(), external=new Set(), connections=[];
 for(const node of document.nodes){
  const parents=new Set();
  for(let parent=node.NodeParams.parent;parent!==null;parent=nodes.get(parent).NodeParams.parent)parents.add(parent);
  ancestors.set(node.id,parents);
 }
 for(const edge of document.edges){
  const source=ancestors.get(edge.source),target=ancestors.get(edge.target);
  for(const parent of source)if(parent!==edge.target&&!target.has(parent))external.add(parent);
  for(const parent of target)if(parent!==edge.source&&!source.has(parent))external.add(parent);
  connections.push([edge,[...source].find(parent=>target.has(parent))??null]);
 }
 const scopeDirections=new Map([[null,root]]);
 for(const node of document.nodes){
  if(node.NodeParams.shape!=='group')continue;
  const parent=node.NodeParams.parent, inherited=scopeDirections.get(parent===null?null:key(parent));
  const declared=directions.get(node.id),effective=declared&&!external.has(node.id)?declared:inherited;
  scopeDirections.set(key(node.id),effective);
  if(declared)node.metadata.interchange={mermaidDirection:{declared,effective}};
 }
 for(const [edge,parent] of connections){
  const direction=scopeDirections.get(parent===null?null:key(parent));
  if(direction===root)continue;
  const [sourceSide,targetSide]=defaultSides(direction);
  for(const [role,side] of [['source',sourceSide],['target',targetSide]]){
   const node=nodes.get(edge[role]),id='mermaid-'+side;
   if(!node.ports.some(port=>port.id===id))node.ports.push({...defaults('Port'),id,side});
   edge.EdgeParams[role+'_port']=id;
  }
 }
 document.LayoutParams.fit_groups=true;
 return arrange(validate(document),null,[],scopeDirections);
}

export async function exportInterchange(document,format){scope(format);if(format==='bpmn')return exportBpmn(validate(clone(document)));const d=validate(clone(document)),ids=new Map(d.nodes.map((n,i)=>[key(n.id),'n'+i])),t=theme(d);let body;
 if(format==='mermaid'){
  const lines=['flowchart '+d.LayoutParams.direction],children=parent=>d.nodes.filter(n=>n.NodeParams.parent===parent);
  const text=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br/>');
  function emit(parent,depth){
   for(const n of children(parent)){
    const id=ids.get(key(n.id)),pad='  '.repeat(depth),shape=n.NodeParams.shape,label=text(visibleLabel(n));
    if(shape==='group'){
     lines.push(pad+'subgraph '+id+'["'+label+'"]');
     const direction=n.metadata.interchange?.mermaidDirection?.declared;
     if(['LR','RL','TB','BT'].includes(direction))lines.push(pad+'  direction '+direction);
     emit(n.id,depth+1);lines.push(pad+'end');
    }else if(Object.hasOwn(mermaidFlowchart,shape)){
     lines.push(pad+id+'@{ shape: '+mermaidFlowchart[shape]+', label: "'+label+'" }');
    }else{
     const pair=shape==='diamond'?['{"','"}']:shape==='ellipse'?['(["','"])']:['["','"]'];
     lines.push(pad+id+pair[0]+label+pair[1]);
    }
   }
  }
  emit(null,1);
  for(const e of d.edges){const a=ids.get(key(e.source)),b=ids.get(key(e.target)),arrow=e.EdgeParams.direction==='bidirectional'?'<-->':e.EdgeParams.direction==='undirected'||e.EdgeParams.arrowhead==='none'?'---':'-->';lines.push('  '+a+' '+arrow+(e.label?'|"'+text(e.label)+'"|':'')+' '+b);}body=lines.join('\n');
 }else if(format==='dot'){
  const lines=['digraph DiagramEngine {','  rankdir='+d.LayoutParams.direction+';'];
  function emit(parent,depth){
   for(const n of d.nodes.filter(n=>n.NodeParams.parent===parent)){
    const pad='  '.repeat(depth),id=ids.get(key(n.id)),g=n.NodeParams,s=n.NodeStyleParams,label=quote(visibleLabel(n));
    if(g.shape==='group'){
     lines.push(pad+'subgraph cluster_'+id+' {',pad+'  label='+label+';');
     emit(n.id,depth+1);lines.push(pad+'}');
    }else{
     const shape=Object.hasOwn(dotShapes,g.shape)?dotShapes[g.shape]:'box';
     const style=['roundrect','terminator'].includes(g.shape)?'filled,rounded':'filled';
     lines.push(pad+id+' [label='+label+',shape='+shape+',width='+g.width/96+',height='+g.height/96+
      ',color='+quote(s.border_color||t.accent)+',fillcolor='+quote(s.fill||t.node)+
      ',fontcolor='+quote(s.color||t.foreground)+',style='+quote(style)+'];');
    }
   }
  }
  emit(null,1);
  // Cluster endpoints need proxy nodes in DOT. Refuse rather than add fake vertices.
  for(const e of d.edges){const a=d.nodes.find(n=>key(n.id)===key(e.source)),b=d.nodes.find(n=>key(n.id)===key(e.target));if(a.NodeParams.shape==='group'||b.NodeParams.shape==='group')fail('DOT export of group endpoints is unsupported; use drawio or native JSON');lines.push('  '+ids.get(key(e.source))+' -> '+ids.get(key(e.target))+' [label='+quote(e.label)+',dir='+(e.EdgeParams.arrowhead==='none'?'none':{undirected:'none',bidirectional:'both'}[e.EdgeParams.direction]||'forward')+'];');}lines.push('}');body=lines.join('\n');
 }else{
  const cells=['<mxCell id="0"/>','<mxCell id="1" parent="0"/>'];
  const attached=new Set(d.edges.flatMap(edge=>[key(edge.source),key(edge.target)]));
  for(const n of d.nodes){
   const nodeKey=key(n.id),id=ids.get(nodeKey),g=n.NodeParams,s=n.NodeStyleParams;
   const plain=g.shape==='group'&&!n.label&&!n.ports.length&&!attached.has(nodeKey)&&
    s.opacity===0&&s.border_width===0;
   const shape={ellipse:'ellipse',diamond:'rhombus',document:'document',database:'cylinder3',
    group:'swimlane',note:'note',...drawioFlowchart}[g.shape]||'rectangle';
   const style=plain?'group':'shape='+shape+';'+drawioFlowchartGeometry(g)+'html=0;whiteSpace=wrap;rounded='+
    (g.shape==='roundrect'?1:0)+';fillColor='+(s.fill||t.node)+';strokeColor='+(s.border_color||t.accent)+
    ';fontColor='+(s.color||t.foreground)+';fontSize='+s.font_size+';fontFamily='+(s.font_family||t.font)+';';
   const parent=g.parent===null?'1':ids.get(key(g.parent));
   cells.push('<mxCell id="'+id+'" value="'+xml(visibleLabel(n))+'" vertex="1" parent="'+parent+
    '" style="'+xml(style)+'"'+(plain?' connectable="0"':'')+'><mxGeometry x="'+g.x+'" y="'+g.y+
    '" width="'+g.width+'" height="'+g.height+'" as="geometry"/></mxCell>');
  }
  const byId=new Map(d.nodes.map(node=>[key(node.id),node]));
  for(const [i,e] of d.edges.entries()){const start=e.EdgeParams.direction==='bidirectional'&&e.EdgeParams.arrowhead!=='none',end=e.EdgeParams.direction!=='undirected'&&e.EdgeParams.arrowhead!=='none',style='html=0;edgeStyle='+(e.EdgeParams.routing==='orthogonal'?'orthogonalEdgeStyle':'none')+';startArrow='+(start?'classic':'none')+';endArrow='+(end?'classic':'none')+';strokeColor='+(e.EdgeStyleParams.color||t.accent)+';'+drawioFixedPort(byId.get(key(e.source)),e.EdgeParams.source_port,'exit')+drawioFixedPort(byId.get(key(e.target)),e.EdgeParams.target_port,'entry');cells.push('<mxCell id="e'+i+'" value="'+xml(e.label)+'" edge="1" parent="1" source="'+ids.get(key(e.source))+'" target="'+ids.get(key(e.target))+'" style="'+xml(style)+'"><mxGeometry relative="1" as="geometry">'+drawioWaypoints(e.EdgeParams.waypoints)+'</mxGeometry></mxCell>');}
  body='<mxfile><diagram id="diagramengine" name="'+xml(d.title)+'"><mxGraphModel><root>'+cells.join('')+'</root></mxGraphModel></diagram></mxfile>';
 }
 const envelope='DiagramEngine-native-v1 '+await digest(body)+' '+encode(stringifyData(d));return format==='drawio'?'<!-- '+envelope+' -->\n'+body:(format==='dot'?'// ':'%% ')+envelope+'\n'+body;
}

export async function importInterchange(text,format,preserve=true,inflate=inflateBrowser){scope(format);limited(text);if(typeof preserve!=='boolean')fail('preserve must be boolean');if(format==='bpmn')return importBpmn(text,base(format));let body=clean(text),match=body.match(format==='drawio'?/^<!-- DiagramEngine-native-v1 ([0-9a-f]{64}) ([A-Za-z0-9+/=]+) -->\n/:format==='dot'?/^\/\/ DiagramEngine-native-v1 ([0-9a-f]{64}) ([A-Za-z0-9+/=]+)\n/:/^%% DiagramEngine-native-v1 ([0-9a-f]{64}) ([A-Za-z0-9+/=]+)\n/);
 if(preserve&&!match&&/^(?:%%|\/\/|<!--)\s*DiagramEngine-native-v1/.test(body))fail('Malformed native interchange companion');
 if(match){body=body.slice(match[0].length);if(preserve){if(await digest(body)!==match[1])fail('External diagram changed; native companion is stale. Import with preserve=False to parse supported external structure explicitly');return parseJSON(decode(match[2]));}}
 const d=base(format);
 if(format==='dot'){
  let g;
  try{g=dot.read(body);}catch(e){fail('DOT parse failed: '+e.message);}
  if(!g.isDirected())fail('Only directed DOT graphs are supported');
  const graph=g.graph();
  requireKeys(graph,['id','label','rankdir','fontname'],'DOT graph');
  if(g.nodeCount()>schema.limits.nodes||g.edgeCount()>schema.limits.edges)
   fail('DOT graph exceeds native node or connection limits');
  if(graph.rankdir){
   if(!['LR','RL','TB','BT'].includes(graph.rankdir))fail('Unsupported DOT rankdir');
   d.LayoutParams.direction=graph.rankdir;
  }
  d.title=graph.label?dotText(graph.label):d.title;
  const defaultFont=theme(d).font;
  if(graph.fontname!==undefined)d.ThemeParams.font_family=graph.fontname;
  const typography=(style,a)=>{
   if(a.fontname!==undefined)style.font_family=a.fontname;
   // Graph label fonts in DOT do not set node or edge defaults.
   else if(graph.fontname!==undefined)style.font_family=defaultFont;
   if(a.fontsize!==undefined)style.font_size=num(a.fontsize,'DOT fontsize');
  };
  const ids=g.nodes(),nativeIds=await dotIdentities(ids);
  for(const raw of ids){
   const id=nativeIds.get(raw),a=g.node(raw)||{};
   requireKeys(a,['label','shape','width','height','color','fillcolor','fontcolor','fontsize','fontname','style'],'DOT node');
   const group=g.children(raw).length>0,shape=shapeFromDot[a.shape||'box'];
   if(!Object.hasOwn(shapeFromDot,a.shape||'box'))fail('Unsupported DOT shape: '+a.shape);
   const n=newNode(id,dotText(a.label??raw),0,0,group?'group':shape);
   n.NodeParams.parent=nativeIds.get(g.parent(raw))??null;
   if(id!==raw)n.metadata.interchange={sourceId:raw};
   if(a.width!==undefined)n.NodeParams.width=num(a.width,'DOT width')*96;
   if(a.height!==undefined){
    const height=num(a.height,'DOT height');
    if(height<=0)fail('DOT height must be positive');
    // Imported nodes use DOT's minimum-height semantics. Fixed-size modes refuse.
    n.NodeParams.height=Math.max(height*96,schema.params.NodeParams.height.min);
   }
   for(const [field,target] of [['color','border_color'],['fillcolor','fill'],['fontcolor','color']])
    if(a[field]!==undefined)n.NodeStyleParams[target]=a[field];
   typography(n.NodeStyleParams,a);
   if(a.style!==undefined&&!['filled','rounded','solid','dashed','dotted','filled,rounded','rounded,filled'].includes(a.style))
    fail('Unsupported DOT style');
   if(a.style?.includes('rounded'))n.NodeParams.shape='roundrect';
   if(['dashed','dotted'].includes(a.style))n.NodeStyleParams.border_style=a.style;
   d.nodes.push(n);
  }
  for(const [i,v] of g.edges().entries()){
   const a=g.edge(v)||{};
   requireKeys(a,['label','dir','color','style','penwidth','fontname','fontsize','arrowhead'],'DOT edge');
   const e=edge('edge-'+i,nativeIds.get(v.v),nativeIds.get(v.w),dotText(a.label||''));
   if(a.dir){
    const direction={forward:'directed',back:'directed',both:'bidirectional',none:'undirected'};
    if(!Object.hasOwn(direction,a.dir))fail('Unsupported DOT direction');
    e.EdgeParams.direction=direction[a.dir];
    if(a.dir==='back')[e.source,e.target]=[e.target,e.source];
   }
   if(a.arrowhead!==undefined){
    if(!['normal','none'].includes(a.arrowhead))fail('Unsupported DOT arrowhead: '+a.arrowhead);
    if(a.arrowhead==='none'){
     if(a.dir==='both')fail('Asymmetric DOT arrowheads are unsupported');
     if(!a.dir||a.dir==='forward')e.EdgeParams.arrowhead='none';
    }
   }
   typography(e.EdgeStyleParams,a);
   if(a.color!==undefined)e.EdgeStyleParams.color=a.color;
   if(a.penwidth!==undefined)e.EdgeStyleParams.width=num(a.penwidth,'DOT penwidth');
   if(a.style!==undefined){
    if(!['solid','dashed','dotted'].includes(a.style))fail('Unsupported DOT edge style');
    e.EdgeStyleParams.dash=a.style;
   }
   d.edges.push(e);
  }
 }else if(format==='mermaid'){
  // Deliberately bounded literal flowcharts. Unsupported directives and syntax refuse.
  if(/(?:^|\n)\s*%%\s*\{/.test(body))fail('Mermaid configuration directives are unsupported');
  const lines=body.split(/\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('%%'));
  const header=lines.shift()?.match(/^(?:flowchart|graph)\s+(LR|RL|TB|TD|BT)$/);
  if(!header)fail('Mermaid import supports literal flowchart LR/RL/TB/TD/BT');
  d.LayoutParams.direction=mermaidDirection(header[1]);
  const stack=[],known=new Map(),groups=new Map(),directions=new Map();
  for(const line of lines){
   if(!/^subgraph(?:\s|$)/.test(line))continue;
   const group=mermaidSubgraph(line);
   if(groups.has(group.id))fail('Duplicate Mermaid subgraph declaration');
   groups.set(group.id,group);
  }
  const text=s=>s.replaceAll('<br/>','\n').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
  const add=(id,label,shape)=>{if(known.has(id))fail('Duplicate Mermaid node declaration');const n=newNode(id,text(label),0,0,shape);n.NodeParams.parent=stack.at(-1)??null;known.set(id,n);d.nodes.push(n);};
  for(const line of lines){
   if(/^subgraph(?:\s|$)/.test(line)){
    const {id,label}=mermaidSubgraph(line);
    add(id,label,'group');
    stack.push(id);
    continue;
   }
   if(line==='end'){if(!stack.length)fail('Unmatched Mermaid end');stack.pop();continue;}
   if(/^direction\s/.test(line)){
    const match=line.match(/^direction\s+(LR|RL|TB|TD|BT)$/),parent=stack.at(-1);
    if(!match||!parent)fail('Mermaid direction requires a subgraph and LR/RL/TB/TD/BT');
    if(directions.has(parent))fail('Duplicate Mermaid subgraph direction');
    directions.set(parent,mermaidDirection(match[1]));
    continue;
   }
   // Parse one literal node/edge chain without evaluating Mermaid directives or HTML.
   // Common inline declarations are structural data, not a separate Mermaid renderer.
   let remaining=line;const declared=[];
   const endpoint=()=>{
    remaining=remaining.trimStart();
    const match=remaining.match(/^([A-Za-z_][\w-]*)/);
    if(!match)fail('Expected literal Mermaid node');
    const id=match[1];remaining=remaining.slice(id.length);
    let label=null,shape='rectangle';
    if(remaining.startsWith('@{')){
     const attributes=remaining.match(/^@\{\s*shape:\s*([a-z][a-z-]*)\s*,\s*label:\s*"([^"]*)"\s*\}/);
     if(!attributes||!Object.hasOwn(flowchartFromMermaid,attributes[1]))fail('Unsupported Mermaid shape declaration');
     shape=flowchartFromMermaid[attributes[1]];label=attributes[2];
     remaining=remaining.slice(attributes[0].length);
    }else{
     for(const [open,close,kind] of [['(["','"])','ellipse'],['["','"]','rectangle'],['{"','"}','diamond']]){
      if(!remaining.startsWith(open))continue;
      const end=remaining.indexOf(close,open.length);
      if(end<0)fail('Unclosed Mermaid node label');
      label=remaining.slice(open.length,end);
      if(label.includes('"'))fail('Use &quot; inside literal Mermaid labels');
      shape=kind;remaining=remaining.slice(end+close.length);break;
     }
    }
    declared.push({id,label,shape});
    return id;
   };
   let source=endpoint(),count=0;
   while(remaining.trim()){
    remaining=remaining.trimStart();const arrow=remaining.match(/^(<-->|-->|<--|---)/);if(!arrow)fail('Unsupported Mermaid syntax: '+line.slice(0,100));remaining=remaining.slice(arrow[0].length).trimStart();let label='';if(remaining.startsWith('|"')){const end=remaining.indexOf('"|',2);if(end<0)fail('Unclosed Mermaid edge label');label=remaining.slice(2,end);if(label.includes('"'))fail('Use &quot; inside literal Mermaid labels');remaining=remaining.slice(end+2);}const target=endpoint(),e=edge('edge-'+d.edges.length,source,target,text(label));e.EdgeParams.direction={'-->':'directed','---':'undirected','<--':'directed','<-->':'bidirectional'}[arrow[0]];if(arrow[0]==='<--')[e.source,e.target]=[e.target,e.source];d.edges.push(e);source=target;count++;
   }
   for(const n of declared){
    if(groups.has(n.id)){
     if(n.label!==null)fail('A Mermaid subgraph cannot also declare a node');
     continue;
    }
    const previous=known.get(n.id);
    if(previous){
     if(n.label!==null&&(previous.label!==text(n.label)||previous.NodeParams.shape!==n.shape))fail('Conflicting Mermaid node declaration');
     if(!count&&n.label!==null)fail('Duplicate Mermaid node declaration');
    }else add(n.id,n.label??n.id,n.shape);
   }
  }
  if(stack.length)fail('Unclosed Mermaid subgraph');
  if(groups.size)return arrangeMermaidGroups(d,known,directions);
 }else{
  const parsed=parseDrawioXML(body),diagrams=parsed.mxfile?.diagram;
  let diagram=Array.isArray(diagrams)?(diagrams.length===1?diagrams[0]:null):diagrams;
  requireKeys(parsed,['mxfile','mxGraphModel'],'drawio document');
  if(parsed.mxfile&&parsed.mxGraphModel)fail('Choose one drawio document root');
  if(typeof diagram==='string')diagram={'#text':diagram};
  let model=parsed.mxGraphModel||diagram?.mxGraphModel;
  if(!model&&typeof diagram?.['#text']==='string'&&diagram['#text'].trim()){
   const {'#text':payload,...attributes}=diagram;
   requireKeys(attributes,Object.keys(attributes).filter(k=>k.startsWith('@_')),'compressed drawio page');
   const expanded=parseDrawioXML(await decodeDrawioPage(payload,inflate));
   requireKeys(expanded,['mxGraphModel'],'compressed drawio document');
   model=expanded.mxGraphModel;
   diagram=attributes;
  }
  if(!model?.root)fail('drawio requires one mxGraphModel page');
  const pageName=diagram?.['@_name'];
  if(typeof pageName==='string'&&pageName.trim())d.title=pageName;
  for(const [where,value,child]of [['mxfile',parsed.mxfile,'diagram'],['diagram',diagram,'mxGraphModel'],['mxGraphModel',model,'root']])if(value){if(typeof value!=='object'||Array.isArray(value))fail('Malformed drawio '+where);requireKeys(value,[child,...Object.keys(value).filter(k=>k.startsWith('@_'))],'drawio '+where);const attributes=Object.fromEntries(Object.entries(value).filter(([k])=>k.startsWith('@_')));if(Object.keys(attributes).length){d.metadata.interchange[where]=attributes;}}
  requireKeys(model.root,['mxCell'],'drawio root');let cells=model.root.mxCell;if(!cells)fail('drawio contains no cells');if(!Array.isArray(cells))cells=[cells];const ids=new Set();for(const c of cells){if(typeof c['@_id']!=='string'||ids.has(c['@_id']))fail('Duplicate or missing drawio identity');ids.add(c['@_id']);}const baseCells=cells.filter(c=>!c['@_vertex']&&!c['@_edge']);for(const c of baseCells){requireKeys(c,['@_id','@_parent'],'drawio base cell');if(!['0','1'].includes(c['@_id']))fail('Multiple drawio layers are unsupported');}const containers=new Set(baseCells.map(c=>c['@_id']));const nodes=new Map(),fixed=[],groupedRoutes=[],plainGroups=new Set();
  const rhombusPerimeters=new Set();
  for(const c of cells){if(c['@_vertex']!=='1'&&c['@_edge']!=='1')continue;requireKeys(c,['@_id','@_value','@_vertex','@_edge','@_parent','@_style','@_source','@_target','@_connectable','mxGeometry'],'drawio cell');const vertex=c['@_vertex']==='1',plain=vertex&&/^group;?$/.test(c['@_style']||'');
   if(c['@_connectable']!==undefined&&(!plain||c['@_connectable']!=='0'))fail('Unsupported drawio connectable setting');
   const style=plain?{shape:'group'}:readDrawioStyle(c['@_style']||'',vertex),label=readDrawioLabel(c['@_value']||'',style);
   if(vertex&&style.perimeter==='rhombusPerimeter')rhombusPerimeters.add(c['@_id']);
   if(plain&&label)fail('A plain drawio group must be unlabelled');validateDrawioFlowchartStyle(style,c['@_vertex']==='1');if(Object.hasOwn(style,'boundedLbl')||Object.hasOwn(style,'backgroundOutline')||style.shape==='cylinder3'&&Object.hasOwn(style,'size')){if(c['@_vertex']!=='1'||style.shape!=='cylinder3'||(style.boundedLbl??'1')!=='1'||(style.backgroundOutline??'1')!=='1'||(style.size??'15')!=='15')fail('Unsupported drawio cylinder geometry');}if(style.fontStyle&&style.fontStyle!=='0'&&style.fontStyle!=='1')fail('Only plain or bold drawio fontStyle is supported');if(style.rounded&&!['0','1'].includes(style.rounded))fail('Unsupported drawio rounded style');if(style.whiteSpace&&style.whiteSpace!=='wrap')fail('Unsupported drawio whiteSpace');const g=c.mxGeometry;if(!g||typeof g!=='object')fail('Missing drawio geometry');requireKeys(g,['@_x','@_y','@_width','@_height','@_as','@_relative',...(c['@_edge']==='1'?['Array']:[])],'drawio geometry');
   if(g['@_as']&&g['@_as']!=='geometry')fail('Unsupported drawio geometry role');if(c['@_vertex']==='1'){if(g['@_relative']&&g['@_relative']!=='0')fail('Relative drawio vertex geometry is unsupported');const shape={rectangle:style.rounded==='1'?'roundrect':'rectangle',ellipse:'ellipse',rhombus:'diamond',document:'document',cylinder3:'database',swimlane:'group',group:'group',note:'note',...flowchartFromDrawio}[style.shape||'rectangle'];if(!shape)fail('Unsupported drawio shape');const n=newNode(c['@_id'],label,num(g['@_x'],'drawio x')??0,num(g['@_y'],'drawio y')??0,shape);if(g['@_width']!==undefined)n.NodeParams.width=num(g['@_width'],'drawio width');if(g['@_height']!==undefined)n.NodeParams.height=num(g['@_height'],'drawio height');const parent=c['@_parent'];n.NodeParams.parent=parent&&!containers.has(parent)?parent:null;for(const [field,target] of [['fillColor','fill'],['strokeColor','border_color'],['fontColor','color'],['fontFamily','font_family']])if(style[field]!==undefined)n.NodeStyleParams[target]=style[field];if(style.fontStyle==='1')n.NodeStyleParams.font_weight=700;if(style.fontSize)n.NodeStyleParams.font_size=num(style.fontSize,'font size');if(style.strokeWidth)n.NodeStyleParams.border_width=num(style.strokeWidth,'stroke width');if(style.dashed==='1')n.NodeStyleParams.border_style='dashed';if(plain){Object.assign(n.NodeStyleParams,{opacity:0,shadow:false,border_width:0});plainGroups.add(n.id);}nodes.set(n.id,n);d.nodes.push(n);
   }else{if((num(g['@_x'],'edge label x')??0)!==0||(num(g['@_y'],'edge label y')??0)!==0)fail('Relative drawio edge-label positions are unsupported');if(!c['@_source']||!c['@_target'])fail('Unattached drawio edges are unsupported');const e=edge(c['@_id'],c['@_source'],c['@_target'],label);if(style.edgeStyle&&!['none','orthogonalEdgeStyle'].includes(style.edgeStyle))fail('Unsupported drawio route');e.EdgeParams.routing=style.edgeStyle==='orthogonalEdgeStyle'?'orthogonal':'straight';for(const a of ['startArrow','endArrow'])if(Object.hasOwn(style,a)&&!['none','classic','block'].includes(style[a]))fail('Unsupported drawio arrow');const start=(style.startArrow??'none')!=='none',end=(style.endArrow??'classic')!=='none';e.EdgeParams.direction=start&&end?'bidirectional':start||end?'directed':'undirected';e.EdgeParams.waypoints=readDrawioWaypoints(g.Array);fixed.push({edge:e,style,reversed:start&&!end});if(start&&!end){[e.source,e.target]=[e.target,e.source];e.EdgeParams.waypoints.reverse();}if(style.strokeColor)e.EdgeStyleParams.color=style.strokeColor;if(style.strokeWidth)e.EdgeStyleParams.width=num(style.strokeWidth,'stroke width');if(e.EdgeParams.waypoints.length&&!containers.has(c['@_parent']))groupedRoutes.push({index:d.edges.length,parent:c['@_parent']});d.edges.push(e);}
  }
  for(const [i,{edge:e,style,reversed}] of fixed.entries()){
   if(plainGroups.has(e.source)||plainGroups.has(e.target))fail('A plain drawio group cannot be an attached endpoint');
   e.EdgeParams.source_port=importDrawioFixedPort(nodes.get(e.source),style,reversed?'entry':'exit','drawio-'+i+'-source',rhombusPerimeters.has(e.source));
   e.EdgeParams.target_port=importDrawioFixedPort(nodes.get(e.target),style,reversed?'exit':'entry','drawio-'+i+'-target',rhombusPerimeters.has(e.target));
  }
  if(groupedRoutes.length){
   const world=positions(validate(d));
   for(const {index,parent} of groupedRoutes){
    if(nodes.get(parent)?.NodeParams.shape!=='group')fail('Drawio waypoint parent must be a declared group');
    const e=d.edges[index],owner=sectionOwner(nodes,[parent]);
    if(owner(e.source)!==parent||owner(e.target)!==parent)fail('Group-local drawio waypoints require two endpoints in that group');
    const origin=world.get(key(parent));
    d.edges[index]=translateWaypoints(e,origin.x,origin.y);
   }
  }
 }
 // Other literal DOT and Mermaid documents contain topology without coordinates.
 // Keep their initial placement independent of the chosen arrangement algorithm.
 if(format!=='drawio')d.nodes.forEach((n,i)=>{n.NodeParams.x=(i%3)*260;n.NodeParams.y=Math.floor(i/3)*160;});
 return validate(d);
}
