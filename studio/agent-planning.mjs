import {key} from "../js/model.js";
import {mapActionReferences} from "./operator-goals.mjs";

export const nativeEditTools = new Set(["update_relationship","add_port","set_theme","set_motion_keyframe"]);

export function taskFocus(request) {
  const text = request.toLowerCase();
  const focuses = [];
  for (const [name, pattern] of [
    ["publication", /\b(?:publish|publication|powerpoint|slides?|briefing|presentation|deck)\b/],
    ["motion", /\b(?:motion|animate|animation|timeline|keyframes?|interpolat\w*)\b/],
    ["source", /\b(?:manifests?|source provenance|source update|declared dependencies)\b/],
    ["relationships", /\b(?:reconnect|connectors?|connections?|ports?|relationships?|re-?attach|route|reroute|connect)\b/],
    ["design", /\b(?:themes?|styling|colou?r|fill|dark|typography|labels?)\b/],
    ["groups", /\b(?:group|grouping|containers?|hierarchy|lanes?|sections?)\b/],
  ]) if (pattern.test(text)) focuses.push(name);
  return focuses;
}

export function offeredTools(tools, focuses, {polish, broad = false}) {
  if (polish) return tools.filter(({name}) => name === "review_routes" || name === "compare_candidate");
  if (broad) return tools;
  const categories = new Set(focuses);
  return tools.filter(({name}) => (
    name === "compare_candidate" ||
    (categories.has("motion") && /motion/.test(name)) ||
    (categories.has("publication") && ["prepare_publication","inspect_pages"].includes(name)) ||
    (categories.has("source") && name === "inspect_source") ||
    (categories.has("relationships") && ["add_port","update_relationship","review_routes"].includes(name)) ||
    (categories.has("design") && name === "set_theme")
  ));
}

export function actionBrief(request, actions) {
  const names=[];
  if (/\b(?:rename|change (?:the )?labels?|retitle)\b/i.test(request)) names.push("set_label");
  if (/\b(?:bold|font|fill|colou?r|style|typography)\b/i.test(request)) names.push("set_style");
  if (/\b(?:move|resize|position|place|widen|enlarge)\b/i.test(request)) names.push("set_geometry");
  if (/\b(?:group|nest|grouping|containers?|lanes?)\b/i.test(request)) names.push("group","move_section");
  if (/\b(?:add|introduce|insert)\b/i.test(request)) names.push("add_node");
  if (/\b(?:connect|add (?:a |the )?(?:link|connection|edge))\b/i.test(request)) names.push("add_connection");
  if (/\b(?:reroute|orthogonal|caption|waypoints?)\b/i.test(request)) names.push("set_route");
  if (/\b(?:align|distribute|arrange|tidy)\b/i.test(request)) names.push("align","arrange","fit_labels");
  const active=names.filter(name=>Object.hasOwn(actions,name));
  const focus=active.length ? Object.fromEntries(active.map(name=>[name,actions[name]])) : actions;
  const examples={
    set_label:{action_type:"set_label",kind:"node",id:"@n1",label:"Revised label"},
    set_style:{action_type:"set_style",kind:"node",ids:["@n1"],style:{font_weight:700}},
    set_geometry:{action_type:"set_geometry",id:"@n1",geometry:{x:180}},
    group:{action_type:"group",ids:["@n1","@n2"],id:"new-group",label:"Group title"},
    add_connection:{action_type:"add_connection",id:"new-link",source:"@n1",target:"@n2",direction:"directed"},
  };
  return {focus,example:active.map(name=>examples[name]).filter(Boolean).slice(0,2)};
}

export function createRecordHandles() {
  return {
    handles:{node:new Map(),edge:new Map()},
    lookup:{node:new Map(),edge:new Map()},
  };
}

export function scopedRecords(document, scope, {handles,lookup} = createRecordHandles()) {
  const selected = {node:new Set(scope.nodes.map(key)), edge:new Set(scope.edges.map(key))};
  for (const kind of ["node","edge"]) {
    const prefix = kind === "node" ? "@n" : "@e";
    const reserved = new Set(document[kind+"s"].map(item=>item.id));
    let next = handles[kind].size+1;
    for (const item of document[kind+"s"]) {
      const token = key(item.id);
      if (!selected[kind].has(token) || handles[kind].has(token)) continue;
      while (reserved.has(prefix+next) || lookup[kind].has(prefix+next)) next++;
      const handle = prefix+next++;
      handles[kind].set(token,handle);
      lookup[kind].set(handle,item.id);
    }
  }
  const display = (kind,id) => id===null ? null : handles[kind].get(key(id)) ?? id;
  const resolve = (kind,id) => lookup[kind]?.get(id) ?? id;
  const nodes = document.nodes.filter(node=>selected.node.has(key(node.id))).map(node=>{
    const {x,y,width,height,parent,shape} = node.NodeParams;
    const details = {id:display("node",node.id),label:node.label.slice(0,120),shape,x,y,width,height};
    if (parent!==null) details.parent=display("node",parent);
    if (node.ports.length) details.ports=node.ports.slice(0,10).map(({id,direction,value_type})=>[id,direction,value_type]);
    return details;
  });
  const edges = document.edges.filter(edge=>selected.edge.has(key(edge.id))).map(edge=>{
    const {direction,routing,source_port,target_port} = edge.EdgeParams;
    const details = {id:display("edge",edge.id),source:display("node",edge.source),target:display("node",edge.target),direction,routing};
    if (edge.label) details.label=edge.label.slice(0,120);
    if (source_port!==null) details.source_port=source_port;
    if (target_port!==null) details.target_port=target_port;
    return details;
  });
  return {records:{nodes,edges},resolve,display};
}

export function resolveToolArguments(tool, args, resolve) {
  if (tool==="patch" && Array.isArray(args.actions))
    return {...args,actions:args.actions.map(action=>{
      if (!action || typeof action!=="object" || Array.isArray(action)) return action;
      const {action_type,...fields}=action;
      return nativeEditTools.has(action_type) ? {action_type,...resolveToolArguments(action_type,fields,resolve)} :
        mapActionReferences(action,resolve);
    })};
  const mapped = {...args};
  const field = (name,kind) => {
    if (Object.hasOwn(mapped,name)) mapped[name]=resolve(kind,mapped[name]);
  };
  if (tool==="add_port") field("node","node");
  if (tool==="update_relationship") {
    field("edge","edge");
    field("source","node");
    field("target","node");
  }
  if (tool==="sample_motion" || tool==="set_motion_keyframe") field("target",mapped.kind);
  if (tool==="view") for (const kind of ["node","edge"]) {
    const name=kind+"_ids";
    if (Array.isArray(mapped[name])) mapped[name]=mapped[name].map(id=>resolve(kind,id));
  }
  return mapped;
}

export function explicitPublication(request) {
  if (/\b(?:do not|don't|without|no need to)\b[^.!?]{0,40}\b(?:publish|export|slides?|powerpoint|presentation|deck|briefing|publication)\b/i.test(request)) return false;
  const artifact="(?:slides?|powerpoint|pptx|presentation|deck|briefing|publication)";
  const qualifier="(?:(?:an?|the|editable|native|multi-page|technical|professional|grouped|detailed)\\s+){0,6}";
  const output=new RegExp("\\b(?:publish|export|prepare|generate|produce|create|make)\\s+"+qualifier+artifact+"\\b","i");
  const format=new RegExp("\\b(?:convert|export|publish|turn|produce)\\b[^.!?]{0,100}\\b(?:as|into|to)\\s+"+qualifier+artifact+"\\b","i");
  return output.test(request) || format.test(request);
}

export function routineLayout(request) {
  return /^(?:improve|polish|refine) (?:the |this )?(?:diagram|layout|composition)[.!]?(?:\s+Keep (?:every|all) labels and (?:all |every )?relationships[.!]?)?$/i.test(request.trim());
}

export function requestedTitle(request) {
  const match=/\b(?:diagram|flowchart|workflow|network|architecture|pipeline|map) (?:named|titled) (?:"([^"\r\n]{1,120})"|([^.!?\r\n;]{1,120})(?=[.!?]|$))/i.exec(request);
  return (match?.[1] ?? match?.[2])?.trim() || null;
}

export function declaredScopedEdits(request, records) {
  const text=request.trim().replace(/^In (?:these|the) selected shapes,\s*/i,"");
  const clauses=text.split(/(?<=[.!?])\s+/);
  const actions=[], renamed=new Map();
  for (const raw of clauses) {
    const clause=raw.replace(/\.$/,"").trim();
    if (/^(?:Keep every connection and all existing coordinates unchanged|Do not edit other shapes)$/i.test(clause)) continue;
    const bold=/^Bold (?:the )?labels? (?:in|of) (both shapes|the selected shapes)$/i.exec(clause);
    if (bold) {
      if (!records.length || (/^both/i.test(bold[1]) && records.length!==2)) return null;
      actions.push({action_type:"set_style",kind:"node",ids:records.map(({id})=>id),style:{font_weight:700}});
      continue;
    }
    const changes=clause.split(/\s+and (?=rename\s)/i);
    for (const change of changes) {
      if (!/^rename /i.test(change)) return null;
      const body=change.slice(7);
      const matches=records.filter(record=>body.startsWith((renamed.get(key(record.id))??record.label)+" to "));
      if (matches.length!==1) return null;
      const {id,label}=matches[0], old=renamed.get(key(id))??label;
      const next=body.slice(old.length+4);
      if (!next || next.length>160 || /[;\r\n]|\b(?:and (?:move|change|delete|set|resize)|then|only if)\b/i.test(next)) return null;
      actions.push({action_type:"set_label",kind:"node",id,label:next});
      renamed.set(key(id),next);
    }
  }
  return actions.length ? actions : null;
}

// Explicit label lists and complete directed edge lists are already a topology.
// Leave free-form objectives, grouping, and partial declarations for planning.
export function declaredTopology(request) {
  const match=/^([^.!?]*?)\b(?:exactly these|these) (?:(\d+|[a-z]+) )?(?:exact )?(?:component )?(?:labels|steps|nodes|components):\s*([^.!?]+?)\.\s*(?:The directed (?:connections|links|edges) are|(?:Draw|Use|Add) (?:only )?(?:these|the following) directed (?:connections|links|edges):?)\s*([^.!?]+)\.?\s*(.*)$/is.exec(request.trim());
  if (!match) return null;
  const [, intro,countText,rawLabels,rawLinks,tail]=match;
  if (!/\b(?:create|build|draw|make)\b/i.test(intro) ||
      /\b(?:grouped|inside|swimlanes?|layout|theme|caption|labelled|nested|horizontal|vertical)\b/i.test(intro) ||
      tail.split(/(?<=[.!?])\s+/).some(clause=>clause && !/^(?:Keep every specified link(?:, with no invented data flows)?|Preserve the branch(?:es)?|Do not include any other (?:step|node|component) or (?:connector|link|edge)|Do not add (?:other|extra) (?:nodes|links|edges|connections))[.!]?$/i.test(clause.trim()))) return null;
  const labels=rawLabels.split(",").map(value=>value.trim());
  if (!labels.length || labels.some(label=>!label || label.length>160) || new Set(labels).size!==labels.length) return null;
  const counts=["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve",
    "thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
  if (countText) {
    const count=/^\d+$/.test(countText) ? Number(countText) : counts.indexOf(countText.toLowerCase());
    if (count!==labels.length) return null;
  }
  const ordered=labels.map((label,index)=>({label,id:index+1})).sort((a,b)=>b.label.length-a.label.length);
  const links=rawLinks.trim().split(/\s*[,;]\s*/);
  const connections=[];
  const seen=new Set();
  for (const raw of links) {
    const clause=raw.replace(/^and\s+/i,"");
    const from=ordered.find(({label})=>clause.startsWith(label+" to ") || clause.startsWith(label+" -> "));
    if (!from) return null;
    let rest=clause.slice(from.label.length).replace(/^ (?:to|->) /,"");
    while (rest) {
      const to=ordered.find(({label})=>rest===label || rest.startsWith(label+" and "));
      if (!to) return null;
      const pair=from.id+","+to.id;
      if (seen.has(pair)) return null;
      seen.add(pair);
      connections.push([from.id,to.id]);
      rest=rest.slice(to.label.length).replace(/^ and /,"");
    }
  }
  return {nodes:labels,connections};
}
