// Compile explicit, supported request language into native inspection checks.
// The predicate evaluator lives in ReasoningIntelligence.
const nativeId = "[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}";
const number = "-?\\d+(?:\\.\\d+)?";
const shapeChoice = "node|rectangle|roundrect|ellipse|diamond|document|database|note";
const addWithConnection = new RegExp(
  `^Add an? (${shapeChoice}) labeled (.+?) with ID (${nativeId}) ` +
  `(?:inside (.+?)(?: at local x=(${number}), y=(${number}))?|at root x=(${number}), y=(${number}))\\.\\s*Connect (.+?) to (.+?) with an? (directed|undirected|bidirectional) ` +
  `connection ID (${nativeId})\\.(?:\\s*(Keep everything else as it is\\.))?$`, "i",
);

function uniqueLabel(records, label, group = false) {
  const matches = records.filter(item => item.kind === "node" && item.label === label && (!group || item.shape === "group"));
  if (matches.length !== 1) {
    const error = Error(matches.length
      ? `More than one selected node matches “${label}”. Choose the intended object before proposing.`
      : `Select the ${group ? "group" : "node"} labeled “${label}” before proposing.`);
    error.referenceStatus = matches.length ? "ambiguous" : "missing";
    throw error;
  }
  return matches[0].id;
}

const quotedLabel = '"([^"\\r\\n]+)"';
const explicitEdits = [
  ["create",new RegExp(`^Add an? (${shapeChoice}) labeled ${quotedLabel} with ID (${nativeId}) ` +
    `(?:at root x=(${number}), y=(${number})|inside ${quotedLabel} at local x=(${number}), y=(${number}))`, "i")],
  ["move",new RegExp(`^Move ${quotedLabel} (?:by )?(\\d+(?:\\.\\d+)?) (?:pixels?|px) (left|right|up|down)`, "i")],
  ["rename",new RegExp(`^Rename ${quotedLabel} to ${quotedLabel}`, "i")],
  ["fill",new RegExp(`^Set the fill of ${quotedLabel} to (#[0-9a-f]{6})`, "i")],
  ["connect",new RegExp(`^Connect ${quotedLabel} to ${quotedLabel} with an? (directed|undirected|bidirectional) connection ID (${nativeId}?)(?=\\.(?:\\s|$)|$)`, "i")],
];
const keepRemainder = /^Keep everything else as it is\.?$/i;

function explicitGoal(request,records) {
  const clauses = [];
  let rest = request;
  while (rest && !keepRemainder.test(rest)) {
    const parsed = explicitEdits.map(([kind,pattern])=>[kind,rest.match(pattern)]).find(([,match])=>match);
    if (!parsed || clauses.length === 12) return null;
    const [kind,match] = parsed;
    const remaining = rest.slice(match[0].length).trim();
    if (remaining && !remaining.startsWith(".")) return null;
    clauses.push([kind,...match.slice(1)]);
    rest = remaining.slice(1).trim();
  }
  if (!clauses.length) return null;
  const actions = [], requirements = [], preconditions = [];
  const nodes = new Set(), edges = new Set();
  const known = [...records];
  const add = (predicate,args,expect)=>requirements.push({id:`fact-${requirements.length+1}`,predicate,args,expect});
  for (const [kind,...fields] of clauses) {
    if (kind === "create") {
      const [shapeName,label,id,rootX,rootY,group,localX,localY] = fields;
      const shape = shapeName.toLowerCase() === "node" ? "roundrect" : shapeName.toLowerCase();
      const parent = group === undefined ? null : uniqueLabel(known,group,true);
      const x = Number(rootX ?? localX), y = Number(rootY ?? localY);
      actions.push({action_type:"add_node",id,label,shape,x,y,...(parent!==null&&{parent})});
      preconditions.push({id:`new-${preconditions.length+1}-absent`,predicate:"node.exists",args:[id],expect:false});
      for (const [field,value] of [["exists",true],["label",label],["shape",shape],["parent",parent],["x",x],["y",y]])
        add("node."+field,[id],value);
      nodes.add(id);
      known.push({kind:"node",id,label,shape});
      continue;
    }
    const [first,second,direction,id] = fields;
    const node = uniqueLabel(known,first);
    if(kind==="move"){
      const item=known.find(r=>r.kind==="node"&&Object.is(r.id,node));
      const side=direction.toLowerCase(),axis=["left","right"].includes(side)?"x":"y";
      if(!Number.isFinite(item[axis])||actions.some(a=>a.action_type==="set_geometry"&&a.id===node))
        throw Error("Move an existing selected object once per request.");
      const value=item[axis]+Number(second)*(["left","up"].includes(side)?-1:1);
      actions.push({action_type:"set_geometry",id:node,geometry:{[axis]:value}});
      add("node."+axis,[node],value);
      nodes.add(node);
    } else if (kind === "rename") {
      actions.push({action_type:"set_label",kind:"node",id:node,label:second});
      add("node.label",[node],second);
      nodes.add(node);
    } else if (kind === "fill") {
      actions.push({action_type:"set_style",kind:"node",ids:[node],style:{fill:second}});
      add("node.style",[node,"fill"],second);
      nodes.add(node);
    } else {
      const target = uniqueLabel(known,second);
      actions.push({action_type:"add_connection",id,source:node,target,direction:direction.toLowerCase()});
      preconditions.push({id:`edge-${preconditions.length+1}-absent`,predicate:"edge.exists",args:[id],expect:false});
      add("edge.exists",[id],true);
      add("edge.source",[id],node);
      add("edge.target",[id],target);
      add("edge.direction",[id],direction.toLowerCase());
      edges.add(id);
    }
  }
  if (requirements.length >= 24) return null;
  requirements.push({id:"only-requested",predicate:"document.changed_only",args:[[...nodes],[...edges]],expect:true});
  return {goal:{schema:"rsn_goal_v1",id:"diagram-edit",requirements},preconditions,actions};
}

export function extractDiagramGoal(request, records) {
  const text = request.trim();
  const exact = explicitGoal(text,records);
  if (exact || /labeled "/i.test(text)) return exact;
  const match = text.match(addWithConnection);
  if (!match) return null;
  const [,shape,label,node,group,localX,localY,rootX,rootY,from,to,direction,edge,keep] = match;
  const parent = group === undefined ? null : uniqueLabel(records,group.trim(),true);
  const x = localX ?? rootX, y = localY ?? rootY;
  const endpoint = name => {
    if (name.trim() !== label.trim()) return uniqueLabel(records,name.trim());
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
    case "set_geometry": field("id","node"); break;
    case "set_route": field("id","edge"); break;
    case "fit_labels": case "align": many("ids","node"); break;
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
