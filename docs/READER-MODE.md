# Reader mode ? public DiagramEngine 5.1 contract

Python and R use the same explicit configuration:

```python
Render(diagram, mode="reader")
Export(diagram, "reader.html", mode="reader")
```

```r
Render(diagram, mode = "reader")
Export(diagram, "reader.html", mode = "reader")
```

`mode` is a presentation setting, not a canonical diagram property. Save/Open and concise/complete Code reconstruct exactly the same model. Standalone HTML retains its chosen presentation. Reader navigation and selection are ephemeral; they do not overwrite the author's saved viewport. Reader HTML export starts from the authored viewport. Use Fit or Home for navigation. For a wide connection, search its label in **Explore diagram content**, then choose **Source** or **Target** to read each endpoint at its own zoom. The explorer keeps the declared endpoint types visible, including numeric and string identities with the same spelling. A node result opens **Declared connections** on demand. Choose a connection or its adjacent node to continue exploring without losing the search result.

## Retained browser embedding

```javascript
const component = DiagramEngineRuntime.mount(emptyRoot, nativeDocument, {mode:"reader"});
component.Mode("author");
component.Mode("reader");
```

Mode switches retain the mounted flow instance, canonical document, history and typed selection. The document's existing EditorParams.editable still applies in author mode. Unknown modes refuse. Reader removes editing toolbars, inspectors and dialogs and disables native dragging, resizing, connections, caption edits and structural keyboard operations. Native handles retain invisible geometry for connected edges but cannot connect or edit. It is not CSS-only read-only presentation.

Reader supports zoom, pan, Fit/Home, typed selection, literal label tooltips and keyboard-accessible supplied-content inspection. `Inspect()` exposes mode and a detached presentation viewport. `Save()` returns only canonical data. `diagramengine:selection` bubbles `{id,nodes,edges}` with original typed identities for optional report bindings. Do not infer scientific relationships from selection.

## Trusted host actions and permissions

Explicit host `Update(patch, expectedRevision)`, `Open(value)` and `Select(nodes, edges)` remain available in reader mode for report bindings/restoration. Update preserves instances and unaffected records; stale revisions refuse. Theme changes use existing ThemeParams and explicit per-object styling keeps priority. Reader rejects Layout, FitLabels, FitContainers, SeparateCaptions, Rename, Paste, Group, Ungroup, Align, Undo and Redo until the host explicitly chooses author mode.

Mode is neither authentication nor a security sandbox. The embedding application owns authorization and access to the component handle. A user with trusted script access can invoke host APIs or switch modes. Untrusted executable HTML/JavaScript must not be accepted as data. No automatic author-switch button is exposed in reader UI.

## ReportIntelligence integration guidance

The host adapter should pass `{mode:"reader"}` as the third mount argument and call `component.Mode(...)` when its authorized report presentation changes. No DiagramEngine DOM selectors, CSS rewriting, full remount, or mutation of EditorParams is required. Keep report design mapping, targeted diagram_label bindings and native print export through their existing public interfaces. `component.Export("svg")` remains the native static print route and uses per-export identifier scopes. `component.Export("html")` preserves the current mode. Native JSON/code exports preserve model state only.

Latest accessible ReportIntelligence is tested separately in the 5.1 qualification report. Its current adapter may still default to author mode until its owner adopts this contract; successful public seam testing must not be presented as a shipped host-side mode integration. ReportIntelligence production code is not modified in this milestone.
