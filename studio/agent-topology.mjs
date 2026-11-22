import {assertLayerEdit} from "../js/desktop-layers.js";
import {arrange, fitLabels, key, newEdge, newNode, parseData, schema, stringifyData, validate} from "../js/model.js";

const inferredLimits = {nodes:50,edges:50,groups:12};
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
