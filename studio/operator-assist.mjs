// Diagram-specific adapter. The provider can propose actions and a question.
// Only the Operator owns staging, and only the caller can approve Apply.
import {mapActionReferences, planReceipt} from "./operator-goals.mjs";

export function editingContext(api,{allowEmpty=false}={}) {
  const {context: expected, result: contract} = api.Operator({operation: "discover"});
  const selection = api.Operator({operation: "inspect_selection"}).result;
  if (selection.total > 16) throw Error("Select up to 16 nodes and connections for local assistance.");
  const scope = {nodes: [], edges: []};
  for (const item of selection.matches) scope[item.kind + "s"].push(item.id);
  if (!selection.total && !allowEmpty) {
    const error = Error("Select the nodes or connections this request may use.");
    error.referenceStatus = "missing";
    throw error;
  }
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
    if (["add_node", "add_connection", "group"].includes(action.action_type) &&
        typeof action.id === "string" && action.id.startsWith("@")) {
      const error = Error("A new object's id must be a portable native ID. Use the exact new ID named in the task.");
      error.operator = {code:"new_identity_required",field:"id",received:action.id,action_type:action.action_type,action_index};
      throw error;
    }
    return mapActionReferences(action,resolve);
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

function intentFeedback(report, candidate, references, directions) {
  const unmet = (report.predicted || []).filter(row => row.status !== "satisfied");
  const failed = unmet.length === 1 && unmet[0];
  const message = report.diagnostics?.[0]?.message || "The staged edits did not satisfy all declared goals.";
  if (failed && failed.predicate === "node.parent" && failed.status === "contradicted") {
    const index = candidate.findIndex(action => action.action_type === "add_node" && Object.is(action.id,failed.args[0]));
    const handle = [...references].find(([,record]) => record.kind === "node" && Object.is(record.id,failed.expected))?.[0];
    if (index >= 0 && handle) {
      return {code:"goal_parent_mismatch", message, action_index:index, field:"parent",
        action_type:"add_node", expected_handle:handle, unmet};
    }
  }
  if (failed && failed.predicate === "edge.direction" && failed.status === "contradicted" &&
      report.preconditions?.every(row => row.status === "satisfied") !== false &&
      directions.includes(failed.actual) && directions.includes(failed.expected) &&
      failed.actual !== failed.expected) {
    const edgeId = failed.args[0];
    const index = candidate.findIndex(action => action.action_type === "add_connection" && Object.is(action.id,edgeId));
    if (index >= 0) {
      return {code:"goal_edge_direction_mismatch", message, action_index:index, field:"direction",
        action_type:"add_connection", edge_id:edgeId, actual_direction:failed.actual,
        expected_direction:failed.expected, unmet};
    }
  }
  return {code:"goal_mismatch",message,unmet};
}

export async function verifyPreviewIntent(api, preview, actions, intention, evaluate) {
  const validation = {goal:intention.goal,plan:planReceipt(actions,intention.preconditions),
    initial:preview.result.initial,predicted:preview.result.facts,observed:null};
  const report = await evaluate(validation);
  current(api,preview.context);
  return {validation,report};
}

export async function previewExactRequest(api, intake, intention, evaluate) {
  if (!intention?.actions) throw Error("Use an explicit rename, fill, connection, or node placement request.");
  const actions = intention.actions;
  const preview = api.Operator({operation:"preview",expected:intake.expected,scope:intake.scope,include_document:true,
    actions,checks:intention.goal.requirements});
  const {validation,report}=await verifyPreviewIntent(api,preview,actions,intention,evaluate);
  return report.status==="satisfied"
    ? {status:"previewed",preview,actions,validation,attempts:[]}
    : {status:"refused",native:"accepted",intentReport:report,feedback:intentFeedback(
      report,actions,intake.references,intake.context.choices.direction),attempts:[]};
}

export async function proposeEdits(api, intake, {request, model, guided = true, useReferences = guided,
  guide, intention, evaluate, propose, maxAttempts=2, onAttempt = () => {}}) {
  const {expected, scope, context, adapted, references} = intake;
  const attempts = [];
  let feedback = null;
  for (let index = 0; index < (guided ? maxAttempts : 1); index++) {
    current(api, expected);
    onAttempt(index + 1);
    const result = await propose({request, model, guided, context:useReferences ? adapted : context, feedback, ...(guide&&{guide})});
    current(api, expected);
    const attempt = {response: result,native:"unreached"};
    attempts.push(attempt);
    if (result.question) return {status: "clarify", question: result.question, attempts};
    if (result.error) feedback = {code: "invalid_response", message: result.error};
    else {
      try {
        const actions = useReferences ? resolveReferences(result.actions, references) : result.actions;
        const checks = intention?.goal.requirements;
        attempt.native = "refused";
        const preview = api.Operator({operation: "preview", expected, scope, actions,include_document:true,...(checks&&{checks})});
        attempt.native = "accepted";
        if (preview.result.changes.length) {
          if (!intention) return {status: "previewed", preview, actions, attempts};
          const {validation,report}=await verifyPreviewIntent(api,preview,actions,intention,evaluate);
          attempt.intent = report;
          if (report.status === "satisfied") return {status:"previewed",preview,actions,attempts,validation,intentReport:report};
          feedback = intentFeedback(report,result.actions,references,context.choices.direction);
          if (report.status==="unavailable" || report.preconditions?.some(row=>row.status!=="satisfied")) {
            attempt.feedback=feedback;
            return {status:"refused",feedback,attempts};
          }
        } else feedback = {code: "empty_plan", message: "The actions make no changes. Address the requested edit or ask one question."};
      } catch (error) {
        if (error.operator?.code === "stale_revision") throw error;
        current(api,expected);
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
