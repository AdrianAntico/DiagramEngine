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
| `edit`, `undo`, `redo` | Artifact ID and expected editor revision. `edit` also takes a native retained `Update` patch |
| `render` | Author or reader mode on the same mounted editor |
| `export` | A native browser export format. SVG, PNG, interchange, JSON, and bilingual source use the same editor APIs |
| `save` | Artifact ID, expected editor revision, and last acknowledged host revision. Sends a snapshot to the host |

To replace an already open artifact supply `expectedArtifactId` and `expectedRevision` as well. For durable storage use the expected `hostRevision` as a compare-and-swap token. Return `{ok: true, hostRevision: nextToken}` after storing, or `{ok: false, message}` to refuse. A save returns both `savedRevision` and the current editor `revision` so hosts can recognize edits made during save. The host should retain numeric values using a lossless native encoder when writing JSON. Use the exported `encodeDiagram` to retain signed zero and Unicode text.

The native **Save** control requests a host save and emits `diagramstudio:save-result` with the structured result. The native **Open** control emits `diagramstudio:open-request` so the host can choose which artifact to load. Changes arrive through `onChange`. Each command resolves to `{ok: true, ...}` or `{ok: false, code, message}`. Call `destroy()` when unmounting.

The adapter handles one diagram. For multi-page native authoring use the existing `DiagramEngineRuntime.mountDocument` API. With externally loaded runtime assets, the host should generate self-contained HTML and editable PowerPoint through the R or Python package.
