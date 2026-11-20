import {fail, key, validate} from './model';

function selectIdentities(ids, available, role) {
 if (!Array.isArray(ids)) fail(role + ' must be a sequence of identities');
 const selected = new Set();
 for (const id of ids) {
  if (typeof id !== 'string' && typeof id !== 'number') fail('Invalid ' + role + ' identity');
  const identity = key(id);
  if (!available.has(identity)) fail('Unknown ' + role + ' identity ' + JSON.stringify(id));
  if (selected.has(identity)) fail('Duplicate ' + role + ' identity ' + JSON.stringify(id));
  selected.add(identity);
 }
 return selected;
}

// Lists are built in authored edge order. Multiple named links between the same
// nodes are kept as separate relationships throughout the analysis.
function indexDependencies(document, selected, reverse) {
 const incoming = new Map(), outgoing = new Map(), edges = [];
 for (const edge of document.edges) {
  if (!selected.has(key(edge.id))) continue;
  if (edge.EdgeParams.direction !== 'directed') fail('Dependency edge must be directed: ' + JSON.stringify(edge.id));
  const source = key(reverse ? edge.target : edge.source);
  const target = key(reverse ? edge.source : edge.target);
  const link = {id: edge.id, source, target};
  edges.push(link);
  if (!outgoing.has(source)) outgoing.set(source, []);
  if (!incoming.has(target)) incoming.set(target, []);
  outgoing.get(source).push(link);
  incoming.get(target).push(link);
 }
 return {incoming, outgoing, edges};
}

// A breadth-first predecessor map gives shortest-hop evidence without copying
// entire paths. All simultaneous targets are roots of this search.
function trace(seeds, adjacency, otherEnd, allowed) {
 const queue = [...seeds], paths = new Map(queue.map(seed => [seed, null]));
 for (let i = 0; i < queue.length; i++) {
  const current = queue[i];
  for (const link of adjacency.get(current) ?? []) {
   const next = link[otherEnd];
   if (paths.has(next) || (allowed && !allowed.has(next))) continue;
   paths.set(next, {via: current, edge: link.id});
   queue.push(next);
  }
 }
 return paths;
}

export function topologicalOrder(required, incoming, outgoing) {
 const indegrees = new Map(required.map(node => [node, incoming.get(node)?.length ?? 0]));
 const order = required.filter(node => indegrees.get(node) === 0);
 for (let i = 0; i < order.length; i++) {
  for (const {target} of outgoing.get(order[i]) ?? []) {
   if (!indegrees.has(target)) continue;
   const degree = indegrees.get(target) - 1;
   indegrees.set(target, degree);
   if (degree === 0) order.push(target);
  }
 }
 return order.length === required.length ? order : null;
}

// Kosaraju's two passes use explicit stacks so a dependency chain cannot hit
// the JavaScript recursion limit. Report one actual closed route for each
// cyclic component, including components whose only relationship is a loop.
function cycleWitnesses(required, incoming, outgoing, ids) {
 const allowed = new Set(required), finished = [], seen = new Set();
 for (const root of required) {
  if (seen.has(root)) continue;
  seen.add(root);
  const pending = [{node: root, index: 0}];
  while (pending.length) {
   const current = pending.at(-1), links = outgoing.get(current.node) ?? [];
   if (current.index === links.length) {
    finished.push(current.node);
    pending.pop();
    continue;
   }
   const {target} = links[current.index++];
   if (allowed.has(target) && !seen.has(target)) {
    seen.add(target);
    pending.push({node: target, index: 0});
   }
  }
 }

 const byNode = new Map();
 for (const root of finished.reverse()) {
  if (byNode.has(root)) continue;
  const component = {nodes: []}, pending = [root];
  byNode.set(root, component);
  for (let i = 0; i < pending.length; i++) {
   for (const {source} of incoming.get(pending[i]) ?? []) {
    if (byNode.has(source)) continue;
    // All incoming edges to a required node are in the required closure.
    byNode.set(source, component);
    pending.push(source);
   }
  }
 }
 const ordered = new Set();
 for (const node of required) {
  const component = byNode.get(node);
  component.nodes.push(node);
  ordered.add(component);
 }
 const cycles = [];
 for (const {nodes} of ordered) {
  const from = nodes[0], members = new Set(nodes);
  const first = outgoing.get(from)?.find(link => members.has(link.target) && (nodes.length === 1 || link.target !== from));
  if (!first) continue;
  const path = trace([from], incoming, 'source', members);
  const witnessNodes = [ids.get(from), ids.get(first.target)], witnessEdges = [first.id];
  for (let next = first.target; next !== from;) {
   const step = path.get(next);
   witnessEdges.push(step.edge);
   witnessNodes.push(ids.get(step.via));
   next = step.via;
  }
  cycles.push({members: nodes.map(node => ids.get(node)), witness: {nodes: witnessNodes, edges: witnessEdges}});
 }
 return cycles;
}

// A critical directed edge is an exact reachability dependency: removing this
// edge alone eliminates every path from its prerequisite to its dependent.
function structuralDetails(graph, ids, edges, incoming, outgoing) {
 const groups=new Map(), index=new Map(graph.nodes.map(node=>[key(node.id),node]));
 function subsystem(id) {
  if(groups.has(id)) return groups.get(id);
  const node=index.get(id),parent=node.NodeParams.parent;
  const group=parent===null?(node.NodeParams.shape==='group'?node.id:null):subsystem(key(parent));
  groups.set(id,group);
  return group;
 }
 const orphans=graph.nodes.filter(node=>node.NodeParams.shape!=='group'&&
  !incoming.has(key(node.id))&&!outgoing.has(key(node.id))).map(node=>node.id);
 const cross_subsystem=edges.flatMap(edge=>{
  const from=subsystem(edge.source),to=subsystem(edge.target);
  return from===to?[]:[{id:edge.id,prerequisite:ids.get(edge.source),dependent:ids.get(edge.target),
   prerequisite_group:from,dependent_group:to}];
 });
 const choices=new Map(),previous=new Map();
 for(const edge of edges) {
  if(edge.source===edge.target)continue;
  if(!choices.has(edge.source))choices.set(edge.source,new Map());
  const targets=choices.get(edge.source);
  targets.set(edge.target,(targets.get(edge.target)||0)+1);
  previous.set(edge.target,(previous.get(edge.target)||0)+1);
 }
 const critical_edges=[];
 let work=0,checked=0;
 for(const edge of edges) {
  if(edge.source===edge.target) { checked++; continue; }
  const alternatives=choices.get(edge.source);
  if(alternatives.get(edge.target)>1) { checked++; continue; }
  if(previous.get(edge.target)===1||alternatives.size===1) {
   critical_edges.push(edge.id);
   checked++;
   continue;
  }
  // Either endpoint can witness the same alternate path. Search from the
  // less connected endpoint first so one broad fan-out cannot consume the
  // global budget before other independent links are examined.
  const forward=outgoing.get(edge.source).length<=incoming.get(edge.target).length;
  const adjacency=forward?outgoing:incoming,next=forward?'target':'source';
  const pending=[forward?edge.source:edge.target],seen=new Set(pending);
  const destination=forward?edge.target:edge.source;
  for(let i=0;i<pending.length&&!seen.has(destination);i++) {
   for(const link of adjacency.get(pending[i])??[]) {
    if(++work>250000)
     return {orphans,cross_subsystem,critical_edges,critical_review:{checked,selected:edges.length,complete:false}};
    const peer=link[next];
    if(link===edge||seen.has(peer)) continue;
    seen.add(peer);
    if(peer===destination)break;
    pending.push(peer);
   }
  }
  if(!seen.has(destination)) critical_edges.push(edge.id);
  checked++;
 }
 return {orphans,cross_subsystem,critical_edges,critical_review:{checked,selected:edges.length,complete:true}};
}

export function analyzeDependencies(document, edgeIds, targets, prerequisiteEnd, structure=false) {
 if(typeof structure!=='boolean') fail('structure must be a boolean');
 if (document?.format !== 'DiagramEngine') fail('Select one native diagram for dependency analysis');
 const graph = validate(document);
 if (prerequisiteEnd !== 'source' && prerequisiteEnd !== 'target') fail('prerequisite_end must be source or target');
 const ids = new Map(graph.nodes.map(node => [key(node.id), node.id]));
 const edgeIndex = new Map(graph.edges.map(edge => [key(edge.id), edge]));
 const selected = selectIdentities(edgeIds, edgeIndex, 'dependency edge');
 const {incoming, outgoing, edges} = indexDependencies(graph, selected, prerequisiteEnd === 'target');
 const roots = targets === null ? new Set([...ids.keys()].filter(node => incoming.has(node) || outgoing.has(node))) :
  selectIdentities(targets, ids, 'target node');
 if (!roots.size) fail('Supply at least one target node or declare at least one dependency edge');

 const orderedNodes = [...ids.keys()];
 const rootOrder = orderedNodes.filter(node => roots.has(node));
 const upstream = trace(rootOrder, incoming, 'source');
 const downstream = trace(rootOrder, outgoing, 'target');
 const required = orderedNodes.filter(node => upstream.has(node));
 const describe = paths => orderedNodes.filter(node => paths.get(node)).map(node => {
  const {via, edge} = paths.get(node);
  return {node: ids.get(node), via: ids.get(via), edge};
 });
 const order = topologicalOrder(required, incoming, outgoing);
 return {
  scope: 'declared-dependencies',
  prerequisite_end: prerequisiteEnd,
  declared_edges: edges.map(link => link.id),
  targets: rootOrder.map(node => ids.get(node)),
  required: required.map(node => ids.get(node)),
  prerequisite_paths: describe(upstream),
  impact_paths: describe(downstream),
  cycles: order ? [] : cycleWitnesses(required, incoming, outgoing, ids),
  plan: order ? order.map(node => ids.get(node)) : null,
  ...(structure?{structure:structuralDetails(graph,ids,edges,incoming,outgoing)}:{}),
 };
}

export function dependencyView(document, edgeIds, targets, id, title, direction, prerequisiteEnd) {
 if (!['prerequisites','dependents','both'].includes(direction))
  fail('Dependency view direction must be prerequisites, dependents or both');
 if (!Array.isArray(targets) || !targets.length) fail('Choose explicit dependency view targets');
 if (typeof id !== 'string' && typeof id !== 'number') fail('Choose a distinct view identity');
 if (key(id) === key(document?.id)) fail('Choose a distinct view identity');
 const analysis = analyzeDependencies(document, edgeIds, targets, prerequisiteEnd);
 const roots = analysis.targets.map(key);
 const relevant = new Set(roots);
 if (direction !== 'dependents') for (const node of analysis.required) relevant.add(key(node));
 if (direction !== 'prerequisites') for (const path of analysis.impact_paths) relevant.add(key(path.node));
 const selected = new Set(analysis.declared_edges.map(key));
 const edges = document.edges.filter(edge => selected.has(key(edge.id)) &&
  relevant.has(key(edge.source)) && relevant.has(key(edge.target)));
 // Keep authored frames needed to interpret retained relative coordinates.
 const index = new Map(document.nodes.map(node => [key(node.id), node]));
 const included = new Set(relevant);
 for (const identity of relevant) {
  let parent = index.get(identity).NodeParams.parent;
  while (parent !== null && !included.has(key(parent))) {
   included.add(key(parent));
   parent = index.get(key(parent)).NodeParams.parent;
  }
 }
 const nodes = document.nodes.filter(node => included.has(key(node.id)));
 return {
  document: validate({...document, id, title: title ?? document.title, nodes, edges}),
  scope: {
   source_id: document.id, direction, prerequisite_end: prerequisiteEnd, targets: analysis.targets,
   nodes: nodes.filter(node => relevant.has(key(node.id))).map(node => node.id),
   containing_groups: nodes.filter(node => !relevant.has(key(node.id))).map(node => node.id),
   edges: edges.map(edge => edge.id)
  }
 };
}
