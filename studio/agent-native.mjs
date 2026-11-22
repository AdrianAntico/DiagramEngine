import {assertLayerEdit, layerView} from "../js/desktop-layers.js";
import {connectionContext, defaults, equalNative, key, schema, stringifyData, update, validate} from "../js/model.js";
import {compileMotion, motionField, motionProperties, replaceMotion, sampleMotion} from "../js/motion.js";
import {composePublication, composeSourcePublication} from "../js/publication.js";
import {compareRevisions} from "../js/revisions.js";
import {reviewRoutes} from "../js/route-review.js";
import {buildSourceIndex, decomposeSource} from "../js/source-hierarchy.js";

const identity = {anyOf:[{type:"integer"},{type:"string",minLength:1,maxLength:120}]};
const offset = {type:"integer",minimum:0,maximum:100000};
const time = {type:"number",minimum:0,maximum:86400};
const choice = (...values) => ({type:"string",enum:values});
const target = {kind:choice("node","edge"), target:identity};
const numberRecord = {type:"object",maxProperties:16,additionalProperties:{type:"number"}};
const property = choice(...new Set([...motionProperties.node,...motionProperties.edge]));
const value = {anyOf:[{type:"number"},{type:"boolean"},{type:"string",maxLength:120},
  {type:"array",minItems:2,maxItems:64,items:{type:"array",minItems:2,maxItems:2,items:{type:"number"}}}]};
const definition = (name, description, properties = {}, required = []) => ({name,description,
  parameters:{type:"object",properties,required,additionalProperties:false}});
const nullable = field => ({anyOf:[field,{type:"null"}]});
const portName = {type:"string",maxLength:64,pattern:"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$"};
const relationshipDirection = choice(...schema.params.EdgeParams.direction.choices);
const themeFields = Object.fromEntries(Object.entries(schema.params.ThemeParams).map(([name,spec]) =>
  [name,spec.choices ? choice(...spec.choices) : spec.nullable
    ? nullable({type:"string",maxLength:7,pattern:"^#[0-9a-fA-F]{6}$"}) : {type:"string",minLength:1,maxLength:120}]));
const nativePort = schema.params.Port;
const portFields = {id:portName,side:choice(...nativePort.side.choices),
  direction:choice(...nativePort.direction.choices),label:{type:"string",maxLength:160},
  value_type:{type:"string",maxLength:120},
  offset:{type:"number",minimum:nativePort.offset.min,maximum:nativePort.offset.max},
  max_connections:nullable({type:"integer",minimum:nativePort.max_connections.min,maximum:nativePort.max_connections.max})};

export const advancedTools = [
  definition("inspect_motion","Read declared Motion timing, tracks, signals, parameters or events without running it.",
    {section:choice("tracks","parameters","signals","events"),offset}),
  definition("sample_motion","Sample exact native Motion values or reached cues at a declared reference time.",
    {time,...target,section:choice("changes","events"),parameters:numberRecord,signals:numberRecord,offset},["time"]),
  definition("set_motion_keyframe","Add or replace one keyframe on an existing editable native object. A new timeline needs duration.",
    {...target,property,time,value,duration:{type:"number",minimum:0.001,maximum:3600},
      interpolation:choice("linear","step")},["kind","target","property","time","value"]),
  definition("set_theme","Set one or more native theme fields. This requires Whole diagram scope.",
    themeFields),
  definition("update_relationship","Edit a scoped native connection. Choose a scoped node for any changed attachment. Use null to clear a named port.",
    {edge:identity,source:identity,target:identity,source_port:nullable(portName),target_port:nullable(portName),
      direction:relationshipDirection},["edge"]),
  definition("add_port","Add a named native port to a scoped node. Optional fields use native defaults.",
    {node:identity,...portFields},["node","id"]),
  definition("review_routes","Inspect native route crossings, overlaps and estimated caption collisions."),
  definition("inspect_source","Read the native hierarchy or relationship provenance already attached to this diagram.",
    {section:choice("entities","relationships"),offset}),
  definition("compare_candidate","Compare the current draft with the starting native diagram using typed identities.",{offset}),
  definition("prepare_publication","Prepare a separate native multi-page publication with the exact original graph appendix.",
    {width:{type:"integer",minimum:400,maximum:3840},height:{type:"integer",minimum:300,maximum:2160},
      minimum_label:{type:"integer",minimum:10,maximum:36},max_pages:{type:"integer",minimum:2,maximum:16},
      source_hierarchy:{type:"boolean"}}),
  definition("inspect_pages","Read ordered publication pages, or inspect a named page's native node and connection counts.",
    {page:identity,offset}),
];

const tools = new Map(advancedTools.map(tool => [tool.name,tool.parameters]));
const number = value => typeof value === "number" && Number.isFinite(value);
const record = value => value !== null && typeof value === "object" &&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));

function accepted(value, schema) {
  if (schema.anyOf) return schema.anyOf.some(option => accepted(value,option));
  if (schema.enum) return schema.enum.includes(value);
  if (schema.type === "null") return value === null;
  if (schema.type === "number" || schema.type === "integer")
    return (schema.type === "number" ? number(value) : Number.isSafeInteger(value)) &&
      value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
  if (schema.type === "array")
    return Array.isArray(value) && value.length >= schema.minItems && value.length <= schema.maxItems &&
      value.every(item => accepted(item,schema.items));
  if (schema.type === "object")
    return record(value) && Object.entries(value).length <= schema.maxProperties &&
      Object.entries(value).every(([name,field]) => /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name) &&
        accepted(field,schema.additionalProperties));
  if (schema.type === "string")
    return typeof value === "string" && value.length >= (schema.minLength ?? 0) && value.length <= schema.maxLength &&
      (!schema.pattern || new RegExp(schema.pattern).test(value));
  return typeof value === schema.type;
}

function argumentsFor(name, args) {
  const schema = tools.get(name);
  if (!schema) throw Error("Unknown registered native tool.");
  if (!record(args) || schema.required.some(field => !Object.hasOwn(args,field)) ||
      Object.entries(args).some(([field,value]) =>
        !Object.hasOwn(schema.properties,field) || !accepted(value,schema.properties[field])))
    throw Error("Invalid arguments for " + name + ".");
  return args;
}

function page(items, offset = 0) {
  if (offset > items.length) throw Error("The offset exceeds the selected section.");
  const subset = [];
  let length = 2;
  for (const item of items.slice(offset,offset+16)) {
    length += Buffer.byteLength(stringifyData(item)) + 1;
    if (length > 6000) {
      if (!subset.length) throw Error("A result item exceeds the inline limit.");
      break;
    }
    subset.push(item);
  }
  const end = offset + subset.length;
  return {count:items.length,offset,items:subset,nextOffset:end < items.length ? end : null};
}

function motionTiming(timeline) {
  const {duration,fps,rate,loop,clock = null} = timeline;
  return {duration,fps,rate,loop,clock};
}

function inspectMotion(document, {section = "tracks",offset}) {
  const timeline = document.metadata[motionField];
  if (!timeline) return {available:false};
  const counts = Object.fromEntries(["tracks","parameters","signals","events"].map(name => [name,timeline[name].length]));
  let items = timeline[section];
  if (section === "tracks")
    items = items.map(({kind,target,property,keyframes,expression,interpolation}) =>
      ({kind,target,property,interpolation,keyframes:keyframes.length,driver:expression === null ? "keyframes" : "expression"}));
  if (section === "signals")
    items = items.map(({name,keyframes,interpolation}) =>
      ({name,interpolation,keyframes:keyframes.length,first:keyframes[0].time,last:keyframes.at(-1).time}));
  return {available:true,timeline:motionTiming(timeline),counts,section,...page(items,offset)};
}

function motionSample(document, {time,section = "changes",kind,target,parameters,signals,offset}) {
  if (!document.metadata[motionField]) throw Error("Create a native Motion timeline before sampling.");
  if ((target !== undefined && !kind) || (section === "events" && (kind || target !== undefined)))
    throw Error("Filter by kind or original typed target only when sampling changes.");
  if (target !== undefined && !document[kind+"s"].some(item => key(item.id) === key(target)))
    throw Error("The typed Motion target is absent.");
  const sampled = sampleMotion(compileMotion(document),time,parameters,signals);
  const items = section === "events" ? sampled.events : sampled.changes.filter(item =>
    (!kind || item.kind === kind) && (target === undefined || key(item.target) === key(target)));
  return {time:sampled.time,section,...page(items,offset)};
}

function motionKeyframe(document, {kind,target,property,time,value,duration,interpolation}) {
  if (!document.EditorParams.editable) throw Error("The active native diagram is read-only.");
  const id = key(target);
  if (!document[kind+"s"].some(item => key(item.id) === id))
    throw Error("The typed Motion target is absent.");
  if (!motionProperties[kind].has(property)) throw Error("The native object does not support this Motion property.");
  const layers = layerView(document);
  if (layers?.[kind+"s"].get(id)?.editable === false)
    throw Error("Show and unlock the Motion target before editing.");
  if (layers && kind === "node" && ["x","y","rotation","scale","visible"].includes(property)) {
    const children = new Map();
    for (const node of document.nodes) {
      if (node.NodeParams.parent === null) continue;
      const parent = key(node.NodeParams.parent), childrenOf = children.get(parent) ?? [];
      childrenOf.push(key(node.id));
      children.set(parent,childrenOf);
    }
    const pending = [...(children.get(id) ?? [])];
    while (pending.length) {
      const child = pending.pop();
      if (layers.nodes.get(child)?.editable === false)
        throw Error("Show and unlock the affected descendants before animating their container.");
      for (const next of children.get(child) ?? []) pending.push(next);
    }
  }
  const prior = document.metadata[motionField];
  if (prior && duration !== undefined && prior.duration !== duration)
    throw Error("A keyframe edit cannot change the existing timeline duration.");
  if (!prior && duration === undefined) throw Error("Give the new timeline an explicit duration in seconds.");
  const timeline = prior ? structuredClone(prior) : {
    version:1,duration,fps:30,rate:1,loop:false,parameters:[],signals:[],tracks:[],events:[],
  };
  let track = timeline.tracks.find(item => item.kind === kind && key(item.target) === id && item.property === property);
  if (track?.expression != null) throw Error("This native track is driven by an expression.");
  if (track && interpolation !== undefined && track.interpolation !== interpolation)
    throw Error("A keyframe edit cannot change the existing track interpolation.");
  if (!track) {
    track = {kind,target,property,keyframes:[],expression:null,
      interpolation:interpolation ?? (["label","visible"].includes(property) ? "step" : "linear"),
      prefix:"",suffix:"",decimals:0};
    timeline.tracks.push(track);
  }
  const frames = track.keyframes;
  const existing = frames.findIndex(frame => frame.time === time);
  const frame = {time,value:structuredClone(value)};
  if (existing >= 0) frames[existing] = frame;
  else frames.push(frame);
  frames.sort((a,b) => a.time-b.time);
  const proposed = validate(replaceMotion(document,timeline));
  return {document:proposed,result:{kind,target,property,time,keyframes:frames.length,duration:timeline.duration}};
}

function graphBound(document, nodes, edges) {
  if (document.nodes.length > nodes || document.edges.length > edges)
    throw Error("This diagram exceeds the interactive agent's size limit for this native operation.");
}

function editableRecord(document, kind, id, scope) {
  const collection = kind+"s", token = key(id);
  const original = document[collection].find(item => key(item.id) === token);
  if (!original) throw Error("Unknown typed "+kind+" identity.");
  if (!scope?.[collection]?.some(item => key(item) === token))
    throw Error("The "+kind+" falls outside the approved edit scope.");
  if (layerView(document)?.[collection].get(token)?.editable === false)
    throw Error("Show and unlock the affected layer before editing.");
  return original;
}

function changedNative(document, patch, result) {
  if (!document.EditorParams.editable) throw Error("The active native diagram is read-only.");
  const proposed = update(document,patch);
  assertLayerEdit(document,proposed);
  if (equalNative(document,proposed)) throw Error("This action makes no native change.");
  return {document:proposed,result};
}

function editTheme(document, args, whole) {
  if (whole !== true) throw Error("Theme editing requires Whole diagram scope.");
  const layers = layerView(document);
  if (layers && ["nodes","edges"].some(kind => [...layers[kind].values()].some(item => !item.editable)))
    throw Error("Show and unlock the affected layers before changing the whole theme.");
  return changedNative(document,{ThemeParams:{...document.ThemeParams,...args}},
    {fields:Object.keys(args)});
}

function editRelationship(document, {edge,...args}, scope) {
  if (!document.InteractionParams.connectable) throw Error("Connection editing is disabled.");
  const original = editableRecord(document,"edge",edge,scope);
  const source = args.source ?? original.source, target = args.target ?? original.target;
  const EdgeParams = {...original.EdgeParams};
  for (const field of ["source_port","target_port","direction"])
    if (Object.hasOwn(args,field)) EdgeParams[field] = args[field];
  for (const [role,id] of [["source",source],["target",target]]) {
    const field = role+"_port";
    if (key(id) !== key(original[role]) || EdgeParams[field] !== original.EdgeParams[field])
      editableRecord(document,"node",id,scope);
  }
  const error = connectionContext(document).error(source,target,EdgeParams.source_port,EdgeParams.target_port,edge);
  if (error) throw Error(error);
  return changedNative(document,{target:edge,kind:"edge",source_id:source,target_id:target,EdgeParams},
    {edge,source,target,source_port:EdgeParams.source_port,target_port:EdgeParams.target_port,direction:EdgeParams.direction});
}

function addNativePort(document, {node,...args}, scope) {
  const original = editableRecord(document,"node",node,scope);
  const port = {...defaults("Port"),...args};
  return changedNative(document,{target:node,kind:"node",ports:[...original.ports,port]}, {node,port});
}

function sourceReceipt(document, {section = "entities",offset}) {
  const index = buildSourceIndex(document);
  const items = section === "entities" ? index.entities.map(({id,label,parent,shape,interfaces}) =>
    ({id,label:label.slice(0,160),parent,shape,portCount:interfaces.length})) :
    index.relationships.map(({id,source,target,direction,sourcePort,targetPort,provenance}) =>
      ({id,source,target,direction,sourcePort,targetPort,basis:provenance.basis,
        declarationCount:provenance.declarationCount ?? 0}));
  return {fingerprint:index.sourceFingerprint,statistics:index.statistics,section,...page(items,offset)};
}

function pageSummary(value) {
  const {publication,publicationMetrics} = value.metadata;
  return {id:value.id,title:value.title.slice(0,160),nodes:value.nodes.length,edges:value.edges.length,
    view:publication?.kind ?? null,fittedLabelPx:publicationMetrics?.fit ?? null};
}

function readPages(document, publication, {page:identity,offset}) {
  const pages = publication?.pages ?? [document];
  if (identity !== undefined) {
    const index = pages.findIndex(item => key(item.id) === key(identity));
    if (index < 0) throw Error("The typed publication page is absent.");
    return {count:pages.length,position:index+1,...pageSummary(pages[index])};
  }
  return {scope:publication ? "publication" : "active_diagram",...page(pages.map(pageSummary),offset)};
}

export async function runAdvancedTool(name,args,{document,baseline=document,publication=null,signal,scope=null,whole=false}={}) {
  signal?.throwIfAborted();
  const input = argumentsFor(name,args);
  document = validate(document);
  let result;
  switch (name) {
    case "inspect_motion": result = inspectMotion(document,input); break;
    case "sample_motion": result = motionSample(document,input); break;
    case "set_motion_keyframe": {
      if (scope && !scope[input.kind+"s"].some(id => key(id) === key(input.target)))
        throw Error("The Motion target falls outside the approved edit scope.");
      return motionKeyframe(document,input);
    }
    case "set_theme": return editTheme(document,input,whole);
    case "update_relationship": return editRelationship(document,input,scope);
    case "add_port": return addNativePort(document,input,scope);
    case "inspect_source": result = sourceReceipt(document,input); break;
    case "inspect_pages": result = readPages(document,publication,input); break;
    case "compare_candidate": {
      const changes = compareRevisions(baseline,document);
      result = page(changes.map(({kind,id,path,change,field}) =>
        ({kind,change,...(id === undefined ? {} : {id}),...(path === undefined ? {} : {path}),
          ...(field === undefined ? {} : {field})})),input.offset);
      break;
    }
    case "review_routes": {
      graphBound(document,180,250);
      const review = reviewRoutes(document);
      result = {coverage:review.coverage,
        crossings:review.intersections.pairs.reduce((count,pair) => count+pair.points.length,0),
        overlaps:review.overlaps.pairs.length,
        complete:review.intersections.complete && review.overlaps.complete && review.captions.complete,
        obstructedRoutes:review.routes.filter(route => route.collisions > 0).map(route=>route.id).slice(0,16),
        captionProblems:review.captions.problems.length,captionFootprints:review.captions.footprints};
      break;
    }
    case "prepare_publication": {
      graphBound(document,120,200);
      const {width=1080,height=608,minimum_label=16,max_pages=8,source_hierarchy=false} = input;
      const frame = {width,height,minimum_label,max_pages};
      const plan = source_hierarchy ? decomposeSource(document,{}) : null;
      const prepared = plan ? composeSourcePublication(document,plan,frame) : composePublication(document,frame);
      signal?.throwIfAborted();
      return {publication:prepared,result:{pages:prepared.pages.map(pageSummary),source:document.id}};
    }
  }
  signal?.throwIfAborted();
  return {result};
}
