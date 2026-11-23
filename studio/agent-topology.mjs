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
const directionWords={
  undirected:/\b(?:undirected|non[- ]directional|unoriented|without arrowheads?)\b/iu,
  bidirectional:/\b(?:bidirectional|two[- ]way|both ways|in both directions|each other|reciprocal)\b|↔|<->/iu,
};
const topologyFields = new Set(["nodes","connections","groups","direction","publication","title"]);

const record = value => value !== null && typeof value === "object" &&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
const label = value => typeof value === "string" && value.trim() && value.length <= 160;
const index = (value,size) => Number.isSafeInteger(value) && value >= 1 && value <= size;
const rows = (value,min,max) => Array.isArray(value) && value.length >= min && value.length <= max;
const groupSizeFailure = error => /Invalid NodeParams\.(?:width|height)$/.test(error.message);
const dagreIntersectionFailure = error => error.message==="Not possible to find intersection inside of the rectangle";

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

const sourcePattern = (name,flags="gu") => new RegExp(
  "(?<![\\p{L}\\p{N}_])"+name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{N}_])",flags);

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
  const units=[], paragraphStarts=new Set();
  for (const paragraph of request.trim().split(/\r?\n[^\S\r\n]*\r?\n/u)) {
    const sentences=paragraph.split(/(?:\r?\n+|(?<=[.!?;])\s+)/u).map(sentence=>sentence.trim()).filter(Boolean);
    if (sentences.length) paragraphStarts.add(units.length+1);
    for (const sentence of sentences) units.push([units.length+1,sentence]);
  }
  const notes=/^(?:the )?(?:(?:[\p{L}-]+)\s+){0,3}(?:notes|requirements|instructions)\s+(?:give|list|specify|describe|define)\s+(?:all|every)\s+(?:one[- ]way|directed)\s+(?:connections?|links?|relationships?|handoffs?|arrows?|edges?)[.!?;]*$/iu;
  const declaration=/^(?:all|every)\s+(?:connections?|links?|relationships?|handoffs?|arrows?|edges?)\s+(?:are|is|must be)\s+(?:one[- ]way|directed)[.!?;]*$|^(?:use|draw|show|include)\s+only\s+(?:one[- ]way|directed)\s+(?:connections?|links?|relationships?|handoffs?|arrows?|edges?)[.!?;]*$/iu;
  const directionRequirement=units.find(([,sentence])=>notes.test(sentence) || declaration.test(sentence))?.[0];
  const alternate=/\b(?:two[- ]way|both ways|in both directions|undirected|bidirectional|double[- ]headed)\b|↔|<->/iu;
  return {request,counts,units,title,paragraphStarts,
    ...(directionRequirement && !alternate.test(request) && {directionRequirement})};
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
  const listed=listedComponents(source,proposedGroups);
  const groupNames=new Set(proposedGroups.map(({name})=>name));
  const proposedNodes=proposal.nodes.map((row,i)=>{
    // When the model swaps these two JSON values, their types identify each field.
    if (Array.isArray(row) && row.length===3 && index(row[1],groupRows.length)) {
      if (nodeShapes.has(row[2])) row=[row[0],row[2],row[1]];
      else if (groupNames.has(row[2]) && listed?.has(row[0])) row=[row[0],listed.get(row[0])];
    }
    return nodeRow(row,i+1,groupRows.length);
  });
  for (const names of [proposedGroups,proposedNodes]) {
    const seen=new Set();
    for (const {name} of names) {
      if (!sourcePattern(name).test(source.request))
        throw Error(`Use exact names from the request. "${name}" was not found.`);
      if (seen.has(name)) throw Error(`Use a distinct name for every item. "${name}" was repeated.`);
      seen.add(name);
    }
  }
  const supplied=new Set(proposedNodes.map(({name})=>name));
  const omitted=listed && [...supplied].every(name=>listed.has(name)) ?
    [...listed].filter(([name])=>!supplied.has(name)).map(([name,group])=>({name,group,shape:"roundrect"})) : [];
  for (const node of omitted) proposedNodes.push(node);
  enforceCount(source.counts.nodes,proposedNodes.length,"components");
  const {parents:owners,requirements:containment,memberLists}=statedParents(source.units,proposedGroups,proposedNodes);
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
  const inventory={nodes,groups,ownershipCorrections,listedComponentRepairs:omitted.length,dropTitle,containment,memberLists,proposal:{
    ...proposal,
    groups:groups.map(({name,parent})=>parent===null ? name : [name,parent]),
    nodes:nodes.map(({name,shape,group})=>group===null ? [name,shape] : [name,shape,group]),
  }};
  if (source.directionRequirement) {
    inventory.directionRequirement=source.directionRequirement;
    inventory.simpleDirectedRows=!relationshipAppearanceRequested(source,inventory);
  }
  const globalStyle=/^(?:(?:all|every) (?:links?|edges?|connections?|arrows?|relationships?) (?:are|is|must be) .+|(?:use|draw|show|include) only [\p{L} -]+ (?:links?|edges?|connections?|arrows?|relationships?))[.!?;]*$/iu;
  inventory.globalDirections=new Set(Object.keys(directionWords).filter(direction=>source.units.some(([,sentence])=>
    globalStyle.test(sentence) && !namedMentions(sentence,[...nodes,...groups]).length &&
    unqualifiedSource(sentence) && directionWords[direction].test(sentence))));
  return inventory;
}

// Recover omissions only from a complete inventory of explicitly listed components.
// The list parser is deliberately limited to flat, unqualified containment.
function literalGroupList(sentence) {
  const match=/^(?:the\s+)?(.+?)\s+(?:contains|houses|comprises|owns)\s+(.+?)[.!?;]*$/iu.exec(sentence);
  if (!match || !unqualifiedSource(match[1]) ||
      /\b(?:currently|generally|occasionally|often|sometimes|typically|usually)\s*$/i.test(match[1])) return null;
  return match;
}
const inventoryName=/^[\p{L}\p{N}][\p{L}\p{N}_'’\p{Pd} ]*$/u;

function listedComponents(source,groups) {
  const {counts}=source;
  if (counts.nodes===null || counts.groups===null) return null;
  const lists=new Map(), possibleGroups=new Map(groups.map(({name},index)=>[name,index+1]));
  for (const [,sentence] of source.units) {
    const match=literalGroupList(sentence);
    if (!match || !possibleGroups.has(match[1])) continue;
    const [,name,members]=match;
    if (lists.has(name)) return null;
    const names=members.split(/\s*,\s*(?:and\s+)?|\s+and\s+/iu);
    if (names.some(child=>!label(child) || possibleGroups.has(child) ||
        !inventoryName.test(child) ||
        /\b(?:as an?|with an?|except|including|or|inside)\b/i.test(child))) return null;
    lists.set(name,names);
  }
  const nameToGroup=new Map();
  for (const [group,members] of lists) for (const name of members) {
    if (nameToGroup.has(name)) return null;
    nameToGroup.set(name,possibleGroups.get(group));
  }
  return lists.size===counts.groups && nameToGroup.size===counts.nodes ? nameToGroup : null;
}

function outlineMembership(source) {
  // A colon is just punctuation without an explicit container declaration.
  const headers=source.units.filter(([,sentence])=>
    (/\b(?:as|are)\s+(?:named\s+)?(?:groups?|containers?|swimlanes?)\b/i.test(sentence) ||
      containerCountDirective.test(sentence)) &&
    unqualifiedSource(sentence) && !/\b(?:at (?:least|most)|up to|approximately)\b/i.test(sentence));
  if (!headers.length) return null;
  const counts=new Set(source.counts.groups===null ? [] : [source.counts.groups]);
  for (const [,sentence] of headers) for (const word of sentence.match(/\b[\p{L}\p{N}]+\b/gu)??[]) {
    const count=roleCount(word);
    if (count) counts.add(count);
  }
  if (counts.size!==1) return null;
  const [number]=counts;
  if (number<1 || number>stagedTopologyLimits.groups) return null;
  const descriptors=new Set(headers.flatMap(([,sentence])=>{
    const role=/\bnamed\s+(sections|areas|groups|containers|swimlanes)\b/i.exec(sentence);
    return role ? [role[1].toLowerCase().slice(0,-1)] : [];
  }));
  const descriptor=descriptors.size===1 ? [...descriptors][0] : null;
  const entries=source.units.map(([id,sentence])=>{
    const heading=/^([^:]+):\s*(.+?)[.!?;]*$/u.exec(sentence);
    const match=heading ?? literalGroupList(sentence);
    if (!match) return null;
    let name=match[1].trim();
    // In an explicitly named section list, the article and repeated lower-case
    // role mark "the [name] section" as prose around the title.
    if (!heading && descriptor && /^the\s+/i.test(sentence) && name.endsWith(" "+descriptor))
      name=name.slice(0,-descriptor.length-1).trim();
    const members=match[2].split(/\s*,\s*(?:and\s+)?/iu).map(member=>member.trim());
    // Without a serial comma, the final conjunction could be part of a title.
    // Split only when both names are independently attested outside the list.
    const last=members.at(-1), parts=last.split(/\s+and\s+/iu);
    if (parts.length>1) {
      const others=source.units.filter(([other])=>other!==id).map(([,wording])=>wording);
      const combined=sourcePattern(last,"iu");
      if (parts.length!==2 || others.some(line=>combined.test(line)) ||
          !parts.every(part=>others.some(line=>sourcePattern(part,"iu").test(line)))) return null;
      members.splice(-1,1,...parts);
    }
    if (!label(name) || !inventoryName.test(name) || members.length<2 ||
        members.some(child=>!label(child) || !inventoryName.test(child) ||
          /\b(?:except|excluding|including|optional|or|inside|as an?)\b/i.test(child))) return null;
    return {id,name,members};
  });
  const first=entries.findIndex(entry=>entry && entry.id>headers[0][0]);
  if (first<0 || entries[first+number]) return null;
  const block=entries.slice(first,first+number);
  if (block.length!==number || block.some(entry=>!entry)) return null;
  const groups=block.map(({name})=>({name}));
  const names=new Set(groups.map(({name})=>name));
  if (names.size!==groups.length || names.has(source.title)) return null;
  const listed=new Map();
  for (const [i,{members}] of block.entries()) for (const member of members) {
    if (names.has(member) || listed.has(member)) return null;
    listed.set(member,i+1);
  }
  if (listed.size+groups.length>stagedTopologyLimits.nodes ||
      (source.counts.nodes!==null && listed.size!==source.counts.nodes)) return null;
  return {groups,listed,block};
}

export function recoverClosedInventory(source,{outlineOnly=false}={}) {
  const {counts}=source;
  const outline=outlineMembership(source);
  const groups=outline?.groups??[], groupRequirements=new Set(outline?.block.map(({id})=>id));
  if (!outline) {
    if (outlineOnly || !counts.nodes || !counts.groups) return null;
    for (const [id,sentence] of source.units) {
      const match=literalGroupList(sentence);
      if (!match) continue;
      const name=match[1];
      if (name===source.title || !label(name) || /^the\s+/i.test(sentence) || !positiveDirection(name) ||
          !inventoryName.test(name)) return null;
      groups.push({name});
      groupRequirements.add(id);
    }
    if (groups.length!==counts.groups) return null;
  }
  const listed=outline?.listed??listedComponents(source,groups);
  if (!listed || [...listed.keys()].some(name=>/^(?:a|an|the)\s+/i.test(name))) return null;
  const named=[...groups,...[...listed.keys(),...(source.title ? [source.title] : [])].map(name=>({name}))];
  const orientations={"left to right":"LR","right to left":"RL","top to bottom":"TB","bottom to top":"BT"};
  const appearance=/\b(?:shapes?|shaped|icons?|symbols?|rectangles?|roundrect|ellipses?|diamonds?|circles?|ovals?|squares?|rhombus|database|cylinder|hexagon|octagon|terminator|subprocess|cloud|appearance|layout|orientation|typography|fonts?|styles?|styling|themes?|palettes?|colou?rs?|fill|stroke|borders?|background|foreground|bold|italics?|serif|opacity|gradient|red|green|blue|yellow|teal|orange|purple|black|white|gray|grey|portrait|landscape|left to right|right to left|top to bottom|bottom to top)\b/i;
  let direction;
  for (const [id,sentence] of source.units) {
    if (groupRequirements.has(id)) continue;
    const wording=outsideNames(sentence,named).replace(
      /\bexactly\s+\d{1,4}\s+(?:(?:named|editable|directed|typed)\s+)*(?:components|nodes|boxes|steps|shapes|groups|containers|swimlanes)\b/gi,"").trim();
    const words=wording.toLowerCase().replaceAll("-"," ");
    const orientation=/^(?:please\s+)?(?:arrange|draw|orient|lay out|use)\s+(?:(?:the diagram|this diagram|a|from)\s+)*(left to right|right to left|top to bottom|bottom to top)(?:\s+(?:layout|flow|orientation))?[.!?;]*$/i.exec(words);
    if (orientation) {
      const next=orientations[orientation[1]];
      if (direction && direction!==next) return null;
      direction=next;
    } else if (appearance.test(words) ||
        (outline && /\b(?:add|include|omit|remove|nest|move|merge)\b[^.!?;]{0,48}\b(?:nodes?|boxes?|components?|groups?|containers?|swimlanes?)\b/i.test(words)))
      return null;
  }
  const inventory=stagedInventory(source,{groups:groups.map(({name})=>name),nodes:[...listed],...(direction && {direction})});
  if (outline) {
    const positions=new Map(inventory.nodes.map(({name},i)=>[name,i+1]));
    for (const {id,members} of outline.block) {
      inventory.containment.add(id);
      inventory.memberLists.set(id,members.map(name=>positions.get(name)));
    }
    inventory.outline=true;
  }
  if (inventory.groups.some(({parent})=>parent!==null) || inventory.nodes.some(({name,group})=>listed.get(name)!==group) ||
      [...groupRequirements].some(id=>!inventory.containment.has(id))) return null;
  return inventory;
}

function namedMentions(sentence,nodes,onAmbiguous) {
  const matches=nodes.flatMap(({name},position)=>Array.from(sentence.matchAll(sourcePattern(name,"giu")),match=>({
    node:position+1,start:match.index,end:match.index+match[0].length,exact:match[0]===name,
  })));
  matches.sort((a,b)=>a.start-b.start || b.end-a.end || a.node-b.node);
  const mentions=[];
  let consumed=0;
  for (let i=0;i<matches.length;) {
    const first=matches[i++];
    if (first.start<consumed) continue;
    const alternatives=[first];
    while (i<matches.length && matches[i].start===first.start && matches[i].end===first.end)
      alternatives.push(matches[i++]);
    consumed=first.end;
    const exact=alternatives.filter(match=>match.exact), eligible=exact.length ? exact : alternatives;
    if (eligible.length===1) {
      const {node,start,end}=eligible[0];
      mentions.push({node,start,end});
    } else onAmbiguous?.(sentence.slice(first.start,first.end));
  }
  return mentions;
}

function outsideNames(sentence,items) {
  let cursor=0, outside="";
  for (const {start,end} of namedMentions(sentence,items)) {
    outside+=sentence.slice(cursor,start)+" ";
    cursor=end;
  }
  return outside+sentence.slice(cursor);
}

function statedParents(units,groups,nodes) {
  const objects=[...groups,...nodes], parents=new Map(),requirements=new Set(),memberLists=new Map();
  const result={parents,requirements,memberLists};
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
        /^\s+(?:contains|owns|houses|comprises)\s+(?:the\s+)?$/i.test(sentence.slice(first.end,entries[1].start)) &&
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
    if (parent===first.node && children.every(child=>child.node>groups.length)) {
      const members=children.map(child=>child.node-groups.length);
      if (new Set(members).size===members.length) memberLists.set(id,members);
    }
    requirements.add(id);
  }
  return result;
}

const bareListSeparator=/^(?:,\s*(?:and)?|and)$/i;
const positiveDirection=value=>!/\b(?:no|not|never|without|rather than|instead of|except|unless|only after|via|through|if|whether|could|might|asks?|expects?)\b/i.test(value);
const directPredicate=value=>positiveDirection(value) &&
  /^(?:(?:also|alone|solely|directly)\s+)?(?:feeds?|calls?|triggers?|controls?|assigns?|suppl(?:y|ies)|go(?:es)? to|(?:is (?:an?|the) input|are (?:separate )?inputs) to|(?:sends?|returns?|routes?|forwards?|suppl(?:y|ies)|pass(?:es)?|delivers?|directs?|writes?|publish(?:es)?|submits?|reports?)(?:\s+[^,;.!?]+)?\s+to)$/i.test(value);
const unqualifiedSource=value=>positiveDirection(value) &&
  !/\b(?:or|before|after|although|while|when|until|because|between|on behalf of|may|can|should|would)\b/i.test(value);
const reversePredicate=value=>unqualifiedSource(value) &&
  /^(?:also\s+)?(?:reads?|consumes?|loads?|(?:receives?|reads?|pulls?|gets?|needs?|draws?)(?:\s+[^,;.!?]+)?\s+from)$/i.test(value);
const coordinatedClause=value=>/^(?:,\s*(?:and\s+)?|and\s+)(.+)$/i.exec(value)?.[1];
const relativeSubject=/^,\s+(?:which|who|that)\s+/i;
const continuedRecipient=value=>{
  if (bareListSeparator.test(value)) return true;
  const clause=coordinatedClause(value);
  if (!clause || !unqualifiedSource(clause) || relativeSubject.test(value)) return false;
  if (directPredicate(clause)) return true;
  return !/\b(?:it|them|him|her|you|us|me)\s+to$/i.test(clause) &&
    /^(?:(?:the|its|their|a|an|another)\s+)?[\p{L}\p{N}_'\u2019\p{Pd}]+(?:\s+[\p{L}\p{N}_'\u2019\p{Pd}]+)?\s+to$/iu.test(clause);
};
const continuedSource=value=>{
  if (bareListSeparator.test(value)) return true;
  const clause=coordinatedClause(value);
  if (!clause || !unqualifiedSource(clause)) return false;
  if (/^from$/i.test(clause) || reversePredicate(clause)) return true;
  // A shared receiver can have a repeated payload, but a new subject or
  // action does not inherit the previous direction.
  return /^(?:another|one|(?:the|its|their|a|an|another)\s+[\p{L}\p{N}_'’\p{Pd}]+|(?:access|approval|authority|permission)\s+to\s+[\p{L}\p{N}_'’\p{Pd}]+)\s+from$/iu.test(clause);
};

const directed=(from,to)=>[from.node,to.node,"directed"];
const endOfSentence=/^[.!?;]*$/;
const smallNumbers=["one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen",
  "fourteen","fifteen","sixteen","seventeen","eighteen","nineteen","twenty"];
const roleCount=value=>/^[1-9][0-9]?$/.test(value) ? Number(value) : smallNumbers.indexOf(value.toLowerCase())+1;

function declaredRoleLinks(mentions,starts,gaps,ends) {
  const first=mentions[0], last=mentions.at(-1);
  if (mentions.length===2 && endOfSentence.test(ends) && unqualifiedSource(starts) &&
      /^(?:the\s+)?[\p{L}\p{N}][\p{L}\p{N}_'’\p{Pd} ]*\s+originates?\s+(?:at|from)$/iu.test(starts) &&
      /^and\s+(?:is|are)\s+(?:received|read|consumed|processed)\s+by$/i.test(gaps[0]))
    return [directed(first,last)];
  if (!/^(?:the)?$/i.test(starts)) return [];
  if (endOfSentence.test(ends) && gaps.slice(1).every(gap=>bareListSeparator.test(gap))) {
    const recipients=/^has\s+(?:(?:the following|these)\s+(?:direct\s+)?recipients|(?:a single|one|the sole)\s+(?:direct\s+)?recipient)\s*:$/i;
    if (recipients.test(gaps[0]) && (mentions.length===2 || /recipients\s*:$/i.test(gaps[0])))
      return mentions.slice(1).map(to=>directed(first,to));
  }
  if (!gaps.slice(0,-1).every(gap=>bareListSeparator.test(gap))) return [];
  const finalGap=gaps.at(-1);
  const roles=/^(is|are)\s+the\s+(sole|[\p{L}]+|[1-9][0-9]?)\s+(?:(?:direct|final)\s+)?recipients?\s+of$/iu.exec(finalGap);
  const inputs=/^(is|are)\s+the\s+(sole|[\p{L}]+|[1-9][0-9]?)\s+(?:documents?|records?|messages?|files?|packets?|reports?|inputs?)$/iu.exec(finalGap);
  if (roles && endOfSentence.test(ends) && (roles[1].toLowerCase()==="is")===(mentions.length===2) &&
      (roles[2].toLowerCase()==="sole" ? 1 : roleCount(roles[2]))===mentions.length-1)
    return mentions.slice(0,-1).map(to=>directed(last,to));
  if (inputs && /^(?:reads?|receives?|consumes?|loads?|process(?:es)?)[.!?;]*$/i.test(ends) &&
      (inputs[1].toLowerCase()==="is")===(mentions.length===2) &&
      (inputs[2].toLowerCase()==="sole" ? 1 : roleCount(inputs[2]))===mentions.length-1)
    return mentions.slice(0,-1).map(from=>directed(from,last));
  return [];
}

// A standalone sentence can witness a fan-in, fan-out, or passive handoff
// when its subject, recipients and connector predicate are all present.
function explicitSentenceLinks(sentence,mentions,following) {
  const [first,...rest]=mentions, last=mentions.at(-1);
  if (!rest.length || new Set(mentions.map(({node})=>node)).size!==mentions.length) return [];
  const starts=sentence.slice(0,first.start).trim();
  const gaps=rest.map(({start},i)=>sentence.slice(mentions[i].end,start).trim());
  const ends=sentence.slice(last.end).trim();
  const roles=declaredRoleLinks(mentions,starts,gaps,ends);
  if (roles.length || !endOfSentence.test(ends)) return roles;
  const chain=()=>rest.map((to,i)=>directed(mentions[i],to));
  if (/^from$/i.test(starts) && gaps.slice(1).every(gap=>bareListSeparator.test(gap))) {
    if (/^(?:,\s*)?(?:the\s+)?consecutive steps are$/i.test(gaps[0])) return chain();
    if (/^(?:,\s*)?(?:the\s+)?(?:processing\s+)?order is$/i.test(gaps[0]) &&
        /^(?:connect|link)\s+(?:each|every)\s+(?:consecutive|adjacent)\s+pair(?:\s+in\s+(?:that|this)\s+(?:chain|sequence))?[.!?;]*$/i.test(following))
      return chain();
  }
  if (!/^(?:the)?$/i.test(starts)) return [];
  if (reversePredicate(gaps[0].replace(/\s+from both$/i," from")) && gaps.slice(1).every(continuedSource))
    return rest.map(from=>directed(from,first));
  if (directPredicate(gaps[0]) && gaps.slice(1).every(gap=>relativeSubject.test(gap) &&
      directPredicate(gap.replace(relativeSubject,"")))) return chain();
  if (directPredicate(gaps[0].replace(/\s+to both$/i," to")) && gaps.slice(1).every(continuedRecipient))
    return rest.map(to=>directed(first,to));
  if (gaps.slice(0,-1).every(gap=>bareListSeparator.test(gap))) {
    const predicate=gaps.at(-1).replace(/^(?:all|both|each)\s+/i,"");
    if (directPredicate(predicate)) return mentions.slice(0,-1).map(from=>directed(from,last));
    if (reversePredicate(predicate)) return mentions.slice(0,-1).map(to=>directed(last,to));
  }
  return [];
}

function precedingRoleLink(sentence,mentions,previous,id,nodes) {
  if (mentions.length!==1 || !previous?.closed || previous.id!==id-1 || previous.arrows.length!==1 ||
      previous.arrows[0][2]!=="directed") return null;
  const [target]=mentions;
  const starts=sentence.slice(0,target.start).trim();
  const role=/^the\s+(former|latter)\s+(.+)$/i.exec(starts);
  if (!role || !unqualifiedSource(role[2]) || !directPredicate(role[2]) ||
      !endOfSentence.test(sentence.slice(target.end).trim())) return null;
  const antecedents=namedMentions(previous.sentence,nodes);
  if (antecedents.length!==2 || antecedents[0].node===antecedents[1].node) return null;
  const [from,to]=previous.arrows[0];
  if (antecedents.some(({node})=>node!==from&&node!==to)) return null;
  const noun=antecedents[role[1].toLowerCase()==="former" ? 0 : 1];
  return noun.node===target.node ? null : directed(noun,target);
}

const cardinalWord="(?:[1-9][0-9]?|"+smallNumbers.join("|")+")";
const containerCountDirective=new RegExp("^(?:please\\s+)?(?:use|draw|create|include|show|make)\\s+(?:exactly\\s+)?"+
  cardinalWord+"\\s+(?:(?:named|labell?ed|distinct|separate|editable)\\s+)*(?:groups?|containers?|swimlanes?)[.!?;]*$","iu");
const cohortRole="[\\p{L}][\\p{L}\\p{Pd}]*";
const roleQualifier="(?:(?:separate|distinct|named)\\s+)?";
const demonstrativeCohort=new RegExp("^(each|both|all)(?:\\s+("+cardinalWord+"))?\\s+of\\s+(?:those|these)"+
  "(?:\\s+("+cardinalWord+"))?\\s+("+cohortRole+")\\s+","iu");
const plainCohort=new RegExp("^each\\s+(?:of\\s+the\\s+("+cardinalWord+")\\s+|(?!of\\b))("+cohortRole+")\\s+","iu");
const countedRecipients=new RegExp("^(.+\\bto)\\s+(?:the\\s+)?("+cardinalWord+")\\s+("+cohortRole+")\\s*:$","iu");
const beforeCohort=new RegExp("^the\\s+("+cardinalWord+")\\s+"+roleQualifier+
  "("+cohortRole+")\\s+are\\s*:?$","iu");
const afterCohort=new RegExp("^(?:as|are\\s+the)\\s+("+cardinalWord+")\\s+"+roleQualifier+
  "("+cohortRole+")[.!?;]*$","iu");

function precedingCohort(previous,objects) {
  if (!previous) return null;
  const mentions=namedMentions(previous,objects);
  if (mentions.length<2) return null;
  const before=previous.slice(0,mentions[0].start).trim();
  const after=previous.slice(mentions.at(-1).end).trim();
  const header=endOfSentence.test(after) && beforeCohort.exec(before);
  const trailer=afterCohort.exec(after);
  // A following count and role can label a list directly or after a named actor
  // and a single affirmative action. We use no direction from that action.
  const action=previous.slice(mentions[0].end,mentions[1].start).trim();
  const assigned=trailer && /^as\b/i.test(after) && /^\p{L}+$/u.test(action) &&
    unqualifiedSource(action) && !bareListSeparator.test(action) &&
    !/^(?:rejects?|excludes?|denies?|omits?|remove[sd]?|replaces?)$/i.test(action) && /^(?:the)?$/i.test(before);
  const declaration=header || trailer;
  if (!declaration || (!header && !assigned && before && !/^the$/i.test(before))) return null;
  const members=assigned ? mentions.slice(1) : mentions;
  if (members.length<2 || roleCount(declaration[1])!==members.length ||
      new Set(members.map(({node})=>node)).size!==members.length ||
      !members.slice(1).every((member,i)=>bareListSeparator.test(previous.slice(members[i].end,member.start).trim())))
    return null;
  return {members,role:declaration[2].toLowerCase()};
}

function cohortReference(sentence) {
  const demonstrative=demonstrativeCohort.exec(sentence);
  if (demonstrative) {
    const [prefix,quantifier,beforeCount,afterCount,role]=demonstrative;
    return {length:prefix.length,quantifier:quantifier.toLowerCase(),beforeCount,afterCount,role:role.toLowerCase()};
  }
  const plain=plainCohort.exec(sentence);
  if (!plain) return null;
  const [prefix,afterCount,role]=plain;
  return {length:prefix.length,quantifier:"each",afterCount,role:role.toLowerCase(),allowSuffix:true};
}

// Accept lexical equality and regular single-word English inflections.
// The role names a known set. Its wording never establishes a direction.
function pluralRole(word) {
  if (/[^aeiou]y$/i.test(word)) return word.slice(0,-1)+"ies";
  return word+(/(?:s|x|z|ch|sh)$/i.test(word) ? "es" : "s");
}
const sameRole=(left,right)=>left===right || pluralRole(left)===right || pluralRole(right)===left;
const labelRole=value=>value.match(/(?:^|\s)([\p{L}][\p{L}\p{Pd}]*)$/u)?.[1].toLowerCase();
const incompleteList=/\b(?:among others|at least|at most|up to|for example|such as|including|possibly|optionally|related|etc|only|except|excluding)\b/i;

function precedingRecipients(previous,objects,role) {
  if (!previous) return null;
  const [sender,...members]=namedMentions(previous,objects);
  if (members.length<2) return null;
  const before=previous.slice(0,sender.start).trim();
  const after=previous.slice(members.at(-1).end).trim();
  if (!/^(?:the|for(?:\s+[\p{L}\p{Pd}]+){1,5},(?:\s+the)?)?$/iu.test(before) ||
      !unqualifiedSource(before) || incompleteList.test(before)) return null;
  if (!endOfSentence.test(after) &&
      (!/^as\s+(?:specified|recorded|selected|listed)\s+(?:in|on|by)(?:\s+[\p{L}\p{Pd}]+){1,6}[.!?;]*$/iu.test(after) ||
       !unqualifiedSource(after) || incompleteList.test(after) || /\band\b/i.test(after))) return null;
  const wording=previous.slice(sender.end,members[0].start).trim();
  const counted=countedRecipients.exec(wording);
  if (counted && (roleCount(counted[2])!==members.length || !sameRole(counted[3].toLowerCase(),role))) return null;
  const predicate=counted ? counted[1] : wording;
  if (!unqualifiedSource(predicate) || incompleteList.test(predicate) ||
      !(directPredicate(predicate) ||
        /^(?:releases?|dispatch(?:es)?|distributes?)\s+[^,;.!?]+\s+to$/i.test(predicate))) return null;

  let coordination;
  for (const [i,member] of members.slice(1).entries()) {
    const separator=previous.slice(members[i].end,member.start).trim();
    if (separator==="," && !coordination) continue;
    const join=/^,?\s*(and|or)$/i.exec(separator)?.[1]?.toLowerCase();
    if (!join || coordination && coordination!==join) return null;
    coordination=join;
  }
  if (new Set([sender.node,...members.map(({node})=>node)]).size!==members.length+1) return null;
  const roleSuffix=({start,end})=>labelRole(previous.slice(start,end));
  const suffix=roleSuffix(members[0]);
  if (!suffix || !sameRole(suffix,role) || !members.every(member=>roleSuffix(member)===suffix)) return null;
  // A disjunction can establish every possible named recipient for a later
  // "each" clause. This resolver emits no arrows from the disjunction itself.
  return {members,role:suffix};
}

const recordHandoff=/^(?:files?|logs?|records?|registers?|deposits?)\s+[^,;.!?]+\s+in$/i;
const contributeHandoff=/^contributes?(?:\s+[^,;.!?]+)?\s+to$/i;
const explicitCohortDirection=value=>unqualifiedSource(value) && !incompleteList.test(value) &&
  (directPredicate(value) || recordHandoff.test(value) || contributeHandoff.test(value));

function precedingCohortLinks(sentence,reference,previous,objects,nodeCount) {
  const {length,quantifier,beforeCount,afterCount,role,allowSuffix}=reference;
  const declared=precedingCohort(previous,objects);
  const declaration=declared ?? (allowSuffix ? precedingRecipients(previous,objects,role) : null);
  if (!declaration || !sameRole(declaration.role,role) || declaration.members.some(({node})=>node>nodeCount)) return [];
  const expected=declaration.members.length;
  if (quantifier==="both" && expected!==2 ||
      [beforeCount,afterCount].some(count=>count && roleCount(count)!==expected) ||
      beforeCount && quantifier!=="all") return [];
  const mentions=namedMentions(sentence,objects);
  const [target,following]=mentions;
  const memberIds=new Set(declaration.members.map(({node})=>node));
  if (!target || mentions.length>2 || mentions.some(({node,start})=>node>nodeCount || start<length || memberIds.has(node)) ||
      !endOfSentence.test(sentence.slice(mentions.at(-1).end).trim())) return [];

  const predicate=sentence.slice(length,target.start).trim();
  const downstream=explicitCohortDirection(predicate);
  if (!downstream && (!reversePredicate(predicate) || incompleteList.test(predicate))) return [];
  const arrows=declaration.members.map(member=>downstream ? directed(member,target) : directed(target,member));
  if (following) {
    const relative=sentence.slice(target.end,following.start).trim();
    if (!downstream || target.node===following.node || !relativeSubject.test(relative) ||
        !explicitCohortDirection(relative.replace(relativeSubject,""))) return [];
    arrows.push(directed(target,following));
  }
  return arrows;
}

const pairModal="(?:(?:does|did)\\s+not|may|might|could|can|should|would|never)";
const qualifiedPairAction=new RegExp("^"+pairModal+"\\s+","iu");
const pairedObject=new RegExp("^((?:"+pairModal+"\\s+)?[\\p{L}]+(?:\\s+[^,;.!?]+?\\s+for)?)\\s+both"+
  "(?:\\s+("+cohortRole+"))?(?:\\s+with\\s+([^,;.!?]+))?[.!?;]*$","iu");
const pairedSubject=new RegExp("^both\\s+("+cohortRole+")\\s+(.+)$","iu");
const passiveRecord=/^(is|are)\s+(filed|recorded|registered|logged|listed|deposited)\s+in$/i;
const namedContext=/^(?:identif(?:y|ies)|allocates?|prepares?|specif(?:y|ies)|provides?|requests?)\s+[^,;.!?]+\s+for$/i;

const positiveNamedAction=value=>unqualifiedSource(value) && !incompleteList.test(value) &&
  !/^(?:rejects?|excludes?|denies?|ignores?|omits?|replaces?)$/i.test(value) &&
  (/^[\p{L}]+$/u.test(value) || explicitCohortDirection(value));

function namedPair(sentence,objects) {
  if (!sentence) return [];
  const mentions=namedMentions(sentence,objects);
  if (mentions.length<3 || new Set(mentions.map(({node})=>node)).size!==mentions.length) return [];
  const [actor,left,right]=mentions.slice(-3);
  const leading=sentence.slice(0,actor.start).trim();
  const wording=sentence.slice(actor.end,left.start).trim();
  const relative=mentions.length>3;
  if ((relative ? !relativeSubject.test(wording) || !unqualifiedSource(outsideNames(leading,objects)) :
      !/^(?:the)?$/i.test(leading)) ||
      !endOfSentence.test(sentence.slice(right.end).trim()) ||
      !/^,?\s*and$/i.test(sentence.slice(left.end,right.start).trim())) return [];
  const predicate=relative ? wording.replace(relativeSubject,"").trim() : wording;
  if (!positiveNamedAction(predicate)) return [];
  return [left,right];
}

function filedDestination(sentence,objects) {
  if (!sentence) return null;
  const named=namedMentions(sentence,objects);
  const target=named.at(-1), sources=named.slice(0,-1);
  if (!sources.length || !/^(?:the)?$/i.test(sentence.slice(0,sources[0].start).trim()) ||
      !endOfSentence.test(sentence.slice(target.end).trim()) ||
      new Set(named.map(({node})=>node)).size!==named.length ||
      !sources.slice(1).every(({start},i)=>bareListSeparator.test(sentence.slice(sources[i].end,start).trim())))
    return null;
  const filing=passiveRecord.exec(sentence.slice(sources.at(-1).end,target.start).trim());
  if (!filing || (filing[1].toLowerCase()==="is")!==(sources.length===1)) return null;
  return {node:target.node,action:filing[2].toLowerCase()};
}

function adjacentPair(sentence,source,id,objects,nodeCount) {
  if (!/\bboth\b/i.test(sentence)) return null;
  const names=namedMentions(sentence,objects);
  if (names.length!==1) return null;
  const [anchor]=names;
  const leading=sentence.slice(0,anchor.start).trim(), trailing=sentence.slice(anchor.end).trim();
  const object=/^(?:the)?$/i.test(leading) && pairedObject.exec(trailing);
  const subject=endOfSentence.test(trailing) && pairedSubject.exec(leading);
  const subjectAction=subject?.[2]?.replace(qualifiedPairAction,"").replace(/^(is|are)\s+(?:not|never)\s+/i,"$1 ");
  const passive=subjectAction && passiveRecord.exec(subjectAction);
  const fromPair=Boolean(subjectAction && (explicitCohortDirection(subjectAction) || passive?.[1].toLowerCase()==="are"));
  const intoPair=subjectAction && reversePredicate(subjectAction) && !incompleteList.test(subjectAction);
  const objectAction=object?.[1]?.replace(qualifiedPairAction,"");
  const qualifiesObject=object && (explicitCohortDirection(objectAction) || reversePredicate(objectAction) ||
    /^annotates?$/i.test(objectAction) || namedContext.test(objectAction));
  if (!(qualifiesObject || fromPair || intoPair)) return null;
  if (object && objectAction!==object[1] || subject && subjectAction!==subject[2]) return {unresolved:true};

  const role=(subject?.[1] || object?.[2])?.toLowerCase();
  const previous=source.paragraphStarts.has(id) ? null : source.units[id-2]?.[1];
  const pair=namedPair(previous,objects);
  if (!pair.length && passive && previous && !source.paragraphStarts.has(id-1)) {
    const first=filedDestination(source.units[id-3]?.[1],objects), second=filedDestination(previous,objects);
    const older=source.paragraphStarts.has(id-2) ? null : filedDestination(source.units[id-4]?.[1],objects);
    const earlierMatch=older && older.node!==first?.node && older.node!==second?.node &&
      older.action===first?.action && sameRole(labelRole(objects[older.node-1].name)??"",role);
    if (first && second && first.action===second.action && !earlierMatch) pair.push(first,second);
  }
  const members=pair.map(({node})=>node);
  const distinct=new Set([anchor.node,...members]);
  if (anchor.node>nodeCount || distinct.size!==3 || members.some(index=>index>nodeCount ||
      role && !sameRole(labelRole(objects[index-1].name)??"",role)) ||
      object && (!unqualifiedSource([objectAction,object[3]].filter(Boolean).join(" ")) ||
        incompleteList.test(objectAction) || object[3] && incompleteList.test(object[3]))) return {unresolved:true};

  const outward=intoPair || object && (explicitCohortDirection(objectAction) || /^annotates?$/i.test(objectAction));
  const inward=fromPair || object && reversePredicate(objectAction);
  const arrows=outward || inward ? members.map(node=>outward ?
    directed(anchor,{node}) : directed({node},anchor)) : [];
  return {anchor:anchor.node,members,arrows};
}

const roleAfterSubject=new RegExp("^,?\\s*and\\s+both\\s+("+cohortRole+")\\s+(.+)$","iu");
const roleBeforeSubject=new RegExp("^both\\s+("+cohortRole+")\\s+and(?:\\s+the)?$","iu");

function relativeHandoff(wording) {
  if (!relativeSubject.test(wording)) return false;
  const predicate=wording.replace(relativeSubject,"");
  return explicitCohortDirection(predicate) || /^(?:issues?|releases?|produces?|emits?|starts?)$/i.test(predicate);
}

function relativeDestinations(sentence,objects) {
  const mentions=namedMentions(sentence,objects);
  if (mentions.length<3 || new Set(mentions.map(({node})=>node)).size!==mentions.length) return [];
  const [actor,antecedent,...targets]=mentions;
  if (!/^(?:the)?$/i.test(sentence.slice(0,actor.start).trim()) ||
      !positiveNamedAction(sentence.slice(actor.end,antecedent.start).trim()) ||
      !relativeHandoff(sentence.slice(antecedent.end,targets[0].start).trim()) ||
      !endOfSentence.test(sentence.slice(targets.at(-1).end).trim()) ||
      !targets.slice(1).every(({start},i)=>bareListSeparator.test(sentence.slice(targets[i].end,start).trim()))) return [];
  return targets.map(({node})=>({node,span:[antecedent.end,targets.at(-1).end]}));
}

function destinationRoleScope(source,id,objects,units,role) {
  // A role here can name only the destinations of verified statements
  // within the last three numbered requirements in the same paragraph.
  const completed=new Map(units.slice(-3).map(unit=>[unit.id,unit]));
  const matches=({node})=>sameRole(labelRole(objects[node-1].name)??"",role);
  const destinations=new Map(), unverified=new Set();
  for (let distance=1;distance<=3;distance++) {
    const boundary=id-distance+1;
    if (boundary<=1 || source.paragraphStarts.has(boundary)) break;
    const previous=completed.get(boundary-1);
    if (previous?.closed) {
      for (const [,node,direction] of previous.arrows) {
        if (direction==="directed" && matches({node}) && !destinations.has(node))
          destinations.set(node,{requirement:previous.id,node});
      }
    } else {
      const prior=source.units[boundary-2][1];
      // A verified relative clause can establish its own destinations even
      // when another predicate in the sentence still needs interpretation.
      for (const record of relativeDestinations(prior,objects).filter(matches)) {
        if (!destinations.has(record.node))
          destinations.set(record.node,{requirement:boundary-1,...record});
      }
      for (const {node} of namedMentions(prior,objects).filter(matches)) unverified.add(node);
    }
  }
  if (destinations.size!==2 || [...unverified].some(node=>!destinations.has(node))) return [];
  return [...destinations.values()].sort((left,right)=>left.requirement-right.requirement);
}

function coordinatedRoleLinks(sentence,source,id,objects,nodeCount,units) {
  if (!/\bboth\b/i.test(sentence)) return null;
  const mentions=namedMentions(sentence,objects);
  if (mentions.length<2) return null;
  const [literal,target,following]=mentions;
  const leading=sentence.slice(0,literal.start).trim();
  const wording=sentence.slice(literal.end,target.start).trim();
  const before=roleBeforeSubject.exec(leading);
  const after=/^(?:the)?$/i.test(leading) && roleAfterSubject.exec(wording);
  if (!(before || after)) return null;
  const role=(before?.[1] ?? after[1]).toLowerCase();
  const predicate=before ? wording : after[2];
  const outward=explicitCohortDirection(predicate);
  const inward=reversePredicate(predicate) && !incompleteList.test(predicate);
  const ending=sentence.slice(mentions.at(-1).end).trim();
  const relative=following && sentence.slice(target.end,following.start).trim();
  if (!(outward || inward) || mentions.length>3 || !endOfSentence.test(ending) ||
      new Set(mentions.map(({node})=>node)).size!==mentions.length || mentions.some(({node})=>node>nodeCount))
    return {unresolved:true};

  const antecedents=destinationRoleScope(source,id,objects,units,role);
  if (antecedents.length!==2 || antecedents.some(({node})=>node>nodeCount || mentions.some(mention=>mention.node===node)))
    return {unresolved:true};
  const subjects=[literal,...antecedents];
  const handoffs=subjects.map(member=>outward ? directed(member,target) : directed(target,member));
  if (following && (!outward || !relativeHandoff(relative))) return {unresolved:true};
  const continuationArrows=following ? [directed(target,following)] : [];
  return {arrows:[...handoffs,...continuationArrows],evidence:{
    role,antecedents,subject:{end:target.end,arrows:handoffs},
    ...(following && {relative:{start:target.end,arrows:continuationArrows}}),
  }};
}

function confirmation(source,id,sentence,span,labels) {
  const names=labels.length>1 ? labels.slice(0,-1).join(", ")+" and "+labels.at(-1) : labels[0];
  const replacement=sentence.slice(0,span[0])+names+sentence.slice(span[1]);
  return source.request.length-sentence.length+replacement.length<=stagedTopologyLimits.request ?
    {requirement:id-1,labels,replacement} : null;
}

// A missing subject or object must not turn an incomplete discourse claim
// into a successful graph. Offer a previous named set for explicit review.
function unresolvedPronoun(sentence,source,id,objects,nodeCount,mentions) {
  if (!mentions.length) return null;
  const pronoun=/^(?:it|this (?:step|component|stage|node))\b/iu.exec(sentence);
  const pair=/\bboth\s+of\s+(?:(?:those|these)\s+[\p{L}\p{Pd}]+|them)\b/iu.exec(sentence);
  const reference=pronoun??pair;
  if (!reference || pair && mentions.length!==1 || mentions.some(({start,end})=>
    reference.index<end && start<reference.index+reference[0].length)) return null;
  const wording=outsideNames(sentence,objects);
  if (!(relationshipWording.test(wording) || /\b(?:needs?|requires?)\b/iu.test(wording))) return null;
  const result={unresolved:true,explanation:`Replace “${reference[0]}” with the component names it refers to.`};
  const prior=!source.paragraphStarts.has(id) && source.units[id-2]?.[1];
  if (!prior || !unqualifiedSource(outsideNames(prior,objects)) || incompleteList.test(prior)) return result;
  const previous=namedMentions(prior,objects);
  let candidates=[];
  if (pronoun && previous.length===1) candidates=previous;
  if (pair && previous.length===3) {
    const [actor,left,right]=previous;
    const predicate=prior.slice(actor.end,left.start).trim();
    if (/^(?:the)?$/iu.test(prior.slice(0,actor.start).trim()) && predicate &&
        !bareListSeparator.test(predicate) && /^,?\s*and(?:\s+the)?$/iu.test(prior.slice(left.end,right.start).trim()) &&
        endOfSentence.test(prior.slice(right.end).trim())) candidates=[left,right];
  }
  if (!candidates.length || new Set(candidates.map(({node})=>node)).size!==candidates.length ||
      candidates.some(({node})=>node>nodeCount || mentions.some(mention=>mention.node===node))) return result;
  const suggestion=confirmation(source,id,sentence,[reference.index,reference.index+reference[0].length],
    candidates.map(({node})=>objects[node-1].name));
  return suggestion ? {...result,suggestion} : result;
}

const countedSubject=new RegExp("^all\\s+("+cardinalWord+")\\s+","iu");
function countedSubjectLinks(sentence,source,id,objects,nodeCount) {
  const prefix=countedSubject.exec(sentence);
  if (!prefix) return null;
  const expected=roleCount(prefix[1]), mentioned=namedMentions(sentence,objects);
  if (expected<2 || !mentioned.length || mentioned.length>2 ||
      mentioned.some(({node})=>node>nodeCount) || !endOfSentence.test(sentence.slice(mentioned.at(-1).end).trim())) return null;
  const [first,last]=mentioned;
  const leading=sentence.slice(prefix[0].length,first.start).trim();
  const actor=last && /\s+and(?:\s+the)?$/i.exec(leading);
  if (last && !actor) return null;
  const phrase=actor ? leading.slice(0,actor.index) : leading;
  const words=phrase.trim().split(/\s+/u);
  const matches=[];
  for (let length=1;length<=Math.min(4,words.length);length++) {
    const role=words.slice(0,length).join(" ").toLowerCase();
    if (!/^[\p{L}\p{Pd} ]+$/u.test(role) || actor && length!==words.length) continue;
    const predicate=actor ? sentence.slice(first.end,last.start).trim() : words.slice(length).join(" ");
    const forward=explicitCohortDirection(predicate) || /^(?:files?|logs?|writes?)\s+(?:in|into)$/i.test(predicate);
    if (forward || reversePredicate(predicate) && !incompleteList.test(predicate)) matches.push({role,forward});
  }
  if (matches.length!==1) return null;
  const [{role,forward}]=matches;
  // A matching count on its own cannot turn unrelated nouns into members.
  // Bind only a closed name class whose every member is cited in this paragraph.
  const nameRole=role.replace(/\s+(?:nodes|shapes|boxes|components)$/i,"");
  const terms=nameRole.split(" ");
  const compatible=objects.map(({name},i)=>({node:i+1,
    ending:name.toLowerCase().split(/\s+/u).slice(-terms.length)})).filter(({ending})=>
    ending.length===terms.length && ending.slice(0,-1).every((word,i)=>word===terms[i]) && sameRole(ending.at(-1),terms.at(-1)));
  const unresolved={unresolved:true,
    explanation:`Name the ${expected} ${role} explicitly so Studio can verify every endpoint.`};
  if (compatible.length!==expected || compatible.some(({node})=>node>nodeCount || mentioned.some(item=>item.node===node))) {
    const prior=!source.paragraphStarts.has(id) && source.units[id-2]?.[1];
    if (!prior || !unqualifiedSource(outsideNames(prior,objects)) || incompleteList.test(prior)) return unresolved;
    const previous=namedMentions(prior,objects);
    const arrows=explicitSentenceLinks(prior,previous,"");
    const singleSender=arrows.length && new Set(arrows.map(([from])=>from)).size===1;
    const members=singleSender ? arrows.map(([,to])=>to) : relativeDestinations(prior,objects).map(({node})=>node);
    if (members.length!==expected || new Set(members).size!==expected ||
        members.some(node=>node>nodeCount || mentioned.some(item=>item.node===node))) return unresolved;
    const labels=members.map(node=>objects[node-1].name);
    const tokens=[...sentence.slice(prefix[0].length).matchAll(/\S+/gu)];
    const final=tokens[role.split(" ").length-1];
    const end=prefix[0].length+final.index+final[0].length;
    const suggestion=confirmation(source,id,sentence,[0,end],labels);
    return suggestion ? {...unresolved,suggestion} : unresolved;
  }
  const memberIds=new Set(compatible.map(({node})=>node)), witnesses=new Map();
  for (let prior=id-1;prior>0 && !source.paragraphStarts.has(prior+1);prior--) {
    const previous=source.units[prior-1][1];
    if (!unqualifiedSource(outsideNames(previous,objects)) || incompleteList.test(previous)) continue;
    for (const {node,start,end} of namedMentions(previous,objects)) if (memberIds.has(node) && !witnesses.has(node))
      witnesses.set(node,{node,requirement:prior,span:[start,end]});
  }
  if (witnesses.size!==expected) return unresolved;
  const target=last??first, antecedents=compatible.map(({node})=>witnesses.get(node));
  const subjects=actor ? [...antecedents,first] : antecedents;
  const arrows=subjects.map(subject=>forward?directed(subject,target):directed(target,subject));
  return {arrows,evidence:{role,antecedents,subject:{end:target.end,arrows}}};
}

function declaredLeadingLink(sentence,mentions) {
  if (mentions.length<3) return null;
  const [from,to,next]=mentions;
  // An unsupported relative predicate cannot turn its receiver into another
  // recipient of the first clause. Preserve the independently stated arrow.
  const qualifier=sentence.slice(to.end,next.start).trim();
  const prefix=sentence.slice(0,from.start).trim();
  const predicate=sentence.slice(from.end,to.start).trim();
  return /^(?:the)?$/i.test(prefix) && unqualifiedSource(predicate) && directPredicate(predicate) &&
    relativeSubject.test(qualifier) && from.node!==to.node ? directed(from,to) : null;
}

// Keep separate authored clauses separate even when they share a sentence.
// A relative subject can bind only to a single immediately preceding object.
// Unknown predicates stay open for interpretation inside their own source span.
function namedClauseFrames(sentence,mentions) {
  if (mentions.length<3 || !/^(?:the)?$/i.test(sentence.slice(0,mentions[0].start).trim()) ||
      !endOfSentence.test(sentence.slice(mentions.at(-1).end).trim())) return [];
  const frames=[];
  let subjects=[mentions[0]], start=0, predicateStart=mentions[0].end;
  let targets=[], predicate="";
  const finish=end=>{
    if (!targets.length) return false;
    const members=[...subjects,...targets].map(({node})=>node);
    if (new Set(members).size!==members.length) return false;
    const outward=explicitCohortDirection(predicate);
    const inward=reversePredicate(predicate) && !incompleteList.test(predicate);
    if (!outward && !inward && (!unqualifiedSource(predicate) || incompleteList.test(predicate) ||
        !/^[\p{L}]+(?:\s+[\p{L}'’-]+){0,5}$/u.test(predicate))) return false;
    // "A and B [predicate] C and D" has no unique pairwise interpretation.
    if (subjects.length>1 && targets.length>1) return false;
    const pairs=subjects.flatMap(from=>targets.map(to=>[from.node,to.node]));
    frames.push({span:[start,end],predicateSpan:[predicateStart,targets[0].start],pairs,
      needsInterpretation:!outward && !inward && relationshipWording.test(predicate),
      arrows:outward || inward ? pairs.map(([a,b])=>[outward?a:b,outward?b:a,"directed"]) : []});
    return true;
  };
  for (let i=1;i<mentions.length;i++) {
    const before=mentions[i-1], current=mentions[i];
    const gap=sentence.slice(before.end,current.start).trim();
    if (relativeSubject.test(gap)) {
      if (targets.length!==1 || !finish(before.end)) return [];
      start=before.end;
      subjects=[before];
      predicateStart=before.end+sentence.slice(before.end,current.start).search(/\S/u)+
        relativeSubject.exec(gap)[0].length;
      predicate=gap.replace(relativeSubject,"");
      targets=[current];
    } else if (bareListSeparator.test(gap)) {
      const next=mentions[i+1];
      const after=next && sentence.slice(current.end,next.start).trim();
      // A list member becomes a new subject only when a fresh predicate
      // follows it. Relative clauses and pronouns don't introduce a new subject.
      if (targets.length && after && !bareListSeparator.test(after) && !relativeSubject.test(after) &&
          !continuedRecipient(after) && !continuedSource(after) && !/^(?:,|and\b)/i.test(after)) {
        if (!finish(before.end)) return [];
        start=current.start;
        subjects=[current];
        targets=[];
        predicateStart=current.end;
      } else if (targets.length) targets.push(current);
      else { subjects.push(current); predicateStart=current.end; }
    } else if (!targets.length) {
      predicate=gap;
      targets=[current];
    } else return [];
  }
  if (!finish(sentence.length) || frames.length<2) return [];
  return frames;
}

function declaredCopySource(sentence,mentions) {
  if (mentions.length!==3 || new Set(mentions.map(({node})=>node)).size!==3) return null;
  const [receiver,record,provider]=mentions;
  const starts=sentence.slice(0,receiver.start).trim();
  const copy=sentence.slice(receiver.end,record.start).trim();
  const supply=sentence.slice(record.end,provider.start).trim();
  // Taking a copy states what is copied. The separate "from" clause also
  // identifies its provider, while the copy's provider stays unresolved.
  if (!/^(?:the)?$/i.test(starts) || !/^(?:takes?|gets?|retrieves?)\s+a\s+copy\s+of$/i.test(copy) ||
      !/^and\s+(?:(?:a|an|the|its)\s+)?(?:(?:separate|additional|raw|backup)\s+)?(?:data|metadata|inputs?|files?|records?|reports?|messages?|packets?)\s+from$/i.test(supply) ||
      !endOfSentence.test(sentence.slice(provider.end).trim())) return null;
  return directed(provider,receiver);
}

const arrowMarks=new Map([["->","directed"],["→","directed"],["<-","directed"],["←","directed"],
  ["<->","bidirectional"],["↔","bidirectional"]]);

function statedArrows(sentence,mentions) {
  if (mentions.length<2) return {arrows:[],closed:false};
  const gaps=mentions.slice(1).map(({start},i)=>sentence.slice(mentions[i].end,start).trim());
  const starts=sentence.slice(0,mentions[0].start).trim();
  const ends=sentence.slice(mentions.at(-1).end).trim();
  const wording=[starts,...gaps,ends].join(" ");
  if (!unqualifiedSource(wording) || /\b(?:possible|potential|optional|hypothetical|consider)\b/i.test(wording))
    return {arrows:[],closed:false};
  const covered=new Set(), arrows=[];
  for (const [i,mark] of gaps.entries()) {
    const direction=arrowMarks.get(mark);
    if (!direction) continue;
    covered.add(i);
    covered.add(i+1);
    const [first,last]=[mentions[i].node,mentions[i+1].node];
    arrows.push(["<-","←"].includes(mark) ? [last,first,direction] : [first,last,direction]);
  }
  const closed=covered.size===mentions.length && /^(?:(?:connect|link|draw)\s*:?)?$/i.test(starts) &&
    endOfSentence.test(ends) && gaps.every(gap=>arrowMarks.has(gap) || bareListSeparator.test(gap));
  return {arrows,closed};
}

export function stagedLinkBatches(source, inventory) {
  const units=[], objects=[...inventory.nodes,...inventory.groups];
  const orderedGroups=source.units.some(([,sentence])=>
    /^(?:connect|link)\s+(?:each|every)\s+(?:listed\s+)?member\s+to\s+(?:its|the)\s+next\s+member\s+(?:in|within)\s+(?:that same|the same|its own)\s+group(?:,\s*one\s+(?:link|connection)\s+per\s+consecutive\s+pair)?[.!?;]*$/i.test(sentence)) &&
    !source.units.some(([,sentence])=>/\b(?:never|do not|no)\b.*\b(?:connect|link|connections?|links?)\b.*\b(?:group|member|within|inside)\b/i.test(sentence));
  for (const [id,sentence] of source.units) {
    if (inventory.containment.has(id)) {
      const members=orderedGroups ? inventory.memberLists.get(id) : null;
      if (members?.length>1) units.push({id,sentence,endpoints:new Set(members),
        arrows:members.slice(1).map((to,i)=>[members[i],to,"directed"]),closed:true});
      continue;
    }
    if (/^(?:(?:do not|never) (?:add|draw|create|show|connect|link|route)|no (?:connections?|links?|edges?|routes?))\b/i.test(sentence)) continue;
    const ambiguous=new Set();
    const mentions=namedMentions(sentence,inventory.nodes,spelling=>ambiguous.add(spelling));
    const endpoints=new Set(mentions.map(({node})=>node));
    if (ambiguous.size) {
      units.push({id,sentence,endpoints,arrows:[],closed:false,unresolvedReference:true,
        explanation:"Use the exact capitalization of "+[...ambiguous].join(", ")+" to distinguish the named components."});
      continue;
    }
    const reference=precedingRoleLink(sentence,mentions,units.at(-1),id,inventory.nodes);
    const cohort=cohortReference(sentence);
    const coordinated=cohort ? null : countedSubjectLinks(sentence,source,id,objects,inventory.nodes.length) ??
      coordinatedRoleLinks(sentence,source,id,objects,inventory.nodes.length,units);
    const pair=cohort || coordinated ? null : adjacentPair(sentence,source,id,objects,inventory.nodes.length);
    const previous=source.paragraphStarts.has(id) ? null : source.units[id-2]?.[1];
    const references=reference ? [reference] : cohort ?
      precedingCohortLinks(sentence,cohort,previous,objects,inventory.nodes.length) : coordinated?.arrows??pair?.arrows??[];
    for (const member of pair?.members??[]) endpoints.add(member);
    for (const [from,to] of references) {
      endpoints.add(from);
      endpoints.add(to);
    }
    const roleWording=cohort && outsideNames(sentence.slice(cohort.length),objects);
    const unresolved=coordinated?.unresolved ? coordinated : !references.length && !pair?.members ?
      unresolvedPronoun(sentence,source,id,objects,inventory.nodes.length,mentions) : null;
    const unresolvedReference=Boolean(unresolved || pair?.unresolved || cohort && !references.length && (relationshipWording.test(roleWording) ||
      /\b(?:contributes?|(?:files?|logs?|records?|registers?|deposits?)\s+[^.!?;]+\s+in)\b/i.test(roleWording)));
    if (endpoints.size<2 && !unresolvedReference && !/\b(?:itself|self[- ]loop)\b/i.test(sentence) &&
        !(endpoints.size && /^the\s+(?:former|latter)\b/i.test(sentence))) continue;
    const {arrows,closed}=unresolvedReference ? {arrows:[],closed:false} : statedArrows(sentence,mentions);
    const written=arrows.length || unresolvedReference ? [] : references.length ? references :
      explicitSentenceLinks(sentence,mentions,source.units[id]?.[1]??"");
    const frames=arrows.length || references.length || unresolvedReference ? [] : namedClauseFrames(sentence,mentions);
    const framed=frames.flatMap(frame=>frame.arrows);
    const partial=arrows.length || written.length || framed.length || unresolvedReference ? null :
      declaredCopySource(sentence,mentions)??declaredLeadingLink(sentence,mentions);
    arrows.push(...(frames.length ? framed : written));
    if (partial) arrows.push(partial);
    const paired=pair?.members && !pair.arrows.length ? {anchor:pair.anchor,members:pair.members} : null;
    units.push({id,sentence,endpoints,arrows,closed:closed || (frames.length ?
      frames.every(frame=>frame.arrows.length) : written.length>0),...(frames.length && {frames}),
      ...(unresolvedReference && {unresolvedReference}),...(unresolved?.explanation && {explanation:unresolved.explanation}),
      ...(unresolved?.suggestion && {suggestion:unresolved.suggestion}),
      ...(paired && {paired}),
      ...(coordinated?.evidence && {roleEvidence:coordinated.evidence})});
  }
  if (!units.length) return [];
  if (units.length>=4 && ((source.counts.edges??0)>48 || inventory.nodes.length>46)) {
    const split=Math.ceil(units.length/2);
    return [units.slice(0,split),units.slice(split)];
  }
  return [units];
}

export function stagedLinksPrompt(inventory,batch,{feedback,retained=false}={}) {
  const labels=inventory.nodes.map(({name})=>name);
  const verified=retained ? batch.flatMap(({id,arrows})=>arrows.map(([a,b,direction])=>[labels[a-1],labels[b-1],id,direction])) : [];
  const pairedReferences=batch.flatMap(({id,paired})=>paired ?
    [[id,labels[paired.anchor-1],paired.members.map(index=>labels[index-1])]] : []);
  const clauseScopes=batch.flatMap(({id,sentence,frames=[]})=>frames.filter(frame=>!frame.arrows.length).map(
    ({span,pairs})=>[id,sentence.slice(...span),pairs.map(([a,b])=>[labels[a-1],labels[b-1]])]));
  return [
    'Extract the relationships expressly stated in these numbered requirements. Return one JSON object with "connections".',
    inventory.simpleDirectedRows ?
      'Every connection must be [source name,target name,requirement number]. The author explicitly requested one-way connections. A row contains exactly three values.' :
      'Each connection is [source name,target name,requirement number,optional caption,optional direction]. Direction defaults to "directed". Other directions are "bidirectional" and "undirected".',
    'Each requirement supplies [number,sentence,eligible names]. Copy both names from that requirement’s eligible names without changing their spelling, case, or spaces. Use the exact supplied caption when present. Keep the arrows and order described by the author.',
    'Use [] when no links are stated. A name occurring elsewhere in the brief is not evidence for this requirement.',
    ...(inventory.simpleDirectedRows ? [] : ["Keep the default directed handoff unless the source expressly describes a two-way or undirected connection."]),
    "Omit relationships inferred from adjacency or containment. Leave the caption field out unless the requirement explicitly names a caption.",
    ...(verified.length ? ["Relationships listed as verified are already preserved. Return only any additional relationship actually stated in the same requirement."] : []),
    ...(pairedReferences.length ? ["A paired reference is [requirement number, anchor, both named members]. Return one directed relationship between the anchor and each member, in one direction indicated by the current sentence. Never connect the members to each other."] : []),
    ...(clauseScopes.length ? ["For each scoped clause, consider only its listed endpoint pairs. Determine direction from the wording."] : []),
    ...(feedback ? ["Correct the rejected relationships: "+feedback] : []),
    stringifyData({requirements:batch.map(({id,sentence,endpoints})=>[id,sentence,[...endpoints].map(index=>labels[index-1])]),
      ...(verified.length && {verified}),...(pairedReferences.length && {pairedReferences}),
      ...(clauseScopes.length && {clauseScopes})}),
  ].join("\n");
}

export function stagedLinks(inventory,batch,proposal,{retained=false,named=false}={}) {
  if (!record(proposal) || Object.keys(proposal).length!==1 || !rows(proposal.connections,0,stagedTopologyLimits.edges))
    throw Error("Return only the supported connections list.");
  const byRequirement=new Map(batch.map(unit=>[unit.id,unit]));
  const nodeNumbers=named ? new Map(inventory.nodes.map(({name},i)=>[name,i+1])) : null;
  const evidence=new Set(), pairRows=new Map(), interpretedFrames=new Map();
  const linkRows=proposal.connections.map((row,i)=>{
    if (!Array.isArray(row) || row.length<3 || row.length>5)
      throw Error(`Connection ${i+1} needs two endpoints and its numbered source requirement.`);
    const [sender,receiver,citation,...appearance]=row;
    // A provider may quote a decimal requirement number; identity must still
    // refer to the exact reviewed clause. Internal proposals remain numeric.
    const witness=named && typeof citation==="string" && /^[1-9][0-9]{0,3}$/.test(citation) ?
      Number(citation) : citation;
    const unit=byRequirement.get(witness);
    const from=nodeNumbers ? nodeNumbers.get(sender) : sender;
    const to=nodeNumbers ? nodeNumbers.get(receiver) : receiver;
    if (named && (from===undefined || to===undefined))
      throw Error(`Connection ${i+1} must copy an exact source and target name from requirement ${Number.isSafeInteger(witness)?witness:"number"}.`);
    // JSON arrays need a placeholder when a provider supplies direction alone.
    // Keep a literal caption if the source requested relationship appearance.
    if (named && appearance[0]===null) appearance[0]="";
    if (named && appearance.length===1 && inventory.simpleDirectedRows && edgeDirections.includes(appearance[0]))
      appearance.unshift("");
    else if (named && appearance.length===1 && appearance[0]==="directed" && !unit?.sentence.includes("directed"))
      appearance.pop();
    const edge=edgeRow([from,to,...appearance],i+1,inventory.nodes.length);
    if (inventory.directionRequirement && edge.direction!=="directed")
      throw Error(`Requirement ${inventory.directionRequirement} specifies one-way connections. Check connection ${i+1}.`);
    if (unit?.unresolvedReference)
      throw Error("Clarify the referenced components in requirement "+witness+".");
    if (!unit?.endpoints.has(from) || !unit.endpoints.has(to))
      throw Error(`Connection ${i+1} has an endpoint missing from its source requirement.`);
    let scopedWording=unit.sentence;
    if (unit.frames) {
      const frame=unit.frames.find(candidate=>candidate.pairs.some(([a,b])=>a===from && b===to || b===from && a===to));
      if (!frame) throw Error(`Connection ${i+1} crosses separately named clauses in requirement ${witness}.`);
      scopedWording=unit.sentence.slice(...frame.span);
      if (named && frame.needsInterpretation) {
        const observed=interpretedFrames.get(frame)??new Set();
        observed.add([Math.min(from,to),Math.max(from,to)].join(","));
        interpretedFrames.set(frame,observed);
      }
    }
    if (unit.paired) {
      const {anchor,members}=unit.paired;
      const outward=from===anchor, member=outward ? to : from;
      const recorded=pairRows.get(witness)??{outward,members:new Set()};
      if (edge.direction!=="directed" || !outward && to!==anchor || !members.includes(member) ||
          recorded.outward!==outward || recorded.members.has(member))
        throw Error("Use one consistently directed connection between the anchor and each named member in requirement "+witness+".");
      recorded.members.add(member);
      pairRows.set(witness,recorded);
    }
    const matching=unit.arrows.filter(([a,b])=>(a===from && b===to)||(a===to && b===from));
    if (unit.closed && !matching.length)
      throw Error(`Connection ${i+1} adds a relationship absent from its source requirement.`);
    if (matching.length && !matching.some(([a,b,direction])=>direction===edge.direction &&
      (a===from && b===to || direction==="bidirectional")))
      throw Error(`Connection ${i+1} reverses or changes an explicit relationship.`);
    if (named && directionWords[edge.direction] && !inventory.globalDirections?.has(edge.direction)) {
      const wording=outsideNames(scopedWording,[...inventory.nodes,...inventory.groups]);
      if (!directionWords[edge.direction].test(wording) || /\b(?:not|never|except|instead of|rather than)\b/i.test(wording))
        throw Error(`Requirement ${witness} does not establish the proposed ${edge.direction} direction.`);
    }
    if (edge.caption && (unit.closed || (retained && matching.length) || !unit.sentence.includes(edge.caption)))
      throw Error(`Connection ${i+1} adds a caption absent from its source requirement.`);
    if (retained && matching.length) return null;
    evidence.add(witness);
    return [from,to,...appearance];
  }).filter(Boolean);
  for (const [witness,recorded] of pairRows) {
    if (recorded.members.size!==byRequirement.get(witness).paired.members.length)
      throw Error("Include both named members in requirement "+witness+".");
  }
  if (named) for (const unit of batch) for (const frame of unit.frames??[]) {
    if (frame.needsInterpretation && interpretedFrames.get(frame)?.size!==frame.pairs.length)
      throw Error(`Include the named relationship in requirement ${unit.id}, "${unit.sentence.slice(...frame.span)}".`);
  }
  const compiled=linkRows.map((row,i)=>edgeRow(row,i+1,inventory.nodes.length));
  verifyDeclarations(inventory.groups,inventory.nodes,compiled);
  if (!retained) for (const unit of batch) for (const [from,to,direction] of unit.arrows) {
    if (!compiled.some(edge=>edge.direction===direction && (edge.source===from && edge.target===to ||
      direction==="bidirectional" && edge.source===to && edge.target===from)))
      throw Error(`Include the explicit relationship in requirement ${unit.id}.`);
  }
  return {rows:linkRows,evidence};
}

// A rejected row can be isolated only when every row has an attributable
// citation. The original whole-plan validation still runs after correction.
export function relationshipRepairScope(inventory,batch,proposal,{retained=false}={}) {
  if (!record(proposal) || Object.keys(proposal).length!==1 ||
      !rows(proposal.connections,1,stagedTopologyLimits.edges)) return null;
  const cited=new Map(batch.map(unit=>[unit.id,[]]));
  for (const row of proposal.connections) {
    if (!Array.isArray(row)) return null;
    const id=typeof row[2]==="string" && /^[1-9][0-9]{0,3}$/.test(row[2]) ? Number(row[2]) : row[2];
    if (!cited.has(id)) return null;
    cited.get(id).push(row);
  }
  const pending=[], kept=[];
  for (const unit of batch) {
    const connections=cited.get(unit.id);
    try {
      const section=stagedLinks(inventory,[unit],{connections},{retained,named:true});
      if (openRelationship(unit,inventory) && !section.evidence.has(unit.id)) pending.push(unit);
      else kept.push(...connections);
    } catch {
      pending.push(unit);
    }
  }
  return pending.length && pending.length<batch.length && kept.length ? {pending,kept} : null;
}

const relationshipWording=/\b(?:connect(?:s|ed|ion|ions)?|links?|routes?|route[ds]|routing|sends?|transfers?|pass(?:es)?|forwards?|suppl(?:y|ies)|feeds?|deliver(?:s|ed)?|receiv(?:e|es|ed)|carr(?:y|ies)|reports?|assigns?|triggers?|controls?|reads?|writes?|loads?|consumes?|dependencies|depends? on|recipients?|inputs?|outputs?|handoffs?|originates?|belongs in|(?:takes?|gets?|retrieves?) a copy of|(?:draws?|needs?|gets?)\b[^.!?;]*\bfrom)\b/i;
function openRelationship(unit,inventory) {
  if (unit.closed) return false;
  const wording=outsideNames(unit.sentence,[...inventory.nodes,...inventory.groups]);
  return Boolean(unit.paired) || unit.unresolvedReference || relationshipWording.test(wording) || /(?:->|<-|→|←|↔)/u.test(wording);
}

function prohibitNamedConnections(source,inventory,connections) {
  for (const [id,sentence] of source.units) {
    if (!/^(?:do not|never)\s+(?:connect|link|route|draw)\s+/i.test(sentence)) continue;
    const mentions=namedMentions(sentence,inventory.nodes);
    if (mentions.length!==2) continue;
    const [first,last]=mentions;
    const starts=sentence.slice(0,first.start).trim();
    const separator=sentence.slice(first.end,last.start).trim().toLowerCase();
    const directed=["to","->","→"].includes(separator);
    if (!/^(?:do not|never)\s+(?:connect|link|route|draw)$/i.test(starts) ||
        !(directed || ["and","with"].includes(separator)) || !endOfSentence.test(sentence.slice(last.end).trim())) continue;
    const prohibited=connections.some(({source,target,direction})=>
      source===first.node && target===last.node ||
      source===last.node && target===first.node && (!directed || direction!=="directed"));
    if (prohibited) throw Object.assign(Error(`The planned connection is prohibited by requirement ${id}.`),{clarification:true});
  }
}

export function mergeStagedTopology(source,inventory,sections,batches=null) {
  const connections=sections.flatMap(item=>item.rows);
  const evidence=new Set(sections.flatMap(item=>[...item.evidence]));
  const units=(batches??stagedLinkBatches(source,inventory)).flat();
  const unresolvedReference=units.find(unit=>unit.unresolvedReference);
  if (unresolvedReference) throw Object.assign(
    Error("Clarify the referenced components in requirement "+unresolvedReference.id+"."),{clarification:true});
  enforceCount(source.counts.edges,connections.length,"connections");
  const missing=units.find(unit=>
    !evidence.has(unit.id) && openRelationship(unit,inventory));
  if (missing) {
    const message=missing.paired ? "Include both named members in requirement " : "Clarify the relationship in requirement ";
    throw Object.assign(Error(message+missing.id+"."),{clarification:true});
  }
  if (connections.length>stagedTopologyLimits.edges) throw Error("The staged plan exceeds 160 connections.");
  const edges=connections.map((row,i)=>edgeRow(row,i+1,inventory.nodes.length));
  if (source.directionRequirement && edges.some(edge=>edge.direction!=="directed"))
    throw Error(`Requirement ${source.directionRequirement} specifies one-way connections.`);
  prohibitNamedConnections(source,inventory,edges);
  verifyDeclarations(inventory.groups,inventory.nodes,edges);
  return {proposal:{...inventory.proposal,connections},citedRequirements:evidence.size};
}

function literalStagedConnections(units) {
  const byConnection=new Map();
  for (const unit of units) for (const [from,to,direction] of unit.arrows) {
    const endpoints=direction==="directed" ? [from,to] : [Math.min(from,to),Math.max(from,to)];
    const signature=stringifyData([...endpoints,direction]);
    if (!byConnection.has(signature)) byConnection.set(signature,[from,to,unit.id,"",direction]);
  }
  return [...byConnection.values()];
}

function relationshipAppearanceRequested(source,inventory) {
  const appearance=/\b(?:captions?|label(?:led|ed|s)?|annotations?|ports?)\b/i;
  return source.units.some(([id,sentence])=>!inventory.containment.has(id) &&
    appearance.test(sentence) && appearance.test(outsideNames(sentence,[...inventory.nodes,...inventory.groups])));
}

export function splitStagedRelationshipWork(source,inventory,batches) {
  // A separate appearance instruction may decorate one of the already named
  // links. Keep the full joint request in that case.
  if (relationshipAppearanceRequested(source,inventory)) return {fixed:null,open:batches};
  const units=batches.flat(), connections=literalStagedConnections(units);
  const fixed=connections.length ? stagedLinks(inventory,units,{connections}) : null;
  if (fixed) fixed.evidence=new Set(units.filter(unit=>unit.closed).map(unit=>unit.id));
  if (fixed) prohibitNamedConnections(source,inventory,fixed.rows.map(([source,target,,direction])=>({source,target,direction})));
  const open=batches.map(batch=>batch.filter(unit=>!unit.closed)).filter(batch=>batch.length);
  // The time and output budget depend on the clauses still needing review.
  // Split one unusually dense batch without adding a call for each object.
  if (open.length===1 && open[0].length>=8) {
    const batch=open[0];
    const weights=batch.map(unit=>unit.endpoints.size);
    const total=weights.reduce((sum,size)=>sum+size,0);
    if (total>45) {
      let split=0, cumulative=0;
      while (split<batch.length-1 && cumulative<total/2) cumulative+=weights[split++];
      return {fixed,open:[batch.slice(0,split),batch.slice(split)]};
    }
  }
  return {fixed,open};
}

export function stagedSourceReview(inventory,batches) {
  const units=batches.flat();
  const unresolved=units.filter(unit=>openRelationship(unit,inventory)).map(({id,sentence,endpoints,explanation,suggestion})=>({
    id,text:sentence,endpoints:[...endpoints].map(index=>inventory.nodes[index-1].name),
    ...(explanation && {explanation}),...(suggestion && {suggestion}),
  }));
  if (!unresolved.length) return null;
  const relationships=literalStagedConnections(units);
  if (relationships.length>stagedTopologyLimits.edges) return null;
  const namedArrows=arrows=>arrows.map(([from,to,direction])=>({
    source:inventory.nodes[from-1].name,target:inventory.nodes[to-1].name,direction,
  }));
  const roleEvidence=units.flatMap(({id,roleEvidence:evidence})=>evidence ? [{
    id,role:evidence.role,
    antecedents:evidence.antecedents.map(({node,...witness})=>({...witness,node:inventory.nodes[node-1].name})),
    subject:{...evidence.subject,arrows:namedArrows(evidence.subject.arrows)},
    ...(evidence.relative && {relative:{...evidence.relative,arrows:namedArrows(evidence.relative.arrows)}}),
  }] : []);
  return {components:inventory.nodes.length,groups:inventory.groups.length,
    ...(roleEvidence.length && {roleEvidence}),
    verified:relationships.map(([from,to,,,direction])=>({
      source:inventory.nodes[from-1].name,target:inventory.nodes[to-1].name,direction,
    })),unresolved};
}

export function knownStagedLinks(source,inventory,batches) {
  if (source.counts.edges===null || relationshipAppearanceRequested(source,inventory))
    return null;
  const units=batches.flat(), connections=literalStagedConnections(units);
  if (connections.length!==source.counts.edges || units.some(unit=>openRelationship(unit,inventory))) return null;
  const section=stagedLinks(inventory,units,{connections});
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
    if (!occupied.has(position)) throw Error(`Group ${position} has no declared members. Verify whether “${group.name}” is a container. List each component under nodes with its owning group number.`);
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
  let document, nestedDirection, layoutFallback;
  try {
    document=arrange(fitted);
  } catch (error) {
    if (layout.algorithm==="dagre" && dagreIntersectionFailure(error)) {
      document=arrange({...fitted,LayoutParams:{...layout,algorithm:"grid"}});
      layoutFallback="grid";
    } else if (!groupSizeFailure(error) || !groups.length) {
      throw error;
    } else if (nestedGroups.length && layout.algorithm==="dagre") {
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
    direction,publicationRequested:publication,...(nestedDirection && {nestedDirection}),...(layoutFallback && {layoutFallback})}};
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
