// Compile explicit, supported request language into native inspection checks.
// The predicate evaluator lives in ReasoningIntelligence.
const nativeId = "[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}";
const number = "-?\\d+(?:\\.\\d+)?";
const addWithConnection = new RegExp(
  `^Add an? (node|rectangle|roundrect|ellipse|diamond|document|database|note) labeled (.+?) with ID (${nativeId}) ` +
  `(?:inside (.+?)(?: at local x=(${number}), y=(${number}))?|at root x=(${number}), y=(${number}))\\.\\s*Connect (.+?) to (.+?) with an? (directed|undirected|bidirectional) ` +
  `connection ID (${nativeId})\\.(?:\\s*(Keep everything else as it is\\.))?$`, "i",
);

function uniqueLabel(records, label, group = false) {
  const matches = records.filter(item => item.kind === "node" && item.label === label.trim() && (!group || item.shape === "group"));
  if (matches.length !== 1) {
    const error = Error(matches.length
      ? `More than one selected node matches “${label}”. Choose the intended object before proposing.`
      : `Select the ${group ? "group" : "node"} labeled “${label}” before proposing.`);
    error.referenceStatus = matches.length ? "ambiguous" : "missing";
    throw error;
  }
  return matches[0].id;
}

export function extractDiagramGoal(request, records) {
  const match = request.trim().match(addWithConnection);
  if (!match) return null;
  const [,shape,label,node,group,localX,localY,rootX,rootY,from,to,direction,edge,keep] = match;
  const parent = group === undefined ? null : uniqueLabel(records,group,true);
  const x = localX ?? rootX, y = localY ?? rootY;
  const endpoint = name => {
    if (name.trim() !== label.trim()) return uniqueLabel(records,name);
    if (records.some(item => item.kind === "node" && item.label === label.trim()))
      throw Error(`Both the new node and an existing selected node use “${label.trim()}”. Use a distinct label for this request.`);
    return node;
  };
  const source = endpoint(from), target = endpoint(to);
  const facts = [];
  const add = (id,predicate,args,expect) => facts.push({id,predicate,args,expect});
  add("new-node","node.exists",[node],true);
  add("node-label","node.label",[node],label.trim());
  add("container","node.parent",[node],parent);
  if (shape.toLowerCase() !== "node") add("shape","node.shape",[node],shape.toLowerCase());
  if (x !== undefined) {
    add("local-x","node.x",[node],Number(x));
    add("local-y","node.y",[node],Number(y));
  }
  add("new-edge","edge.exists",[edge],true);
  add("edge-source","edge.source",[edge],source);
  add("edge-target","edge.target",[edge],target);
  add("edge-direction","edge.direction",[edge],direction.toLowerCase());
  if (keep) add("only-requested","document.changed_only",[[node],[edge]],true);
  const goal = {schema:"rsn_goal_v1",id:"diagram-edit",requirements:facts};
  const preconditions = facts.filter(fact => ["new-node","new-edge"].includes(fact.id))
    .map(fact => ({...fact,id:fact.id+"-absent",expect:false}));
  const actions = x === undefined ? null : [
    {action_type:"add_node",id:node,label:label.trim(),x:Number(x),y:Number(y),
      ...(parent!==null&&{parent}),
      ...(shape.toLowerCase()!=="node"&&{shape:shape.toLowerCase()})},
    {action_type:"add_connection",id:edge,source,target,direction:direction.toLowerCase()},
  ];
  return {goal,preconditions,actions};
}

const createdKind = new Map([["add_node","node"],["group","node"],["add_connection","edge"]]);

export function mapActionReferences(action, map) {
  const next = {...action};
  const field = (key,kind) => { if(Object.hasOwn(next,key)) next[key] = map(kind,next[key]); };
  const many = (key,kind) => { if(Array.isArray(next[key])) next[key] = next[key].map(id=>map(kind,id)); };
  switch (action.action_type) {
    case "set_label": field("id",next.kind); break;
    case "set_style": many("ids",next.kind); break;
    case "add_node": field("parent","node"); break;
    case "add_connection": field("source","node"); field("target","node"); break;
    case "move_section": field("parent","node"); many("ids","node"); break;
    case "group": many("ids","node"); break;
    case "arrange": many("ids","node"); many("fixed","node"); break;
  }
  return next;
}

export function planReceipt(actions, preconditions = []) {
  const creators = {node:new Map(),edge:new Map()};
  const stepIds = actions.map((_,index)=>`step-${index+1}`);
  for (const [index,action] of actions.entries()) {
    const kind = createdKind.get(action.action_type);
    if (kind) creators[kind].set(action.id,stepIds[index]);
  }
  const steps = actions.map((action,index) => {
    const dependencies = new Set();
    mapActionReferences(action,(kind,id) => {
      const producer = creators[kind]?.get(id);
      if (producer !== undefined) dependencies.add(producer);
      return id;
    });
    return {id:stepIds[index],depends_on:[...dependencies],preconditions:index===0?preconditions:[],postconditions:[]};
  });
  return {schema:"rsn_plan_v1",id:"diagram-operator",actions:steps};
}
