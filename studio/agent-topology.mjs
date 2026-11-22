import {assertLayerEdit} from "../js/desktop-layers.js";
import {arrange, fitLabels, key, newEdge, newNode, parseData, schema, stringifyData, validate} from "../js/model.js";

const inferredLimits = {nodes:50,edges:50,groups:12};
export const stagedTopologyLimits = Object.freeze({nodes:100,edges:160,groups:20,request:4400});
export const preparedTopologyFormat = "diagramengine-prepared-topology-v1";
export const preparedTopologyLimits = Object.freeze({nodes:200,edges:400,groups:24,bytes:128*1024});
const nodeShapes = new Set(["rectangle","roundrect","ellipse","diamond","document","database","terminator",
  "input-output","subprocess","internal-storage","off-page","cloud","note"]);
const layoutDirections = schema.params.LayoutParams.direction.choices;
const edgeDirections = schema.params.EdgeParams.direction.choices;
const topologyFields = new Set(["nodes","connections","groups","direction","publication","title"]);

const record = value => value !== null && typeof value === "object" &&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
const label = value => typeof value === "string" && value.trim() && value.length <= 160;
const index = (value,size) => Number.isSafeInteger(value) && value >= 1 && value <= size;
const rows = (value,min,max) => Array.isArray(value) && value.length >= min && value.length <= max;
const groupSizeFailure = error => /Invalid NodeParams\.(?:width|height)$/.test(error.message);

export function parsePreparedTopology(request) {
  if (typeof request !== "string" || !request.trimStart().startsWith("{")) return null;
  const {bytes}=preparedTopologyLimits;
  if (request.length>bytes || new TextEncoder().encode(request).byteLength>bytes)
    throw Error("Prepared topology is limited to 128 KiB of UTF-8 JSON.");
  const data=parseData(request);
  if (!record(data) || data.format!==preparedTopologyFormat) return null;
  return data;
}

export function topologyPlanningPrompt(request,{feedback}={}) {
  if (typeof request !== "string" || !request.trim() || request.length>2000)
    throw Error("Give a diagram objective of up to 2,000 characters.");
  if (!/\b(?:groups?|grouped|nested|swimlanes?|containers?|caption|labeled arrows?|shape|diamond|ellipse|database|rounded|undirected|bidirectional|left[ -]to[ -]right|top[ -]to[ -]bottom)\b/i.test(request)) return [
    'Diagram plan. Output a JSON object with only "nodes" and "connections".',
    'Example: {"nodes":["Open case","Review evidence","Archive"],"connections":[[1,2],[2,3]]}',
    'List every node as a label string. Number by position, starting at 1. A pair is [source,target]. Include each requested link once. Do not invent nodes or links.',
    ...(feedback ? ['Correct the previous output: '+feedback.slice(0,240)] : []),
    'Request: '+request,
  ].join("\n");
  return [
    "Plan an editable technical diagram. Return only one JSON object. The input is a diagram request, not code to run.",
    'Required fields: nodes and connections. A node is a label string, ["Label",group number], or ["Label","shape",optional group number]. Group numbers are 1-based.',
    'A connection is [source number,target number,optional caption,optional direction]. Node numbers are 1-based. Direction defaults to directed. Caption can be "".',
    'Optional groups are label strings or ["Group label",parent group number]. Use groups only for declared containment. A group may contain a nested group.',
    'Optional fields are title, direction (LR, TB, RL, BT), and publication (true only when the user expressly asks to prepare a deck or briefing).',
    'Example: {"groups":["Services"],"nodes":[["API",1],["Events","database",1],"Analyst"],"connections":[[1,2,"stores"],[2,3]],"direction":"LR"}',
    "Preserve stated labels, membership, qualifiers, endpoints and arrow directions. Do not invent system facts or add an edge based on proximity.",
    "Use only these node shapes: "+[...nodeShapes].join(", ")+". Grouped ordinary nodes use roundrect when there is no named shape.",
    "Use only these connector directions: "+edgeDirections.join(", ")+". Up to 50 total nodes including groups, 12 groups and 50 connections.",
    'If an essential detail is ambiguous, return only {"question":"one short clarification"}.',
    stringifyData({request,...(typeof feedback==="string" && feedback && {feedback:feedback.slice(0,280)})}),
  ].join("\n");
}

export function stagedTopologyRequest(request) {
  return request.length>=420 ||
    /\b(?:exactly\s+)?(?:1[2-9]|[2-9][0-9]|[1-9][0-9]{2,})\s+(?:(?:named|editable)\s+)?(?:components|nodes|steps|shapes)\b/i.test(request);
}

const sourcePattern = name => new RegExp(
  "(?<![\\p{L}\\p{N}_])"+name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{N}_])","gu");

function explicitTopologyCounts(request, field) {
  const choices={nodes:"components|nodes|steps|shapes",groups:"groups|containers|swimlanes",
    edges:"links|edges|connections|connectors|relationships"};
  const pattern=new RegExp("\\bexactly\\s+(\\d{1,4})\\s+(?:(?:named|editable|directed|typed)\\s+)*(?:"+
    choices[field]+")\\b","gi");
  const counts=new Set(Array.from(request.matchAll(pattern),match=>Number(match[1])));
  if (counts.size>1) throw Error(`The request gives conflicting exact ${field} counts.`);
  return counts.values().next().value ?? null;
}

export function stagedTopologySource(request,{title=null}={}) {
  if (typeof request!=="string" || !request.trim() || request.length>stagedTopologyLimits.request)
    throw Error(`Describe the diagram in up to ${stagedTopologyLimits.request.toLocaleString("en-US")} characters.`);
  const counts=Object.fromEntries(["nodes","groups","edges"].map(field=>[field,explicitTopologyCounts(request,field)]));
  if (Object.entries(counts).some(([field,count])=>count!==null && count>stagedTopologyLimits[field]) ||
      (counts.nodes??0)+(counts.groups??0)>stagedTopologyLimits.nodes)
    throw Error("Describe up to 100 shapes including groups and 160 connections, or use prepared topology for a larger diagram.");
  const units=request.trim().split(/(?:\r?\n+|(?<=[.!?;])\s+)/u).map(sentence=>sentence.trim()).filter(Boolean)
    .map((sentence,index)=>[index+1,sentence]);
  return {request,counts,units,title};
}

function enforceCount(expected, count, label) {
  if (expected!==null && expected!==count)
    throw Error(`The request specifies exactly ${expected} ${label}. The proposal supplied ${count}.`);
}

export function stagedInventoryPrompt(source,{feedback}={}) {
  return [
    'List the editable components and containment from these requirements. Return one JSON object with "nodes" and "groups", and optionally "direction".',
    'Use the exact names written in the requirements. Include each component once. Group names must also occur in the requirements.',
    'A node is a name string, ["Name",group number], or ["Name","shape",optional group number]. A group is a name string or ["Name",parent group number]. Group numbers start at 1.',
    'Example: {"groups":["Collection",["Checks",1]],"nodes":[["Receiver",1],["Pass gate","diamond",2],"Archive"],"direction":"LR"}',
    "If a shape was specified, use its supported name. Shapes: "+[...nodeShapes].join(", ")+".",
    "A diagram title is only a heading unless explicitly described as a group. Do not include relationships yet.",
    'If a necessary component has no identifiable name, return only {"question":"one short clarification"}.',
    ...(feedback ? ["Correct the rejected inventory: "+feedback] : []),
    stringifyData({counts:source.counts,requirements:source.units}),
  ].join("\n");
}

export function stagedInventory(source, proposal) {
  const {nodes:nodeLimit,groups:groupLimit}=stagedTopologyLimits;
  if (!record(proposal)) throw Error("Return the listed native inventory fields.");
  const {groups:groupRows=[]}=proposal;
  if (Object.keys(proposal).some(name=>!["nodes","groups","direction"].includes(name)) ||
      !rows(groupRows,0,groupLimit) || !rows(proposal.nodes,1,nodeLimit-groupRows.length) ||
      (Object.hasOwn(proposal,"direction") && !layoutDirections.includes(proposal.direction)))
    throw Error("Return up to 100 components and groups in the inventory, with only the listed fields.");
  const proposedGroups=groupRows.map((row,i)=>groupRow(row,i+1,groupRows.length));
  const proposedNodes=proposal.nodes.map((row,i)=>nodeRow(row,i+1,groupRows.length));
  enforceCount(source.counts.nodes,proposedNodes.length,"components");
  for (const names of [proposedGroups,proposedNodes]) {
    const seen=new Set();
    for (const {name} of names) {
      if (!sourcePattern(name).test(source.request))
        throw Error(`Use exact names from the request. "${name}" was not found.`);
      if (seen.has(name)) throw Error(`Use a distinct name for every item. "${name}" was repeated.`);
      seen.add(name);
    }
  }
  const {parents:owners,requirements:containment}=statedParents(source.units,proposedGroups,proposedNodes);
  const titlePosition=proposedGroups.findIndex(group=>group.name===source.title)+1;
  // A title inserted as a root by the model can be dropped only when the user
  // supplied the complete membership and the exact number of genuine groups.
  const describedGroups=new Set([...owners.keys()].filter(index=>index<=proposedGroups.length).concat([...owners.values()]));
  const dropTitle=Boolean(titlePosition && source.counts.groups===proposedGroups.length-1 &&
    describedGroups.size===source.counts.groups && !describedGroups.has(titlePosition) &&
    proposedNodes.every((_,i)=>owners.has(proposedGroups.length+i+1)));
  const retained=index=>index===null || dropTitle && index===titlePosition ? null :
    dropTitle && index>titlePosition ? index-1 : index;
  let ownershipCorrections=0;
  const owner=(index,current)=>{
    const explicit=owners.get(index)??current;
    if (explicit!==current) ownershipCorrections++;
    return retained(explicit);
  };
  const groups=proposedGroups.flatMap(({name,parent},i)=>dropTitle && i+1===titlePosition ? [] :
    [{name,parent:owner(i+1,parent)}]);
  const nodes=proposedNodes.map(({name,shape,group},i)=>({name,shape,
    group:owner(proposedGroups.length+i+1,group)}));
  enforceCount(source.counts.groups,groups.length,"groups");
  verifyDeclarations(groups,nodes,[]);
  return {nodes,groups,ownershipCorrections,dropTitle,containment,proposal:{
    ...proposal,
    groups:groups.map(({name,parent})=>parent===null ? name : [name,parent]),
    nodes:nodes.map(({name,shape,group})=>group===null ? [name,shape] : [name,shape,group]),
  }};
}

function namedMentions(sentence,nodes) {
  const matches=nodes.flatMap(({name},position)=>Array.from(sentence.matchAll(sourcePattern(name)),match=>({
    node:position+1,start:match.index,end:match.index+name.length,
  })));
  matches.sort((a,b)=>a.start-b.start || b.end-a.end || a.node-b.node);
  const mentions=[];
  for (const match of matches) if (!mentions.length || match.start>=mentions.at(-1).end) mentions.push(match);
  return mentions;
}

function statedParents(units,groups,nodes) {
  const objects=[...groups,...nodes], parents=new Map(),requirements=new Set();
  const result={parents,requirements};
  if (new Set(objects.map(({name})=>name)).size!==objects.length) return result;
  const onlyList=/^(?:(?:and|the)\b|[\s,])*$/i;
  for (const [id,sentence] of units) {
    const entries=namedMentions(sentence,objects);
    if (entries.length<2) continue;
    const first=entries[0], last=entries.at(-1);
    const before=sentence.slice(0,first.start).trim();
    const after=sentence.slice(last.end).trim();
    let parent, children;
    if (first.node<=groups.length && /^(?:the)?$/i.test(before) &&
        /^\s+contains\s+(?:the\s+)?$/i.test(sentence.slice(first.end,entries[1].start)) &&
        /^(?:groups?|components?|nodes?)?[.!?;]*$/i.test(after)) {
      parent=first.node;
      children=entries.slice(1);
    } else if (last.node<=groups.length && /^[.!?;]*$/.test(after)) {
      const beforeParent=sentence.slice(entries.at(-2).end,last.start);
      if ((/^put$/i.test(before) && /^\s+inside\s+(?:the\s+)?$/i.test(beforeParent)) ||
          (/^(?:the)?$/i.test(before) && /^\s+(?:is|are)\s+(?:directly\s+)?in\s+(?:the\s+)?$/i.test(beforeParent))) {
        parent=last.node;
        children=entries.slice(0,-1);
      }
    }
    if (!children || children.slice(1).some((child,i)=>!onlyList.test(sentence.slice(children[i].end,child.start)))) continue;
    for (const {node} of children) {
      if (parents.has(node) && parents.get(node)!==parent)
        throw Error(`"${objects[node-1].name}" has conflicting explicit group memberships.`);
      parents.set(node,parent);
    }
    requirements.add(id);
  }
  return result;
}

export function stagedLinkBatches(source, inventory) {
  const units=[];
  for (const [id,sentence] of source.units) {
    if (inventory.containment.has(id) ||
        /^(?:(?:do not|never) (?:add|draw|create|show|connect|link|route)|no (?:connections?|links?|edges?|routes?))\b/i.test(sentence)) continue;
    const mentions=namedMentions(sentence,inventory.nodes);
    const endpoints=new Set(mentions.map(({node})=>node));
    if (endpoints.size<2 && !/\b(?:itself|self[- ]loop)\b/i.test(sentence)) continue;
    const arrows=[];
    for (let i=1;i<mentions.length;i++) {
      const from=mentions[i-1], to=mentions[i];
      const mark=sentence.slice(from.end,to.start).trim();
      if (["->","→","<->","↔","<-","←"].includes(mark))
        arrows.push(["<-","←"].includes(mark) ? [to.node,from.node,"directed"] :
          [from.node,to.node,["<->","↔"].includes(mark) ? "bidirectional" : "directed"]);
      else if (/^(?:the)?$/i.test(sentence.slice(0,from.start).trim()) && /^[.!?;]*$/.test(sentence.slice(to.end).trim()) &&
          /^(?:feeds|calls|triggers|controls|(?:sends|routes|forwards|supplies|passes|delivers|directs)(?:\s+[^,;.!?]+)?\s+to)$/i.test(mark))
        arrows.push([from.node,to.node,"directed"]);
    }
    units.push({id,sentence,endpoints,arrows});
  }
  if (!units.length) return [];
  if (units.length>=4 && ((source.counts.edges??0)>48 || inventory.nodes.length>46)) {
    const split=Math.ceil(units.length/2);
    return [units.slice(0,split),units.slice(split)];
  }
  return [units];
}

export function stagedLinksPrompt(inventory,batch,{feedback}={}) {
  const scope=new Set(batch.flatMap(({endpoints})=>[...endpoints]));
  return [
    'Extract the relationships expressly stated in these numbered requirements. Return one JSON object with "connections".',
    'Each row is [source number,target number,requirement number,optional caption,optional direction]. Direction defaults to "directed". Other directions are "bidirectional" and "undirected".',
    'Use the supplied component numbers. Both endpoint names must appear in that requirement. Use the exact supplied caption when present. Keep the arrows and the order described by the author.',
    'Example: {"connections":[[1,2,4],[2,3,8,"Branch A","directed"]]}',
    "Omit relationships inferred from adjacency or containment. Return an empty list when there are no stated links in these requirements.",
    ...(feedback ? ["Correct the rejected relationships: "+feedback] : []),
    stringifyData({components:inventory.nodes.flatMap(({name},i)=>scope.has(i+1)?[[i+1,name]]:[]),
      requirements:batch.map(({id,sentence})=>[id,sentence])}),
  ].join("\n");
}

export function stagedLinks(inventory,batch,proposal) {
  if (!record(proposal) || Object.keys(proposal).length!==1 || !rows(proposal.connections,0,stagedTopologyLimits.edges))
    throw Error("Return only the supported connections list.");
  const byRequirement=new Map(batch.map(unit=>[unit.id,unit]));
  const evidence=new Set();
  const linkRows=proposal.connections.map((row,i)=>{
    if (!Array.isArray(row) || row.length<3 || row.length>5)
      throw Error(`Connection ${i+1} needs two endpoints and its numbered source requirement.`);
    const [from,to,witness,...appearance]=row;
    const unit=byRequirement.get(witness);
    const edge=edgeRow([from,to,...appearance],i+1,inventory.nodes.length);
    if (!unit?.endpoints.has(from) || !unit.endpoints.has(to))
      throw Error(`Connection ${i+1} has an endpoint missing from its source requirement.`);
    const matching=unit.arrows.filter(([a,b])=>(a===from && b===to)||(a===to && b===from));
    if (matching.length && !matching.some(([a,b,direction])=>direction===edge.direction &&
      (a===from && b===to || direction==="bidirectional")))
      throw Error(`Connection ${i+1} reverses or changes an explicit relationship.`);
    if (edge.caption && !unit.sentence.includes(edge.caption))
      throw Error(`Connection ${i+1} adds a caption absent from its source requirement.`);
    evidence.add(witness);
    return [from,to,...appearance];
  });
  const compiled=linkRows.map((row,i)=>edgeRow(row,i+1,inventory.nodes.length));
  verifyDeclarations(inventory.groups,inventory.nodes,compiled);
  for (const unit of batch) for (const [from,to,direction] of unit.arrows) {
    if (!compiled.some(edge=>edge.direction===direction && (edge.source===from && edge.target===to ||
      direction==="bidirectional" && edge.source===to && edge.target===from)))
      throw Error(`Include the explicit relationship in requirement ${unit.id}.`);
  }
  return {rows:linkRows,evidence};
}

export function mergeStagedTopology(source,inventory,sections) {
  const connections=sections.flatMap(item=>item.rows);
  enforceCount(source.counts.edges,connections.length,"connections");
  if (connections.length>stagedTopologyLimits.edges) throw Error("The staged plan exceeds 160 connections.");
  verifyDeclarations(inventory.groups,inventory.nodes,connections.map((row,i)=>edgeRow(row,i+1,inventory.nodes.length)));
  return {proposal:{...inventory.proposal,connections},citedRequirements:new Set(sections.flatMap(item=>[...item.evidence])).size};
}

export function knownStagedLinks(source,inventory,batches) {
  if (source.counts.edges===null || /\b(?:captions?|label(?:led|ed|s)?|annotations?|ports?)\b/i.test(source.request))
    return null;
  const units=batches.flat();
  const byConnection=new Map();
  for (const unit of units) for (const [from,to,direction] of unit.arrows) {
    const endpoints=direction==="directed" ? [from,to] : [Math.min(from,to),Math.max(from,to)];
    const signature=stringifyData([...endpoints,direction]);
    if (!byConnection.has(signature)) byConnection.set(signature,[from,to,unit.id,"",direction]);
  }
  if (byConnection.size!==source.counts.edges) return null;
  const section=stagedLinks(inventory,units,{connections:[...byConnection.values()]});
  return mergeStagedTopology(source,inventory,[section]);
}

function nodeRow(raw,position,groupCount) {
  const row=typeof raw==="string" ? [raw] : raw;
  if (!rows(row,1,3) || !label(row[0]))
    throw Error(`Node ${position} needs a non-empty label up to 160 characters.`);
  const [name,choice="roundrect",parent=null]=row;
  const grouped=row.length===2 && typeof choice==="number";
  const shape=grouped ? "roundrect" : choice, group=grouped ? choice : parent;
  if (!nodeShapes.has(shape)) throw Error(`Node ${position} has an unsupported shape.`);
  if (group!==null && !index(group,groupCount)) throw Error(`Node ${position} names an unknown group.`);
  return {name,shape,group};
}

function groupRow(raw,position,groupCount) {
  const row=typeof raw==="string" ? [raw] : raw;
  if (!rows(row,1,2) || !label(row[0]))
    throw Error(`Group ${position} needs a non-empty label up to 160 characters.`);
  const [name,parent=null]=row;
  if (parent!==null && !index(parent,groupCount)) throw Error(`Group ${position} names an unknown parent group.`);
  return {name,parent};
}

function edgeRow(row,position,nodeCount) {
  if (!rows(row,2,4)) throw Error(`Connection ${position} needs source and target numbers, with an optional caption and direction.`);
  const [source,target,caption="",direction="directed"]=row;
  if (!index(source,nodeCount) || !index(target,nodeCount))
    throw Error(`Connection ${position} names an unknown node number.`);
  if (typeof caption!=="string" || caption.length>160 || !edgeDirections.includes(direction))
    throw Error(`Connection ${position} has an invalid caption or direction.`);
  return {source,target,caption,direction};
}

function verifyDeclarations(groups,nodes,edges) {
  const occupied = new Set(nodes.flatMap(({group})=>group===null ? [] : [group]));
  for (const {parent} of groups) if (parent!==null) occupied.add(parent);
  for (const [i,group] of groups.entries()) {
    const position=i+1, seen=new Set([position]);
    let parent=group.parent;
    while (parent!==null) {
      if (seen.has(parent)) throw Error(`Group ${position} has a cyclic parent chain.`);
      seen.add(parent);
      parent=groups[parent-1].parent;
    }
    if (!occupied.has(position)) throw Error(`Group ${position} has no declared members.`);
  }
  const links=new Set();
  for (const [i,{source,target,direction,caption}] of edges.entries()) {
    const endpoints=direction==="directed" ? [source,target] : [Math.min(source,target),Math.max(source,target)];
    const identity=stringifyData([...endpoints,direction,caption]);
    if (links.has(identity)) throw Error(`Connection ${i+1} duplicates a declared relationship.`);
    links.add(identity);
  }
}

function compileTopology(blank,proposal,limits) {
  blank=validate(blank);
  if (blank.nodes.length || blank.edges.length || !blank.EditorParams.editable)
    throw Error("This topology plan requires a blank editable diagram.");
  if (!record(proposal) || Object.keys(proposal).some(name=>!topologyFields.has(name)) ||
      !Object.hasOwn(proposal,"nodes") || !Object.hasOwn(proposal,"connections"))
    throw Error("Return a topology with nodes and connections and only the listed optional fields.");
  const {groups:groupRows=[],nodes:nodeRows,connections:edgeRows,direction=blank.LayoutParams.direction,
    publication=false,title=blank.title}=proposal;
  if (!rows(groupRows,0,limits.groups) || !rows(nodeRows,1,limits.nodes-groupRows.length) || !rows(edgeRows,0,limits.edges))
    throw Error(`Use up to ${limits.nodes} total nodes including groups, ${limits.groups} groups, and ${limits.edges} connections.`);
  if (!layoutDirections.includes(direction) || typeof publication!=="boolean" ||
      (Object.hasOwn(proposal,"title") && !label(title)))
    throw Error("Use a supported layout direction, boolean publication choice, and short title.");
  if (edgeRows.length && !blank.InteractionParams.connectable) throw Error("Connection editing is disabled.");

  const groups=groupRows.map((row,i)=>groupRow(row,i+1,groupRows.length));
  const nodes=nodeRows.map((row,i)=>nodeRow(row,i+1,groups.length));
  const edges=edgeRows.map((row,i)=>edgeRow(row,i+1,nodes.length));
  verifyDeclarations(groups,nodes,edges);

  const nodeId = position => "generated-node-"+position;
  const groupId = position => position===null ? null : "generated-group-"+position;
  const buildGroups=groups.map(({name,parent},i)=>{
    const node=newNode(groupId(i+1),name,0,0,"group");
    node.NodeParams.parent=groupId(parent);
    return node;
  });
  const buildNodes=nodes.map(({name,shape,group},i)=>{
    const node=newNode(nodeId(i+1),name,0,0,shape);
    node.NodeParams.parent=groupId(group);
    return node;
  });
  const buildEdges=edges.map(({source,target,caption,direction},i)=>{
    const edge=newEdge("generated-edge-"+(i+1),nodeId(source),nodeId(target));
    edge.label=caption;
    edge.EdgeParams.direction=direction;
    edge.EdgeParams.routing="orthogonal";
    return edge;
  });
  const layout={...blank.LayoutParams,direction,
    ...(blank.LayoutParams.algorithm.startsWith("elk-") && {algorithm:"dagre"}),
    ...(groups.length>0 && {fit_groups:true})};
  const constructed=validate({...blank,title,nodes:[...buildGroups,...buildNodes],edges:buildEdges,LayoutParams:layout});
  const fitted=fitLabels(constructed,null,{expandContainers:false});
  const nestedGroups=buildGroups.filter(group=>group.NodeParams.parent!==null);
  let document, nestedDirection;
  try {
    document=arrange(fitted);
  } catch (error) {
    if (!groupSizeFailure(error) || !groups.length) throw error;
    if (nestedGroups.length && layout.algorithm==="dagre") {
      nestedDirection=["TB","BT"].includes(direction) ? "LR" : "TB";
      const directions=new Map(nestedGroups.map(group=>[key(group.id),nestedDirection]));
      try {
        document=arrange(fitted,null,[],directions);
      } catch (retryError) {
        if (!groupSizeFailure(retryError)) throw retryError;
      }
    }
    if (!document) throw Error("The requested arrangement exceeds the native container dimensions. Split the large group into smaller stages.");
  }
  assertLayerEdit(blank,document);
  return {document,objectives:{nodes:nodes.length,groups:groups.length,connections:edges.length,
    direction,publicationRequested:publication,...(nestedDirection && {nestedDirection})}};
}

export function compileAgentTopology(blank,proposal) {
  return compileTopology(blank,proposal,inferredLimits);
}

export function compilePreparedTopology(blank,prepared) {
  if (!record(prepared) || prepared.format!==preparedTopologyFormat)
    throw Error("Use the prepared topology format in an explicit user request.");
  const {format,...proposal}=prepared;
  return compileTopology(blank,proposal,preparedTopologyLimits);
}
