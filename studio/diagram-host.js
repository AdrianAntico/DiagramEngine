import {parseData, validate} from "../js/model.js";
import {makeTemplate} from "../js/templates.js";
import {requestDiagramProposal} from "./diagram-ai.mjs";
import {editingContext, proposeEdits} from "./operator-assist.mjs";

export {stringifyData as encodeDiagram} from "../js/model.js";

const refusal = (code, message) => ({ok: false, code, message});
const success = value => ({ok: true, ...value});
const read = value => validate(typeof value === "string" ? parseData(value) : value);
const hasIdentity = value => typeof value === "string" && value.length > 0;
const referenceLimit = 8 * 1024 * 1024;
const localAIReferenceLimit = 2_500_000;
const reconstructionStages = {
  observing: "Reading the reference image.",
  initial: "Found editable objects.",
  rendering: "Checking the editable draft.",
  advising: "Consulting the selected local model.",
  accepted: "An evidence-supported correction improved the draft.",
  evaluated: "Kept the existing draft.",
  finished: "Finished checking the reconstruction.",
};

function hasOnlyFields(value, fields) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(field => fields.includes(field));
}

function reconstructionRequest(command) {
  const {image, normalizeLighting = false, ai} = command;
  if (!hasOnlyFields(command, ["type", "artifactId", "expectedRevision", "image", "normalizeLighting", "ai"]) ||
      !hasOnlyFields(image, ["mime", "base64"]) || typeof normalizeLighting !== "boolean") return;
  if (ai !== undefined && (!hasOnlyFields(ai, ["model", "critique"]) || typeof ai.model !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$/.test(ai.model) || /\s/.test(ai.model) ||
      (ai.critique !== undefined && typeof ai.critique !== "boolean"))) return;
  const {mime, base64} = image;
  const limit = ai ? localAIReferenceLimit : referenceLimit;
  if (typeof base64 !== "string" || !base64.length || base64.length % 4 ||
      base64.length > Math.ceil(limit / 3) * 4 || /[^A-Za-z0-9+/=]/.test(base64)) return;
  const unpadded = base64.endsWith("==") ? base64.length - 2 : base64.endsWith("=") ? base64.length - 1 : base64.length;
  if (base64.indexOf("=") !== (unpadded === base64.length ? -1 : unpadded) ||
      unpadded - base64.length / 4 > limit) return;
  const prefix = atob(base64.slice(0, 16));
  const validSignature = (mime === "image/png" && prefix.startsWith("\x89PNG\r\n\x1a\n")) ||
    (mime === "image/jpeg" && prefix.startsWith("\xff\xd8\xff")) ||
    (mime === "image/webp" && prefix.startsWith("RIFF") && prefix.slice(8, 12) === "WEBP");
  if (!validSignature) return;
  return {image:{mime, base64}, normalizeLighting, ...(ai ? {ai:{model:ai.model, critique:ai.critique ?? false}} : {})};
}

// The host owns durable storage. The native editor owns the current document,
// its editing revision, selection, and undo/redo.
export function attachDiagramHost(root, {
  runtime = globalThis.DiagramEngineRuntime, onChange, onSaveRequest, onAIRequest, onReconstructionRequest,
} = {}) {
  let editor, identity, pendingRequest, stagedAI, disposed = false, saving = false;
  const invalidatePreviews = () => {
    stagedAI = undefined;
    if (pendingRequest && pendingRequest.kind !== "models") pendingRequest.controller.abort("stale_revision");
  };
  const changed = event => {
    if (event.target === root && identity) {
      invalidatePreviews();
      onChange?.({...identity, diagramId: event.detail.id, revision: event.detail.revision, reason: event.detail.reason});
    }
  };
  root.addEventListener("diagramengine:change", changed);
  const snapshot = () => {
    const {document, revision} = editor.Inspect();
    return {...identity, revision, document};
  };
  const fileAction = event => {
    const control = event.target.closest?.(".de-header button[aria-label]");
    const label = control?.getAttribute("aria-label");
    if (label !== "Save" && label !== "Open") return;
    event.preventDefault();
    event.stopPropagation();
    if (label === "Open") {
      root.dispatchEvent(new CustomEvent("diagramstudio:open-request", {bubbles: true}));
      return;
    }
    const {artifactId, hostRevision, revision} = snapshot();
    void execute({type: "save", artifactId, hostRevision, expectedRevision: revision}).then(detail => {
      if (!disposed) root.dispatchEvent(new CustomEvent("diagramstudio:save-result", {detail, bubbles: true}));
    });
  };
  root.addEventListener("click", fileAction, true);

  async function requestService(kind, operation) {
    const reconstruction = kind === "reconstruction";
    const callback = reconstruction ? onReconstructionRequest : onAIRequest;
    const code = reconstruction ? "reconstruction" : "ai";
    const name = reconstruction ? "reconstruction" : "AI";
    if (typeof callback !== "function") return refusal(`${code}_unavailable`, `The host has no ${name} service.`);
    if (pendingRequest) return refusal(`${code}_pending`, "Wait for the current request or cancel it.");
    const controller = new AbortController();
    const {signal} = controller;
    const deadline = setTimeout(() => controller.abort("timeout"), kind === "models" ? 10000 : 120000);
    pendingRequest = {controller, kind};
    const context = identity && {...identity, revision:editor.Inspect().revision};
    let stop;
    const canceled = new Promise((_, reject) => {
      stop = () => reject(signal.reason);
      signal.addEventListener("abort", stop, {once:true});
    });
    const onProgress = progress => {
      if (signal.aborted || pendingRequest?.controller !== controller ||
          typeof progress?.phase !== "string" || !Object.hasOwn(reconstructionStages, progress.phase)) return;
      const {phase, iteration} = progress;
      const detail = {...context, phase, message:reconstructionStages[phase]};
      if (Number.isSafeInteger(iteration) && iteration >= 0) detail.iteration = iteration;
      root.dispatchEvent(new CustomEvent("diagramstudio:reconstruction-progress", {detail, bubbles:true}));
    };
    const invoke = request => {
      signal.throwIfAborted();
      return callback(request, {...context, signal, ...(reconstruction ? {onProgress} : {})});
    };
    try { return await Promise.race([operation(invoke, signal, context), canceled]); }
    catch {
      if (disposed) return refusal("disposed", "This editor has been closed.");
      if (signal.reason === "stale_revision")
        return refusal("stale_revision", `The diagram changed during the ${name} request. Start a fresh request.`);
      if (signal.reason === "timeout") return refusal(`${code}_timeout`, `The local ${name} request timed out.`);
      if (signal.aborted) return refusal(`${code}_canceled`, `Canceled the ${name} request.`);
      return refusal(`${code}_failed`, `The ${name} service could not prepare this request.`);
    } finally {
      clearTimeout(deadline);
      signal.removeEventListener("abort", stop);
      if (pendingRequest?.controller === controller) pendingRequest = undefined;
    }
  }

  async function listModels(infer, signal) {
    const result = await infer({operation:"models"});
    signal.throwIfAborted();
    if (!result?.ok || result.local !== true || result.provider !== "ollama" ||
        !Array.isArray(result.models) || result.models.length > 250 ||
        result.models.some(item => !hasIdentity(item?.id) || typeof item.vision !== "boolean" && item.vision !== null))
      return refusal("ai_unavailable", "The host could not list local models.");
    return success({provider:result.provider, local:true,
      models:result.models.map(({id,vision}) => ({id,vision}))});
  }

  async function previewAI(command) {
    const request = command.request, model = command.model;
    if (typeof request !== "string" || !request.trim() || request.length > 2000 ||
        typeof model !== "string" || !model.trim() || model.length > 120)
      return refusal("invalid_ai_request", "Choose a model and enter a diagram request of at most 2,000 characters.");
    return requestService("preview", async (infer, signal) => {
      stagedAI = undefined;
      const intake = editingContext(editor, {allowEmpty:true});
      if (!intake.context.records.length && editor.Inspect().document.nodes.length)
        return refusal("selection_required", "Select the native objects for the edit, or start with a blank diagram.");
      const prepared = await proposeEdits(editor, intake, {request, model, guided:false, useReferences:true,
        propose:payload => requestDiagramProposal(infer, payload, {signal})});
      signal.throwIfAborted();
      const receipt = prepared.attempts.at(-1)?.response.receipt;
      if (prepared.status === "clarify") return success({status:"clarify", question:prepared.question, receipt});
      if (prepared.status !== "previewed") return refusal("ai_preview_refused", prepared.feedback.message);
      const {context, result} = prepared.preview;
      stagedAI = {context, previewId:result.preview_id};
      return success({...identity, revision:context.revision, status:"previewed",
        previewId:result.preview_id, changes:result.changes, receipt});
    });
  }

  async function previewReconstruction(command) {
    const request = reconstructionRequest(command);
    if (!request) return refusal("invalid_reconstruction_request",
      "Use PNG, JPEG, or WebP bytes up to 8 MiB, or 2.5 MB when selecting a local model.");
    return requestService("reconstruction", async (reconstruct, signal, context) => {
      const response = await reconstruct(request);
      signal.throwIfAborted();
      const packet = typeof response === "string" ? parseData(response) : response;
      const document = read(structuredClone(packet?.faithful?.diagram));
      return success({...context, status:"previewed", document});
    });
  }

  async function execute(command) {
    if (disposed) return refusal("disposed", "This editor has been closed.");
    if (!command || typeof command !== "object") return refusal("invalid_command", "Provide a diagram command.");
    const {type} = command;
    try {
      if (type === "validate") {
        const document = read(command.document);
        return success({diagramId: document.id});
      }
      if (type === "ai_models") return requestService("models", listModels);
      if (type === "ai_cancel" || type === "reconstruction_cancel") {
        const active = pendingRequest && (pendingRequest.kind === "reconstruction") === (type === "reconstruction_cancel");
        if (active) pendingRequest.controller.abort("canceled");
        return success({status:active ? "canceled" : "idle"});
      }
      if (type === "open" || type === "create") {
        const {artifactId, hostRevision, mode = "author"} = command;
        if (!hasIdentity(artifactId) || !hasIdentity(hostRevision) || !["author", "reader"].includes(mode))
          return refusal("invalid_identity", "Provide an artifact ID, a host revision, and a supported mode.");
        if (editor && (command.expectedArtifactId !== identity.artifactId ||
            command.expectedRevision !== editor.Inspect().revision))
          return refusal("stale_revision", "The current artifact or editor revision changed.");
        if (saving) return refusal("save_pending", "Wait for the current save request.");
        const document = type === "open" ? read(command.document) :
          makeTemplate(command.template ?? "approval", command.title ?? null);
        const next = {artifactId, hostRevision};
        if (!editor) editor = runtime.mount(root, document, {mode});
        else {
          // Open resets the native selection and history for the new artifact.
          // Its change event belongs to this command, not the old host identity.
          const previous = identity;
          identity = null;
          try { editor.Open(document); editor.Mode(mode); }
          catch (error) { identity = previous; throw error; }
        }
        identity = next;
        invalidatePreviews();
        return success(snapshot());
      }
      if (!editor) return refusal("no_diagram", "Open or create a diagram first.");
      if (type === "snapshot") return success(snapshot());
      if (type === "selection") {
        const {revision, selection} = editor.Inspect();
        return success({...identity, revision, selection});
      }
      if (type === "export") return success({format: command.format, output: await editor.Export(command.format)});
      if (type === "render") {
        const result = editor.Mode(command.mode);
        if (result.mode === "reader") invalidatePreviews();
        return success({...identity, ...result});
      }
      if (!["edit", "undo", "redo", "save", "ai_preview", "ai_apply", "reconstruction_preview"].includes(type))
        return refusal("unknown_command", "Unknown diagram command.");
      const inspected = editor.Inspect();
      if (command.artifactId !== identity.artifactId || command.expectedRevision !== inspected.revision)
        return refusal("stale_revision", "The current artifact or editor revision changed.");
      if (type !== "save") {
        if (inspected.mode !== "author" || !inspected.document.EditorParams.editable)
          return refusal("read_only", "The diagram is read-only.");
        if (type === "ai_preview") return previewAI(command);
        if (type === "reconstruction_preview") return previewReconstruction(command);
        if (type === "ai_apply") {
          if (!stagedAI || command.previewId !== stagedAI.previewId)
            return refusal("stale_preview", "Prepare and review a current edit preview.");
          const {context, previewId} = stagedAI;
          stagedAI = undefined;
          editor.Operator({operation:"apply", expected:context, preview_id:previewId});
        } else if (type === "edit") editor.Update(command.patch, command.expectedRevision);
        else if (type === "undo") editor.Undo();
        else editor.Redo();
        return success({...identity, revision: editor.Inspect().revision});
      }
      if (type === "save") {
        if (!onSaveRequest) return refusal("save_unavailable", "The host has no save handler.");
        if (saving) return refusal("save_pending", "Wait for the current save request.");
        if (command.hostRevision !== identity.hostRevision)
          return refusal("stale_host_revision", "The stored artifact revision changed.");
        saving = true;
        try {
          const request = snapshot();
          const result = await onSaveRequest(request);
          if (!result?.ok || !hasIdentity(result.hostRevision))
            return refusal("save_refused", result?.message ?? "The host did not confirm the save.");
          identity = {...identity, hostRevision: result.hostRevision};
          invalidatePreviews();
          return success({...identity, savedRevision: request.revision,
            revision: disposed ? request.revision : editor.Inspect().revision});
        } finally {
          saving = false;
        }
      }
    } catch (error) {
      return refusal("diagram_error", error instanceof Error ? error.message : String(error));
    }
  }
  return {execute, destroy() {
    if (disposed) return;
    disposed = true;
    stagedAI = undefined;
    pendingRequest?.controller.abort("disposed");
    root.removeEventListener("diagramengine:change", changed);
    root.removeEventListener("click", fileAction, true);
    editor?.Destroy();
  }};
}
