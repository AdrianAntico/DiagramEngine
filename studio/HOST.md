# Embed the native diagram editor

The host supplies the mount element, artifact identity, persistence, and revision tokens. Load the same built `style.css` and `runtime.js` that Studio uses and import `diagram-host.js` from the Studio build. The host can use regular browser APIs. Electron and Shiny are optional integration environments.

```js
import {attachDiagramHost} from "./diagram-host.js";

const diagram = attachDiagramHost(document.querySelector("#diagram"), {
  onChange: ({artifactId, revision, reason}) => showDirty(artifactId, revision, reason),
  onSaveRequest: snapshot => saveArtifact(snapshot),
});

const opened = await diagram.execute({
  type: "open",
  artifactId: artifact.id,
  hostRevision: artifact.revision,
  document: artifact.nativeDiagram,
});
if (!opened.ok) showError(opened.code, opened.message);
```

Use a unique nonempty string for `artifactId` and an opaque nonempty string for `hostRevision`. The native diagram's own typed ID remains part of its model. `revision` is the native editor's model revision and does not witness paint.

| Command | Inputs and behavior |
| --- | --- |
| `create` | Artifact ID, host revision, optional native template name, title, and mode |
| `open` | Artifact ID, host revision, native diagram object or lossless JSON text, optional author or reader mode |
| `validate` | Native object or JSON text. Returns the diagram ID or a validation refusal |
| `snapshot` | Returns a detached canonical document with its host and editor revisions |
| `selection` | Reads selected typed node and connection IDs with the current editor revision |
| `edit`, `undo`, `redo` | Artifact ID and expected editor revision. `edit` also takes a native retained `Update` patch |
| `render` | Author or reader mode on the same mounted editor |
| `export` | A native browser export format. SVG, PNG, interchange, JSON, and bilingual source use the same editor APIs |
| `save` | Artifact ID, expected editor revision, and last acknowledged host revision. Sends a snapshot to the host |

To replace an already open artifact supply `expectedArtifactId` and `expectedRevision` as well. For durable storage use the expected `hostRevision` as a compare-and-swap token. Return `{ok: true, hostRevision: nextToken}` after storing, or `{ok: false, message}` to refuse. A save returns both `savedRevision` and the current editor `revision` so hosts can recognize edits made during save. The host should retain numeric values using a lossless native encoder when writing JSON. Use the exported `encodeDiagram` to retain signed zero and Unicode text.

The native **Save** control requests a host save and emits `diagramstudio:save-result` with the structured result. The native **Open** control emits `diagramstudio:open-request` so the host can choose which artifact to load. Changes arrive through `onChange`. Each command resolves to `{ok: true, ...}` or `{ok: false, code, message}`. Call `destroy()` when unmounting.

The adapter handles one diagram. For multi-page native authoring use the existing `DiagramEngineRuntime.mountDocument` API. With externally loaded runtime assets, the host should generate self-contained HTML and editable PowerPoint through the R or Python package.

## Inject local AI services

Pass an optional `onAIRequest(request, context)` callback to `attachDiagramHost`. Forward the request to the host's trusted AWGenAI service and respect `context.signal`, an AbortSignal. The remaining context fields identify the artifact, its durable host revision, and its current native editor revision. Before opening an artifact, model discovery supplies just the signal.

The callback receives the AWGenAI data contract. Model discovery sends `{operation:"models"}` and expects `{ok:true, provider, local:true, models:[{id, vision}]}`. Diagram proposals send `{operation:"generate", model, prompt, format:"json"}` and expect a complete local response with text, model, provider, and usage. The browser callback should send those data to a trusted same-origin host endpoint. Provider settings, authentication, and inference stay in the host service.

| Command | Inputs and behavior |
| --- | --- |
| `ai_models` | Lists local model IDs and declared vision capability. Works before opening a diagram. |
| `ai_preview` | Artifact ID, expected editor revision, selected model ID, and natural-language request. Uses the mounted selection as scope. Returns a question or `{status:"previewed", previewId, changes, receipt}` for review. The preview leaves the native diagram unchanged. |
| `ai_apply` | Artifact ID, expected editor revision, and the reviewed `previewId`. Applies the exact native Operator proposal as one edit. |
| `ai_cancel` | Cancels the active local model request. A late result cannot stage or apply a change. |

Ordinary editing and publication work when the callback is absent. On a blank diagram, the assistant can propose new labels and directed relationships. DiagramEngine assigns native identities and arranges the nodes. For a diagram with existing content, select the records the assistant is allowed to edit. Existing objects and endpoints must be in the selected scope. The same native Operator validates and stages proposals and owns Apply, Undo, and Redo. Opening another artifact, changing the editor, changing to reader mode, or acknowledging a new durable revision invalidates a pending edit or preview. A destroyed host cancels outstanding requests.

The browser signals timeout after 10 seconds for model discovery and 120 seconds for inference. The provider can impose a tighter limit. A service that ignores the signal still cannot stage a late result.

The [headless browser witness](verify-ai-host.cjs) runs one real editor with fixture-local versioned storage. It checks supported and refused model proposals, cancellation, stale edits, undo/redo, native save/reopen, and SVG. Supply the installed runner through `AWGENAI_WITNESS_RSCRIPT` and `AWGENAI_WITNESS_CLI` to exercise AWGenAI against a deterministic loopback Ollama fixture. Without those paths the witness exercises only the response contract. The witness does not launch the full Analytics Workstation app or use live inference.

## Preview an image reconstruction

Pass an optional `onReconstructionRequest(request, context)` callback to the same host adapter. Offline reconstruction only needs that callback. A local vision model is optional and must be selected explicitly under the host's provider policy. The mounted editor remains open and editable during reconstruction.

| Command | Inputs and behavior |
| --- | --- |
| `reconstruction_preview` | Artifact ID, expected editor revision, and `image: {mime, base64}`. Optional `normalizeLighting` and `ai: {model, critique}` control native lighting normalization and local model advice. Returns `{status:"previewed", artifactId, hostRevision, revision, document}` with a validated native candidate. |
| `reconstruction_cancel` | Signals the current reconstruction to stop. A late response cannot return a preview. |

Send standard base64 with a matching PNG, JPEG, or WebP MIME type. The input limit is 8 MiB for offline reconstruction and 2.5 MB with local model advice. Select images explicitly and supply their bytes. The callback receives only the validated image and supported options. It also receives `artifactId`, `hostRevision`, `revision`, `signal`, and `onProgress` in its context.

Use a trusted same-origin endpoint to decode the byte array and run installed `diagramengine.vision optimize` or Python `deliver_reconstruction`. The host allocates temporary input and output paths. Pass `normalizeLighting` as `normalize_lighting` or `--normalize-lighting`. When permitted, map the selected model and `critique` to `ai_model` and `ai_critique` or the corresponding CLI flags. Configure the host provider on the backend. On abort, signal the worker's local cancellation file or terminate only its isolated process. Forward the optimizer's `{phase, iteration?}` progress records through `context.onProgress`. The adapter emits `diagramstudio:reconstruction-progress` with the active revision, phase, reader-safe message, and optional iteration. It ignores progress after the request finishes or is invalidated.

Return the worker's `{faithful:{diagram}}` result as native JSON text or an object. The adapter validates and detaches the candidate. It leaves the mounted diagram, history, and durable revision untouched. The host can show the candidate in a separate preview or open it as a new artifact after review. The same revision guards apply when opening an approved result. A mounted-diagram change, artifact replacement, reader-mode switch, or save acknowledgment invalidates a pending request. The same 120-second timeout and destroy behavior apply as for model inference.

The [installed reconstruction witness](verify-host-reconstruction.cjs) runs one bounded offline optimizer job through a loopback host. It also checks input refusal, native preview validation, revision invalidation, and cancellation in a real headless browser.
