import {randomUUID, createHash} from "node:crypto";
import {writeFile, rename, mkdir, open, unlink} from "node:fs/promises";
import {basename, dirname, join, resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {parseData, stringifyData, validate, key, equalNative, code, record} from "../js/model.js";
import {makeTemplate} from "../js/templates.js";
import {exportInterchange} from "../js/interchange.js";

import {checkPublication} from "./analytical.mjs";
import {checkReferences} from "./references.mjs";

export {parseData, stringifyData};
const format = "DiagramEngineStudio";
const header = ["format", "version", "revision", "title", "language", "source", "base", "operations", "references", "context", "publication"];
const fields = ["title", "ThemeParams", "LayoutParams", "EditorParams", "InteractionParams", "ViewportParams", "metadata"];
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const own = (value, field) => Object.hasOwn(value, field);
const ensure = (ok, message) => { if (!ok) throw Error(message); };
const equal = (a, b) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => own(b, k) && equal(a[k], b[k]));
};
const change = (before, after, path = []) => {
  if (equalNative(before, after) || equal(before, after)) return [];
  if (object(before) && object(after) && Object.keys(before).length === Object.keys(after).length &&
      Object.keys(before).every(k => own(after, k))) {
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

export function applyOperations(base, operations, rebuilding = false) {
  const result = structuredClone(validate(base));
  const originalOrder = {nodes: result.nodes.map(x => x.id), edges: result.edges.map(x => x.id)};
  const records = Object.fromEntries(["nodes", "edges"].map(kind =>
    [kind, new Map(result[kind].map(record => [key(record.id), record]))]));
  for (const op of operations) {
    ensure(object(op) && ["document", "nodes", "edges", "order"].includes(op.kind), "Unknown visual operation");
    if (op.kind === "order") {
      ensure(["nodes", "edges"].includes(op.field) && Array.isArray(op.after) &&
        op.after.length === records[op.field].size, "Invalid visual order");
      if (rebuilding && equal([...records[op.field].values()].map(item => item.id), op.after)) continue;
      ensure(equal(originalOrder[op.field], op.before), "Visual order conflicts with source");
      const ids = op.after.map(key);
      ensure(new Set(ids).size === ids.length && ids.every(id => records[op.field].has(id)), "Invalid visual order");
      records[op.field] = new Map(ids.map(id => [id, records[op.field].get(id)]));
      continue;
    }
    const label = op.kind === "document" ? "diagram" : String(op.id);
    ensure(Array.isArray(op.path) && op.path.every(k =>
      typeof k === "string" && !["__proto__", "prototype", "constructor"].includes(k)), "Invalid visual operation path");
    const map = records[op.kind];
    const id = map ? key(op.id) : null;
    if (map && op.path.length === 0) {
      const current = map.get(id) ?? null;
      if (rebuilding && equal(current, op.after)) continue;
      ensure(equal(current, op.before), "Visual override conflicts with source at " + label);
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
      ensure(object(target) && own(target, part), "Missing visual override target " + label);
      target = target[part];
    }
    const field = op.path.at(-1);
    ensure(object(target) && own(target, field), "Missing visual override field " + label);
    if (rebuilding && equal(target[field], op.after)) continue;
    ensure(equal(target[field], op.before), "Visual override conflicts with source at " + label + "." + op.path.join("."));
    target[field] = structuredClone(op.after);
  }
  for (const kind of ["nodes", "edges"]) result[kind] = [...records[kind].values()];
  return validate(result);
}

export function project(title = "Untitled project", template = "simple-flow") {
  const base = makeTemplate(template === "simple-flow" ? "approval" : template, title, null, "studio-" + randomUUID());
  return check({format, version: 1, revision: randomUUID(), title, language: "python", source: "", base, operations: [], references: [], context: "", publication: null});
}

export function check(value) {
  if (object(value) && value.format === format && value.version === 1 &&
      !own(value, "references") && !own(value, "context"))
    value = {...value, references: [], context: ""};
  if (object(value) && value.format === format && value.version === 1 && !own(value, "publication"))
    value = {...value, publication: null};
  ensure(object(value) && Object.keys(value).length === header.length && header.every(k => own(value, k)) &&
    value.format === format && value.version === 1 && typeof value.title === "string" &&
    typeof value.revision === "string" && /^[0-9a-f-]{36}$/.test(value.revision) &&
    Array.isArray(value.operations), "Invalid Studio project");
  checkSource(value.language, value.source);
  ensure(value.operations.length <= 100000, "Studio project exceeds limits");
  checkReferences(value.references);
  if (value.publication !== null) checkPublication(value.publication);
  ensure(typeof value.context === "string" && value.context.length <= 100000, "Invalid reconstruction context");
  applyOperations(value.base, value.operations);
  return value;
}

function checkSource(language, source) {
  ensure((language === "r" || language === "python") && typeof source === "string",
    "Choose R or Python and supply source text.");
  ensure(source.length <= 1000000, "Source exceeds the Studio size limit.");
}

// The current project has already been validated at its load or edit boundary.
export function updateSource(value, language, source) {
  checkSource(language, source);
  if (language === value.language && source === value.source) return value;
  return {...value, language, source};
}

export function updateViewport(value, viewport) {
  const view = record(viewport, "ViewportParams");
  const {base, operations} = value;
  // Interaction bounds can themselves be retained visual edits.
  const other = operations.filter(op => op.kind !== "document" || op.path[0] !== "ViewportParams");
  const authoredBounds = other.some(op => op.kind === "document" && op.path[0] === "InteractionParams");
  const bounds = authoredBounds ? effective(value).InteractionParams : (base.InteractionParams ?? validate(base).InteractionParams);
  ensure(view.zoom >= bounds.min_zoom && view.zoom <= bounds.max_zoom, "Viewport outside interaction zoom range");
  const prior = value.operations.filter(op => op.kind === "document" && op.path[0] === "ViewportParams");
  const baseView = base.ViewportParams ?? validate(base).ViewportParams;
  const next = change(baseView, view, ["ViewportParams"]).map(patch => ({kind: "document", ...patch}));
  return equal(prior, next) ? value : {...value, operations: [...other, ...next]};
}

export function effective(value) {
  return applyOperations(value.base, value.operations);
}

export class ViewportConflict extends Error {
  constructor() {
    super("The source and the visual editor both set the canvas view. Choose which view to keep.");
  }
}

export function rebuilt(value, base, viewport = null) {
  const isViewport = op => op.kind === "document" && op.path[0] === "ViewportParams";
  const document = applyOperations(base, value.operations.filter(op => !isViewport(op)), true);
  const before = validate(value.base).ViewportParams;
  const view = effective(value).ViewportParams;
  if (viewport === "visual" || (!viewport && equal(document.ViewportParams, before))) {
    document.ViewportParams = view;
  } else if (!viewport && !equal(view, before) && !equal(document.ViewportParams, view)) {
    throw new ViewportConflict();
  }
  return check({...value, base, operations: makeOperations(base, document)});
}

export const token = text => createHash("sha256").update(text).digest("hex");
export const workspaceFile = path => join(resolve(path), "studio.json");
const missing = error => error.code === "ENOENT";
const maxProjectBytes = 64 * 1024 * 1024;
const maxRecoveryBytes = maxProjectBytes + 64 * 1024;

export async function recoveryTarget(recovery) {
  const {file, token: expected} = recovery;
  if (typeof file !== "string" || !/^[a-f0-9]{64}$/.test(expected ?? "")) return null;
  try {
    return (await load(file)).token === expected ? {file, token: expected} : null;
  } catch {
    return null;
  }
}
async function readProjectBytes(path, limit = maxProjectBytes) {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    ensure(info.isFile() && info.size <= limit, "Studio file must be a regular file within its size limit");
    const bytes = Buffer.allocUnsafe(info.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    ensure(offset === info.size, "Project size changed while reading. Reopen and try again.");
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}

function decodeProject(bytes) {
  return parseData(new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes));
}

export async function load(path) {
  const bytes = await readProjectBytes(path);
  return {value: check(decodeProject(bytes)), token: token(bytes)};
}

export async function loadRecovery(path) {
  const record = decodeProject(await readProjectBytes(path, maxRecoveryBytes));
  ensure(record && (record.file === null || typeof record.file === "string") &&
    (record.token === null || (typeof record.token === "string" && /^[a-f0-9]{64}$/.test(record.token))),
  "Invalid Studio recovery record.");
  return {...record, project: check(record.project)};
}

export async function saveRecovery(path, record) {
  const raw = stringifyData(record);
  ensure(Buffer.byteLength(raw, "utf8") <= maxRecoveryBytes, "Recovery exceeds the Studio file size limit.");
  await atomicFile(path, raw);
}

export async function atomicFile(path, raw) {
  const temporary = join(dirname(path), "." + basename(path) + "." + randomUUID() + ".tmp");
  const file = await open(temporary, "wx");
  try {
    try { await file.writeFile(raw, "utf8"); await file.sync(); }
    finally { await file.close(); }
    // Windows can briefly deny replacement while another process reads the file.
    // Keep the original in place and retry the same atomic operation.
    for (const pause of [15, 45, 120, 0]) {
      try {
        await rename(temporary, path);
        break;
      } catch (error) {
        if (!pause || process.platform !== "win32" || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
        await delay(pause);
      }
    }
  } finally {
    await unlink(temporary).catch(error => { if (!missing(error)) throw error; });
  }
}

export async function save(path, value, expected = null) {
  value = check(value);
  await mkdir(dirname(path), {recursive: true});
  const lock = path + ".lock";
  const handle = await open(lock, "wx").catch(error => {
    if (error.code === "EEXIST") throw Error("Project is locked by another Studio writer");
    throw error;
  });
  try {
    const actual = await readProjectBytes(path).then(token).catch(error => {
      if (!missing(error)) throw error;
      return null;
    });
    ensure(actual === expected, "Project changed on disk. Reload or save to a different file.");
    value = {...value, revision: randomUUID()};
    const raw = stringifyData(value, 2) + "\n";
    ensure(Buffer.byteLength(raw, "utf8") <= maxProjectBytes, "Project exceeds the 64 MiB reopen limit.");
    await atomicFile(path, raw);
    return {value, token: token(raw)};
  } finally {
    await handle.close();
    await unlink(lock);
  }
}

export async function exportProject(value, path, kind) {
  const document = effective(value);
  ensure(["json", "mermaid", "dot", "drawio", "python", "r"].includes(kind), "Choose json, mermaid, dot, drawio, python or r");
  const body = kind === "json" ? stringifyData(document, 2) : ["python", "r"].includes(kind) ? code(document, kind) : await exportInterchange(document, kind);
  await writeFile(path, body + "\n", {flag: "wx"});
}
