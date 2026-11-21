import {equalNative, key, validate} from "./model.js";

const fields = ["title", "ThemeParams", "LayoutParams", "EditorParams", "InteractionParams", "ViewportParams", "metadata"];
export const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
export const own = (value, field) => Object.hasOwn(value, field);
export const ensure = (ok, message) => { if (!ok) throw Error(message); };
export const equal = (a, b) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => own(b, k) && equal(a[k], b[k]));
};
const safeField = field => !["__proto__", "prototype", "constructor"].includes(field);
export const change = (before, after, path = []) => {
  if (equalNative(before, after) || equal(before, after)) return [];
  if (object(before) && object(after) && Object.keys(before).length === Object.keys(after).length &&
      Object.keys(before).every(k => safeField(k) && own(after, k))) {
    return Object.keys(before).flatMap(field => change(before[field], after[field], [...path, field]));
  }
  return [{path, before, after}];
};

export function makeOperations(before, after) {
  before = validate(before);
  after = validate(after);
  ensure(key(before.id) === key(after.id), "Document identity cannot change in visual overrides");
  const ops = fields.flatMap(field => change(before[field], after[field], [field])
    .map(patch => ({kind: "document", ...patch})));
  for (const kind of ["nodes", "edges"]) {
    const old = new Map(before[kind].map(record => [key(record.id), record]));
    const next = new Map(after[kind].map(record => [key(record.id), record]));
    for (const [id, record] of old) {
      if (!next.has(id)) ops.push({kind, id: record.id, path: [], before: record, after: null});
      else ops.push(...change(record, next.get(id)).map(patch => ({kind, id: record.id, ...patch})));
    }
    for (const [id, record] of next) {
      if (!old.has(id)) ops.push({kind, id: record.id, path: [], before: null, after: record});
    }
    const predicted = [...old.keys()].filter(id => next.has(id)).concat([...next.keys()].filter(id => !old.has(id)));
    if (!equal(predicted, [...next.keys()])) {
      ops.push({kind: "order", field: kind, before: before[kind].map(x => x.id), after: after[kind].map(x => x.id)});
    }
  }
  return ops;
}

class RevisionConflict extends Error {
  constructor(message, operation, current, present = true) {
    super(message);
    this.operation = operation;
    this.current = current;
    this.present = present;
  }
}

function metadataConflict(operation, incoming, label, name) {
  const error = new RevisionConflict("Visual override conflicts with source at " + label +
    " metadata key " + JSON.stringify(name), operation, incoming);
  error.metadataKey = name;
  return error;
}

function replayMetadata(operation, incoming, label, resolve) {
  const {before, after} = operation;
  const absent = Symbol("absent metadata key");
  const value = (values, name) => own(values, name) ? values[name] : absent;
  const entries = [];
  // Keep the saved override whole. Independent keys can still be replayed safely.
  for (const name of new Set([...Object.keys(incoming), ...Object.keys(after)])) {
    const original = value(before, name), reviewed = value(after, name), current = value(incoming, name);
    const changed = !equal(original, reviewed);
    const contested = changed && !equal(original, current) && !equal(reviewed, current);
    const choice = contested ? resolve?.(operation, name, incoming) : null;
    if (contested && choice !== "visual" && choice !== "source")
      throw metadataConflict(operation, incoming, label, name);
    const merged = changed && choice !== "source" ? reviewed : current;
    if (merged !== absent) entries.push([name, merged]);
  }
  return Object.fromEntries(entries);
}

function reconcileOrder(before, canvas, source) {
  const rank = new Map(before.map((id, i) => [key(id), i]));
  const sameMembers = order => order.length === before.length &&
    new Set(order.map(key)).size === rank.size && order.every(id => rank.has(key(id)));
  if (!sameMembers(canvas)) return null;

  // A closed span contains exactly the base members of that span. Changes
  // within two disjoint closed spans cannot cross each other's boundaries.
  function spans(order) {
    const result = [];
    let start = 0, end = 0;
    for (const [i, id] of order.entries()) {
      end = Math.max(end, rank.get(key(id)));
      if (i !== end) continue;
      if (start !== end) result.push([start, end]);
      start = i + 1;
    }
    return result;
  }

  const reviewedSpans = spans(canvas), result = [...source];
  if (!sameMembers(source)) {
    const positions = new Map(source.map((id, i) => [key(id), i]));
    function locate(order, start, end) {
      const first = positions.get(key(order[start]));
      if (first === undefined) return null;
      for (let i = start + 1; i <= end; i++) {
        if (positions.get(key(order[i])) !== first + i - start) return null;
      }
      return first;
    }
    for (const [start, end] of reviewedSpans) {
      // A source insertion inside the span or a lost member requires a choice.
      if (locate(canvas, start, end) !== null) continue;
      const first = locate(before, start, end);
      if (first === null) return null;
      for (let i = start; i <= end; i++) result[first + i - start] = source[positions.get(key(canvas[i]))];
    }
    return result;
  }

  const incoming = spans(source);
  let next = 0;
  for (const [start, end] of reviewedSpans) {
    while (next < incoming.length && incoming[next][1] < start) next++;
    if (next < incoming.length && incoming[next][0] <= end) {
      if (!equal(canvas.slice(start, end + 1), source.slice(start, end + 1))) return null;
      continue;
    }
    for (let i = start; i <= end; i++) result[i] = canvas[i];
  }
  return result;
}

function applyDraft(base, operations, rebuilding, resolveMetadata, resolveField) {
  const result = structuredClone(validate(base));
  if (!operations.length) return result;
  const originalOrder = {nodes: result.nodes.map(x => x.id), edges: result.edges.map(x => x.id)};
  const records = Object.fromEntries(["nodes", "edges"].map(kind =>
    [kind, new Map(result[kind].map(record => [key(record.id), record]))]));
  for (const op of operations) {
    ensure(object(op) && ["document", "nodes", "edges", "order"].includes(op.kind), "Unknown visual operation");
    if (op.kind === "order") {
      ensure(["nodes", "edges"].includes(op.field) && Array.isArray(op.after), "Invalid visual order");
      const current = [...records[op.field].values()].map(item => item.id);
      if (rebuilding && equal(current, op.after)) continue;
      const original = originalOrder[op.field];
      const order = equal(original, op.before) ? op.after :
        (rebuilding && equal(original, current) ? reconcileOrder(op.before, op.after, original) : null);
      if (order === null) throw new RevisionConflict("Visual order conflicts with source", op, original);
      ensure(order.length === records[op.field].size, "Invalid visual order");
      const ids = order.map(key);
      ensure(new Set(ids).size === ids.length && ids.every(id => records[op.field].has(id)), "Invalid visual order");
      records[op.field] = new Map(ids.map(id => [id, records[op.field].get(id)]));
      continue;
    }
    const label = op.kind === "document" ? "diagram" : String(op.id);
    ensure(Array.isArray(op.path) && op.path.every(k =>
      typeof k === "string" && safeField(k)), "Invalid visual operation path");
    const map = records[op.kind];
    const id = map ? key(op.id) : null;
    if (map && op.path.length === 0) {
      const current = map.get(id) ?? null;
      if (rebuilding && equal(current, op.after)) continue;
      if (!equal(current, op.before))
        throw new RevisionConflict("Visual override conflicts with source at " + label, op, current, map.has(id));
      if (op.after === null) map.delete(id);
      else {
        ensure(key(op.after.id) === id, "Visual operation cannot change a record identity");
        map.set(id, structuredClone(op.after));
      }
      continue;
    }
    ensure(op.path.length && (map ? op.path[0] !== "id" : fields.includes(op.path[0])), "Invalid visual field");
    let target = map ? map.get(id) : result;
    for (const part of op.path.slice(0, -1)) {
      if (!object(target) || !own(target, part))
        throw new RevisionConflict("Missing visual override target " + label, op, null, false);
      target = target[part];
    }
    const field = op.path.at(-1);
    if (!object(target) || !own(target, field))
      throw new RevisionConflict("Missing visual override field " + label, op, null, false);
    if (rebuilding && equal(target[field], op.after)) continue;
    if (equal(target[field], op.before)) {
      target[field] = structuredClone(op.after);
      continue;
    }
    if (rebuilding && op.path.length === 1 && field === "metadata" &&
        object(op.before) && object(op.after) && object(target[field])) {
      target[field] = structuredClone(replayMetadata(op, target[field], label, resolveMetadata));
      continue;
    }
    const conflict = new RevisionConflict("Visual override conflicts with source at " + label + "." +
      op.path.join("."), op, target[field]);
    const choice = resolveField?.(conflict);
    if (choice === "visual") target[field] = structuredClone(op.after);
    else if (choice !== "source") throw conflict;
  }
  for (const kind of ["nodes", "edges"]) result[kind] = [...records[kind].values()];
  return result;
}

export function applyOperations(base, operations) {
  return validate(applyDraft(base, operations, false));
}

export const edgeRelationship = [
  ["source"], ["target"], ["EdgeParams", "source_port"], ["EdgeParams", "target_port"], ["EdgeParams", "direction"],
];
const nodeFrame = [["NodeParams", "parent"], ["NodeParams", "x"], ["NodeParams", "y"]];
export const positionEdit = ({kind, path}) => kind === "nodes" &&
  path?.[0] === "NodeParams" && ["x", "y"].includes(path[1]);
export const sameParentFrame = nodes => nodes.every(node =>
  node && equal(node.NodeParams.parent, nodes[0].NodeParams.parent));
const shapeGeometry = [
  ...["shape", "path", "vertices", "clip_path", "sector_start", "sector_sweep", "sector_inner"]
    .map(name => ["NodeParams", name]),
  ["ImageParams"],
];

function isShapeOperation(operation) {
  return operation.kind === "nodes" && shapeGeometry.some(path =>
    path.every((field, index) => operation.path?.[index] === field));
}

function replayShapeChoices(base, reviewed, incoming, operations, resolveField) {
  const ids = new Set(operations.filter(isShapeOperation).map(operation => key(operation.id)));
  if (!ids.size) return operations;
  const indexes = [base, reviewed, incoming].map(document =>
    new Map(document.nodes.filter(node => ids.has(key(node.id))).map(node => [key(node.id), node])));
  const read = node => shapeGeometry.map(path => path.reduce((value, field) => value[field], node));
  const resolved = new Set();
  const chosenOperations = [];
  for (const id of ids) {
    const nodes = indexes.map(index => index.get(id));
    if (nodes.some(node => !node || node.NodeContentParams.kind !== "plain" || node.NodeParams.shape === "group")) continue;
    const [before, after, current] = nodes.map(read);
    if (after[0] === current[0] || equal(before, after) || equal(before, current)) continue;
    const operation = {kind: "nodes", id: nodes[0].id, field: "shape", paths: shapeGeometry, before, after};
    const conflict = new RevisionConflict("Competing shape geometry at " + JSON.stringify(operation.id),
      operation, current);
    const choice = resolveField?.(conflict);
    if (choice !== "visual" && choice !== "source") throw conflict;
    resolved.add(id);
    if (choice === "visual") {
      for (const [index, path] of shapeGeometry.entries()) {
        if (!equal(current[index], after[index])) chosenOperations.push({
          kind: "nodes", id: operation.id, path, before: current[index], after: after[index],
        });
      }
    }
  }
  return resolved.size ? operations.filter(operation =>
    !isShapeOperation(operation) || !resolved.has(key(operation.id))).concat(chosenOperations) : operations;
}

export function replayOperations(base, reviewed, incoming, operations, resolveMetadata, resolveField) {
  operations = replayShapeChoices(base, reviewed, incoming, operations, resolveField);
  const result = applyDraft(incoming, operations, true, resolveMetadata, resolveField);
  for (const [kind, paths] of [["edges", edgeRelationship], ["nodes", nodeFrame]]) {
    const ids = new Set(operations.filter(op => op.kind === kind &&
      paths.some(path => equal(path, op.path))).map(op => key(op.id)));
    if (!ids.size) continue;
    const index = revision => new Map(revision[kind]
      .filter(record => ids.has(key(record.id))).map(record => [key(record.id), record]));
    const original = index(base), edits = index(reviewed), source = index(incoming), merged = index(result);
    const read = record => paths.map(path => path.reduce((value, field) => value[field], record));
    for (const id of ids) {
      if (!original.has(id) || !edits.has(id) || !source.has(id)) continue;
      const before = read(original.get(id)), after = read(edits.get(id)), current = read(source.get(id));
      if (kind === "nodes" && equal(before[0], after[0]) && equal(before[0], current[0])) continue;
      const combined = read(merged.get(id));
      if (equal(combined, current) || equal(combined, after)) continue;
      const typedId = original.get(id).id;
      const description = kind === "edges" ? "connector endpoints or direction" : "group-relative position";
      throw new RevisionConflict("Competing " + description + " at " + JSON.stringify(typedId),
        {kind, id: typedId, paths, before, after}, current);
    }
  }
  return validate(result);
}

export function compareRevisions(before, after) {
  return makeOperations(before, after).map(operation => ({
    ...operation,
    change: operation.kind === "order" ? "reordered" :
      operation.path.length ? "updated" : operation.before === null ? "added" : "removed",
  }));
}

function reconciliationConflict(error, id) {
  return {
    reason: "overlapping_edit", message: error.message, operation: error.operation,
    incoming: error.current, incoming_present: error.present, diagram_id: id,
    ...(error.metadataKey === undefined ? {} : {metadata_key: error.metadataKey}),
    choices: error.choices ?? [],
  };
}

export function reconcileRevisions(base, reviewed, incoming, decisions = [], collectConflicts = false) {
  base = validate(base);
  incoming = validate(incoming);
  ensure(key(base.id) === key(incoming.id), "Document identity cannot change in reconciliation");
  reviewed = validate(reviewed);
  const operations = makeOperations(base, reviewed);
  const validDecision = item => object(item) && Object.keys(item).length === 2 &&
    ["visual", "source"].includes(item.choice) && object(item.conflict) &&
    item.conflict.reason === "overlapping_edit" &&
    key(item.conflict.diagram_id) === key(base.id) &&
    equal(item.conflict.choices, ["visual", "source"]);
  ensure(Array.isArray(decisions) && decisions.length <= 32 && decisions.every(validDecision),
    "Choose up to 32 current diagram conflicts with a visual or source decision");
  ensure(decisions.every((item, i) => decisions.findIndex(other => equal(other.conflict, item.conflict)) === i),
    "Duplicate reconciliation decision");

  const used = new Set(), pending = [];
  const limit = Symbol("publication decision limit");
  const refused = conflict => ({status: "conflict", document: null, changes: [], conflict});
  const decide = error => {
    error.choices = ["visual", "source"];
    const receipt = reconciliationConflict(error, base.id);
    const index = decisions.findIndex(decision => equal(decision.conflict, receipt));
    if (index < 0) {
      if (!collectConflicts) throw error;
      if (pending.length + decisions.length >= 32) throw limit;
      pending.push(receipt);
      // Continue inspecting the remaining operations on the incoming value.
      // The provisional document is discarded whenever a choice is pending.
      return "source";
    }
    used.add(index);
    return decisions[index].choice;
  };
  const resolveMetadata = (operation, name, current) => decide(metadataConflict(operation, current,
    operation.kind === "document" ? "diagram" : String(operation.id), name));
  let nodeIndex;
  const resolveField = err => {
    const {kind, path, id, field} = err.operation;
    if (kind === "nodes" && field === "shape") return decide(err);
    if (["label", "title", "metadata", "NodeStyleParams", "EdgeStyleParams"].includes(path[0]))
      return decide(err);
    if (positionEdit(err.operation)) {
      nodeIndex ??= [base, reviewed, incoming].map(value => new Map(value.nodes.map(node => [key(node.id), node])));
      if (sameParentFrame(nodeIndex.map(index => index.get(key(id))))) return decide(err);
    }
    return null;
  };
  try {
    const document = replayOperations(base, reviewed, incoming, operations, resolveMetadata, resolveField);
    if (used.size !== decisions.length) return {
      status: "conflict", document: null, changes: [],
      conflict: {reason: "stale_decision", message: "A supplied decision does not match a current conflict",
        unused_decisions: decisions.flatMap((_, index) => used.has(index) ? [] : [index + 1])},
    };
    if (pending.length) {
      const result = refused(pending[0]);
      return pending.length === 1 ? result : {...result, conflicts: pending};
    }
    return {status: "ready", document, changes: compareRevisions(incoming, document), conflict: null};
  } catch (error) {
    if (error === limit) return refused({reason: "decision_limit",
      message: "A refresh can resolve up to 32 conflicts. Submit a reviewed diagram with fewer competing changes."});
    let conflict;
    if (error instanceof RevisionConflict) {
      conflict = reconciliationConflict(error, base.id);
    } else if (error.message.startsWith("DIAGRAMENGINE: ")) {
      conflict = {reason: "invalid_combination", message: error.message};
    } else {
      throw error;
    }
    // A structural error makes the provisional combination uncertain. Show
    // the original first-review flow until that choice has been resolved.
    return refused(pending[0] ?? conflict);
  }
}
