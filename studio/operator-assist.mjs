// Diagram-specific adapter. The provider can propose actions and a question.
// Only the Operator owns staging, and only the caller can approve Apply.
export function editingContext(api) {
  const {context: expected, result: contract} = api.Operator({operation: "discover"});
  const selection = api.Operator({operation: "inspect_selection"}).result;
  if (selection.total > 16) throw Error("Select up to 16 nodes and connections for local assistance.");
  const scope = {nodes: [], edges: []};
  for (const item of selection.matches) scope[item.kind + "s"].push(item.id);
  if (!selection.total) throw Error("Select the nodes or connections the local model may use.");
  const records = [];
  for (const kind of ["node", "edge"]) {
    if (!scope[kind + "s"].length) continue;
    const inspected = api.Operator({operation: "inspect", kind, ids: scope[kind + "s"]}).result.records;
    for (const record of inspected) {
      const item = {kind, id: record.id, label: record.label};
      if (kind === "node") {
        const {x, y, width, height, parent, shape} = record.NodeParams;
        Object.assign(item, {x, y, width, height, parent, shape,
          ...(record.ports.length && {ports: record.ports.map(({id, direction, value_type}) => ({id, direction, value_type}))})});
      } else Object.assign(item, {source: record.source, target: record.target, direction: record.EdgeParams.direction});
      records.push(item);
    }
  }
  const {shapes, routing, direction, identity, style} = contract.types;
  const choices = {shapes, routing, direction, identity,
    style: {node: Object.keys(style.node), edge: Object.keys(style.edge)}};
  const references = new Map(records.map((record, index) => [`@${record.kind[0]}${index + 1}`, record]));
  const asReference = (kind, id) => {
    if (id === null) return null;
    for (const [ref, record] of references)
      if (record.kind === kind && Object.is(record.id, id)) return ref;
    return "outside selection";
  };
  const scopedRecords = [...references].map(([reference, record]) => {
    const alias = {...record, id: reference};
    if (record.kind === "node") alias.parent = asReference("node", record.parent);
    else {
      alias.source = asReference("node", record.source);
      alias.target = asReference("node", record.target);
    }
    return alias;
  });
  const adapted = {actions: contract.actions, choices: {...choices,
    identity: "Use the exact @ handle for an existing record. Use a new portable ID for a new record."}, records:scopedRecords};
  return {expected, scope, references, context: {actions: contract.actions, choices, records}, adapted};
}

function resolveReferences(actions, references) {
  const resolve = (kind, id) => {
    if (id == null) return id;
    const record = references.get(id);
    if (record?.kind === kind) return record.id;
    if (record || typeof id === "string" && id.startsWith("@") ||
        [...references.values()].some(item => item.kind === kind && Object.is(item.id,id))) {
      const error = Error("Use the supplied @ handle for an existing " + kind + ".");
      error.operator = {code:"invalid_reference",kind,received:id,
        expected:[...references].filter(([,item])=>item.kind===kind).map(([ref,item])=>({ref,label:item.label}))};
      throw error;
    }
    return id; // A proposed new identity still has to pass the native planner.
  };
  return actions.map((action, action_index) => {
    const next = {...action};
    if (["add_node", "add_connection", "group"].includes(next.action_type) &&
        typeof next.id === "string" && next.id.startsWith("@")) {
      const error = Error("A new object's id must be a portable native ID. Use the exact new ID named in the task.");
      error.operator = {code:"new_identity_required",field:"id",received:next.id,action_type:next.action_type,action_index};
      throw error;
    }
    const field = (key,kind) => { if(Object.hasOwn(next,key))next[key]=resolve(kind,next[key]); };
    const many = (key,kind) => { if(Array.isArray(next[key]))next[key]=next[key].map(id=>resolve(kind,id)); };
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
  });
}

function current(api, expected) {
  const now = api.Operator({operation: "inspect"}).context;
  if (Object.keys(expected).some(field => !Object.is(now[field], expected[field])))
    throw Error("The diagram changed. Inspect the current selection and submit a fresh request.");
}

function nativeRefusal(error) {
  return {code: error.operator?.code || "native_refusal",
    message: String(error.message || error).replace(/^DIAGRAMENGINE: /, "").slice(0, 400),
    ...error.operator};
}

export async function proposeEdits(api, intake, {request, model, guided = true, useReferences = guided, propose, onAttempt = () => {}}) {
  const {expected, scope, context, adapted, references} = intake;
  const attempts = [];
  let feedback = null;
  for (let index = 0; index < (guided ? 2 : 1); index++) {
    current(api, expected);
    onAttempt(index + 1);
    const result = await propose({request, model, guided, context:useReferences ? adapted : context, feedback});
    current(api, expected);
    const attempt = {response: result};
    attempts.push(attempt);
    if (result.question) return {status: "clarify", question: result.question, attempts};
    if (result.error) feedback = {code: "invalid_response", message: result.error};
    else {
      try {
        const actions = useReferences ? resolveReferences(result.actions, references) : result.actions;
        const preview = api.Operator({operation: "preview", expected, scope, actions});
        if (preview.result.changes.length)
          return {status: "previewed", preview, actions, attempts};
        feedback = {code: "empty_plan", message: "The actions make no changes. Address the requested edit or ask one question."};
      } catch (error) {
        if (error.operator?.code === "stale_revision") throw error;
        feedback = nativeRefusal(error);
        if (result.reasoning?.order_issues?.length)
          feedback.dependencies = result.reasoning.order_issues;
      }
    }
    attempt.feedback = feedback;
    // Send forward only a bounded, parsed candidate. A malformed provider
    // receipt still gets the diagnostic and original task on retry.
    if (result.actions && JSON.stringify(result.actions).length <= 8000)
      feedback = {...feedback, candidate: result.actions};
  }
  return {status: "refused", feedback, attempts};
}
