import ELK from 'elkjs/lib/elk.bundled.js';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {isometricBlock,radialInstrument,signalBundle} from './composition';
import {projectScene} from './projection';
import {makeTemplate} from './templates';
import {arrangeGraph} from './layout';
import {arrangeForSlide} from './slide-layout';
import {insertStep,moveSection,moveStep,removeStep,reorderStep,replaceShape,resizeNode} from './process-edit';
import {importInterchange,exportInterchange} from './interchange';
import {importVsdx,vsdxLimit} from './vsdx';
import {validateBpmn} from './bpmn';
import {traceBpmn} from './bpmn-trace';
import {compareRevisions,reconcileRevisions} from './revisions';
import {analyzeDependencies,dependencyView} from './dependencies';
import {renamePort} from './port-edit';
import {composePublication,composeSourceArchitecture,composeSourcePublication,finalizePublicationReview,recomposeDependencyPages,refineSourceDeliveryPage,refreshPublication,verifyPublicationReview} from './publication';
import {buildSourceIndex,decomposeSource,sourceDeliveryPlans,sourceRedesignPlans} from './source-hierarchy';
import {sourceWorkspace} from './source-workspace';
import {compileMotion,replaceMotion,sampleMotion} from './motion';
import {reviewRoutes,separateEditableCaptions} from './route-review';
import {separateChannels} from './channel-refinement';
import {assertLayerEdit} from './desktop-layers';
import {align,copyFragment,fail,fitContainers,fitLabels,group,pasteFragment,stringifyData,ungroup,validate,parseData} from './model';
import {compileScene3D} from './scene3d/compile.js';
import {codeScene3D} from './scene3d/code.js';
import {exportScene3DSheets} from './scene3d/sheets.js';
import {validate as validateScene} from './scene3d/validate.js';
import {importScene3DMesh} from './scene3d/import.js';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
try{const request=parseData(readFileSync(0,'utf8'));let value;
 if(request.operation==='arrange'){
  const radial=request.document?.LayoutParams?.algorithm==='elk-radial';
  if(request.geometry_only===true&&!radial)fail('Geometry-only layout requires elk-radial');
  const document=radial?request.document:validate(request.document);
  const prepared=request.fit_labels?.length?fitLabels(document,request.fit_labels,{expandContainers:false}):document;
  const result=await arrangeGraph(prepared,request.ids??null,request.fixed??[],()=>new ELK());
  value=request.geometry_only===true?result.nodes.map(({NodeParams:{x,y}})=>[x,y]):result;
 }
 else if(request.operation==='arrangeForFrame')value=await arrangeForSlide(validate(request.document),()=>new ELK(),request.frame);
 else if(request.operation==='fitLabels')value=fitLabels(request.document,request.ids??null);
 else if(request.operation==='fitContainers'){
  const document=validate(request.document),ids=request.ids??null;
  if(!document.EditorParams.editable)fail('Editor is read-only');
  if(ids!==null&&(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'&&!Number.isSafeInteger(id))))
   fail('ids must be a sequence of typed group identities');
  value=fitContainers(document,ids);
  assertLayerEdit(document,value);
 }
 else if(request.operation==='group'||request.operation==='ungroup'){
  const document=validate(request.document),ids=request.ids;
  if(!document.EditorParams.editable)fail('Editor is read-only');
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'&&!Number.isSafeInteger(id)))
   fail('Choose an explicit sequence of typed node identities');
  value=request.operation==='group'?group(document,ids,request.id,request.label):ungroup(document,ids);
  assertLayerEdit(document,value);
 }
 else if(request.operation==='align')value=align(validate(request.document),request.ids,request.mode);
 else if(request.operation==='insertStep')value=insertStep(request.document,request.connection,request.step,request.next_id,request.input_port,request.output_port,request.make_room);
 else if(request.operation==='resizeNode')value=resizeNode(request.document,request.node_id,request.width,request.height,request.make_room,request.fixed);
 else if(request.operation==='replaceShape')value=replaceShape(request.document,request.node_id,request.shape);
 else if(request.operation==='copySection')value=copyFragment(validate(request.document),request.ids,request.title);
 else if(request.operation==='pasteSection'){
  const {x=null,y=null}=request;
  if((x!==null||y!==null)&&(!Number.isFinite(x)||!Number.isFinite(y)))fail('Supply two finite section coordinates');
  value=pasteFragment(validate(request.document),request.section,x===null?null:{x,y}).document;
 }
 else if(request.operation==='radialInstrument')value=radialInstrument(request);
 else if(request.operation==='isometricBlock')value=isometricBlock(request);
 else if(request.operation==='signalBundle')value=signalBundle(request);
 else if(request.operation==='projectScene')value=projectScene(request);
 else if(request.operation==='template')value=makeTemplate(request.name,request.title,request.appearance,request.id);
 else if(request.operation==='moveSection')value=moveSection(request.document,request.ids,request.parent,request.x,request.y);
 else if(request.operation==='moveStep')value=moveStep(request.document,request.node_id,request.connection,request.make_room,request.compact_origin);
 else if(request.operation==='reorderStep')value=reorderStep(request.document,request.node_id,request.direction);
 else if(request.operation==='removeStep')value=removeStep(request.document,request.node_id,request.compact);
 else if(request.operation==='import'&&request.format==='vsdx'){
  if(typeof request.text!=='string'||request.text.length>Math.ceil(vsdxLimit/3)*4)throw Error('VSDX input exceeds the 10 MB limit');
  value=importVsdx(Uint8Array.from(atob(request.text),c=>c.charCodeAt(0)),request.page??null);
 }
 else if(request.operation==='import')value=await importInterchange(request.text,request.format,request.preserve??true,
  (bytes,limit)=>new TextDecoder('utf-8',{fatal:true}).decode(inflateRawSync(bytes,{maxOutputLength:limit})));
 else if(request.operation==='compareRevisions'){
  if(request.protectLayers===true){
   const before=validate(request.before),after=validate(request.after);
   if(!before.EditorParams.editable)fail('Editor is read-only');
   assertLayerEdit(before,after);
  }
  value=compareRevisions(request.before,request.after);
 }
 else if(request.operation==='reconcileRevisions')value=reconcileRevisions(request.base,request.reviewed,request.incoming,request.decisions);
 else if(request.operation==='traceBpmn')value=traceBpmn(request.document,request.start,request.decisions,request.task_times,request.max_events,request.include_path);
 else if(request.operation==='validateBpmn')value=validateBpmn(request.document);
 else if(request.operation==='composePublication')value=composePublication(request.document,request.frame);
 else if(request.operation==='sourceIndex')value=buildSourceIndex(request.document);
 else if(request.operation==='decomposeSource')value=decomposeSource(request.document,request.options);
 else if(request.operation==='sourceWorkspace')value=sourceWorkspace(request.document,request.plan,request.component);
 else if(request.operation==='withMotion')value=replaceMotion(validate(request.document),request.timeline);
 else if(request.operation==='evaluateMotion'){
  const document=validate(request.document);
  value=sampleMotion(compileMotion(document),request.time,request.parameters,request.signals);
 }
 else if(request.operation==='composeSourcePublication')value=composeSourcePublication(request.document,request.plan,request.frame,request.previous,request.workspaces);
 else if(request.operation==='composeSourceArchitecture')value=composeSourceArchitecture(request.document,request.plan,request.frame,request.previous,request.architecture);
 else if(request.operation==='recomposeDependencyPages')value=recomposeDependencyPages(request.publication,request.ids,request.variant);
 else if(request.operation==='sourceDeliveryPlans')value=sourceDeliveryPlans(request.document);
 else if(request.operation==='sourceRedesignPlans')value=sourceRedesignPlans(request.document,request.options);
 else if(request.operation==='refineSourceDeliveryPage')value=refineSourceDeliveryPage(request.page,request.frame,request);
 else if(request.operation==='refreshPublication')value=refreshPublication(request.previous,request.incoming,request.reviewed,request.frame,request.decisions);
 else if(request.operation==='verifyPublicationReview')value=verifyPublicationReview(request.previous,request.proposal);
 else if(request.operation==='finalizePublicationReview')value=finalizePublicationReview(request.previous,request.proposal,request.selected);
 else if(request.operation==='renamePort')value=renamePort(request.document,request.node_id,request.port_id,request.new_id);
 else if(request.operation==='analyzeDependencies')value=analyzeDependencies(request.document,request.edges,request.targets,request.prerequisite_end,request.structure);
 else if(request.operation==='dependencyView')value=dependencyView(request.document,request.edges,request.targets,request.id,request.title,request.direction,request.prerequisite_end);
 else if(request.operation==='reviewRoutes')value=reviewRoutes(validate(request.document),request.measurements);
 else if(request.operation==='separateCaptions')value=separateEditableCaptions(validate(request.document),request.ids,{
  attachToRoute:request.attach_to_route,measurements:request.measurements,viewBox:request.view_box});
 else if(request.operation==='separateChannels')value=separateChannels(validate(request.document),request.ids);
 else if(request.operation==='export')value=await exportInterchange(request.document,request.format);
 else if(request.operation==='validateScene3D')value=validateScene(request.scene);
 else if(request.operation==='compileScene3D'){
  const compiled=compileScene3D(request.scene);
  if(!compiled.ok)fail('scene3d spec is invalid: '+JSON.stringify({errors:compiled.errors,warnings:compiled.warnings}));
  value=compiled.html;
 }
 else if(request.operation==='codeScene3D'){
  if(typeof request.scene_json!=='string'||(request.language!=='r'&&request.language!=='python')||(request.mode!=='concise'&&request.mode!=='complete'))
   fail('codeScene3D requires the canonical scene JSON, language r or python, and mode concise or complete');
  value=codeScene3D(request.scene_json,request.language,request.mode);
 }
 else if(request.operation==='importScene3DMesh'){
  if(request.format!=='gltf'&&request.format!=='glb'&&request.format!=='step')fail('importScene3DMesh requires format gltf, glb or step');
  if(typeof request.bytes_base64!=='string')fail('importScene3DMesh requires bytes_base64');
  const buffers={};
  if(request.buffers_base64!=null){
   if(!request.buffers_base64||typeof request.buffers_base64!=='object'||Array.isArray(request.buffers_base64))fail('buffers_base64 must map a URI to base64');
   for(const [uri,text] of Object.entries(request.buffers_base64)){
    if(typeof text!=='string')fail('buffers_base64 values must be base64 text');
    buffers[uri]=Buffer.from(text,'base64');
   }
  }
  const scale=request.scale===undefined?1:request.scale;
  value=importScene3DMesh({format:request.format,bytes:Buffer.from(request.bytes_base64,'base64'),buffers,scale,src:typeof request.src==='string'?request.src:''});
 }
 else if(request.operation==='exportScene3D'){
  if(typeof request.scene_json!=='string'||(request.format!=='svg'&&request.format!=='pdf'&&request.format!=='pptx'))
   fail('exportScene3D requires the canonical scene JSON and format svg, pdf or pptx');
  value=exportScene3DSheets(JSON.parse(request.scene_json),request.format);
 }
 else throw Error('Unknown native operation');process.stdout.write(stringifyData(value));
}catch(e){process.stderr.write(String(e.message));process.exitCode=1;}
