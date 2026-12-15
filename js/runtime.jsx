import {readingLayout} from './reading-layout.js';
import {makeStore} from './store';
import {createOperator} from './operator';
import {publicationPanel,publicationReader} from './publication-reader';
import {publicationReview} from './publication-review';
import {editNodePorts,portConnectionCounts,renamePort} from './port-edit';

import {browserLayoutSolver} from './browser-layout';
import {printPublicationNavigation,separatePrintShadows} from './print-publication';

import {importInterchange,exportInterchange} from './interchange';
import {validateBpmn} from './bpmn';
import {traceBpmn} from './bpmn-trace';
import {BpmnScenario} from './BpmnScenario';
import {MotionExtension,attachMotionHost} from './MotionExtension';
import {motionField} from './motion';
import {projectScene} from './projection';
import {bpmnExternalLabel,bpmnGatewayMarker,bpmnTaskTextOnly} from './model';
import {importVsdx,vsdxLimit,vsdxPageNames} from './vsdx';

import React,{memo,createContext,useContext,useMemo,useCallback,useEffect,useId,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';

import {arrangeGraph} from './layout';
import {arrangeForSlide} from './slide-layout';
import {matchesEditSource} from './edit-source';
import {reviewedReconstructionMetadata} from './reconstruction-review';
import {canonicalRoutes,routeOverlaps,routeCrossings} from './route-review';
import {captionReview} from './caption-review';

import {createRoot} from 'react-dom/client';

import {flushSync} from 'react-dom';

import {ReactFlow,ReactFlowProvider,Handle,Position,MarkerType,NodeResizer,Background,Controls,MiniMap,BaseEdge,EdgeLabelRenderer,ConnectionMode,useStore,useStoreApi,useUpdateNodeInternals,getViewportForBounds} from '@xyflow/react';
import {getEdgePosition,getElevatedEdgeZIndex,getNodesInside,isEdgeVisible} from '@xyflow/system';

import {makeTemplate,templateLabel,templateGroups} from './templates';
import {baseLayer,layersOf,placeOnLayer,layerView} from './desktop-layers';
import {viewportAfterResize} from './desktop-viewport';
import {NavigationPanel,navigationBounds,navigationIndex,navigationProjection} from './desktop-navigation';
import {LayerPanel} from './LayerPanel';
import {connectedShape,connectionSide} from './connected-shape';
import {insertStep,moveSection,moveStep,removeStep,reorderStep,replaceShape,replacementShapes,resizeNode,stepEndpoints} from './process-edit';
import {schema,clone,key,fail,defaults,validate,carryMovedGroupRoutes,moveOwnedNodes,moveOwnedViewport,parseJSON,parseData,projectionKey,nodeOrderKey,equalNative,stringifyData,newNode,newEdge,positions,clearBoxPosition,rename,update,remove,group,ungroup,duplicate,arrange,align,fitContainers,fitLabels,editSelection,sectionOwner,separateCaptions,copyFragment,pasteFragment,defaultSides,theme,edgePath,routeContext,edgePorts,radialSides,portPoint,contouredStencil,labelMeasure,contentSections,compartmentText,connectionContext,code,svg,stencilPaths,gradientPaint,fillStops,glowStyle,scaleVector,starterPath,diamondSingleLineWidth} from './model';

export {validate,parseJSON,code,svg};

export function desktopPublicationSvg(diagram){
 const layers=layerView(diagram);
 return svg(layers?{...diagram,
  nodes:diagram.nodes.filter(node=>layers.nodes.get(key(node.id)).visible),
  edges:diagram.edges.filter(edge=>layers.edges.get(key(edge.id)).visible)}:diagram,false);
}

// Diagnose centerlines of the paths in the exact SVG used for the preview.
export function measureRenderedRoutes(edges,drawing){
 const document={edges};
 const nativeEdges=new Map(edges.map(edge=>[key(edge.id),edge]));
 const routes=[];
 let painted=0;
 for(const path of drawing.querySelectorAll('path[data-edge-id]')){
  const id=JSON.parse(path.getAttribute('data-edge-id')),edge=nativeEdges.get(key(id));
  const style=getComputedStyle(path);
  if(!edge||style.stroke==='none'||parseFloat(style.strokeOpacity)===0||
     parseFloat(style.strokeWidth)===0||parseFloat(style.opacity)===0||
     style.visibility!=='visible'||style.display==='none')continue;
  painted++;
  if(routes.length<2000)routes.push({id,path:path.getAttribute('d')??'',selfLoop:key(edge.source)===key(edge.target)});
 }
 // Report a bounded sample while keeping measured totals for dense frame proposals.
 const budget=edges.length<=150?{pairLimit:1200,workLimit:250000}:{};
 const crossings=routeCrossings(document,routes,budget);
 const crossingPairs=crossings.pairs.slice(0,128).map(({ids,points})=>({
  ids,points:points.slice(0,8),...(points.length>8?{pointsOmitted:points.length-8}:{})
 }));
 const crossingPointCount=crossings.pairs.reduce((sum,pair)=>sum+pair.points.length,0);
 const processed=crossings.assessed+crossings.unassessed;
 const reviewed=routes.slice(0,processed);
 const overlaps=routeOverlaps(document,reviewed),fanChannels=routeOverlaps(document,reviewed,{fans:true});
 return {
  total:edges.length,strokedPaths:painted,assessed:crossings.assessed,
  unsupported:crossings.unassessed,omitted:painted-processed,
  crossingPairs,sharedPairs:overlaps.pairs,crossingPointCount,
  crossingPairCount:crossings.pairs.length,sharedPairCount:overlaps.pairs.length,
  crossingPairsOmitted:crossings.pairs.length-crossingPairs.length,
  crowdedChannelPairCount:fanChannels.pairs.length,
  crowdedChannelSearchComplete:fanChannels.complete&&processed===painted,
  crossingSearchComplete:crossings.complete&&processed===painted,
  sharedSearchComplete:overlaps.complete&&processed===painted,
 };
}

const sides={left:Position.Left,right:Position.Right,top:Position.Top,bottom:Position.Bottom};

const uuid=prefix=>prefix+'-'+crypto.randomUUID();
const nodeIdentity=id=>typeof id==='number'?'numeric node '+id:'node '+id;
const yieldToBrowser=()=>globalThis.scheduler?.yield?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0));

function printPreview(diagram,root){
 if(root&&!root.dispatchEvent(new CustomEvent('diagramengine:print-preview',{bubbles:true,cancelable:true})))return;
 const preview=window.open('','_blank');
 if(!preview)fail('Allow pop-ups to open the diagram print preview');
 try{
  preview.opener=null;
  renderPrintSheets(diagram,preview.document);
 }catch(error){preview.close();throw error;}
}

export function renderPrintSheets(diagram,doc=document,visibleLayers=false){
  doc.documentElement.lang='en';
  doc.title=diagram.title+' — Print preview';
  doc.head.append(Object.assign(doc.createElement('meta'),{name:'viewport',content:'width=device-width,initial-scale=1'}));
  const element=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const style=element('style'),toolbar=element('header'),sheet=element('main'),title=element('h1',diagram.title);
  const diagrams=diagram.format==='DiagramEngineDocument'?diagram.pages:[diagram];
  const pictures=diagrams.map(page=>{
   const parsed=new DOMParser().parseFromString(visibleLayers?desktopPublicationSvg(page):svg(page,false),'image/svg+xml');
   if(parsed.documentElement.localName!=='svg')fail('Could not prepare the printable diagram');
   const picture=doc.importNode(parsed.documentElement,true);
   separatePrintShadows(picture);
   picture.setAttribute('role','img');
   picture.setAttribute('aria-label',page.title);
   return picture;
  });
  const navigation=printPublicationNavigation(diagrams,pictures,doc);
  const orientations=pictures.map(picture=>{
   const [,,width,height]=picture.getAttribute('viewBox').split(' ').map(Number);
   return width>=height?'Landscape':'Portrait';
  });
  const paper=element('select'),orientation=element('select'),button=element('button','Print / Save as PDF');
  const matchPages='Match each page';
  const choices=diagrams.length===1?['Landscape','Portrait']:[matchPages,'Landscape','Portrait'];
  for(const [control,label,options] of [[paper,'Paper size',['A4','Letter']],[orientation,'Orientation',choices]]){
   const field=element('label',label+' ');
   for(const choice of options)control.append(element('option',choice));
   field.append(control);
   toolbar.append(field);
  }
  orientation.value=diagrams.length===1?orientations[0]:matchPages;
  if(pictures.some(picture=>picture.querySelector('[filter], [style*="drop-shadow"]'))){
   const effects=element('input'),field=element('label');
   effects.type='checkbox';
   effects.checked=true;
   effects.addEventListener('change',()=>doc.body.classList.toggle('de-print-line-art',!effects.checked));
   field.append(effects,doc.createTextNode(' Include shadows and glow'));
   toolbar.append(field);
  }
  function layout(){
   const [short,long]=paper.value==='A4'?[210,297]:[215.9,279.4];
   const paperRules=[['landscape',long-24,short-25],['portrait',short-24,long-25]].map(([direction,width,height])=>`
    @page diagram-${direction} { size: ${paper.value} ${direction}; margin: 12mm; }
    main.${direction} { page: diagram-${direction}; --sheet-width: ${width}mm; --sheet-height: ${height}mm; --sheet-ratio: ${width} / ${height}; }
   `).join('');
   for(const [i,page] of sheets.entries())
    page.className=(orientation.value===matchPages?orientations[i]:orientation.value).toLowerCase();
   style.textContent=`
    ${paperRules}
    * { box-sizing: border-box; }
    body { margin: 0; font: 15px system-ui, sans-serif; color: #17253a; background: #edf1f6; }
    header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 12px 20px; background: white; }
    button, select { padding: 7px 10px; font: inherit; }
    main { display: grid; grid-template-rows: auto minmax(0,1fr); gap: 4mm;
           width: min(calc(100% - 24px),var(--sheet-width)); aspect-ratio: var(--sheet-ratio);
           padding: 8mm; margin: 12px auto; background: white; }
    h1 { margin: 0; font-size: 18px; overflow-wrap: anywhere; }
    .de-print-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
    .de-print-heading nav { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; }
    .de-print-heading a { color: #254d77; text-decoration: underline; }
    svg { display: block; width: 100%; height: 100%; min-height: 0; print-color-adjust: exact; }
    .de-print-line-art svg [filter], .de-print-line-art svg [style*="drop-shadow"] { filter: none !important; }
    .de-print-line-art svg [data-de-print-shadow] { display: none; }
    @media print {
     body { background: white; }
     header { display: none; }
     main { width: var(--sheet-width); height: var(--sheet-height); margin: 0; padding: 0; break-after: page; }
     main:last-child { break-after: auto; }
    }`;
  }
  paper.addEventListener('change',layout);
  orientation.addEventListener('change',layout);
  button.addEventListener('click',()=>doc.defaultView.print());
  toolbar.append(button);
  const sheets=pictures.map((picture,i)=>{
   const page=i===0?sheet:element('main');
   const heading=diagrams.length===1?title:element('h1',diagrams[i].title);
   page.append(navigation?navigation(page,heading,i):heading,picture);
   return page;
  });
  doc.head.append(style);
  doc.body.replaceChildren(toolbar,...sheets);
  layout();
}
function download(name,body,type='text/plain'){const blob=body instanceof Blob?body:new Blob([body],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

function html(doc,mode="author"){const css=document.querySelector('[data-diagramengine-assets=style]'),js=document.querySelector('[data-diagramengine-assets=runtime]');if(!css||!js)fail('Standalone export requires tagged shared Assets; use host Export otherwise');const payload=stringifyData(doc).replaceAll('<','\\u003c');return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DiagramEngine</title><body style="margin:0"><style data-diagramengine-assets="style">'+css.textContent+'</style><script data-diagramengine-assets="runtime">'+js.textContent.replaceAll('</script','<\/script')+'</script><section class="diagramengine-embed"><div data-de-mount></div><script type="application/json" data-de-value>'+payload+'</script><script>(()=>{const w=document.currentScript.closest(".diagramengine-embed");DiagramEngineRuntime.mount(w.querySelector("[data-de-mount]"),w.querySelector("[data-de-value]").textContent,{mode:'+JSON.stringify(mode)+'});})();</script></section></body></html>';}

export async function desktopPublicationPng(doc){return png(doc,desktopPublicationSvg(doc));}
async function png(doc,markup=null){if(doc.nodes.some(n=>n.ImageParams.src.startsWith('https://')))fail('PNG requires inline raster images; linked HTTPS images remain external');const text=markup??svg(doc),url=URL.createObjectURL(new Blob([text],{type:'image/svg+xml'}));try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('SVG rasterization failed'));image.src=url;});if(image.width*image.height*4>16000000)fail('PNG exceeds 16 million pixels; use SVG');const canvas=document.createElement('canvas');canvas.width=image.width*2;canvas.height=image.height*2;const ctx=canvas.getContext('2d');ctx.scale(2,2);ctx.fillStyle=theme(doc).background;ctx.fillRect(0,0,image.width,image.height);ctx.drawImage(image,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve));if(!blob)fail('PNG encoding failed');return blob;}finally{URL.revokeObjectURL(url);}}



const Shape=({g,s,t,paint})=>{
 const gradient=gradientPaint(s),Gradient=gradient?.tag,glow=glowStyle(s),stencil=stencilPaths(g,s.border_width/2);
 const geometry=stencil?['path',{d:stencil.body,'data-stencil':g.shape}]:g.shape==='ellipse'?
  ['ellipse',{cx:g.width/2,cy:g.height/2,rx:Math.max(0,g.width/2-s.border_width/2),ry:Math.max(0,g.height/2-s.border_width/2)}]:g.shape==='diamond'?
  ['polygon',{points:`${g.width/2},1 ${g.width-1},${g.height/2} ${g.width/2},${g.height-1} 1,${g.height/2}`}]:
  ['rect',{x:s.border_width/2,y:s.border_width/2,width:Math.max(0,g.width-s.border_width),height:Math.max(0,g.height-s.border_width),rx:g.shape==='roundrect'?s.radius:g.shape==='note'?Math.min(s.radius,3):0}];
 const [Tag,shape]=geometry,clipId=paint+'-clip',pattern=s.pattern_path&&s.pattern_opacity>0;
 const attrs={fill:gradient?`url(#${paint})`:s.fill||t.node,fillOpacity:gradient?1:s.fill_opacity,
  stroke:s.stroke_end?`url(#${paint}-stroke)`:s.border_color||t.accent,strokeWidth:s.border_width,
  strokeDasharray:s.border_style==='dashed'?'7 5':s.border_style==='dotted'?'2 4':undefined};
 return <svg className="de-node-shape" viewBox={` 0 0 ${g.width} ${g.height}`} preserveAspectRatio="none" aria-hidden="true" style={{filter:glow}}>
  {(Gradient||g.clip_path||pattern||s.mask_path||s.stroke_end)&&<defs>
   {g.clip_path&&<clipPath id={clipId}><path d={scaleVector(g.clip_path,g.width,g.height)}/></clipPath>}
   {Gradient&&<Gradient id={paint} {...gradient.attrs}>{fillStops(s,t.node).map(([offset,color,alpha])=><stop key={offset} offset={offset} stopColor={color} stopOpacity={alpha}/>)}</Gradient>}
   {pattern&&<pattern id={paint+'-pattern'} patternUnits="userSpaceOnUse" width={s.pattern_size} height={s.pattern_size}><path d={scaleVector(s.pattern_path,s.pattern_size,s.pattern_size)} fill="none" stroke={s.pattern_color||t.accent} strokeWidth=".75" opacity={s.pattern_opacity}/></pattern>}
   {s.mask_path&&<mask id={paint+'-mask'} maskUnits="userSpaceOnUse" x="0" y="0" width={g.width} height={g.height}><path d={scaleVector(s.mask_path,g.width,g.height)} fill="white"/></mask>}
   {s.stroke_end&&<linearGradient id={paint+'-stroke'} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={g.width} y2={g.height}><stop offset="0" stopColor={s.border_color||t.accent}/><stop offset="1" stopColor={s.stroke_end}/></linearGradient>}
  </defs>}
  <g clipPath={g.clip_path?`url(#${clipId})`:undefined} mask={s.mask_path?`url(#${paint}-mask)`:undefined}>
   <Tag {...shape} {...attrs} style={['sector','path'].includes(g.shape)?{pointerEvents:!gradient&&s.fill_opacity===0?'visibleStroke':'visiblePainted'}:undefined}/>
   {stencil?.detail&&<path d={stencil.detail} {...attrs} fill="none"/>}
   {pattern&&<Tag {...shape} data-stencil={undefined} fill={`url(#${paint}-pattern)`} stroke="none" pointerEvents="none"/>}
  </g>
 </svg>;
};

function PaletteStencil({shape}){
 const {body,detail}=stencilPaths({shape,width:36,height:22,vertices:starterVertices},2);
 return <><path d={body}/>{detail&&<path d={detail} fill="none"/>}</>;
}

const starterVertices=[[.16,0],[.84,0],[1,.5],[.84,1],[.16,1],[0,.5]];
const technicalKinds=schema.params.NodeContentParams.kind.choices.filter(v=>v!=='plain'),elementName=v=>({path:'Vector path',sector:'Curved sector',polygon:'Custom polygon','uml-class':'UML class','uml-component':'UML component','erd-entity':'ERD entity','bpmn-start':'BPMN start','bpmn-end':'BPMN end','bpmn-timer-catch':'BPMN timer catch event','bpmn-gateway':'BPMN exclusive gateway','bpmn-parallel-gateway':'BPMN parallel gateway','bpmn-inclusive-gateway':'BPMN inclusive gateway','bpmn-task':'BPMN task',service:'Service',terminator:'Start / end','input-output':'Data input / output',subprocess:'Predefined process','internal-storage':'Internal storage',preparation:'Preparation','off-page':'Off-page connector',cloud:'Cloud','manual-input':'Manual input','manual-operation':'Manual operation'}[v]||v);

const paletteKinds=[...schema.params.NodeParams.shape.choices,...technicalKinds];
const paletteNames=new Map(paletteKinds.map(type=>[type,(type+' '+elementName(type)).toLowerCase()]));

const shapeCategories = {
 'Flowchart':['terminator','roundrect','rectangle','diamond','input-output','manual-operation','document','subprocess','off-page'],
 'Architecture':['service','database','internal-storage','cloud','group','uml-component','erd-entity'],
 'Process':['bpmn-start','bpmn-task','bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway','bpmn-timer-catch','bpmn-end'],
 'Technical drawing':['path','polygon','sector','ellipse','rectangle','image','note']
};
const knownTemplates = new Set(Object.values(templateGroups).flat());
function ShapePalette({editable,createNode,desktop=false,template,recent=[]}){
 const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[favorites,setFavorites]=useState(()=>{
  if(!desktop)return [];
  try{const saved=JSON.parse(localStorage.getItem('diagramengine-studio-favorite-shapes'));
   return Array.isArray(saved)?paletteKinds.filter(type=>saved.includes(type)):[];
  }catch{return [];}
 }),strip=useRef(null);
 const recommended=useMemo(()=>knownTemplates.has(template)?[...new Set(makeTemplate(template).nodes.map(node=>
  technicalKinds.includes(node.NodeContentParams.kind)?node.NodeContentParams.kind:node.NodeParams.shape))]:[],[template]);
 const collections={'All shapes':paletteKinds,...(recommended.length?{'Recommended':recommended}:{}),
  ...shapeCategories,'Recently used':recent,'Favorites':favorites};
 const effective=Object.hasOwn(collections,category)?category:recommended.length?'Recommended':'All shapes';
 const words=query.trim().toLowerCase().split(/[\s/\-]+/).filter(Boolean);
 const choices=words.length?paletteKinds.filter(type=>words.every(word=>paletteNames.get(type).includes(word))):desktop?collections[effective]:paletteKinds;
 const search=value=>{setQuery(value);if(strip.current)strip.current.scrollLeft=0;};
 const favorite=type=>{
  const next=favorites.includes(type)?favorites.filter(item=>item!==type):[...favorites,type];
  setFavorites(next);
  try{localStorage.setItem('diagramengine-studio-favorite-shapes',JSON.stringify(next));}catch{}
 };
 return <nav className="de-palette" aria-label="Shape palette">
  <input type="search" aria-label="Find a shape" placeholder="Find a shape" value={query}
   onChange={event=>search(event.target.value)} onKeyDown={event=>{
    if(event.key==='Enter'&&choices.length===1&&editable){event.preventDefault();createNode(choices[0]);}
    if(event.key==='Escape'&&query){event.preventDefault();search('');}
   }}/>
  {desktop&&<select aria-label="Shape category" value={effective} onChange={event=>{setCategory(event.target.value);search('');}}>
   {Object.keys(collections).map(name=><option key={name}>{name}</option>)}</select>}
  <div className="de-palette-strip" ref={strip}>
   {choices.map(type=><div className="de-shape-choice" key={type}><button aria-label={'Create '+type} title={'Drag '+elementName(type)+' onto canvas or click to add'}
    draggable={editable} disabled={!editable} onDragStart={event=>{
     event.dataTransfer.setData('application/x-diagramengine-shape',type);
     event.dataTransfer.effectAllowed='copy';
    }} onClick={()=>createNode(type)}>
    <svg viewBox="0 0 36 22" aria-hidden="true">
     {type==='path'||type==='sector'||contouredStencil(type)||['document','database','subprocess','internal-storage'].includes(type)?<PaletteStencil shape={type}/>:
      ['diamond','bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway'].includes(type)?<polygon points="18,1 35,11 18,21 1,11"/>:
      ['ellipse','bpmn-start','bpmn-end','bpmn-timer-catch'].includes(type)?<ellipse cx="18" cy="11" rx="16" ry="9"/>:
      <rect x="2" y="2" width="32" height="18" rx={type==='roundrect'?5:1}/>}
    </svg>
    <span>{elementName(type)}</span>
   </button>{desktop&&<button type="button" className="de-shape-favorite" aria-pressed={favorites.includes(type)}
    aria-label={'Favorite '+elementName(type)} onClick={()=>favorite(type)}>{favorites.includes(type)?'★':'☆'}</button>}</div>)}
   {!choices.length&&<span className="de-palette-empty">{words.length?'No matching shapes':effective==='Favorites'?'Use the star beside a shape to save it.':'No shapes used yet.'}</span>}
  </div>
  <span className="de-palette-status" role="status">{query&&'Matching shapes: '+choices.length}</span>
 </nav>;
}

// Read the native record directly, even when its canvas wrapper is unchanged.
function recordReader(store,collection,index,original){
 return ()=>{
  const current=store.snapshot().doc[collection][index];
  return current?.id===original.id?current:original;
 };
}

function nodePorts(node, direction) {
 const [source,target]=defaultSides(direction);
 return [{id:'__target',side:target,offset:0.5,label:'',direction:'input',implicit:true},
  {id:'__source',side:source,offset:0.5,label:'',direction:'output',implicit:true},...node.ports];
}
function portAccessibleText(port){
 return (port.direction==='input'?'Input':port.direction==='output'?'Output':'Bidirectional')+' port '+(port.label||port.id)+(port.value_type?' : '+port.value_type:' (untyped)');
}

const outwardHandleShift={left:[0,.5],right:[1,.5],top:[.5,0],bottom:[.5,1]};
const hasFractionalContour=g=>g.shape==='ellipse'||g.shape==='diamond';
const fractionalContourPort=(g,p)=>hasFractionalContour(g)&&p.offset!==.5;

function handlePosition(g,p){
 const contour=fractionalContourPort(g,p);
 if(!contour&&!contouredStencil(g.shape))return p.side==='left'||p.side==='right'?{top:p.offset*100+'%'}:{left:p.offset*100+'%'};
 const {x,y}=portPoint(g,p.side,p.offset);
 // React Flow uses the outward edge of the handle to start the path.
 // Retain the clickable dot while placing that edge on the contour.
 const [dx,dy]=contour?outwardHandleShift[p.side]:[.5,.5];
 return {left:x,top:y,right:'auto',bottom:'auto',transform:'translate('+(-dx*100)+'%,'+(-dy*100)+'%)'};
}

// Supply the same fixed port boxes that React Flow normally discovers in the
// DOM. An offscreen node can then stay unmounted while its edges remain usable.
const radialHandles=['top','right','bottom','left'].map(side=>({side,offset:.5,id:'a-'+side,derived:true}));
const handleId=p=>p.derived?p.id:'p-'+p.id;
function radialHandleStyle(geometry,port){
 const {x,y}=portPoint(geometry,port.side,port.offset);
 return {left:x,top:y,right:'auto',bottom:'auto',transform:'none',width:0,height:0,
  minWidth:0,minHeight:0,border:0,visibility:'hidden',pointerEvents:'none'};
}
function canvasPorts(node,direction,radial){
 const ports=nodePorts(node,direction);
 return radial?[...ports,...radialHandles]:ports;
}
function projectedHandles(node,direction,radial){
 return canvasPorts(node,direction,radial).map(p=>{
  const g=node.NodeParams,size=p.derived?0:6;
  const {x,y}=portPoint(g,p.side,p.offset);
  const [dx,dy]=fractionalContourPort(g,p)?outwardHandleShift[p.side]:[.5,.5];
  return {id:handleId(p),type:p.direction==='input'?'target':'source',
   position:sides[p.side],x:x-size*dx,y:y-size*dy,width:size,height:size};
 });
}

// Measure only the fixed boxes and ports. Live React Flow measurement remains
// authoritative. The controlled projection receives the same fixed boxes.
async function measureDestination(canvas,nodes,view,direction,current,radial){
 const host=canvas?.querySelector('.react-flow__viewport')?.parentElement;
 const result=new Map();
 if(!host)return result;
 const [x,y,zoom]=view;
 for(let offset=0;offset<nodes.length;offset+=128){
  const layer=document.createElement('div');
  layer.className='react-flow__viewport';
  layer.setAttribute('aria-hidden','true');
  layer.inert=true;
  Object.assign(layer.style,{transform:`translate(${x}px,${y}px) scale(${zoom})`,visibility:'hidden',pointerEvents:'none'});
  const boxes=[];
  for(const node of nodes.slice(offset,offset+128)){
   const box=document.createElement('div'),article=document.createElement('article');
   const at=node.internals.positionAbsolute,record=node.data.node,g=record.NodeParams;
   box.className='react-flow__node react-flow__node-diagram';
   Object.assign(box.style,{width:g.width+'px',height:g.height+'px',transform:`translate(${at.x}px,${at.y}px)`});
   article.className='de-node';
   article.style.width=article.style.height='100%';
   const handles=canvasPorts(record,direction,radial).map(p=>{
    const element=document.createElement('div'),type=p.direction==='input'?'target':'source';
    element.className='react-flow__handle react-flow__handle-'+p.side+' '+type;
    if(p.derived)Object.assign(element.style,radialHandleStyle(g,p));
    else if(fractionalEllipsePort(g,p))Object.assign(element.style,handlePosition(g,p));
    else element.style[p.side==='left'||p.side==='right'?'top':'left']=p.offset*100+'%';
    article.append(element);
    return {element,port:p,type};
   });
   box.append(article);
   layer.append(box);
   boxes.push({node,box,handles});
  }
  host.append(layer);
  try{
   for(const {node,box,handles} of boxes){
    const bounds=box.getBoundingClientRect(),handleBounds={source:[],target:[]};
    for(const {element,port,type} of handles){
     const point=element.getBoundingClientRect();
     handleBounds[type].push({id:handleId(port),type,nodeId:node.id,position:sides[port.side],
      x:(point.left-bounds.left)/zoom,y:(point.top-bounds.top)/zoom,width:element.offsetWidth,height:element.offsetHeight});
    }
    result.set(node.id,{...node,internals:{...node.internals,handleBounds}});
   }
  }finally{layer.remove();}
  await yieldToBrowser();
  if(!current())return null;
 }
 return result;
}

function ContourHandleSync({id,g,ports,direction}){
 const refresh=useUpdateNodeInternals();
 useLayoutEffect(()=>{refresh(id);},[id,g.shape,g.width,g.height,g.vertices,ports,direction,refresh]);
 useLayoutEffect(()=>()=>refresh(id),[id,refresh]);
 return null;
}
const DiagramNode=memo(({id,data,selected})=>{const n=useSyncExternalStore(data.subscribe,data.read),g=n.NodeParams,s=n.NodeStyleParams,t=data.theme;const ports=nodePorts(n,data.direction),sections=contentSections(n,t),image=g.shape==='image'&&n.ImageParams.src,external=bpmnExternalLabel(n),bpmnTask=bpmnTaskTextOnly(n),gatewayMarker=bpmnGatewayMarker(n);
 const diamondWidth=diamondSingleLineWidth(n,s.font_family||t.font);
 return <article className={'de-node de-shape-'+g.shape+(s.shadow?' de-shadow':'')} id={data.scope+'-node-name-'+id} data-de-node={JSON.stringify(n.id)} aria-label={n.label||(gatewayMarker?elementName(n.NodeContentParams.kind)+' '+nodeIdentity(n.id):nodeIdentity(n.id))} aria-describedby={data.scope+'-node-ports-'+id} title={n.label} style={{width:'100%',height:'100%',opacity:s.opacity,color:s.color||t.foreground,fontFamily:s.font_family||t.font,fontSize:s.font_size,fontWeight:s.font_weight}}>

 {selected&&data.editable&&<NodeResizer minWidth={schema.params.NodeParams.width.min} minHeight={schema.params.NodeParams.height.min} isVisible onResizeStart={()=>data.gesture()} onResize={(_,v)=>data.resize(n.id,v,false)} onResizeEnd={(_,v)=>data.resize(n.id,v,true)}/>}

 {(contouredStencil(g.shape)||(hasFractionalContour(g)&&n.ports.some(p=>p.offset!==.5)))&&<ContourHandleSync id={id} g={g} ports={n.ports} direction={data.direction}/>}
 <Shape paint={data.scope+'-paint-'+id} g={g} s={n.NodeContentParams.kind==='bpmn-end'?{...s,border_width:s.border_width*3}:s} t={t}/>{n.NodeContentParams.kind==='bpmn-timer-catch'&&<svg data-bpmn-marker="timer" className="de-node-shape" viewBox="0 0 100 100" aria-hidden="true" style={{pointerEvents:'none'}}><g fill="none" stroke={s.border_color||t.accent} strokeWidth="2"><circle cx="50" cy="50" r="43"/><circle cx="50" cy="50" r="21"/><path d="M50 37V50l10 6"/></g></svg>}{gatewayMarker&&<svg data-bpmn-marker={gatewayMarker} className="de-node-shape" viewBox="0 0 100 100" aria-hidden="true" style={{pointerEvents:'none'}}><g fill="none" stroke={s.border_color||t.accent} strokeWidth="2">{gatewayMarker==='inclusive'?<circle cx="50" cy="50" r="13" vectorEffect="non-scaling-stroke"/>:<path d={gatewayMarker==='parallel'?'M37 50H63M50 37V63':'M37 37l26 26M63 37L37 63'} vectorEffect="non-scaling-stroke"/>}</g></svg>}{image&&<img className="de-node-image" src={n.ImageParams.src} alt={n.ImageParams.alt} style={{objectFit:n.ImageParams.fit}} draggable={false}/>}

 {sections.length?<div className="de-node-compartments">{sections.map((v,i)=><div key={v.role} data-content-role={v.role} role={v.role!=='header'&&data.editable?'button':undefined} tabIndex={v.role!=='header'&&data.editable?0:undefined} aria-label={v.role!=='header'&&data.editable?'Edit '+v.role+' for '+n.label:undefined} title={v.role!=='header'&&data.editable?'Double-click or press Enter to edit this compartment':undefined} onDoubleClick={event=>{if(v.role!=='header'&&data.editable){event.stopPropagation();data.contentEdit(n.id,v.role);}}} onKeyDown={event=>{if(v.role!=='header'&&data.editable&&['Enter',' '].includes(event.key)){event.preventDefault();event.stopPropagation();data.contentEdit(n.id,v.role);}}} className={'de-content-'+v.role} style={{height:v.height,...(v.padding?{paddingTop:v.padding.top-(i?s.border_width:0),paddingBottom:v.padding.bottom,paddingInline:v.padding.x}:{}),borderTop:i?s.border_width+'px '+s.border_style+' '+(s.border_color||t.accent):undefined,fontWeight:v.role==='header'?s.font_weight:400}}>{v.lines.join('\n')}</div>)}</div>:<div className={"de-node-label"+(image&&n.label?" de-image-label":"")} style={external?{position:'absolute',left:external.x,top:external.y,width:external.width,maxWidth:'none',maxHeight:'none',padding:0,overflow:'visible'}:bpmnTask?{padding:'4px 6px'}:image&&n.label?{backgroundColor:s.fill||t.node}:s.label_angle&&g.shape!=='group'?{transform:`rotate(${s.label_angle}deg)`}:diamondWidth===null?undefined:{maxWidth:diamondWidth,paddingInline:0}}>{n.label}</div>}{g.shape==='note'&&<span className="de-note-fold"/>}

 {data.radial&&radialHandles.map(p=><Handle key={p.id} type="source" id={p.id} position={sides[p.side]} aria-hidden="true" isConnectable={false} style={radialHandleStyle(g,p)}/>)}
 {ports.map(p=><React.Fragment key={p.id}><Handle type={p.direction==='input'?'target':'source'} id={'p-'+p.id} data-de-implicit-port={p.implicit?'':undefined} position={sides[p.side]} title={(p.label||p.id)+(p.value_type?' : '+p.value_type:' (untyped)')+(p.max_connections!==null&&p.max_connections!==undefined?' / max '+p.max_connections+' connections':'')} isConnectable={data.editable&&data.connectable&&p.max_connections!==0} style={{...handlePosition(g,p),background:t.accent,visibility:data.reader?'hidden':undefined}}/>
  {p.label&&p.label.length<=Math.min(16,Math.floor(g.width/8))&&
   <span className={'de-port-label de-port-'+p.side} style={p.side==='left'||p.side==='right'?{top:p.offset*100+'%'}:{left:p.offset*100+'%'}}>{p.label}</span>}
 </React.Fragment>)}
 <div className="de-port-description" id={data.scope+'-node-ports-'+id}>{ports.map(p=><span key={p.id}>{portAccessibleText(p)}</span>)}</div>

 </article>;});

function Marker({id,shape,color,size}){return <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth={size} markerHeight={size} orient="auto-start-reverse">{shape==='circle'?<circle cx="5" cy="5" r="4" fill={color}/>:<path d={'M 0 0 L 10 5 L 0 10'+(shape==='arrow'?'':' Z')} fill={shape==='arrow'?'none':color} stroke={color}/>}</marker>;}

const RoutingContext=createContext(null);
function WaypointHandle({index,point,data,onDraft,onChange,onRemove,focus}){
 const gesture=useRef(null),button=useRef(null);
 useEffect(()=>{if(focus)button.current?.focus({preventScroll:true});},[focus]);
 const cancel=()=>{gesture.current=null;onDraft(null);};
 const pointAt=(event,drag)=>data.snapWaypoint([drag.point[0]+(event.clientX-drag.x)/drag.zoom,drag.point[1]+(event.clientY-drag.y)/drag.zoom]);
 const pointerDown=event=>{
  if(event.button!==0)return;
  event.stopPropagation();event.currentTarget.focus({preventScroll:true});
  event.currentTarget.setPointerCapture(event.pointerId);
  gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,zoom:data.getZoom(),revision:data.getRevision(),point};
 };
 const pointerMove=event=>{
  const drag=gesture.current;
  if(drag?.id!==event.pointerId)return;
  if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<2&&!drag.moved)return;
  drag.moved=true;onDraft(pointAt(event,drag));
 };
 const pointerUp=event=>{
  const drag=gesture.current;
  if(drag?.id!==event.pointerId)return;
  cancel();
  if(drag.moved)onChange(pointAt(event,drag),drag.revision);
 };
 const keyDown=event=>{
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(event.key==='Escape'&&gesture.current){event.stopPropagation();cancel();return;}
  if(!delta&&event.key!=='Delete'&&event.key!=='Backspace')return;
  event.preventDefault();event.stopPropagation();
  if(!delta){onRemove();return;}
  const step=data.waypointStep()*(event.shiftKey?10:1);
  onChange(data.snapWaypoint([point[0]+delta[0]*step,point[1]+delta[1]*step]));
 };
 return <button ref={button} type="button" className="de-waypoint nodrag nopan"
  aria-label={'Waypoint '+(index+1)} title="Drag or use arrow keys to move. Delete removes."
  onClick={event=>event.stopPropagation()} onPointerDown={pointerDown} onPointerMove={pointerMove}
  onPointerUp={pointerUp} onPointerCancel={cancel} onLostPointerCapture={cancel} onKeyDown={keyDown}
  style={{left:point[0],top:point[1]}}>{index+1}</button>;
}
function EdgeCaptionLayer({source,target,selected,zIndex,children}){
 // Keep the caption at the same React Flow layer as its connector.
 const layer=useStore(useCallback(state=>{
  const sourceNode=state.nodeLookup.get(source),targetNode=state.nodeLookup.get(target);
  if(!sourceNode||!targetNode)return zIndex;
  return getElevatedEdgeZIndex({selected,zIndex,sourceNode,targetNode,elevateOnSelect:state.elevateEdgesOnSelect,zIndexMode:state.zIndexMode});
 },[source,target,selected,zIndex]));
 return <EdgeLabelRenderer>{children(layer)}</EdgeLabelRenderer>;
}
function DiagramLoopEdge(props){
 const owner=useStore(useCallback(state=>{
  const node=state.nodeLookup.get(props.source);
  if(!node)return null;
  const {x,y}=node.internals.positionAbsolute,{width,height}=node.measured;
  return {x,y,width:width??node.width,height:height??node.height};
 },[props.source]),(a,b)=>a===b||!!a&&!!b&&a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height);
 return <DiagramEdge {...props} loopOwner={owner}/>;
}
// CSS transforms introduce tiny measurement errors at integer ports. Remove
// that noise before orthogonal routing tests whether opposing ports align.
function measuredCoordinate(value){
 const integer=Math.round(value);
 return Math.abs(value-integer)<0.0002?integer:value;
}
function DiagramEdge(props){
 const routing=useContext(RoutingContext),e=useSyncExternalStore(props.data.subscribe,props.data.read),p=e.EdgeParams,labelRef=useRef(null),[draft,setDraft]=useState(null),[focus,setFocus]=useState(null);
 const pins=props.selected&&props.data.editable,preview=pins&&draft?.base===p?{...e,EdgeParams:{...p,waypoints:p.waypoints.map((point,i)=>i===draft.index?draft.point:point)}}:e;
 useEffect(()=>{if(props.data.captionFocus.current===key(e.id))labelRef.current?.focus({preventScroll:true});});
 // React Flow can still hold the prior projection during an undo or reconnection.
 const projected=props.data.record;
 if(e.source!==projected.source||e.target!==projected.target||
    p.source_port!==projected.EdgeParams.source_port||p.target_port!==projected.EdgeParams.target_port||
    (p.routing==='orthogonal'&&routing&&(!routing.rectById.has(props.source)||!routing.rectById.has(props.target))))return null;
 const automatic=p.routing==='orthogonal'&&!p.waypoints.length&&props.source!==props.target;
 const coordinate=automatic?measuredCoordinate:v=>v;
 const t=props.data.theme,s=e.EdgeStyleParams,color=s.color||t.accent,[path,x,y]=edgePath(preview,{x:coordinate(props.sourceX),y:coordinate(props.sourceY),position:props.sourcePosition,owner:props.loopOwner},{x:coordinate(props.targetX),y:coordinate(props.targetY),position:props.targetPosition},props.source===props.target,routing),shared=p.arrowhead===schema.params.EdgeParams.arrowhead.default&&p.arrow_size===schema.params.EdgeParams.arrow_size.default&&color===t.accent,usesMarker=p.direction!=='undirected'&&p.arrowhead!=='none',id=shared?props.data.scope+'-default-arrow':props.data.scope+'-edge-'+Array.from(key(e.id),c=>c.codePointAt(0).toString(16)).join('-'),marker='url(#'+id+')',stroke=props.data.scope+'-gradient-'+props.id;return <><title id={props.data.scope+'-edge-name-'+props.id}>{e.label||props.data.connectionName||('Connection from '+nodeIdentity(e.source)+' to '+nodeIdentity(e.target))}</title>{s.stroke_end&&<defs><linearGradient id={stroke} gradientUnits="userSpaceOnUse" x1={props.sourceX} y1={props.sourceY} x2={props.sourceX===props.targetX&&props.sourceY===props.targetY?props.targetX+1:props.targetX} y2={props.targetY}><stop offset="0" stopColor={color}/><stop offset="1" stopColor={s.stroke_end}/></linearGradient></defs>}{usesMarker&&!shared&&<defs><Marker id={id} shape={p.arrowhead} color={color} size={p.arrow_size}/></defs>}<BaseEdge id={props.id} path={path} markerStart={p.direction==='bidirectional'&&p.arrowhead!=='none'?marker:undefined} markerEnd={p.direction!=='undirected'&&p.arrowhead!=='none'?marker:undefined} style={{stroke:s.stroke_end?'url(#'+stroke+')':color,strokeWidth:s.width,filter:glowStyle(s),strokeDasharray:s.dash==='dashed'?'7 5':s.dash==='dotted'?'2 4':undefined,opacity:s.opacity}} interactionWidth={20}/>{pins&&<EdgeLabelRenderer>{preview.EdgeParams.waypoints.map((point,i)=><WaypointHandle key={i}
  index={i} point={point} data={props.data} focus={focus===i}
  onDraft={value=>setDraft(value?{base:p,index:i,point:value}:null)}
  onChange={(value,revision)=>{setFocus(null);props.data.setWaypoints(e,p.waypoints.map((v,j)=>i===j?value:v),revision);}}
  onRemove={()=>{
   const remaining=p.waypoints.filter((_,j)=>j!==i);
   setFocus(Math.min(i,remaining.length-1));
   props.data.setWaypoints(e,remaining);
   if(!remaining.length)props.data.focusConnection(e.id);
  }}/>)}</EdgeLabelRenderer>}{e.label&&<EdgeCaptionLayer source={props.source} target={props.target} selected={props.selected} zIndex={props.data.depth??p.z_index}>{layer=><div className="de-edge-label nodrag nopan" data-edge-caption={key(e.id)} data-de-selected={props.selected?'':undefined} data-de-layer-locked={props.data.layerEditable===false?'':undefined} data-de-fit-stage={props.deFitToken} ref={labelRef} role={props.data.layerEditable===false?undefined:'button'} tabIndex={props.data.layerEditable===false?undefined:0} aria-label={'Connection caption: '+e.label} title={props.data.editable?"Drag or use arrow keys to move caption; Shift moves 10 pixels; Enter edits text":e.label} onClick={()=>{if(!props.data.editable)props.data.select(e.id);}} onDoubleClick={ev=>{ev.stopPropagation();props.data.labelEdit(e.id);}} onKeyDown={ev=>{if(ev.key==='Enter'){ev.stopPropagation();if(props.data.editable)props.data.labelEdit(e.id);else props.data.select(e.id);}else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key)&&props.data.editable){ev.preventDefault();ev.stopPropagation();const step=ev.shiftKey?10:1;props.data.captionFocus.current=key(e.id);props.data.moveLabel(e.id,(ev.key==='ArrowRight'?step:ev.key==='ArrowLeft'?-step:0),(ev.key==='ArrowDown'?step:ev.key==='ArrowUp'?-step:0));}else props.data.captionFocus.current=null;}} onPointerDown={ev=>props.data.startLabelDrag(ev,e.id)} style={{transform:`translate(-50%,-50%) translate(${x+p.label_offset_x}px,${y+p.label_offset_y}px)`,zIndex:layer,color:s.label_color||color,fontSize:s.font_size,fontFamily:s.font_family||t.font,opacity:s.opacity}}>{e.label}</div>}</EdgeCaptionLayer>}</>;}

const nodeTypes={diagram:DiagramNode},edgeTypes={diagram:memo(props=>props.source===props.target?<DiagramLoopEdge {...props}/>:<DiagramEdge {...props}/>)};

function portOptionText(port){
 const identity=port.label&&port.label!==port.id?port.id+' · '+port.label:port.id;
 return identity+' / '+port.side+(port.value_type?' : '+port.value_type:'')+
  (port.max_connections!==null?' / max '+port.max_connections:'');
}

function PortSummary({port,id}){
 return <p id={id} className="de-port-summary">
  <strong>{port.label||port.id}</strong>{port.label&&port.label!==port.id&&<> · ID {port.id}</>}
  {' '}<br/>{port.side} · {port.direction}{port.value_type&&<> · {port.value_type}</>}
  {port.max_connections!==null&&<> · Maximum {port.max_connections}</>}
 </p>;
}

function AttachmentField({label,name,ports,value,onChange,showSummary=true}){
 const descriptionId=React.useId();
 const port=showSummary?ports.find(item=>item.id===value):null;
 return <div className="de-field de-attachment-field">
  <label htmlFor={descriptionId+'-select'}>{label}</label>
  <div>
   <select id={descriptionId+'-select'} aria-label={name} aria-describedby={port?descriptionId:undefined}
    value={value===undefined?'@choose':value??''} onChange={event=>onChange(event.target.value||null)}>
    {value===undefined&&<option value="@choose" disabled>Choose an attachment</option>}
    <option value="">Node connection (untyped)</option>
    {ports.map(item=><option key={item.id} value={item.id}>{portOptionText(item)}</option>)}
   </select>
   {port&&<PortSummary port={port} id={descriptionId}/>}

  </div>
 </div>;
}

function ConnectionEndpoints({nodes,draft,onChange,targetRef=null,requireAttachment=false,showPortSummaries=true}){
 return ['source','target'].map(role=>{
  const node=nodes.find(n=>key(n.id)===draft[role]);
  const label=role==='source'?'Source':'Target',port=role+'_port';
  const choices=(node?.ports??[]).filter(item=>item.direction!==(role==='source'?'input':'output'));
  return <React.Fragment key={role}>
   <label className="de-field de-connection-endpoint"><span>{label}</span>
    <select ref={role==='target'?targetRef:null} aria-label={'Connection '+role}
     value={draft[role]} onChange={event=>onChange({[role]:event.target.value,[port]:requireAttachment&&draft[port]!==null?undefined:null})}>
     {!node&&<option value={draft[role]} disabled>Endpoint unavailable</option>}
     {nodes.map(n=><option key={key(n.id)} value={key(n.id)}>{n.label||String(n.id)} / {typeof n.id} {String(n.id)}</option>)}
    </select>
   </label>
   <AttachmentField label={label+' port'} name={'Connection '+role+' port'} ports={choices}
    value={draft[port]} showSummary={showPortSummaries} onChange={value=>onChange({[port]:value})}/>
  </React.Fragment>;
 });
}

function Field({name,spec,value,onChange,doc,element,displayLabel,showLabel=true}){
 const label=displayLabel??name.replaceAll('_',' '),controlName=displayLabel??name,nullable=spec.nullable;
 let control;

 if(['source_port','target_port'].includes(name)&&element){
  const role=name.split('_')[0],node=doc.nodes.find(n=>key(n.id)===key(element[role]));
  const ports=(node?.ports||[]).filter(port=>port.direction!==(role==='source'?'input':'output'));
  return <AttachmentField label={label} name={label} ports={ports} value={value} onChange={onChange}/>;
 }

 if(spec.type==='id')control=<select aria-label={controlName} value={value===null?'':key(value)} onChange={e=>onChange(e.target.value===''?null:doc.nodes.find(n=>key(n.id)===e.target.value).id)}><option value="">None</option>{doc.nodes.filter(n=>n.NodeParams.shape==='group').map(n=><option key={key(n.id)} value={key(n.id)}>{n.label||String(n.id)} ({typeof n.id})</option>)}</select>;

 else if(spec.type==='vector')control=<textarea aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/>;
 else if(spec.type==='stops')control=<textarea aria-label="Gradient stops" value={Array.isArray(value)?JSON.stringify(value):value} onChange={e=>onChange(e.target.value)}/>;
 else if(name==='vertices')control=<textarea aria-label="Polygon vertices" value={Array.isArray(value)?JSON.stringify(value):value} onChange={e=>onChange(e.target.value)}/>;

 else if(['details','footer'].includes(name))control=<textarea aria-label={controlName} value={value} onChange={e=>onChange(e.target.value)}/>;

 else if(spec.type==='boolean')control=<input aria-label={controlName} type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked)}/>;

 else if(spec.choices)control=<select aria-label={controlName} value={value} onChange={e=>onChange(e.target.value)}>{spec.choices.map(x=><option key={x} value={x}>{x}</option>)}</select>;

 else if(spec.type==='color')control=<div className="de-color"><input aria-label={controlName} type="color" value={value||(name==='fill'||name==='node_background'?theme(doc).node:name==='color'?(element?.EdgeParams?theme(doc).accent:theme(doc).foreground):name==='selection_color'?theme(doc).selection:name==='grid_color'?theme(doc).grid:theme(doc)[name]||theme(doc).accent)} onChange={e=>onChange(e.target.value)}/><span>{value||(displayLabel?'Inherited':'inherit (resolved)')}</span>{nullable&&<button type="button" onClick={()=>onChange(null)}>Inherit</button>}</div>;

 else control=<input aria-label={controlName} type={['number','integer'].includes(spec.type)?'number':'text'} min={spec.min} max={spec.max} step={spec.type==='integer'?1:'any'} value={value??''} placeholder={nullable?'inherit':''} onChange={e=>onChange(nullable&&e.target.value===''?null:['number','integer'].includes(spec.type)?(e.target.value===''?'':Number(e.target.value)):e.target.value)}/>;

 return <label className="de-field">{showLabel&&<span>{label}</span>}{control}</label>;

}

const desktopPropertySections={
 ThemeParams:'Theme',LayoutParams:'Layout',EditorParams:'Editor settings',
 InteractionParams:'Interaction',ViewportParams:'Canvas view',NodeParams:'Shape and position',
 NodeStyleParams:'Shape appearance',ImageParams:'Image',NodeContentParams:'Technical content',
 EdgeParams:'Routing and placement',EdgeStyleParams:'Connection appearance',
};
const desktopFieldNames={
 NodeParams:{x:'Horizontal position',y:'Vertical position',parent:'Parent group',z_index:'Stack order'},
 NodeStyleParams:{color:'Text color',font_size:'Text size',font_family:'Typeface',font_weight:'Text weight',radius:'Corner radius'},
 EdgeParams:{direction:'Arrow direction',arrow_size:'Arrow size',z_index:'Stack order',label_offset_x:'Caption X offset',label_offset_y:'Caption Y offset'},
 EdgeStyleParams:{color:'Line color',width:'Line width',dash:'Line pattern',label_color:'Caption color',font_size:'Caption size',font_family:'Caption typeface'},
};
function desktopFieldLabel(group,name){
 return desktopFieldNames[group]?.[name]??name[0].toUpperCase()+name.slice(1).replaceAll('_',' ');
}

function Params({name,value,set,doc,element,exclude=[],desktopWorkspace=false}){
 const open=name==='NodeContentParams'&&value.kind!=='plain'||!desktopWorkspace&&(name==='NodeParams'||name==='EdgeParams');
 return <details className="de-param" data-workspace-section={name} open={open}>
  <summary title={desktopWorkspace?name:undefined}>{desktopWorkspace?(desktopPropertySections[name]??name):name}</summary>{Object.entries(schema.params[name]).filter(([k,s])=>(k!=='path'||value.shape==='path')&&(!k.startsWith('sector_')||value.shape==='sector')&&(s.type!=='points'||k==='vertices'&&value.shape==='polygon')&&!exclude.includes(k)).map(([k,s])=><Field key={k} name={k} spec={s} value={value[k]} doc={doc} element={element} onChange={v=>set(k==='shape'&&name==='NodeParams'?{...value,shape:v,vertices:v==='polygon'?starterVertices:[],path:v==='path'?starterPath:''}:{...value,[k]:v})}/>)}</details>;}

function SelectionInspector({store,setActive,desktopWorkspace}){

 const state=useSyncExternalStore(store.subscribe,store.snapshot),d=state.doc,[kind,setKind]=useState(state.selection.nodes.length?'node':'edge'),[patch,setPatch]=useState({}),[base,setBase]=useState(()=>({source:d,openVersion:state.openVersion}));
 const [filter,setFilter]=useState('');
 const collection=d[kind+'s'],ids=state.selection[kind+'s'];
 const mixedKinds=state.selection.nodes.length>0&&state.selection.edges.length>0;
 const items=useMemo(()=>{
  const chosen=new Set(ids.map(key));
  return collection.filter(item=>chosen.has(key(item.id)));
 },[collection,ids]);
 const names=kind==='node'?['NodeStyleParams','NodeParams','ImageParams','NodeContentParams']:['EdgeStyleParams','EdgeParams'];
 const count=Object.values(patch).reduce((n,fields)=>n+Object.keys(fields).length,0),first=items[0];
 const stale=count>0&&!matchesEditSource(base,state);
 const search=filter.trim().toLowerCase().split(/[\s_.-]+/).filter(Boolean);
 const groups=names.map(name=>[name,Object.entries(schema.params[name]).filter(([field,spec])=>{
  if(spec.type==='points')return false;
  const label=[name,field.replaceAll('_',' '),desktopPropertySections[name],desktopFieldLabel(name,field)].join(' ').toLowerCase();
  return search.every(token=>label.includes(token));
 })]).filter(([,fields])=>fields.length);

 const reset=()=>{setPatch({});setBase({source:d,openVersion:state.openVersion});};
 const stage=(name,k,value)=>{
  if(!count)setBase({source:d,openVersion:state.openVersion});
  setPatch(p=>({...p,[name]:{...p[name],[k]:value}}));
 };

 const unstage=(name,k)=>setPatch(p=>{const next=clone(p);delete next[name]?.[k];if(!Object.keys(next[name]||{}).length)delete next[name];return next;});

 const apply=()=>{try{if(!matchesEditSource(base,store.snapshot()))fail('Selection changed externally; reload fields before applying');store.commit(editSelection(store.get(),ids,kind,patch),'edit selection');setPatch({});setBase({source:store.get(),openVersion:store.snapshot().openVersion});}catch(e){store.say(e.message);}};

 const selectionText=[
  state.selection.nodes.length&&state.selection.nodes.length+' '+(state.selection.nodes.length===1?'shape':'shapes'),
  state.selection.edges.length&&state.selection.edges.length+' '+(state.selection.edges.length===1?'connection':'connections'),
 ].filter(Boolean).join(' and ');
 const applyDisabled=!d.EditorParams.editable||!count||!ids.length||desktopWorkspace&&stale;
 return <aside className={'de-inspector'+(desktopWorkspace?' de-selection-inspector':'')} aria-label="Selection inspector"
  onKeyDown={event=>{
   if(!desktopWorkspace||applyDisabled||event.defaultPrevented||event.nativeEvent.isComposing||event.key!=='Enter'||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey)return;
   event.preventDefault();event.stopPropagation();apply();
  }}>
  <header><strong>Edit selection</strong><button onClick={()=>setActive({kind:'diagram',key:''})}>Diagram</button></header>
  {desktopWorkspace?<>
   <p className="de-selection-count">{selectionText} selected</p>
   <p className="de-selection-explanation">Changing a value checks the field. Apply the checked fields when ready.</p>
  </>:<p>{state.selection.nodes.length} nodes / {state.selection.edges.length} connections. Only checked fields change; other values and geometry stay as authored.</p>}
  {(!desktopWorkspace||mixedKinds)&&<label className="de-field"><span>Apply to</span><select aria-label="Selection kind"
   value={kind} disabled={desktopWorkspace&&count>0}
   title={desktopWorkspace&&count>0?'Apply or clear the checked fields before switching targets':undefined}
   onChange={event=>{setKind(event.target.value);setFilter('');reset();}}>
   <option value="node" disabled={!state.selection.nodes.length}>{desktopWorkspace?'Selected shapes':'Selected nodes'}</option>
   <option value="edge" disabled={!state.selection.edges.length}>Selected connections</option>
  </select></label>}
  <label className="de-field"><span>Filter fields</span><input data-selection-filter type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>
  {search.length>0&&!groups.length&&<p role="status">No matching fields. Checked edits stay staged.</p>}
  {first&&groups.map(([name,fields])=><details key={name} className="de-param" open={search.length>0||name.endsWith('StyleParams')}>
   <summary title={desktopWorkspace?name:undefined}>{desktopWorkspace?desktopPropertySections[name]:name+' - '+items.length+' selected'}</summary>
   {fields.map(([field,spec])=>{
    const value=first[name][field],staged=Object.hasOwn(patch[name]||{},field);
    const mixed=items.some(item=>!equalNative(item[name][field],value));
    const label=desktopFieldLabel(name,field);
    return <div className={'de-bulk-field'+(desktopWorkspace?' de-bulk-field-desktop':'')} key={field}>
     <div>
      <label className="de-bulk-toggle">
       <input type="checkbox" aria-label={desktopWorkspace?'Stage '+label.toLowerCase():'Apply '+name+'.'+field} checked={staged}
        onChange={event=>event.target.checked?stage(name,field,value):unstage(name,field)}/>
       <span>{desktopWorkspace?label:mixed?'Mixed values - choose to replace':'Apply this field'}</span>
      </label>
      {desktopWorkspace&&mixed&&<span className="de-mixed-value" title="The displayed value comes from the first selected object.">{staged?'Replacing mixed values':'Mixed values'}</span>}
     </div>
     <Field name={field} spec={spec} value={staged?patch[name][field]:value} onChange={v=>stage(name,field,v)} doc={d} element={first}
      displayLabel={desktopWorkspace?label:undefined} showLabel={!desktopWorkspace}/>
    </div>;
   })}
  </details>)}
  <footer className="de-inspector-actions">
   {stale&&<p role="alert">{desktopWorkspace?'The diagram changed while you were editing. Clear the checked fields and review the current selection.':'Changed externally; reload fields first.'}</p>}
   <button type="button" className="de-primary" disabled={applyDisabled}
    aria-keyshortcuts={desktopWorkspace?'Control+Enter Meta+Enter':undefined} onClick={apply}>Apply {count} checked {count===1?'field':'fields'}</button>
   <button type="button" disabled={desktopWorkspace&&!count} onClick={reset}>{desktopWorkspace?'Clear checked fields':'Reload selection'}</button>
  </footer>
 </aside>;
}

function addEdgeWaypoint(store,edge,click=null){
 const d=store.get(),p=edge.EdgeParams,world=positions(d);
 const from=d.nodes.find(n=>key(n.id)===key(edge.source)),to=d.nodes.find(n=>key(n.id)===key(edge.target));
 const [a,b]=edgePorts(edge,from,world.get(key(from.id)),to,world.get(key(to.id)),d.LayoutParams);
 const anchors=[[a.x,a.y],...p.waypoints,[b.x,b.y]];
 const route=p.routing==='orthogonal'&&key(from.id)!==key(to.id)
  ?edgePath(edge,a,b,false,routeContext(d))[3]:null;
 const points=route?.points??anchors.map(([x,y])=>({x,y}));
 const boundaries=route?.spanEnds??(route?[]:anchors.slice(1,-1).map((_,i)=>i+1));
 let index=0,span=0,best=Infinity,midpoint=null;
 for(let i=0;i<points.length-1;i++){
  while(span<boundaries.length&&i>=boundaries[span])span++;
  const {x,y}=points[i],{x:u,y:v}=points[i+1],dx=u-x,dy=v-y,length=dx*dx+dy*dy;
  if(!length)continue;
  const t=click?Math.max(0,Math.min(1,((click.x-x)*dx+(click.y-y)*dy)/length)):.5;
  const score=click?Math.hypot(click.x-x-t*dx,click.y-y-t*dy):-length;
  if(score<best){index=span;best=score;midpoint=[x+t*dx,y+t*dy];}
 }
 if(!midpoint)fail('This connection has no distinct segment for a waypoint');
 const {grid,snap}=d.LayoutParams;
 const point=(click?[click.x,click.y]:midpoint).map(n=>snap?Math.round(n/grid)*grid:n);
 if(anchors.some(([x,y])=>x===point[0]&&y===point[1]))fail('Waypoint coincides with another anchor at this grid spacing');
 const waypoints=[...p.waypoints.slice(0,index),point,...p.waypoints.slice(index)];
 store.commit(update(d,{target:edge.id,kind:'edge',EdgeParams:{...p,waypoints}}),'add waypoint');
 store.select([],[edge.id]);
}

function clearEdgeWaypoints(store,edge){
 store.commit(update(store.get(),{target:edge.id,kind:'edge',EdgeParams:{...edge.EdgeParams,waypoints:[]}}),'clear waypoints');
}

function Inspector({store,active,setActive,desktopWorkspace=false,findEditFocus}){const state=useSyncExternalStore(store.subscribe,store.snapshot),d=state.doc,kind=active.kind,current=kind==='diagram'?d:d[kind+'s'].find(x=>key(x.id)===active.key);const [draft,setDraft]=useState(null),[meta,setMeta]=useState('{}'),[identity,setIdentity]=useState(''),[idType,setIdType]=useState('string'),[base,setBase]=useState({revision:state.revision,openVersion:state.openVersion}),[dirty,setDirty]=useState(false);const last=useRef(''),addWaypointButton=useRef(null),portSection=useRef(null),newPort=useRef(null),portOrigins=useRef([]);
 const labelField=useRef(null);
 const attachedPorts=useMemo(()=>kind==='node'&&current?portConnectionCounts(d,current.id):new Map(),[kind,current?.id,d.edges]);

 const load=()=>{if(!current)return;portOrigins.current=current.ports?.map(port=>port.id)||[];setDraft(clone(current));setMeta(stringifyData(current.metadata,2));setIdentity(String(current.id));setIdType(typeof current.id);setBase({revision:state.revision,openVersion:state.openVersion});setDirty(false);};

 useEffect(()=>{const token=kind+':'+active.key;if(token!==last.current||!dirty){last.current=token;load();}},[active.key,kind,state.revision,state.openVersion,current]);

 useLayoutEffect(()=>{
  const request=findEditFocus?.current;
  if(!request||request.kind!==kind||request.key!==active.key||!labelField.current)return;
  findEditFocus.current=null;
  labelField.current.focus();
 });

 useLayoutEffect(()=>{
  if(newPort.current===null)return;
  portSection.current?.querySelectorAll('fieldset input[aria-label="id"]')[newPort.current]?.focus();
  newPort.current=null;
 },[draft?.ports]);

 if(!current||!draft)return <aside className="de-inspector"><p>Select a node, connection or diagram.</p><button onClick={()=>setActive({kind:'diagram',key:''})}>Diagram properties</button></aside>;

 const addWaypoint=()=>{try{
  if(dirty)fail('Apply or reload pending properties before adding a waypoint');
  addEdgeWaypoint(store,current);
 }catch(error){store.say(error.message);}};
 const clearWaypoints=()=>{try{
  if(dirty)fail('Apply or reload pending properties before clearing waypoints');
  clearEdgeWaypoints(store,current);
  addWaypointButton.current?.focus({preventScroll:true});
 }catch(error){store.say(error.message);}};
 const set=(k,v)=>{setDraft({...draft,[k]:v});setDirty(true);};

 const setBpmn=(name,value)=>{try{
  const data=parseData(meta),previous=data?.bpmn??{};
  if(!data||typeof data!=='object'||Array.isArray(data)||typeof previous!=='object'||Array.isArray(previous))fail('BPMN metadata must be an object');
  data.bpmn={...previous};
  if(value==='')delete data.bpmn[name];else data.bpmn[name]=value;
  setMeta(stringifyData(data,2));setDirty(true);
 }catch(error){store.say(error.message);}};
 let bpmn={};if(kind!=='diagram')try{bpmn=parseData(meta)?.bpmn??{};}catch{}
 const semanticKind=kind==='node'?draft.NodeContentParams.kind:'';
 const gateway=['bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway'].includes(semanticKind);
 const roles=kind==='node'&&draft.NodeParams.shape==='group'?['lane','participant']:
  semanticKind==='bpmn-task'?['task','userTask','manualTask','serviceTask']:[];
 const from=kind==='edge'?d.nodes.find(n=>key(n.id)===key(draft.source)):null;
 const conditional=from&&['bpmn-gateway','bpmn-inclusive-gateway','bpmn-task'].includes(from.NodeContentParams.kind);
 const defaultable=semanticKind==='bpmn-gateway'||semanticKind==='bpmn-inclusive-gateway'||semanticKind==='bpmn-task';
 const attachmentPending=kind==='edge'&&['source_port','target_port'].some(name=>draft.EdgeParams[name]===undefined);
 const stale=({revision,openVersion})=>base.revision!==revision||base.openVersion!==openVersion;
 const applyDisabled=attachmentPending||kind!=='diagram'&&!d.EditorParams.editable||desktopWorkspace&&dirty&&stale(state);
 const changeEndpoint=(role,id)=>{
  const name=role+'_port',port=draft.EdgeParams[name];
  setDraft({...draft,[role]:id,EdgeParams:{...draft.EdgeParams,[name]:port===null?null:undefined}});
  setDirty(true);
 };
 const changesSize=kind==='node' &&(draft.NodeParams.width!==current.NodeParams.width||draft.NodeParams.height!==current.NodeParams.height);
 const apply=(makeRoom=false)=>{try{if(attachmentPending)fail('Choose an attachment for each changed endpoint');if(stale(store.snapshot()))fail('Properties changed while editing. Reload before applying.');const document=store.get(),value=clone(draft);let next;
 if(kind==='node'&&typeof value.NodeStyleParams.fill_stops==='string')value.NodeStyleParams.fill_stops=parseData(value.NodeStyleParams.fill_stops);
 if(kind==='node'&&typeof value.NodeParams.vertices==='string')value.NodeParams.vertices=parseData(value.NodeParams.vertices);
 if(kind==='edge'){
  value.EdgeParams.waypoints=value.EdgeParams.waypoints.map((point,index)=>point.map((coordinate,axis)=>{
   if(typeof coordinate==='number')return coordinate;
   const text=coordinate.trim(),number=Number(text);
   if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)||!Number.isFinite(number))
    fail('Enter a finite '+(axis?'Y':'X')+' coordinate for waypoint '+(index+1));
   return number;
  }));
 }
 value.metadata=parseData(meta);if(!value.metadata||Array.isArray(value.metadata))fail('Metadata is a JSON object');if(!identity.trim())fail('Identity cannot be empty');const newId=idType==='number'?Number(identity):identity;

 const portsEdited=kind==='node'&&(!equalNative(value.ports,current.ports)||
  !equalNative(portOrigins.current,current.ports.map(port=>port.id)));
 if(makeRoom){
  const {width,height}=value.NodeParams;
  if(!changesSize||key(newId)!==key(current.id)||
     !equalNative({...value.NodeParams,width:current.NodeParams.width,height:current.NodeParams.height},current.NodeParams))
   fail('Make room changes width and height in place. Apply other geometry separately.');
  next=resizeNode(document,current.id,width,height,true);
  const fields=Object.entries(value).filter(([name,v])=>name!=='id'&&name!=='NodeParams'&&!equalNative(v,current[name]));
  if(portsEdited)next=editNodePorts(next,next.nodes.find(node=>node.id===current.id),value,portOrigins.current);
  else if(fields.length)next=update(next,{target:current.id,kind:'node',...Object.fromEntries(fields)});
 }else if(portsEdited){
  next=editNodePorts(document,current,value,portOrigins.current);
  if(key(newId)!==key(current.id))next=rename(next,current.id,newId,'node');
 }else if(kind==='diagram'){value.id=newId;next=value;}
 else if(key(newId)===key(current.id)){
  const fields=Object.entries(value).filter(([name,v])=>name!=='id'&&!equalNative(v,current[name]));
  const patch=Object.fromEntries(fields.map(([name,v])=>[name==='source'||name==='target'?name+'_id':name,v]));
  next=fields.length?update(document,{target:current.id,kind,...patch}):document;
 }else{
  value.id=current.id;
  next=clone(document);
  next[kind+'s']=next[kind+'s'].map(x=>key(x.id)===active.key?value:x);
  next=rename(next,current.id,newId,kind);
 }

 store.commit(next,makeRoom?'resize and make room':'properties');if(kind==='node')store.select([...new Set([...state.selection.nodes.map(id=>key(id)===key(current.id)?newId:id),newId])],state.selection.edges);else if(kind==='edge')store.select(state.selection.nodes,[...new Set([...state.selection.edges.map(id=>key(id)===key(current.id)?newId:id),newId])]);setDirty(false);setActive({kind,key:kind==='diagram'?'':key(newId)});}catch(e){store.say(e.message);}};

 const identityFields=<>
  <label className="de-field"><span>Identity type</span><select aria-label="Identity type" value={idType} onChange={e=>{setIdType(e.target.value);setDirty(true);}}><option value="string">String</option><option value="number">Safe integer</option></select></label>

 <label className="de-field"><span>Identity</span><input aria-label="Identity" value={identity} onChange={e=>{setIdentity(e.target.value);setDirty(true);}}/></label>
 </>;
 return <aside className="de-inspector" aria-label="Diagram inspector" onKeyDown={event=>{
  if(!desktopWorkspace||event.defaultPrevented||event.nativeEvent.isComposing||
   event.key!=='Enter'||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||!dirty||applyDisabled)return;
  event.preventDefault();event.stopPropagation();apply();
 }}><header><strong>{kind==='diagram'?'Diagram':kind==='node'?(desktopWorkspace?'Shape':'Node'):'Connection'} properties</strong><button title={desktopWorkspace?"Open diagram properties":undefined} onClick={()=>setActive({kind:'diagram',key:''})}>Diagram</button></header>

 {!desktopWorkspace&&identityFields}
 <label className="de-field"><span>{kind==='diagram'?'Title':'Label'}</span><textarea ref={labelField} data-properties-label aria-label={kind==='diagram'?'Title':'Label'} value={draft[kind==='diagram'?'title':'label']} onChange={e=>set(kind==='diagram'?'title':'label',e.target.value)}/></label>

 {desktopWorkspace&&kind!=='diagram'&&<fieldset className="de-param de-quick-properties">
  <legend>{kind==='node'?'Size':'Arrows'}</legend>
  {(kind==='node'?['width','height']:['direction','arrowhead']).map(field=>{
   const params=kind==='node'?'NodeParams':'EdgeParams';
   return <Field key={field} name={field} spec={schema.params[params][field]} value={draft[params][field]}
    doc={d} element={draft} displayLabel={desktopFieldLabel(params,field)} onChange={value=>set(params,{...draft[params],[field]:value})}/>;
  })}
 </fieldset>}
 {kind==='edge'&&<fieldset className="de-param"><legend>Connection endpoints</legend>
  {['source','target'].map(role=>{
   const name=role+'_port';
   return <React.Fragment key={role}>
    <label className="de-field"><span>{role}</span><select aria-label={role} value={key(draft[role])}
     onChange={event=>changeEndpoint(role,d.nodes.find(n=>key(n.id)===event.target.value).id)}>
     {d.nodes.map(n=><option key={key(n.id)} value={key(n.id)}>{n.label||String(n.id)} ({typeof n.id})</option>)}
    </select></label>
    <Field name={name} spec={schema.params.EdgeParams[name]} value={draft.EdgeParams[name]}
     doc={d} element={draft} onChange={value=>set('EdgeParams',{...draft.EdgeParams,[name]:value})}/>
   </React.Fragment>;
  })}
  {attachmentPending&&<p role="status">Choose a port or an untyped connection for the changed endpoint.</p>}
 </fieldset>}

 {(kind==='diagram'?['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']:kind==='node'?['NodeParams','NodeStyleParams','ImageParams','NodeContentParams']:['EdgeParams','EdgeStyleParams']).map(name=><Params key={name} name={name} value={draft[name]} set={v=>set(name,v)} doc={d} element={draft} exclude={name==='EdgeParams'?['source_port','target_port',...(desktopWorkspace?['direction','arrowhead']:[])]:name==='NodeParams'&&desktopWorkspace?['width','height']:[]} desktopWorkspace={desktopWorkspace}/>)}

 {kind==='edge'&&d.EditorParams.editable&&<section aria-label="Connector waypoints" className="de-param">
  <p>{current.EdgeParams.waypoints.length} waypoints. Drag a numbered handle or use its arrow keys. Delete removes the focused waypoint.</p>
  <button ref={addWaypointButton} type="button" data-studio-command="Properties" disabled={dirty||current.EdgeParams.waypoints.length>=schema.params.EdgeParams.waypoints.max_items} onClick={addWaypoint}>Add waypoint</button>
  <button type="button" disabled={dirty||!current.EdgeParams.waypoints.length} onClick={clearWaypoints}>Clear waypoints</button>
  {!!draft.EdgeParams.waypoints.length&&<details className="de-waypoint-coordinates">
   <summary>Exact coordinates</summary>
   <p>Coordinates use diagram units. Apply properties to commit without grid snapping.</p>
   <table aria-label="Waypoint coordinates">
    <thead><tr><th scope="col">Waypoint</th><th scope="col">X</th><th scope="col">Y</th></tr></thead>
    <tbody>{draft.EdgeParams.waypoints.map((point,index)=><tr key={index}>
     <th scope="row">{index+1}</th>
     {point.map((value,axis)=><td key={axis}><input inputMode="decimal"
      aria-label={'Waypoint '+(index+1)+' '+(axis?'Y':'X')} value={Object.is(value,-0)?'-0':value}
      onChange={event=>{
       const text=event.target.value;
       set('EdgeParams',{...draft.EdgeParams,waypoints:draft.EdgeParams.waypoints.map((coordinates,i)=>
        i===index?coordinates.map((coordinate,j)=>j===axis?text:coordinate):coordinates)});
      }}/></td>)}
    </tr>)}</tbody>
   </table>
  </details>}
 </section>}
 {kind==='node'&&<details className="de-param" ref={portSection} data-workspace-section="ports">
  <summary>Ports and connection points</summary>
  <p>Declare an optional value type and maximum distinct links per named port. Blank maximum is unlimited; zero blocks this port.</p>
  {draft.ports.map((port,i)=>{
   const count=attachedPorts.get(portOrigins.current[i])||0;
   return <fieldset key={i}><legend>Port {i+1}</legend>
    {count>0&&<p>{count===1?'1 connection':count+' connections'} attached. Changing the ID keeps these connections attached. Reconnect or remove them before deleting this port.</p>}
    {Object.entries(schema.params.Port).map(([name,spec])=><Field key={name} name={name} spec={spec} value={port[name]} doc={d}
     onChange={value=>set('ports',draft.ports.map((item,j)=>i===j?{...item,[name]:value}:item))}/>)}
    <button type="button" disabled={count>0} onClick={()=>{
     portOrigins.current=portOrigins.current.filter((_,j)=>i!==j);
     set('ports',draft.ports.filter((_,j)=>i!==j));
    }}>Remove port {i+1}</button>
   </fieldset>;
  })}
  <button type="button" onClick={()=>{
   if(desktopWorkspace)newPort.current=draft.ports.length;
   const ids=new Set(draft.ports.map(port=>port.id));
   let index=1;
   while(ids.has('port-'+index))index++;
   portOrigins.current=[...portOrigins.current,null];
   set('ports',[...draft.ports,{...defaults('Port'),id:'port-'+index}]);
  }}>Add port</button>
 </details>}

 {(roles.length>0||gateway||defaultable||conditional||semanticKind==='bpmn-timer-catch')&&<fieldset className="de-param"><legend>BPMN</legend>
  {roles.length>0&&<label>BPMN role<select value={bpmn.type??''} onChange={e=>setBpmn('type',e.target.value)}><option value="">Automatic</option>{roles.map(v=><option key={v}>{v}</option>)}</select></label>}
  {gateway&&<label>Gateway direction<select value={bpmn.gatewayDirection??''} onChange={e=>setBpmn('gatewayDirection',e.target.value)}><option value="">Unspecified</option>{['Converging','Diverging','Mixed'].map(v=><option key={v}>{v}</option>)}</select></label>}
  {defaultable&&<label>Default sequence flow<select value={bpmn.defaultFlow??''} onChange={e=>setBpmn('defaultFlow',e.target.value)}><option value="">None</option>{d.edges.filter(e=>key(e.source)===key(draft.id)&&typeof e.id==='string').map(e=><option key={e.id} value={e.id}>{e.label?e.label+' ('+e.id+')':e.id}</option>)}</select></label>}
  {conditional&&<label>Sequence condition<input value={bpmn.condition??''} onChange={e=>setBpmn('condition',e.target.value)}/></label>}
  {semanticKind==='bpmn-timer-catch'&&<label>Timer duration<input value={bpmn.timerDuration??''} placeholder="PT15M" onChange={e=>setBpmn('timerDuration',e.target.value)}/></label>}
 </fieldset>}
 {desktopWorkspace&&<details className="de-param"><summary>{kind==='diagram'?'Diagram identity':'Object identity'}</summary>{identityFields}</details>}
 <details className="de-param" data-workspace-section="metadata"><summary>{desktopWorkspace?'Metadata':'Metadata / supplied JSON data'}</summary><textarea aria-label="Metadata" value={meta} rows={7} onChange={e=>{setMeta(e.target.value);setDirty(true);}}/></details>

 <footer className="de-inspector-actions">{dirty&&stale(state)&&<p role="alert">Changed externally; reload properties first.</p>}<button data-studio-command="Properties" className="de-primary" disabled={applyDisabled||desktopWorkspace&&!dirty} aria-keyshortcuts={desktopWorkspace?'Control+Enter Meta+Enter':undefined} onClick={()=>apply()}>Apply properties</button>
 {changesSize&&<button disabled={applyDisabled} onClick={()=>apply(true)}>Apply size and make room</button>}
 <button onClick={load}>Reload properties</button></footer>

 </aside>;

}

function connectionEndpointLabel(edge,nodes){
 const endpoint=id=>nodes.get(key(id))?.label.trim()||String(id);
 const direction=edge.EdgeParams.direction;
 const link=direction==='undirected'?' — ':direction==='bidirectional'?' ↔ ':' → ';
 return endpoint(edge.source)+link+endpoint(edge.target);
}

function connectionDisplayLabel(edge,nodes){
 return edge.label.trim()?edge.label:connectionEndpointLabel(edge,nodes);
}

const SuppliedProperties=memo(function SuppliedProperties({value,edge=false}){const[open,setOpen]=useState(false);return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{edge?'Supplied connection properties':'Supplied properties'}</summary>{open&&<pre>{stringifyData(value,2)}</pre>}</details>;});
const IncidentConnections=memo(function IncidentConnections({node,edges,nodes,reveal}){
 const [open,setOpen]=useState(false),[page,setPage]=useState(0);
 const id=key(node.id);
 const matches=useMemo(()=>open?edges.filter(edge=>key(edge.source)===id||key(edge.target)===id):[],[open,edges,id]);
 const pageSize=20,pages=Math.max(1,Math.ceil(matches.length/pageSize)),current=Math.min(page,pages-1);
 const first=current*pageSize,last=Math.min(first+pageSize,matches.length);
 return <details className="de-incident-connections" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Declared connections</summary>
  {open&&(matches.length===0?<p>No connections for this node.</p>:<>
   <div className="de-explorer-paging">
    <span aria-live="polite">{first+1}-{last} of {matches.length} connections</span>
    {pages>1&&<>
     <button disabled={!current} onClick={()=>setPage(current-1)}>Previous connections</button>
     <button disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Next connections</button>
    </>}
   </div>
   <ul>{matches.slice(first,last).map(edge=>{
    const outgoing=key(edge.source)===id,peerId=outgoing?edge.target:edge.source;
    const peer=nodes.get(key(peerId)),direction=key(peerId)===id?'Self connection':
     edge.EdgeParams.direction==='undirected'?'Undirected':
     edge.EdgeParams.direction==='bidirectional'?'Bidirectional':outgoing?'Outgoing':'Incoming';
    const connectionLabel=connectionDisplayLabel(edge,nodes),nodeLabel=peer.label||String(peer.id);
    return <li key={key(edge.id)}>
     <small>{direction}</small>
     <div className="de-explorer-endpoints">
      <button onClick={event=>reveal('edge',edge.id,event.currentTarget)}>
       <span>Connection: {connectionLabel}</span><small>{typeof edge.id} {String(edge.id)}</small>
      </button>
      <button onClick={event=>reveal('node',peer.id,event.currentTarget)}>
       <span>Node: {nodeLabel}</span><small>{typeof peer.id} {String(peer.id)}</small>
      </button>
     </div>
    </li>;
   })}</ul>
  </>)}
 </details>;
});

function RouteProblems({report,state,layers,reveal,restore,separate,recheck,dismiss}){
 const [page,setPage]=useState(0);
 const stale=!matchesEditSource(report.baseline,state);
 const doc=report.baseline.source;
 const nodes=useMemo(()=>new Map(doc.nodes.map(node=>[key(node.id),node])),[doc.nodes]);
 const edges=useMemo(()=>new Map(doc.edges.map(edge=>[key(edge.id),edge])),[doc.edges]);
 const pages=Math.max(1,Math.ceil(report.problems.length/25)),current=Math.min(page,pages-1);
 return <section className="de-route-report" aria-label="Connector route review">
  <h3>Connector routes</h3>
  <p role="status">{stale?'The diagram changed. Check routes again.':
   report.problems.length+' of '+report.count+' orthogonal connections '+(report.problems.length===1?'needs':'need')+' route review.'}</p>
  <p>{report.crossings} {report.crossings===1?'connection crosses':'connections cross'} shape obstacles; {report.overlaps.pairs.length} disjoint connection {report.overlaps.pairs.length===1?'pair shares':'pairs share'} straight channels.</p>
  <p>{report.intersections.pairs.length} unrelated connection pairs intersect. Crossings may be intentional; they do not create connections.</p>
  <p>Review curves, shared-endpoint relationships and overall readability visually.</p>
  {!report.overlaps.complete&&<p role="status">The overlap review reached its search limit. Additional shared channels may remain.</p>}
  {!report.intersections.complete&&<p role="status">The crossing review reached its search limit. Additional intersections may remain.</p>}
  <div className="de-explorer-paging"><button onClick={recheck}>Check routes again</button><button onClick={dismiss}>Close route review</button></div>
  {report.problems.length>0&&<ol start={current*25+1}>{report.problems.slice(current*25,(current+1)*25).map(problem=>{
   const edge=edges.get(key(problem.id)),available=layers?.edges.get(key(edge.id))?.editable!==false;
   return <li key={key(edge.id)}>
    <button data-route-focus disabled={stale||!available} onClick={event=>reveal('edge',edge.id,event.currentTarget)}>
     {connectionDisplayLabel(edge,nodes)}
    </button>
    <small>{problem.collisions} obstacle {problem.collisions===1?'crossing':'crossings'}{edge.EdgeParams.waypoints.length?' · authored waypoints':''}</small>
    {problem.peers.length>0&&<small>Shared channel with {problem.peers.map(id=>connectionDisplayLabel(edges.get(key(id)),nodes)).join('; ')}</small>}
    {problem.crossed.length>0&&<small>Intersects {problem.crossed.map(id=>connectionDisplayLabel(edges.get(key(id)),nodes)).join('; ')}</small>}
    {!available&&<small>Show and unlock its layer to inspect this connection.</small>}
    {edge.EdgeParams.waypoints.length>0&&<div className="de-explorer-paging">
     <button aria-label={'Use automatic route for '+connectionDisplayLabel(edge,nodes)} disabled={stale||!available||state.mode!=='author'||!state.doc.EditorParams.editable}
      onClick={()=>restore(edge.id)}>Use automatic route</button>
     <small>Removes authored waypoints. Undo restores them.</small>
    </div>}
   </li>;
  })}</ol>}
  {pages>1&&<nav className="de-explorer-paging" aria-label="Route review pages">
   <button disabled={current===0} onClick={()=>setPage(current-1)}>Previous routes</button>
   <span>{current+1} / {pages}</span>
   <button disabled={current+1===pages} onClick={()=>setPage(current+1)}>Next routes</button>
  </nav>}
  <CaptionProblems report={report} state={state} layers={layers} reveal={reveal} separate={separate}/>
 </section>;
}

function CaptionProblems({report,state,layers,reveal,separate}){
 const [page,setPage]=useState(0),review=report.captions;
 const stale=!matchesEditSource(report.baseline,state);
 const doc=report.baseline.source;
 const edges=useMemo(()=>new Map(doc.edges.map(edge=>[key(edge.id),edge])),[doc.edges]);
 const nodes=useMemo(()=>new Map(doc.nodes.map(node=>[key(node.id),node])),[doc.nodes]);
 const pages=Math.max(1,Math.ceil(review.problems.length/25)),current=Math.min(page,pages-1);
 return <section aria-label="Caption placement review">
  <h4>Caption placement</h4>
  <p>{review.problems.length} captions intersect shapes, group headings, other captions or unrelated connector corridors. {review.assessed} of {review.count} captions assessed.</p>
  {!review.complete&&<p role="status">Caption review reached its work limit. Additional conflicts may remain.</p>}
  <p>Uses mounted caption measurements where available and conservative orthogonal-route corridors ({review.routesAssessed} of {review.routesCount} routes). Own connectors and curves are excluded. Publication readability is not assessed.</p>
  <ol start={current*25+1}>{review.problems.slice(current*25,(current+1)*25).map(problem=>{
   const edge=edges.get(key(problem.id)),available=layers?.edges.get(key(edge.id))?.editable!==false;
   return <li key={key(edge.id)}>
    <button data-caption-focus disabled={stale||!available} onClick={event=>reveal('edge',edge.id,event.currentTarget)}>{connectionDisplayLabel(edge,nodes)}</button>
    {problem.nodes.length>0&&<small>Intersects {problem.nodes.map(id=>nodes.get(key(id)).label||String(id)).join('; ')}</small>}
    {problem.captions.length>0&&<small>Overlaps {problem.captions.map(id=>connectionDisplayLabel(edges.get(key(id)),nodes)).join('; ')}</small>}
    {problem.connections.length>0&&<small>Crossed by {problem.connections.map(id=>connectionDisplayLabel(edges.get(key(id)),nodes)).join('; ')}</small>}
    {!available&&<small>Show and unlock its layer to inspect this caption.</small>}
    <button aria-label={'Separate caption for '+connectionDisplayLabel(edge,nodes)} disabled={stale||!available||state.mode!=='author'||!state.doc.EditorParams.editable} onClick={()=>separate(edge.id)}>Separate this caption</button>
   </li>;
  })}</ol>
  {pages>1&&<nav className="de-explorer-paging" aria-label="Caption review pages">
   <button disabled={!current} onClick={()=>setPage(current-1)}>Previous captions</button><span>{current+1} / {pages}</span>
   <button disabled={current+1===pages} onClick={()=>setPage(current+1)}>Next captions</button>
  </nav>}
 </section>;
}

const DiagramExplorer=memo(function DiagramExplorer({doc,reveal,editObject,reader,docked=false,shown=true,layers,selection,focusCanvas}){
 const [expanded,setExpanded]=useState(false),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 const [groupKey,setGroupKey]=useState(null);
 const open=docked?shown:expanded;
 const names=useMemo(()=>docked&&open?new Map(layersOf(doc).map(layer=>[layer.id,layer.name])):null,[docked,open,doc.metadata]);
 const location=(kind,id)=>names?.get(layers?.[kind+'s'].get(key(id))?.layer??baseLayer);
 const readerLayers=reader?layers:null;
 const visibleNodes=useMemo(()=>readerLayers?doc.nodes.filter(node=>readerLayers.nodes.get(key(node.id)).visible):doc.nodes,[readerLayers,doc.nodes]);
 const visibleEdges=useMemo(()=>readerLayers?doc.edges.filter(edge=>readerLayers.edges.get(key(edge.id)).visible):doc.edges,[readerLayers,doc.edges]);
 const nodes=useMemo(()=>open?new Map(visibleNodes.map(value=>[key(value.id),value])):null,[open,visibleNodes]);
 const group=groupKey===null?null:nodes?.get(groupKey);
 const scope=group?.NodeParams.shape==='group'&&layers?.nodes.get(groupKey)?.editable!==false?group:null;
 const items=useMemo(()=>{
  if(!open)return [];
  if(!scope)return [...visibleNodes.map(value=>({kind:'node',value})),...visibleEdges.map(value=>({kind:'edge',value}))];

  const children=new Map();
  for(const node of visibleNodes){
   if(node.NodeParams.parent===null)continue;
   const parent=key(node.NodeParams.parent);
   if(!children.has(parent))children.set(parent,[]);
   children.get(parent).push(key(node.id));
  }
  const members=new Set(),pending=[...(children.get(key(scope.id))??[])];
  for(let i=0;i<pending.length;i++){
   const id=pending[i];
   members.add(id);
   for(const child of children.get(id)??[])pending.push(child);
  }
  return [...visibleNodes.filter(node=>members.has(key(node.id))).map(value=>({kind:'node',value})),
   ...visibleEdges.filter(edge=>members.has(key(edge.source))&&members.has(key(edge.target))).map(value=>({kind:'edge',value}))];
 },[open,scope,visibleNodes,visibleEdges]);
 const matches=useMemo(()=>{
  const typed=docked&&query.trimStart().match(/^(?:(node|edge)\s+)?(number|string)\s+(.+)$/is);
  if(typed){
   const [,scope,type,raw]=typed;
   const numeric=type.toLowerCase()==='number';
   const id=numeric?Number(raw):raw;
   return numeric&&(!/^[+-]?\d+$/.test(raw.trim())||!Number.isSafeInteger(id))?[]:
    items.filter(({kind,value})=>(!scope||kind===scope.toLowerCase())&&value.id===id);
  }
  const text=query.trim().toLowerCase();
  const endpointQuery=docked?text.match(/^edge\s+(.+)$/s)?.[1]:null;
  if(endpointQuery)return items.filter(({kind,value})=>kind==='edge'&&
   [value.label,String(value.id),connectionEndpointLabel(value,nodes),location(kind,value.id)??'']
    .some(field=>field.toLowerCase().includes(endpointQuery)));
  if(!text)return items;
  const found=[];
  for(const item of items){
   const {kind,value}=item;
   const identity=value.label+' '+kind+' '+typeof value.id+' '+String(value.id)+' '+(location(kind,value.id)??'');
   if(identity.toLowerCase().includes(text)){found.push(item);continue;}
   if(kind!=='node')continue;
   for(const [role,body] of compartmentText(value)){
    const offset=body.toLowerCase().indexOf(text);
    if(offset<0)continue;
    const from=Math.max(body.lastIndexOf('\n',offset-1)+1,offset-28);
    const after=body.indexOf('\n',offset+text.length);
    const to=Math.min(after===-1?body.length:after,offset+Math.max(96,text.length));
    found.push({...item,compartment:{role,excerpt:body.slice(from,to).trim()}});
    break;
   }
  }
  return found;
 },[docked,items,query,names,layers,nodes]);
 const pages=Math.max(1,Math.ceil(matches.length/50)),current=Math.min(page,pages-1);
 const visible=matches.slice(current*50,(current+1)*50);
 const results=useRef(null),search=useRef(null),shortcuts=useId();
 const changeScope=id=>{
  setGroupKey(id===null?null:key(id));
  setPage(0);
  setQuery('');
  search.current?.focus();
 };
 const editShortcut=event=>event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&
  !event.altKey&&!event.shiftKey&&!event.nativeEvent.isComposing;
 const handleSearch=event=>{
  if(editObject&&editShortcut(event)&&query.trim()&&matches.length===1){
   const {kind,value}=matches[0];
   if(layers?.[kind+'s'].get(key(value.id))?.editable===false)return;
   event.preventDefault();event.stopPropagation();editObject(kind,value.id);return;
  }
  if(!docked||event.nativeEvent.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(event.key==='Escape'&&focusCanvas){
   event.preventDefault();event.stopPropagation();focusCanvas();return;
  }
  if(event.key!=='ArrowDown'&&(event.key!=='Enter'||!query.trim()||matches.length!==1))return;
  const first=results.current?.querySelector('button[data-find-result]:not(:disabled)');
  if(!first)return;
  event.preventDefault();event.stopPropagation();
  if(event.key==='Enter'){
   const {kind,value}=visible[0];
   reveal(kind,value.id,event.currentTarget);
  }else first.focus();
 };
 const handleFindResult=(event,kind,id)=>{
  if(editObject&&editShortcut(event)){
   event.preventDefault();event.stopPropagation();editObject(kind,id);return;
  }
  if(!docked||event.nativeEvent.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
  if(event.key==='Escape'){
   event.preventDefault();event.stopPropagation();search.current?.focus();return;
  }
  if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
  const buttons=[...results.current.querySelectorAll('button[data-find-result]:not(:disabled)')];
  const index=buttons.indexOf(event.currentTarget);
  if(index===-1)return;
  event.preventDefault();event.stopPropagation();
  const next=event.key==='ArrowUp'?index-1:index+1;
  (next<0?search.current:buttons[next])?.focus();
 };
 const content=open&&<div className="de-explorer-body">
   <label>{docked?"Find by label, details, typed identity, or layer":"Find by label, details, or typed identity"}<input ref={search} type="search" aria-label="Find diagram content" aria-describedby={docked?shortcuts:undefined} onKeyDown={handleSearch} placeholder={docked?"Label, details, typed ID, or layer":"Label, details, number 1, string 1"} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/></label>
   {scope&&<div className="de-explorer-paging">
    <span role="status">Within {scope.label||String(scope.id)}</span>
    {scope.NodeParams.parent!==null&&<button onClick={()=>changeScope(scope.NodeParams.parent)}>Search parent group</button>}
    <button onClick={()=>changeScope(null)}>Search whole diagram</button>
   </div>}
   {docked&&<p className="de-find-keys" id={shortcuts}>Prefix with “edge” to find connections by endpoint. ↑/↓ moves between matches · Enter selects{editObject?' · Ctrl/Cmd+Enter edits properties':''} · Esc backs out</p>}
   <div className="de-explorer-paging">
    <span aria-live="polite">{matches.length?current*50+1:0}-{Math.min((current+1)*50,matches.length)} of {matches.length} matches</span>
    <button disabled={!current} onClick={()=>setPage(current-1)}>Previous results</button>
    <button disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Next results</button>
   </div>
   <div ref={results} className="de-reader-list">{visible.map(({kind,value,compartment})=>{
    const label=kind==='edge'?connectionDisplayLabel(value,nodes):value.label||String(value.id);
    const unavailable=(docked||reader)&&layers?.[kind+'s'].get(key(value.id))?.editable===false;
    return <article key={kind+key(value.id)}>
    <div className="de-find-result-actions">
     <button data-find-result title="Select and focus this object"
      disabled={unavailable}
      aria-current={docked&&selection?.[kind+'s'].includes(value.id)?'true':undefined}
      aria-keyshortcuts={editObject?'Control+Enter Meta+Enter':undefined}
      onKeyDown={event=>handleFindResult(event,kind,value.id)}
      onClick={event=>reveal(kind,value.id,event.currentTarget)}>{label}</button>
     {editObject&&<button disabled={unavailable} aria-label={'Edit properties for '+label}
      onClick={()=>editObject(kind,value.id)}>Edit properties</button>}
     {docked&&kind==='node'&&value.NodeParams.shape==='group'&&<button disabled={unavailable}
      aria-label={'Find inside '+label} onClick={()=>changeScope(value.id)}>Find inside</button>}
    </div>
    <small>{kind} / {typeof value.id} {String(value.id)}{location(kind,value.id)&&' · '+location(kind,value.id)}</small>
    {compartment&&<small className="de-find-compartment">{compartment.role}: {compartment.excerpt}</small>}
    {kind==='edge'&&<div className="de-explorer-endpoints">{['source','target'].map(role=>{
     const id=value[role],label=nodes.get(key(id)).label,typed=typeof id+' '+String(id);
     const endpoint=role==='source'?'Source':'Target';
     return <button key={role} title={'Focus '+role+' node'} onClick={event=>reveal('node',id,event.currentTarget)}>
      <span>{endpoint}: {label||typed}</span>{label&&<small>{typed}</small>}
     </button>;
    })}</div>}
    {kind==='node'&&<IncidentConnections node={value} edges={visibleEdges} nodes={nodes} reveal={reveal}/>}
    <SuppliedProperties value={value} edge={kind==='edge'}/>
   </article>;})}</div>
  </div>;
 if(docked)return <section className="de-docked-explorer" aria-label="Find objects">{content}</section>;
 return <details className="de-reader-content" onToggle={event=>{if(event.target===event.currentTarget)setExpanded(event.currentTarget.open);}}>
  <summary>{reader?'Explore diagram content':'Find in diagram'} - {visibleNodes.length} nodes, {visibleEdges.length} connections</summary>
  {content}
 </details>;
});

// Transient authoring menu; all actions delegate to the existing store/API.
function ContextActions({at,items,onClose}){const ref=useRef();useLayoutEffect(()=>{const el=ref.current,place=()=>{const r=el.getBoundingClientRect();el.style.left=Math.min(Math.max(8,at.x),Math.max(8,innerWidth-r.width-8))+'px';el.style.top=Math.min(Math.max(8,at.y),Math.max(8,innerHeight-r.height-8))+'px';};place();el.querySelector('button:not(:disabled)')?.focus();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);},[at]);return <div ref={ref} className="de-context-menu" role="menu" aria-label="Diagram context actions" style={{left:at.x,top:at.y}} onKeyDown={e=>{const buttons=[...ref.current.querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}if(e.key==='Tab'){onClose(true);}if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose(true);}}}>{items.map(item=><button role="menuitem" key={item.label} disabled={item.disabled} onClick={()=>{onClose(true);item.action();}}>{item.label}</button>)}</div>;}

function loadTemplate(store,name,expectedRevision,canvas=null,mode=null){
 const current=store.get();
 if(store.snapshot().mode!=='author'||!current.EditorParams.editable)fail('Editing requires author mode and editable document');
 if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
 if(current.nodes.length)fail('Start with an empty diagram to load a template');
 const template=makeTemplate(name,null,mode?{...defaults('ThemeParams'),mode}:null,current.id);
 template.metadata={...current.metadata,...template.metadata};
 if(canvas?.width>0&&canvas.height>0){
  const world=positions(template);
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const node of template.nodes){
   const {x,y}=world.get(key(node.id));
   left=Math.min(left,x);top=Math.min(top,y);
   right=Math.max(right,x+node.NodeParams.width);bottom=Math.max(bottom,y+node.NodeParams.height);
  }
  const {min_zoom,max_zoom}=template.InteractionParams;
  const bounds={x:left,y:top,width:right-left,height:bottom-top};
  const {width,height,controlsInset}=canvas;
  const padding=.15;
  const defaultInset=Math.floor((width-width/(1+padding))/2);
  const fitPadding=controlsInset>defaultInset?{x:padding,y:padding,left:controlsInset+'px'}:padding;
  template.ViewportParams=getViewportForBounds(bounds,width,height,min_zoom,max_zoom,fitPadding);
 }
 let result;
 flushSync(()=>{result=store.commit(template,'load template');});
 return result;
}

function AuthoringDialog({label,cancel,onKeyDown,children,className="",initialFocus=null}){
 const ref=useRef(null);
 useLayoutEffect(()=>{
  const dialog=ref.current;
  dialog.showModal();
  if(initialFocus)dialog.querySelector(initialFocus)?.focus();
  return ()=>dialog.close();
 },[]);
 return <dialog ref={ref} className={"de-label-overlay de-component-dialog de-authoring-dialog "+className}
  aria-label={label} onCancel={event=>{event.preventDefault();cancel();}}
  onKeyDown={event=>{
   event.stopPropagation();
   onKeyDown?.(event);
   if(event.key!=='Tab'||event.defaultPrevented)return;
   const dialog=event.currentTarget;
   const stops=[...dialog.querySelectorAll('button,input,textarea,select,a[href],[tabindex]')]
    .filter(element=>element.tabIndex>=0&&!element.matches(':disabled')&&element.getClientRects().length&&getComputedStyle(element).visibility==='visible');
   const first=stops[0],last=stops.at(-1),active=dialog.ownerDocument.activeElement;
   if(!first||(event.shiftKey?active===first:active===last)){
    event.preventDefault();
    (event.shiftKey?last:first)?.focus();
   }
  }}>
  {children}
 </dialog>;
}

const quickStyles=[
 {name:'Accent',fill:'#155e75',border_color:'#22d3ee',color:'#ffffff'},
 {name:'Decision',fill:'#78350f',border_color:'#fbbf24',color:'#ffffff'},
 {name:'Complete',fill:'#14532d',border_color:'#4ade80',color:'#ffffff'},
 {name:'Outline',fill:null,border_color:null,color:null}
];

const viewingFrames={
 wide:{label:'Landscape 16:9',width:1080,height:608},
 wide16x10:{label:'Landscape 16:10',width:1440,height:900},
 standard:{label:'Standard 4:3',width:960,height:720},
 square:{label:'Square',width:800,height:800},
 portrait:{label:'Portrait page',width:794,height:1123},
};
function slideArtwork(diagram,frame=viewingFrames.wide){
 const markup=desktopPublicationSvg(diagram);
 const picture=new DOMParser().parseFromString(markup,'image/svg+xml');
 const [, ,width,height]=picture.documentElement.getAttribute('viewBox').split(/\s+/).map(Number);
 const scale=Math.min(frame.width/width,frame.height/height);
 const labels=[...picture.querySelectorAll('text[font-size]')].filter(text=>text.textContent.trim())
  .map(text=>Number(text.getAttribute('font-size'))).filter(size=>size>0);
 const nativeEdges=new Map(diagram.edges.map(edge=>[key(edge.id),edge]));
 const routes=[...picture.querySelectorAll('[data-edge-id]')].flatMap(path=>{
  const id=JSON.parse(path.getAttribute('data-edge-id')),edge=nativeEdges.get(key(id));
  return edge?.EdgeParams.routing==='orthogonal'?[{id,path:path.getAttribute('d'),selfLoop:key(edge.source)===key(edge.target)}]:[];
 });
 const crossings=routeCrossings(diagram,routes);
 return {image:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup),
  width,height,labelPx:labels.length?Math.min(...labels)*scale:null,crossings};
}

function SlidePreview({preview,stale,apply,cancel,configure}){
 const frame=viewingFrames[preview.frameKey];
 return <AuthoringDialog label="Slide layout preview" className="de-slide-layout-dialog" cancel={cancel} initialFocus="[data-slide-keep]">
  <header><strong>Slide layout preview</strong></header>
  <div className="de-authoring-fields" aria-busy={preview.busy}>
   <div className="de-slide-layout-options">
   <label>Target viewing frame <select aria-label="Target viewing frame" value={preview.frameKey} onChange={event=>configure(event.target.value,preview.reflow,preview.minimumFontSize)}>
    {Object.entries(viewingFrames).map(([id,value])=><option key={id} value={id}>{value.label} · {value.width} × {value.height}</option>)}
   </select></label>
   <label><input type="checkbox" checked={preview.reflow} onChange={event=>configure(preview.frameKey,event.target.checked,event.target.checked?preview.minimumFontSize:0)}/>Reflow contents and rebuild routes</label>
   <label>Proposal text sizes <select aria-label="Proposal text sizes" disabled={!preview.reflow} value={preview.minimumFontSize} onChange={event=>configure(preview.frameKey,true,Number(event.target.value))}>
    <option value="0">Keep authored text sizes</option>
    {[20,24,28,32].map(size=><option key={size} value={size}>At least {size} native px</option>)}
   </select></label>
   </div>
   {preview.minimumFontSize>0&&<p>The proposal explicitly enlarges smaller node and caption fonts, fits their labels and reserves group-heading space. Other styles and supplied data stay intact. Native font size is not the final fitted publication size; named port labels keep their authored rendering.</p>}
   <p>{preview.reflow?'The proposal may move shapes, resize groups, rebuild routes and move captions. It may add ports for connections that use automatic attachments. Existing named ports, label text and relationships stay intact. Text sizes stay authored unless you explicitly change Proposal text sizes.':'Internal group geometry and authored routes stay protected. Enable reflow only if you want them rearranged in the proposal.'}</p>
   <p>Estimated smallest label when fitted to {frame.width} × {frame.height} px. Export canvases remain content-sized.</p>
   {preview.busy&&<p role="status">Preparing the proposed layout…</p>}
   <div className="de-slide-layout-comparison">
    {[['Current',preview.before],['Proposed',preview.after]].filter(([,art])=>art).map(([label,art])=>
     <figure key={label}>
      <figcaption>{label} {art.labelPx===null?'· no text':`· ${art.labelPx.toFixed(1)} px`} · {art.crossings.pairs.length} crossing pairs{art.crossings.complete?'':' (partial)'}</figcaption>
      <img src={art.image} style={{aspectRatio:frame.width+'/'+frame.height,maxWidth:`min(100%,${48*frame.width/frame.height}dvh)`,marginInline:'auto'}} alt={label+' diagram fitted to '+frame.label}/>
     </figure>
    )}
   </div>
   {preview.problem&&<p role="status">{preview.problem}</p>}
   <p>Crossing counts compare unrelated orthogonal routes; shared endpoints and curves are excluded. Crossings may be intentional.</p>
   {preview.after&&preview.after.crossings.pairs.length>preview.before.crossings.pairs.length&&<p role="status">The proposal has more connector crossings. Review clarity before applying.</p>}
   {preview.after?.labelPx!==null&&preview.after?.labelPx<16&&
    <p>Some labels may still be hard to read at this size. Check the exported figure at its intended display size.</p>}
   {stale&&<p role="alert">The diagram changed. Close the preview and try again.</p>}
  </div>
  <footer>
   <button data-slide-keep onClick={cancel}>Keep current layout</button>
   <button className="de-primary" disabled={preview.busy||!preview.next||stale} onClick={apply}>Apply slide layout</button>
  </footer>
 </AuthoringDialog>;
}

function QuickStyles({theme,kind,apply,cancel}){
 const connection=kind==='edge';
 const lineStyles=[
  {name:'Theme line',color:null,width:2,dash:'solid'},
  {name:'Emphasis',color:theme.accent,width:3.5,dash:'solid'},
  {name:'Secondary',color:theme.muted,width:2,dash:'dashed'},
  {name:'Reference',color:theme.accent,width:2,dash:'dotted'}
 ];
 const styles=connection?lineStyles:quickStyles;
 return <AuthoringDialog label="Quick styles" initialFocus=".de-style-preview" cancel={cancel}>
  <header><strong>Quick styles</strong><button onClick={cancel}>Close</button></header>
  <div className="de-component-actions">
   <p>{connection?'Apply line color, weight and pattern to the selected connections.':'Apply a fill, outline and text color to the selected shapes.'}</p>
   <div className="de-style-previews">{styles.map(({name,...style})=>
    <button key={name} className="de-style-preview" onClick={()=>apply(style)}>
     {connection?<span aria-hidden="true" className="de-line-preview"><i style={{borderTop:`${style.width}px ${style.dash} ${style.color??theme.accent}`}}/></span>:
      <span aria-hidden="true" style={{background:style.fill??'transparent',borderColor:style.border_color??theme.accent,color:style.color??theme.foreground}}>Aa</span>}{name}
    </button>
   )}</div>
  </div>
 </AuthoringDialog>;
}

function accentText(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
  const v=parseInt(pair,16)/255;
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
 });
 return .2126*r+.7152*g+.0722*b>.179?'#000000':'#ffffff';
}
function TemplatePicker({scope,openRevision,apply,close,dialog}){
 const [name,setName]=useState('');
 const [problem,setProblem]=useState('');
 const [mode,setMode]=useState('paper');
 const [browse,setBrowse]=useState(false);
 const appearance=useMemo(()=>({...defaults('ThemeParams'),mode}),[mode]);
 const sample=useMemo(()=>name?makeTemplate(name,null,appearance):null,[name,appearance]);
 const cards=useMemo(()=>browse&&!name?Object.entries(templateGroups).map(([category,names])=>
  <section key={category}><h3>{category}</h3><div className="de-template-cards">{names.map(value=>{
   const d=makeTemplate(value,null,appearance);
   return <button key={value} type="button" onClick={()=>{
    setName(value);setProblem('');dialog.current.querySelector('select').focus();
    dialog.current.querySelector('.de-component-actions').scrollTop=0;
   }}>
    <img alt="" src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg(d,false))}/>
    <span>{d.title}</span>
   </button>;
  })}</div></section>):null,[browse,name,appearance,dialog]);
 useEffect(()=>{
   const el=dialog.current;
   const observer=new MutationObserver(()=>setBrowse(el.open));
   observer.observe(el,{attributes:true,attributeFilter:['open']});
   return ()=>observer.disconnect();
 },[dialog]);
 const image=useMemo(()=>sample?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg(sample)):null,[sample]);
 return <dialog ref={dialog} className="de-label-overlay de-component-dialog de-template-dialog"
  aria-labelledby={scope+'-template-title'} onClose={()=>{setName('');setMode('paper');setBrowse(false);setProblem('');close();}}
  onKeyDown={event=>event.stopPropagation()}>
  <header><strong id={scope+'-template-title'}>Start from template</strong></header>
  <div className="de-component-actions">
   <label className="de-component-name"><span>Template</span>
    <select autoFocus value={name} onChange={event=>{setName(event.target.value);setProblem('');}}>
     <option value="">Choose a template</option>
     {Object.entries(templateGroups).map(([category,names])=><optgroup key={category} label={category}>
      {names.map(value=><option key={value} value={value}>{templateLabel(value)}</option>)}
     </optgroup>)}
    </select>
   </label>
   {problem&&<p role="alert">{problem}</p>}
   <div className="de-template-designs" role="group" aria-label="Diagram design">
    {schema.params.ThemeParams.mode.choices.map(value=><button type="button" key={value}
     aria-pressed={mode===value} onClick={()=>setMode(value)}>{value.replaceAll('-',' ')}</button>)}
   </div>
   {cards}
   {sample&&<figure className="de-template-preview">
    <img src={image} alt={sample.title}/>
    <figcaption>{sample.nodes.length} nodes, {sample.edges.length} connections</figcaption>
   </figure>}
  </div>
  <footer>
   <button type="button" onClick={()=>dialog.current.close()}>Cancel</button>
   {sample&&<button type="button" onClick={()=>{setName('');dialog.current.querySelector('select').focus();}}>Browse all</button>}
   <button type="button" className="de-primary" disabled={!sample}
    onClick={()=>{try{apply(name,openRevision.current,mode);}catch(error){setProblem(error.message);}}}>Use template</button>
  </footer>
 </dialog>;
}

function ComponentLibrary({editable,insert}){
 const input=useRef(null),request=useRef(0);
 const [entries,setEntries]=useState([]),[category,setCategory]=useState(''),[query,setQuery]=useState(''),
  [chosen,setChosen]=useState(''),[preview,setPreview]=useState(null),[status,setStatus]=useState('');
 const categories=[...new Set(entries.map(entry=>entry.category))].sort((a,b)=>a.localeCompare(b));
 const search=query.trim().toLowerCase();
 const visible=entries.filter(entry=>(!category||entry.category===category)&&
  (!search||entry.label.toLowerCase().includes(search)||entry.category.toLowerCase().includes(search)));
 const reset=()=>{request.current++;setChosen('');setPreview(null);setStatus('');};
 const browse=event=>{
  const files=Array.from(event.target.files);
  event.target.value='';
  if(!files.length)return;
  reset();setCategory('');setQuery('');
  const next=files.filter(file=>/\.diagram\.json$/i.test(file.name)).map(file=>{
   const path=file.webkitRelativePath||file.name,folders=path.split('/').slice(1,-1);
   return {file,path,category:folders.join(' / ')||'Uncategorized',label:file.name.replace(/\.diagram\.json$/i,'')};
  });
  next.sort((a,b)=>a.path.localeCompare(b.path));
  setEntries(next);setStatus(next.length?next.length+' component files':'No .diagram.json components in this folder');
 };
 const select=async event=>{
  const path=event.target.value,entry=visible.find(item=>item.path===path),token=++request.current;
  setChosen(path);setPreview(null);
  if(!entry){setStatus('');return;}
  setStatus('Reading component');
  try{
   const section=parseJSON(await entry.file.text());
   if(!section.nodes.length)fail('Component has no nodes');
   const count=section.nodes.length+section.edges.length;
   const thumbnail=count<=300?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg(section)):null;
   if(request.current===token){setPreview({section,thumbnail});setStatus('');}
  }catch(error){if(request.current===token)setStatus(error.message);}
 };
 return <section className="de-component-library" aria-label="Component library">
  <button type="button" onClick={()=>input.current?.click()}>Browse component folder</button>
  <input ref={input} type="file" webkitdirectory="" hidden aria-label="Choose component folder" onChange={browse}/>
  {!!entries.length&&<>
   <label className="de-component-name"><span>Search components</span><input value={query}
    onChange={event=>{reset();setQuery(event.target.value);}}/></label>
   <label className="de-component-name"><span>Category</span><select value={category}
    onChange={event=>{reset();setCategory(event.target.value);}}>
    <option value="">All categories</option>{categories.map(value=><option key={value}>{value}</option>)}
   </select></label>
   <label className="de-component-name"><span>Component</span><select value={chosen} onChange={select}>
    <option value="">{visible.length?'Choose a component':'No matching components'}</option>
    {visible.map(entry=><option key={entry.path} value={entry.path}>{entry.label} ({entry.category})</option>)}
   </select></label>
  </>}
  {preview&&<div className="de-component-preview">
   <strong>{preview.section.title}</strong>
   <p>{preview.section.nodes.length} nodes / {preview.section.edges.length} connections</p>
   {preview.thumbnail?<img src={preview.thumbnail} alt={'Preview of '+preview.section.title}/>:
    <p>Image preview is limited to 300 nodes and connections. This component can still be inserted.</p>}
   <button type="button" disabled={!editable} onClick={()=>insert(preview.section)}>Insert selected component</button>
  </div>}
  {status&&<output>{status}</output>}
 </section>;
}

const dockTabs=[['layers','Layers'],['shapes','Shape library'],['find','Find'],['navigate','Navigate'],['properties','Properties']];
function propertyTarget(nodes,edges){
 const count=nodes.length+edges.length;
 return count>1?{kind:'selection',key:''}:count===1?
  {kind:nodes.length?'node':'edge',key:key(nodes[0]??edges[0])}:{kind:'diagram',key:''};
}
function App({store,api,scope,desktopWorkspace=false,desktopRoot=null}){const state=useSyncExternalStore(store.subscribe,store.snapshot),d=state.doc,reader=state.mode==='reader',t=theme(d),[active,setActive]=useState({kind:'diagram',key:''}),[shape,setShape]=useState('roundrect'),[preview,setPreview]=useState(null),[visioDraft,setVisioDraft]=useState(null),[format,setFormat]=useState(desktopRoot?.hasAttribute('data-studio-preview')?'svg':'python'),[codeMode,setCodeMode]=useState('concise'),[editing,setEditing]=useState(null),[connecting,setConnecting]=useState(null),[contextMenu,setContextMenu]=useState(null),[guides,setGuides]=useState([]),[componentName,setComponentName]=useState(""),componentFile=useRef(null),componentPoint=useRef(null),componentDialog=useRef(null),componentTrigger=useRef(null),templateDialog=useRef(null),templateTrigger=useRef(null),templateRevision=useRef(null),gesture=useRef(null),captionCleanup=useRef(null),captionClick=useRef(null),captionFocus=useRef(null),viewportGesture=useRef(null),file=useRef(),arrangeControl=useRef(null),dataCache=useRef(new Map()),nodeCache=useRef(new Map()),edgeCache=useRef(new Map()),edgeList=useRef([]),routeCache=useRef(),portCache=useRef(),reconnecting=useRef(null),themeCache=useRef();if(!themeCache.current||themeCache.current.source!==d.ThemeParams)themeCache.current={source:d.ThemeParams,value:t};const stableTheme=themeCache.current.value;

 const [activeLayer,setActiveLayer]=useState(baseLayer),[recentShapes,setRecentShapes]=useState([]);
 useEffect(()=>{setActiveLayer(baseLayer);},[state.openVersion]);
 const canvasLayers=state.layers;
 const [navigation,setNavigation]=useState(null);
 const navigationCameras=useRef(new Map()),navigationSelection=useRef(null),leaveNavigation=useRef(null);
 const nav=desktopWorkspace&&!reader&&navigation?.openVersion===state.openVersion?navigation:null;
 const navScope=nav?.scope,navLink=nav?.connection;
 const navIndex=useMemo(()=>navScope!==undefined?navigationIndex(d,canvasLayers):null,[navScope!==undefined,d.nodes,d.edges,canvasLayers]);
 const navProjection=useMemo(()=>navIndex?navigationProjection(navIndex,navScope,navLink):null,[navIndex,navScope,navLink]);
 useEffect(()=>{
  setNavigation(null);
  navigationCameras.current.clear();
  navigationSelection.current=null;
 },[state.openVersion]);
 useEffect(()=>{if(nav&&!navProjection)setNavigation(null);},[nav,navProjection]);
 const layerSequence=desktopWorkspace?layersOf(d):null;
 const currentLayer=layerSequence?.find(layer=>layer.id===activeLayer)??layerSequence?.[0];
 const insertionLayer=currentLayer?.visible&&!currentLayer?.locked?currentLayer:null;
 const [sample,setSample]=useState(null),[styleDialog,setStyleDialog]=useState(null),[componentSaving,setComponentSaving]=useState(false);
 const run=fn=>{try{const result=fn();if(result?.catch)result.catch(e=>store.say(e.message));}catch(e){store.say(e.message);}};

 // Explicit Fit includes manually displaced captions; ordinary updates never relayout.
 const fitRequest=useRef(0),fitStage=useRef(null),fitStatus=useRef(null),fullFit=useRef(new WeakMap()),flowStore=useStoreApi();
 useEffect(()=>()=>{fitRequest.current++;fitStage.current?.dispose(false);},[]);
 const fitContent=useCallback(async(nodeIds=null,edgeIds=[],keepContext=false)=>{
  const request=++fitRequest.current,doc=store.get(),mode=store.snapshot().mode;
  fitStage.current?.dispose();
  const status=fitStatus.current;
  if(status){
   status.dataset.request=String(request);
   status.textContent=doc.edges.length>=5000?'Preparing view':'';
  }
  try{
  const {width:originWidth,height:originHeight,transform:origin}=flowStore.getState();
  const current=()=>{
   const snapshot=store.snapshot(),view=flowStore.getState();
   return request===fitRequest.current&&snapshot?.doc===doc&&snapshot.mode===mode&&
    view.width===originWidth&&view.height===originHeight&&origin.every((value,index)=>value===view.transform[index]);
  };
  const layers=store.snapshot().layers;
  const font=theme(doc).font,direction=doc.LayoutParams.direction;
  const apply=async bounds=>{
   if(!current()||!api.flow)return false;
   const live=routeCache.current;
   const {width,height,minZoom,maxZoom,edges,nodeLookup,transform:from}=flowStore.getState();
   const zoomLimit=keepContext?Math.min(maxZoom,Math.max(1,from[2])):maxZoom;
   const fit=()=>{
    // The dock can resize the real surface before React Flow's observer reports it.
    const surface=edges.length<5000?api._canvas?.querySelector('.react-flow'):null;
    const fitWidth=surface?.clientWidth||width,fitHeight=surface?.clientHeight||height;
    return keepContext||fitWidth!==width||fitHeight!==height
     ?api.flow.setViewport(getViewportForBounds(bounds,fitWidth,fitHeight,minZoom,zoomLimit,.15))
     :api.flow.fitBounds(bounds,{padding:.15});
   };
   if(edges.length<5000||!width||!height||!live?.value||
      projectionKey(live.nodes)!==projectionKey(doc.nodes)||projectionKey(live.edges)!==projectionKey(doc.edges))return fit();
   const {x,y,zoom}=getViewportForBounds(bounds,width,height,minZoom,zoomLimit,.15);
   const transform=[x,y,zoom];
   if(transform.every((value,index)=>value===from[index]))return fit();
   const visible=[];
   for(const edge of edges){
    const sourceNode=nodeLookup.get(edge.source),targetNode=nodeLookup.get(edge.target);
    if(!sourceNode||!targetNode||!isEdgeVisible({sourceNode,targetNode,width,height,transform}))continue;
    visible.push(edge);
   }
   const routing=live.value;
   const destination=getNodesInside(nodeLookup,{x:0,y:0,width,height},transform,true);
   const measured=visible.length>=512?await measureDestination(api._canvas,destination,transform,direction,current,doc.LayoutParams.algorithm==='elk-radial'):new Map();
   if(!measured||!current())return false;
   const prepared=new Map();
   const originEdges=new Set();
   for(const edge of visible){
    const sourceNode=nodeLookup.get(edge.source),targetNode=nodeLookup.get(edge.target);
    if(sourceNode&&targetNode&&isEdgeVisible({sourceNode,targetNode,width,height,transform:origin}))originEdges.add(edge.id);
   }
   const warm=(edge,record,sourceNode,targetNode)=>{
    const points=sourceNode&&targetNode&&getEdgePosition({...edge,sourceNode,targetNode,connectionMode:ConnectionMode.Loose});
    if(!points)return;
    if(!originEdges.has(edge.id))prepared.set(edge.id,points);
    if(record?.EdgeParams.routing==='orthogonal'&&edge.source!==edge.target)edgePath(record,
     {x:points.sourceX,y:points.sourceY,position:points.sourcePosition},
     {x:points.targetX,y:points.targetY,position:points.targetPosition},
     edge.source===edge.target,routing);
   };
   let started=performance.now();
   for(const edge of visible){
    const record=doc.edges[edge.data?.index];
    const source=measured.get(edge.source)||nodeLookup.get(edge.source);
    const target=measured.get(edge.target)||nodeLookup.get(edge.target);
    warm(edge,record,source,target);
    if(performance.now()-started>=8){
     await yieldToBrowser();
     if(!current())return false;
     started=performance.now();
    }
   }
   if(!current())return false;
   // Keep the origin live while preparing. At commit, use the regular
   // controlled node projection and camera without changing edge visibility.
   const canvas=api._canvas;
   let staged;
   if(measured.size&&prepared.size>=512){
    const {nodes:baseNodes,edges:baseEdges}=flowStore.getState();
    const originNodes=new Set(getNodesInside(nodeLookup,{x:0,y:0,width,height},origin,true).map(node=>node.id));
    const extraNodes=destination.filter(node=>!originNodes.has(node.id)).map(node=>node.id);
    const existingEdges=new Set();
    for(const edge of baseEdges){
     const sourceNode=nodeLookup.get(edge.source),targetNode=nodeLookup.get(edge.target);
     if(sourceNode&&targetNode&&isEdgeVisible({sourceNode,targetNode,width,height,transform:origin}))existingEdges.add(edge.id);
    }
    const extraEdges=[...prepared];
    const token=scope+'-'+request,shield=document.createElement('style');
    const selector='[data-de-fit-stage="'+token+'"]';
    shield.dataset.deFitShield=token;
    shield.textContent=selector+','+selector+' *{visibility:hidden!important;pointer-events:none!important}';
    canvas.append(shield);
    const nodes=new Set(),edges=new Map();
    const unsubscribe=flowStore.subscribe(view=>{
     if(staged.committing&&transform.every((value,index)=>value===view.transform[index]))shield.remove();
     if(!staged.committing&&(view.width!==width||view.height!==height||origin.some((value,index)=>value!==view.transform[index])))
      queueMicrotask(()=>staged.dispose());
    });
    staged={committing:false,dispose(reset=true){
     if(fitStage.current!==staged)return;
     fitStage.current=null;
     unsubscribe();
     if(reset&&canvas.isConnected)flushSync(()=>flowStore.setState({deFitStage:null}));
     shield.remove();
    }};
    fitStage.current=staged;
    for(let offset=0;offset<Math.max(extraNodes.length,extraEdges.length);offset+=64){
     for(const id of extraNodes.slice(offset,offset+64))nodes.add(id);
     for(const [id,points] of extraEdges.slice(offset,offset+64))edges.set(id,points);
     const nodeIds=baseNodes.filter(n=>originNodes.has(n.id)||nodes.has(n.id)).map(n=>n.id);
     const edgeIds=baseEdges.filter(e=>existingEdges.has(e.id)||edges.has(e.id)).map(e=>e.id);
     flushSync(()=>flowStore.setState({deFitStage:{token,nodes,edges,baseNodes,baseEdges,width,height,origin,nodeIds,edgeIds}}));
     await yieldToBrowser();
     if(!current()){staged.dispose();return false;}
    }
   }
   const focus=canvas?.contains(document.activeElement)?document.activeElement:null;
   let moving;
   if(staged)staged.committing=true;
   flushSync(()=>{
    const view=flowStore.getState();
    if(measured.size&&view.panZoom){
     view.setNodes(view.nodes.map(node=>{
      const handles=measured.get(node.id)?.internals.handleBounds;
      if(!handles)return node;
      const projected={...node,handles:[...handles.source,...handles.target]};
      if(nodeCache.current.get(node.id)===node)nodeCache.current.set(node.id,projected);
      return projected;
     }));
    }
    moving=fit();
   });
   const moved=await moving;
   if(staged)staged.dispose();
   if(!moved)return false;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const snapshot=store.snapshot(),view=flowStore.getState();
   if(request===fitRequest.current&&focus&&canvas?.isConnected&&!focus.isConnected&&document.activeElement===document.body)
    canvas.focus({preventScroll:true});
   return request===fitRequest.current&&snapshot?.mode===mode&&
    snapshot.doc.nodes===doc.nodes&&snapshot.doc.edges===doc.edges&&
    transform.every((value,index)=>value===view.transform[index]);
  };
  const previous=nodeIds===null&&!layers?fullFit.current.get(doc.nodes)?.get(doc.edges):null;
  if(previous?.font===font&&previous.direction===direction)return await apply(previous.bounds);
  const world=positions(doc),index=new Map();
  const chosen=nodeIds===null?null:new Set(nodeIds.map(key)),chosenEdges=new Set(edgeIds.map(key));
  for(const node of doc.nodes)index.set(key(node.id),node);
  if(chosen){
   if(chosenEdges.size)for(const edge of doc.edges)if(chosenEdges.has(key(edge.id))){
    chosen.add(key(edge.source));chosen.add(key(edge.target));
   }
   for(const node of doc.nodes){
    let parent=node.NodeParams.parent;
    while(parent!==null){
     const id=key(parent);
     if(chosen.has(id)){chosen.add(key(node.id));break;}
     parent=index.get(id).NodeParams.parent;
    }
   }
  }
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  const include=(x,y,width,height)=>{
   left=Math.min(left,x);top=Math.min(top,y);
   right=Math.max(right,x+width);bottom=Math.max(bottom,y+height);
  };
  for(const [id,node] of index){
   if(layers?.nodes.get(id)?.visible===false||(chosen&&!chosen.has(id)))continue;
   const {x,y}=world.get(id);
   include(x,y,node.NodeParams.width,node.NodeParams.height);
   const external=bpmnExternalLabel(node);
   if(external){
    const style=node.NodeStyleParams,size=labelMeasure(node.label,style.font_size,style.font_family||font,style.font_weight,external.width);
    include(x+external.x,y+external.y,external.width,size.height);
   }
  }
  const inside=(x,y,maxX,maxY)=>x>=left&&y>=top&&maxX+1<=right&&maxY+1<=bottom;
  let routing,started=performance.now();
  for(const edge of doc.edges){
   if(layers?.edges.get(key(edge.id))?.visible===false)continue;
   const params=edge.EdgeParams,orthogonal=params.routing==='orthogonal';
   const source=key(edge.source),target=key(edge.target),loop=source===target;
   if(!orthogonal&&!loop&&!edge.label&&!params.waypoints.length)continue;
   if(chosen&&!chosenEdges.has(key(edge.id))&&!(chosen.has(source)&&chosen.has(target)))continue;
   if(orthogonal&&!routing){
    const live=routeCache.current;
    routing=live?.nodes===doc.nodes&&live.edges===doc.edges&&live.value?live.value:routeContext(doc);
   }
   const result=edgePath(edge,
    ...edgePorts(edge,index.get(source),world.get(source),index.get(target),world.get(target),doc.LayoutParams),
    loop,orthogonal?routing:null,edge.label?null:inside);
   if(result){
    const [,x,y,route]=result;
    for(const point of route?.points||[])include(point.x,point.y,1,1);
    if(edge.label){
     const style=edge.EdgeStyleParams,m=labelMeasure(edge.label,style.font_size,style.font_family||font);
     include(x+params.label_offset_x-m.width/2,y+params.label_offset_y-m.height/2,m.width,m.height);
    }
   }
   if(performance.now()-started>=10){
    await yieldToBrowser();
    if(!current())return false;
    started=performance.now();
   }
  }
  if(!current()||left===Infinity)return false;
  const bounds={x:left,y:top,width:right-left,height:bottom-top};
  if(nodeIds===null&&!layers){
   let byEdges=fullFit.current.get(doc.nodes);
   if(!byEdges){byEdges=new WeakMap();fullFit.current.set(doc.nodes,byEdges);}
   byEdges.set(doc.edges,{font,direction,bounds});
  }
  return await apply(bounds);
  }finally{
   if(request===fitRequest.current)fitStage.current?.dispose();
   if(status?.dataset.request===String(request))status.textContent='';
  }
 },[store,api,flowStore]);
 const reveal=useCallback(async(kind,id,origin)=>{
  const nodes=kind==='node'?[id]:[],edges=kind==='edge'?[id]:[],objectKey=key(id);
  try{
   if(store.snapshot().layers?.[kind+'s'].get(objectKey)?.editable===false)fail('Show and unlock the object layer first');
   leaveNavigation.current?.(kind,objectKey);
   api.Select(nodes,edges);
   setActive({kind,key:objectKey});
   if(!await fitContent(nodes,edges,desktopWorkspace))return;
   await new Promise(requestAnimationFrame);
   // Keep the user's new focus if they moved on while the camera settled.
   if(document.activeElement!==origin)return;
   const snapshot=store.snapshot();
   if(!snapshot?.selection[kind+'s'].some(value=>key(value)===objectKey))return;
   const canvas=api._canvas;
   const object=canvas?.querySelector('.react-flow__'+kind+'[data-id="'+CSS.escape(objectKey)+'"]');
   (object?.hasAttribute('tabindex')?object:canvas)?.focus();
  }catch(e){if(store.snapshot())store.say(e.message);}
 },[api,fitContent,store,desktopWorkspace]);

 useEffect(()=>{if(reader){gesture.current=null;setContextMenu(null);setEditing(null);setConnectedDraft(null);setSlidePreview(null);setConnecting(null);setPreview(null);setVisioDraft(null);setGuides([]);slideRequests.current++;captionCleanup.current?.();captionClick.current=null;}},[reader]);

 const [canvasSize,setCanvasSize]=useState(null),[inspectorOpen,setInspectorOpen]=useState(desktopWorkspace);
 const [dock,setDock]=useState(()=>desktopRoot?.dataset.studioPanel??'properties');
 const findEditFocus=useRef(null);
 const [routeReport,setRouteReport]=useState(null);
 function measuredCaptions(){
  const footprints=new Map();
  for(const label of api._canvas?.querySelectorAll('[data-edge-caption]:not([data-de-fit-stage])')??[]){
   const {offsetWidth:width,offsetHeight:height}=label;
   if(width&&height)footprints.set(label.dataset.edgeCaption,{width:width+.5,height:height+.5});
  }
  return footprints;
 }
 const canvasTools=useRef(null),canvasToolsButton=useRef(null);
 const dismissCanvasTools=()=>canvasTools.current?.hidePopover();
 const chooseDock=value=>{
  setDock(value);
  desktopRoot?.dispatchEvent(new CustomEvent('diagramengine:workspace-panel',{detail:value}));
 };
 const navigationKey=(id,edge)=>JSON.stringify([id,edge]);
 function viewBounds(index,projection,ids=projection.targets) {
  const bounds=navigationBounds(index,ids),surface=api._canvas?.querySelector('.react-flow');
  if(!bounds||!surface?.clientWidth||!surface.clientHeight)return null;
  const {min_zoom,max_zoom}=store.get().InteractionParams;
  return getViewportForBounds(bounds,surface.clientWidth,surface.clientHeight,min_zoom,Math.min(1.35,max_zoom),.17);
 }
 function changeNavigation(id,connection=null) {
  const snapshot=store.snapshot(),index=navIndex??navigationIndex(snapshot.doc,snapshot.layers);
  const projection=navigationProjection(index,id,connection);
  if(!projection)return;
  if(nav&&navProjection)navigationCameras.current.set(navigationKey(navScope,navLink),api.flow?.getViewport()??nav.viewport);
  else{
   navigationCameras.current.clear();
   navigationSelection.current=snapshot.selection;
  }
  const viewport=navigationCameras.current.get(navigationKey(id,connection))??viewBounds(index,projection)??snapshot.doc.ViewportParams;
  const edge=connection===null?null:index.edges.get(connection);
  fitRequest.current++;
  fitStage.current?.dispose();
  viewportGesture.current=null;
  flushSync(()=>{
   setNavigation({openVersion:snapshot.openVersion,scope:id,connection,viewport});
   store.select([],edge?[edge.id]:[]);
   chooseDock('navigate');
  });
 }
 function stopNavigation(restoreSelection=true) {
  if(!nav)return;
  const selection=navigationSelection.current;
  fitRequest.current++;
  viewportGesture.current=null;
  flushSync(()=>{
   setNavigation(null);
   if(restoreSelection&&selection)store.select(selection.nodes,selection.edges);
  });
  navigationSelection.current=null;
  navigationCameras.current.clear();
 }
 leaveNavigation.current=navProjection?(kind,id)=>{
  const present=kind==='edge'?navProjection.visibleEdges.has(id):
   navProjection.visibleNodes.has(id)&&!navProjection.ancestorNodes.has(id);
  if(!present)stopNavigation(false);
 }:null;
 const fitNavigation=()=>{
  if(!navProjection)return fitContent();
  if(navLink!==null){
   const edge=navIndex.edges.get(navLink);
   return fitContent([edge.source,edge.target],[edge.id],true);
  }
  const viewport=viewBounds(navIndex,navProjection);
  if(viewport)setNavigation(current=>current&&{...current,viewport});
 };
 const selectFromNavigation=(kind,id)=>run(()=>{
  const typed=key(id),flags=store.snapshot().layers?.[kind+'s'].get(typed);
  if(flags?.editable===false)store.select();
  else store.select(kind==='node'?[id]:[],kind==='edge'?[id]:[]);
  const viewport=viewBounds(navIndex,navProjection,[typed]);
  if(viewport)setNavigation(current=>current&&{...current,viewport});
 });
 const editFoundObject=(kind,id)=>run(()=>{
  const snapshot=store.snapshot(),objectKey=key(id);
  if(snapshot.mode!=='author'||!snapshot.doc.EditorParams.editable)fail('Editing requires an editable diagram');
  if(snapshot.layers?.[kind+'s'].get(objectKey)?.editable===false)fail('Show and unlock the object layer first');
  if(!snapshot.doc[kind+'s'].some(value=>key(value.id)===objectKey))fail('This object is no longer present');
  findEditFocus.current={kind,key:objectKey};
  flushSync(()=>{
   store.select(kind==='node'?[id]:[],kind==='edge'?[id]:[]);
   setActive({kind,key:objectKey});
   chooseDock('properties');
  });
 });
 const checkRoutes=()=>run(()=>{
  const routes=api.Routing(),crossings=routes.filter(route=>route.collisions!==null&&route.collisions>0);
  if(desktopWorkspace){
   const overlaps=routeOverlaps(store.get(),routes),intersections=routeCrossings(store.get(),routes);
   const problems=new Map(crossings.map(route=>[key(route.id),{...route,peers:[],crossed:[]}]));
   for(const pair of overlaps.pairs)for(let i=0;i<2;i++){
    const id=pair[i],entry=problems.get(key(id))??{id,collisions:0,peers:[],crossed:[]};
    entry.peers.push(pair[1-i]);problems.set(key(id),entry);
   }
   for(const pair of intersections.pairs)for(let i=0;i<2;i++){
    const id=pair.ids[i],entry=problems.get(key(id))??{id,collisions:0,peers:[],crossed:[]};
    entry.crossed.push(pair.ids[1-i]);problems.set(key(id),entry);
   }
   const captions=captionReview(store.get(),{footprints:measuredCaptions()});
   setRouteReport({baseline:{source:store.get(),openVersion:store.snapshot().openVersion},count:routes.length,crossings:crossings.length,overlaps,intersections,captions,problems:[...problems.values()]});
   dismissCanvasTools();
   chooseDock('find');
  }
  store.say(routes.length+' orthogonal connections; '+crossings.length+' with unresolved obstacle crossings. Self-loops are not assessed.');
 });
 const restoreRoute=id=>run(()=>{
  if(!routeReport||!matchesEditSource(routeReport.baseline,store.snapshot()))fail('Check routes again before changing a connection');
  if(store.snapshot().mode!=='author'||!store.get().EditorParams.editable)fail('Connection editing is disabled');
  if(store.snapshot().layers?.edges.get(key(id))?.editable===false)fail('Show and unlock the connection layer before editing');
  const edge=store.get().edges.find(edge=>key(edge.id)===key(id));
  if(!edge||!edge.EdgeParams.waypoints.length)fail('This connection has no authored waypoints');
  api.Update({target:edge.id,kind:'edge',EdgeParams:{...edge.EdgeParams,waypoints:[]}},store.getRevision());
  checkRoutes();
 });
 const separateReviewedCaption=id=>run(()=>{
  if(!routeReport||!matchesEditSource(routeReport.baseline,store.snapshot()))fail('Check routes again before changing a caption');
  api.SeparateCaptions([id]);
  checkRoutes();
 });
 const [showAllConnections,setShowAllConnections]=useState(false);
 const compact=canvasSize!==null&&canvasSize.workspaceWidth<600;
 const bottomDock=canvasSize!==null&&canvasSize.workspaceWidth<740;
 const panels=dockTabs.filter(([key])=>key!=='shapes'||d.EditorParams.palette);
 const shownDock=dock==='shapes'&&!d.EditorParams.palette?'properties':dock;
 const inspectorVisible=!reader&&(desktopWorkspace?shownDock!=='closed':d.EditorParams.inspector&&(!compact||inspectorOpen));
 const dockKeyDown=event=>{
  const keys=panels.map(([key])=>key),index=keys.indexOf(event.target.dataset.dockTab);
  if(index<0)return;
  let target;
  if(event.key==='ArrowRight')target=keys[(index+1)%keys.length];
  else if(event.key==='ArrowLeft')target=keys[(index+keys.length-1)%keys.length];
  else if(event.key==='Home')target=keys[0];
  else if(event.key==='End')target=keys.at(-1);
  else return;
  event.preventDefault();event.stopPropagation();chooseDock(target);
  event.currentTarget.querySelector('[data-dock-tab="'+target+'"]')?.focus();
 };
 const currentActive=canvasLayers?.[active.kind+'s']?.get(active.key)?.editable===false?{kind:'diagram',key:''}:active;
 const selectLayerObjects=(nodes,edges)=>{
  store.select(nodes,edges);
  setActive(propertyTarget(nodes,edges));
  if(nodes.length+edges.length&&!desktopWorkspace)setInspectorOpen(true);
 };
 const showDiagramProperties=()=>{
  setActive({kind:'diagram',key:''});
  if(desktopWorkspace){dismissCanvasTools();chooseDock('properties');return;}
  setInspectorOpen(true);
  const document=store.get();
  if(!document.EditorParams.inspector)
   run(()=>store.commit({...document,EditorParams:{...document.EditorParams,inspector:true}},'inspector'));
 };
 useEffect(()=>{
  const element=api._canvas;
  if(!element)return;
  const workspace=element.parentElement;
  const observer=new ResizeObserver(entries=>{
   const canvas=entries.find(entry=>entry.target===element)?.contentRect;
   const width=canvas?.width??element.clientWidth,height=canvas?.height??element.clientHeight;
   const workspaceWidth=workspace.clientWidth;
   setCanvasSize(previous=>previous?.width===width&&previous?.height===height&&previous?.workspaceWidth===workspaceWidth?
    previous:{width,height,workspaceWidth});
  });
  observer.observe(element);
  observer.observe(workspace);
  return()=>observer.disconnect();
 },[]);

 const focusWorkspace=event=>{
  if(event.defaultPrevented||!desktopWorkspace||reader||event.nativeEvent.isComposing||event.target.closest('dialog[open],.de-context-menu'))return false;
  const surface=event.currentTarget;
  if((event.ctrlKey||event.metaKey)&&!event.shiftKey){
   const key=event.key.toLowerCase();
   const panel=key==='f'&&!event.altKey?'find':key==='p'&&event.altKey?'properties':null;
   if(panel){
    flushSync(()=>chooseDock(panel));
    const pane=surface.querySelector('.de-properties [data-workspace-panel="'+panel+'"]:not([hidden])');
    const field=pane?.querySelector(panel==='find'?'input[type="search"]':'[data-properties-label]');
    field?.focus();
    if(pane&&!pane.contains(surface.ownerDocument.activeElement))pane.focus();
    event.preventDefault();
    return true;
   }
  }
  if(event.key!=='F6'||event.altKey||event.ctrlKey||event.metaKey)return false;
  const areas=[
   [surface.querySelector('.de-dock-controls'),surface.querySelector('[data-dock-tab][tabindex="0"]')],
   [surface.querySelector('.de-tools'),surface.querySelector('.de-tools button:not(:disabled),.de-tools select:not(:disabled)')],
   [api._canvas,api._canvas],
   [surface.querySelector('.de-properties:not([hidden])'),surface.querySelector('.de-properties:not([hidden]) [role="tabpanel"]:not([hidden])')],
  ].filter(([area,stop])=>area&&stop);
  const current=areas.findIndex(([area])=>area.contains(event.target));
  const next=current<0?(event.shiftKey?areas.length-1:0):(current+areas.length+(event.shiftKey?-1:1))%areas.length;
  areas[next]?.[1].focus();
  event.preventDefault();
  return true;
 };
 const selectedNodes=state.selection.nodes,selectedEdges=state.selection.edges,editable=!reader&&d.EditorParams.editable;
 useLayoutEffect(()=>{
  if(!desktopWorkspace)return;
  const target=propertyTarget(selectedNodes,selectedEdges);
  setActive(value=>value.kind===target.kind&&value.key===target.key?value:target);
 },[desktopWorkspace,selectedNodes,selectedEdges]);
 const arranging=api._layoutRunning();
 const [slidePreview,setSlidePreview]=useState(null);
 const slidePreviewControl=useRef(null);
 const slideRequests=useRef(0);
 const closeSlidePreview=()=>{
  slideRequests.current++;
  api.CancelLayout?.();
  setSlidePreview(null);
  requestAnimationFrame(()=>{
   const control=slidePreviewControl.current;
   const target=control&&!control.disabled&&control.getClientRects().length?control:canvasToolsButton.current;
   target?.focus({preventScroll:true});
  });
 };
 const startSlidePreview=(frameKey='wide',reflow=false,minimumFontSize=0)=>run(async()=>{
  if(!Object.hasOwn(viewingFrames,frameKey))fail('Choose a target viewing frame');
  const frame=viewingFrames[frameKey],request=++slideRequests.current;
  api.CancelLayout?.();
  const before=store.get(),openVersion=store.snapshot().openVersion;
  const artwork=slideArtwork(before,frame);
  setSlidePreview({before:artwork,after:null,next:null,problem:null,openVersion,source:before,frameKey,reflow,minimumFontSize,busy:true});
  let after=null,next=null,problem=null;
  try{
   const draft=await api._draftSlideLayout(before,{width:frame.width,height:frame.height,reflow,minimumFontSize});
   after=slideArtwork(draft,frame);
   const scale=art=>Math.min(frame.width/art.width,frame.height/art.height);
   const gain=minimumFontSize&&artwork.labelPx&&after.labelPx?after.labelPx/artwork.labelPx:scale(after)/scale(artwork);
   if(equalNative(draft,before))problem='This arrangement already matches the proposal. Keep the current layout.';
   else if(reflow){
    next=draft;
    if(gain<1.08)problem=gain<1?'This proposal has smaller fitted text. Review the diagram or choose another frame before applying.':'Fitted text size is similar. Review routing and hierarchy before applying.';
   }else if(gain>=1.08)next=draft;
   else problem='The existing layout fits this frame about as well. Keep it or adjust the diagram manually.';
  }catch(error){problem=error.message.replace(/^DIAGRAMENGINE:\s*/,'');}
  if(request===slideRequests.current&&store.snapshot()?.mode==='author')setSlidePreview({before:artwork,after,next,problem,openVersion,source:before,frameKey,reflow,minimumFontSize,busy:false});
 });
 const slideIsStale=slidePreview&&(!matchesEditSource(slidePreview,state)||!editable);
 const nodeProjection=projectionKey(d.nodes),edgeProjection=projectionKey(d.edges);
 const radial=d.LayoutParams.algorithm==='elk-radial';
 const radialGeometry=useMemo(()=>radial?{world:positions(d),nodes:new Map(d.nodes.map(n=>[key(n.id),n]))}:null,[radial,nodeProjection]);
 const hasOrthogonal=useMemo(()=>d.edges.some(e=>e.EdgeParams.routing==='orthogonal'),[edgeProjection]);
 const [canvasReady,setCanvasReady]=useState(()=>d.nodes.length<5000);
 const preparingRoutes=hasOrthogonal&&!canvasReady;
 useEffect(()=>{
  if(canvasReady)return;
  let frame,second,idle,timer;
  frame=requestAnimationFrame(()=>{
   second=requestAnimationFrame(()=>{
    if(typeof requestIdleCallback==='function')idle=requestIdleCallback(()=>setCanvasReady(true),{timeout:750});
    else timer=setTimeout(()=>setCanvasReady(true),0);
   });
  });
  return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(second);if(idle!==undefined)cancelIdleCallback(idle);clearTimeout(timer);};
 },[canvasReady]);

 const hubNodes=useMemo(()=>{
  if(d.edges.length<512)return null;
  const degree=new Map();
  for(const {source,target} of d.edges){
   degree.set(source,(degree.get(source)||0)+1);
   if(source!==target)degree.set(target,(degree.get(target)||0)+1);
  }
  const hubs=new Set([...degree].filter(([,count])=>count>=512).map(([id])=>id));
  return hubs.size?hubs:null;
 },[edgeProjection]);
 const focusConnections=hubNodes!==null&&!showAllConnections;
 const world=useMemo(()=>focusConnections?positions(d):null,[focusConnections,nodeProjection]);
 const authoredViewport=reader?state.viewport:d.ViewportParams;
 const previousCanvasSize=useRef(null),resizeGeometry=useRef(null);
 const [responsiveView,setResponsiveView]=useState(null);
 const {openVersion}=state;
 const currentView=responsiveView?.source===authoredViewport&&responsiveView?.openVersion===openVersion;
 const viewport=navProjection?nav.viewport:desktopWorkspace&&!reader&&currentView?responsiveView.viewport:authoredViewport;
 useLayoutEffect(()=>{
  if(!desktopWorkspace||reader||navProjection){previousCanvasSize.current=null;return;}
  const {width,height}=canvasSize??{};
  if(!width||!height)return;
  const previous=previousCanvasSize.current,next={width,height,openVersion};
  previousCanvasSize.current=next;
  if(responsiveView&&!currentView)setResponsiveView(null);
  if(!previous||previous.openVersion!==openVersion||previous.width===width&&previous.height===height||
     viewportGesture.current||gesture.current||captionCleanup.current||!d.nodes.length)return;
  const cached=resizeGeometry.current,header=d.LayoutParams.header;
  let boxes=cached?.boxes;
  if(cached?.nodes!==nodeProjection||cached?.layers!==canvasLayers||cached?.header!==header){
   const world=positions(d);
   boxes=d.nodes.filter(node=>canvasLayers?.nodes.get(key(node.id))?.visible!==false&&node.metadata?.projectedOpacity!==0)
    .map(node=>{
     const geometry=node.NodeParams,{x,y}=world.get(key(node.id));
     const group=geometry.shape==='group',height=group?Math.min(geometry.height,Math.max(12,header)):geometry.height;
     return {id:node.id,x,y,width:geometry.width,height,anchorX:group?Math.min(geometry.width/2,56):undefined};
    });
   resizeGeometry.current={nodes:nodeProjection,layers:canvasLayers,header,boxes};
  }
  // The controlled view can adapt without committing a new authored viewport.
  const value=viewportAfterResize(authoredViewport,viewport,previous,next,boxes,store.snapshot().selection.nodes);
  if(value!==viewport)setResponsiveView(value===authoredViewport?null:{source:authoredViewport,openVersion,viewport:value});
 },[desktopWorkspace,reader,navProjection,canvasSize,openVersion,currentView,responsiveView,authoredViewport,viewport,nodeProjection,canvasLayers,d.LayoutParams.header]);
 // Startup projects the first viewport and its containing groups. The full
 // native graph is already available to search, persistence and host calls.
 const initialVisible=useMemo(()=>{
  if(canvasReady)return null;
  const world=positions(d),visible=new Set(selectedNodes),selected=new Set(selectedEdges);
  const width=canvasSize?.width??innerWidth,height=canvasSize?.height??Math.min(innerHeight,d.EditorParams.height),margin=160;
  const {x,y,zoom}=viewport;
  for(const node of d.nodes){
   const at=world.get(key(node.id)),g=node.NodeParams,left=at.x*zoom+x,top=at.y*zoom+y;
   if(left<=width+margin&&top<=height+margin&&left+g.width*zoom>=-margin&&top+g.height*zoom>=-margin)visible.add(node.id);
  }
  for(const edge of d.edges)if(selected.has(edge.id)){visible.add(edge.source);visible.add(edge.target);}
  const nodes=new Map(d.nodes.map(node=>[node.id,node]));
  for(const id of visible){
   const parent=nodes.get(id)?.NodeParams.parent;
   if(parent!==null&&parent!==undefined)visible.add(parent);
  }
  return visible;
 },[canvasReady,canvasSize,viewport,nodeProjection,edgeProjection,selectedNodes,selectedEdges,d.EditorParams.height]);

 const visibleEndpoints=useMemo(()=>{
  if(!world)return null;
  const visible=new Set();
  if(!canvasSize)return visible;
  const {x,y,zoom}=viewport,{width,height}=canvasSize;
  for(const node of d.nodes){
   const at=world.get(key(node.id)),g=node.NodeParams,left=at.x*zoom+x,top=at.y*zoom+y;
   if(left<=width&&top<=height&&left+g.width*zoom>=0&&top+g.height*zoom>=0)visible.add(node.id);
  }
  return visible;
 },[world,canvasSize,viewport]);

 const rules=useMemo(()=>{const prior=portCache.current,same=prior&&prior.nodes.length===d.nodes.length&&prior.edges.length===d.edges.length&&d.nodes.every((n,i)=>n.id===prior.nodes[i].id&&n.ports===prior.nodes[i].ports)&&d.edges.every((e,i)=>e.id===prior.edges[i].id&&e.source===prior.edges[i].source&&e.target===prior.edges[i].target&&e.EdgeParams.source_port===prior.edges[i].EdgeParams.source_port&&e.EdgeParams.target_port===prior.edges[i].EdgeParams.target_port);const value=same?prior.value:connectionContext(d);portCache.current={document:d,nodes:d.nodes,edges:d.edges,value};return value;},[nodeProjection,edgeProjection]);
 const portName=(value,role)=>!value||value==='p-__'+role||value.startsWith('a-')?null:value.startsWith('p-')?value.slice(2):value;
 const endpointError=(value,ignoreEdge=null,planned=null)=>{
  const {doc:current,layers,mode}=store.snapshot();
  if(mode!=='author'||!current.EditorParams.editable||!current.InteractionParams.connectable)return 'Connection editing is disabled';
  const context=planned??(portCache.current&&projectionKey(portCache.current.nodes)===projectionKey(current.nodes)&&
   projectionKey(portCache.current.edges)===projectionKey(current.edges)?rules:connectionContext(current));
  const from=context.index.get(value.source),to=context.index.get(value.target);
  if(!from||!to)return 'Choose current connection endpoints';
  if(layers&&(layers.nodes.get(value.source)?.editable===false||layers.nodes.get(value.target)?.editable===false||
   ignoreEdge!==null&&layers.edges.get(key(ignoreEdge))?.editable===false))return 'Show and unlock the affected layers first';
  return context.error(from.id,to.id,value.source_port,value.target_port,ignoreEdge);
 };
 const nativeEndpoints=value=>({
  source:value.source,target:value.target,
  source_port:portName(value.sourceHandle,'source'),target_port:portName(value.targetHandle,'target')
 });
 const connectionError=(value,ignoreEdge=null,planned=null)=>endpointError(nativeEndpoints(value),ignoreEdge,planned);
 const reattachConnection=(id,endpoints,reviewNote=null)=>{
  const error=endpointError(endpoints,id);
  if(error)fail(error);
  const current=store.get(),edge=current.edges.find(e=>e.id===id);
  const from=current.nodes.find(n=>key(n.id)===endpoints.source),to=current.nodes.find(n=>key(n.id)===endpoints.target);
  if(!edge||!from||!to)fail('Connection changed during editing; select current endpoints');
  const {source_port,target_port}=endpoints;
  if(reviewNote===null&&edge.source===from.id&&edge.target===to.id&&
   edge.EdgeParams.source_port===source_port&&edge.EdgeParams.target_port===target_port)return;
  const patch={target:id,kind:'edge',source_id:from.id,target_id:to.id,
   EdgeParams:{...edge.EdgeParams,source_port,target_port}};
  if(reviewNote!==null){
   const {direction,arrowhead,label}=endpoints;
   const reversed=edge.source!==edge.target&&edge.source===to.id&&edge.target===from.id;
   patch.label=label;
   patch.EdgeParams={...patch.EdgeParams,direction,arrowhead,
    waypoints:reversed?[...edge.EdgeParams.waypoints].reverse():edge.EdgeParams.waypoints};
   patch.metadata=reviewedReconstructionMetadata(edge,reviewNote,'connection');
  }
  store.commit(update(current,patch),reviewNote===null?'reconnect':'correct reconstructed connection');
 };


 const stagedConnections=connecting?.staged;
 const originals=connecting?.originals;
 const originalKeys=useMemo(()=>new Set((originals??[]).map(key)),[originals]);
 const replacingConnections=connecting?.replace?originalKeys:null;
 const originalConnections=useMemo(()=>originalKeys.size?d.edges.filter(e=>originalKeys.has(key(e.id))):[],[d.edges,originalKeys]);
 const replacementLabel=originalConnections.length===1?'Replace selected connection':'Replace selected connections';
 const plannedRules=useMemo(()=>stagedConnections?.length||replacingConnections?.size?
  connectionContext({...d,edges:[...d.edges.filter(e=>!replacingConnections?.has(key(e.id))),...(stagedConnections??[])]}):null,
  [d,stagedConnections,replacingConnections]);
 const staleConnection=connecting&&connecting.revision!==state.revision;
 const connectionDraftActive=connecting&&(!stagedConnections?.length||connecting.draftChanged);
 const connectionProblem=connecting?(staleConnection?'Diagram changed; reopen connection dialog':connectionDraftActive?
  endpointError(connecting,null,plannedRules):null):null;
 const labelInvoker=(kind,id,field=null)=>{
  const target=api._canvas?.querySelector('.react-flow__'+kind+'[data-id="'+key(id)+'"]');
  if(field)return target?.querySelector('[data-content-role="'+field+'"]')||target;
  const caption=kind==='edge'?api._canvas?.querySelector('[data-edge-caption="'+key(id)+'"]'):null;
  return caption?.contains(document.activeElement)?caption:target;
 };
 const closeLabel=()=>{
  const invoker=editing?.invoker;
  setEditing(null);
  requestAnimationFrame(()=>{
   if(document.activeElement===document.body)(invoker?.isConnected?invoker:api._canvas)?.focus({preventScroll:true});
  });
 };
 const staleLabel=({revision,openVersion})=>editing&&(editing.revision!==revision||editing.openVersion!==openVersion);
 const labelProblem=staleLabel(state)?'Diagram changed during label editing; cancel and reopen':null;
 const labelKeyDown=event=>{
  if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){
   event.preventDefault();
   if(!labelProblem&&!event.nativeEvent.isComposing)saveLabel();
  }
 };
 const labelEdit=(kind,id)=>{const current=store.get()[kind+'s'].find(n=>key(n.id)===key(id));if(current&&(store.snapshot().mode==='author'&&store.get().EditorParams.editable))setEditing({kind,id,label:current.label,revision:store.getRevision(),openVersion:store.snapshot().openVersion,invoker:labelInvoker(kind,id)});};

 const contentEdit=(id,field)=>{const current=store.get().nodes.find(n=>key(n.id)===key(id));if(current&&['details','footer'].includes(field)&&store.snapshot().mode==='author'&&store.get().EditorParams.editable)setEditing({kind:'node',id,field,label:current.NodeContentParams[field],revision:store.getRevision(),openVersion:store.snapshot().openVersion,invoker:labelInvoker('node',id,field)});};

 const saveLabel=()=>run(()=>{if(!(store.snapshot().mode==='author'&&store.get().EditorParams.editable))fail('Editor is read-only');if(staleLabel(store.snapshot()))fail('Diagram changed during label editing; cancel and reopen');const patch=editing.field?{target:editing.id,NodeContentParams:{...store.get().nodes.find(n=>key(n.id)===key(editing.id)).NodeContentParams,[editing.field]:editing.label}}:{target:editing.id,kind:editing.kind,label:editing.label};store.commit(update(store.get(),patch),editing.field?'edit compartment':'edit label');closeLabel();});

 const paletteNode=(type,x=0,y=0)=>{
  const technical=technicalKinds.includes(type);
  const shape=technical?(['bpmn-start','bpmn-end','bpmn-timer-catch'].includes(type)?'ellipse':['bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway'].includes(type)?'diamond':['uml-class','uml-component','erd-entity'].includes(type)?'rectangle':'roundrect'):type;
  if(!schema.params.NodeParams.shape.choices.includes(shape))fail('Unknown palette element');
  const node=newNode(uuid('node'),desktopWorkspace&&type==='roundrect'?'New step':'New '+elementName(type),x,y,shape);
  if(technical){
   node.NodeContentParams.kind=type;
   Object.assign(node.NodeParams,{width:shape==='ellipse'?90:shape==='diamond'?140:220,height:shape==='ellipse'?90:shape==='diamond'?140:120});
  }
  return node;
 };
 const finishCreation=(node,type)=>{
  if(desktopWorkspace)setRecentShapes(previous=>[type,...previous.filter(item=>item!==type)].slice(0,8));
  store.select([node.id]);
  setActive({kind:'node',key:key(node.id)});
 };
 const insertionGroup=navProjection&&navScope!==null?navIndex.nodes.get(navScope):null;
 const canInsertHere=!navProjection||navLink===null&&
  (!insertionGroup||canvasLayers?.nodes.get(navScope)?.editable!==false);
 const createNode=(type,screen=null,label=null,created=null)=>run(()=>{
  if(!editable)return;
  if(desktopWorkspace&&!insertionLayer)fail('Choose a visible, unlocked layer before adding shapes');
  if(!canInsertHere)fail('Open an editable diagram level before adding shapes');
  const rect=api._canvas.getBoundingClientRect();
  const toFlow=point=>api.flow.screenToFlowPosition(point,{snapToGrid:false});
  const point=screen?api.flow.screenToFlowPosition(screen):toFlow({x:rect.left+rect.width/2,y:rect.top+rect.height/2});
  const next=clone(store.get()),world=positions(next);
  const groups=navProjection?[]:next.nodes.filter(n=>{
   const p=world.get(key(n.id)),g=n.NodeParams;
   return canvasLayers?.nodes.get(key(n.id))?.editable!==false&&g.shape==='group'&&point.x>=p.x&&point.x<=p.x+g.width&&point.y>=p.y&&point.y<=p.y+g.height;
  }).sort((a,b)=>a.NodeParams.width*a.NodeParams.height-b.NodeParams.width*b.NodeParams.height);
  const parent=insertionGroup??groups[0],origin=parent?world.get(key(parent.id)):{x:0,y:0};
  if(screen&&insertionGroup){
   const {width,height}=insertionGroup.NodeParams;
   if(point.x<origin.x||point.x>origin.x+width||point.y<origin.y||point.y>origin.y+height)
    fail('Drop the shape inside the current group');
  }
  const n=paletteNode(type,point.x-origin.x-90,point.y-origin.y-45);
  if(label!==null)n.label=label;
  const box=n.NodeParams,layout=next.LayoutParams;
  if(parent)box.parent=parent.id;
  if(!screen){box.x=point.x-origin.x-box.width/2;box.y=point.y-origin.y-box.height/2;}
  if(layout.snap){
   box.x=Math.round(box.x/layout.grid)*layout.grid;
   box.y=Math.round(box.y/layout.grid)*layout.grid;
  }
  if(!screen){
   const container=parent?.NodeParams;
   const bounds=container?{left:layout.padding,top:layout.header+layout.padding,
    right:container.width-layout.padding,bottom:container.height-layout.padding}:{};
   const grid=layout.snap?layout.grid:1;
   const siblings=next.nodes.filter(node=>node.NodeParams.parent===box.parent).map(node=>node.NodeParams);
   const visiblePlacement=(inset,gap)=>{
    const start=toFlow({x:rect.left+inset,y:rect.top+inset}),end=toFlow({x:rect.right-inset,y:rect.bottom-inset});
    const visible={left:Math.max(bounds.left??-Infinity,start.x-origin.x),
     top:Math.max(bounds.top??-Infinity,start.y-origin.y),right:Math.min(bounds.right??Infinity,end.x-origin.x),
     bottom:Math.min(bounds.bottom??Infinity,end.y-origin.y)};
    const nearby=siblings.filter(p=>p.x+p.width+gap>=visible.left&&p.x-gap<=visible.right&&
     p.y+p.height+gap>=visible.top&&p.y-gap<=visible.bottom);
    return clearBoxPosition(box,nearby,{...visible,gap,grid});
   };
   const placement=visiblePlacement(16,layout.gap)??visiblePlacement(4,Math.min(layout.gap,8/api.flow.getZoom()))??
    clearBoxPosition(box,siblings,{...bounds,gap:layout.gap,grid});
   if(!placement)fail('No room in this group. Resize it or place the shape elsewhere.');
   Object.assign(box,placement);
  }
  next.nodes.push(insertionLayer?placeOnLayer(n,insertionLayer.id):n);
  store.commit(next,'create '+type);
  finishCreation(n,type);
  created?.();
 });
 const [chosenPort,setChosenPort]=useState(null),[connectedDraft,setConnectedDraft]=useState(null);
 const connectedSource=desktopWorkspace&&selectedNodes.length===1&&!selectedEdges.length?
  d.nodes.find(node=>key(node.id)===key(selectedNodes[0])):null;
 const outputs=connectedSource?.ports.filter(port=>port.direction!=='input')??[];
 const output=outputs.length===1?outputs[0]:outputs.find(port=>chosenPort?.source===connectedSource.id&&chosenPort.port===port.id);
 const canConnectShape=!!(connectedSource&&editable&&insertionLayer&&d.InteractionParams.connectable&&
  (!connectedSource.ports.length||output));
 const canStartDiagram=desktopWorkspace&&editable&&insertionLayer&&d.nodes.length===0;
 const addFirstShape=()=>{
  if(!canStartDiagram||connectedDraft)return;
  setConnectedDraft({label:'',source:null,type:shape,layer:insertionLayer.id,
   revision:store.getRevision(),openVersion:store.snapshot().openVersion,invoker:document.activeElement});
 };
 const addNamedConnectedShape=()=>{
  if(!canConnectShape||connectedDraft)return;
  setConnectedDraft({label:'',source:connectedSource.id,type:shape,port:output?.id??null,
   layer:insertionLayer.id,revision:store.getRevision(),openVersion:store.snapshot().openVersion,
   invoker:document.activeElement});
 };
 const firstShape=connectedDraft?.source===null;
 const connectedDraftStale=connectedDraft&&(connectedDraft.type!==shape||
  connectedDraft.layer!==insertionLayer?.id||connectedDraft.revision!==state.revision||
  connectedDraft.openVersion!==state.openVersion||(firstShape?!canStartDiagram:!canConnectShape||
  connectedDraft.source!==connectedSource?.id||connectedDraft.port!==(output?.id??null)));
 const closeNamedConnection=()=>{
  const invoker=connectedDraft.invoker;
  setConnectedDraft(null);
  requestAnimationFrame(()=>{if(document.activeElement===document.body)(invoker?.isConnected?invoker:api._canvas)?.focus({preventScroll:true});});
 };
 const commitNamedShape=()=>{
  if(connectedDraftStale||!connectedDraft.label.trim())return;
  if(firstShape){
   createNode(shape,null,connectedDraft.label,()=>{
    closeNamedConnection();
    requestAnimationFrame(()=>api._canvas?.focus({preventScroll:true}));
   });
  }else addConnectedShape(connectedDraft.label);
 };
 const addConnectedShape=(label=null)=>run(()=>{
  if(!canConnectShape)return;
  if(label!==null&&connectedDraftStale)fail('Diagram or selection changed; reopen Add named connected shape');
  const current=store.get(),selection=store.snapshot().selection;
  if(selection.nodes.length!==1||selection.nodes[0]!==connectedSource.id||selection.edges.length||
     current!==d)fail('Selection changed; select the source again');
  const node=paletteNode(shape);
  if(label!==null)node.label=label;
  const next=connectedShape(current,connectedSource.id,output?.id??null,node,uuid('edge'),insertionLayer.id);
  store.commit(next,'add connected shape');
  finishCreation(node,shape);
  if(label!==null){
   closeNamedConnection();
   requestAnimationFrame(()=>{
    const canvas=api._canvas;
    if(canvas&&(document.activeElement===document.body||canvas.contains(document.activeElement))){
     const element=canvas.querySelector('.react-flow__node[data-id="'+CSS.escape(key(node.id))+'"]');
     (element??canvas).focus({preventScroll:true});
    }
   });
  }
  const revision=store.getRevision(),bounds=api._canvas.getBoundingClientRect(),at=positions(next).get(key(node.id));
  const screen=api.flow.flowToScreenPosition({x:at.x+node.NodeParams.width/2,y:at.y+node.NodeParams.height/2});
  if(screen.x<bounds.left||screen.x>bounds.right||screen.y<bounds.top||screen.y>bounds.bottom)
   requestAnimationFrame(()=>{if(store.snapshot()?.revision===revision)run(()=>fitContent([node.id],[],true));});
 });

 const copySelection=()=>run(()=>{const value=api.Copy();if(navigator.clipboard?.writeText)navigator.clipboard.writeText(stringifyData({format:'DiagramEngineClipboard',document:value})).catch(()=>store.say('Copied inside editor; system clipboard unavailable'));store.say('Copied '+value.nodes.length+' nodes');});

 const pasteSelection=async()=>{try{let fragment=null;try{if(navigator.clipboard?.readText){const raw=await navigator.clipboard.readText();if(raw){const value=parseData(raw);if(value.format!=='DiagramEngineClipboard')fail('Clipboard is not a DiagramEngine fragment');fragment=value.document;}}}catch(e){if(e.message?.startsWith('DIAGRAMENGINE:'))throw e;}api.Paste(fragment);setActive({kind:'diagram',key:''});}catch(e){store.say(e.message);}};

 const saveComponent=()=>run(async()=>{
  const fragment=copyFragment(store.get(),selectedNodes,componentName);
  const filename=fragment.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'')||'component';
  const raw=stringifyData(fragment,2);
  if(desktopRoot){
   let pending;
   desktopRoot.dispatchEvent(new CustomEvent('diagramengine:save-component',{detail:{
    raw, respond:result=>{pending=result;}
   }}));
   if(!pending)fail('The desktop host cannot save this component');
   setComponentSaving(true);
   try{if(!await pending)return;}
   finally{setComponentSaving(false);}
  }else download(filename+'.diagram.json',raw,'application/json');
  componentDialog.current?.close();
  store.say('Saved component '+fragment.title+' with '+fragment.nodes.length+' nodes');
 });
 const chooseComponent=(point=null)=>{
  componentPoint.current=point;
  componentFile.current?.click();
 };
 const insertComponentSection=(section,point=null)=>{
  const {left,top}=api._canvas.getBoundingClientRect();
  const placement=point||api.flow.screenToFlowPosition({x:left+32,y:top+32});
  api.Paste(section,placement);
  setActive({kind:'diagram',key:''});
  componentDialog.current?.close();
  store.say('Inserted component '+section.title+' with '+section.nodes.length+' nodes');
 };
 const polygonComponent=source=>{
  if(source.length>16000)fail('SVG polygon file exceeds 16,000 characters');
  const svg=new DOMParser().parseFromString(source,'image/svg+xml');
  const root=svg.documentElement,polygon=root.firstElementChild;
  const namespace='http://www.w3.org/2000/svg';
  if(svg.doctype||root.localName!=='svg'||root.namespaceURI!==namespace||
     root.children.length!==1||polygon.localName!=='polygon'||polygon.namespaceURI!==namespace||
     polygon.children.length||[...root.attributes].some(a=>!['xmlns','viewBox','width','height'].includes(a.name))||
     [...polygon.attributes].some(a=>a.name!=='points'))
   fail('Import a plain SVG with one polygon; transforms, styles, scripts and other elements are unsupported');
  const text=polygon.getAttribute('points')?.trim();
  const values=text?.split(/[\s,]+/).map(Number)??[];
  if(values.length<6||values.length>128||values.length%2||!values.every(Number.isFinite))
   fail('SVG polygon requires 3 to 64 finite coordinate pairs');
  const xs=values.filter((_,i)=>i%2===0),ys=values.filter((_,i)=>i%2===1);
  const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
  if(!Number.isFinite(width)||!Number.isFinite(height)||!width||!height)fail('SVG polygon needs finite, nonzero bounds');
  const n=newNode(uuid('node'),'Imported polygon',0,0,'polygon');
  const scale=240/Math.max(width,height);
  Object.assign(n.NodeParams,{width:Math.max(36,width*scale),height:Math.max(30,height*scale),
   vertices:xs.map((x,i)=>[(x-left)/width,(ys[i]-top)/height])});
  return {...store.get(),title:'Imported polygon',nodes:[n],edges:[]};
 };
 const insertComponent=async event=>{
  const input=event.currentTarget,source=input.files[0],revision=store.getRevision();
  const point=componentPoint.current;
  input.value='';componentPoint.current=null;
  if(!source)return;
  try{
   if(/\.svg$/i.test(source.name)&&source.size>16000)fail('SVG polygon file exceeds 16,000 bytes');
   const text=await source.text();
   const section=/\.svg$/i.test(source.name)?polygonComponent(text):parseJSON(text);
   if(store.getRevision()!==revision)fail('Diagram changed while reading the component; insert again');
   insertComponentSection(section,point);
  }catch(error){store.say(error.message);}
 };
 const closeContext=(restore=false)=>{
  const invoker=contextMenu?.focus;
  if(restore)(invoker?.isConnected?invoker:api._canvas)?.focus({preventScroll:true});
  setContextMenu(null);
 };
 const openContext=(event,kind='diagram',id=null,keyboard=false)=>{if(!editable)return;event.preventDefault();event.stopPropagation();if(kind==='node'&&!store.snapshot().selection.nodes.some(v=>key(v)===key(id)))store.select([id]);if(kind==='edge'&&!store.snapshot().selection.edges.some(v=>key(v)===key(id)))store.select([],[id]);const target=event.target.closest('.react-flow__node,.react-flow__edge')||api._canvas;setContextMenu({kind,id,x:event.clientX,y:event.clientY,revision:store.getRevision(),focus:target,keyboard});};
 const keyboardContext=event=>{
  const element=event.target.closest('.react-flow__node,.react-flow__edge');
  const node=element?.classList.contains('react-flow__node')?api.flow?.getNode(element.dataset.id):null;
  const edge=element?.classList.contains('react-flow__edge')?api.flow?.getEdge(element.dataset.id):null;
  const kind=node?'node':edge?'edge':selectedNodes.length?'node':selectedEdges.length?'edge':'diagram';
  const id=node?.data.node.id??edge?.data.edge.id??(kind==='node'?selectedNodes[0]:kind==='edge'?selectedEdges[0]:null);
  const target=element||api._canvas,bounds=target.getBoundingClientRect();
  event.preventDefault();
  openContext({preventDefault:()=>{},stopPropagation:()=>{},clientX:bounds.left+Math.min(bounds.width/2,100),clientY:bounds.top+Math.min(bounds.height/2,100),target},kind,id,true);
 };
 const canInsert=id=>editable&&d.InteractionParams.connectable&&d.edges.some(edge=>
  key(edge.id)===key(id)&&edge.EdgeParams.direction==='directed'&&key(edge.source)!==key(edge.target));
 const insertSelectedStep=(id,makeRoom=false)=>{
  const {sourcePort,targetPort}=stepEndpoints(store.get(),id);
  const step=newNode(uuid('node'),'New step',null,null);
  if(d.metadata.bpmn)step.NodeContentParams.kind='bpmn-task';
  const from=sourcePort?.side??defaultSides(d.LayoutParams.direction)[0];
  const opposite={left:'right',right:'left',top:'bottom',bottom:'top'};
  const input=sourcePort?.value_type?'in':null,output=targetPort?.value_type?'out':null;
  if(input)step.ports.push({...defaults('Port'),id:input,direction:'input',side:opposite[from],value_type:sourcePort.value_type});
  if(output)step.ports.push({...defaults('Port'),id:output,direction:'output',side:opposite[targetPort.side],value_type:targetPort.value_type});
  api.InsertStep(id,step,uuid('edge'),input,output,store.getRevision(),makeRoom);
  store.select([step.id]);
  setActive({kind:'node',key:key(step.id)});
  api._canvas.focus();
 };
 const selectedShape=selectedNodes.length===1&&selectedEdges.length===0?
  d.nodes.find(node=>node.id===selectedNodes[0]):null;
 const replaceable=editable&&selectedShape?.NodeContentParams.kind==='plain'&&
  replacementShapes.includes(selectedShape.NodeParams.shape);
 const canRemoveStep=id=>editable&&d.InteractionParams.connectable&&d.edges.some(edge=>
  edge.source===id||edge.target===id);
 const removeSelectedStep=(id,compact=false)=>{
  api.RemoveStep(id,store.getRevision(),compact);
  store.select();
  setActive({kind:'diagram',key:''});
  api._canvas.focus();
 };
 const [transfer,setTransfer]=useState(null);
 const [reattachment,setReattachment]=useState(null);
 const reattachmentFocus=useRef(null);
 const connectionTrigger=useRef(null),connectionTarget=useRef(null);
 const closeConnection=()=>{
  setConnecting(null);
  requestAnimationFrame(()=>{
   if(document.activeElement===document.body)connectionTrigger.current?.focus({preventScroll:true});
  });
 };
 const connectionNodes=canvasLayers||navProjection?d.nodes.filter(n=>{const id=key(n.id);return canvasLayers?.nodes.get(id)?.editable!==false&&(!navProjection||navProjection.visibleNodes.has(id)&&!navProjection.ancestorNodes.has(id));}):d.nodes;
 const canReattach=id=>editable&&d.InteractionParams.connectable&&state.layers?.edges.get(key(id))?.editable!==false;
 const selectedConnection=selectedNodes.length===0&&selectedEdges.length===1?selectedEdges[0]:null;
 const beginReattachment=(id,invoker,review=null)=>{
  const {doc,openVersion}=store.snapshot(),edge=doc.edges.find(item=>item.id===id);
  if(!edge||!canReattach(id))return false;
  const {source_port,target_port,direction,arrowhead}=edge.EdgeParams;
  const original={source:key(edge.source),target:key(edge.target),source_port,target_port,
   ...(review?{direction,arrowhead,label:edge.label}:{})};
  reattachmentFocus.current=invoker;
  setReattachment({edge,source:doc,openVersion,original,draft:original,error:null,review});
  return true;
 };
 api._reviewConnection=(id,diagramId,note,onClose)=>{
  const doc=store.get(),edge=doc.edges.find(item=>item.id===id);
  if(doc.id!==diagramId)fail('Open the current reconstruction review again.');
  reviewedReconstructionMetadata(edge,note,'connection');
  flushSync(()=>{
   if(!beginReattachment(id,null,{note,onClose}))
    fail('The connection cannot be edited. Show and unlock its layer and enable connection editing.');
  });
 };
 const closeReattachment=(saved=false)=>{
  const invoker=reattachmentFocus.current;
  const review=reattachment?.review;
  reattachmentFocus.current=null;
  setReattachment(null);
  requestAnimationFrame(()=>{
   if(review){review.onClose(saved===true);return;}
   const target=invoker?.isConnected&&!invoker.disabled?invoker:api._canvas;
   target?.focus({preventScroll:true});
  });
 };
 const changeReattachment=values=>setReattachment(current=>({...current,draft:{...current.draft,...values},error:null}));
 const reverseReviewEndpoints=()=>{
  const {source,target,source_port,target_port}=reattachment.draft;
  const compatible=(endpoint,port,forbidden)=>{
   if(port===null)return null;
   return connectionNodes.find(node=>key(node.id)===endpoint)?.ports
    .some(candidate=>candidate.id===port&&candidate.direction!==forbidden)?port:undefined;
  };
  changeReattachment({source:target,target:source,source_port:compatible(target,target_port,'input'),
   target_port:compatible(source,source_port,'output')});
 };
 const reattachmentTitle=reattachment?.review?'Review connection':'Reattach connection';
 const reattachmentChanged='Diagram changed. Reopen '+reattachmentTitle+' to continue.';
 const reattachmentStale=reattachment&&!matchesEditSource(reattachment,state);
 const reattachmentPending=reattachment&&['source_port','target_port'].some(name=>reattachment.draft[name]===undefined);
 const reattachmentProblem=reattachment&&(reattachmentStale?reattachmentChanged:
  reattachmentPending?'Choose an attachment for each changed endpoint.':endpointError(reattachment.draft,reattachment.edge.id));
 const finishReattachment=()=>{
  try{
   if(!matchesEditSource(reattachment,store.snapshot()))fail(reattachmentChanged);
   if(reattachmentPending)fail('Choose an attachment for each changed endpoint.');
   reattachConnection(reattachment.edge.id,reattachment.draft,reattachment.review?.note??null);
   store.select([],[reattachment.edge.id]);
   setActive({kind:'edge',key:key(reattachment.edge.id)});
   closeReattachment(true);
  }catch(error){setReattachment(current=>current?{...current,error:error.message}:current);}
 };
 const reportConnectionEnd=(final,edgeId=null)=>{
  if(!desktopWorkspace||final.isValid===true||!final.fromHandle||!final.toHandle)return;
  const from=final.fromHandle,to=final.toHandle;
  const [source,target]=from.type==='target'?[to,from]:[from,to];
  const validation=connectionError({source:source.nodeId,target:target.nodeId,sourceHandle:source.id,targetHandle:target.id},edgeId);
  store.say(validation||'Drop on a compatible visible port');
 };
 const beginConnection=()=>{
  if(!connectionNodes.length)return;
  if(desktopWorkspace&&!insertionLayer){store.say('Choose a visible, unlocked layer before adding connections');return;}
  const originals=[...new Set(selectedEdges)];
  const original=originals.length===1?d.edges.find(e=>key(e.id)===key(originals[0])):null;
  const useOriginal=original&&!selectedNodes.length;
  const source=useOriginal?original.source:selectedNodes[0]??connectionNodes[0].id;
  const defaultTarget=connectionNodes[1]?.id??connectionNodes[0].id;
  const target=useOriginal?original.target:selectedNodes[1]??
   (key(defaultTarget)===key(source)?connectionNodes[0].id:defaultTarget);
  setConnecting({source:key(source),target:key(target),
   label:'',routing:useOriginal?original.EdgeParams.routing:'curve',
   source_port:useOriginal?original.EdgeParams.source_port:null,target_port:useOriginal?original.EdgeParams.target_port:null,
   originals,replace:false,staged:[],draftChanged:true,error:null,revision:store.getRevision()});
 };
 const changeConnection=values=>setConnecting({...connecting,...values,draftChanged:true,error:null});
 const finishConnections=stage=>{
  try{
   const current=store.get(),{staged,source,target,source_port,target_port,label,routing,revision}=connecting;
   if(revision!==store.getRevision())fail('Diagram changed; reopen connection dialog');
   if(store.snapshot().mode!=='author'||!current.EditorParams.editable||!current.InteractionParams.connectable)fail('Connection editing is disabled');
   let additions=staged;
   if(stage||!staged.length){
    const from=current.nodes.find(n=>key(n.id)===source),to=current.nodes.find(n=>key(n.id)===target);
    if(!from||!to)fail('Choose current endpoints');
    const edge=newEdge(uuid('edge'),from.id,to.id,source_port,target_port);
    edge.label=label;
    edge.EdgeParams.routing=routing;
    additions=[...staged,insertionLayer?placeOnLayer(edge,insertionLayer.id):edge];
   }
   const next={...current,edges:[...current.edges.filter(e=>!replacingConnections?.has(key(e.id))),...additions]};
   if(stage){
    validate(next);
    setConnecting({...connecting,staged:additions,label:'',draftChanged:false,error:null});
    requestAnimationFrame(()=>connectionTarget.current?.focus({preventScroll:true}));
    return;
   }
   store.commit(next,additions.length===1&&!replacingConnections?.size?'create connection':'edit process connections');
   store.select([],additions.map(e=>e.id));
   setActive(additions.length===1?{kind:'edge',key:key(additions[0].id)}:{kind:'diagram',key:''});
   closeConnection();
  }catch(error){setConnecting(draft=>draft?{...draft,error:error.message}:draft);}
 };
 const transferCurrent=editable&&transfer?.nodes===d.nodes&&transfer.edges===d.edges&&transfer.layout===d.LayoutParams;
 const rememberTransfer=choice=>{
  dismissCanvasTools();
  setTransfer({...choice,nodes:d.nodes,edges:d.edges,layout:d.LayoutParams});
  if(desktopWorkspace)requestAnimationFrame(()=>desktopRoot?.querySelector('[aria-label="Move selection"] select')?.focus());
 };
 const beginTransfer=id=>rememberTransfer({kind:'step',id,spacing:'keep'});
 const beginSectionTransfer=()=>rememberTransfer({kind:'section',ids:selectedNodes.slice()});
 useEffect(()=>{if(transfer&&!transferCurrent)setTransfer(null);},[transfer,transferCurrent]);
 const finishSectionTransfer=id=>{
  api.MoveSection(transfer.ids,id,null,null,store.getRevision());
  store.select(transfer.ids);
  setActive({kind:'diagram',key:''});
  setTransfer(null);
  api._canvas.focus();
 };
 const finishTransfer=id=>{
  const makeRoom=transfer.spacing==='destination'||transfer.spacing==='both';
  const compactOrigin=transfer.spacing==='source'||transfer.spacing==='both';
  api.MoveStep(transfer.id,id,store.getRevision(),makeRoom,compactOrigin);
  store.select([transfer.id]);
  setActive({kind:'node',key:key(transfer.id)});
  setTransfer(null);
  api._canvas.focus();
 };
 const moveSelectedStep=(id,direction)=>api.ReorderStep(id,direction,store.getRevision());
 const contextRun=fn=>run(()=>{if(!editable||contextMenu.revision!==store.getRevision())fail('Diagram changed; reopen context menu');return fn();});
 const editGroupContents=id=>{
  const {doc,layers}=store.snapshot();
  const index=new Map(doc.nodes.map(node=>[node.id,node]));
  const owner=sectionOwner(index,[id]);
  const members=doc.nodes.filter(node=>node.NodeParams.shape!=='group'&&owner(node.id)===id&&layers?.nodes.get(key(node.id))?.editable!==false);
  if(!members.length)fail('This group has no editable shapes');
  const ids=new Set(members.map(node=>node.id));
  const links=doc.edges.filter(edge=>ids.has(edge.source)&&ids.has(edge.target)&&layers?.edges.get(key(edge.id))?.editable!==false);
  if(members.length===1&&!links.length)return editFoundObject('node',members[0].id);
  flushSync(()=>{
   store.select([...ids],links.map(edge=>edge.id));
   setActive({kind:'selection',key:''});
   chooseDock('properties');
  });
  const inspector=api._canvas.closest('.de-app')?.querySelector('.de-selection-inspector');
  inspector?.querySelector('[aria-label="Selection kind"],[data-selection-filter]')?.focus();
 };
 const contextGroup=desktopWorkspace&&d.InteractionParams.selection&&contextMenu?.kind==='node'&&
  d.nodes.some(node=>node.id===contextMenu.id&&node.NodeParams.shape==='group');
 const contextItems=contextMenu?(contextMenu.kind==='diagram'?[
 {label:'Add '+elementName(shape),disabled:!canInsertHere,action:()=>contextRun(()=>createNode(shape,{x:contextMenu.x,y:contextMenu.y}))},
 {label:'Paste copied nodes',disabled:!api._clipboard,action:()=>contextRun(()=>api.Paste(null,api.flow.screenToFlowPosition({x:contextMenu.x,y:contextMenu.y})))},
 {label:'Insert component here',action:()=>contextRun(()=>chooseComponent(api.flow.screenToFlowPosition({x:contextMenu.x,y:contextMenu.y})))},
 {label:'Fit diagram',action:()=>run(()=>fitContent())}
 ]:[{label:'Edit label',action:()=>contextRun(()=>labelEdit(contextMenu.kind,contextMenu.id))},
 ...(contextGroup?[{label:'Open group view',action:()=>contextRun(()=>changeNavigation(key(contextMenu.id)))},
  {label:'Edit group contents',action:()=>contextRun(()=>editGroupContents(contextMenu.id))}]:[]),
 ...(contextMenu.kind==='node'?[...(canConnectShape?[{label:'Add named connected shape',action:()=>contextRun(addNamedConnectedShape)}]:[]),
 {label:'Copy selection',action:()=>contextRun(copySelection)},{label:'Duplicate selection',action:()=>contextRun(()=>store.commit(duplicate(store.get(),selectedNodes),'duplicate'))}]:[]),
 ...(desktopWorkspace&&contextMenu.kind==='edge'&&canReattach(contextMenu.id)?[
 {label:'Reattach connection',action:()=>contextRun(()=>beginReattachment(contextMenu.id,contextMenu.focus))}]:[]),
 ...(contextMenu.kind==='edge'?[{label:contextMenu.keyboard?'Add waypoint':'Add waypoint here',action:()=>contextRun(()=>{
  const edge=store.get().edges.find(e=>key(e.id)===key(contextMenu.id));
  addEdgeWaypoint(store,edge,contextMenu.keyboard?null:api.flow.screenToFlowPosition({x:contextMenu.x,y:contextMenu.y}));
  setActive({kind:'edge',key:key(edge.id)});
 })}]:[]),
 ...(contextMenu.kind==='edge'&&d.edges.some(edge=>key(edge.id)===key(contextMenu.id)&&edge.EdgeParams.waypoints.length)?[
 {label:'Clear waypoints',action:()=>contextRun(()=>clearEdgeWaypoints(store,
  store.get().edges.find(edge=>key(edge.id)===key(contextMenu.id))))}]:[]),
 ...(contextMenu.kind==='edge'&&canInsert(contextMenu.id)?[
 {label:'Insert step',action:()=>contextRun(()=>insertSelectedStep(contextMenu.id))},
 ...(transferCurrent&&transfer.kind==='step'?[{label:'Move step here',action:()=>contextRun(()=>finishTransfer(contextMenu.id))}]:[]),
 {label:'Insert step and make room',action:()=>contextRun(()=>insertSelectedStep(contextMenu.id,true))}
 ]:[]),
 ...(contextMenu.kind==='node'&&canRemoveStep(contextMenu.id)?[
 {label:'Remove step and reconnect',action:()=>contextRun(()=>removeSelectedStep(contextMenu.id))},
 {label:'Remove step and compact lane',action:()=>contextRun(()=>removeSelectedStep(contextMenu.id,true))},
 {label:'Move to another connection',action:()=>contextRun(()=>beginTransfer(contextMenu.id))},
 {label:'Move step earlier',action:()=>contextRun(()=>moveSelectedStep(contextMenu.id,'earlier'))},
 {label:'Move step later',action:()=>contextRun(()=>moveSelectedStep(contextMenu.id,'later'))}]:[]),
 {label:'Delete selection',action:()=>contextRun(()=>{
  store.commit(remove(store.get(),selectedNodes,selectedEdges),'delete');
  api._canvas.focus({preventScroll:true});
 })}]):[];
 useEffect(()=>{if(contextMenu&&contextMenu.revision!==state.revision)setContextMenu(null);},[state.revision]);

 const quickStyle=(name,value,kind)=>run(()=>{const document=store.get(),ids=kind==='node'?selectedNodes:selectedEdges,field=kind==='node'?'NodeStyleParams':'EdgeStyleParams';
 if(ids.length===1){const target=ids[0],item=document[kind+'s'].find(n=>key(n.id)===key(target));if(!item)fail('Unknown target');store.commit(update(document,{target,kind,[field]:{...item[field],[name]:value}}),'selection style');return;}
 const next=clone(document),selected=new Set(ids.map(key));for(const item of next[kind+'s'])if(selected.has(key(item.id)))item[kind==='node'?'NodeStyleParams':'EdgeStyleParams'][name]=value;store.commit(next,'selection style');});

 const styleKind=selectedNodes.length&&!selectedEdges.length?'node':selectedEdges.length&&!selectedNodes.length?'edge':null;
 const styleIds=styleKind==='node'?selectedNodes:styleKind==='edge'?selectedEdges:[];
 const styleField=styleKind==='node'?'NodeStyleParams':'EdgeStyleParams';
 const canApplyPreset=styleDialog?.openVersion===state.openVersion&&styleDialog.kind===styleKind&&
  styleDialog.revision===state.revision&&equalNative(styleDialog.ids,styleIds);
 useLayoutEffect(()=>{
  if(!styleDialog)return;
  const dismissIfStale=()=>{
   const {selection,mode,doc,openVersion,revision}=store.snapshot();
   const kind=styleDialog.kind,other=kind==='node'?'edges':'nodes';
   if(mode!=='author'||!doc.EditorParams.editable||openVersion!==styleDialog.openVersion||
      revision!==styleDialog.revision||selection[other].length||!equalNative(selection[kind+'s'],styleDialog.ids))
    setStyleDialog(current=>current===styleDialog?null:current);
  };
  const unsubscribe=store.subscribe(dismissIfStale);
  dismissIfStale();
  return unsubscribe;
 },[store,styleDialog]);
 const styleSample=sample?.openVersion===state.openVersion&&sample.kind===styleKind?sample:null;
 const copyAppearance=()=>run(()=>{
  const source=store.get()[styleKind+'s'].find(item=>key(item.id)===key(styleIds[0]));
  if(!source)return;
  const patch=clone(source[styleField]);
  if(styleKind==='node'){
   // Keep effective shape geometry and authored label orientation on the destination.
   for(const field of ['radius','mask_path','label_angle'])delete patch[field];
  }
  setSample({kind:styleKind,patch,openVersion:store.snapshot().openVersion});
  store.say(styleKind==='node'?'Shape appearance copied.':'Connection appearance copied.');
 });
 const applyAppearance=(patch,reason)=>run(()=>{
  if(!editable||!styleIds.length)return;
  store.commit(editSelection(store.get(),styleIds,styleKind,{[styleField]:patch}),reason);
 });

 const shiftLayer=front=>run(()=>{
  const current=store.get(),next=clone(current),projection=store.snapshot().layers;
  for(const [kind,ids,field] of [['nodes',selectedNodes,'NodeParams'],['edges',selectedEdges,'EdgeParams']]){
   const selected=new Set(ids.map(key)),byLayer=new Map();
   for(const item of next[kind]){
    const layer=projection?.[kind].get(key(item.id))?.layer??baseLayer;
    if(!byLayer.has(layer))byLayer.set(layer,{chosen:[],bound:front?-1001:1001});
    const bucket=byLayer.get(layer),z=item[field].z_index;
    if(selected.has(key(item.id)))bucket.chosen.push(item);
    else bucket.bound=front?Math.max(bucket.bound,z):Math.min(bucket.bound,z);
   }
   for(const {chosen,bound} of byLayer.values()){
    if(chosen.every(item=>front?item[field].z_index>bound:item[field].z_index<bound))continue;
    const first=front?bound+1:bound-chosen.length;
    if(first < -1000||first+chosen.length-1>1000)fail('Object order limit reached; adjust other objects in this layer');
    chosen.sort((a,b)=>a[field].z_index-b[field].z_index).forEach((item,i)=>item[field].z_index=first+i);
   }
  }
  store.commit(next,'object order');
 });

 const dragGuides=(_,node)=>{if(!d.EditorParams.guides)return;const value=store.get(),world=positions(value),n=value.nodes.find(n=>key(n.id)===node.id);if(!n)return;const at=world.get(key(n.id)),xs=[at.x,at.x+n.NodeParams.width/2,at.x+n.NodeParams.width],ys=[at.y,at.y+n.NodeParams.height/2,at.y+n.NodeParams.height],limit=5/api.flow.getZoom(),found=[];for(const other of value.nodes){if(other===n||other.NodeParams.shape==='group'||selectedNodes.some(id=>key(id)===key(other.id)))continue;const p=world.get(key(other.id));for(const x of [p.x,p.x+other.NodeParams.width/2,p.x+other.NodeParams.width])if(xs.some(v=>Math.abs(v-x)<limit)&&!found.some(v=>v.axis==='x'))found.push({axis:'x',value:x});for(const y of [p.y,p.y+other.NodeParams.height/2,p.y+other.NodeParams.height])if(ys.some(v=>Math.abs(v-y)<limit)&&!found.some(v=>v.axis==='y'))found.push({axis:'y',value:y});if(found.length===2)break;}setGuides(found);};

 const begin=()=>{if(!gesture.current)gesture.current={before:store.get(),revision:store.getRevision()};};

 const resize=(id,value,end)=>run(()=>{
  const current=store.get(),before=gesture.current?.before??current;
  if(end)gesture.current=null;
  const next=moveOwnedNodes(current,new Map([[key(id),value]]));
  if(end)store.commit(next,'resize',before);
  else if(next!==current)store.live(next);
 });

 const nodeOrder=useMemo(()=>{
  const ids=d.nodes.map(n=>key(n.id)),index=new Map(ids.map((id,i)=>[id,i]));
  const ordered=[],seen=new Set();
  const add=i=>{
   if(seen.has(i))return;
   const parent=d.nodes[i].NodeParams.parent;
   if(parent!==null)add(index.get(key(parent)));
   seen.add(i);
   ordered.push(i);
  };
  for(let i=0;i<ids.length;i++)add(i);
  return {ids,ordered};
 },[nodeOrderKey(d.nodes)]);
 const nodes=useMemo(()=>{
 const selectedKeys=new Set(selectedNodes.map(key));const result=[];for(const index of nodeOrder.ordered){const n=d.nodes[index];const k=nodeOrder.ids[index],flags=canvasLayers?.nodes.get(k);if(flags?.visible===false||navProjection&&!navProjection.visibleNodes.has(k)||initialVisible&&!initialVisible.has(n.id))continue;const g=n.NodeParams,ancestor=navProjection?.ancestorNodes.has(k)===true,summary=!!navProjection&&g.shape==='group'&&!ancestor,groupCount=summary?navProjection.counts.get(k):undefined,canEdit=editable&&!ancestor&&flags?.editable!==false,depth=g.z_index+(g.shape==='group'?-100:0)+(flags?.rank??0)*4096;let cached=dataCache.current.get(k);if(!cached||cached.record!==n||cached.index!==index||cached.theme!==stableTheme||cached.editable!==canEdit||cached.reader!==reader||cached.connectable!==d.InteractionParams.connectable||cached.direction!==d.LayoutParams.direction||cached.radial!==radial){const read=recordReader(store,'nodes',index,n);cached=Object.defineProperty({read,subscribe:store.subscribe,record:n,index,theme:stableTheme,scope,editable:canEdit,reader,connectable:d.InteractionParams.connectable,direction:d.LayoutParams.direction,radial,gesture:begin,resize,contentEdit},'node',{get:read,enumerable:true});dataCache.current.set(k,cached);}const selected=selectedKeys.has(k),prior=nodeCache.current.get(k),focusable=!ancestor&&flags?.editable!==false,selectable=focusable&&d.InteractionParams.selection;if(prior&&prior.data===cached&&prior.selected===selected&&prior.zIndex===depth&&prior.selectable===selectable&&prior.focusable===focusable&&prior.domAttributes['data-nav-ancestor']===(ancestor?'':undefined)&&prior.domAttributes['data-nav-group']===(summary?'':undefined)&&prior.domAttributes['data-nav-count']===groupCount){result.push(prior);continue;}const wrapper={id:k,type:'diagram',data:cached,domAttributes:{'aria-labelledby':scope+'-node-name-'+k,'data-de-layer-locked':flags?.editable===false?'':undefined,'data-nav-ancestor':ancestor?'':undefined,'data-nav-group':summary?'':undefined,'data-nav-count':groupCount,'aria-hidden':ancestor?'true':undefined},position:{x:g.x,y:g.y},width:g.width,height:g.height,measured:{width:g.width,height:g.height},handles:projectedHandles(n,d.LayoutParams.direction,radial),style:{width:g.width,height:g.height,pointerEvents:(['group','sector','path'].includes(g.shape)||n.metadata?.projectedOpacity===0)?'none':undefined},parentId:g.parent===null?undefined:key(g.parent),selected,zIndex:depth,draggable:canEdit,connectable:canEdit&&d.InteractionParams.connectable,selectable,focusable};nodeCache.current.set(k,wrapper);result.push(wrapper);}if(nodeCache.current.size!==result.length){const keep=new Set(result.map(n=>n.id));for(const k of nodeCache.current.keys())if(!keep.has(k)){nodeCache.current.delete(k);dataCache.current.delete(k);}}return result;
},[nodeOrder,nodeProjection,initialVisible,navProjection,stableTheme,editable,reader,d.InteractionParams.connectable,d.LayoutParams.direction,radial,selectedNodes,canvasLayers,d.InteractionParams.selection]);
 useEffect(()=>{const dbl=event=>{const click=captionClick.current;if(!click||!api._canvas?.contains(event.target)||performance.now()-click.time>700||Math.abs(event.clientX-click.x)+Math.abs(event.clientY-click.y)>8||!(store.snapshot().mode==='author'&&store.get().EditorParams.editable))return;const edge=store.get().edges.find(e=>key(e.id)===key(click.id));if(!edge)return;event.preventDefault();event.stopImmediatePropagation();captionClick.current=null;store.select([],[edge.id]);setActive({kind:'edge',key:key(edge.id)});setEditing({kind:'edge',id:edge.id,label:edge.label,revision:store.getRevision()});};window.addEventListener('dblclick',dbl,true);return()=>{captionCleanup.current?.();window.removeEventListener('dblclick',dbl,true);};},[]);

 const startLabelDrag=(event,id)=>{if(!(store.snapshot().mode==='author'&&store.get().EditorParams.editable)||event.button!==0)return;event.preventDefault();event.stopPropagation();captionCleanup.current?.();const before=clone(store.get()),revision=store.getRevision(),edge=before.edges.find(e=>key(e.id)===key(id)),x=event.clientX,y=event.clientY,zoom=api.flow.getZoom(),pointer=event.pointerId;let moved=false;store.select([],[id]);setActive({kind:'edge',key:key(id)});

  const clean=()=>{window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',cancel,true);captionCleanup.current=null;};

  const apply=ev=>{if(store.getRevision()!==revision)fail('Diagram changed during caption drag; retry');const next=clone(store.get()),target=next.edges.find(e=>key(e.id)===key(id));if(!target)fail('Caption target no longer exists');Object.assign(target.EdgeParams,{label_offset_x:edge.EdgeParams.label_offset_x+(ev.clientX-x)/zoom,label_offset_y:edge.EdgeParams.label_offset_y+(ev.clientY-y)/zoom});return next;};

  const move=ev=>{if(ev.pointerId!==pointer)return;moved=moved||Math.abs(ev.clientX-x)+Math.abs(ev.clientY-y)>3;if(moved)run(()=>store.live(apply(ev)));};

  const up=ev=>{if(ev.pointerId!==pointer)return;clean();if(moved){captionClick.current=null;run(()=>store.commit(apply(ev),'move caption',before));}else captionClick.current={id,time:performance.now(),x:ev.clientX,y:ev.clientY};};

  const cancel=ev=>{if(ev.pointerId!==pointer)return;clean();if(store.getRevision()===revision)store.live(before);};

  window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',cancel,true);captionCleanup.current=clean;

 };

 // Keep obstacle geometry stable during direct manipulation. Edge endpoints
 // continue to follow React Flow; final paths use the committed geometry.
 const gestureSource=gesture.current?.before;
 const routingSource=!reader&&gestureSource&&gestureSource.edges===d.edges&&gestureSource.nodes.length===d.nodes.length?gestureSource:d;
 const routing=useMemo(()=>{
  if(preparingRoutes)return null;
  const document=routingSource,prior=routeCache.current;
  const same=prior&&prior.font===document.ThemeParams.font_family&&
   prior.nodes.length===document.nodes.length&&prior.edges.length===document.edges.length&&
   document.nodes.every((node,i)=>{
    const old=prior.nodes[i];
    return node.id===old.id&&node.NodeParams===old.NodeParams&&node.ports===old.ports&&
     (node.NodeParams.shape!=='group'||node.label===old.label&&
      ['font_size','font_family','font_weight'].every(k=>node.NodeStyleParams[k]===old.NodeStyleParams[k]));
   })&&document.edges.every((edge,i)=>edge.id===prior.edges[i].id&&edge.source===prior.edges[i].source&&
    edge.target===prior.edges[i].target&&edge.EdgeParams===prior.edges[i].EdgeParams);
  if(same)return prior.value;
  const value=document.edges.some(edge=>edge.EdgeParams.routing==='orthogonal')?routeContext(document,prior?.value):null;
  routeCache.current={nodes:document.nodes,edges:document.edges,font:document.ThemeParams.font_family,value};
  return value;
 },[preparingRoutes,projectionKey(routingSource.nodes),projectionKey(routingSource.edges),routingSource.ThemeParams.font_family]);
 const accessibleNodes=useMemo(()=>desktopWorkspace?new Map(d.nodes.map((node,i)=>[node.id,node.label.trim()||'Shape '+(i+1)])):null,[desktopWorkspace,d.nodes]);
 const edges=useMemo(()=>{const selectedKeys=new Set(selectedEdges.map(key)),result=[];for(let index=0;index<d.edges.length;index++){const e=d.edges[index];if(initialVisible&&(!initialVisible.has(e.source)||!initialVisible.has(e.target)))continue;const k=key(e.id),flags=canvasLayers?.edges.get(k),canEdit=editable&&flags?.editable!==false,depth=e.EdgeParams.z_index+(flags?.rank??0)*4096;
 if(flags?.visible===false||navProjection&&!navProjection.visibleEdges.has(k))continue;
 const selected=selectedKeys.has(k);if(visibleEndpoints&&!selected&&(hubNodes.has(e.source)||hubNodes.has(e.target))&&(!visibleEndpoints.has(e.source)||!visibleEndpoints.has(e.target)))continue;const source=key(e.source),target=key(e.target);
 const facing=radialGeometry&&radialSides(e,radialGeometry.nodes.get(source),radialGeometry.world.get(source),radialGeometry.nodes.get(target),radialGeometry.world.get(target));
 const sourceHandle=e.EdgeParams.source_port!==null?'p-'+e.EdgeParams.source_port:facing?'a-'+facing[0]:'p-__source';
 const targetHandle=e.EdgeParams.target_port!==null?'p-'+e.EdgeParams.target_port:facing?'a-'+facing[1]:'p-__target';
 const connectionName=accessibleNodes?'Connection from '+accessibleNodes.get(e.source)+' to '+accessibleNodes.get(e.target):undefined;
 const prior=edgeCache.current.get(k);if(prior&&prior.data.connectionName===connectionName&&prior.sourceHandle===sourceHandle&&prior.targetHandle===targetHandle&&prior.data.record===e&&prior.data.index===index&&prior.data.theme===stableTheme&&prior.data.editable===canEdit&&prior.data.layerEditable===(flags?.editable!==false)&&prior.zIndex===depth&&prior.selectable===(flags?.editable!==false&&d.InteractionParams.selection)&&prior.reconnectable===(canEdit&&d.InteractionParams.connectable)&&prior.selected===selected){result.push(prior);continue;}const read=recordReader(store,'edges',index,e);const wrapper={id:k,source,target,sourceHandle,targetHandle,type:'diagram',domAttributes:{'aria-labelledby':scope+'-edge-name-'+k,'data-de-layer-locked':flags?.editable===false?'':undefined},data:Object.defineProperty({connectionName,read,subscribe:store.subscribe,record:e,index,theme:stableTheme,scope,editable:canEdit,layerEditable:flags?.editable!==false,depth,select:id=>{if(store.get().InteractionParams.selection)store.select([],[id]);},startLabelDrag,captionFocus,
 getRevision:store.getRevision,getZoom:()=>api.flow.getZoom(),
 focusConnection:id=>queueMicrotask(()=>api._canvas?.querySelector('.react-flow__edge[data-id="'+key(id)+'"]')?.focus({preventScroll:true})),
 waypointStep:()=>store.get().LayoutParams.snap?store.get().LayoutParams.grid:1,
 snapWaypoint:point=>{const p=store.get().LayoutParams;return p.snap?point.map(value=>Math.round(value/p.grid)*p.grid):point;},
 setWaypoints:(edge,waypoints,revision)=>run(()=>{
  const doc=store.get(),current=doc.edges.find(e=>key(e.id)===key(edge.id));
  if(current!==edge||(revision!==undefined&&store.getRevision()!==revision))fail('Connection changed during waypoint edit; retry');
  store.commit(update(doc,{target:edge.id,kind:'edge',EdgeParams:{...edge.EdgeParams,waypoints}}),'edit waypoints');
 }),moveLabel:(id,dx,dy)=>run(()=>{const next=clone(store.get()),edge=next.edges.find(e=>key(e.id)===key(id));edge.EdgeParams.label_offset_x+=dx;edge.EdgeParams.label_offset_y+=dy;flushSync(()=>store.commit(next,'move caption'));}),labelEdit:id=>labelEdit('edge',id)},'edge',{get:read,enumerable:true}),selected,zIndex:depth,selectable:flags?.editable!==false&&d.InteractionParams.selection,focusable:flags?.editable!==false,reconnectable:canEdit&&d.InteractionParams.connectable};edgeCache.current.set(k,wrapper);result.push(wrapper);}if(edgeCache.current.size!==result.length){const keep=new Set(result.map(e=>e.id));for(const k of edgeCache.current.keys())if(!keep.has(k))edgeCache.current.delete(k);}
 if(navProjection)for(const link of navProjection.summary){
  const marked={type:MarkerType.ArrowClosed,color:stableTheme.accent};
  result.push({id:'de-summary:'+link.identity,source:link.from,target:link.to,type:'smoothstep',
   className:'de-navigation-summary',sourceHandle:'p-__source',targetHandle:'p-__target',
   markerStart:link.direction==='bidirectional'?marked:undefined,
   markerEnd:link.direction!=='undirected'?marked:undefined,selectable:false,focusable:false,reconnectable:false,
   interactionWidth:0,zIndex:20,style:{stroke:stableTheme.accent,strokeWidth:3,strokeDasharray:'8 5'},
   ariaLabel:link.count+' declared '+(link.count===1?'connection':'connections'),data:{summary:true}});
 }
 const previous=edgeList.current;
 if(previous.length===result.length&&previous.every((edge,i)=>edge===result[i]))return previous;
 edgeList.current=result;
 return result;},[accessibleNodes,edgeProjection,initialVisible,navProjection,stableTheme,editable,selectedEdges,visibleEndpoints,hubNodes,radialGeometry,canvasLayers,d.InteractionParams.selection,d.InteractionParams.connectable]);

 function exportFile(type){
  if(desktopRoot?.hasAttribute('data-studio-preview')&&type!=='preview'){
   desktopRoot.dispatchEvent(new CustomEvent('diagramengine:export',{detail:{type,codeMode}}));
   return;
  }
  if(['mermaid','dot','drawio','bpmn'].includes(type))return exportInterchange(store.get(),type).then(raw=>download('diagram.'+(type==='mermaid'?'mmd':type),raw,'text/plain')); if(type==='preview'){setPreview(code(store.get(),format,codeMode));return;}if(type==='python'||type==='r')download('diagram.'+(type==='python'?'py':'R'),code(store.get(),type,codeMode));else if(type==='json')download('diagram.json',stringifyData(store.get(),2),'application/json');else if(type==='html')download('diagram.html',html(store.get(),store.snapshot().mode),'text/html');else if(type==='svg')download('diagram.svg',svg(store.get()),'image/svg+xml');else if(type==='png')return png(store.get()).then(blob=>download('diagram.png',blob,'image/png'));}

 api.Export=(type='json',mode=undefined)=>{const doc=store.get();if(['mermaid','dot','drawio','bpmn'].includes(type))return exportInterchange(doc,type);if(type==='python'||type==='r')return code(doc,type,mode);if(type==='svg')return svg(doc);if(type==='html')return html(doc,store.snapshot().mode);if(type==='png')return png(doc);if(type==='json')return clone(doc);fail('Unknown export format');};

 api._exportDownload=exportFile;

 api.ResizeNode=(id,width,height,makeRoom=false,fixed=[],expectedRevision=null)=>{
  if(!(store.snapshot().mode==='author'&&store.get().EditorParams.editable))fail('Editor is read-only');
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  return store.commit(resizeNode(store.get(),id,width,height,makeRoom,fixed),'resize node');
 };
 api.Fit=fitContent;api.Home=()=>{fitRequest.current++;fitStage.current?.dispose();return api.flow.setViewport(store.get().ViewportParams);};

 api.SeparateCaptions=(ids=null)=>{
  if(!(store.snapshot().mode==='author'&&store.get().EditorParams.editable))fail('Editor is read-only');
  const layers=store.snapshot().layers;
  if(ids===null)ids=store.get().edges.filter(edge=>edge.label&&layers?.edges.get(key(edge.id))?.editable!==false).map(edge=>edge.id);
  if(!Array.isArray(ids)||!ids.length)fail('Choose an editable connection caption');
  if(ids.some(id=>layers?.edges.get(key(id))?.editable===false))fail('Show and unlock every chosen connection layer before separating captions');
  const footprints=measuredCaptions();
  const result=separateCaptions(store.get(),ids,{footprints});
  const applied=store.commit(result.document,'separate captions');
  store.say('Separated '+result.moved+' captions; '+result.remaining+' unresolved - explicit geometry edit'+(result.routeReviewComplete?'':'; orthogonal route review limited, additional conflicts may remain'));
  return{...applied,moved:result.moved,remaining:result.remaining,routeReviewComplete:result.routeReviewComplete};
 };

 const eventHandlers=useRef(null);
 const inspectFocusedSelection=(kind,id)=>{
  if(!reader&&document.activeElement?.matches('.react-flow__'+kind)&&document.activeElement.dataset.id===id)
   setActive({kind,key:id});
 };
 const currentHandlers={onMoveStart:event=>{if(event?.sync)return;if(event){fitRequest.current++;fitStage.current?.dispose();}if(!reader&&!navProjection)viewportGesture.current=store.get();},
 onMoveEnd:(event,v)=>{
   // React Flow signals controlled prop synchronization separately from navigation.
   if(event?.sync)return;
  if(reader){store.view(v);return;}
  if(navProjection)return;
  const before=viewportGesture.current;
  viewportGesture.current=null;
  if(!before)return;
  run(()=>{
   const drag=gesture.current,revision=store.getRevision();
   const result=store.commit(moveOwnedViewport(store.get(),v),'viewport',before,false);
   // React Flow can pan during a drag. Its camera change is not a competing graph edit.
   if(drag&&gesture.current===drag&&drag.revision===revision&&result.status==='model_applied'&&result.revision===revision+1)
    drag.revision=result.revision;
  });
 },
 onNodesChange:changes=>{
  const current=store.get(),moves=new Map();
  let selected=store.snapshot().selection.nodes;
  for(const change of changes){
   if(change.type==='select'){
    const node=current.nodes.find(node=>key(node.id)===change.id);
    if(!node||store.snapshot().layers?.nodes.get(change.id)?.editable===false)continue;
    selected=selected.filter(id=>key(id)!==change.id);
    if(change.selected){selected.push(node.id);inspectFocusedSelection('node',change.id);}
   }
   if(editable&&change.type==='position'&&change.position&&store.snapshot().layers?.nodes.get(change.id)?.editable!==false)moves.set(change.id,change.position);
  }
  if(moves.size)run(()=>{
   const next=moveOwnedNodes(current,moves);
   if(next===current)return;
   if(!gesture.current&&!changes.some(change=>change.type==='position'&&change.dragging)){
    const groups=[];
    for(const id of moves.keys()){
     const node=api.flow.getNode(id)?.data.node;
     if(node?.NodeParams.shape==='group')groups.push(node.id);
    }
    store.commit(carryMovedGroupRoutes(current,next,groups),'keyboard move');
   }else store.live(next);
  });
  if(selected!==store.snapshot().selection.nodes)store.select(selected,store.snapshot().selection.edges);
 },
 onEdgesChange:changes=>{let sel=[...store.snapshot().selection.edges];for(const c of changes)if(c.type==='select'){const e=store.get().edges.find(e=>key(e.id)===c.id);if(e){sel=sel.filter(id=>key(id)!==c.id);if(c.selected){sel.push(e.id);inspectFocusedSelection('edge',c.id);}}}store.select(store.snapshot().selection.nodes,sel);},
 onNodeDragStart:begin,
 onNodeDrag:dragGuides,
 onNodeDragStop:(_,node,movedNodes)=>run(()=>{
  const drag=gesture.current;
  gesture.current=null;setGuides([]);
  if(!drag)return;
  const {before,revision}=drag;
  let next=store.get();
  if(revision===store.getRevision()){
   const groups=[];
   for(const moved of movedNodes){
    const node=moved.data.node;
    if(node.NodeParams.shape==='group')groups.push(node.id);
   }
   try{const routed=carryMovedGroupRoutes(before,next,groups);if(routed!==next)next=validate(routed);}
   catch(error){store.live(before);throw error;}
  }
  store.commit(next,'move',before);
 }),
 isValidConnection:v=>(!desktopWorkspace||!!insertionLayer||reconnecting.current!==null)&&!connectionError(v,reconnecting.current),
 onConnect:v=>run(()=>{if(desktopWorkspace&&!insertionLayer)fail('Choose a visible, unlocked layer before adding connections');const error=connectionError(v);if(error)fail(error);const current=store.get(),from=current.nodes.find(n=>key(n.id)===v.source),to=current.nodes.find(n=>key(n.id)===v.target),edge=newEdge(uuid('edge'),from.id,to.id,portName(v.sourceHandle,'source'),portName(v.targetHandle,'target'));store.commit({...current,edges:[...current.edges,insertionLayer?placeOnLayer(edge,insertionLayer.id):edge]},'connect');})};
 useLayoutEffect(()=>{eventHandlers.current=currentHandlers;});
 // React Flow can finish a pan or zoom after the reader has unmounted.
 useLayoutEffect(()=>()=>{eventHandlers.current=null;},[]);
 const flowEvents=useMemo(()=>Object.fromEntries(Object.keys(currentHandlers).map(name=>[name,(...args)=>eventHandlers.current?.[name](...args)])),[]);
 const snapGrid=useMemo(()=>[d.LayoutParams.grid,d.LayoutParams.grid],[d.LayoutParams.grid]);

 const multiProperties=selectedNodes.length+selectedEdges.length>1&&active.kind!=='diagram';
 const propertiesKey=multiProperties?JSON.stringify([selectedNodes.map(key),selectedEdges.map(key)]):currentActive.kind+':'+currentActive.key;
 const propertiesPane=useRef(null),lastPropertiesTarget=useRef(null);
 useLayoutEffect(()=>{
  if(!desktopWorkspace||shownDock!=='properties')return;
  const target=state.openVersion+'|'+propertiesKey;
  if(lastPropertiesTarget.current===target)return;
  lastPropertiesTarget.current=target;
  if(propertiesPane.current)propertiesPane.current.scrollTop=0;
 },[desktopWorkspace,shownDock,state.openVersion,propertiesKey]);
 const keepPropertyFocusVisible=({target,currentTarget:panel})=>{
  if(target===panel||target.closest('.de-inspector-actions'))return;
  requestAnimationFrame(()=>{
   if(document.activeElement!==target||!panel.contains(target))return;
   const footer=panel.querySelector('.de-inspector-actions');
   if(!footer)return;
   const panelBounds=panel.getBoundingClientRect(),footerTop=footer.getBoundingClientRect().top;
   const field=target.getBoundingClientRect();
   // Shift only when the sticky action bar actually overlaps the focused field.
   if(footerTop>=panelBounds.bottom||field.bottom<=footerTop-6)return;
   const offset=Math.min(field.bottom-footerTop+6,field.top-panelBounds.top-6);
   if(offset>0)panel.scrollTop+=offset;
  });
 };
 const properties=desktopWorkspace||inspectorVisible?(multiProperties
   ?<SelectionInspector key={propertiesKey} store={store} setActive={setActive} desktopWorkspace={desktopWorkspace}/>
   :<Inspector key={propertiesKey} store={store} active={currentActive.kind==='selection'?{kind:'diagram',key:''}:currentActive} setActive={setActive} desktopWorkspace={desktopWorkspace} findEditFocus={findEditFocus}/>):null;
 const named=(label,disabled=false,extra)=>({"aria-label":label,"aria-disabled":Boolean(disabled),disabled:Boolean(disabled),...(extra||{})});
 const playable=Boolean(d.metadata[motionField]);
 const desktopAuthor=desktopWorkspace&&!reader;
 const totalSelected=selectedNodes.length+selectedEdges.length;
 const toolsId=scope+'-canvas-tools';
 const openSelectionProperties=()=>{
  dismissCanvasTools();
  editFoundObject(selectedNodes.length?'node':'edge',selectedNodes[0]??selectedEdges[0]);
 };
 const motionControl=(playable||editable)&&<MotionExtension key={state.openVersion} canPlay={playable} canEdit={editable} store={store} api={api}
   Dialog={AuthoringDialog} downloadFrame={value=>download('motion-frame.svg',value,'image/svg+xml')}/>;
 const focusSelection=<button {...named("Focus selection",!selectedNodes.length&&!selectedEdges.length,{title:"Focus selected nodes or connections (F); Home fits the whole diagram"})} onClick={()=>run(()=>fitContent(selectedNodes,selectedEdges))}>Focus selection</button>;
 const scenarioControl=<BpmnScenario diagram={d} openVersion={state.openVersion} Dialog={AuthoringDialog} trace={api.TraceBpmn}
   selectNode={id=>{api.Select([id]);setActive({kind:'node',key:key(id)});}}
   canSelectNode={id=>canvasLayers?.nodes.get(key(id))?.editable!==false}
   download={(report,filename='bpmn-scenario.json')=>download(filename,stringifyData(report,2),'application/json')}/>;
 const printControl=<button className="de-print-control" {...named("Print / PDF")} onClick={()=>run(()=>printPreview(store.get(),desktopRoot))}>Print / PDF</button>;
 const startFromTemplate=editable&&!d.nodes.length&&<button type="button" ref={templateTrigger} {...named("Start from template")}
  onClick={()=>{templateRevision.current=store.getRevision();templateDialog.current?.showModal();}}>Start from template</button>;
 const creationTools=<>{!desktopWorkspace&&startFromTemplate}<select aria-label="New shape" value={shape} onChange={e=>setShape(e.target.value)}><optgroup label="Shapes">{schema.params.NodeParams.shape.choices.map(v=><option key={v} value={v}>{desktopAuthor?({roundrect:'Rounded rectangle',ellipse:'Ellipse',diamond:'Diamond',document:'Document',database:'Database',group:'Group',image:'Image',note:'Note',rectangle:'Rectangle'}[v]||elementName(v)):v}</option>)}</optgroup><optgroup label="Technical elements">{technicalKinds.map(v=><option key={v} value={v}>{elementName(v)}</option>)}</optgroup></select><button data-studio-command="Diagram" {...named("Add node",!editable||desktopWorkspace&&(!insertionLayer||!canInsertHere),{className:"de-primary",title:canInsertHere?undefined:"Open an editable diagram level before adding shapes"})} onClick={()=>createNode(shape)}>Add node</button>

 <button ref={connectionTrigger} data-studio-command="Diagram" {...named("Add connection",!editable||!d.InteractionParams.connectable||connectionNodes.length<1||desktopWorkspace&&!insertionLayer,{title:"Choose source and target, or drag a connection handle"})} onClick={beginConnection}>Add connection</button></>;
 const connectedTools=connectedSource&&<div className="de-connected-actions">
  {outputs.length>1&&<select aria-label="Connected shape output port" value={output?.id??''}
   onChange={event=>setChosenPort({source:connectedSource.id,port:event.target.value})}>
   <option value="">Choose an output port</option>
   {outputs.map(port=><option key={port.id} value={port.id}>{portOptionText(port)}</option>)}
  </select>}
  {output&&<details className="de-connected-port-details"><summary>Output port details</summary>
   <PortSummary port={output}/>
  </details>}
  <button data-studio-command="Diagram" {...named("Add connected shape",!canConnectShape,{title:canConnectShape?
   'Add '+elementName(shape)+' to the '+connectionSide(d.LayoutParams,output)+' and connect it. Shift+Enter on the canvas adds it with a name.':
   'Select an available output and a visible, unlocked layer'})} onClick={()=>addConnectedShape()}>Add connected shape</button>
 </div>;
 const groupingTools=<>
  <button data-studio-command="Diagram" {...named("Group",!editable||!selectedNodes.length)} onClick={()=>run(()=>{
   const id=uuid('group');store.commit(group(store.get(),selectedNodes,id),'group');store.select([id]);setActive({kind:'node',key:key(id)});
   if(desktopAuthor)dismissCanvasTools();
  })}>Group</button>
  <button data-studio-command="Diagram" {...named("Ungroup",!editable||!selectedNodes.some(id=>d.nodes.find(n=>key(n.id)===key(id))?.NodeParams.shape==='group'))}
   onClick={()=>run(()=>{
    store.commit(ungroup(store.get(),selectedNodes),'ungroup');
    if(desktopAuthor)dismissCanvasTools();
   })}>Ungroup</button>
 </>;
 const clipboardTools=<><button {...named("Copy",!selectedNodes.length)} onClick={copySelection}>Copy</button><button {...named("Paste",!editable)} onClick={pasteSelection}>Paste</button>
 {(!desktopWorkspace||!d.EditorParams.palette)&&<button ref={componentTrigger} {...named("Components")} onClick={()=>componentDialog.current?.showModal()}>Components</button>}

 <button data-studio-command="Diagram" {...named("Duplicate",!editable||!selectedNodes.length)} onClick={()=>run(()=>store.commit(duplicate(store.get(),selectedNodes),'duplicate'))}>Duplicate</button>{!desktopAuthor&&groupingTools}

 <button {...named("Delete",!editable||(!selectedNodes.length&&!selectedEdges.length),{title:"Remove selection and dependent connections/children"})} onClick={()=>run(()=>store.commit(remove(store.get(),selectedNodes,selectedEdges),'delete'))}>Delete</button></>;
 const cancelLayout=arranging&&<button {...named("Cancel arrangement")} onClick={()=>{
  if(api.CancelLayout())requestAnimationFrame(()=>{
   const arrange=arrangeControl.current;
   (arrange?.getClientRects().length?arrange:canvasToolsButton.current)?.focus();
  });
 }}>Cancel arrangement</button>;
 const studioPreview=desktopAuthor&&desktopRoot?.hasAttribute("data-studio-preview");
 const arrangeButton=<button ref={arrangeControl} data-studio-command="Diagram" {...named("Arrange",!editable||arranging)} onClick={()=>run(()=>api.Layout())}>Arrange</button>;
 const layoutTools=<><button data-studio-command="Diagram" {...named("Fit labels",!editable||!d.nodes.length)} onClick={()=>run(()=>store.commit(fitLabels(store.get(),selectedNodes.length?selectedNodes:null),'fit labels'))}>Fit labels</button>{!studioPreview&&arrangeButton}<button data-studio-command="Diagram" {...named("Arrange selection",!editable||arranging||!selectedNodes.length)} onClick={()=>run(()=>api.Layout(selectedNodes))}>Arrange selection</button>{!desktopAuthor&&cancelLayout}<button data-studio-command="Diagram" {...named("Fit containers",!editable||!d.nodes.some(n=>n.NodeParams.shape==='group'))} onClick={()=>run(()=>store.commit(fitContainers(store.get()),'fit containers'))}>Fit containers</button><button data-studio-command="Diagram" {...named("Separate captions",!editable||!d.edges.some(e=>e.label),{title:"Move conflicting captions only; leaves nodes and endpoints unchanged"})} onClick={()=>run(()=>api.SeparateCaptions(selectedEdges.length?selectedEdges:null))}>Separate captions</button></>;
 const fitControl=<button data-studio-command="Diagram" {...named("Fit")} onClick={fitNavigation}>Fit</button>;
 const arrangeReviewTools=<>
  {desktopWorkspace&&<button ref={slidePreviewControl} data-studio-command="Diagram" {...named("Preview slide layout",!editable||arranging||d.nodes.length<2||d.nodes.length>75)} onClick={()=>startSlidePreview()}>Preview slide layout</button>}
  <button data-studio-command="Diagram" {...named("Check connector routes")} onClick={checkRoutes}>Check connector routes</button>
  <button {...named("Arrange around selection",!editable||arranging||!selectedNodes.length,{title:"Keep selected sibling positions; arrange their siblings around them"})}
   onClick={()=>run(()=>api.Layout(null,selectedNodes))}>Arrange around selection</button>
 </>;
 const organizeSelection=<button type="button" popoverTarget={toolsId} title="Align, distribute, group, or change stacking order"
  onClick={()=>requestAnimationFrame(()=>{
   const popover=canvasTools.current;
   if(!popover?.matches(':popover-open'))return;
   const tools=popover.querySelector('[data-de-align-tools]');
   tools.open=true;
   tools.querySelector('summary').focus();
  })}>Organize selection</button>;
 const alignmentTools=<details className="de-tool-details" data-de-align-tools
  onToggle={event=>{
   const details=event.currentTarget;
   if(details.open||desktopAuthor&&!details.closest(':popover-open'))return;
   const summary=details.querySelector('summary');
   if(document.activeElement!==summary&&!details.contains(document.activeElement))summary.focus();
  }}
  onKeyDown={event=>{
   if(event.target.closest('input,textarea,select'))return;
   const details=event.currentTarget;
   if(event.key===' '&&event.target.tagName==='SUMMARY'){event.preventDefault();details.open=!details.open;return;}
   if(event.key!=='Escape'||!details.open)return;
   event.preventDefault();event.stopPropagation();details.open=false;details.querySelector('summary').focus();
  }}>
  <summary>Align &amp; layers</summary>
  {!desktopAuthor&&arrangeReviewTools}
  {desktopAuthor&&<div className="de-arrange-options" role="group" aria-label="Grouping">{groupingTools}</div>}
  {[
   [['left','Align left'],['right','Align right'],['top','Align top'],['bottom','Align bottom'],['center-x','Center horizontally'],['center-y','Center vertically']],
   [['distribute-x','Distribute horizontally'],['distribute-y','Distribute vertically']],
  ].map((modes,index)=><div key={modes[0][0]} className={desktopAuthor?'de-arrange-options':'de-inline-arrange-options'} role="group" aria-label={index?'Distribution':'Alignment'}>
   {modes.map(([value,label])=><button key={value} data-studio-command="Alignment" {...named(label,!editable||selectedNodes.length<2)}
    onClick={()=>run(()=>api.Align(selectedNodes,value))}>{label}</button>)}
  </div>)}
  <div className={desktopAuthor?'de-arrange-options':'de-inline-arrange-options'} role="group" aria-label="Stacking order">
   {[['Front',true,'Bring selection to front'],['Back',false,'Send selection to back']].map(([name,front,label])=><button key={name}
    {...named(label,!editable||(!selectedNodes.length&&!selectedEdges.length))} onClick={()=>shiftLayer(front)}>{desktopAuthor?label:name}</button>)}
  </div>
 </details>;
 const diagramProperties=<button data-studio-command="Diagram"
  {...named("Diagram properties",false,{title:desktopAuthor?"Open document settings and title":undefined})}
  onClick={showDiagramProperties}>Diagram properties</button>;
 const downloadTools=<><select aria-label="Export format" value={format} onChange={e=>setFormat(e.target.value)}>{['python','r','json','html','svg','png','mermaid','dot','drawio','bpmn'].map(v=><option key={v}>{v}</option>)}</select><button {...named("Export")} onClick={()=>run(()=>exportFile(format))}>Export</button>{['python','r'].includes(format)&&<><select aria-label="Code mode" value={codeMode} onChange={e=>setCodeMode(e.target.value)}><option value="concise">Concise code</option><option value="complete">Complete code</option></select><button {...named("View code")} onClick={()=>run(()=>exportFile('preview'))}>View code</button></>}</>;
 const selectionEditButton=totalSelected>1&&<button data-studio-command="Diagram" {...named("Edit selection")} onClick={()=>{setActive({kind:'selection',key:''});if(desktopWorkspace)chooseDock('properties');else if(!d.EditorParams.inspector)store.commit({...clone(store.get()),EditorParams:{...store.get().EditorParams,inspector:true}},'inspector');}}>Edit selection</button>;
 const editLabel=<button data-studio-command="Diagram" {...named("Edit label",!editable||(selectedNodes.length+selectedEdges.length!==1))} onClick={()=>labelEdit(selectedNodes.length?'node':'edge',selectedNodes[0]??selectedEdges[0])}>Edit label</button>;
 const quickStyles=desktopWorkspace&&editable&&styleKind&&<button data-studio-command="Selection"
  onClick={()=>setStyleDialog({openVersion:state.openVersion,revision:state.revision,kind:styleKind,ids:styleIds})}>Quick styles</button>;
 const copyStyles=desktopWorkspace&&editable&&styleKind&&<>
  <button data-studio-command="Selection" disabled={styleIds.length!==1} onClick={()=>{
   copyAppearance();
   if(desktopAuthor)dismissCanvasTools();
  }}>Copy appearance</button>
  <button data-studio-command="Selection" disabled={!styleSample} onClick={()=>{
   applyAppearance(styleSample.patch,'apply appearance');
   if(desktopAuthor)dismissCanvasTools();
  }}>Apply appearance</button>
 </>;
 const reattach=<>{desktopWorkspace&&selectedConnection!==null&&canReattach(selectedConnection)&&
 <button data-studio-command="Selection" data-studio-command-aliases="move change source target port endpoint reconnect"
  onClick={event=>beginReattachment(selectedConnection,event.currentTarget)}>Reattach connection</button>}</>;
 const selectionTools=<>{editable&&selectedNodes.length>0&&!selectedEdges.length&&
 <button {...named("Move section to group")} onClick={beginSectionTransfer}>Move section to group</button>}{replaceable&&<label>Change shape <select aria-label="Change shape" value={selectedShape.NodeParams.shape}
 onChange={event=>run(()=>api.ReplaceShape(selectedShape.id,event.target.value,store.getRevision()))}>
 {replacementShapes.map(value=><option key={value} value={value}>{elementName(value)}</option>)}</select></label>}{selectedNodes.length===1&&selectedEdges.length===0&&canRemoveStep(selectedNodes[0])&&<><button {...named("Remove step and reconnect")} onClick={()=>run(()=>removeSelectedStep(selectedNodes[0]))}>Remove step and reconnect</button><button {...named("Move to another connection")} onClick={()=>beginTransfer(selectedNodes[0])}>Move to another connection</button><button {...named("Move step earlier")} onClick={()=>run(()=>moveSelectedStep(selectedNodes[0],'earlier'))}>Move step earlier</button><button {...named("Move step later")} onClick={()=>run(()=>moveSelectedStep(selectedNodes[0],'later'))}>Move step later</button></>}{selectedNodes.length===0&&selectedEdges.length===1&&canInsert(selectedEdges[0])&&<><button {...named("Insert step")} onClick={()=>run(()=>insertSelectedStep(selectedEdges[0]))}>Insert step</button><button {...named("Insert step and make room")} onClick={()=>run(()=>insertSelectedStep(selectedEdges[0],true))}>Insert step and make room</button></>}{selectedNodes.length>0&&<><label>Fill <input type="color" aria-label="Selection fill" disabled={!editable} value={d.nodes.find(n=>key(n.id)===key(selectedNodes[0]))?.NodeStyleParams.fill||t.node} onChange={e=>quickStyle('fill',e.target.value,'node')}/></label><label>Border <input type="color" aria-label="Selection border" disabled={!editable} value={d.nodes.find(n=>key(n.id)===key(selectedNodes[0]))?.NodeStyleParams.border_color||t.accent} onChange={e=>quickStyle('border_color',e.target.value,'node')}/></label></>}{selectedEdges.length>0&&<label>Line <input type="color" aria-label="Selection line" disabled={!editable} value={d.edges.find(n=>key(n.id)===key(selectedEdges[0]))?.EdgeStyleParams.color||t.accent} onChange={e=>quickStyle('color',e.target.value,'edge')}/></label>}</>;
 return <div className={"de-app"+(reader?" de-reader":"")+(desktopWorkspace?" de-desktop-workspace":"")} data-mode={state.mode} data-theme={d.ThemeParams.mode} data-navigation={navProjection?navLink===null?'level':'connection':undefined} data-canvas-state={canvasReady?"complete":"preparing"} data-route-state={preparingRoutes?"preparing":routingSource!==d?"preview":"settled"} style={{'--de-bg':t.background,'--de-ink':t.foreground,'--de-muted':t.muted,'--de-accent':t.accent,'--de-on-accent':accentText(t.accent),'--de-node':t.node,'--de-line':t.grid,'--de-selection':t.selection,fontFamily:t.font,height:d.EditorParams.height,...(navProjection&&{'--de-nav-zoom':nav.viewport.zoom})}} onPointerDownCapture={e=>{captionFocus.current=null;if(!e.target.closest('.de-context-menu'))setContextMenu(null);}} onFocusCapture={e=>{if(!e.target.hasAttribute('data-edge-caption'))captionFocus.current=null;}} onKeyDown={e=>{if(focusWorkspace(e)||e.target.closest('input,textarea,select,[contenteditable]'))return;if(e.key==='Escape'&&canvasTools.current?.matches(':popover-open'))return;if(['Enter',' '].includes(e.key)&&e.target.closest('button,a[href],summary'))return;const command=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();if(editable&&(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))){keyboardContext(e);return;}if(desktopWorkspace&&editable&&!e.defaultPrevented&&!e.nativeEvent.isComposing&&api._canvas?.contains(e.target)&&!e.target.closest('dialog[open],.de-context-menu')&&!command&&!e.altKey&&!e.shiftKey&&e.key==='F2'&&selectedNodes.length+selectedEdges.length===1){e.preventDefault();labelEdit(selectedNodes.length?'node':'edge',selectedNodes[0]??selectedEdges[0]);return;}if(command&&k==='c'&&selectedNodes.length){e.preventDefault();copySelection();}else if(command&&k==='v'&&editable){e.preventDefault();pasteSelection();}else if(command&&k==='x'&&editable&&selectedNodes.length){e.preventDefault();copySelection();run(()=>store.commit(remove(store.get(),selectedNodes),'cut'));}else if(command&&k==='d'&&editable&&selectedNodes.length){e.preventDefault();run(()=>store.commit(duplicate(store.get(),selectedNodes),'duplicate'));}else if(command&&k==='g'&&editable){e.preventDefault();run(()=>e.shiftKey?store.commit(ungroup(store.get(),selectedNodes),'ungroup'):store.commit(group(store.get(),selectedNodes,uuid('group')),'group'));}else if(command&&k==='a'&&d.InteractionParams.selection){e.preventDefault();store.select((navProjection?navProjection.members.filter(n=>navProjection.visibleNodes.has(key(n.id))):d.nodes.filter(n=>n.NodeParams.parent===null)).filter(n=>canvasLayers?.nodes.get(key(n.id))?.editable!==false).map(n=>n.id));}else if(command&&k==='z'&&editable){e.preventDefault();run(()=>store.history(e.shiftKey?'redo':'undo'));}else if((e.key==='Delete'||e.key==='Backspace')&&editable){e.preventDefault();run(()=>store.commit(remove(store.get(),selectedNodes,selectedEdges),'delete'));}else if(e.key==='Escape'){store.select();setEditing(null);setConnecting(null);}else if(e.key==='Enter'&&editable){e.preventDefault();if(selectedNodes.length===1)labelEdit('node',selectedNodes[0]);else if(selectedEdges.length===1)labelEdit('edge',selectedEdges[0]);}else if(!command&&k==='f'){e.preventDefault();run(()=>selectedNodes.length||selectedEdges.length?fitContent(selectedNodes,selectedEdges):fitNavigation());}else if(e.key==='Home'){e.preventDefault();if(navProjection)changeNavigation(null);else fitContent();}}}>

 {(!desktopAuthor||!d.EditorParams.toolbar)&&<header className="de-header"><div><span className="de-eyebrow">{reader?"DIAGRAMENGINE / EXPLORE":"DIAGRAMENGINE / VISUAL AUTHORING"}</span><h2>{d.title}</h2></div><div>{motionControl}{focusSelection}{scenarioControl}{printControl}{reader?<><button data-studio-command="Diagram" {...named("Fit")} onClick={()=>run(fitContent)}>Fit</button><button {...named("Home")} onClick={()=>run(()=>api.Home())}>Home</button></>:<><button {...named("Undo",!editable||!state.undo)} onClick={()=>run(()=>store.history('undo'))}>Undo</button><button {...named("Redo",!editable||!state.redo)} onClick={()=>run(()=>store.history('redo'))}>Redo</button>{!desktopWorkspace&&<button {...named("Properties",false,{"aria-expanded":inspectorVisible,"aria-pressed":inspectorVisible,title:"Show or hide diagram properties"})} onClick={()=>{if(compact){if(!store.get().EditorParams.inspector)run(()=>store.commit({...store.get(),EditorParams:{...store.get().EditorParams,inspector:true}},'inspector'));setInspectorOpen(!inspectorVisible);}else run(()=>store.commit({...store.get(),EditorParams:{...store.get().EditorParams,inspector:!store.get().EditorParams.inspector}},'inspector'));}}>Properties</button>}<button {...named("Save")} onClick={()=>run(()=>exportFile('json'))}>Save</button><button {...named("Open")} onClick={()=>file.current.click()}>Open</button></>}</div></header>}
 {desktopWorkspace&&!reader&&<div className="de-dock-controls">
  <div role="tablist" aria-label="Authoring panels" onKeyDown={dockKeyDown}>
   {panels.map(([key,label])=><button type="button" role="tab" key={key} data-dock-tab={key}
    id={scope+'-tab-'+key} aria-controls={scope+'-pane-'+key} aria-selected={shownDock===key}
    tabIndex={shownDock===key||shownDock==='closed'&&key===panels[0][0]?0:-1}
    onClick={()=>chooseDock(key)}>{label}</button>)}
  </div>
  {inspectorVisible&&<button type="button" className="de-close-dock" onClick={event=>{
   const button=event.currentTarget.parentElement.querySelector('[data-dock-tab="'+panels[0][0]+'"]');
   chooseDock('closed');button?.focus();
  }}>Hide panel</button>}
 </div>}
 {!desktopWorkspace&&!reader&&d.EditorParams.palette&&<ShapePalette editable={editable} createNode={createNode}/>}

 {!reader&&d.EditorParams.toolbar&&<nav className={'de-tools'+(desktopAuthor?' de-desktop-toolbar':'')} aria-label="Diagram tools">
  {creationTools}
  {desktopAuthor?<>
   {studioPreview&&arrangeButton}{fitControl}{cancelLayout}
   {d.nodes.some(node=>node.NodeParams.shape==='group')&&
    <button type="button" data-studio-command="Diagram" data-studio-command-aliases="collapse groups navigate inspect hierarchy"
     aria-pressed={!!navProjection} onClick={()=>navProjection?stopNavigation():changeNavigation(null)}>
     {navProjection?'Full diagram':'Explore groups'}
    </button>}
   <button ref={canvasToolsButton} type="button" popoverTarget={toolsId} data-de-canvas-tools>Canvas tools</button>
   <div ref={canvasTools} id={toolsId} popover="auto" className="de-desktop-tools" onKeyDown={event=>{
    if(event.key==='Escape'&&!event.defaultPrevented)event.stopPropagation();
   }}>
    <section aria-label="Editing"><h3>Editing</h3>{clipboardTools}{diagramProperties}
     {totalSelected===1&&editable&&<button data-studio-command="Selection" data-studio-command-aliases="selected object inspect properties"
      title="Open the selected object's properties and focus its label" onClick={openSelectionProperties}>Object properties</button>}
     {selectionTools}</section>
    {copyStyles&&<section aria-label="Appearance"><h3>Appearance</h3>{copyStyles}</section>}
    <section aria-label="Layout and routing"><h3>Layout and routing</h3>{focusSelection}{layoutTools}{arrangeReviewTools}{alignmentTools}</section>
    <section aria-label="Output and playback"><h3>Output and playback</h3>{downloadTools}{printControl}{motionControl}{scenarioControl}</section>
   </div>
   <div className="de-selection-actions" role="group" aria-label="Selection actions">
    {totalSelected>0?<>{totalSelected===1&&editLabel}{reattach}{selectionEditButton}{quickStyles}{editable&&organizeSelection}{connectedTools}</>:
      <span className="de-selection-hint">Select a shape or connection to edit it.</span>}
   </div>
  </>:<>{clipboardTools}{layoutTools}{fitControl}{alignmentTools}{diagramProperties}{downloadTools}</>}
 </nav>}

 {transferCurrent&&<div className="de-context" role="group" aria-label="Move selection">
 {transfer.kind==='step'?<>
 <select aria-label="Destination connection" value={selectedEdges.length===1?key(selectedEdges[0]):''}
  onChange={event=>{const edge=d.edges.find(e=>key(e.id)===event.target.value);store.select([],edge?[edge.id]:[]);}}>
  <option value="">Choose destination connection</option>
  {d.edges.filter(e=>e.EdgeParams.direction==='directed'&&e.source!==e.target).map(e=><option key={key(e.id)} value={key(e.id)}>
   {d.nodes.find(n=>n.id===e.source)?.label||String(e.source)} to {d.nodes.find(n=>n.id===e.target)?.label||String(e.target)}{e.label?' / '+e.label:''} ({typeof e.id} {String(e.id)})
  </option>)}
 </select>
 <select aria-label="Lane spacing" value={transfer.spacing}
  onChange={event=>setTransfer({...transfer,spacing:event.target.value})}>
  <option value="keep">Keep current spacing</option>
  <option value="source">Compact original lane</option>
  <option value="destination">Make room at destination</option>
  <option value="both">Compact and make room</option>
 </select>
 <button {...named("Move step here",selectedEdges.length!==1||selectedNodes.length!==0)} onClick={()=>run(()=>finishTransfer(selectedEdges[0]))}>Move step here</button></>:
 <>
 <select aria-label="Destination group" value={selectedNodes.length===1&&d.nodes.some(n=>n.id===selectedNodes[0]&&n.NodeParams.shape==='group')?key(selectedNodes[0]):''}
  onChange={event=>{const node=d.nodes.find(n=>key(n.id)===event.target.value);store.select(node?[node.id]:[]);}}>
  <option value="">Choose destination group</option>
  {d.nodes.filter(n=>n.NodeParams.shape==='group').map(n=><option key={key(n.id)} value={key(n.id)}>
   {n.label||String(n.id)} ({typeof n.id} {String(n.id)})
  </option>)}
 </select><button {...named("Move section here",selectedNodes.length!==1||selectedEdges.length!==0||
  !d.nodes.some(n=>n.id===selectedNodes[0]&&n.NodeParams.shape==='group'))} onClick={()=>run(()=>finishSectionTransfer(selectedNodes[0]))}>Move section here</button></>}
 <button {...named("Cancel move")} onClick={()=>{setTransfer(null);api._canvas.focus();}}>Cancel move</button></div>}
 {!reader&&(!desktopAuthor||!d.EditorParams.toolbar)&&<div className="de-context" aria-label="Selection styling">
  {totalSelected===0?<span className="de-selection-hint">Select objects to edit together. Shift-click adds to selection.</span>:
   <><strong>{selectedNodes.length} nodes / {selectedEdges.length} connections</strong>{selectionEditButton}{editLabel}{quickStyles}{copyStyles}{reattach}{selectionTools}</>}
 </div>}

 {navProjection&&<div className="de-navigation-context">
  <button type="button" onClick={()=>chooseDock('navigate')}>Navigation</button>
  <span role="status">{navLink!==null?'Tracing one connection':navProjection.trail.map(node=>node.label||node.id).join(' / ')||'Overview'}
   {' · '}{navProjection.targets.length} objects at this level
   {navProjection.summary.length>0?' · Dashed lines summarize connections between groups':''}</span>
 </div>}
 <div className={'de-workspace' +(!inspectorVisible?' de-no-inspector':'')} data-dock={bottomDock?'bottom':'side'}><div className="de-canvas" ref={v=>api._canvas=v} role="region" aria-label="Diagram canvas" tabIndex={desktopWorkspace&&!reader?0:-1} onKeyDownCapture={event=>{
  if(event.key!=='Enter'||!event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||!canConnectShape)return;
  const target=event.target;
  if(target!==event.currentTarget&&(!target.classList.contains('react-flow__node')||target.dataset.id!==key(connectedSource.id)))return;
  event.preventDefault();event.stopPropagation();addNamedConnectedShape();
 }} onDragOver={e=>{if(editable&&e.dataTransfer.types.includes('application/x-diagramengine-shape')){e.preventDefault();e.dataTransfer.dropEffect='copy';}}} onDrop={e=>{const type=e.dataTransfer.getData('application/x-diagramengine-shape');if(type){e.preventDefault();createNode(type,{x:e.clientX,y:e.clientY});}}}>
 {desktopWorkspace&&startFromTemplate&&<div className="de-empty-illustration">
  <strong>Start a diagram</strong>
  {desktopRoot?.hasAttribute("data-studio-preview")&&<>
   <p>Choose an editable example or build your own below.</p>
   <div className="studio-starters">
    {[
      ["approval","Approval flow","M5 22h25m14 0h14l11-12h22M58 22l11 12h22","M31 22l7-7 7 7-7 7Z M4 18h13v8H4Z M78 6h14v8H78Z M78 30h14v8H78Z"],
      ["organization","Team map","M48 12v9M15 30v-9h66v9M48 21v9","M40 4h16v9H40Z M7 29h16v9H7Z M40 29h16v9H40Z M73 29h16v9H73Z"],
      ["service","Services","M14 22h33V9h32M47 22v13h32","M5 17h18v10H5Z M42 17h10v10H42Z M73 4h16v10H73Z M73 30h16v10H73Z"],
      ["3d","V8 in 3D","M48 22v18M29 12l19 10 19-10M22 16l19 10v13","M29 12L48 2l19 10v18L48 40 29 30Z"]
    ].map(([key,label,path,blocks])=><button type="button" key={key} onClick={()=>run(()=>{
      if(key==="3d")return desktopRoot.dispatchEvent(new CustomEvent("diagramengine:sample-scene"));
      const {width,height}=flowStore.getState();
      loadTemplate(store,key,store.getRevision(),{width,height,controlsInset:62});
    })}>
      <svg viewBox="0 0 96 44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d={path}/><path d={blocks} fill="currentColor" fillOpacity=".24"/></svg>
      {label}
    </button>)}
   </div>
   <p className="studio-tip">Double-click a label to edit it. Use Arrange, then Fit to frame the diagram.</p>
  </>}
  <div className="de-empty-actions">
   {canStartDiagram&&<button type="button" className="de-primary" onClick={addFirstShape}>Add first shape</button>}
   {startFromTemplate}
   {desktopRoot?.hasAttribute('data-studio-image-entry')&&<button type="button"
    onClick={()=>desktopRoot.dispatchEvent(new CustomEvent('diagramengine:open-image-workspace'))}>From image</button>}
  </div>
 </div>}

 {/* Geometry changes refresh visible paths without reinstalling the full
     React Flow edge collection and its connection indexes. */}
 <svg aria-hidden="true" width="0" height="0" style={{position:"absolute",pointerEvents:"none"}}><defs><Marker id={scope+"-default-arrow"} shape={schema.params.EdgeParams.arrowhead.default} color={stableTheme.accent} size={schema.params.EdgeParams.arrow_size.default}/></defs></svg><RoutingContext.Provider value={routing}><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={flow=>{api.flow=flow;api._afterFlowInit?.();}} defaultViewport={d.ViewportParams} viewport={viewport} onMoveStart={flowEvents.onMoveStart} onMoveEnd={flowEvents.onMoveEnd} onViewportChange={v=>{if(reader){store.view(v);return;}if(navProjection){setNavigation(current=>current&&Object.keys(v).some(k=>v[k]!==current.viewport[k])?{...current,viewport:v}:current);return;}const current=store.get(),next=moveOwnedViewport(current,v);if(next!==current)store.live(next);}}

 onNodesChange={flowEvents.onNodesChange}

 onEdgesChange={flowEvents.onEdgesChange}

 onNodeDragStart={flowEvents.onNodeDragStart} onNodeDrag={flowEvents.onNodeDrag} onNodeDragStop={flowEvents.onNodeDragStop}

 onPaneContextMenu={e=>openContext(e)} onNodeContextMenu={(e,n)=>openContext(e,'node',n.data.node.id)} onEdgeContextMenu={(e,n)=>{if(!n.data.summary)openContext(e,'edge',n.data.edge.id);}}
 onNodeClick={(_,n)=>{if(n.focusable!==false)setActive({kind:'node',key:n.id});}} onNodeDoubleClick={(_,n)=>{if(navProjection&&n.data.node.NodeParams.shape==='group')changeNavigation(n.id);else if(n.data.editable)labelEdit('node',n.data.node.id);}} onEdgeDoubleClick={(_,e)=>{if(e.data.editable)labelEdit('edge',e.data.edge.id);}} onEdgeClick={(_,e)=>{if(!e.data.summary&&e.focusable!==false)setActive({kind:'edge',key:e.id});}} onPaneClick={()=>setActive({kind:'diagram',key:''})}

 isValidConnection={flowEvents.isValidConnection} onConnect={flowEvents.onConnect}
 onConnectEnd={(_,final)=>{if(reconnecting.current===null)reportConnectionEnd(final);}} onReconnectStart={(_,edge)=>{reconnecting.current=edge.data.edge.id;}} onReconnectEnd={(_event,edge,_side,final)=>{reportConnectionEnd(final,edge.data.edge.id);reconnecting.current=null;}}

 onReconnect={(old,value)=>run(()=>reattachConnection(old.data.edge.id,nativeEndpoints(value)))}

 nodesDraggable={editable} nodesConnectable={editable&&d.InteractionParams.connectable} edgesReconnectable={editable&&d.InteractionParams.connectable} connectionMode={ConnectionMode.Loose} elementsSelectable={d.InteractionParams.selection} panOnDrag={d.InteractionParams.pan?(reader?[0,1,2]:[1,2]):false} selectionOnDrag={!reader&&d.InteractionParams.selection} multiSelectionKeyCode={['Control','Meta','Shift']} deleteKeyCode={null} minZoom={d.InteractionParams.min_zoom} maxZoom={d.InteractionParams.max_zoom} snapToGrid={d.LayoutParams.snap} snapGrid={snapGrid} zIndexMode={canvasLayers?'manual':'basic'} onlyRenderVisibleElements proOptions={{hideAttribution:false}}>

 {d.EditorParams.grid_visible&&<Background color={t.grid} gap={d.LayoutParams.grid}/>}<Controls showInteractive={false} showFitView={!reader&&!navProjection}/>{d.EditorParams.minimap&&!compact&&<MiniMap style={{width:100,height:64}} pannable zoomable nodeColor={t.accent} maskColor={d.ThemeParams.mode==='ink'?'#10212c99':'#f4f7fb99'}/>}

 </ReactFlow></RoutingContext.Provider>{guides.map((g,i)=>{const canvas=api._canvas?.getBoundingClientRect(),p=api.flow.flowToScreenPosition({x:g.axis==='x'?g.value:0,y:g.axis==='y'?g.value:0});return <div key={i} className={'de-guide de-guide-'+g.axis} style={g.axis==='x'?{left:p.x-(canvas?.left||0)}:{top:p.y-(canvas?.top||0)}}/>;})}<div className="de-fit-status" ref={fitStatus} role="status"/><div className="de-hint">{!canvasReady?(preparingRoutes?"Preparing full canvas and obstacle routes":"Preparing full canvas"):routingSource!==d?"Obstacle routes settle after the move":reader?"Drag background to pan | Scroll to zoom | Home restores authored view":desktopWorkspace?"F6 switches workspace areas | Shift+Enter adds a connected shape":"Double-click edits labels | Ctrl/Cmd C/V/D | Shift selects | Space/right-drag pans"}</div></div>{desktopWorkspace?<><div className="de-properties-divider" hidden={!inspectorVisible} role="separator" tabIndex={0}
  aria-label="Resize authoring panel" aria-orientation={bottomDock?'horizontal':'vertical'} aria-controls={scope+'-properties'}
  aria-valuemin={5} aria-valuemax={95}/><aside className="de-properties" id={scope+'-properties'} aria-label="Authoring panel" hidden={!inspectorVisible}>
  <div ref={propertiesPane} role="tabpanel" tabIndex={0} aria-labelledby={scope+'-tab-properties'}
   data-workspace-panel="properties" id={scope+'-pane-properties'} hidden={shownDock!=='properties'}
   onFocus={keepPropertyFocusVisible}>{properties}</div>
  <div role="tabpanel" tabIndex={0} aria-labelledby={scope+'-tab-layers'} id={scope+'-pane-layers'} hidden={shownDock!=='layers'}>
   <LayerPanel document={d} view={canvasLayers} selected={state.selection}
    active={activeLayer} setActive={setActiveLayer} change={store.changeLayer} select={selectLayerObjects} focus={reveal} connectionLabel={edge=>connectionDisplayLabel(edge,rules.index)} editable={editable} open={shownDock==='layers'}/>
  </div>
  {d.EditorParams.palette&&<div role="tabpanel" tabIndex={0} aria-labelledby={scope+'-tab-shapes'} id={scope+'-pane-shapes'} hidden={shownDock!=='shapes'}>
   <ShapePalette editable={editable&&!!insertionLayer} createNode={createNode} desktop template={d.metadata.template} recent={recentShapes}/>
   <button ref={componentTrigger} {...named("Components")} onClick={()=>componentDialog.current?.showModal()}>Components</button>
  </div>}
  <div role="tabpanel" tabIndex={0} aria-labelledby={scope+'-tab-find'} data-workspace-panel="find" id={scope+'-pane-find'} hidden={shownDock!=='find'}>
   {routeReport&&<RouteProblems key={routeReport.baseline.openVersion+':'+state.openVersion+':'+routeReport.count} report={routeReport} state={state} layers={canvasLayers} reveal={reveal} restore={restoreRoute} separate={separateReviewedCaption} recheck={checkRoutes} dismiss={()=>{setRouteReport(null);requestAnimationFrame(()=>desktopRoot?.querySelector('[data-workspace-panel="find"] input')?.focus());}}/>}
   <DiagramExplorer key={state.openVersion} doc={d} reveal={reveal} editObject={editable?editFoundObject:null} reader={reader} docked shown={shownDock==='find'} layers={canvasLayers} selection={state.selection} focusCanvas={()=>api._canvas?.focus()}/>
  </div>
  <div role="tabpanel" tabIndex={0} aria-labelledby={scope+'-tab-navigate'} data-workspace-panel="navigate"
   id={scope+'-pane-navigate'} hidden={shownDock!=='navigate'}>
   <NavigationPanel key={state.openVersion+':'+navScope} index={navIndex} projection={navProjection}
    active={!!navProjection} connection={navLink} change={changeNavigation} trace={edge=>changeNavigation(navScope,edge)}
    select={selectFromNavigation} edit={editable?editFoundObject:null} close={()=>stopNavigation()} fit={fitNavigation}/>
  </div>
 </aside></>:properties}</div>

 {(!desktopWorkspace||reader)&&<DiagramExplorer doc={d} reveal={reveal} reader={reader} layers={canvasLayers}/>}

 {hubNodes&&<div className="de-context" aria-label="Connection detail"><span>{focusConnections?edges.length+' of '+d.edges.length+' connections shown. Search includes all connections.':d.edges.length+' connections available to the canvas.'}</span><button aria-pressed={showAllConnections} onClick={()=>setShowAllConnections(value=>!value)}>{showAllConnections?'Focus high-degree connections':'Show all connections'}</button></div>}
 <div className="de-status" role="status" aria-live="polite">{state.status}<span>{d.nodes.length} nodes | {d.edges.length} connections | revision {state.revision}</span></div>

 {!reader&&<TemplatePicker scope={scope} dialog={templateDialog} openRevision={templateRevision}
  close={()=>templateTrigger.current?.focus()} apply={(name,revision,mode)=>{
   const {width,height}=flowStore.getState();
   const canvas=api._canvas;
   const controls=canvas.querySelector('.react-flow__controls');
   const controlsInset=controls?Math.ceil(controls.getBoundingClientRect().right-canvas.getBoundingClientRect().left)+8:16;
   loadTemplate(store,name,revision,{width,height,controlsInset},mode);
   templateDialog.current?.close();
   api._canvas.focus();
  }}/>}
 {desktopWorkspace&&editable&&canApplyPreset&&
  <QuickStyles theme={t} kind={styleKind} cancel={()=>setStyleDialog(null)} apply={style=>{
   const patch=styleKind==='edge'?{...style,stroke_end:null}:{...style,fill_end:null,fill_middle:null,
    fill_stops:[],pattern_path:'',fill_opacity:style.fill===null?0:1,border_style:'solid',
    border_width:1.5,stroke_end:null};
   applyAppearance(patch,'quick style');
   setStyleDialog(null);
  }}/>}
 {!reader&&<dialog ref={componentDialog} className="de-label-overlay de-component-dialog"
  aria-labelledby={scope+'-component-title'} onClose={()=>componentTrigger.current?.focus()}
  onKeyDown={event=>event.stopPropagation()}>
  <header><strong id={scope+'-component-title'}>Reusable components</strong>
   <button type="button" onClick={()=>componentDialog.current.close()}>Close</button></header>
  <div className="de-component-actions">
   <p>Save selected nodes and their internal connections as a named file, or insert a saved component.</p>
   <label className="de-component-name"><span>Component name</span><input value={componentName}
    maxLength={120} placeholder="e.g. Review and approval" onChange={event=>setComponentName(event.target.value)}/></label>
   <button disabled={componentSaving||!selectedNodes.length||!componentName.trim()} onClick={saveComponent}>Save selection as component</button>
   <button disabled={!editable} onClick={()=>chooseComponent()}>Insert component or SVG polygon</button>
   <ComponentLibrary editable={editable} insert={section=>run(()=>insertComponentSection(section))}/>
   <output>{state.status}</output>
  </div>
  <input ref={componentFile} type="file" accept=".json,.svg,application/json,image/svg+xml" aria-label="Insert component file" hidden onChange={insertComponent}/>
 </dialog>}
 {!reader&&<input ref={file} type="file" accept=".json,.mmd,.mermaid,.dot,.drawio,.xml,.vsdx,.bpmn,application/json"
  aria-label="Open diagram file" hidden onChange={async event=>{
   const input=event.currentTarget,f=input.files[0];
   if(!f)return;
   const ext=f.name.split('.').at(-1).toLowerCase();
   const format={mmd:'mermaid',mermaid:'mermaid',dot:'dot',drawio:'drawio',xml:'drawio',bpmn:'bpmn'}[ext];
   try{
    if(ext==='vsdx'){
     if(f.size>vsdxLimit)fail('VSDX input exceeds the 10 MB limit');
     const revision=store.getRevision(),bytes=new Uint8Array(await f.arrayBuffer());
     if(store.getRevision()!==revision||store.snapshot().mode==='reader')fail('Diagram changed while opening the Visio file; reopen and retry');
     const names=vsdxPageNames(bytes);
     if(names.length>1)setVisioDraft({bytes,names,revision,page:'',error:null});
     else await api.Import(bytes,'vsdx');
    }else if(format)await api.Import(await f.text(),format);
    else store.open(await f.text());
   }catch(error){store.say(error.message);}
   finally{input.value='';}
  }}/>}
 {!reader&&visioDraft&&<AuthoringDialog label="Choose Visio page" cancel={()=>setVisioDraft(null)} initialFocus="select">
  <header><strong>Choose Visio page</strong></header>
  <div className="de-authoring-fields"><label className="de-field"><span>Page</span>
   <select aria-label="Visio page" value={visioDraft.page} onChange={event=>setVisioDraft({...visioDraft,page:event.target.value,error:null})}>
    <option value="">Select a page</option>{visioDraft.names.map(name=><option key={name}>{name}</option>)}
   </select></label>
   {visioDraft.error&&<p role="alert">{visioDraft.error}</p>}
  </div>
  <footer><button onClick={()=>setVisioDraft(null)}>Cancel</button>
   <button className="de-primary" disabled={!visioDraft.page} onClick={async()=>{
    try{
     if(store.getRevision()!==visioDraft.revision)fail('Diagram changed while choosing a page; reopen the Visio file');
     await api.Import(visioDraft.bytes,'vsdx',true,visioDraft.page);
     setVisioDraft(null);
    }catch(error){setVisioDraft({...visioDraft,error:error.message});}
   }}>Open selected page</button></footer>
 </AuthoringDialog>}

 {!reader&&contextMenu&&<ContextActions at={contextMenu} items={contextItems} onClose={closeContext}/>}
 {!reader&&connecting&&<AuthoringDialog label="Create connection" cancel={closeConnection} initialFocus={'[aria-label="Connection source"]'}>
 <header><strong>Create a declared connection</strong></header><div className="de-authoring-fields">
 <ConnectionEndpoints nodes={connectionNodes} draft={connecting} onChange={changeConnection} targetRef={connectionTarget}/>
 <label className="de-field"><span>Label</span><input aria-label="Connection label" value={connecting.label} onChange={e=>changeConnection({label:e.target.value})}/></label><label className="de-field"><span>Routing</span><select aria-label="Connection routing" value={connecting.routing} onChange={e=>changeConnection({routing:e.target.value})}>{schema.params.EdgeParams.routing.choices.map(r=><option key={r}>{r}</option>)}</select></label><p>Named port types must match when both are declared. Stage each connection to apply a branch or join as one edit.</p>
  {originalConnections.length>0&&<label className="de-field"><span>{replacementLabel}<br/><small>{originalConnections.map(e=>(e.label?e.label+' / ':'')+typeof e.id+' '+String(e.id)).join(', ')}</small></span><input type="checkbox" aria-label={replacementLabel} checked={connecting.replace} onChange={e=>setConnecting({...connecting,replace:e.target.checked,error:null})}/></label>}
 {stagedConnections.length>0&&<ol aria-label="Staged connections">{stagedConnections.map((edge,index)=>{
  const from=d.nodes.find(n=>key(n.id)===key(edge.source)),to=d.nodes.find(n=>key(n.id)===key(edge.target));
  return <li key={key(edge.id)}><span>{from?.label||nodeIdentity(edge.source)} to {to?.label||nodeIdentity(edge.target)}{edge.label?' / '+edge.label:''}</span>{' '}
   <button type="button" aria-label={'Remove staged connection '+(index+1)} onClick={()=>setConnecting({...connecting,staged:stagedConnections.filter(e=>e!==edge),error:null})}>Remove</button></li>;
 })}</ol>}
 {stagedConnections.length>0&&connecting.draftChanged&&<p>Stage the current connection to include it.</p>}
 {connectionProblem&&<p role="alert">{connectionProblem}</p>}
 {connecting.error&&connecting.error!==connectionProblem&&<p role="alert">{connecting.error}</p>}
 </div><footer>
  <button onClick={closeConnection}>Cancel connection</button>
  <button disabled={!editable||!connectionDraftActive||!!connectionProblem} onClick={()=>finishConnections(true)}>Stage connection</button>
  <button disabled={!editable||!!staleConnection||(!stagedConnections.length&&!!connectionProblem)} className="de-primary" onClick={()=>finishConnections(false)}>
   {stagedConnections.length?'Create '+stagedConnections.length+' staged '+(stagedConnections.length===1?'connection':'connections'):'Create connection'}
  </button>
 </footer></AuthoringDialog>}

 {!reader&&reattachment&&<AuthoringDialog label={reattachmentTitle} className="de-reattach" cancel={closeReattachment}
  initialFocus={'[aria-label="Connection source"]'}>
  <header><strong>{reattachmentTitle}</strong></header>
  <div className="de-authoring-fields">
   <p><strong>{reattachment.edge.label||'Unlabeled connection'}</strong>{' / '}
    {typeof reattachment.edge.id} {String(reattachment.edge.id)}</p>
   {reattachment.review&&<p>{reattachment.review.note}</p>}
   <ConnectionEndpoints nodes={connectionNodes} draft={reattachment.draft} requireAttachment
    showPortSummaries={!reattachment.review} onChange={changeReattachment}/>
   {reattachment.review?<React.Fragment>
    <button type="button" onClick={reverseReviewEndpoints}>Reverse endpoints</button>
    <label className="de-field"><span>Direction</span>
     <select value={reattachment.draft.direction} onChange={event=>changeReattachment({direction:event.target.value})}>
      <option value="directed">Source to target</option>
      <option value="bidirectional">Both directions</option>
      <option value="undirected">Undirected</option>
     </select>
    </label>
    <label className="de-field"><span>Arrowhead</span>
     <select value={reattachment.draft.arrowhead} disabled={reattachment.draft.direction==='undirected'}
      onChange={event=>changeReattachment({arrowhead:event.target.value})}>
      <option value="triangle">Filled triangle</option>
      <option value="arrow">Open arrow</option>
      <option value="circle">Circle</option>
      <option value="none">No marker</option>
     </select>
    </label>
    <label className="de-field"><span>Connection caption</span>
     <textarea value={reattachment.draft.label} rows={2} onChange={event=>changeReattachment({label:event.target.value})}/>
    </label>
    <p>The connection keeps its style. Reversing its endpoints reverses the order of its route waypoints.</p>
   </React.Fragment>:<p>The connection keeps its label, appearance and waypoints.</p>}
   {(reattachmentProblem||reattachment.error)&&<p role="alert">{reattachmentProblem||reattachment.error}</p>}
  </div>
  <footer>
   <button onClick={closeReattachment}>{reattachment.review?'Cancel review':'Cancel reattachment'}</button>
   <button className="de-primary" disabled={!!reattachmentProblem||equalNative(reattachment.original,reattachment.draft)}
    onClick={finishReattachment}>{reattachment.review?'Apply correction and resolve note':'Apply attachments'}</button>
  </footer>
 </AuthoringDialog>}

 {!reader&&slidePreview&&<SlidePreview preview={slidePreview} stale={slideIsStale} configure={startSlidePreview}
  cancel={closeSlidePreview} apply={()=>run(()=>{
   if(slideIsStale||!slidePreview.next||!matchesEditSource(slidePreview,store.snapshot()))
    fail('Refresh the slide layout preview before applying');
   store.commit({...slidePreview.next,ViewportParams:store.get().ViewportParams},'slide layout');
   closeSlidePreview();
   requestAnimationFrame(()=>run(()=>fitContent()));
  })}/>}
 {!reader&&connectedDraft&&<AuthoringDialog label={firstShape?'Add first shape':'Add named connected shape'} cancel={closeNamedConnection}
  onKeyDown={event=>{
   if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!connectedDraftStale&&connectedDraft.label.trim()){
    event.preventDefault();commitNamedShape();
   }
  }}>
  <header><strong>{firstShape?'Add first shape':'Add named connected shape'}</strong><span>Ctrl/Cmd + Enter to add</span></header>
  <div className="de-authoring-fields">
   <label className="de-field"><span>Shape label</span><textarea aria-label={firstShape?'First shape label':'Connected shape label'} autoFocus
    value={connectedDraft.label} onChange={event=>setConnectedDraft({...connectedDraft,label:event.target.value})}/></label>
   {connectedDraftStale&&<p role="alert">Diagram or selection changed. Close this dialog and try again.</p>}
  </div>
  <footer>
   <button onClick={closeNamedConnection}>Cancel</button>
   <button className="de-primary" disabled={connectedDraftStale||!connectedDraft.label.trim()}
    onClick={commitNamedShape}>{firstShape?'Add shape':'Add shape and connection'}</button>
  </footer>
 </AuthoringDialog>}
 {!reader&&editing&&<AuthoringDialog label={editing.field?'Edit '+editing.field+' compartment':'Edit '+editing.kind+' label'} cancel={closeLabel} onKeyDown={labelKeyDown}><header><strong>{editing.field?'Edit '+editing.field+' compartment':'Edit '+editing.kind+' label'}</strong><span>Ctrl/Cmd + Enter to save</span></header><div className="de-authoring-fields"><textarea aria-label={editing.field?'Direct '+editing.field:'Direct label'} autoFocus value={editing.label} onChange={e=>setEditing({...editing,label:e.target.value})}/>{labelProblem&&<p role="alert">{labelProblem}</p>}</div><footer><button onClick={closeLabel}>{editing.field?'Cancel content':'Cancel label'}</button><button className="de-primary" disabled={!editable||!!labelProblem} onClick={saveLabel}>{editing.field?'Save content':'Save label'}</button></footer></AuthoringDialog>}

 {!reader&&preview!==null&&<AuthoringDialog className="de-code-dialog" label="Readable code" initialFocus="textarea" cancel={()=>setPreview(null)}><header><strong>Readable {format==='r'?'R':'Python'} / public constructors</strong><button onClick={()=>setPreview(null)}>Close code</button></header><textarea aria-label="Generated code" readOnly value={preview}/><footer><button onClick={()=>download('diagram.'+(format==='r'?'R':'py'),preview)}>Download code</button><button onClick={()=>run(()=>navigator.clipboard.writeText(preview))}>Copy code</button></footer></AuthoringDialog>}

 </div>;

}

// Generated standalone files decode bounded JSON before claiming their root.
const packedMounts=new WeakSet();
export async function mountPacked(root,payload,options){
 if(!(root instanceof HTMLElement)||root.childNodes.length||root.diagramEngine||packedMounts.has(root))
  fail('Mount requires an empty, unmounted HTMLElement');
 const limit=schema.limits.native_json_units,busy=root.getAttribute('aria-busy');
 packedMounts.add(root);
 root.setAttribute('aria-busy','true');
 const release=()=>{
  packedMounts.delete(root);
  if(busy===null)root.removeAttribute('aria-busy');
  else root.setAttribute('aria-busy',busy);
 };
 try{
  if(typeof DecompressionStream!=='function')fail('Open this packed standalone file in a browser with deflate support');
  if(payload.length>limit*4)fail('Native graph size limit');
  const binary=atob(payload);
  const compressed=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)compressed[i]=binary.charCodeAt(i);
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'));
  const reader=stream.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  const chunks=[];
  let length=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    const chunk=done?decoder.decode():decoder.decode(value,{stream:true});
    length+=chunk.length;
    if(length>limit)fail('Native graph size limit');
    chunks.push(chunk);
    if(done)break;
   }
  }catch(error){
   await reader.cancel().catch(()=>{});
   throw error;
  }finally{
   reader.releaseLock();
  }
  release();
  mount(root,chunks.join(''),options);
 }catch(error){
  release();
  if(!root.diagramEngine&&!root.childNodes.length){
   root.setAttribute('role','alert');
   root.textContent=error instanceof Error?error.message:String(error);
  }
 }
}

const destroyedOperation=()=>fail('Component was destroyed');
const destroyedNoop=()=>{};

function retireHandle(api){
 // Hosts can retain a handle after teardown. Drop every callback and object
 // that could otherwise retain the unmounted React tree or native graph.
 for(const name of Object.keys(api)){
  if(name==='engineId')continue;
  api[name]=name==='Destroy'?destroyedNoop:typeof api[name]==='function'?destroyedOperation:null;
 }
}

export function mount(root,documentValue,options={}){if(!options||typeof options!=="object"||Array.isArray(options)||Object.keys(options).some(k=>!["mode","desktopWorkspace"].includes(k)))fail("Mount options accept mode and desktopWorkspace");const {mode="author",desktopWorkspace=false}=options;if(!["author","reader"].includes(mode)||typeof desktopWorkspace!=="boolean")fail("Use author or reader mode, with an optional desktopWorkspace boolean");if(!(root instanceof HTMLElement)||root.childNodes.length||root.diagramEngine||packedMounts.has(root))fail('Mount requires an empty, unmounted HTMLElement');const attrs=[...root.attributes].map(a=>[a.name,a.value]),store=makeStore(root,documentValue,mode,desktopWorkspace),react=createRoot(root),scope=uuid('de');let destroyed=false;root.classList.add('diagramengine-component');

 const editable=()=>{if(store.snapshot().mode!=="author"||!store.get().EditorParams.editable)fail("Editing requires author mode and editable document");};

 const layoutJobs=new Set();
 const arrangingStatus='Arranging compound layout';
 const cancelLayout=()=>{
  if(!layoutJobs.size)return false;
  for(const job of layoutJobs)job.dispose();
  store.say('Compound layout cancelled');
  return true;
 };
 const layout=async(ids,fixed)=>{
  const document=store.get(),revision=store.getRevision();
  const pending=arrangeGraph(document,ids,fixed,()=>browserLayoutSolver(layoutJobs));
  if(layoutJobs.size)store.say(arrangingStatus);
  try{
   const next=await pending;
   editable();
   if(destroyed||store.getRevision()!==revision)fail('Stale layout result; inspect and retry');
   return store.commit(next,'layout');
  }finally{
   if(!destroyed&&!layoutJobs.size&&store.snapshot().status===arrangingStatus)store.say('Ready');
  }
 };

 const api={_draftSlideLayout:async (document,options)=>{
  editable();
  const layers=store.snapshot().layers;
  if(layers&&[...layers.nodes.values(),...layers.edges.values()].some(item=>!item.editable))
   fail('Show and unlock all layers before applying a slide layout');
  const pending=arrangeForSlide(document,()=>browserLayoutSolver(layoutJobs),options);
  if(layoutJobs.size)store.say(arrangingStatus);
  try{return await pending;}
  finally{if(!destroyed&&!layoutJobs.size&&store.snapshot().status===arrangingStatus)store.say('Ready');}
 },MoveSection:(ids,parent,x=null,y=null,expectedRevision=null)=>{
  editable();
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; select the section again');
  let result;
  flushSync(()=>{result=store.commit(moveSection(store.get(),ids,parent,x,y),'move section');});
  return result;
 },MoveStep:(nodeId,connection,expectedRevision=null,makeRoom=false,compactOrigin=false)=>{
  editable();
  if(!store.get().InteractionParams.connectable)fail('Connection editing is disabled');
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; select the step again');
  let result;
  flushSync(()=>{result=store.commit(moveStep(store.get(),nodeId,connection,makeRoom,compactOrigin),'move process step');});
  return result;
 },LoadTemplate:(name,expectedRevision=null)=>loadTemplate(store,name,expectedRevision),ReorderStep:(nodeId,direction,expectedRevision=null)=>{
  editable();
  if(!store.get().InteractionParams.connectable)fail('Connection editing is disabled');
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  let result;
  flushSync(()=>{result=store.commit(reorderStep(store.get(),nodeId,direction),'reorder process step');});
  return result;
 },ReplaceShape:(nodeId,shape,expectedRevision=null)=>{
  editable();
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  let result;
  flushSync(()=>{result=store.commit(replaceShape(store.get(),nodeId,shape),'change shape');});
  return result;
 },RemoveStep:(nodeId,expectedRevision=null,compact=false)=>{
  editable();
  if(!store.get().InteractionParams.connectable)fail('Connection editing is disabled');
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  let result;
  flushSync(()=>{result=store.commit(removeStep(store.get(),nodeId,compact),compact?'remove step and compact lane':'remove step and reconnect');});
  return result;
 },InsertStep:(connection,step,nextId,inputPort=null,outputPort=null,expectedRevision=null,makeRoom=false)=>{
  editable();
  if(!store.get().InteractionParams.connectable)fail('Connection editing is disabled');
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  let result;
  flushSync(()=>{result=store.commit(insertStep(store.get(),connection,step,nextId,inputPort,outputPort,makeRoom),
   makeRoom?'insert step and make room':'insert step');});
  return result;
 },Mode:value=>{let result;flushSync(()=>{result=store.mode(value);});return result;},engineId:scope,flow:null,ValidateBpmn:()=>validateBpmn(store.get()),TraceBpmn:({start=null,decisions=[],task_times=[],max_events=2000}={})=>traceBpmn(store.get(),start,decisions,task_times,max_events),Inspect:()=>({...store.inspect(),engineId:scope}),Routing:()=>canonicalRoutes(store.get()),ProjectScene:(parts,projection,expectedRevision=null,routes=null)=>{editable();if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');let result;flushSync(()=>{result=store.commit(projectScene({parts,camera:projection,document:store.get(),routes}),'project scene');});return result;},Update:(patch,expectedRevision=null)=>{if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');let result;flushSync(()=>{result=store.commit(update(store.get(),patch),'update',store.get(),true,false);});return result;},RenamePort:(node,from,to,expectedRevision=null)=>{
  editable();
  if(expectedRevision!==null&&expectedRevision!==store.getRevision())fail('Stale revision; inspect before editing');
  let result;
  flushSync(()=>{result=store.commit(renamePort(store.get(),node,from,to),'rename port');});
  return result;
 },Rename:(target,value,kind='node')=>{editable();let result;flushSync(()=>{result=store.commit(rename(store.get(),target,value,kind),'rename');});return result;},Import:async(text,format,preserve=true,page=null)=>{editable();if(typeof preserve!=='boolean')fail('preserve must be boolean');if(page!==null&&format!=='vsdx')fail('page applies only to VSDX import');const revision=store.getRevision(),next=format==='vsdx'?importVsdx(text,page):await importInterchange(text,format,preserve);editable();if(destroyed||store.getRevision()!==revision)fail('Stale import result; inspect and retry');let result;flushSync(()=>{result=store.open(next);});return result;},Open:value=>{let result;flushSync(()=>{result=store.open(value);});return result;},Select:(nodes=[],edges=[])=>{for(const id of nodes)if(!store.get().nodes.some(n=>key(n.id)===key(id)))fail('Unknown selected node');for(const id of edges)if(!store.get().edges.some(n=>key(n.id)===key(id)))fail('Unknown selected edge');flushSync(()=>store.select(nodes,edges));},_layoutRunning:()=>layoutJobs.size>0,CancelLayout:cancelLayout,Layout:(ids=null,fixed=[])=>{editable();if(layoutJobs.size)fail('A compound layout is already running for this diagram');if(!store.get().LayoutParams.algorithm.startsWith('elk-')){
 const next=arrange(store.get(),ids,fixed);
 const wrap=desktopWorkspace&&root.hasAttribute('data-studio-preview')&&ids===null&&!fixed.length&&store.snapshot().selection.nodes.length!==next.nodes.length;
 return store.commit(wrap?readingLayout(next,api._canvas.clientWidth,api._canvas.clientHeight):next,'layout');
}return layout(ids,fixed);},FitLabels:(ids=null)=>{editable();return store.commit(fitLabels(store.get(),ids),'fit labels');},FitContainers:(ids=null)=>{editable();return store.commit(fitContainers(store.get(),ids),'fit containers');},Copy:(ids=store.snapshot().selection.nodes)=>{const fragment=copyFragment(store.get(),ids);api._clipboard=clone(fragment);return fragment;},Paste:(fragment=null,point=null)=>{editable();const value=fragment||api._clipboard;if(!value)fail('Copy nodes before pasting');const pasted=pasteFragment(store.get(),value,point);const result=store.commit(pasted.document,'paste');store.select(pasted.ids);return result;},Group:(ids,id,label)=>{editable();return store.commit(group(store.get(),ids,id,label),'group');},Ungroup:ids=>{editable();return store.commit(ungroup(store.get(),ids),'ungroup');},Align:(ids,mode)=>{editable();return store.commit(align(store.get(),ids,mode),'align');},Undo:()=>{editable();return store.history('undo');},Redo:()=>{editable();return store.history('redo');},Save:()=>clone(store.get()),Code:(language='python',mode='concise')=>code(store.get(),language,mode),Destroy:()=>{if(destroyed)return;for(const job of [...layoutJobs])job.dispose();const state={id:store.get().id,revision:store.getRevision()};react.unmount();store.destroy();retireHandle(api);root.replaceChildren();delete root.diagramEngine;for(const a of [...root.attributes])root.removeAttribute(a.name);for(const [k,v]of attrs)root.setAttribute(k,v);destroyed=true;root.dispatchEvent(new CustomEvent('diagramengine:destroy',{detail:state,bubbles:true}));}};

 api._openPage=value=>flushSync(()=>store.open(value,true));
 api._setPageTitle=title=>flushSync(()=>store.pageTitle(title));
 attachMotionHost(api,{read:()=>store.get(),revision:()=>store.getRevision(),edit:editable,copy:clone,fail,
  commit:document=>{let result;flushSync(()=>{result=store.commit(document,'edit motion timeline');});return result;}});
 api.Operator=createOperator(store,{engineId:scope,desktopWorkspace,
  commit:document=>{let result;flushSync(()=>{result=store.commit(document,'operator plan');});return result;},
  history:direction=>flushSync(()=>store.history(direction)),
  exportContent:format=>desktopWorkspace&&format==='svg'?desktopPublicationSvg(store.get()):api.Export(format)
 });
 if(desktopWorkspace)api._refreshReconstruction=(before,after)=>{
  let result;
  flushSync(()=>{result=store.refreshReconstruction(before,after);});
  return result;
 };
 if(desktopWorkspace)api._resolveReconstructionNote=(kind,id,documentId,note,label)=>{
  editable();
  const doc=store.get();
  const collection=kind==='node'?doc.nodes:kind==='edge'?doc.edges:[];
  const object=collection.find(item=>item.id===id);
  if(doc.id!==documentId)
   fail('This reconstruction note changed. Reopen the review and try again.');
  const metadata=reviewedReconstructionMetadata(object,note,label===undefined?'accepted':'label');
  const patch={target:id,kind,metadata,...(label===undefined?{}:{label})};
  flushSync(()=>store.commit(update(doc,patch),label===undefined?'resolve reconstruction note':'correct reconstruction label'));
 };
 root.diagramEngine=api;flushSync(()=>react.render(<ReactFlowProvider><App store={store} api={api} scope={scope} desktopWorkspace={desktopWorkspace} desktopRoot={desktopWorkspace?root:null}/></ReactFlowProvider>));return api;

}


// Pages contain ordinary native diagrams. Keep a single editor mounted and
// capture its current value when switching pages or saving the document.
export function mountDocument(root,payload,{mode='author',review=null}={}){
 const read=value=>{
  const d=typeof value==='string'?parseData(value):value;
  const keys=['format','version','title','pages'];
  if(!d||typeof d!=='object'||Object.keys(d).length!==keys.length||
     keys.some(k=>!Object.hasOwn(d,k))||d.format!=='DiagramEngineDocument'||d.version!==1||
     typeof d.title!=='string'||!d.title.trim()||!Array.isArray(d.pages)||!d.pages.length)
   fail('Invalid DiagramEngine document');
  const pages=d.pages.map(page=>validate(clone(page)));
  if(new Set(pages.map(p=>key(p.id))).size!==pages.length)fail('Document page identities must be distinct');
  return {...d,pages};
 };
 if(!(root instanceof HTMLElement)||root.childNodes.length||!['author','reader'].includes(mode))
  fail('Document mount requires an empty HTMLElement and author or reader mode');
 let book=read(payload),index=0,editor,opening=0,destroyed=false;
 const publication=mode==='reader'?publicationReader(book.pages):null;
 const sections=new Map();
 if(mode==='reader'&&!publication){
  const overview=book.pages[0],links=overview.metadata.publicationDetails;
  if(Array.isArray(links)&&links.length<=8){
   const byNode=new Map(overview.nodes.map(node=>[node.id,node]));
   const byPage=new Map(book.pages.slice(1,-1).map((page,i)=>[page.id,i+1]));
   for(const link of links){
    if(!byNode.has(link?.node)||!byPage.has(link?.page)||sections.has(link.node)){
     sections.clear();
     break;
    }
    sections.set(link.node,byPage.get(link.page));
   }
  }
 }
 const make=(tag,text)=>{const node=root.ownerDocument.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const bar=make('nav'),heading=make('strong'),field=make('label','Page '),pages=make('select'),status=make('span'),canvas=make('div');
 const downloads=publication?make('details'):null,exports=downloads?make('div'):bar;
 let compact=null,measureToolbar,syncToolbar;
 canvas.setAttribute('data-de-page','');
 bar.className='de-document-toolbar';
 bar.setAttribute('aria-label','Diagram document');
 status.setAttribute('role','status');
 field.append(pages);
 bar.append(heading,field);
 const controls=new Map(),undo=[],redo=[];
 const location=id=>book.pages.findIndex(p=>key(p.id)===key(id));
 const capture=()=>{
  const page=editor.Save();
  if(book.pages.some((other,i)=>i!==index&&key(other.id)===key(page.id)))
   fail('This page identity is already used. Change it in Diagram properties before leaving the page.');
  book.pages[index]=page;
 };
 let detailPage=null,sectionLink=null,returnTo=0,navigation=0,automaticFit=null;
 const publicationUi=publication?publicationPanel(publication,book.pages,make,
  (destination,selection)=>run(()=>navigatePublication(destination,selection))):null;
 const detailIndices=new Set(sections.values());
 const refresh=()=>{
  heading.textContent=book.title;
  pages.replaceChildren(...book.pages.map((page,i)=>make('option',(i+1)+'. '+page.title)));
  pages.selectedIndex=index;
  if(sections.size){
   detailPage=null;
   controls.get('Open selected section').hidden=index!==0;
   controls.get('Open selected section').disabled=true;
   controls.get('Back to overview').hidden=!detailIndices.has(index);
  }
  if(publication){
   sectionLink=null;
   const open=controls.get('Open selected section');
   open.hidden=!publication.views.get(index)?.links.size;
   open.disabled=true;
   const back=controls.get('Back to parent');
   back.hidden=index===0;
   back.textContent=index===publication.source?'Back to previous view':'Back to parent';
   controls.get('Open original graph').hidden=index===publication.source;
   publicationUi.describePath(index,returnTo);
   publicationUi.inspect();
  }
  if(mode==='author'){
   controls.get('Move page earlier').disabled=index===0;
   controls.get('Move page later').disabled=index===book.pages.length-1;
   controls.get('Delete page').disabled=book.pages.length===1;
   controls.get('Undo page action').disabled=!undo.length;
   controls.get('Redo page action').disabled=!redo.length;
  }
 };
 const openPage=i=>{if(key(editor.Save().id)!==key(book.pages[i].id))editor._openPage(book.pages[i]);index=i;refresh();};
 const transact=(label,forward,backward)=>{
  capture();
  forward();
  undo.push({label,forward,backward});
  if(undo.length>64)undo.shift();
  redo.length=0;
  refresh();
  status.textContent=label;
 };
 const history=(from,to,reverse)=>{
  const action=from.at(-1);
  if(!action)return;
  capture();
  (reverse?action.backward:action.forward)();
  from.pop();to.push(action);
  refresh();
  status.textContent=(reverse?'Undid: ':'Redid: ')+action.label;
  if(root.ownerDocument.activeElement?.disabled)pages.focus();
 };
 const insert=page=>{
  const previous=book.pages[index].id,position=index+1;
  transact('Insert page',()=>{
   book.pages.splice(position,0,page);
   openPage(position);
  },()=>{
   page=book.pages.splice(location(page.id),1)[0];
   openPage(location(previous));
  });
 };
 const move=delta=>{
  const id=editor.Save().id;
  const swap=step=>{
   const origin=location(id),destination=origin+step;
   const active=book.pages[index].id;
   [book.pages[origin],book.pages[destination]]=[book.pages[destination],book.pages[origin]];
   index=location(active);
  };
  transact('Reorder page',()=>swap(delta),()=>swap(-delta));
 };
 const run=fn=>{
  status.classList.remove('de-publication-announcement');
  try{status.textContent='';fn();}catch(error){status.textContent=error.message;pages.selectedIndex=index;}
 };
 const button=(label,action,container=bar)=>{
  const el=make('button',label);
  el.type='button';
  el.addEventListener('click',()=>run(action));
  controls.set(label,el);
  container.append(el);
 };
 const revealPublicationTarget=fit=>{
  if(!compact||fit.nodes===null)return;
  const surface=editor._canvas,active=root.ownerDocument.activeElement;
  // Leave focus and document scroll alone if the reader has moved back to a control.
  if(!surface||(active!==surface&&active!==pages))return;
  const selected=editor.Inspect().selection;
  if(!equalNative(selected.nodes,fit.nodes)||!equalNative(selected.edges,fit.edges))return;
  const edge=fit.edges[0],kind=edge===undefined?'node':'edge',id=key(edge??fit.nodes[0]);
  const object=surface.querySelector('.react-flow__'+kind+'[data-id="'+id+'"]');
  const label=edge===undefined?null:surface.querySelector('[data-edge-caption="'+id+'"]');
  const target=label||object,box=target?.getBoundingClientRect(),bounds=surface.getBoundingClientRect();
  // Scroll only to rendered geometry inside the fitted canvas. An oversized
  // selection can still be explored from the canvas without moving its camera.
  const within=box?.width&&box.height&&box.top>=bounds.top&&box.bottom<=bounds.bottom&&
   box.left>=bounds.left&&box.right<=bounds.right;
  (within?target:surface).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  surface.focus({preventScroll:true});
 };
 const fitPublication=(request,nodes=null,edges=[])=>{
  const fit={request,nodes,edges,width:root.clientWidth,viewport:editor.flow?.getViewport(),pending:true};
  automaticFit=fit;
  editor.Fit(nodes,edges).then(applied=>{
   if(destroyed||request!==navigation||automaticFit!==fit)return;
   fit.pending=false;
   if(applied)fit.viewport=editor.flow.getViewport();
   if(refitPublicationWidth())return;
   if(applied)revealPublicationTarget(fit);
   else automaticFit=null;
  }).catch(error=>{
   if(destroyed||request!==navigation||automaticFit!==fit)return;
   automaticFit=null;
   status.classList.remove('de-publication-announcement');
   status.textContent=error.message;
  });
 };
 function refitPublicationWidth(){
  const fit=automaticFit,width=root.clientWidth;
  if(!fit||fit.pending||!width||width===fit.width)return false;
  const viewport=editor.flow?.getViewport();
  const sameView=fit.viewport&&viewport&&['x','y','zoom'].every(field=>viewport[field]===fit.viewport[field]);
  const selection=fit.nodes===null?null:editor.Inspect().selection;
  // A pending fit can be cancelled by a later size change. Reapply only
  // the current navigation fit, leaving a reader's own camera untouched.
  if(!sameView||(selection&&(!equalNative(selection.nodes,fit.nodes)||!equalNative(selection.edges,fit.edges)))){
   automaticFit=null;
   return false;
  }
  fitPublication(fit.request,fit.nodes,fit.edges);
  return true;
 }
 function navigatePublication(destination,selection=null){
  const request=++navigation;
  capture();
  if(destination===publication.source&&index!==destination)returnTo=index;
  openPage(destination);
  syncToolbar?.();
  publicationUi.closeFinder();
  const nodes=selection?.kind==='node'?[selection.id]:[],edges=selection?.kind==='edge'?[selection.id]:[];
  if(selection){editor.Select(nodes,edges);publicationUi.inspect(nodes,edges,!compact);}
  else editor.Select();
  if(selection&&compact&&editor._canvas)editor._canvas.focus({preventScroll:true});
  else pages.focus();
  status.classList.add('de-publication-announcement');
  const selected=selection&&(selection.kind==='node'?publication.components:publication.relationships).get(key(selection.id));
  status.textContent='Opened '+book.pages[index].title+(selected?' / Selected '+selected.label:'');
  fitPublication(request,selection?nodes:null,edges);
 }
 pages.addEventListener('change',()=>run(()=>{
  const destination=pages.selectedIndex;
  if(publication)navigatePublication(destination);
  else{capture();openPage(destination);}
 }));
 if(publication){
  button('Open selected section',()=>{
   if(sectionLink)navigatePublication(sectionLink.page,sectionLink.target===undefined?null:{kind:'node',id:sectionLink.target});
  });
  button('Back to parent',()=>navigatePublication(index===publication.source?returnTo:publication.views.get(index).parent));
  button('Open original graph',()=>navigatePublication(publication.source));
  canvas.addEventListener('diagramengine:selection',event=>{
   if(event.target!==canvas||key(event.detail.id)!==key(book.pages[index].id))return;
   const {nodes,edges}=event.detail;
   sectionLink=nodes.length===1&&!edges.length?publication.views.get(index)?.links.get(key(nodes[0])):null;
   controls.get('Open selected section').disabled=!sectionLink;
   publicationUi.inspect(nodes,edges);
  });
 }
 if(sections.size){
  const navigate=destination=>{
   capture();openPage(destination);
   pages.focus();
   status.textContent='Opened '+book.pages[index].title;
   editor.Fit().catch(error=>{if(!destroyed&&index===destination)status.textContent=error.message;});
  };
  button('Open selected section',()=>{if(detailPage!==null)navigate(detailPage);});
  button('Back to overview',()=>navigate(0));
  canvas.addEventListener('diagramengine:selection',event=>{
   if(index!==0||event.target!==canvas||event.detail.id!==book.pages[0].id)return;
   const {nodes,edges}=event.detail;
   detailPage=nodes.length===1&&!edges.length?sections.get(nodes[0])??null:null;
   controls.get('Open selected section').disabled=detailPage===null;
  });
 }
 if(mode==='author'){
  button('Add page',()=>{
   capture();
   const current=book.pages[index],viewport=defaults('ViewportParams');
   viewport.zoom=Math.min(current.InteractionParams.max_zoom,Math.max(current.InteractionParams.min_zoom,viewport.zoom));
   insert({...current,id:uuid('page'),title:'Untitled page',
    nodes:[],edges:[],metadata:{},ViewportParams:viewport});
  });
  const confirm=make('dialog'),form=make('form'),prompt=make('label'),name=make('input');
  const cancel=make('button','Cancel'),apply=make('button');
  let action;
  const ask=(label,value,accept)=>{
   confirm.setAttribute('aria-label',label);
   prompt.firstChild.textContent=label;
   name.hidden=value===undefined;
   name.required=!name.hidden;
   name.value=value??'';
   apply.textContent=value===undefined?'Delete page':'Save name';
   action=accept;
   confirm.showModal();
   (name.hidden?cancel:name).focus();
  };
  prompt.append(make('span'),name);
  cancel.type='button';
  cancel.addEventListener('click',()=>confirm.close());
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(name.required&&!name.value.trim()){name.setCustomValidity('Enter a nonblank page name');name.reportValidity();return;}
   confirm.close();
   run(()=>action(name.value.trim()));
  });
  name.addEventListener('input',()=>name.setCustomValidity(''));
  confirm.addEventListener('close',()=>name.setCustomValidity(''));
  form.append(prompt,cancel,apply);
  confirm.addEventListener('keydown',event=>{
   if(event.key!=='Tab')return;
   const first=name.hidden?cancel:name;
   if(event.shiftKey?root.ownerDocument.activeElement===first:root.ownerDocument.activeElement===apply){
    event.preventDefault();
    (event.shiftKey?apply:first).focus();
   }
  });
  confirm.append(form);
  bar.append(confirm);
  button('Rename page',()=>ask('Page name',editor.Save().title,title=>{
   const page=editor.Save();
   if(page.title===title)return;
   const setName=value=>{
    const at=location(page.id);
    book.pages[at]={...book.pages[at],title:value};
    if(at===index)editor._setPageTitle(value);
   };
   transact('Rename page',()=>setName(title),()=>setName(page.title));
  }));
  button('Duplicate page',()=>{
   capture();
   const page=clone(book.pages[index]);
   insert({...page,id:uuid('page'),title:page.title+' copy'});
  });
  button('Move page earlier',()=>move(-1));
  button('Move page later',()=>move(1));
  button('Delete page',()=>ask('Delete this page from the document?',undefined,()=>{
   const position=index;
   let removed;
   transact('Delete page',()=>{
    const active=book.pages[index].id;
    removed=book.pages.splice(position,1)[0];
    if(key(active)===key(removed.id))openPage(Math.min(position,book.pages.length-1));
    else index=location(active);
   },()=>{
    book.pages.splice(position,0,removed);
    openPage(position);
   });
  }));
  button('Undo page action',()=>history(undo,redo,true));
  button('Redo page action',()=>history(redo,undo,false));
  const input=make('input');
  input.type='file';
  input.accept='.json,application/json';
  input.hidden=true;
  input.setAttribute('aria-label','Open document file');
  input.addEventListener('change',async()=>{
   try{
    const file=input.files[0];if(!file)return;
    const request=++opening,current=book,page=index,revision=editor.Inspect().revision;
    const next=read(await file.text());
    if(destroyed||request!==opening)return;
    if(current!==book||page!==index||revision!==editor.Inspect().revision)
     fail('The document changed while opening. Choose the file again.');
    editor._openPage(next.pages[0]);book=next;index=0;undo.length=0;redo.length=0;refresh();status.textContent='Document opened';
   }catch(error){status.textContent=error.message;}
   finally{input.value='';}
  });
  button('Open document',()=>input.click());
  bar.append(input);
 }
 const save=()=>{capture();return clone(book);};
 if(downloads){
  const summary=make('summary','Export and print');
  downloads.className='de-publication-downloads';
  downloads.append(summary,exports);
  bar.append(downloads);
  syncToolbar=()=>{
   const narrow=root.clientWidth<620;
   if(narrow===compact)return;
   compact=narrow;
   bar.toggleAttribute('data-compact',compact);
   if(compact)publicationUi.compactInspection();
   if(compact&&exports.contains(root.ownerDocument.activeElement))summary.focus();
   else if(!compact&&summary===root.ownerDocument.activeElement)pages.focus();
   downloads.open=!compact;
  };
  syncToolbar();
  measureToolbar=new ResizeObserver(()=>{
   syncToolbar();
   refitPublicationWidth();
  });
  measureToolbar.observe(root);
 }
 button('Save document',()=>download('diagram-document.json',stringifyData(save(),2),'application/json'),exports);
 button('Print document',()=>{capture();printPreview(book);},exports);
 if(publication)button('Download page SVG',()=>{
  capture();
  download('page-'+String(index+1).padStart(4,'0')+'.svg',svg(book.pages[index]),'image/svg+xml');
 },exports);
 bar.append(status);
 root.append(bar);
 const reviewPanel=publicationReview(review,publication,book.pages,make,
  (destination,selection)=>run(()=>navigatePublication(destination,selection)),download);
 if(reviewPanel)root.append(reviewPanel);
 if(publicationUi)root.append(publicationUi.panel);
 root.append(canvas);
 try{
  editor=mount(canvas,book.pages[0],{mode});
  refresh();
  if(publication&&equalNative(book.pages[0].ViewportParams,defaults('ViewportParams'))){
   const fitOverview=()=>{
    delete editor._afterFlowInit;
    if(!destroyed&&navigation===0)fitPublication(navigation);
   };
   if(editor.flow)fitOverview();
   else editor._afterFlowInit=fitOverview;
  }
 }
 catch(error){measureToolbar?.disconnect();root.replaceChildren();throw error;}
 return {Save:save,Destroy:()=>{if(destroyed)return;destroyed=true;measureToolbar?.disconnect();editor.Destroy();bar.remove();reviewPanel?.remove();publicationUi?.panel.remove();canvas.remove();}};
}
