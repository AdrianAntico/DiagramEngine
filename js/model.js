import schema from '../schema.json';
import dagre from '@dagrejs/dagre';
import {getBezierPath,getSmoothStepPath,getStraightPath,Position} from '@xyflow/react';
import {shortOrthogonalRoute} from './orthogonal-search';
import {compileMotion,motionField,pruneMotionTargets,renameMotionTarget} from './motion';
export {schema};
export const clone=x=>structuredClone(x);
const asciiHex=Array.from({length:128},(_,i)=>i.toString(16).padStart(4,'0'));
export function key(value){
 const text=String(value);
 let result=typeof value==='number'?'n-':'s-';
 for(let i=0;i<text.length;i++){
  const code=text.charCodeAt(i);
  result+=asciiHex[code]??code.toString(16).padStart(4,'0');
 }
 return result;
}
export const fail=m=>{throw Error('DIAGRAMENGINE: '+m);};
// Owned immutable values belong to this canonical model, never to a caller.
// Weak caches certify only validated, frozen data and cannot retain dead diagrams.
const ownedDocuments=new WeakSet(),ownedData=new WeakSet(),ownedDepth=new WeakMap(),ownedNodes=new WeakSet(),ownedEdges=new WeakSet();
const wireLengths=new WeakMap(),maxWireLength=schema.limits.native_json_units;
const projectionKeys=new WeakMap(),nodeOrderKeys=new WeakMap();
// Presentation-only edits preserve the React Flow geometry projection.
export function projectionKey(records){
 let token=projectionKeys.get(records);
 if(!token){token={};projectionKeys.set(records,token);}
 return token;
}
export function nodeOrderKey(nodes){
 let token=nodeOrderKeys.get(nodes);
 if(!token){token={};nodeOrderKeys.set(nodes,token);}
 return token;
}
function freezeOwned(value){if(value===null||typeof value!=='object'||ownedData.has(value))return value;let depth=0;for(const child of Object.values(value)){freezeOwned(child);depth=Math.max(depth,1+(child!==null&&typeof child==='object'?ownedDepth.get(child):0));}Object.freeze(value);ownedData.add(value);ownedDepth.set(value,depth);return value;}
const priorChild=(previous,k)=>previous&&typeof previous==='object'&&Object.hasOwn(previous,k)?previous[k]:undefined;
function detachOwned(value,previous){if(value===null||typeof value!=='object'||ownedData.has(value))return value;if(previous&&ownedData.has(previous)&&equalNative(value,previous))return previous;if(Array.isArray(value))return value.map((v,i)=>detachOwned(v,priorChild(previous,i)));return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,detachOwned(v,priorChild(previous,k))]));}
function certifySnapshot(next,length){
 freezeOwned(next);
 for(const n of next.nodes)ownedNodes.add(n);
 for(const e of next.edges)ownedEdges.add(e);
 ownedDocuments.add(next);
 wireLengths.set(next,length);
 return next;
}

export function immutableSnapshot(value,previous=null){
 if(ownedDocuments.has(value))return value;
 value=validate(value);
 return certifySnapshot(detachOwned(value,ownedDocuments.has(previous)?previous:null),wireLengths.get(value));
}

// The parsed graph has never been exposed to callers. Adopt it directly on
// mount, or reconcile it with the prior snapshot when opening a new revision.
export function parseSnapshot(text,previous=null){
 const value=validateDocument(parseData(text),true);
 const next=ownedDocuments.has(previous)?detachOwned(value,previous):value;
 return certifySnapshot(next,wireLengths.get(value));
}
export function equalNative(a,b){if(Object.is(a,b))return true;if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const ak=Object.keys(a),bk=Object.keys(b);if(ak.length!==bk.length)return false;for(let i=0;i<ak.length;i++)if(ak[i]!==bk[i]||!equalNative(a[ak[i]],b[bk[i]]))return false;return true;}

function nativeNumber(x){
 if(Object.is(x,-0))return '-0.0';
 const text=String(x);
 return Math.abs(x)>Number.MAX_SAFE_INTEGER&&!/[.e]/.test(text)?text+'.0':text;
}

// JSON number text must retain IEEE-754 negative zero, including metadata.
// Validate plain data before walking it; no getter or toJSON execution.
export function stringifyData(value,space=0){data(value);const step=' '.repeat(Math.min(10,Math.max(0,space)));const encode=(x,depth=0)=>{if(x===null||typeof x!=='object')return typeof x==='number'?nativeNumber(x):JSON.stringify(x);const array=Array.isArray(x),items=array?x.map(v=>encode(v,depth+1)):Object.entries(x).map(([k,v])=>JSON.stringify(k)+(step?': ':':')+encode(v,depth+1));const open=array?'[':'{',close=array?']':'}';return !items.length?open+close:step?open+'\n'+step.repeat(depth+1)+items.join(',\n'+step.repeat(depth+1))+'\n'+step.repeat(depth)+close:open+items.join(',')+close;};return encode(value);}

export const defaults=name=>Object.fromEntries(Object.entries(schema.params[name]).map(([k,v])=>[k,clone(v.default)]));
const same=(a,b)=>key(a)===key(b);
function id(x){if(typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(x))return;if(typeof x==='number'&&Number.isSafeInteger(x))return;fail('Identity must be an ASCII identifier or safe integer');}
function data(x,depth=0,parsed=false){if(x!==null&&typeof x==='object'&&ownedData.has(x)){if(depth+ownedDepth.get(x)>30)fail('Metadata nesting exceeds 30');return;}if(depth>30)fail('Metadata nesting exceeds 30');if(typeof x==='string'){if(x.includes(String.fromCharCode(0)))fail('NUL text is not portable to R');if(/[\uD800-\uDFFF]/u.test(x))fail('Use well-formed Unicode text');return;}if(x===null||typeof x==='boolean')return;if(typeof x==='number'){if(!Number.isFinite(x))fail('Use finite binary64 metadata or exact strings');return;}if(parsed){if(Array.isArray(x)){for(const value of x)data(value,depth+1,true);}else for(const k of Object.keys(x)){data(k,depth+1,true);data(x[k],depth+1,true);}return;}if(!x||typeof x!=='object'||(!Array.isArray(x)&&![Object.prototype,null].includes(Object.getPrototypeOf(x))))fail('Finite plain JSON data required');if(Object.getOwnPropertySymbols(x).length||Object.values(Object.getOwnPropertyDescriptors(x)).some(v=>v.get||v.set))fail('Accessor and symbol properties are not data-only JSON');if(Array.isArray(x)&&(Object.getPrototypeOf(x)!==Array.prototype||Object.getOwnPropertyNames(x).length!==x.length+1||Object.keys(x).some((k,i)=>k!==String(i))||Object.keys(x).length!==x.length))fail('Use dense plain JSON arrays without custom properties');for(const [k,v]of Object.entries(x)){data(k,depth+1);data(v,depth+1);}}
const parameterFields=Object.fromEntries(Object.entries(schema.params).map(([name,fields])=>[name,Object.entries(fields)]));
const vectorArity={M:2,L:2,C:6,Z:0};
export const starterPath='M 0 .2 L .2 0 L .8 0 C .91 0 1 .09 1 .2 L 1 .8 L .8 1 L .2 1 C .09 1 0 .91 0 .8 Z';
export function vectorCommands(value){
 if(typeof value!=='string'||value.length>24000)return null;
 if(value==='')return [];
 const words=value.trim().split(/\s+/),out=[];
 let current=false,drawn=false;
 for(let i=0;i<words.length;){
  const op=words[i++],size=Object.hasOwn(vectorArity,op)?vectorArity[op]:undefined;
  if(size===undefined||(op==='Z'&&(!current||!drawn))||
     (op!=='M'&&!current)||(op==='M'&&current&&!drawn)||i+size>words.length)return null;
  const args=words.slice(i,i+size);i+=size;
  if(!args.every(x=>/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(x)&&Number(x)>=0&&Number(x)<=1))return null;
  out.push([op,...args.map(Number)]);
  current=op!=='Z';drawn=op!=='M';
 }
 return !current||drawn?out:null;
}
export function scaleVector(value,width,height){
 return vectorCommands(value).map(([op,...coords])=>
  [op,...coords.map((v,i)=>v*(i%2?height:width))].join(' ')).join(' ');
}
function validStops(value){
 return Array.isArray(value)&&(!value.length||(value.length>=2&&value.length<=12&&
  value[0]?.[0]===0&&value.at(-1)?.[0]===1&&value.every((row,i)=>
   Array.isArray(row)&&row.length===3&&Number.isFinite(row[0])&&row[0]>=0&&row[0]<=1&&
   (i===0||row[0]>value[i-1][0])&&typeof row[1]==='string'&&/^#[0-9a-f]{6}$/i.test(row[1])&&
   Number.isFinite(row[2])&&row[2]>=0&&row[2]<=1)));
}
export function record(v,name){const fields=parameterFields[name];if(!v||Array.isArray(v)||Object.keys(v).length!==fields.length)fail('Use complete '+name);
 for(const [k,s]of fields){if(!Object.hasOwn(v,k))fail('Use complete '+name);const x=v[k];if(x===null&&s.nullable)continue;let ok=false;
 if(s.type==='id'){id(x);continue;}
 if(['string','port'].includes(s.type))ok=typeof x==='string'&&(s.type!=='port'||/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x));
 if(s.type==='boolean')ok=typeof x==='boolean';
 if(['number','integer'].includes(s.type))ok=typeof x==='number'&&Number.isFinite(x)&&x>=(s.min??-Number.MAX_SAFE_INTEGER)&&x<=(s.max??Number.MAX_SAFE_INTEGER)&&(s.type!=='integer'||Number.isInteger(x));
 if(s.type==='vector')ok=vectorCommands(x)!==null;
 if(s.type==='stops')ok=validStops(x);
 if(s.type==='points')ok=Array.isArray(x)&&x.length<=s.max_items&&x.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(v=>Number.isFinite(v)&&v>=(s.min_coordinate??-s.coordinate_limit)&&v<=s.coordinate_limit));
 if(s.type==='color')ok=typeof x==='string'&&/^#[0-9a-fA-F]{6}$/.test(x);
 if(s.type==='font')ok=typeof x==='string'&&/^[A-Za-z0-9 ,_'-]{1,120}$/.test(x);
 if(s.type==='image')ok=typeof x==='string'&&(!x||/^(https:\/\/[^\s<>"\x00-\x20]+|data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2})$/.test(x));
 if(!ok||(s.choices&&!s.choices.includes(x)))fail('Invalid '+name+'.'+k);
 }return v;
}
function fields(x,names){if(!x||Array.isArray(x)||(Object.keys(x).length!==names.length||names.some(name=>!Object.hasOwn(x,name))))fail('Malformed native record');}
export function upgrade(d){if(d?.format==='DiagramEngine'&&d.version===1){d=clone(d);const additions={"NodeStyleParams": ["radius"], "ThemeParams": ["node_background", "selection_color"], "LayoutParams": ["fit_groups", "padding", "header"], "EditorParams": ["palette", "grid_visible", "guides"]};for(const [name,keys]of Object.entries(additions)){const records=name==='NodeStyleParams'?(Array.isArray(d.nodes)?d.nodes:[]).map(n=>n?.[name]):[d[name]];for(const value of records)if(value&&typeof value==='object'&&!Array.isArray(value))for(const k of keys)if(!(k in value))value[k]=clone(schema.params[name][k].default);}d.version=2;}if(d?.format==='DiagramEngine'&&d.version===2){d=clone(d);for(const e of Array.isArray(d.edges)?d.edges:[])if(e?.EdgeParams)for(const k of ['label_offset_x','label_offset_y'])if(!(k in e.EdgeParams))e.EdgeParams[k]=0;d.version=3;}if(d?.format==='DiagramEngine'&&d.version===3){d=clone(d);for(const n of d.nodes||[])if(n&&!Object.hasOwn(n,'NodeContentParams'))n.NodeContentParams=defaults('NodeContentParams');d.version=4;}if(d?.format==='DiagramEngine'&&d.version===4){d=clone(d);for(const n of d.nodes||[])if(Array.isArray(n?.ports))for(const p of n.ports)if(p&&typeof p==='object'&&!Array.isArray(p))for(const k of ['value_type','max_connections'])if(!(k in p))p[k]=clone(schema.params.Port[k].default);d.version=5;}
 if(d?.format==='DiagramEngine'&&d.version===5){
  d=clone(d);
  for(const edge of Array.isArray(d.edges)?d.edges:[])if(edge?.EdgeParams&&!Object.hasOwn(edge.EdgeParams,'waypoints'))edge.EdgeParams.waypoints=[];
  d.version=6;
 }
 return d;
}

export function validate(d){return validateDocument(d,false);}
const visualFields={"NodeParams":["sector_start","sector_sweep","sector_inner","path","clip_path"],"NodeStyleParams":["fill_end","fill_middle","fill_middle_position","fill_angle","fill_opacity","fill_end_opacity","glow_color","glow_radius","fill_kind","fill_stops","pattern_path","pattern_size","pattern_color","pattern_opacity","mask_path","halo_color","halo_radius","shadow_x","shadow_y","shadow_radius","shadow_color","stroke_end","label_angle"],"EdgeStyleParams":["glow_color","glow_radius","halo_color","halo_radius","stroke_end","label_color"]};
function addVisualDefaults(item,name){
 const record=item?.[name];
 if(!record||typeof record!=='object'||Array.isArray(record))return;
 const missing=visualFields[name].filter(field=>!Object.hasOwn(record,field));
 if(missing.length)item[name]={...record,...Object.fromEntries(missing.map(field=>[field,schema.params[name][field].default]))};
}
function validateDocument(d,parsed){if(d&&ownedDocuments.has(d))return d;data(d,0,parsed);d=upgrade(d);fields(d,['format','version','id','title','nodes','edges','metadata','ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']);if(d.format!=='DiagramEngine'||d.version!==6)fail('Unsupported native diagram');id(d.id);if(typeof d.title!=='string'||!d.metadata||typeof d.metadata!=='object'||Array.isArray(d.metadata))fail('Title/metadata malformed');
 for(const n of ['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'])record(d[n],n);
 if(!(d.InteractionParams.min_zoom<=d.ViewportParams.zoom&&d.InteractionParams.max_zoom>=d.ViewportParams.zoom))fail('Viewport outside interaction zoom range');
 if(!Array.isArray(d.nodes)||!Array.isArray(d.edges)||d.nodes.length>schema.limits.nodes||d.edges.length>schema.limits.edges)fail('Native graph size limit');
 for(const n of d.nodes){addVisualDefaults(n,'NodeParams');addVisualDefaults(n,'NodeStyleParams');}
 for(const e of d.edges)addVisualDefaults(e,'EdgeStyleParams');
 const wireLength=JSON.stringify(d).length;if(wireLength>maxWireLength)fail('Native graph size limit');
 const index=new Map();for(const n of d.nodes){if(n?.NodeParams&&!Object.hasOwn(n.NodeParams,'vertices'))n.NodeParams={...n.NodeParams,vertices:[]};if(ownedNodes.has(n)){const k=key(n.id);if(index.has(k))fail('Duplicate node identity');index.set(k,n);continue;}fields(n,['id','label','NodeParams','NodeStyleParams','ImageParams','NodeContentParams','ports','metadata']);id(n.id);if(index.has(key(n.id)))fail('Duplicate node identity');index.set(key(n.id),n);if(typeof n.label!=='string'||!Array.isArray(n.ports)||!n.metadata||typeof n.metadata!=='object'||Array.isArray(n.metadata))fail('Invalid node metadata or label');for(const k of ['NodeParams','NodeStyleParams','ImageParams','NodeContentParams'])record(n[k],k);semanticNode(n);if(n.NodeParams.x===null||n.NodeParams.y===null)fail('Unresolved coordinates');const ps=new Set();for(const p of n.ports){record(p,'Port');if(ps.has(p.id))fail('Duplicate port');ps.add(p.id);}}
 for(const n of d.nodes){let p=n.NodeParams.parent;const seen=new Set([key(n.id)]);while(p!==null){const k=key(p);if(!index.has(k)||index.get(k).NodeParams.shape!=='group')fail('Parent must identify a group');if(seen.has(k))fail('Container cycle');seen.add(k);p=index.get(k).NodeParams.parent;}}
 const ids=new Set();for(const e of d.edges){fields(e,['id','source','target','label','EdgeParams','EdgeStyleParams','metadata']);for(const k of ['id','source','target'])id(e[k]);if(ids.has(key(e.id)))fail('Duplicate edge identity');ids.add(key(e.id));if(typeof e.label!=='string'||!e.metadata||typeof e.metadata!=='object'||Array.isArray(e.metadata))fail('Invalid edge label/metadata');record(e.EdgeParams,'EdgeParams');record(e.EdgeStyleParams,'EdgeStyleParams');for(const role of ['source','target']){const n=index.get(key(e[role]));if(!n)fail(`Dangling edge endpoint: edge ${JSON.stringify(e.id)} ${role} ${JSON.stringify(e[role])} does not identify a node`);const name=e.EdgeParams[role+'_port'];if(name!==null){const p=n.ports.find(p=>p.id===name);if(!p||p.direction===(role==='source'?'input':'output'))fail('Unknown or incompatible endpoint port');}}}validatePortConnections(d,index);semanticEdges(d);
 if(Object.hasOwn(d.metadata,motionField))compileMotion(d);
 wireLengths.set(d,wireLength);return d;
}
export function parseData(text){
 if(typeof text!=='string')fail('Native JSON must be text');
 // JSON.parse validates the grammar and owns all number conversion. This
 // pass checks object keys and refuses unsafe bare integer tokens.
 const value=JSON.parse(text),stack=[];
 for(let i=0;i<text.length;i++){
  const code=text.charCodeAt(i);
  if(code===34){
   const start=i++,frame=stack[stack.length-1];
   let escaped=false;
   for(;text.charCodeAt(i)!==34;i++)if(text.charCodeAt(i)===92){escaped=true;i++;}
   if(frame?.key){
    const key=escaped?JSON.parse(text.slice(start,i+1)):text.slice(start+1,i);
    if(frame.keys.has(key))fail('Duplicate JSON key');
    frame.keys.add(key);
   }
  }else if(code===45||(code>=48&&code<=57)){
   const start=i;
   let floating=false;
   for(i++;i<text.length;i++){
    const c=text.charCodeAt(i);
    if(c>=48&&c<=57||c===43||c===45)continue;
    if(c===46||c===69||c===101){floating=true;continue;}
    break;
   }
   if(!floating&&i-start>=16&&!Number.isSafeInteger(Number(text.slice(start,i))))
    fail('Use a string for an exact integer outside the safe range');
   i--;
  }else if(code===123)stack.push({keys:new Set(),key:true});
  else if(code===91)stack.push(null);
  else if(code===125||code===93)stack.pop();
  else if(code===44||code===58){
   const frame=stack[stack.length-1];
   if(frame)frame.key=code===44;
  }
 }
 return value;
}
export function parseJSON(text){return validate(parseData(text));}
export function newNode(id,label='New step',x=0,y=0,shape='roundrect'){const g=defaults('NodeParams');Object.assign(g,{x,y,shape});if(shape==='path')g.path=starterPath;if(shape==='polygon')g.vertices=[[.16,0],[.84,0],[1,.5],[.84,1],[.16,1],[0,.5]];if(shape==='group')Object.assign(g,{width:460,height:280});return {id,label,NodeParams:g,NodeStyleParams:defaults('NodeStyleParams'),ImageParams:defaults('ImageParams'),NodeContentParams:defaults('NodeContentParams'),ports:[],metadata:{}};}
export function newEdge(id,source,target,source_port=null,target_port=null){const p=defaults('EdgeParams');Object.assign(p,{source_port,target_port});return {id,source,target,label:'',EdgeParams:p,EdgeStyleParams:defaults('EdgeStyleParams'),metadata:{}};}
export function positions(d){const result=new Map(),map=new Map(d.nodes.map(n=>[key(n.id),n]));function one(n){const k=key(n.id);if(result.has(k))return result.get(k);const g=n.NodeParams,parent=g.parent===null?{x:0,y:0}:one(map.get(key(g.parent))),p={x:parent.x+g.x,y:parent.y+g.y};result.set(k,p);return p;}for(const n of d.nodes)one(n);return result;}
export function rename(d,target,value,kind='node'){const next=clone(d),item=next[kind+'s'].find(n=>same(n.id,target));if(!item)fail('Unknown target');item.id=value;if(kind==='node'){for(const n of next.nodes)if(n.NodeParams.parent!==null&&same(n.NodeParams.parent,target))n.NodeParams.parent=value;for(const e of next.edges)for(const r of ['source','target'])if(same(e[r],target))e[r]=value;}renameMotionTarget(next,kind,target,value);return validate(next);}
// These scalar configurations affect rendering, but not validated geometry,
 // endpoints, ports or other native records.
function updateOwnedPresentation(doc,collection,changes){
 let length=wireLengths.get(doc),items,headerChanged=false;
 for(const [index,values] of changes){
  const prior=doc[collection][index],edited={...prior};
  let changed=false;
  for(const [field,value] of Object.entries(values)){
   if(field==='label'){
    if(typeof value!=='string')fail(collection==='nodes'?'Invalid node metadata or label':'Invalid edge label or metadata');
   }else record(value,field);
   if(equalNative(value,prior[field]))continue;
   const next=detachOwned(value,prior[field]);
   length+=JSON.stringify(next).length-JSON.stringify(prior[field]).length;
   edited[field]=next;changed=true;
   if(collection==='nodes'&&prior.NodeParams.shape==='group'&&
    (field==='label'||field==='NodeStyleParams'&&['font_size','font_family','font_weight'].some(k=>next[k]!==prior[field][k])))headerChanged=true;
  }
  if(!changed)continue;
  if(!items)items=doc[collection].slice();
  items[index]=freezeOwned(edited);
  (collection==='nodes'?ownedNodes:ownedEdges).add(edited);
 }
 if(!items)return doc;
 if(length>maxWireLength)fail('Native graph size limit');
 if(!headerChanged)projectionKeys.set(items,projectionKey(doc[collection]));
 if(collection==='nodes')nodeOrderKeys.set(items,nodeOrderKey(doc.nodes));
 const next=freezeOwned({...doc,[collection]:items});
 ownedDocuments.add(next);wireLengths.set(next,length);
 return next;
}

// The retained document already certifies the graph. Only the camera changes.
export function moveOwnedViewport(doc,viewport){
 if(!ownedDocuments.has(doc))fail('Camera movement requires a retained diagram');
 data(viewport);
 record(viewport,'ViewportParams');
 if(viewport.zoom<doc.InteractionParams.min_zoom||viewport.zoom>doc.InteractionParams.max_zoom)fail('Viewport outside interaction zoom range');
 if(equalNative(viewport,doc.ViewportParams))return doc;
 const length=wireLengths.get(doc)+JSON.stringify(viewport).length-JSON.stringify(doc.ViewportParams).length;
 if(length>maxWireLength)fail('Native graph size limit');
 const next=freezeOwned({...doc,ViewportParams:detachOwned(viewport,doc.ViewportParams)});
 ownedDocuments.add(next);
 wireLengths.set(next,length);
 return next;
}

// Pointer positions come from the retained React Flow canvas. Topology,
 // style, ports and authored companion values are already validated and frozen.
export function moveOwnedNodes(doc,positions){
 if(!ownedDocuments.has(doc))fail('Node movement requires a retained diagram');
 let nodes,length=wireLengths.get(doc);
 for(let i=0;i<doc.nodes.length;i++){
  const node=doc.nodes[i],position=positions.get(key(node.id));
  if(!position)continue;
  const geometry=node.NodeParams,{x,y,width=geometry.width,height=geometry.height}=position;
  if(Object.is(x,geometry.x)&&Object.is(y,geometry.y)&&Object.is(width,geometry.width)&&Object.is(height,geometry.height))continue;
  const next={...geometry,x,y,width,height};
  record(next,'NodeParams');
  if(x===null||y===null)fail('Unresolved coordinates');
  length+=JSON.stringify(next).length-JSON.stringify(geometry).length;
  const moved=freezeOwned({...node,NodeParams:next});
  ownedNodes.add(moved);
  if(!nodes)nodes=doc.nodes.slice();
  nodes[i]=moved;
 }
 if(!nodes)return doc;
 if(length>maxWireLength)fail('Native graph size limit');
 nodeOrderKeys.set(nodes,nodeOrderKey(doc.nodes));
 const next=freezeOwned({...doc,nodes});
 ownedDocuments.add(next);wireLengths.set(next,length);
 return next;
}

// A report can submit complete record arrays when only inherited styles changed.
// Certify only style records after proving that all other fields and their order
// match the retained document. Structural edits use normal graph validation.
function updateReaderAppearance(doc,values){
 if(!Object.hasOwn(values,'ThemeParams')||Object.keys(values).some(k=>!['ThemeParams','nodes','edges'].includes(k)))return null;
 const theme=values.ThemeParams;
 record(theme,'ThemeParams');
 let length=wireLengths.get(doc);
 const next={...doc};
 function replace(prior,value){
  length+=JSON.stringify(value).length-JSON.stringify(prior).length;
  return freezeOwned(detachOwned(value,prior));
 }
 if(!equalNative(theme,doc.ThemeParams))next.ThemeParams=replace(doc.ThemeParams,theme);
 for(const [collection,style] of [['nodes','NodeStyleParams'],['edges','EdgeStyleParams']]){
  if(!Object.hasOwn(values,collection))continue;
  const supplied=values[collection],original=doc[collection];
  if(!Array.isArray(supplied)||supplied.length!==original.length)return null;
  let items,headerChanged=false;
  for(let i=0;i<original.length;i++){
   const prior=original[i],item=supplied[i];
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const keys=Object.keys(prior),fields=Object.keys(item);
   if(keys.length!==fields.length||keys.some((k,j)=>k!==fields[j]||(k!==style&&!equalNative(item[k],prior[k]))))return null;
   if(equalNative(item[style],prior[style]))continue;
   // Legacy style records are completed by the general validation path.
   if(!item[style]||visualFields[style].some(k=>!Object.hasOwn(item[style],k)))return null;
   record(item[style],style);
   const updated=replace(prior[style],item[style]);
   if(!items)items=original.slice();
   items[i]=freezeOwned({...prior,[style]:updated});
   (collection==='nodes'?ownedNodes:ownedEdges).add(items[i]);
   if(collection==='nodes'&&prior.NodeParams.shape==='group'&&
      ['font_family','font_size','font_weight'].some(k=>updated[k]!==prior[style][k]))headerChanged=true;
  }
  if(items){
   if(!headerChanged)projectionKeys.set(items,projectionKey(original));
   if(collection==='nodes')nodeOrderKeys.set(items,nodeOrderKey(original));
   next[collection]=items;
  }
 }
 if(length>maxWireLength)fail('Native graph size limit');
 if(next.ThemeParams===doc.ThemeParams&&next.nodes===doc.nodes&&next.edges===doc.edges)return doc;
 const result=freezeOwned(next);
 ownedDocuments.add(result);wireLengths.set(result,length);
 return result;
}

export function update(d,patch){d=validate(d);if(!patch||typeof patch!=='object'||Array.isArray(patch))fail('Update requires a plain JSON object');data(patch);const retained=ownedDocuments.has(d),next=retained?{...d}:clone(d),{target=null,kind='node',...values}=patch;if(!['node','edge'].includes(kind))fail('kind must be node or edge');
 if(target!==null){const collection=kind+'s',items=d[collection],index=items?.findIndex(n=>same(n.id,target))??-1;if(index<0)fail('Unknown target');const fields=Object.keys(values),style=kind==='node'?'NodeStyleParams':'EdgeStyleParams';if(retained&&fields.length&&fields.every(k=>k==='label'||k===style))return updateOwnedPresentation(d,collection,[[index,values]]);if(retained){next[collection]=items.slice();next[collection][index]={...items[index]};}const n=next[collection][index];const allowed=kind==='node'?['label','NodeParams','NodeStyleParams','ImageParams','NodeContentParams','ports','metadata']:['label','EdgeParams','EdgeStyleParams','source_id','target_id','metadata'];if(!Object.keys(values).length||Object.keys(values).some(k=>!allowed.includes(k)))fail('Unsupported targeted property');for(const [k,v]of Object.entries(values))n[k==='source_id'?'source':k==='target_id'?'target':k]=clone(v);}
 else {
  if(retained){const appearance=updateReaderAppearance(d,values);if(appearance)return appearance;}
  for(const [k,v]of Object.entries(values)){if(!['nodes','edges','title','metadata','ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].includes(k))fail('Unknown diagram property');next[k]=clone(v);}
 }
 // Host replay can supply the whole diagram for a single edit. Reconcile with
 // the retained revision before freezing so Undo shares unchanged native records.
 return retained?immutableSnapshot(next,d):validate(next);
}

export function remove(d,nodeIds=[],edgeIds=[]){const next=clone(d),removed=new Set(nodeIds.map(key)),edges=new Set(edgeIds.map(key));let changed=true;while(changed){changed=false;for(const n of next.nodes)if(n.NodeParams.parent!==null&&removed.has(key(n.NodeParams.parent))&&!removed.has(key(n.id))){removed.add(key(n.id));changed=true;}}next.nodes=next.nodes.filter(n=>!removed.has(key(n.id)));next.edges=next.edges.filter(e=>!edges.has(key(e.id))&&!removed.has(key(e.source))&&!removed.has(key(e.target)));pruneMotionTargets(next);return validate(next);}
export function group(d,ids,id,label='Group'){
 const selectedNodes=chosenNodes(d,ids),next=clone(d),world=positions(d),selected=new Set(ids.map(key));
 const parents=selectedNodes.map(n=>n.NodeParams.parent),parent=parents.every(p=>p===null?parents[0]===null:parents[0]!==null&&same(p,parents[0]))?parents[0]:null,origin=parent===null?{x:0,y:0}:world.get(key(parent));
 const minX=Math.min(...selectedNodes.map(n=>world.get(key(n.id)).x)),minY=Math.min(...selectedNodes.map(n=>world.get(key(n.id)).y)),maxX=Math.max(...selectedNodes.map(n=>world.get(key(n.id)).x+n.NodeParams.width)),maxY=Math.max(...selectedNodes.map(n=>world.get(key(n.id)).y+n.NodeParams.height));
 const container=newNode(id,label,minX-origin.x-30,minY-origin.y-55,'group');Object.assign(container.NodeParams,{parent,width:maxX-minX+60,height:maxY-minY+85});next.nodes.unshift(container);
 for(const n of next.nodes)if(selected.has(key(n.id))){const at=world.get(key(n.id));Object.assign(n.NodeParams,{parent:id,x:at.x-minX+30,y:at.y-minY+55});}return validate(next);
}
export function ungroup(d,ids){
 if(!Array.isArray(ids)||new Set(ids.map(key)).size!==ids.length||ids.some(id=>!d.nodes.some(n=>same(n.id,id))))fail('Choose distinct known node identities');
 const selected=new Set(ids.map(key)),groups=new Set(d.nodes.filter(n=>n.NodeParams.shape==='group'&&selected.has(key(n.id))).map(n=>key(n.id)));
 if(!groups.size)return d;
 if(d.edges.some(edge=>groups.has(key(edge.source))||groups.has(key(edge.target))))
  fail('Remove or reattach connections to the selected groups before ungrouping');
 const next=clone(d),world=positions(d),index=new Map(d.nodes.map(n=>[key(n.id),n]));
 // Promote to the nearest surviving parent, including nested multi-ungroup.
 // Non-group selections retain the established no-op semantics.
 for(const n of next.nodes){let parent=n.NodeParams.parent;if(parent===null||!groups.has(key(parent)))continue;while(parent!==null&&groups.has(key(parent)))parent=index.get(key(parent)).NodeParams.parent;const origin=parent===null?{x:0,y:0}:world.get(key(parent)),at=world.get(key(n.id));Object.assign(n.NodeParams,{parent,x:at.x-origin.x,y:at.y-origin.y});}
 next.nodes=next.nodes.filter(n=>!groups.has(key(n.id)));
 return validate(next);
}
export function duplicate(d,ids){const next=clone(d),selected=new Set(ids.map(key));let more=true;while(more){more=false;for(const n of d.nodes)if(n.NodeParams.parent!==null&&selected.has(key(n.NodeParams.parent))&&!selected.has(key(n.id))){selected.add(key(n.id));more=true;}}const map=new Map([...selected].map(k=>[k,'node-'+crypto.randomUUID()]));for(const n of d.nodes)if(map.has(key(n.id))){const copy=clone(n);copy.id=map.get(key(n.id));if(copy.NodeParams.parent!==null&&map.has(key(copy.NodeParams.parent)))copy.NodeParams.parent=map.get(key(copy.NodeParams.parent));else{copy.NodeParams.x+=24;copy.NodeParams.y+=24;}next.nodes.push(copy);}for(const e of d.edges)if(map.has(key(e.source))&&map.has(key(e.target))){const copy=clone(e);copy.id='edge-'+crypto.randomUUID();copy.source=map.get(key(e.source));copy.target=map.get(key(e.target));copy.EdgeParams.waypoints=copy.EdgeParams.waypoints.map(([x,y])=>[x+24,y+24]);next.edges.push(copy);}return validate(next);}
const parentKey=n=>n.NodeParams.parent===null?null:key(n.NodeParams.parent);
function chosenNodes(d,ids){if(!Array.isArray(ids)||!ids.length||new Set(ids.map(key)).size!==ids.length)fail('Choose distinct node identities');const set=new Set(ids.map(key)),ns=d.nodes.filter(n=>set.has(key(n.id)));if(ns.length!==set.size)fail('Unknown selected node');const index=new Map(d.nodes.map(n=>[key(n.id),n]));for(const n of ns){let p=n.NodeParams.parent;while(p!==null){if(set.has(key(p)))fail('Choose a group or its descendants, not both');p=index.get(key(p)).NodeParams.parent;}}return ns;}
export function fitContainers(d,ids=null){if(ids!==null&&chosenNodes(d,ids).some(n=>n.NodeParams.shape!=='group'))fail('Fit containers requires group nodes');const next=clone(d),set=ids===null?null:new Set(chosenNodes(d,ids).map(n=>key(n.id))),groups=next.nodes.filter(n=>n.NodeParams.shape==='group'&&(!set||set.has(key(n.id)))),index=new Map(next.nodes.map(n=>[key(n.id),n]));
 const depth=n=>{let count=0,p=n.NodeParams.parent;while(p!==null){count++;p=index.get(key(p)).NodeParams.parent;}return count;};groups.sort((a,b)=>depth(b)-depth(a));
 for(const group of groups){const ns=next.nodes.filter(n=>parentKey(n)===key(group.id));if(!ns.length)continue;const p=next.LayoutParams,g=group.NodeParams,minX=Math.min(0,...ns.map(n=>n.NodeParams.x-p.padding)),minY=Math.min(0,...ns.map(n=>n.NodeParams.y-p.header-p.padding));g.x+=minX;g.y+=minY;g.width=Math.max(120,...ns.map(n=>n.NodeParams.x+n.NodeParams.width+p.padding-minX));g.height=Math.max(80,...ns.map(n=>n.NodeParams.y+n.NodeParams.height+p.padding-minY));for(const n of ns){n.NodeParams.x-=minX;n.NodeParams.y-=minY;}}
 return validate(next);
}
function estimateLabelSize(text,size,width=220){
 return {width:Math.min(width,text.length*size*.65)+14,height:Math.ceil(Math.max(1,text.length)*size*.65/width)*size*1.4+6};
}
export function labelMeasure(text,size,font,weight=400,width=220){
 if(typeof document==='undefined')return estimateLabelSize(text,size,width);
 const lines=wrapped(text,width,size,font,weight),ctx=document.createElement('canvas').getContext('2d');ctx.font=`${weight} ${size}px ${font}`;return {width:Math.min(width,Math.max(0,...lines.map(line=>ctx.measureText(line).width)))+14,height:lines.length*size*1.4+6};
}
export function fitLabels(d,ids=null,{expandContainers=true}={}){
 d=validate(d);
 const next=clone(d),initial=ids===null?next.nodes:chosenNodes(next,ids),set=new Set(initial.map(n=>key(n.id))),t=theme(next);
 const index=new Map(next.nodes.map(n=>[key(n.id),n])),prior=new Map(d.nodes.map(n=>[key(n.id),n.NodeParams]));
 const children=new Map();
 for(const n of next.nodes){
  const parent=parentKey(n);
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(n);
 }
 const selected=[...initial];
 for(let i=0;i<selected.length;i++){
  for(const child of children.get(key(selected[i].id))??[]){
   const id=key(child.id);
   if(!set.has(id)){set.add(id);selected.push(child);}
  }
 }
 const expanded=new Set(),padding=next.LayoutParams.padding;
 for(const n of selected){
  const g=n.NodeParams;
  if(g.shape==='group')continue;
  const s=n.NodeStyleParams,font=s.font_family||t.font,polygonLabel=rectangularPolygonLabel(n,font);
  const m=polygonLabel?{height:polygonLabel.lines.length*s.font_size*1.4+6}:
   labelMeasure(n.label,s.font_size,font,s.font_weight,diamondSingleLineWidth(n,font)??nodeLabelWidth(g));
  const sections=contentSections(n,t);
  g.height=Math.max(g.height,Math.ceil(sections.length?sections.reduce((sum,v)=>sum+v.height,0):(m.height-6+24)*(g.shape==='diamond'?1.45:1)));
  if(['bpmn-start','bpmn-end','bpmn-timer-catch'].includes(n.NodeContentParams.kind))g.width=g.height=Math.max(g.width,g.height);
  const before=prior.get(key(n.id));
  if(!expandContainers||g.width===before.width&&g.height===before.height)continue;
  // Grow only ancestors that previously contained this child. Keep every local position.
  let child=n;
  while(child.NodeParams.parent!==null){
   const parent=index.get(key(child.NodeParams.parent)),bounds=parent.NodeParams;
   const oldChild=prior.get(key(child.id)),oldParent=prior.get(key(parent.id));
   if(oldChild.x<0||oldChild.y<0||oldChild.x+oldChild.width>oldParent.width||oldChild.y+oldChild.height>oldParent.height)break;
   const childBox=child.NodeParams,right=childBox.x+childBox.width,bottom=childBox.y+childBox.height;
   if(right<=bounds.width&&bottom<=bounds.height)break;
   if(right>bounds.width)bounds.width=right+padding;
   if(bottom>bounds.height)bounds.height=bottom+padding;
   expanded.add(parent);
   child=parent;
  }
 }
 const overlaps=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
 for(const group of expanded){
  for(const peer of children.get(parentKey(group))){
   if(peer===group||!overlaps(group.NodeParams,peer.NodeParams))continue;
   if(!overlaps(prior.get(key(group.id)),prior.get(key(peer.id))))
    fail('Fit labels would overlap '+(group.label||String(group.id))+' with '+(peer.label||String(peer.id))+'. Move or resize a group first.');
  }
 }
 return validate(next);
}

// Place an atomic rectangle inside the current region without moving its obstacles.
export function clearBoxPosition(box,obstacles,{left=-Infinity,top=-Infinity,right=Infinity,bottom=Infinity,gap=0,grid=1}={}){
 const fits=(x,y)=>x>=left&&y>=top&&x+box.width<=right&&y+box.height<=bottom;
 const clear=(x,y)=>fits(x,y)&&obstacles.every(p=>x>=p.x+p.width+gap||x+box.width+gap<=p.x||
  y>=p.y+p.height+gap||y+box.height+gap<=p.y);
 if(clear(box.x,box.y))return {x:box.x,y:box.y};
 const snap=n=>Math.ceil(n/grid)*grid,startX=Math.max(left,box.x),startY=Math.max(top,box.y);
 const lefts=[snap(startX),snap(Number.isFinite(left)?left:box.x)];
 const rows=[...new Set([snap(startY),snap(Number.isFinite(top)?top:box.y),
  ...obstacles.map(p=>snap(p.y+p.height+gap))])].filter(y=>y>=top).sort((a,b)=>a-b);
 const columns=[...obstacles].sort((a,b)=>a.x-b.x);
 for(const y of rows){
  if(y+box.height>bottom)break;
  for(const firstX of new Set(lefts)){
   let x=firstX;
   for(const p of columns){
    if(y>=p.y+p.height+gap||y+box.height+gap<=p.y||x>=p.x+p.width+gap)continue;
    if(x+box.width+gap<=p.x)break;
    x=snap(p.x+p.width+gap);
   }
   if(clear(x,y))return {x,y};
  }
 }
 return null;
}
export function confineLayoutSelection(document,selected,fixed){
 const parent=selected[0].NodeParams.parent;
 const chosen=new Set(selected.map(n=>key(n.id)));
 const obstacles=document.nodes.filter(n=>n.NodeParams.parent===parent&&(!chosen.has(key(n.id))||fixed.has(key(n.id))))
  .map(n=>n.NodeParams);
 const p=document.LayoutParams,container=parent===null?null:document.nodes.find(n=>same(n.id,parent)).NodeParams;
 const bounds=container?{left:p.padding,top:p.header+p.padding,right:container.width-p.padding,bottom:container.height-p.padding}:{};
 Object.assign(bounds,{gap:p.gap,grid:p.snap?p.grid:1});
 const movable=selected.filter(n=>!fixed.has(key(n.id)));
 const place=(box,items)=>{
  const at=clearBoxPosition(box,obstacles,bounds);
  if(!at)fail('Selected layout does not fit without moving fixed or unselected shapes; choose a larger region');
  const dx=at.x-box.x,dy=at.y-box.y;
  if(dx||dy)for(const n of items){
   n.NodeParams.x+=dx;n.NodeParams.y+=dy;
  }
 };
 if(!movable.length)return;
 if(!fixed.size){
  const x=Math.min(...movable.map(n=>n.NodeParams.x)),y=Math.min(...movable.map(n=>n.NodeParams.y));
  const width=Math.max(...movable.map(n=>n.NodeParams.x+n.NodeParams.width))-x;
  const height=Math.max(...movable.map(n=>n.NodeParams.y+n.NodeParams.height))-y;
  place({x,y,width,height},movable);
 }else for(const n of movable){
  place(n.NodeParams,[n]);obstacles.push(n.NodeParams);
 }
}
export function arrange(d,ids=null,fixed=[],scopeDirections=null){if(!Array.isArray(fixed))fail("Fixed layout identities must be an array");const anchors=fixed.length?chosenNodes(d,fixed):[],anchorParent=anchors.length?parentKey(anchors[0]):null;if(anchors.some(n=>parentKey(n)!==anchorParent))fail("Fixed layout nodes must be siblings");if(anchors.length&&ids===null)ids=d.nodes.filter(n=>parentKey(n)===anchorParent).map(n=>n.id);if(anchors.some(n=>!ids.some(id=>same(id,n.id))))fail("Fixed nodes must belong to layout selection");const retainedGrid=ownedDocuments.has(d)&&ids!==null&&d.LayoutParams.algorithm==='grid',selectedKeys=retainedGrid?new Set(chosenNodes(d,ids).map(n=>key(n.id))):null;let next=retainedGrid?{...d,nodes:d.nodes.map(n=>selectedKeys.has(key(n.id))?{...n,NodeParams:{...n.NodeParams}}:n)}:clone(d);const p=d.LayoutParams,index=new Map(next.nodes.map(n=>[key(n.id),n])),edgeIndex=new Map(next.edges.map(e=>[key(e.id),e]));
 function siblings(nodes,parent,partial){if(!nodes.length)return;const direction=scopeDirections?.get(parent)??p.direction,origin=partial?{x:Math.min(...nodes.map(n=>n.NodeParams.x)),y:Math.min(...nodes.map(n=>n.NodeParams.y))}:{x:parent===null?0:p.padding,y:parent===null?0:p.padding+p.header};
  if(p.algorithm==='grid'){const widths=Array.from({length:Math.min(p.columns,nodes.length)},(_,c)=>Math.max(...nodes.filter((_,i)=>i%p.columns===c).map(n=>n.NodeParams.width))),heights=Array.from({length:Math.ceil(nodes.length/p.columns)},(_,r)=>Math.max(...nodes.slice(r*p.columns,(r+1)*p.columns).map(n=>n.NodeParams.height)));nodes.forEach((n,i)=>Object.assign(n.NodeParams,{x:origin.x+widths.slice(0,i%p.columns).reduce((a,b)=>a+b+p.gap,0),y:origin.y+heights.slice(0,Math.floor(i/p.columns)).reduce((a,b)=>a+b+p.rank_gap,0)}));}
  else{const graph=new dagre.graphlib.Graph({multigraph:true});graph.setGraph({rankdir:direction,nodesep:p.gap,ranksep:p.rank_gap,edgesep:Math.min(p.gap,24),ranker:'network-simplex'});graph.setDefaultEdgeLabel(()=>({}));for(const n of nodes)graph.setNode(key(n.id),{width:n.NodeParams.width,height:n.NodeParams.height});
   const project=id=>{let n=index.get(key(id));while(n&&parentKey(n)!==parent)n=n.NodeParams.parent===null?null:index.get(key(n.NodeParams.parent));return n&&key(n.id);};
   for(const e of next.edges){const a=project(e.source),b=project(e.target);if(a!==b&&graph.hasNode(a)&&graph.hasNode(b))graph.setEdge(a,b,{weight:1,...(e.label?{...labelMeasure(e.label,e.EdgeStyleParams.font_size,e.EdgeStyleParams.font_family||theme(next).font),labelpos:'c'}:{})},key(e.id));}dagre.layout(graph);for(const n of nodes){const at=graph.node(key(n.id));Object.assign(n.NodeParams,{x:at.x-n.NodeParams.width/2+origin.x,y:at.y-n.NodeParams.height/2+origin.y});}
   if(partial)return;
   const world=positions(next),routing=next.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(next):null,parentAt=parent===null?{x:0,y:0}:world.get(parent);
   for(const descriptor of graph.edges()){const at=graph.edge(descriptor),e=edgeIndex.get(descriptor.name);if(!e?.label||!Number.isFinite(at.x)||!Number.isFinite(at.y))continue;const from=index.get(key(e.source)),to=index.get(key(e.target)),a=port(from,world.get(key(from.id)),e.EdgeParams.source_port,'source',direction),b=port(to,world.get(key(to.id)),e.EdgeParams.target_port,'target',direction),[,x,y]=edgePath(e,a,b,same(from.id,to.id),routing);e.EdgeParams.label_offset_x=at.x+origin.x+parentAt.x-x;e.EdgeParams.label_offset_y=at.y+origin.y+parentAt.y-y;}
  }
 }
 if(ids!==null){const nodes=chosenNodes(next,ids),parent=parentKey(nodes[0]);if(nodes.some(n=>parentKey(n)!==parent))fail('Arrange selection requires sibling nodes; choose a whole group or one parent');const before=new Map(nodes.map(n=>[key(n.id),clone(n.NodeParams)]));siblings(nodes,parent,true);
  if(anchors.length){const fixedKeys=new Set(anchors.map(n=>key(n.id))),first=nodes.find(n=>fixedKeys.has(key(n.id))),old=before.get(key(first.id)),dx=old.x-first.NodeParams.x,dy=old.y-first.NodeParams.y;for(const n of nodes){n.NodeParams.x+=dx;n.NodeParams.y+=dy;if(fixedKeys.has(key(n.id)))Object.assign(n.NodeParams,before.get(key(n.id)));}
  }
  confineLayoutSelection(next,nodes,new Set(anchors.map(n=>key(n.id))));
  // The selected layout keeps authored offsets and carries rigid internal routes.
  next=carryMovedGroupRoutes(d,{...next,edges:d.edges},nodes.filter(n=>n.NodeParams.shape==='group').map(n=>n.id));
 }
 else{const parents=[...next.nodes.filter(n=>n.NodeParams.shape==='group')];const depth=n=>{let i=0;while(n.NodeParams.parent!==null){i++;n=index.get(key(n.NodeParams.parent));}return i;};parents.sort((a,b)=>depth(b)-depth(a));for(const g of parents){siblings(next.nodes.filter(n=>parentKey(n)===key(g.id)),key(g.id),false);if(p.fit_groups){next=fitContainers(next,[g.id]);for(const n of next.nodes)index.set(key(n.id),n);for(const e of next.edges)edgeIndex.set(key(e.id),e);}}siblings(next.nodes.filter(n=>parentKey(n)===null),null,false);}
 return validate(next);
}
export function sectionOwner(index,ids){
 const owners=new Map(ids.map(id=>[id,id]));
 function owner(id){
  if(owners.has(id))return owners.get(id);
  const parent=index.get(id).NodeParams.parent;
  const value=parent===null?null:owner(parent);
  owners.set(id,value);
  return value;
 }
 return owner;
}

export function translateWaypoints(edge,dx,dy){
 return {...edge,EdgeParams:{...edge.EdgeParams,
  waypoints:edge.EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y])}};
}

export function carryMovedGroupRoutes(before,after,groups){
 if(!groups.length||before.edges!==after.edges||!before.edges.some(edge=>edge.EdgeParams.waypoints.length))return after;
 const priorNodes=new Map(before.nodes.map(node=>[node.id,node]));
 const owner=sectionOwner(priorNodes,groups);
 const internal=before.edges.filter(edge=>edge.EdgeParams.waypoints.length&&owner(edge.source)!==null&&
  owner(edge.source)===owner(edge.target));
 if(!internal.length)return after;
 const old=positions(before),next=positions(after),deltas=new Map(groups.map(id=>{
  const k=key(id),a=old.get(k),b=next.get(k);
  return [id,[b.x-a.x,b.y-a.y]];
 }));
 let currentNodes;
 const follows=(id,group,dx,dy)=>{
  const k=key(id),prior=old.get(k),current=next.get(k);
  if(current.x===prior.x+dx&&current.y===prior.y+dy)return true;
  // Local positions can prove rigidity when world-coordinate sums round differently.
  currentNodes??=new Map(after.nodes.map(node=>[node.id,node]));
  while(id!==group){
   const a=priorNodes.get(id)?.NodeParams,b=currentNodes.get(id)?.NodeParams;
   if(!a||!b||a.parent===null||a.parent!==b.parent||!Object.is(a.x,b.x)||!Object.is(a.y,b.y))return false;
   id=a.parent;
  }
  return true;
 };
 const shifted=new Map();
 for(const edge of internal){
  const group=owner(edge.source),[dx,dy]=deltas.get(group);
  if((dx||dy)&&follows(edge.source,group,dx,dy)&&follows(edge.target,group,dx,dy))
   shifted.set(edge,translateWaypoints(edge,dx,dy));
 }
 return shifted.size?{...after,edges:after.edges.map(edge=>shifted.get(edge)??edge)}:after;
}

export function align(document,ids,mode){
 if(!['left','right','top','bottom','center-x','center-y','distribute-x','distribute-y'].includes(mode))
  fail('Unknown alignment mode');
 const next={...document,nodes:clone(document.nodes)},selected=chosenNodes(next,ids),world=positions(next);
 if(selected.length<2)fail('Select at least two nodes');
 const axis=['left','right','center-x','distribute-x'].includes(mode)?'x':'y',size=axis==='x'?'width':'height';
 const index=new Map(next.nodes.map(node=>[node.id,node])),at=node=>world.get(key(node.id))[axis];
 const ordered=selected.sort((a,b)=>at(a)-at(b)),start=at(ordered[0]);
 const end=Math.max(...ordered.map(node=>at(node)+node.NodeParams[size]));
 function place(node,worldPosition){
  const g=node.NodeParams;
  if(g.parent===null){if(g[axis]!==worldPosition)g[axis]=worldPosition;return;}
  const local=worldPosition-world.get(key(g.parent))[axis],parent=index.get(g.parent).NodeParams;
  const low=axis==='x'?0:document.LayoutParams.header,high=parent[size]-g[size];
  if(g[axis]>=low&&g[axis]<=high&&(local<low||local>high))
   fail('Alignment would move a node outside its group. Choose a different alignment or move the group.');
  if(g[axis]!==local)g[axis]=local;
 }
 if(mode.startsWith('distribute')){
  if(ordered.length<3)fail('Distribution requires three nodes');
  const gap=(end-start-ordered.reduce((total,node)=>total+node.NodeParams[size],0))/(ordered.length-1);
  if(gap<0)fail('Not enough room for equal gaps. Move endpoints apart or Arrange.');
  let cursor=start;
  for(const node of ordered){place(node,cursor);cursor+=node.NodeParams[size]+gap;}
 }else{
  for(const node of ordered){
   const extent=node.NodeParams[size];
   const position=mode==='right'||mode==='bottom'?end-extent:mode.startsWith('center')?(start+end-extent)/2:start;
   place(node,position);
  }
 }
 const groups=selected.filter(node=>node.NodeParams.shape==='group').map(node=>node.id);
 return validate(carryMovedGroupRoutes(document,next,groups));
}
export function copyFragment(d,ids,title=null){
 if(title!==null&&(typeof title!=='string'||!title.trim()||title.length>120))fail('Component title must contain 1 to 120 characters');
 if(!Array.isArray(ids)||!ids.length)fail('Select nodes to copy');
 const index=new Map(),children=new Map();
 for(const n of d.nodes){
  const id=key(n.id),parent=n.NodeParams.parent;
  index.set(id,n);
  if(parent===null)continue;
  const group=key(parent);
  if(!children.has(group))children.set(group,[]);
  children.get(group).push(id);
 }
 const selected=new Set(ids.map(key));
 if([...selected].some(id=>!index.has(id)))fail('Select nodes to copy');
 const queue=[...selected];
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])||[]){
  if(!selected.has(child)){selected.add(child);queue.push(child);}
 }
 const fragment=clone({...d,
  nodes:d.nodes.filter(n=>selected.has(key(n.id))),
  edges:d.edges.filter(e=>selected.has(key(e.source))&&selected.has(key(e.target)))});
 if(title!==null)fragment.title=title.trim();
 let world;
 for(const n of fragment.nodes)if(n.NodeParams.parent!==null&&!selected.has(key(n.NodeParams.parent))){
  world??=positions(d);
  const p=world.get(key(n.id));
  Object.assign(n.NodeParams,{parent:null,x:p.x,y:p.y});
 }
 return validate(fragment);
}

export function pasteFragment(d,fragment,point=null){
 const native=validate(clone(fragment));
 const roots=native.nodes.filter(n=>n.NodeParams.parent===null);
 if(!roots.length)fail('Clipboard has no nodes');
 // Only the browser store certifies frozen snapshots. Mutable host callers
 // still get detached results, and the fragment is always detached.
 const next=ownedDocuments.has(d)?{...d,nodes:[...d.nodes],edges:[...d.edges]}:clone(d);
 const map=new Map(native.nodes.map(n=>[key(n.id),'node-'+crypto.randomUUID()]));
 const dx=point?point.x-Math.min(...roots.map(n=>n.NodeParams.x)):32;
 const dy=point?point.y-Math.min(...roots.map(n=>n.NodeParams.y)):32;
 for(const n of native.nodes){
  n.id=map.get(key(n.id));
  if(n.NodeParams.parent!==null)n.NodeParams.parent=map.get(key(n.NodeParams.parent));
  else{if(dx)n.NodeParams.x+=dx;if(dy)n.NodeParams.y+=dy;}
  next.nodes.push(n);
 }
 for(const e of native.edges){
  e.id='edge-'+crypto.randomUUID();
  e.source=map.get(key(e.source));
  e.target=map.get(key(e.target));
  e.EdgeParams.waypoints=e.EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y]);
  next.edges.push(e);
 }
 return {document:validate(next),ids:roots.map(n=>n.id)};
}
// Merge only explicitly staged fields; validate the complete transaction once.
export function editSelection(d,ids,kind,patch){
 if(!['node','edge'].includes(kind)||!Array.isArray(ids)||!ids.length||new Set(ids.map(key)).size!==ids.length)fail('Choose distinct selection identities');
 const allowed=kind==='node'?['NodeParams','NodeStyleParams','ImageParams','NodeContentParams']:['EdgeParams','EdgeStyleParams'];
 if(!patch||Array.isArray(patch)||!Object.keys(patch).length)fail('Choose fields to apply');
 for(const [name,fields]of Object.entries(patch)){if(!allowed.includes(name)||!fields||Array.isArray(fields)||!Object.keys(fields).length||Object.keys(fields).some(k=>!Object.hasOwn(schema.params[name],k)))fail('Unsupported selection property');}
 const set=new Set(ids.map(key)),style=kind==='node'?'NodeStyleParams':'EdgeStyleParams',collection=kind+'s';
 if(ownedDocuments.has(d)&&Object.keys(patch).length===1&&Object.hasOwn(patch,style)){
  data(patch);
  const changes=[];
  for(let index=0;index<d[collection].length;index++){
   const item=d[collection][index];
   if(set.has(key(item.id)))changes.push([index,{[style]:{...item[style],...patch[style]}}]);
  }
  if(changes.length!==set.size)fail('Unknown selection identity');
  return updateOwnedPresentation(d,collection,changes);
 }
 const next=clone(d);let count=0;
 for(const item of next[kind+'s'])if(set.has(key(item.id))){count++;for(const [name,fields]of Object.entries(patch))Object.assign(item[name],clone(fields));}
 if(count!==set.size)fail('Unknown selection identity');return validate(next);
}
// Conservative straight segments of native orthogonal routes. Rounded bends
// retain their corridor. Curves require visual inspection.
export function captionRouteObstacles(d,{world=positions(d),index=null,context=null,limit=500,segmentLimit=10000}={}){
 index??=new Map(d.nodes.map(node=>[key(node.id),node]));
 const eligible=d.edges.filter(edge=>edge.EdgeParams.routing==='orthogonal');
 const boxes=[],markers=[];let assessed=0;
 if(eligible.length)context??=routeContext(d);
 for(const edge of eligible.slice(0,limit)){
  const source=index.get(key(edge.source)),target=index.get(key(edge.target));
  const route=edgePath(edge,...edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),d.LayoutParams),same(source.id,target.id),context)[3];
  if(!route?.points)continue;
  if(boxes.length+route.points.length-1>segmentLimit)break;
  const pad=Math.max(1,edge.EdgeStyleParams.width/2)+2;
  const {direction,arrowhead,arrow_size}=edge.EdgeParams;
  if(direction!=='undirected'&&arrowhead!=='none'){
   const extent=arrow_size*edge.EdgeStyleParams.width+2;
   const addTip=(tip,previous)=>{
    const dx=tip.x-previous.x,dy=tip.y-previous.y,length=Math.hypot(dx,dy);
    if(!length)return;
    const x=tip.x-extent*dx/length,y=tip.y-extent*dy/length;
    const rx=Math.abs(dy/length)*extent/2,ry=Math.abs(dx/length)*extent/2;
    markers.push({id:edge.id,x:Math.min(x,tip.x)-rx,y:Math.min(y,tip.y)-ry,
     width:Math.abs(x-tip.x)+2*rx,height:Math.abs(y-tip.y)+2*ry});
   };
   const pts=route.points;
   if(pts.length>=2){
    addTip(pts.at(-1),pts.at(-2));
    if(direction==='bidirectional')addTip(pts[0],pts[1]);
   }
  }
  for(let i=1;i<route.points.length;i++){
   const a=route.points[i-1],b=route.points[i];
   if(a.x!==b.x&&a.y!==b.y)continue;
   boxes.push({owner:key(edge.id),id:edge.id,x:Math.min(a.x,b.x)-pad,y:Math.min(a.y,b.y)-pad,width:Math.abs(a.x-b.x)+2*pad,height:Math.abs(a.y-b.y)+2*pad});
  }
  assessed++;
 }
 return {boxes,markers,assessed,count:eligible.length,complete:assessed===eligible.length};
}
// Shortest separation between a caption rectangle and its own orthogonal wire.
export function routeCaptionGap(box,points){
 let gap=Infinity;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  const dx=Math.max(0,Math.min(a.x,b.x)-box.x-box.width,box.x-Math.max(a.x,b.x));
  const dy=Math.max(0,Math.min(a.y,b.y)-box.y-box.height,box.y-Math.max(a.y,b.y));
  gap=Math.min(gap,Math.hypot(dx,dy));
  if(gap===0)break;
 }
 return gap;
}

// For a clear publication proposal, look for a better assignment of labels to
// their own wires. A neighboring label may slide along its own wire to make
// room. Pin all unselected captions and keep the native document as fallback.
export const captionAssociationLimit=48;
const captionWireMargin=1;

function coordinateRouteCaptions(labels,nearby,routeBoxes,gap,frame,repairConflicts){
 if(labels.length>captionAssociationLimit)return 0;
 const boxes=labels.map(label=>label.box);
 // Wire obstacles already include the stroke width and a two-unit margin.
 // Keep the larger caption/node spacing without counting it again on wires.
 const spacing=o=>routeBoxes.has(o)?captionWireMargin:gap;
 const overlaps=(a,b,clearance=gap)=>a.x<b.x+b.width+clearance&&a.x+a.width+clearance>b.x&&a.y<b.y+b.height+clearance&&a.y+a.height+clearance>b.y;
 const inside=(p,b)=>!b||(p.x>=b.left&&p.y>=b.top&&p.x+p.width<=b.right&&p.y+p.height<=b.bottom);
 const originalDistance=labels.map(({box,points})=>routeCaptionGap(box,points));
 const hasConflict=i=>{
  const box=boxes[i];
  return repairConflicts&&(nearby(box,labels[i].owner).some(p=>overlaps(box,p,spacing(p)))||
    boxes.some((other,j)=>j!==i&&overlaps(box,other)));
 };
 if(!originalDistance.some((d,i)=>d>labels[i].box.height/2||hasConflict(i)))return 0;
 const budget=24000;
 let work=0;
 const options=labels.map(()=>null);
 function positionsFor(i){
  if(options[i])return options[i];
  const {box,points,owner,bounds}=labels[i],seen=new Map();
  const cx=box.x+box.width/2,cy=box.y+box.height/2;
  const maxGap=Math.max(originalDistance[i],Math.min(gap,box.height/3));
  for(let k=1;k<points.length;k++){
   const a=points[k-1],b=points[k],horizontal=a.y===b.y;
   if(!horizontal&&a.x!==b.x)continue;
   const u=horizontal?a.x:a.y,v=horizontal?b.x:b.y;
   if(u===v)continue;
   const along=horizontal?box.width/2:box.height/2,across=horizontal?box.height/2:box.width/2;
   // A caption plate can meet the end of a segment at its side. Sample
   // obstacle boundaries in both axes between the wire and its allowed gap.
   const slack=Math.min(maxGap,box.height);
   const lo=Math.min(u,v)-along-slack,hi=Math.max(u,v)+along+slack,line=horizontal?a.y:a.x;
   const excursion=across+slack,crossStart=line-excursion,crossEnd=line+excursion;
   const sweep=horizontal
    ?{x:lo-along,y:crossStart-across,width:hi-lo+2*along,height:crossEnd-crossStart+2*across}
    :{x:crossStart-across,y:lo-along,width:crossEnd-crossStart+2*across,height:hi-lo+2*along};
   const fixedSweep=nearby(sweep,owner).filter(p=>overlaps(p,sweep,spacing(p)));
   const peers=boxes.filter((other,j)=>j!==i&&overlaps(other,sweep));
   const cross=new Set([line,crossStart,crossEnd,Math.max(crossStart,Math.min(crossEnd,horizontal?cy:cx))]);
   for(const p of [...fixedSweep,...peers]){
    const start=horizontal?p.y:p.x,end=start+(horizontal?p.height:p.width),margin=spacing(p);
    for(const point of [start-margin-across,end+margin+across])if(point>=crossStart&&point<=crossEnd)cross.add(point);
   }
   for(const area of [bounds,frame]){
    if(!area)continue;
    for(const point of [(horizontal?area.top:area.left)+across,(horizontal?area.bottom:area.right)-across])
     if(point>=crossStart&&point<=crossEnd)cross.add(point);
   }
   for(const center of [...cross].sort((a,b)=>Math.abs(a-line)-Math.abs(b-line))){
    if(++work>budget)break;
    const band=horizontal
     ?{x:lo-along,y:center-across,width:hi-lo+2*along,height:2*across}
     :{x:center-across,y:lo-along,width:2*across,height:hi-lo+2*along};
    const fixed=fixedSweep.filter(p=>overlaps(p,band,spacing(p)));
    const at=new Set([lo,hi,(lo+hi)/2,Math.max(lo,Math.min(hi,horizontal?cx:cy))]);
    // Obstacle boundaries delimit the continuous clear intervals on this rail.
    // Include neighboring caption boundaries to permit packing two labels into
    // the same corridor without requiring either one to acquire a larger gap.
    for(const p of [...fixed,...peers.filter(other=>overlaps(other,band))]){
     const start=horizontal?p.x:p.y,end=start+(horizontal?p.width:p.height),margin=spacing(p);
     for(const point of [start-margin-along,end+margin+along])if(point>=lo&&point<=hi)at.add(point);
    }
    for(const area of [bounds,frame]){
     if(!area)continue;
     for(const point of [(horizontal?area.left:area.top)+along,(horizontal?area.right:area.bottom)-along])
      if(point>=lo&&point<=hi)at.add(point);
    }
    for(const c of at){
     if(++work>budget)break;
     const x=(horizontal?c:center)-box.width/2,y=(horizontal?center:c)-box.height/2;
     const p={x,y,width:box.width,height:box.height};
     if(!inside(p,bounds)||!inside(p,frame)||fixed.some(o=>overlaps(p,o,spacing(o))))continue;
     const distance=routeCaptionGap(p,points);
     if(distance>maxGap+1e-8)continue;
     const location=x+'|'+y;
     if(seen.has(location))continue;
     seen.set(location,{...p,distance,move:Math.hypot(x-box.x,y-box.y)});
    }
    if(work>budget)break;
   }
   if(work>budget)break;
  }
  // A wire can touch the edge of a plate. When plate gaps are equal, place
  // the label center closer to its own wire before minimizing movement.
  const candidates=[...seen.values()];
  for(const p of candidates){
   p.centerGap=routeCaptionGap({x:p.x+p.width/2,y:p.y+p.height/2,width:0,height:0},points);
  }
  return options[i]=candidates.sort((a,b)=>a.distance-b.distance||a.centerGap-b.centerGap||a.move-b.move);
 }
 function assign(i,candidate,changes,depth){
  if(++work>budget||changes.size>=4)return null;
  let trial=new Map(changes).set(i,candidate);
  for(let j=0;j<labels.length;j++){
   if(i===j||!overlaps(candidate,trial.get(j)??boxes[j]))continue;
   if(trial.has(j)||depth===2)return null;
   let moved=null;
   const currentGap=routeCaptionGap(boxes[j],labels[j].points);
   const maxGap=Math.max(currentGap,Math.min(gap,boxes[j].height/3));
   for(const alternate of positionsFor(j)){
    if(alternate.distance>maxGap+1e-8||overlaps(alternate,candidate))continue;
    moved=assign(j,alternate,trial,depth+1);
    if(moved||work>budget)break;
   }
   if(!moved)return null;
   trial=moved;
  }
  return trial;
 }
 const order=labels.map((_,i)=>i).sort((a,b)=>originalDistance[b]-originalDistance[a]);
 for(const i of order){
  const current=routeCaptionGap(boxes[i],labels[i].points);
  const conflict=hasConflict(i);
  if(!conflict&&current<=boxes[i].height/2)continue;
  for(const p of positionsFor(i)){
   if(work>budget||!conflict&&p.distance>=current-4)break;
   const changes=assign(i,p,new Map(),0);
   if(!changes)continue;
   for(const [j,b] of changes)boxes[j]=b;
   break;
  }
 }
 let moved=0;
 boxes.forEach((b,i)=>{
  const {edge,box}=labels[i];
  if(b.x===box.x&&b.y===box.y)return;
  edge.EdgeParams.label_offset_x+=b.x-box.x;edge.EdgeParams.label_offset_y+=b.y-box.y;moved++;
 });
 return moved;
}

export function separateCaptions(d,ids=null,{footprints=null,automatic=false,attachToRoute=false,routeFrame=null,reassociate=false,closeWireSpacing=false,fixedLabels=[],repairConflicts=false}={}){
 if(ids!==null&&(!Array.isArray(ids)||!ids.length||new Set(ids.map(key)).size!==ids.length||ids.some(id=>!d.edges.some(e=>same(e.id,id)))))fail('Choose distinct connection identities');
 const next=clone(d),selected=ids===null?null:new Set(ids.map(key)),world=positions(next),index=new Map(next.nodes.map(n=>[key(n.id),n])),t=theme(next),gap=automatic?4:8,buckets=new Map(),broad=[];
 const cells=b=>{const out=[],left=Math.floor((b.x-8)/128),right=Math.floor((b.x+b.width+8)/128),top=Math.floor((b.y-8)/128),bottom=Math.floor((b.y+b.height+8)/128);if((right-left+1)*(bottom-top+1)>4096)return null;for(let x=left;x<=right;x++)for(let y=top;y<=bottom;y++)out.push(x+':'+y);return out;},add=b=>{const tiles=cells(b);if(!tiles){broad.push(b);return;}for(const k of tiles){if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(b);}};
 for(const n of next.nodes){const g=n.NodeParams,at=world.get(key(n.id));add({x:at.x,y:at.y,width:g.width,height:g.shape==='group'?Math.min(g.height,next.LayoutParams.header):g.height});}
 for(const label of fixedLabels)add(label);
 const routing=next.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(next):null;const geometry=e=>{const from=index.get(key(e.source)),to=index.get(key(e.target)),[,x,y,route]=edgePath(e,...edgePorts(e,from,world.get(key(from.id)),to,world.get(key(to.id)),next.LayoutParams),same(from.id,to.id),routing),m=footprints?.get(key(e.id))??(automatic?estimateLabelSize(e.label,e.EdgeStyleParams.font_size):labelMeasure(e.label,e.EdgeStyleParams.font_size,e.EdgeStyleParams.font_family||t.font));return{x,y,...m,points:route?.points};};
 const routeObstacles=next.edges.some(e=>e.label&&(!selected||selected.has(key(e.id))))?captionRouteObstacles(next,{world,index,context:routing}):{boxes:[],complete:true};
 const routeBoxes=closeWireSpacing||routeFrame||reassociate?new Set(routeObstacles.boxes):null;
 for(const obstacle of routeObstacles.boxes)add(obstacle);
 const box=(g,x,y)=>({x:x-g.width/2,y:y-g.height/2,width:g.width,height:g.height}),nearby=(b,owner)=>{const tiles=cells(b);return [...new Set([...broad,...(tiles?tiles.flatMap(k=>buckets.get(k)||[]):[...buckets.values()].flat())])].filter(o=>o.owner!==owner);};
 const hits=(b,owner)=>nearby(b,owner).some(o=>{
  const margin=closeWireSpacing&&routeBoxes.has(o)?captionWireMargin-1e-8:gap;
  return b.x<o.x+o.width+margin&&b.x+b.width+margin>o.x&&b.y<o.y+o.height+margin&&b.y+b.height+margin>o.y;
 });
 for(const e of next.edges)if(e.label&&(attachToRoute||selected&&!selected.has(key(e.id)))){
  const g=geometry(e);add({...box(g,g.x+e.EdgeParams.label_offset_x,g.y+e.EdgeParams.label_offset_y),owner:key(e.id)});
 }
 const region=e=>{const ancestors=new Set();let n=index.get(key(e.source));while(n.NodeParams.parent!==null){ancestors.add(key(n.NodeParams.parent));n=index.get(key(n.NodeParams.parent));}n=index.get(key(e.target));while(n.NodeParams.parent!==null){n=index.get(key(n.NodeParams.parent));if(ancestors.has(key(n.id))){const a=world.get(key(n.id)),g=n.NodeParams,ends=[index.get(key(e.source)),index.get(key(e.target))];if(ends.every(v=>{const p=world.get(key(v.id));return p.x>=a.x&&p.x+v.NodeParams.width<=a.x+g.width&&p.y>=a.y&&p.y+v.NodeParams.height<=a.y+g.height;}))return {left:a.x+gap,right:a.x+g.width-gap,top:a.y+next.LayoutParams.header+gap,bottom:a.y+g.height-gap};return null;}}return null;};
 const scene={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
 if(routeFrame||reassociate){
  const labels=[];
  for(const e of next.edges)if(e.label&&(!selected||selected.has(key(e.id)))){
   const g=geometry(e);
   if(!g.points||e.EdgeParams.routing!=='orthogonal')return {document:next,moved:0,remaining:0,routeReviewComplete:false};
   labels.push({edge:e,owner:key(e.id),box:box(g,g.x+e.EdgeParams.label_offset_x,g.y+e.EdgeParams.label_offset_y),points:g.points,bounds:region(e)});
  }
  const moved=routeObstacles.complete?coordinateRouteCaptions(labels,nearby,routeBoxes,gap,routeFrame,repairConflicts):0;
  return {document:validate(next),moved,remaining:0,routeReviewComplete:routeObstacles.complete};
 }
 for(const node of next.nodes){const at=world.get(key(node.id)),p=node.NodeParams;scene.left=Math.min(scene.left,at.x);scene.top=Math.min(scene.top,at.y);scene.right=Math.max(scene.right,at.x+p.width);scene.bottom=Math.max(scene.bottom,at.y+p.height);}
 let moved=0,remaining=0;
 for(const e of next.edges){if(!e.label||(selected&&!selected.has(key(e.id))))continue;const g=geometry(e),x=g.x+e.EdgeParams.label_offset_x,y=g.y+e.EdgeParams.label_offset_y;let chosen=box(g,x,y);const bounds=region(e),fits=b=>!bounds||(b.x>=bounds.left&&b.x+b.width<=bounds.right&&b.y>=bounds.top&&b.y+b.height<=bounds.bottom);
  const owner=key(e.id);
  const oldGap=attachToRoute&&routeObstacles.complete&&g.points&&e.EdgeParams.routing==='orthogonal'?routeCaptionGap(chosen,g.points):0;
  const detached=oldGap>g.height/2;
  if(detached||hits(chosen,owner)){
   const place=(ox,oy)=>{
    const candidate=box(g,x+ox,y+oy);
    if(!fits(candidate)||hits(candidate,owner))return false;
    e.EdgeParams.label_offset_x+=ox;e.EdgeParams.label_offset_y+=oy;
    chosen=candidate;moved++;
    return true;
   };
   let found=false;
   const sx=g.width/2+12,sy=g.height+12;
   if(automatic){
    // A default caption should stay near the route that owns it.
    const radius=Math.max(g.width/2,g.height+2*gap);
    const left=Math.max(bounds?.left??-Infinity,chosen.x-radius),top=Math.max(bounds?.top??-Infinity,chosen.y-radius);
    const right=Math.min(bounds?.right??Infinity,chosen.x+g.width+radius),bottom=Math.min(bounds?.bottom??Infinity,chosen.y+g.height+radius);
    const at=clearBoxPosition(chosen,nearby({x:left,y:top,width:right-left,height:bottom-top},owner),{left,top,right,bottom,gap});
    found=at?place(at.x-chosen.x,at.y-chosen.y):false;
   }else{
    // Try the nearest obstacle boundaries first. Coarse rings can jump a
    // caption an entire label width when only a few pixels would clear it.
    const radius=Math.max(200,g.width*2,g.height*3);
    const obstacles=nearby({x:chosen.x-radius,y:chosen.y-radius,width:g.width+2*radius,height:g.height+2*radius},owner)
     .sort((a,b)=>Math.hypot(a.x-chosen.x,a.y-chosen.y)-Math.hypot(b.x-chosen.x,b.y-chosen.y)).slice(0,32);
    const xs=[chosen.x,...obstacles.flatMap(o=>[o.x-g.width-gap,o.x+o.width+gap])];
    const ys=[chosen.y,...obstacles.flatMap(o=>[o.y-g.height-gap,o.y+o.height+gap])];
    if(detached){xs.push(g.x-g.width/2);ys.push(g.y-g.height/2);}
    const candidates=[];
    for(const cx of new Set(xs))for(const cy of new Set(ys)){
     const dx=cx-chosen.x,dy=cy-chosen.y;
     if(Math.abs(dx)<=radius&&Math.abs(dy)<=radius)candidates.push([dx,dy]);
    }
    // When the original anchor is inside the scene, prefer available internal
    // space before sending its caption above or beyond the authored diagram.
    const interior=!bounds&&x>=scene.left&&x<=scene.right&&y>=scene.top&&y<=scene.bottom;
    const outside=([dx,dy])=>interior&&(chosen.x+dx<scene.left||chosen.y+dy<scene.top||chosen.x+dx+g.width>scene.right||chosen.y+dy+g.height>scene.bottom)?1:0;
    if(detached){
     const ranked=[];
     for(const [dx,dy] of candidates){
      const b=box(g,x+dx,y+dy);
      if(!fits(b))continue;
      const distance=routeCaptionGap(b,g.points);
      if(distance<oldGap-4)ranked.push({dx,dy,distance,move:Math.hypot(dx,dy)});
     }
     ranked.sort((a,b)=>a.distance-b.distance||a.move-b.move);
     found=ranked.some(({dx,dy})=>place(dx,dy));
    }else{
     candidates.sort((a,b)=>outside(a)-outside(b)||Math.hypot(...a)-Math.hypot(...b)||Math.abs(a[0])-Math.abs(b[0])||a[1]-b[1]||a[0]-b[0]);
     found=candidates.some(([ox,oy])=>place(ox,oy));
    }
    for(let ring=1;ring<=12&&!found&&!detached;ring++){
     const dx=ring*sx,dy=ring*sy;
     found=[[0,-dy],[0,dy],[-dx,0],[dx,0],[-dx,-dy],[dx,-dy],[-dx,dy],[dx,dy]].some(([ox,oy])=>place(ox,oy));
    }
   }
   if(!found&&(!detached||hits(chosen,owner)))remaining++;
  }
  add(chosen);
 }
 return{document:validate(next),moved,remaining,routeReviewComplete:routeObstacles.complete};
}
export const defaultSides=direction=>({LR:['right','left'],RL:['left','right'],TB:['bottom','top'],BT:['top','bottom']}[direction]);
export function theme(d){const p=d.ThemeParams,ink=p.mode==='ink',preset=schema.visualThemes[p.mode]||{};return {accent:p.accent||preset.accent||(ink?'#67d9dc':'#087f8c'),background:p.background||preset.background||(ink?'#10212c':'#f4f7fb'),foreground:p.foreground||preset.foreground||(ink?'#e8f1f7':'#203448'),muted:p.muted||preset.muted||(ink?'#a4b8c8':'#526b80'),grid:p.grid_color||preset.grid||(ink?'#294252':'#d6e0ea'),node:p.node_background||preset.node||(ink?'#193441':'#ffffff'),selection:p.selection_color||p.accent||preset.accent||(ink?'#67d9dc':'#087f8c'),font:p.font_family};}
const pos={left:Position.Left,right:Position.Right,top:Position.Top,bottom:Position.Bottom};
const flowchartPolygons={
 'input-output':[[.2,0],[1,0],[.8,1],[0,1]],
 preparation:[[.2,0],[.8,0],[1,.5],[.8,1],[.2,1],[0,.5]],
 'off-page':[[0,0],[1,0],[1,.8],[.5,1],[0,.8]],
 'manual-input':[[0,.2],[1,0],[1,1],[0,1]],
 'manual-operation':[[0,0],[1,0],[.8,1],[.2,1]]
};
// The DrawingML cloud preset uses elliptical arcs in a 43200-square design space.
const cloudUnit=43200,turn=2*Math.PI;
function ellipseVector(rx,ry,angle){
 const x=Math.cos(angle),y=Math.sin(angle),scale=1/Math.hypot(x/rx,y/ry);
 return [x*scale,y*scale];
}
const cloudArcs=(()=>{
 let x=3900,y=14370;
 return [
  [6753,9190,-11429249,7426832],[5333,7267,-8646143,5396714],
  [4365,5945,-8748475,5983381],[4857,6595,-7859164,7034504],
  [5333,7273,-4722533,6541615],[6775,9220,-2776035,7816140],
  [5785,7867,37501,6842000],[6752,9215,1347096,6910353],
  [7720,10543,3974558,4542661],[4360,5918,-16496525,8804134],
  [4345,5945,-14809710,9151131]
 ].map(([rx,ry,start,sweep])=>{
  const a=start*turn/21600000,length=sweep*turn/21600000;
  const [sx,sy]=ellipseVector(rx,ry,a),[ex,ey]=ellipseVector(rx,ry,a+length);
  const cx=x-sx,cy=y-sy;
  x=cx+ex;y=cy+ey;
  return {rx,ry,cx,cy,a,length,x,y};
 });
})();
function cloudPort(g,horizontal,low,offset){
 const value=offset*cloudUnit;
 let boundary=low?Infinity:-Infinity;
 for(const {rx,ry,cx,cy,a,length} of cloudArcs){
  const fraction=horizontal?(value-cy)/ry:(value-cx)/rx;
  if(Math.abs(fraction)>1)continue;
  const root=Math.sqrt(1-fraction*fraction)*(horizontal?rx:ry);
  for(const cross of [root,-root]){
   const angle=Math.atan2(horizontal?value-cy:cross,horizontal?cross:value-cx);
   const step=((angle-a)%turn+turn)%turn;
   if(step>length+1e-10&&step<turn-1e-10)continue;
   const candidate=(horizontal?cx:cy)+cross;
   boundary=low?Math.min(boundary,candidate):Math.max(boundary,candidate);
  }
 }
 if(Number.isFinite(boundary))return horizontal?{x:boundary/cloudUnit*g.width,y:offset*g.height}:
  {x:offset*g.width,y:boundary/cloudUnit*g.height};
 // Extreme corner offsets outside the silhouette use the side's fixed site.
 return horizontal?{x:(low?67:21582)/21600*g.width,y:g.height/2}:
  {x:g.width/2,y:(low?1235:21577)/21600*g.height};
}
export function contouredStencil(shape){return shape==='polygon'||shape==='terminator'||shape==='cloud'||Object.hasOwn(flowchartPolygons,shape);}
export function portPoint(g,side,offset){
 const horizontal=side==='left'||side==='right',low=side==='left'||side==='top';
 const x=horizontal?(low?0:g.width):g.width*offset,y=horizontal?g.height*offset:(low?0:g.height);
 if(g.shape==='ellipse'){
  const cross=.5+(low?-1:1)*Math.sqrt(offset*(1-offset));
  return horizontal?{x:g.width*cross,y}:{x,y:g.height*cross};
 }
 if(g.shape==='diamond'){
  const inset=Math.abs(offset-.5),cross=low?inset:1-inset;
  return horizontal?{x:g.width*cross,y}:{x,y:g.height*cross};
 }
 if(g.shape==='cloud')return cloudPort(g,horizontal,low,offset);
 if(g.shape==='terminator'){
  const rx=g.width*3475/21600,ry=g.height/2,length=horizontal?g.height:g.width;
  const r=horizontal?ry:rx,cross=horizontal?rx:ry,at=length*offset;
  const span=Math.max(0,r-at,at-(length-r))/r,inset=cross*(1-Math.sqrt(Math.max(0,1-span*span)));
  return horizontal?{x:x+(low?inset:-inset),y}:{x,y:y+(low?inset:-inset)};
 }
 if(g.shape==='polygon'||Object.hasOwn(flowchartPolygons,g.shape)){
  const points=g.shape==='polygon'?g.vertices:flowchartPolygons[g.shape],axis=horizontal?1:0,cross=1-axis;
  let boundary=low?Infinity:-Infinity;
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length],start=a[axis],end=b[axis];
   if(offset<Math.min(start,end)||offset>Math.max(start,end))continue;
   const value=start===end?(low?Math.min(a[cross],b[cross]):Math.max(a[cross],b[cross])):
    a[cross]+(b[cross]-a[cross])*(offset-start)/(end-start);
   boundary=low?Math.min(boundary,value):Math.max(boundary,value);
  }
  if(Number.isFinite(boundary))return horizontal?{x:boundary*g.width,y}:{x,y:boundary*g.height};
 }
 return {x,y};
}
// Implicit radial endpoints face across the gap between the two boxes.
 // Prefer the axis with the larger gap. Overlapping boxes, self loops and
 // authored waypoints keep their layout-direction defaults.
export function radialSides(e,source,a,target,b){
 if(same(source.id,target.id)||e.EdgeParams.waypoints.length||
    (e.EdgeParams.source_port!==null&&e.EdgeParams.target_port!==null))return null;
 const w=source.NodeParams.width,h=source.NodeParams.height;
 const v=target.NodeParams.width,k=target.NodeParams.height;
 const dx=(b.x-a.x)+(v-w)/2,dy=(b.y-a.y)+(k-h)/2;
 const x=Math.abs(dx)-(w+v)/2,y=Math.abs(dy)-(h+k)/2;
 if(Math.max(x,y)<=0)return null;
 return x>=y?(dx>0?['right','left']:['left','right']):(dy>0?['bottom','top']:['top','bottom']);
}
export function edgePorts(e,source,a,target,b,layout){
 const sides=layout.algorithm==='elk-radial'?radialSides(e,source,a,target,b):null;
 const start=port(source,a,e.EdgeParams.source_port,'source',layout.direction,sides?.[0]);
 if(same(source.id,target.id))start.owner={...a,width:source.NodeParams.width,height:source.NodeParams.height};
 return [start,port(target,b,e.EdgeParams.target_port,'target',layout.direction,sides?.[1])];
}
export function port(n,world,name,role,direction='LR',side){
 const p=name===null?{side:side??defaultSides(direction)[role==='source'?0:1],offset:.5}:n.ports.find(p=>p.id===name);
 const a=portPoint(n.NodeParams,p.side,p.offset);
 return {x:world.x+a.x,y:world.y+a.y,position:pos[p.side]};
}
function nativeEdgePath(e,source,target,split){const args={...split,sourceX:source.x,sourceY:source.y,targetX:target.x,targetY:target.y,sourcePosition:source.position,targetPosition:target.position};return (e.EdgeParams.routing==='straight'?getStraightPath:e.EdgeParams.routing==='orthogonal'?getSmoothStepPath:getBezierPath)(args);}
const literal=(x,lang)=>{if(x===null)return lang==='r'?'NULL':'None';if(typeof x==='boolean')return lang==='r'?(x?'TRUE':'FALSE'):(x?'True':'False');if(typeof x==='string')return lang==='r'?JSON.stringify(x).replace(/[^\x00-\x7f]/gu,c=>{const p=c.codePointAt(0);return String.fromCharCode(92)+(p<=65535?'u'+p.toString(16).padStart(4,'0'):'U'+p.toString(16).padStart(8,'0'));}):JSON.stringify(x);if(typeof x==='number')return nativeNumber(x);if(Array.isArray(x))return (lang==='r'?'list(':'[')+x.map(v=>literal(v,lang)).join(', ')+(lang==='r'?')':']');if(lang==='r'&&!Object.keys(x).length)return 'structure(list(), names=character())';return (lang==='r'?'list(':'{')+Object.entries(x).map(([k,v])=>JSON.stringify(k)+(lang==='r'?' = ':': ')+literal(v,lang)).join(', ')+(lang==='r'?')':'}');};
// Derived presentation geometry only: no routing state is persisted in the document.
const routeClearance=8;
const routeTiles=(x,y,right,bottom)=>[Math.floor(x/160),Math.floor(y/160),Math.floor(right/160),Math.floor(bottom/160)];
const tileCount=([left,top,right,bottom])=>(right-left+1)*(bottom-top+1);
const intersectsTiles=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];

function routingLanes(edges){
 const peers=new Map();
 for(const e of edges){
  const pair=[key(e.source),key(e.target)].sort().join('|');
  if(!peers.has(pair))peers.set(pair,[]);
  peers.get(pair).push(e);
 }
 const lanes=new Map();
 for(const list of peers.values())list.forEach((e,i)=>lanes.set(key(e.id),(i-(list.length-1)/2)*12));
 return lanes;
}
function visitRouteTiles([left,top,right,bottom],visit){
 for(let x=left;x<=right;x++)for(let y=top;y<=bottom;y++)visit(x+':'+y);
}

// Segment scoring only needs strict overlap counts. Candidate discovery
// still uses the ordered two-dimensional tile query.
function segmentIndex(rects,tiles,vertical){
 const bands=new Map(),wide=[],lines=new Map();
 const first=vertical?0:1,last=vertical?2:3;
 for(const r of rects){
  const bounds=tiles[r.order];
  if(bounds[last]-bounds[first]>=256){wide.push(r);continue;}
  for(let band=bounds[first];band<=bounds[last];band++){
   let items=bands.get(band);
   if(!items){items=[];bands.set(band,items);}
   items.push(r);
  }
 }
 function rank(values,point,inclusive){
  let lo=0,hi=values.length;
  while(lo<hi){
   const mid=(lo+hi)>>>1,value=values[mid];
   if(value<point||(inclusive&&value===point))lo=mid+1;
   else hi=mid;
  }
  return lo;
 }
 return (line,low,high)=>{
  let intervals=lines.get(line);
  if(!intervals){
   const starts=[],ends=[];
   for(const items of [bands.get(Math.floor(line/160))||[],wide])for(const r of items){
    if(vertical?r.x<line&&line<r.right:r.y<line&&line<r.bottom){
     starts.push(vertical?r.y:r.x);
     ends.push(vertical?r.bottom:r.right);
    }
   }
   starts.sort((a,b)=>a-b);
   ends.sort((a,b)=>a-b);
   intervals={starts,ends};
   if(lines.size>=512)lines.delete(lines.keys().next().value);
   lines.set(line,intervals);
  }
  // All rectangles have positive extent. Ends at low form a subset of
  // starts below high, including the existing zero-length segment rule.
  return rank(intervals.starts,high,false)-rank(intervals.ends,low,true);
 };
}

// Only inferred parallel exits with a common physical port share a trunk.
// Recompute the split from the nearest child so moving a single sibling
// cannot pull the other elbows apart. Authored waypoints take precedence.
function traceSplits(d,index,world){
 let groups;
 for(const e of d.edges){
  const p=e.EdgeParams;
  if(!e.metadata?.tracedStroke||p.routing!=='orthogonal'||p.waypoints.length||p.source_port===null||p.target_port===null)continue;
  const [a,b]=edgePorts(e,index.get(key(e.source)),world.get(key(e.source)),index.get(key(e.target)),world.get(key(e.target)),d.LayoutParams);
  if(({left:'right',right:'left',top:'bottom',bottom:'top'})[a.position]!==b.position)continue;
  const axis=['top','bottom'].includes(a.position)?'y':'x',sign=['left','top'].includes(a.position)?-1:1;
  const length=sign*(b[axis]-a[axis]);
  if(length<=0)continue;
  const id=JSON.stringify([e.source,p.source_port]);
  groups??=new Map();
  if(!groups.has(id))groups.set(id,{axis,sign,start:a[axis],distance:length,ids:[]});
  const g=groups.get(id);
  g.distance=Math.min(g.distance,length);
  g.ids.push(key(e.id));
 }
 if(!groups)return null;
 const splits=new Map();
 for(const {axis,sign,start,distance,ids} of groups.values()){
  if(ids.length<2)continue;
  const center=start+sign*distance/2;
  for(const id of ids)splits.set(id,{[axis==='x'?'centerX':'centerY']:center,offset:Math.min(20,distance/4)});
 }
 return splits;
}
export function routeContext(d,previous=null){
 const world=positions(d),index=new Map(),rects=[],tiles=[],dirty=[],headers=new Map(),font=theme(d).font;
 const lanes=previous?.edges===d.edges?previous.lanes:routingLanes(d.edges);
 let incremental=previous?.edges===d.edges&&previous.rects.length===d.nodes.length;
 for(let i=0;i<d.nodes.length;i++){
  const n=d.nodes[i],id=key(n.id),p=world.get(id),g=n.NodeParams;
  index.set(id,n);
  const next={id,order:i,group:g.shape==='group',x:p.x-routeClearance,y:p.y-routeClearance,
   right:p.x+g.width+routeClearance,bottom:p.y+g.height+routeClearance};
  let header;
  if(next.group&&n.label){
   const style=n.NodeStyleParams,face=style.font_family||font;
   const signature=JSON.stringify([n.label,g.width,g.height,style.font_size,style.font_weight,face]);
   const prior=previous?.headers?.get(id);
   if(prior?.signature===signature&&prior.originX===p.x&&prior.originY===p.y)header=prior;
   else{
    const measured=labelMeasure(n.label.toUpperCase(),style.font_size,face,style.font_weight,g.width-24);
    header={id,signature,originX:p.x,originY:p.y,x:p.x+8,y:p.y+4,
     right:p.x+Math.min(g.width-4,12+measured.width),bottom:p.y+Math.min(g.height-4,10+measured.height)};
   }
   headers.set(id,header);
  }
  const old=previous?.rects[i];
  if(incremental&&(old.id!==id||old.group!==next.group||previous.index.get(id).NodeParams.parent!==g.parent))incremental=false;
  if(incremental&&old.x===next.x&&old.y===next.y&&old.right===next.right&&old.bottom===next.bottom&&previous.headers?.get(id)===header){
   rects.push(old);
   tiles.push(previous.tiles[i]);
   continue;
  }
  const bounds=routeTiles(next.x,next.y,next.right,next.bottom);
  rects.push(next);
  tiles.push(bounds);
  if(incremental){
   if(tileCount(previous.tiles[i])>256||tileCount(bounds)>256||dirty.length>=256)incremental=false;
   else dirty.push(i);
  }
 }
 let buckets,large;
 const cache=new Map();
 if(incremental){
  buckets=dirty.length?new Map(previous.buckets):previous.buckets;
  large=previous.large;
  const affected=new Map(),changed=new Set(dirty),dirtyTiles=[];
  for(const i of dirty){
   dirtyTiles.push(previous.tiles[i],tiles[i]);
   visitRouteTiles(previous.tiles[i],k=>{if(!affected.has(k))affected.set(k,[]);});
   visitRouteTiles(tiles[i],k=>{
    if(!affected.has(k))affected.set(k,[]);
    affected.get(k).push(rects[i]);
   });
  }
  for(const [k,added] of affected){
   const list=(previous.buckets.get(k)||[]).filter(r=>!changed.has(r.order)).concat(added);
   if(list.length)buckets.set(k,list.sort((a,b)=>a.order-b.order));
   else buckets.delete(k);
  }
  // Keep paths only when all candidate queries see the same obstacles, in
  // the same order. Both the old and new tile bounds invalidate a path.
  for(const [id,result] of previous.cache){
   if(!dirty.length||(!result.global&&!dirtyTiles.some(tile=>intersectsTiles(tile,result.footprint))))cache.set(id,result);
  }
 }else{
  buckets=new Map();
  large=[];
  for(const r of rects){
   const bounds=tiles[r.order];
   if(tileCount(bounds)>256){large.push(r);continue;}
   visitRouteTiles(bounds,k=>{
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(r);
   });
  }
 }
 const queries=new Map();
 const query=bounds=>{
  if(tileCount(bounds)>1024)return rects;
  const key=bounds.join(':');
  const cached=queries.get(key);
  if(cached){
   queries.delete(key);
   queries.set(key,cached);
   return cached;
  }
  const found=new Set(large);
  visitRouteTiles(bounds,k=>{for(const r of buckets.get(k)||[])found.add(r);});
  const result=[...found];
  // The visible region changes as the camera moves. Retain recent queries
  // instead of filling the cache permanently with the first viewport.
  if(queries.size>=256)queries.delete(queries.keys().next().value);
  queries.set(key,result);
  return result;
 };
 const rectById=new Map(rects.map(r=>[r.id,r]));
 let vertical,horizontal;
 const count=(isVertical,line,low,high)=>isVertical?
  (vertical??=segmentIndex(rects,tiles,true))(line,low,high):
  (horizontal??=segmentIndex(rects,tiles,false))(line,low,high);
 return {splits:traceSplits(d,index,world),index,lanes,rects,tiles,edges:d.edges,buckets,large,query,cache,rectById,count,headers};
}
function sameRouteBounds(a,b){
 return a===b||(a&&b&&a.x===b.x&&a.y===b.y&&a.right===b.right&&a.bottom===b.bottom);
}

// Replace animated bounds without rebuilding the static tile and segment
// indexes. Starting from authored paths makes seeks and playback agree.
export function projectRouteContext(base,projections){
 const changes=new Map(),dirty=[],current=[];
 for(const [id,{bounds,head,occupied}] of projections){
  const before=base.rectById.get(id),priorHead=base.headers.get(id);
  const rect={...before,x:bounds.x-routeClearance,y:bounds.y-routeClearance,
   right:bounds.right+routeClearance,bottom:bounds.bottom+routeClearance};
  const header=occupied?head:undefined;
  if(occupied&&sameRouteBounds(before,rect)&&sameRouteBounds(priorHead,header))continue;
  changes.set(id,{before,rect,header,occupied});
  dirty.push(routeTiles(before.x,before.y,before.right,before.bottom));
  if(occupied){
   const tiles=routeTiles(rect.x,rect.y,rect.right,rect.bottom);
   dirty.push(tiles);
   current.push({rect,tiles});
  }
 }
 const routed=new Map(),cache={
  get:id=>{
   if(routed.has(id))return routed.get(id);
   const result=base.cache.get(id);
   return result&&(!dirty.length||!result.global&&!dirty.some(tile=>intersectsTiles(tile,result.footprint)))?
    result:undefined;
  },
  set:(id,result)=>routed.set(id,result),
 };
 if(!changes.size)return {...base,cache};
 const queries=new Map();
 const count=(vertical,line,low,high)=>{
  const hits=box=>vertical?box.x<line&&line<box.right&&box.y<high&&low<box.bottom:
   box.y<line&&line<box.bottom&&box.x<high&&low<box.right;
  let total=base.count(vertical,line,low,high);
  for(const {before,rect,occupied} of changes.values()){
   if(hits(before))total--;
   if(occupied&&hits(rect))total++;
  }
  return total;
 };
 return {...base,projected:true,
  rectById:{get:id=>changes.get(id)?.rect??base.rectById.get(id)},
  headers:{get:id=>changes.has(id)?changes.get(id).header:base.headers.get(id)},
  occupied:id=>changes.get(id)?.occupied??true,
  query:bounds=>{
   const tile=bounds.join(':'),known=queries.get(tile);
   if(known)return known;
   const found=base.query(bounds).filter(rect=>!changes.has(rect.id));
   for(const {rect,tiles} of current)if(intersectsTiles(tiles,bounds))found.push(rect);
   if(queries.size<256)queries.set(tile,found);
   return found;
  },
  count,cache,
 };
}
const directionVector=side=>side==='left'?[-1,0]:side==='right'?[1,0]:side==='top'?[0,-1]:[0,1];
const loopSides=['top','right','bottom','left'];
function selfLoopPath(e,source,target,context){
 const {x,y,width,height}=source.owner;
 const start=loopSides.indexOf(source.position),end=loopSides.indexOf(target.position);
 const padding=Math.max(28,e.EdgeParams.arrow_size+10,e.EdgeStyleParams.width+8);
 const clearance=loopSides.map(()=>padding);
 const limit=[y,x+width,y+height,x];
 const sign=[-1,1,1,-1];
 const rail=side=>limit[side]+sign[side]*clearance[side];
 const onRail=(side,point,at=rail(side))=>side%2?{x:at,y:point.y}:{x:point.x,y:at};
 const corner=(side,next)=>onRail(side,onRail(next,{x:0,y:0}));
 const length=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
 const total=points=>points.slice(1).reduce((sum,point,i)=>sum+length(points[i],point),0);
 const across=step=>{
  const points=[onRail(start,source)],sides=[start];
  for(let side=start;side!==end;){
   const next=(side+step+4)%4;
   points.push(corner(side,next));
   sides.push(next);
   side=next;
  }
  return {points:[...points,onRail(end,target)],sides};
 };
 const sameSide=()=>{
  const first=onRail(start,source),last=onRail(end,target);
  if(length(first,last)>=padding)return {points:[first,last],sides:[start]};
  // Separate the shoulders when nearby ports would make a tiny or
  // zero-area loop. Coincident ports share only the short endpoint stem.
  const axis=start%2?'y':'x',order=first[axis]<=last[axis]?1:-1;
  const stub=limit[start]+sign[start]*12;
  const lead=onRail(start,source,stub),tail=onRail(end,target,stub);
  const outerA={...first,[axis]:first[axis]-order*padding};
  const outerB={...last,[axis]:last[axis]+order*padding};
  return {points:[lead,onRail(start,outerA,stub),outerA,outerB,onRail(end,outerB,stub),tail],
   sides:[null,null,start,null,null]};
 };
 const buildLoop=walk=>{
  clearance.fill(padding);
  const first=walk();
  let captionSegment=0;
  for(let i=1;i<first.sides.length;i++){
   if(first.sides[i]!==null&&(first.sides[captionSegment]===null||
     length(first.points[i],first.points[i+1])>length(first.points[captionSegment],first.points[captionSegment+1])))captionSegment=i;
  }
  if(e.label){
   const side=first.sides[captionSegment],size=e.EdgeStyleParams.font_size;
   const lines=wrapMeasured(e.label,220,text=>estimatedCompartmentWidth(text,size,400));
   const half=side%2?Math.min(120,Math.max(...lines.map(line=>estimatedCompartmentWidth(line,size,400)))/2+8):
    (lines.length*size*1.4+8)/2;
   clearance[side]=Math.max(padding,half+12);
  }
  const {points:outside}=walk();
  const a=outside[captionSegment],b=outside[captionSegment+1];
  const points=[source,...outside,target].map(({x,y})=>({x,y}));
  return {points,x:(a.x+b.x)/2,y:(a.y+b.y)/2,collisions:contacts(points)};
 };
 const checked=context&&e.EdgeParams.routing==='orthogonal';
 const owner=key(e.source),ancestors=checked?routeAncestorIds(e,context):null;
 const contacts=points=>{
  if(!checked)return undefined;
  const hits=new Set();
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(!length(a,b))continue;
   const bounds=routeTiles(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(a.x,b.x),Math.max(a.y,b.y));
   for(const box of context.query(bounds)){
    if(box.id===owner||hits.has(box.id))continue;
    const obstacle=ancestors.has(box.id)?context.headers.get(box.id):box;
    if(obstacle&&segmentHits(a,b,obstacle))hits.add(box.id);
   }
  }
  return hits.size;
 };
 let chosen;
 if(start===end)chosen=buildLoop(sameSide);
 else{
  const step=total(across(1).points)<=total(across(-1).points)?1:-1;
  chosen=buildLoop(()=>across(step));
  if(chosen.collisions){
   const alternative=buildLoop(()=>across(-step));
   if(alternative.collisions<chosen.collisions)chosen=alternative;
  }
 }
 const {points}=chosen;
 const xy=p=>p.x+','+p.y;
 let path='M '+xy(points[0]);
 for(let i=1;i<points.length-1;i++){
  const p=points[i],before=points[i-1],after=points[i+1];
  const radius=e.EdgeParams.routing==='curve'?Math.min(12,length(before,p)/2,length(after,p)/2):0;
  if(radius){
   const toward=q=>({x:p.x+Math.sign(q.x-p.x)*radius,y:p.y+Math.sign(q.y-p.y)*radius});
   path+=' L '+xy(toward(before))+' Q '+xy(p)+' '+xy(toward(after));
  }else if(length(before,p))path+=' L '+xy(p);
 }
 path+=' L '+xy(points.at(-1));
 return [path,chosen.x,chosen.y,{points,collisions:chosen.collisions}];
}
function routeChannelOffset(id){
 let hash=2166136261;
 for(const char of key(id))hash=Math.imul(hash^char.codePointAt(0),16777619);
 // Stable candidate spacing separates ordinary two-pixel connection strokes.
 return 4+(hash>>>0)%16*4;
}
const segmentHits=(p,q,r)=>p.x===q.x?p.x>r.x&&p.x<r.right&&Math.max(p.y,q.y)>r.y&&Math.min(p.y,q.y)<r.bottom:p.y>r.y&&p.y<r.bottom&&Math.max(p.x,q.x)>r.x&&Math.min(p.x,q.x)<r.right;
function routeAncestorIds(e,context){
 const ignore=new Set();
 for(const id of [e.source,e.target]){
  let node=context.index.get(key(id));
  while(node&&node.NodeParams.parent!==null){
   ignore.add(key(node.NodeParams.parent));
   node=context.index.get(key(node.NodeParams.parent));
  }
 }
 return ignore;
}
function manualEdgePath(e,source,target,context){
 const params=e.EdgeParams;
 const anchors=[source,...params.waypoints.map(([x,y])=>({x,y})),target];
 const vector=(a,b)=>[b.x-a.x,b.y-a.y];
 const shift=(p,[dx,dy],s)=>({x:p.x+dx*s,y:p.y+dy*s});
 const xy=p=>p.x+','+p.y;
 const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
 const start='M '+xy(source);
 if(params.routing==='curve'){
  const unit=([x,y])=>{const length=Math.hypot(x,y);return length?[x/length,y/length]:[0,0];};
  const tangents=anchors.map((p,i)=>i===0?directionVector(source.position):
   i===anchors.length-1?directionVector(target.position).map(v=>-v):unit(vector(anchors[i-1],anchors[i+1])));
  const curves=anchors.slice(1).map((b,i)=>{
   const a=anchors[i],length=distance(a,b)/3;
   return [a,shift(a,tangents[i],length),shift(b,tangents[i+1],-length),b];
  });
  const middle=curves[Math.floor((curves.length-1)/2)];
  const center=axis=>(middle[0][axis]+3*middle[1][axis]+3*middle[2][axis]+middle[3][axis])/8;
  return [start+curves.map(([,a,b,c])=>' C '+[a,b,c].map(xy).join(' ')).join(''),center('x'),center('y'),{points:curves.flat()}];
 }
 let points=anchors,collisions=0,spanEnds=null;
 if(params.routing==='orthogonal'){
  const stub=(at,pin,id)=>{
   const [dx,dy]=directionVector(at.position),ordinary=Math.min(16,distance(at,pin)/2);
   const bounds=context?.rectById.get(key(id));
   if(!bounds)return shift(at,[dx,dy],ordinary);
   // An aligned departure can pass through the endpoint's own clearance.
   // Stop marking it as an obstacle only until the connector clears the box.
   const boundary=dx<0?bounds.x:dx>0?bounds.right:dy<0?bounds.y:bounds.bottom;
   const aligned=dx?pin.y===at.y:pin.x===at.x,direction=dx||dy,axis=dx?'x':'y';
   const clearance=(boundary-at[axis])*direction;
   if(aligned&&clearance>ordinary&&(pin[axis]-boundary)*direction>=0)
    return {...at,[axis]:boundary};
   return shift(at,[dx,dy],ordinary);
  };
  const interior=[stub(source,anchors[1],e.source),...anchors.slice(1,-1),stub(target,anchors.at(-2),e.target)];
  const ignore=context?routeAncestorIds(e,context):null;
  const collisionsAt=(p,q,endpoint=null)=>{
   if(!context)return 0;
   const left=Math.min(p.x,q.x),top=Math.min(p.y,q.y),right=Math.max(p.x,q.x),bottom=Math.max(p.y,q.y);
   return context.query(routeTiles(left,top,right,bottom)).filter(r=>r.id!==endpoint&&!ignore.has(r.id)&&segmentHits(p,q,r)).length;
  };
  points=[source,interior[0]];
  spanEnds=[];
  collisions=collisionsAt(source,interior[0],key(e.source))+collisionsAt(interior.at(-1),target,key(e.target));
  for(let i=1;i<interior.length;i++){
   const a=interior[i-1],b=interior[i];
   const elbow={x:b.x,y:a.y};
   const count=collisionsAt(a,elbow)+collisionsAt(elbow,b);
   const detour=count&&automaticOrthogonalPath(e,a,b,context,null,true)?.[3];
   if(detour&&detour.collisions<count){
    points.push(...detour.points.slice(1));collisions+=detour.collisions;
   }else{
    if(a.x!==b.x&&a.y!==b.y)points.push(elbow);
    points.push(b);collisions+=count;
   }
   if(i<interior.length-1)spanEnds.push(points.length-1);
  }
  points.push(target);
 }
 let remaining=points.slice(1).reduce((sum,p,i)=>sum+distance(points[i],p),0)/2,center=source;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=distance(a,b);
  if(length&&remaining<=length){center=shift(a,vector(a,b),remaining/length);break;}
  remaining-=length;
 }
 return [start+points.slice(1).filter((p,i)=>distance(points[i],p)>0).map(p=>' L '+xy(p)).join(''),center.x,center.y,{points,collisions,spanEnds}];
}
export function edgePath(e,source,target,sameNode=false,context=null,inside=null){
 if(e.EdgeParams.waypoints.length)return manualEdgePath(e,source,target,context);
 if(sameNode&&source.owner)return selfLoopPath(e,source,target,context);
 // Traced artwork consists of canvas-sized background paths. Their bounding
 // boxes are not obstacles. Recompute elbows from the current ports instead.
 if(!context||sameNode||e.EdgeParams.routing!=='orthogonal'||e.metadata?.tracedStroke===true)return nativeEdgePath(e,source,target,context?.splits?.get(key(e.id)));
 return automaticOrthogonalPath(e,source,target,context,inside);
}
function trimTerminalOverrun(points,fromEnd){
 if(points.length<4)return 0;
 const start=fromEnd?points.length-1:0,step=fromEnd?-1:1;
 const port=points[start],lead=points[start+step],turn=points[start+2*step],next=points[start+3*step];
 const along=port.x===lead.x?'y':'x',across=along==='x'?'y':'x';
 if(turn[across]!==port[across]||next[along]!==turn[along])return 0;
 // The channel already turns outward from the port. Only remove a lead
 // that doubled back to the turn, leaving the approach direction intact.
 if((turn[along]-port[along])*(lead[along]-turn[along])<=0)return 0;
 points.splice(start+step,1);
 return 2*Math.abs(lead[along]-turn[along]);
}
// Slide review can consider the clear alternatives already offered by this
// router. Ordinary drawing still returns the first best route and its cache.
export function automaticChannelAlternatives(edge,source,target,context){
 const alternatives=[];
 automaticOrthogonalPath(edge,source,target,context,null,false,alternatives);
 return alternatives;
}

function automaticOrthogonalPath(e,source,target,context,inside,freeLeg=false,alternatives=null){
 const cacheKey=[source.x,source.y,source.position,target.x,target.y,target.position].join('|'),previous=freeLeg?null:context.cache.get(e.id);
 if(!alternatives&&previous?.coordinates===cacheKey)return previous.path;
 const a=directionVector(source.position),b=directionVector(target.position);
 const lane=freeLeg?0:context.lanes.get(key(e.id))||0;
 // Offset turns on aligned equipment rows without changing their actual ports.
 const stub=freeLeg?0:24+Math.abs(lane)+(lane?0:routeChannelOffset(e.id)%8);
 const S={x:source.x+a[0]*stub,y:source.y+a[1]*stub},T={x:target.x+b[0]*stub,y:target.y+b[1]*stub};
 let footprint=[Infinity,Infinity,-Infinity,-Infinity],global=false;
 const track=(x,y,right,bottom)=>{
  const bounds=routeTiles(x,y,right,bottom);
  if(tileCount(bounds)>1024)global=true;
  footprint[0]=Math.min(footprint[0],bounds[0]);
  footprint[1]=Math.min(footprint[1],bounds[1]);
  footprint[2]=Math.max(footprint[2],bounds[2]);
  footprint[3]=Math.max(footprint[3],bounds[3]);
  return bounds;
 };
 const query=(x,y,right,bottom)=>context.query(track(x,y,right,bottom));
 const sourceId=key(e.source),targetId=key(e.target),ignore=routeAncestorIds(e,context);
 // A clear facing connection needs no channel search (including short port gaps).
 const facing=(a[0]===-b[0]&&a[0]!==0&&source.y===target.y&&(target.x-source.x)*a[0]>0)||(a[1]===-b[1]&&a[1]!==0&&source.x===target.x&&(target.y-source.y)*a[1]>0);
 if(!alternatives&&!freeLeg&&!lane&&facing&&!query(Math.min(source.x,target.x),Math.min(source.y,target.y),Math.max(source.x,target.x),Math.max(source.y,target.y)).some(r=>{
  const obstacle=ignore.has(r.id)?context.headers.get(r.id):r;
  return obstacle&&r.id!==sourceId&&r.id!==targetId&&segmentHits(source,target,obstacle);
 })){const value=[`M ${source.x},${source.y} L ${target.x},${target.y}`,(source.x+target.x)/2,(source.y+target.y)/2,{collisions:0,points:[source,target]}];context.cache.set(e.id,{coordinates:cacheKey,path:value,footprint,global});return value;}
 const channelOffset=freeLeg||lane?0:routeChannelOffset(e.id);
 const loX=Math.min(S.x,T.x),hiX=Math.max(S.x,T.x),loY=Math.min(S.y,T.y),hiY=Math.max(S.y,T.y),near=[];
 for(const rectangle of query(loX-160,loY-160,hiX+160,hiY+160)){
  const obstacle=ignore.has(rectangle.id)?(freeLeg?null:context.headers.get(rectangle.id)):rectangle;
  if(obstacle)near.push(obstacle);
  if(near.length===64)break;
 }
 // In a tightly packed aisle the usual straight lead can run into a
 // neighboring shape before the first turn. Place the turn between the
 // endpoint's padded boundary and the nearest obstruction, if there is room.
 if(!freeLeg){
  const fitLead=(port,turn,[dx,dy],id)=>{
   const endpoint=context.rectById.get(id);
   const exit=dx>0?endpoint.right-port.x:dx<0?port.x-endpoint.x:dy>0?endpoint.bottom-port.y:port.y-endpoint.y;
   const minimum=Math.max(0,exit),length=context.projected?Math.max(stub,minimum+2):stub;
   if(length>stub){turn.x=port.x+dx*length;turn.y=port.y+dy*length;}
   let available=length;
   for(const r of near){
    if(r.id===id||!segmentHits(port,turn,r))continue;
    const clearance=dx>0?r.x-port.x:dx<0?port.x-r.right:dy>0?r.y-port.y:port.y-r.bottom;
    available=Math.min(available,clearance);
   }
   if(available===length||available<minimum)return;
   const inset=(minimum+available)/2;
   turn.x=port.x+dx*inset;turn.y=port.y+dy*inset;
  };
  fitLead(source,S,a,sourceId);fitLead(target,T,b,targetId);
 }
 const laneSize=Math.abs(lane)+channelOffset,baseX=(S.x+T.x)/2+lane+channelOffset,baseY=(S.y+T.y)/2+lane+channelOffset;
 const endpoints=[context.rectById.get(sourceId),context.rectById.get(targetId)];
 const escape={left:Math.min(S.x,T.x,...near.map(r=>r.x),...endpoints.map(r=>r.x))-4-laneSize,
  right:Math.max(S.x,T.x,...near.map(r=>r.right),...endpoints.map(r=>r.right))+4+laneSize,
  top:Math.min(S.y,T.y,...near.map(r=>r.y),...endpoints.map(r=>r.y))-4-laneSize,
  bottom:Math.max(S.y,T.y,...near.map(r=>r.bottom),...endpoints.map(r=>r.bottom))+4+laneSize};
 if(inside){
  // All retained channels come from these obstacle sides or the base
  // channels. Prove containment before allocating and ordering candidates.
  let left=Math.min(source.x,target.x,S.x,T.x,baseX,escape.left),top=Math.min(source.y,target.y,S.y,T.y,baseY,escape.top);
  let right=Math.max(source.x,target.x,S.x,T.x,baseX,escape.right),bottom=Math.max(source.y,target.y,S.y,T.y,baseY,escape.bottom);
  for(const r of near){
   left=Math.min(left,r.x-4-laneSize);top=Math.min(top,r.y-4-laneSize);
   right=Math.max(right,r.right+4+laneSize);bottom=Math.max(bottom,r.bottom+4+laneSize);
  }
  if(inside(left,top,right,bottom))return null;
 }
 const channels=(base,values)=>[...new Set([base,...values])].sort((x,y)=>Math.abs(x-base)-Math.abs(y-base)).slice(0,16),xs=channels(baseX,near.flatMap(r=>[r.x-4-laneSize,r.right+4+laneSize])),ys=channels(baseY,near.flatMap(r=>[r.y-4-laneSize,r.bottom+4+laneSize]));
 // Every candidate lies in the Cartesian product of these channel
 // coordinates and the endpoint/stub coordinates. An unlabeled route
 // cannot expand a Fit envelope that already contains this whole box.
 if(inside&&inside(
  Math.min(source.x,target.x,S.x,T.x,...xs,escape.left),Math.min(source.y,target.y,S.y,T.y,...ys,escape.top),
  Math.max(source.x,target.x,S.x,T.x,...xs,escape.right),Math.max(source.y,target.y,S.y,T.y,...ys,escape.bottom)))return null;
 // The same channel segments recur across candidates. Cache exact collision
 // counts, including the endpoint exemption for the first and last segments.
 const segments=new Map();
 const countSegment=(p,q,first,last)=>{
  const k=p.x+'|'+p.y+'|'+q.x+'|'+q.y+'|'+(+first+2*last);
  const cached=segments.get(k);
  if(cached!==undefined)return cached;
  const left=Math.min(p.x,q.x),top=Math.min(p.y,q.y),right=Math.max(p.x,q.x),bottom=Math.max(p.y,q.y);
  track(left,top,right,bottom);
  const vertical=p.x===q.x;
  let count=context.count(vertical,vertical?p.x:p.y,vertical?top:left,vertical?bottom:right);
  for(const id of ignore){
   if((context.occupied?.(id)??true)&&segmentHits(p,q,context.rectById.get(id)))count--;
   const header=freeLeg?null:context.headers.get(id);
   if(header&&segmentHits(p,q,header))count++;
  }
  if(!freeLeg&&first&&!ignore.has(sourceId)&&(context.occupied?.(sourceId)??true)&&segmentHits(p,q,context.rectById.get(sourceId)))count--;
  if(!freeLeg&&last&&!ignore.has(targetId)&&(context.occupied?.(targetId)??true)&&segmentHits(p,q,context.rectById.get(targetId)))count--;
  segments.set(k,count);
  return count;
 };
 const directLength=Math.abs(source.x-target.x)+Math.abs(source.y-target.y);
 let best=null;
 const consider=inner=>{
  const points=[source,...inner,target].filter((p,i,all)=>!i||p.x!==all[i-1].x||p.y!==all[i-1].y);
  let collisions=0,length=0;
  for(let i=1;i<points.length;i++){
   const p=points[i-1],q=points[i];
   length+=Math.abs(p.x-q.x)+Math.abs(p.y-q.y);
   collisions+=countSegment(p,q,i===1,i===points.length-1);
   if(best&&collisions>best.collisions)break;
  }
  if(alternatives&&!collisions)alternatives.push(points);
  const score=length+points.length*8;
  if(!best||collisions<best.collisions||collisions===best.collisions&&score<best.score)best={points,collisions,score,length};
  return !alternatives&&!lane&&!collisions&&length===directLength;
 };
 // Construct candidates only until the existing deterministic stop rule.
 let settled=false;
 if(!(lane&&a[0]&&b[0]&&S.y===T.y))for(const x of xs){
  if(consider([S,{x,y:S.y},{x,y:T.y},T])){settled=true;break;}
 }
 if(!settled&&!(lane&&a[1]&&b[1]&&S.x===T.x))for(const y of ys){
  if(consider([S,{x:S.x,y},{x:T.x,y},T])){settled=true;break;}
 }
 if(!settled)corners:for(const x of xs.slice(0,6))for(const y of ys.slice(0,6)){
  if(consider([S,{x,y:S.y},{x,y},{x:T.x,y},T])||
     consider([S,{x:S.x,y},{x,y},{x,y:T.y},T]))break corners;
 }
 if(!freeLeg&&best?.collisions>0){
  const rows=[escape.top,escape.bottom,...endpoints.flatMap(r=>[r.y-4,r.bottom+4])];
  for(const x of [escape.left,escape.right])for(const y of rows){
   consider([S,{x:S.x,y},{x,y},{x,y:T.y},T]);
   consider([S,{x,y:S.y},{x,y},{x:T.x,y},T]);
  }
  for(const x of [escape.left,escape.right])
   for(const fromY of [endpoints[0].y-4-channelOffset,endpoints[0].bottom+4+channelOffset])
    for(const toY of [endpoints[1].y-4-channelOffset,endpoints[1].bottom+4+channelOffset])
     consider([S,{x:S.x,y:fromY},{x,y:fromY},{x,y:toY},{x:T.x,y:toY},T]);
  for(const y of [escape.top,escape.bottom])
   for(const fromX of [endpoints[0].x-4-channelOffset,endpoints[0].right+4+channelOffset])
    for(const toX of [endpoints[1].x-4-channelOffset,endpoints[1].right+4+channelOffset])
     consider([S,{x:fromX,y:S.y},{x:fromX,y},{x:toX,y},{x:toX,y:T.y},T]);
 }
 // Try the bounded channel grid when the inexpensive candidates still hit
 // an obstacle or make a substantial perimeter detour. Keep ordinary short
 // routes and parallel lanes unchanged.
 if(!freeLeg&&!lane&&best&&(best.collisions>0||best.length>directLength*2+160)&&
    countSegment(source,S,true,false)===0&&countSegment(T,target,false,true)===0){
  const alternate=shortOrthogonalRoute(S,T,[...xs,escape.left,escape.right],[...ys,escape.top,escape.bottom],
   (p,q)=>countSegment(p,q,false,false)===0);
  if(alternate&&alternate.length<=schema.params.EdgeParams.waypoints.max_items)consider(alternate);
 }
 if(!best)return nativeEdgePath(e,source,target,context?.splits?.get(key(e.id)));
 // Shortening a clear lead only removes already assessed ink. Keep the
 // chosen channels and score the original alternatives before touching it.
 if(!freeLeg&&!best.collisions)
  best.length-=trimTerminalOverrun(best.points,false)+trimTerminalOverrun(best.points,true);
 let distance=best.length/2,x=source.x,y=source.y;for(let i=1;i<best.points.length;i++){const p=best.points[i-1],q=best.points[i],n=Math.abs(q.x-p.x)+Math.abs(q.y-p.y);if(distance<=n){const t=n?distance/n:0;x=p.x+(q.x-p.x)*t;y=p.y+(q.y-p.y)*t;break;}distance-=n;}
 const value=[best.points.map((p,i)=>(i?'L ':'M ')+p.x+','+p.y).join(' '),x,y,{collisions:best.collisions,points:best.points}];if(!freeLeg&&!alternatives)context.cache.set(e.id,{coordinates:cacheKey,path:value,footprint,global});return value;
}

export function code(document,lang='python',mode='concise'){
 const d=validate(document);if(!['python','r'].includes(lang))fail('Code language is python or r');if(!['concise','complete'].includes(mode))fail('Code mode is concise or complete');
 const full=mode==='complete',eq=lang==='r'?' = ':'=',pair=(k,v)=>k+eq+literal(v,lang);
 const param=(name,value)=>{const fields=Object.entries(value).filter(([k,v])=>full||schema.params[name][k].required||!equalNative(v,schema.params[name][k].default)).map(([k,v])=>pair(k,v));return fields.length?name+'('+fields.join(', ')+')':null;};
 const config=(fields,names,value)=>{for(const name of names){const rendered=param(name,value[name]);if(rendered!==null)fields.push(name+eq+rendered);}return fields;};
 const seq=xs=>(lang==='r'?'list(':'[')+(xs.length?'\n    '+xs.join(',\n    ')+'\n  ':'')+(lang==='r'?')':']');
 const call=(name,fields)=>{const line=name+'('+fields.join(', ')+')';return line.length<=110?line:name+'(\n      '+fields.join(',\n      ')+'\n    )';};
 const nodes=d.nodes.map(n=>{const f=[pair('id',n.id)];if(full||n.label)f.push(pair('label',n.label));config(f,['NodeParams','NodeStyleParams','ImageParams','NodeContentParams'],n);if(full||n.ports.length)f.push('ports'+eq+(lang==='r'?'list(':'[')+n.ports.map(p=>param('Port',p)).join(', ')+(lang==='r'?')':']'));if(full||Object.keys(n.metadata).length)f.push(pair('metadata',n.metadata));return call('Node',f);});
 const edges=d.edges.map(n=>{const f=['id','source','target'].map(k=>pair(k,n[k]));if(full||n.label)f.push(pair('label',n.label));config(f,['EdgeParams','EdgeStyleParams'],n);if(full||Object.keys(n.metadata).length)f.push(pair('metadata',n.metadata));return call('Edge',f);});
 const incremental=lang==='r'&&nodes.length+edges.length>128,prelude=incremental?'diagram_nodes <- vector("list", '+nodes.length+')\n'+nodes.map((n,i)=>'diagram_nodes[['+(i+1)+']] <- '+n).join('\n')+'\ndiagram_edges <- vector("list", '+edges.length+')\n'+edges.map((e,i)=>'diagram_edges[['+(i+1)+']] <- '+e).join('\n')+'\n\n':'';
 const args=['nodes'+eq+(incremental?'diagram_nodes':seq(nodes)),'edges'+eq+(incremental?'diagram_edges':seq(edges)),pair('id',d.id),pair('title',d.title)];config(args,['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'],d);if(full||Object.keys(d.metadata).length)args.push(pair('metadata',d.metadata));
 return (lang==='r'?'library(DiagramEngine)\n\n'+prelude+'diagram <- ':'from diagramengine import *\n\ndiagram = ')+'Diagram(\n  '+args.join(',\n  ')+'\n)\n';
}
export const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function breakLabelWord(word,width,measure,segments,lastWord){
 const hard=[];
 const parts=[];
 const separable=/[/_-]/u.test(word);
 const pathParts=word.includes('/')?[]:null;
 let line='',part='',pathPart='';
 for(const item of segments?segments.segment(word):Array.from(word)){
  const unit=typeof item==='string'?item:item.segment;
  if(line&&measure(line+unit)>width){hard.push(line);line=unit;}
  else line+=unit;
  if(separable){
   part+=unit;
   if(unit==='/'||unit==='_'||unit==='-'){parts.push(part);part='';}
  }
  if(pathParts){
   pathPart+=unit;
   if(unit==='/'){pathParts.push(pathPart);pathPart='';}
  }
 }
 hard.push(line);

 if(part)parts.push(part);
 if(pathPart)pathParts.push(pathPart);
 const tryBreak=pieces=>{
  if(pieces.length<2||pieces.some(piece=>measure(piece)>width))return null;
  const preferred=[];
  let line=pieces[0];
  for(const piece of pieces.slice(1)){
   if(measure(line+piece)>width){preferred.push(line);line=piece;}
   else line+=piece;
  }
  preferred.push(line);
  return preferred.length<=hard.length&&(lastWord||measure(line)<=measure(hard.at(-1)))?preferred:null;
 };
 // Use path segments before compound separators when the same space suffices.
 return (pathParts&&tryBreak(pathParts))||tryBreak(parts)||hard;
}
function wrapped(text,width,size,font,weight,ctx=document.createElement('canvas').getContext('2d')){
 ctx.font=`${weight} ${size}px ${font}`;
 return wrapMeasured(text,width,value=>ctx.measureText(value).width);
}
// The host cannot measure installed fonts. Leave margin for wider glyphs
// when sizing technical cards, using the same word and paragraph breaks.
export function estimatedCompartmentWidth(text,size,weight){
 let units=0;
 for(const ch of text){
  if(/\s|[ilI.,:;!|'`]/u.test(ch))units+=.4;
  else if(/[MW@%&]/u.test(ch))units+=1;
  else if(/[mw]/u.test(ch))units+=.9;
  else if(/[A-Z0-9]/u.test(ch))units+=.73;
  else units+=ch.codePointAt(0)>255?1.2:.62;
 }
 return units*size*(weight>=600?1.04:1);
}
export function estimatedPlainLabelHeight(text,width,size,weight){
 const lines=wrapMeasured(text,width,value=>estimatedCompartmentWidth(value,size,weight));
 return Math.ceil(lines.length*size*1.4+24);
}
function wrapMeasured(text,width,measure){
 const lines=[],segments=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
 for(const paragraph of text.split('\n')){
  let line='';
  const words=paragraph.split(/\s+/);
  for(const [i,word] of words.entries()){
   const candidate=line?line+' '+word:word;
   if(measure(candidate)<=width){line=candidate;continue;}
   if(line)lines.push(line);
   if(measure(word)<=width){line=word;continue;}
   const fragments=breakLabelWord(word,width,measure,segments,i===words.length-1);
   line=fragments.pop();
   for(const fragment of fragments)lines.push(fragment);
  }
  lines.push(line);
 }
 return lines;
}
const nodeLabelWidth=g=>g.width*(g.shape==='diamond'||contouredStencil(g.shape)?.7:1)-24;

let diamondTextContext=null;
export function diamondSingleLineWidth(node,font,ctx){
 const g=node.NodeParams,s=node.NodeStyleParams,text=node.label;
 if(g.shape!=='diamond'||node.NodeContentParams.kind!=='plain'||g.clip_path||s.mask_path||
    s.label_angle||!text||text!==text.trim()||/[\r\n\t]/.test(text))return null;
 // The middle 30% of a diamond contains a 70%-wide rectangular band.
 // Keep the entire line and its overhang inside that band and its border.
 const margin=s.border_width/2+1,bandHeight=(g.height-2)*.3-2*margin;
 const width=(g.width-2)*.7-2*margin,baseline=s.font_size*.35;
 if(width<=0||s.font_size*1.4>bandHeight)return null;
 const context=ctx??(typeof document==='undefined'?null:
  diamondTextContext??=document.createElement('canvas').getContext('2d'));
 if(!context)return null;
 context.font=`${s.font_weight} ${s.font_size}px ${font}`;
 const prior=context.textAlign;
 context.textAlign='left';
 const measured=context.measureText(text);
 context.textAlign=prior;
 const inkWidth=Math.max(measured.width,measured.width+2*(measured.actualBoundingBoxLeft??0),
  2*(measured.actualBoundingBoxRight??measured.width)-measured.width);
 const inkHeight=2*Math.max((measured.actualBoundingBoxAscent??0)-baseline,
  (measured.actualBoundingBoxDescent??0)+baseline);
 return measured.width>nodeLabelWidth(g)&&inkWidth<=width&&inkHeight<=bandHeight?width:null;
}

// Near-rectangular outlines can use more of their interior. Gate on ordered
// corner regions and validate each measured text line against the outline.
function rectangularPolygonLabel(n,font){
 const g=n.NodeParams,s=n.NodeStyleParams,size=s.font_size;
 if(g.shape!=='polygon'||g.vertices.length!==4||g.clip_path||s.mask_path||s.label_angle||
    n.NodeContentParams.kind!=='plain'||!n.label)return null;
 const corner=g.vertices.map(([x,y])=>y<.5?(x<.5?0:1):(x<.5?3:2));
 if(g.vertices.some(([x,y])=>Math.min(x,1-x)>.18||Math.min(y,1-y)>.18))return null;
 const orientation=(corner[1]-corner[0]+4)%4===1?1:-1;
 if(corner.some((value,i)=>value!==(corner[0]+i*orientation+4)%4))return null;

 const points=g.vertices.map(([x,y])=>[x*g.width,y*g.height]);
 const sides=points.map((a,i)=>[a,points[(i+1)%4]]);
 const x=g.width/2,y=g.height/2,inset=s.border_width/2+1;
 const crossings=sides.filter(([[,a],[,b]])=>(a<y)!==(b<y))
  .map(([[ax,ay],[bx,by]])=>ax+(bx-ax)*(y-ay)/(by-ay));
 const width=2*Math.min(x-Math.min(...crossings),Math.max(...crossings)-x)-2*inset;
 const context=typeof document==='undefined'?null:document.createElement('canvas').getContext('2d');
 if(context)context.font=s.font_weight+' '+size+'px '+font;
 const measure=text=>context?.measureText(text)??{
  width:estimatedCompartmentWidth(text,size,s.font_weight),fontBoundingBoxAscent:.8*size,fontBoundingBoxDescent:.2*size,
 };
 const fits=(line,base)=>{
  if(!line)return true;
  const metrics=measure(line);
  const left=x-Math.max(metrics.width/2,(metrics.actualBoundingBoxLeft??0)+metrics.width/2);
  const right=x+Math.max(metrics.width/2,(metrics.actualBoundingBoxRight??metrics.width)-metrics.width/2);
  const top=base-(metrics.actualBoundingBoxAscent??metrics.fontBoundingBoxAscent);
  const bottom=base+(metrics.actualBoundingBoxDescent??metrics.fontBoundingBoxDescent);
  return [[left,top],[left,bottom],[right,top],[right,bottom]].every(([px,py])=>
   sides.every(([[ax,ay],[bx,by]])=>orientation*((bx-ax)*(py-ay)-(by-ay)*(px-ax))>=
    Math.hypot(bx-ax,by-ay)*inset));
 };
 for(const candidate of [g.width-2*inset,width,width*.9,width*.8]){
  if(candidate<=nodeLabelWidth(g))break;
  const lines=wrapMeasured(n.label,candidate,text=>measure(text).width);
  const start=y-(lines.length-1)*size*.7+size*.35;
  if(lines.every((line,i)=>fits(line,start+i*size*1.4)))return {lines,inset};
 }
 return null;
}
const timerDurationPattern=new RegExp(schema.params.BpmnParams.duration.pattern);
export function validBpmnTimerDuration(value){return typeof value==='string'&&value.trim()===value&&timerDurationPattern.test(value);}
export function bpmnGatewayMarker(n){
 if(n.NodeContentParams.kind==='bpmn-parallel-gateway')return 'parallel';
 if(n.NodeContentParams.kind==='bpmn-inclusive-gateway')return 'inclusive';
 const bpmn=n.metadata.bpmn;
 return n.NodeContentParams.kind==='bpmn-gateway'&&(bpmn?.isMarkerVisible==='true'||
  typeof bpmn?.diId==='string'&&bpmn.isMarkerVisible!=='false')?'exclusive':null;
}
export function bpmnTaskTextOnly(n){
 const c=n.NodeContentParams;
 return c.kind==='bpmn-task'&&n.metadata.bpmn?.diId!==undefined&&!c.details&&!c.footer&&!c.stereotype;
}
const bpmnExternalKinds=new Set(['bpmn-start','bpmn-end','bpmn-timer-catch','bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway']);
export function bpmnExternalLabel(n){
 if(!n.label||!bpmnExternalKinds.has(n.NodeContentParams.kind))return null;
 const bpmn=n.metadata.bpmn,label=bpmn?.label,b=label?.bounds,origin=label?.origin;
 if(!b||!origin||![b.x,b.y,b.width,origin.x,origin.y].every(Number.isFinite)||b.width<=0){
  const imported=typeof bpmn?.diId==='string';
  if(!imported&&n.NodeContentParams.kind!=='bpmn-timer-catch')return null;
  const {width,height}=n.NodeParams,captionWidth=Math.max(width,140);
  const used=new Set(n.ports.map(port=>port.side));
  const side=imported?['bottom','top','left','right'].find(side=>!used.has(side))??'bottom':'bottom';
  const captionHeight=n.NodeStyleParams.font_size*1.4*n.label.split('\n').length;
  const x=side==='left'?-captionWidth-5:side==='right'?width+5:(width-captionWidth)/2;
  const y=side==='bottom'?height+5:side==='top'?-captionHeight-5:(height-captionHeight)/2;
  return {x,y,width:captionWidth,generated:imported};
 }
 return {x:b.x-origin.x,y:b.y-origin.y,width:b.width};
}

export function bpmnLabelObstacles(document,world,font){
 return document.nodes.flatMap(node=>{
  const label=bpmnExternalLabel(node);
  if(!label)return [];
  const at=world.get(key(node.id)),style=node.NodeStyleParams;
  const size=labelMeasure(node.label,style.font_size,style.font_family||font,style.font_weight,label.width);
  const width=Math.min(label.width,size.width-14);
  return [{x:at.x+label.x+(label.width-width)/2,y:at.y+label.y,width,height:size.height-6,id:node.id}];
 });
}

export function gradientVector(angle){
 const radians=angle*Math.PI/180,x=Math.cos(radians)/2,y=Math.sin(radians)/2;
 return [0.5-x,0.5-y,0.5+x,0.5+y];
}
export function fillStops(s,fallback){
 if(s.fill_stops.length)return s.fill_stops;
 return [[0,s.fill||fallback,s.fill_opacity],
  ...(s.fill_middle?[[s.fill_middle_position,s.fill_middle,(s.fill_opacity+s.fill_end_opacity)/2]]:[]),
  [1,s.fill_end,s.fill_end_opacity]];
}
export function gradientPaint(s){
 if(!s.fill_stops.length&&!s.fill_end)return null;
 if(s.fill_kind==='radial')return {tag:'radialGradient',attrs:{cx:'.5',cy:'.5',r:'.5'}};
 const [x1,y1,x2,y2]=gradientVector(s.fill_angle);
 return {tag:'linearGradient',attrs:{x1,y1,x2,y2}};
}
export function glowStyle(s){
 const drop=(x,y,r,c)=>c&&r>0?'drop-shadow('+x+'px '+y+'px '+r/2+'px '+c+')':null;
 const effects=[drop(s.shadow_x,s.shadow_y,s.shadow_radius,s.shadow_color),
  drop(0,0,s.halo_radius,s.halo_color),drop(0,0,s.glow_radius,s.glow_color)].filter(Boolean);
 return effects.length?effects.join(' '):undefined;
}
export function surfaceDefinitions(s,g,id,t){
 const defs=[];
 if(s.pattern_path&&s.pattern_opacity>0){
  const size=s.pattern_size;
  defs.push(`<pattern id="${id}-pattern" patternUnits="userSpaceOnUse" width="${size}" height="${size}"><path d="${scaleVector(s.pattern_path,size,size)}" fill="none" stroke="${s.pattern_color||t.accent}" stroke-width=".75" opacity="${s.pattern_opacity}"/></pattern>`);
 }
 if(s.mask_path){
  defs.push(`<mask id="${id}-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${g.width}" height="${g.height}"><path d="${scaleVector(s.mask_path,g.width,g.height)}" fill="white"/></mask>`);
 }
 if(s.stroke_end)defs.push(strokeDefinition(id+'-stroke',s.border_color||t.accent,s.stroke_end,0,0,g.width,g.height));
 return defs.join('');
}
export function strokeDefinition(id,first,last,x1,y1,x2,y2){
 if(x1===x2&&y1===y2)x2+=1;
 return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${first}"/><stop offset="1" stop-color="${last}"/></linearGradient>`;
}
const svgEffectMargin=s=>Math.max(40,(s.border_width??s.width??0)/2+4,
 (s.shadow_color?Math.max(Math.abs(s.shadow_x),Math.abs(s.shadow_y))+2*s.shadow_radius:0)+
 (s.halo_color?2*s.halo_radius:0)+(s.glow_color?2*s.glow_radius:0));
export const svgCaptionPadding=40;
export function nodeSVGLabel(node,font,ctx) {
 const g=node.NodeParams,s=node.NodeStyleParams,size=s.font_size,isGroup=g.shape==='group';
 const external=bpmnExternalLabel(node),polygon=external?null:rectangularPolygonLabel(node,font);
 const diamond=external?null:diamondSingleLineWidth(node,font,ctx);
 const lines=polygon?.lines??wrapped(isGroup?node.label.toUpperCase():node.label,
  external?.width??diamond??nodeLabelWidth(g),size,font,s.font_weight,ctx);
 const x=external?external.x+external.width/2:isGroup?14:g.width/2;
 const y=external?external.y+size:isGroup?10+size*.9:g.height/2-(lines.length-1)*size*.7+size*.35;
 return {lines,x,y,step:size*1.4,external,inset:polygon?.inset};
}

export function edgeSVGCaption(label,size,font,ctx=document.createElement('canvas').getContext('2d')) {
 const lines=wrapped(label,220,size,font,400,ctx);
 ctx.font=`${size}px ${font}`;
 const width=Math.min(240,Math.max(...lines.map(line=>ctx.measureText(line).width))+14);
 const step=size*1.4;
 return {lines,width,height:lines.length*step+6,step};
}

export function svg(d,includeMetadata=true,preparedRouting=null){validate(d);const routing=preparedRouting??(d.edges.some(e=>e.EdgeParams.routing==='orthogonal')?routeContext(d):null);const scope='de-svg-'+crypto.randomUUID(),world=positions(d),nodeIndex=new Map(d.nodes.map((n,i)=>[key(n.id),{n,i}])),edgeIndex=new Map(d.edges.map((e,i)=>[key(e.id),i])),t=theme(d),xs=d.nodes.map(n=>world.get(key(n.id)).x),ys=d.nodes.map(n=>world.get(key(n.id)).y),initialMinX=(xs.length?Math.min(...xs):0)-40,initialMinY=(ys.length?Math.min(...ys):0)-40,initialMaxX=(xs.length?Math.max(...d.nodes.map(n=>world.get(key(n.id)).x+n.NodeParams.width)):400)+40,initialMaxY=(ys.length?Math.max(...d.nodes.map(n=>world.get(key(n.id)).y+n.NodeParams.height)):300)+40;
 let minX=initialMinX,minY=initialMinY,maxX=initialMaxX,maxY=initialMaxY;
 const objects=[...d.edges.map(edge=>({edge,z:edge.EdgeParams.z_index})),...d.nodes.map(node=>({node,z:node.NodeParams.z_index+(node.NodeParams.shape==='group'?-100:0)}))].sort((a,b)=>a.z-b.z),defs=['<filter id="'+scope+'-shadow" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-opacity="0.08"/></filter>'],body=[];
 // Paint sibling wires before their captions. Explicit layer order and nodes
 // still occlude lower layers. Earlier connectors keep legible editable labels.
 let captionLayer=null;
 const captions=[];
 const flushCaptions=()=>{for(const caption of captions)body.push(caption);captions.length=0;};
 for(const item of objects){
 if(captions.length&&(!item.edge||item.z!==captionLayer))flushCaptions();
 if(item.edge){captionLayer=item.z;const e=item.edge,p=e.EdgeParams,s=e.EdgeStyleParams,from=nodeIndex.get(key(e.source)).n,to=nodeIndex.get(key(e.target)).n,[a,b]=edgePorts(e,from,world.get(key(from.id)),to,world.get(key(to.id)),d.LayoutParams),[path,x,y,route]=edgePath(e,a,b,same(from.id,to.id),routing),color=s.color||t.accent,marker=scope+'-arrow-'+edgeIndex.get(key(e.id)),font=s.font_family||t.font,stroke=marker+'-stroke';
 if(s.stroke_end)defs.push(strokeDefinition(stroke,color,s.stroke_end,a.x,a.y,b.x,b.y));
 // Engine paths use absolute M/L/Q/C coordinates. Their control-point hull
 // also bounds curves and self-loops, which have no orthogonal route record.
 const coordinates=route?.points?null:(path.match(/[-+]?(?:\d*\.?\d+)(?:[eE][-+]?\d+)?/g)||[]).map(Number);
 const footprint=route?.points??Array.from({length:coordinates.length/2},(_,i)=>({x:coordinates[i*2],y:coordinates[i*2+1]}));
 const margin=Math.max(svgEffectMargin(s),p.arrow_size+4);
 for(const point of footprint){minX=Math.min(minX,point.x-margin);minY=Math.min(minY,point.y-margin);maxX=Math.max(maxX,point.x+margin);maxY=Math.max(maxY,point.y+margin);}
 defs.push(`<marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${p.arrow_size}" markerHeight="${p.arrow_size}" orient="auto-start-reverse">${p.arrowhead==='circle'?`<circle cx="5" cy="5" r="4" fill="${color}"/>`:`<path d="M 0 0 L 10 5 L 0 10${p.arrowhead==='arrow'?'':' Z'}" fill="${p.arrowhead==='arrow'?'none':color}" stroke="${color}"/>`}</marker>`);
 body.push(`<path ${glowStyle(s)?`style="filter:${glowStyle(s)}"`:''} data-edge-id="${escape(JSON.stringify(e.id))}" d="${path}" fill="none" stroke="${s.stroke_end?`url(#${stroke})`:color}" stroke-width="${s.width}" opacity="${s.opacity}" stroke-dasharray="${s.dash==='dashed'?'7 5':s.dash==='dotted'?'2 4':''}" ${p.direction!=='undirected'&&p.arrowhead!=='none'?`marker-end="url(#${marker})"`:''} ${p.direction==='bidirectional'&&p.arrowhead!=='none'?`marker-start="url(#${marker})"`:''}/>`);
 if(e.label){const lx=x+p.label_offset_x,ly=y+p.label_offset_y;const {lines,width:w,height:h,step}=edgeSVGCaption(e.label,s.font_size,font);minX=Math.min(minX,lx-w/2-svgCaptionPadding);minY=Math.min(minY,ly-h/2-svgCaptionPadding);maxX=Math.max(maxX,lx+w/2+svgCaptionPadding);maxY=Math.max(maxY,ly+h/2+svgCaptionPadding);captions.push(`<g data-edge-label-id="${escape(JSON.stringify(e.id))}" opacity="${s.opacity}"><rect x="${lx-w/2}" y="${ly-h/2}" width="${w}" height="${h}" rx="5" fill="${t.node}" stroke="${t.grid}"/><text text-anchor="middle" font-size="${s.font_size}" fill="${s.label_color||color}" font-family="${escape(font)}">${lines.map((line,i)=>`<tspan x="${lx}" y="${ly-h/2+3+s.font_size+i*step}">${escape(line)}</tspan>`).join('')}</text></g>`);}
 }else{const n=item.node,g=n.NodeParams,s=n.NodeContentParams.kind==='bpmn-end'?{...n.NodeStyleParams,border_width:n.NodeStyleParams.border_width*3}:n.NodeStyleParams,p=world.get(key(n.id)),isGroup=g.shape==='group',font=s.font_family||t.font,size=s.font_size,paint=scope+'-paint-'+nodeIndex.get(key(n.id)).i,glow=glowStyle(s),gradient=gradientPaint(s),attrs=`fill="${gradient?`url(#${paint})`:s.fill||t.node}" fill-opacity="${gradient?1:s.fill_opacity}" stroke="${s.stroke_end?`url(#${paint}-stroke)`:s.border_color||t.accent}" stroke-width="${s.border_width}" stroke-dasharray="${s.border_style==='dashed'?'7 5':s.border_style==='dotted'?'2 4':''}"${isGroup?' opacity="0.55"':''}${glow?` style="filter:${glow}"`:s.shadow?` filter="url(#${scope}-shadow)"`:''}`;
 if(gradient){const {tag,attrs}=gradient;defs.push(`<${tag} id="${paint}" ${Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')}>${fillStops(s,t.node).map(([offset,color,alpha])=>`<stop offset="${offset}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')}</${tag}>`);}
 const margin=svgEffectMargin(s);
 minX=Math.min(minX,p.x-margin);minY=Math.min(minY,p.y-margin);
 maxX=Math.max(maxX,p.x+g.width+margin);maxY=Math.max(maxY,p.y+g.height+margin);
 if(n.ports.some(port=>port.label)){
  const measure=document.createElement('canvas').getContext('2d');measure.font=`9px ${font}`;
  for(const q of n.ports){
   if(!q.label)continue;
   const a=port(n,p,q.id,'source'),width=measure.measureText(q.label).width;
   const left=q.side==='right'?a.x-7-width:a.x+7;
   minX=Math.min(minX,left-40);maxX=Math.max(maxX,left+width+40);
   minY=Math.min(minY,a.y-54);maxY=Math.max(maxY,a.y+40);
  }
 }
 const stencil=stencilPaths(g,s.border_width/2),clipId=paint+'-clip';
 defs.push(surfaceDefinitions(s,g,paint,t));
 if(g.clip_path)defs.push(`<clipPath id="${clipId}"><path d="${scaleVector(g.clip_path,g.width,g.height)}"/></clipPath>`);
 let shape=stencil?`<path data-stencil="${g.shape}" d="${stencil.body}" ${attrs}/>${stencil.detail?`<path d="${stencil.detail}" ${attrs.replace(/fill="[^"]*" fill-opacity="[^"]*"/,'fill="none"')}/>`:''}`:g.shape==='ellipse'?`<ellipse cx="${g.width/2}" cy="${g.height/2}" rx="${g.width/2-s.border_width/2}" ry="${g.height/2-s.border_width/2}" ${attrs}/>`:g.shape==='diamond'?`<polygon points="${g.width/2},1 ${g.width-1},${g.height/2} ${g.width/2},${g.height-1} 1,${g.height/2}" ${attrs}/>`:`<rect x="${s.border_width/2}" y="${s.border_width/2}" width="${g.width-s.border_width}" height="${g.height-s.border_width}" rx="${g.shape==='roundrect'?s.radius:g.shape==='note'?Math.min(s.radius,3):0}" ${attrs}/>`;
 if(s.pattern_path&&s.pattern_opacity>0){const patterned=shape.split('/>')[0].replace(/fill="[^"]*" fill-opacity="[^"]*"/, `fill="url(#${paint}-pattern)"`) .replace(/ stroke="[^"]*"/,' stroke="none"').replace(/ (?:style|filter)="[^"]*"/,'').replace(/ data-stencil="[^"]*"/,'');shape+=patterned+'/>';}
 if(s.mask_path)shape=`<g mask="url(#${paint}-mask)">${shape}</g>`;
 if(g.clip_path)shape=`<g clip-path="url(#${clipId})">${shape}</g>`;
 if(n.NodeContentParams.kind==='bpmn-timer-catch'){
  const x=g.width/2,y=g.height/2,r=Math.min(g.width,g.height),stroke=s.border_color||t.accent;
  shape+=`<g data-bpmn-marker="timer" stroke="${stroke}" fill="none" stroke-width="2"><circle cx="${x}" cy="${y}" r="${r*.43}"/><circle cx="${x}" cy="${y}" r="${r*.21}"/><path d="M ${x} ${y-r*.13} V ${y} l ${r*.1} ${r*.06}"/></g>`;
 }
 const gatewayMarker=bpmnGatewayMarker(n);
 if(gatewayMarker){
  const x=g.width/2,y=g.height/2,r=Math.min(g.width,g.height)*.13;
  const path=gatewayMarker==='parallel'?
   `M ${x-r} ${y} H ${x+r} M ${x} ${y-r} V ${y+r}`:
   `M ${x-r} ${y-r} L ${x+r} ${y+r} M ${x+r} ${y-r} L ${x-r} ${y+r}`;
  if(gatewayMarker==='inclusive')shape+=`<circle data-bpmn-marker="inclusive" cx="${x}" cy="${y}" r="${r}" stroke="${s.border_color||t.accent}" stroke-width="2" fill="none"/>`;
  else shape+=`<path data-bpmn-marker="${gatewayMarker}" d="${path}" stroke="${s.border_color||t.accent}" stroke-width="2" fill="none"/>`;
 }
 const image=g.shape==='image'&&n.ImageParams.src;
 if(image)shape+=`<image href="${escape(n.ImageParams.src)}" width="${g.width}" height="${g.height}" preserveAspectRatio="xMidYMid ${n.ImageParams.fit==='contain'?'meet':'slice'}"><title>${escape(n.ImageParams.alt)}</title></image>`;
 const {lines,x:labelX,y:start,step:labelStep,external,inset}=nodeSVGLabel(n,font);
 const clip=scope+'-clip-'+nodeIndex.get(key(n.id)).i,clipX=inset??8,clipY=inset??4;
 defs.push(`<clipPath id="${clip}"><rect x="${clipX}" y="${clipY}" width="${g.width-2*clipX}" height="${g.height-2*clipY}"/></clipPath>`);
 if(image&&n.label){
  const {width,height}=labelMeasure(n.label,size,font,s.font_weight,g.width-24);
  shape+=`<rect data-image-label-background="" x="${(g.width-width)/2}" y="${(g.height-height)/2}" width="${width}" height="${height}" rx="4" fill="${s.fill||t.node}" clip-path="url(#${clip})"/>`;
 }
 if(external){minX=Math.min(minX,p.x+external.x-40);minY=Math.min(minY,p.y+external.y-40);maxX=Math.max(maxX,p.x+external.x+external.width+40);maxY=Math.max(maxY,p.y+external.y+lines.length*size*1.4+40);}
 const sections=contentSections(n,t);if(sections.length)defs.push(`<clipPath id="${clip}-body"><rect x="0" y="0" width="${g.width}" height="${g.height}"/></clipPath>`);const content=sections.map((v,j)=>`${j?`<line x1="0" y1="${v.y}" x2="${g.width}" y2="${v.y}" stroke="${s.border_color||t.accent}" stroke-width="${s.border_width}"/>`:''}<text data-content-role="${v.role}" text-anchor="${v.role==='header'?'middle':'start'}" font-family="${escape(font)}" font-size="${size}" font-weight="${v.role==='header'?s.font_weight:400}" fill="${s.color||t.foreground}">${v.lines.map((line,i)=>`<tspan x="${v.role==='header'?g.width/2:(v.padding?.x??12)}" y="${v.y+(v.padding?.top??8)+size+i*size*1.4}">${escape(line)}</tspan>`).join('')}</text>`).join('');const label=lines.map((line,i)=>`<tspan x="${labelX}" y="${start+i*labelStep}">${escape(line)}</tspan>`).join('');body.push(`<g data-node-id="${escape(JSON.stringify(n.id))}" transform="translate(${p.x} ${p.y})" opacity="${s.opacity}">${shape}<text ${s.label_angle&&!external&&!isGroup&&!sections.length?`transform="rotate(${s.label_angle} ${g.width/2} ${g.height/2})"`:''} ${external?'':'clip-path="url(#'+clip+')"'} text-anchor="${isGroup?'start':'middle'}" font-family="${escape(font)}" font-size="${size}" font-weight="${s.font_weight}" fill="${s.color||t.foreground}">${sections.length?'':label}</text>${sections.length?`<g clip-path="url(#${clip}-body)">${content}</g>`:''}${n.ports.map(q=>{const a=port(n,{x:0,y:0},q.id,'source');return `<circle cx="${a.x}" cy="${a.y}" r="3" fill="${t.accent}"/><text x="${a.x+(q.side==='right'?-7:7)}" y="${a.y-5}" text-anchor="${q.side==='right'?'end':'start'}" font-size="9" font-family="${escape(font)}" fill="${t.muted}">${escape(q.label)}</text>`;}).join('')}</g>`);
 }}flushCaptions();return `<svg xmlns="http://www.w3.org/2000/svg" width="${maxX-minX}" height="${maxY-minY}" viewBox="${minX} ${minY} ${maxX-minX} ${maxY-minY}" style="background:${t.background}" role="img"><title>${escape(d.title)}</title>${includeMetadata?'<metadata>'+escape(stringifyData(d))+'</metadata>':''}<defs>${defs.join('')}</defs>${body.join('')}</svg>`;
}


// Coordinates live in the existing node box. Each arc is at most a quarter turn.
export function sectorSegments(start,sweep,inner){
 const arc=(r,from,delta)=>{
  const count=Math.ceil(Math.abs(delta)/90),step=delta*Math.PI/(180*count);
  const point=a=>[.5+r*Math.cos(a),.5+r*Math.sin(a)];
  const segments=[['M',...point(from*Math.PI/180)]];
  for(let i=0;i<count;i++){
   const a=from*Math.PI/180+i*step,b=a+step,k=4/3*Math.tan(step/4)*r;
   const [x,y]=point(a),[u,v]=point(b);
   segments.push(['C',x-k*Math.sin(a),y+k*Math.cos(a),u+k*Math.sin(b),v-k*Math.cos(b),u,v]);
  }
  return segments;
 };
 const outer=arc(.5,start,sweep);
 if(inner>0){
  const reverse=arc(inner/2,start+sweep,-sweep);
  reverse[0][0]=sweep===360?'M':'L';
  if(sweep===360)outer.push(['Z']);
  outer.push(...reverse);
 }else if(sweep!==360)outer.push(['L',.5,.5]);
 return [...outer,['Z']];
}
export function stencilPaths(g,inset=1){
 if(g.shape==='path')return {body:scaleVector(g.path||starterPath,g.width,g.height)};
 if(g.shape==='sector'){
  const body=sectorSegments(g.sector_start??0,g.sector_sweep??90,g.sector_inner??.7)
   .map(([op,...p])=>[op,...p.map((v,i)=>v*(i%2?g.height:g.width))].join(' ')).join(' ');
  return {body};
 }
 if(g.shape==='polygon'&&g.vertices?.length)return {body:g.vertices.map(([x,y],i)=>(i?'L ':'M ')+(x*g.width)+' '+(y*g.height)).join(' ')+' Z'};
 if(!contouredStencil(g.shape)&&!['document','database','subprocess','internal-storage'].includes(g.shape))return null;
 const l=inset,t=inset,r=g.width-inset,b=g.height-inset,m=g.width/2;
 const w=r-l,h=b-t;
 if(g.shape==='cloud'){
  const sx=w/cloudUnit,sy=h/cloudUnit;
  const arcs=cloudArcs.map(a=>'A '+(a.rx*sx)+' '+(a.ry*sy)+' 0 '+(a.length>Math.PI?1:0)+' 1 '+(l+a.x*sx)+' '+(t+a.y*sy));
  return {body:'M '+(l+3900*sx)+' '+(t+14370*sy)+' '+arcs.join(' ')+' Z'};
 }
 if(Object.hasOwn(flowchartPolygons,g.shape)){
  return {body:flowchartPolygons[g.shape].map(([x,y],i)=>(i?'L ':'M ')+(l+x*w)+' '+(t+y*h)).join(' ')+' Z'};
 }
 if(g.shape==='terminator'){
  const rx=w*3475/21600,ry=h/2;
  return {body:`M ${l+rx} ${t} H ${r-rx} A ${rx} ${ry} 0 0 1 ${r-rx} ${b}
    H ${l+rx} A ${rx} ${ry} 0 0 1 ${l+rx} ${t} Z`};
 }
 if(g.shape==='subprocess'||g.shape==='internal-storage'){
  const bar=l+w/8;
  const detail=`M ${bar} ${t} V ${b}`+(g.shape==='subprocess'?` M ${r-w/8} ${t} V ${b}`:` M ${l} ${t+h/8} H ${r}`);
  return {body:`M ${l} ${t} H ${r} V ${b} H ${l} Z`,detail};
 }
 if(g.shape==='database'){
  const lip=t+h*.18,foot=b-h*.18;
  return {body:`M ${l} ${lip} C ${l} ${t-h*.06} ${r} ${t-h*.06} ${r} ${lip}
    L ${r} ${foot} C ${r} ${b+h*.06} ${l} ${b+h*.06} ${l} ${foot} Z`,
    detail:`M ${l} ${lip} C ${l} ${lip+h*.24} ${r} ${lip+h*.24} ${r} ${lip}`};
 }
 return {body:`M ${l} ${t} H ${r} V ${b-h*.14}
    C ${r-w*.18} ${b-h*.26} ${m+w*.10} ${b} ${m} ${b}
    S ${l+w*.13} ${b-h*.10} ${l} ${b-h*.10} Z`};
}

export function semanticNode(n){
 const {shape,vertices,path}=n.NodeParams;
 if((shape==='path')!==Boolean(path))fail('Path shapes require path commands; other shapes must leave path empty');
 if(shape==='polygon'){
  const area=vertices.reduce((sum,[x,y],i)=>{const [a,b]=vertices[(i+1)%vertices.length];return sum+x*b-y*a;},0);
  if(vertices.length<3||Math.abs(area)<1e-8)fail('Polygon requires at least three vertices and nonzero area');
 }else if(vertices.length)fail('Vertices require polygon shape');
 const c=n.NodeContentParams,k=c.kind,s=n.NodeParams.shape,bodies=['details','footer','stereotype'].some(v=>c[v]);if(k==='plain'&&bodies)fail('Technical content requires an explicit semantic kind');if(k!=='plain'){const duration=n.metadata?.bpmn?.timerDuration;if(duration!==undefined&&(k!=='bpmn-timer-catch'||!validBpmnTimerDuration(duration)))fail('BPMN timer requires a positive literal day/time duration');const wanted=['bpmn-start','bpmn-end','bpmn-timer-catch'].includes(k)?'ellipse':['bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway'].includes(k)?'diamond':null;if(wanted?s!==wanted:!['rectangle','roundrect'].includes(s))fail('Semantic kind is incompatible with node shape');if(wanted&&bodies)fail('Event and gateway bodies cannot contain compartments');if(['bpmn-start','bpmn-end','bpmn-timer-catch'].includes(k)&&n.NodeParams.width!==n.NodeParams.height)fail('BPMN events require equal width and height');}}
export function semanticEdges(d){const starts=new Set(),ends=new Set();for(const n of d.nodes){const k=n.NodeContentParams.kind;if(k==='bpmn-start')starts.add(key(n.id));else if(k==='bpmn-end')ends.add(key(n.id));}if(!starts.size&&!ends.size)return;for(const e of d.edges){const a=key(e.source),b=key(e.target);if(ends.has(a)||starts.has(b)||(starts.has(a)||ends.has(b))&&e.EdgeParams.direction!=='directed')fail('BPMN end cannot have outgoing links; start cannot have incoming links');}}

export function compartmentText(n){
 const c=n.NodeContentParams;
 if(bpmnTaskTextOnly(n)||!['uml-class','uml-component','erd-entity','service','bpmn-task'].includes(c.kind))return [];
 return [['header',contentHeader(c,n.label)],...['details','footer'].filter(k=>c[k]).map(k=>[k,c[k]])];
}

export function contentSections(n,t){
 const values=compartmentText(n);
 if(!values.length)return [];
 const s=n.NodeStyleParams,g=n.NodeParams,size=s.font_size,font=s.font_family||t.font,w=g.width-24;
 // Use the same bounded explicit-line fit in both native PowerPoint exporters.
 // An unwrapped ordinary layout must already exceed the frame before this
 // can change anything. Restrict estimates to an explicit portable face.
 if(s.font_family?.trim().toLowerCase()==='arial'&&values.length>1){
  const step=size*1.4,lines=values.map(([,text])=>text.split('\n')),
   ordinary=lines.reduce((sum,rows,i)=>sum+Math.max(i?0:40,rows.length*step+16),0),
   padX=Math.max(1,s.border_width),amount=(lines.flat().length*step+(values.length-1)*s.border_width),
   padY=Math.min(8,(g.height-amount)/(2*values.length));
  if(ordinary>g.height+.01&&padY>=1&&compactLinesFit(lines,g.width-2*padX,size,s.font_weight)){
   let y=0;
   return values.map(([role,text],i)=>{
    const divider=i?s.border_width:0,height=lines[i].length*step+2*padY+divider;
    const part={role,text,lines:lines[i],y,height,padding:{x:padX,top:padY+divider,bottom:padY}};
    y+=height;return part;
   });
  }
 }
 let y=0;
 return values.map(([role,text])=>{
  const weight=role==='header'?n.NodeStyleParams.font_weight:400,
   lines=typeof document==='undefined'?wrapMeasured(text,w,value=>estimatedCompartmentWidth(value,size,weight)):wrapped(text,w,size,font,weight),
   height=Math.max(role==='header'?40:0,lines.length*size*1.4+16),v={role,text,lines,y,height};
  y+=height;
  return v;
 });
}

// Portable Arial regular/bold envelope shared with the two native exports.
const compactCardAdvances=new Map(schema.compactCardArial.flatMap(([characters,advance])=>
 [...characters].map(character=>[character,advance])));
function compactLinesFit(lines,width,size,weight){
 if(!lines.every(rows=>rows.every(line=>[...line].reduce((sum,character)=>
  sum+(compactCardAdvances.get(character)??Infinity),0)*size<=width)))return false;
 if(typeof document==='undefined')return true;
 const context=document.createElement('canvas').getContext('2d');
 return lines.every((rows,i)=>{
  context.font=(i?400:weight)+' '+size+'px Arial';
  return rows.every(line=>{
   const measured=context.measureText(line);
   return Math.max(measured.width,measured.actualBoundingBoxRight)+Math.max(0,measured.actualBoundingBoxLeft)<=width;
  });
 });
}

export function connectionContext(d,index=null){index=index||new Map(d.nodes.map(n=>[key(n.id),n]));const ports=new Map(),connections=new Map();for(const n of d.nodes)for(const p of n.ports)ports.set(key(n.id)+'/'+p.id,p);if(ports.size)for(const e of d.edges){const touched=new Set();for(const role of ['source','target']){const name=e.EdgeParams[role+'_port'];if(name!==null)touched.add(key(e[role])+'/'+name);}for(const k of touched){if(!connections.has(k))connections.set(k,new Set());connections.get(k).add(key(e.id));}}
 const error=(source,target,sourcePort=null,targetPort=null,ignoreEdge=null)=>{if(!index.has(key(source))||!index.has(key(target)))return 'Unknown connection endpoint';const chosen=[];for(const [role,id,name]of [['source',source,sourcePort],['target',target,targetPort]]){let p=null;if(name!==null){const k=key(id)+'/'+name;p=ports.get(k);if(!p||p.direction===(role==='source'?'input':'output'))return 'Unknown or incompatible endpoint port';const used=connections.get(k),count=(used?.size||0)-(ignoreEdge!==null&&used?.has(key(ignoreEdge))?1:0);if(p.max_connections!==null&&count+1>p.max_connections)return 'Port capacity exceeded: '+name;}chosen.push(p);}if(chosen[0]?.value_type&&chosen[1]?.value_type&&chosen[0].value_type!==chosen[1].value_type)return 'Declared port value types must match';return null;};return{index,ports,connections,error};}
export function validatePortConnections(d,index=null){if(!d.nodes.some(n=>n.ports.some(p=>p.value_type||p.max_connections!==null)))return;const context=connectionContext(d,index);for(const e of d.edges){const error=context.error(e.source,e.target,e.EdgeParams.source_port,e.EdgeParams.target_port,e.id);if(error)fail(error);}}
export function contentHeader(c,label){const tag=c.stereotype||(c.kind==='uml-component'?'component':'');return(tag?String.fromCharCode(171)+tag+String.fromCharCode(187)+'\n':'')+label;}
