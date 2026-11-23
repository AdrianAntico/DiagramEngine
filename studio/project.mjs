import {packHistory, revisionFingerprint, unpackHistory} from "./project-history.mjs";
import {randomUUID, createHash} from "node:crypto";
import {writeFile, rename, mkdir, open, unlink} from "node:fs/promises";
import {basename, dirname, join, resolve} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {parseData, stringifyData, validate, code, equalNative, record, key} from "../js/model.js";
import {applyOperations, change, compareRevisions, makeOperations, replayOperations, edgeRelationship, positionEdit, sameParentFrame, ensure, equal, object, own} from "../js/revisions.js";
import {makeTemplate} from "../js/templates.js";
import {exportInterchange} from "../js/interchange.js";

import {checkReferences} from "./references.mjs";
import {readBoundedFile} from "./read-file.mjs";

export {makeOperations, parseData, stringifyData};
const format = "DiagramEngineStudio";
const header = ["format", "version", "revision", "title", "language", "source", "base", "operations", "references", "context"];
export function project(title = "Untitled project", template = "simple-flow") {
  const starter = makeTemplate(template === null || template === "simple-flow" ? "approval" : template,
    title, null, "studio-" + randomUUID());
  const base = template === null ? {...starter, nodes: [], edges: [], metadata: {}} : starter;
  return check({format, version: 1, revision: randomUUID(), title, language: "python", source: "", base, operations: [], references: [], context: ""});
}

const viewportOperation = operation => operation.kind === "document" && operation.path[0] === "ViewportParams";

export function projectSnapshot(value) {
  const {base, language, source, operations} = value;
  return {base, language, source,
    operations: operations.some(viewportOperation) ? operations.filter(op => !viewportOperation(op)) : operations};
}

export function applyRevision(value, expected, replacement) {
  const active = projectSnapshot(value);
  const sameRetainedBase = active.base === expected.base &&
    active.language === expected.language && active.source === expected.source &&
    equalNative(active.operations, expected.operations);
  ensure(sameRetainedBase || revisionFingerprint(active, stringifyData) === revisionFingerprint(expected, stringifyData),
    "The project has changed since this history step.");
  const next = {...value, ...replacement};
  // A replacement diagram owns a different coordinate space. Use its
  // authored camera when traversing that history boundary.
  if (key(expected.base.id) !== key(replacement.base.id)) return next;
  const view = effective(value).ViewportParams;
  const {min_zoom, max_zoom} = effective(next).InteractionParams;
  return view.zoom >= min_zoom && view.zoom <= max_zoom ? updateViewport(next, view) : next;
}

export function projectHistory(value) {
  if (!own(value, "history")) return null;
  return unpackHistory(value.history, projectSnapshot(value), snapshot => {
    ensure(object(snapshot) && Object.keys(snapshot).length === 4 &&
      ["base", "language", "source", "operations"].every(field => own(snapshot, field)) &&
      Array.isArray(snapshot.operations) && snapshot.operations.length <= 100000 &&
      !snapshot.operations.some(viewportOperation), "Invalid diagram history state.");
    checkSource(snapshot.language, snapshot.source);
    applyOperations(snapshot.base, snapshot.operations);
  }, stringifyData);
}

export function check(value) {
  if (object(value) && value.format === format && value.version === 1 &&
      !own(value, "references") && !own(value, "context"))
    value = {...value, references: [], context: ""};
  if (value?.format === format) {
    ensure(!own(value, "boardPages") && !own(value, "activeBoard") && !own(value, "boardJournal") &&
      (!own(value, "publication") || value.publication === null),
      "This project contains Unified Studio records. Open it with the archived Unified Studio and export the diagram separately.");
    if (own(value, "publication")) {
      const {publication, ...diagramProject} = value;
      value = diagramProject;
    }
  }
  const extras = object(value) && own(value, "history") ? 1 : 0;
  ensure(object(value) && Object.keys(value).length === header.length + extras && header.every(k => own(value, k)) &&
    value.format === format && value.version === 1 && typeof value.title === "string" &&
    typeof value.revision === "string" && /^[0-9a-f-]{36}$/.test(value.revision) &&
    Array.isArray(value.operations), "Invalid Studio project");
  checkSource(value.language, value.source);
  ensure(value.operations.length <= 100000, "Studio project exceeds limits");
  checkReferences(value.references);
  projectHistory(value);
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

export function updateVisual(value, document) {
  const operations = makeOperations(value.base, document);
  if (equal(operations, value.operations)) return value;
  ensure(operations.length <= 100000, "Studio project exceeds limits");
  applyOperations(value.base, operations);
  return {...value, operations};
}

export function effective(value) {
  return applyOperations(value.base, value.operations);
}

export function sameReconstructionSource(draft, base, direct) {
  if (draft.id !== base.id) return false;
  const evidence = draft.metadata.reconstruction, final = base.metadata.reconstruction;
  if (equal(evidence, final)) return true;
  // A progress draft carries the immutable source evidence before the worker
  // appends the final optimization report. A kept edit must not claim a report
  // from an automatic result the user never adopted.
  if (!direct || !object(evidence) || !object(final) ||
      own(evidence, "optimization") || !own(final, "optimization")) return false;
  const {optimization, ...source} = final;
  return equal(evidence, source);
}

const reservedWindowsName = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3]) *(?:\.|$)/iu;
export function projectSaveName(value, path) {
  if (path) return basename(path);
  const stem = effective(value).title.trim().slice(0, 120)
    .replace(/[\s\p{Cc}\p{Cs}<>:"/\\|?*]+/gu, " ").replace(/^[.\s]+|[.\s]+$/gu, "");
  return (reservedWindowsName.test(stem) ? "Diagram " + stem : stem || "Untitled project") + ".destudio";
}

export class ViewportConflict extends Error {
  constructor(keepCanvas = true) {
    super(keepCanvas ? "The source and the visual editor both set the canvas view. Choose which view to keep."
      : "The canvas zoom is outside the proposed interaction range. Use the new source view to keep reviewing.");
    this.keepCanvas = keepCanvas;
  }
}

function connectorOperations({operation: {kind, id, paths, after}, incoming}) {
  return paths.flatMap((path, index) => equal(incoming[index], after[index]) ? [] :
    [{kind, id, path, before: incoming[index], after: after[index]}]);
}

export function rebuilt(value, base, viewport = null, decisions = []) {
  const metadataDecisions = decisions.filter(decision => decision.metadataKey !== undefined);
  const shapeDecisions = decisions.filter(decision => decision.operation.field === "shape");
  const otherDecisions = decisions.filter(decision =>
    decision.metadataKey === undefined && decision.operation.field !== "shape");
  const visual = value.operations.filter(op => !viewportOperation(op)).flatMap(operation => {
    const decision = otherDecisions.find(({operation: conflict}) => equal(conflict, operation) ||
      (conflict.paths && conflict.kind === operation.kind && conflict.id === operation.id &&
        conflict.paths.some(path => equal(path, operation.path))));
    if (!decision) return [operation];
    return decision.choice === "source" || decision.operation.paths ? [] :
      [{...operation, before: decision.incoming}];
  });
  for (const decision of otherDecisions) {
    if (decision.choice === "visual" && decision.operation.paths) visual.push(...connectorOperations(decision));
  }
  if (visual.length && base?.id !== value.base.id)
    throw Error("Replay requires the same diagram ID. Review a different diagram in a separate workspace.");
  const prior = validate(value.base), reviewed = effective(value);
  const resolveMetadata = (operation, key, incoming) => metadataDecisions.find(decision =>
    decision.metadataKey === key && equal(decision.operation, operation) && equal(decision.incoming, incoming))?.choice;
  const resolveShape = conflict => conflict.operation.field === "shape" && shapeDecisions.find(decision =>
    equal(decision.operation, conflict.operation) && equal(decision.incoming, conflict.current))?.choice;
  const document = replayOperations(prior, reviewed, validate(base), visual, resolveMetadata, resolveShape);
  const before = prior.ViewportParams;
  const view = reviewed.ViewportParams;
  const {min_zoom: minimum, max_zoom: maximum} = document.InteractionParams;
  const canvasFits = view.zoom >= minimum && view.zoom <= maximum;
  if (viewport === "visual" || (!viewport && equal(document.ViewportParams, before))) {
    if (!canvasFits) throw new ViewportConflict(false);
    document.ViewportParams = view;
  } else if (!viewport && !equal(view, before) && !equal(document.ViewportParams, view)) {
    throw new ViewportConflict(canvasFits);
  }
  return check({...value, base, operations: makeOperations(base, document)});
}

function canKeepCanvas(operation, present, value, base) {
  if (operation.kind === "nodes" && operation.field === "shape") return present;
  if (!present || !operation.path?.length || operation.paths) return false;
  if (positionEdit(operation)) {
    const target = key(operation.id);
    return sameParentFrame([validate(value.base), effective(value), validate(base)].map(diagram =>
      diagram.nodes.find(node => key(node.id) === target)));
  }
  return operation.kind !== "nodes" || !equal(operation.path, ["NodeParams", "parent"]);
}

function connectorConflict(conflict, value, base, decisions, viewport) {
  const {operation, present} = conflict;
  if (operation.kind !== "edges" || (!operation.paths &&
      !edgeRelationship.some(path => equal(path, operation.path)))) return;
  if (!operation.paths) {
    const read = diagram => {
      const edge = diagram.edges.find(edge => edge.id === operation.id);
      return edge ? edgeRelationship.map(path => path.reduce((record, field) => record[field], edge)) : null;
    };
    conflict.operation = {kind: "edges", id: operation.id, paths: edgeRelationship,
      before: read(validate(value.base)), after: read(effective(value))};
    conflict.incoming = present ? read(validate(base)) : null;
    if (present) conflict.message = "Competing connector endpoints or direction at " + stringifyData(operation.id);
  }
  if (!present || !conflict.incoming || !conflict.operation.after) {
    conflict.keepCanvas = false;
    return;
  }
  const choice = {...conflict, choice: "visual"};
  try {
    try {
      rebuilt(value, base, viewport, [...decisions, choice]);
    } catch (error) {
      // Other conflicts still need decisions. Validate this attachment on the
      // incoming document, then replay with every decision before proposing Apply.
      if (!error.operation && !(error instanceof ViewportConflict)) throw error;
      applyOperations(base, connectorOperations(choice));
    }
    conflict.keepCanvas = true;
  } catch (error) {
    if (!error.message.startsWith("DIAGRAMENGINE: ")) throw error;
    conflict.keepCanvas = false;
    conflict.message += ". Canvas attachment unavailable: " + error.message.slice("DIAGRAMENGINE: ".length);
  }
}

export function reviewBuild(value, base, decisions = [], viewport = null, detailed = true) {
  let proposal;
  try {
    proposal = rebuilt(value, base, viewport, decisions);
  } catch (error) {
    if (error instanceof ViewportConflict) return {proposal: null, conflict: {
      message: error.message, type: "viewport", keepCanvas: error.keepCanvas,
      operation: {kind: "document", path: ["ViewportParams"], before: value.base.ViewportParams,
        after: effective(value).ViewportParams},
      present: true, incoming: base.ViewportParams,
    }};
    if (!error.operation) throw error;
    const conflict = {message: error.message, type: "edit", operation: error.operation,
      incoming: error.current, present: error.present, keepCanvas: canKeepCanvas(error.operation, error.present, value, base)};
    if (error.metadataKey !== undefined) conflict.metadataKey = error.metadataKey;
    connectorConflict(conflict, value, base, decisions, viewport);
    return {proposal: null, conflict};
  }
  if (!detailed) return {proposal, conflict: null};
  const diagram = effective(proposal);
  const previous = effective(value);
  const changes = previous.id === diagram.id ? compareRevisions(previous, diagram) : null;
  return {proposal, diagram, changes, conflict: null};
}

export function chooseBuildConflict(conflict, choice, decisions, viewport) {
  ensure(conflict && (choice === "source" || (choice === "visual" && conflict.keepCanvas)), "This choice is unavailable");
  return conflict.type === "viewport" ? {decisions, viewport: choice} :
    {decisions: [...decisions, {operation: conflict.operation, incoming: conflict.incoming, choice,
      ...(conflict.metadataKey !== undefined && {metadataKey: conflict.metadataKey})}], viewport};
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
    // The recovery snapshot was already validated. The saved file only has to
    // match the exact bytes originally opened, just as it does before Save.
    const actual = token(await readBoundedFile(file, maxProjectBytes, "Project"));
    return actual === expected ? {file, token: expected} : null;
  } catch {
    return null;
  }
}
function decodeProject(bytes, manifestFallback = false) {
  return parseData(new TextDecoder("utf-8", {fatal: true, ignoreBOM: !manifestFallback}).decode(bytes));
}

export function fromNativeDiagram(diagram) {
  const base = validate(diagram);
  return check({format, version: 1, revision: randomUUID(), title: base.title, language: "python",
    source: "", base, operations: [], references: [], context: ""});
}

export async function load(path, {allowNative = false, manifestFallback = false} = {}) {
  const bytes = await readBoundedFile(path, maxProjectBytes, "Project");
  const value = decodeProject(bytes, manifestFallback);
  if (allowNative) {
    if (value?.format === "DiagramEngine") return {value: fromNativeDiagram(value), token: null};
    if (value?.format === "DiagramEngineDocument")
      throw Error("This file is a multi-page publication. Open the companion HTML to browse it, or open source.diagram.json to edit the source in Studio.");
  }
  if (manifestFallback && value?.format !== format) return null;
  return {value: check(value), token: token(bytes)};
}

export async function loadRecovery(path) {
  const record = decodeProject(await readBoundedFile(path, maxRecoveryBytes, "Recovery"));
  ensure(record && (record.file === null || typeof record.file === "string") &&
    (record.token === null || (typeof record.token === "string" && /^[a-f0-9]{64}$/.test(record.token))),
  "Invalid Studio recovery record.");
  return {...record, project: check(record.project)};
}

export async function saveRecovery(path, record, entries, cursor) {
  const project = entries ? withHistory(record.project, entries, cursor) : record.project;
  let raw;
  try {
    raw = stringifyData({...record, project});
  } catch (error) {
    if (!entries || !project.history || error.message !== "Metadata nesting exceeds 30") throw error;
  }
  if (entries && project.history && (!raw || Buffer.byteLength(raw, "utf8") > maxRecoveryBytes)) {
    const {history, ...active} = project;
    raw = stringifyData({...record, project: active});
  }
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

function withHistory(value, entries, cursor) {
  const {history: persisted, ...active} = value;
  let history;
  try {
    history = packHistory(entries, cursor, projectSnapshot(value), stringifyData);
  } catch (error) {
    if (error.message !== "Metadata nesting exceeds 30") throw error;
  }
  return history ? {...active, history} : active;
}

export async function saveWithHistory(path, value, expected, entries, cursor) {
  const next = withHistory(value, entries, cursor);
  try {
    return await save(path, next, expected);
  } catch (error) {
    if (!next.history || !["Project exceeds the 64 MiB reopen limit.", "Metadata nesting exceeds 30"].includes(error.message))
      throw error;
    const {history, ...active} = next;
    return save(path, active, expected);
  }
}

export async function saveProjectEdit(path, value, next, expected, origin = "agent") {
  const saved = projectHistory(value);
  const entries = saved ? saved.entries.slice(0, saved.cursor) : [];
  entries.push({previous: projectSnapshot(value), next: projectSnapshot(next), origin});
  return saveWithHistory(path, next, expected, entries, entries.length);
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
    const actual = await readBoundedFile(path, maxProjectBytes, "Project").then(token).catch(error => {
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
