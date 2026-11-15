import {parseData, validate} from "../js/model.js";
import {makeTemplate} from "../js/templates.js";

export {stringifyData as encodeDiagram} from "../js/model.js";

const refusal = (code, message) => ({ok: false, code, message});
const success = value => ({ok: true, ...value});
const read = value => validate(typeof value === "string" ? parseData(value) : value);
const hasIdentity = value => typeof value === "string" && value.length > 0;

// The host owns durable storage. The native editor owns the current document,
// its editing revision, selection, and undo/redo.
export function attachDiagramHost(root, {runtime = globalThis.DiagramEngineRuntime, onChange, onSaveRequest} = {}) {
  let editor, identity, disposed = false, saving = false;
  const changed = event => {
    if (event.target === root && identity)
      onChange?.({...identity, diagramId: event.detail.id, revision: event.detail.revision, reason: event.detail.reason});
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

  async function execute(command) {
    if (disposed) return refusal("disposed", "This editor has been closed.");
    if (!command || typeof command !== "object") return refusal("invalid_command", "Provide a diagram command.");
    const {type} = command;
    try {
      if (type === "validate") {
        const document = read(command.document);
        return success({diagramId: document.id});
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
        return success(snapshot());
      }
      if (!editor) return refusal("no_diagram", "Open or create a diagram first.");
      if (type === "snapshot") return success(snapshot());
      if (type === "export") return success({format: command.format, output: await editor.Export(command.format)});
      if (type === "render") return success({...identity, ...editor.Mode(command.mode)});
      if (!["edit", "undo", "redo", "save"].includes(type))
        return refusal("unknown_command", "Unknown diagram command.");
      const inspected = editor.Inspect();
      if (command.artifactId !== identity.artifactId || command.expectedRevision !== inspected.revision)
        return refusal("stale_revision", "The current artifact or editor revision changed.");
      if (type === "edit" || type === "undo" || type === "redo") {
        if (inspected.mode !== "author" || !inspected.document.EditorParams.editable)
          return refusal("read_only", "The diagram is read-only.");
        if (type === "edit") editor.Update(command.patch, command.expectedRevision);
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
    root.removeEventListener("diagramengine:change", changed);
    root.removeEventListener("click", fileAction, true);
    editor?.Destroy();
  }};
}
