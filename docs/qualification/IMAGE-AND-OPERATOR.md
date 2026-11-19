# Image reconstruction and structured operator qualification

## Fresh image through packaged Studio

The [flowchart raster](../../tests/fixtures/reconstruction-flowchart.png) was drawn for this qualification. The interpreter received only the image file. The four expected labels and three directed relationships were checked separately by the driver. Native geometry and connector records came from image interpretation.

![Reference image beside the native redesigned diagram in packaged Studio](../images/studio-image-reconstruction.png)

- Both variants rendered with all four nodes in frame beside the source image. The faithful variant retained detected positions. The redesign changed geometry while preserving every typed node and edge identity and endpoint pair.
- Keeping the image's bottom-to-top branch ports after horizontal reflow made the arrow approach from under the neighboring box. The redesigned branch now leaves and enters the facing sides of its own endpoints. The native route reported zero obstacle intersections for that branch. Faithful kept its original attachment sides and offsets.
- Keyboard review selected the exact noted node in the preview. Applying the redesign, Undo, Redo, resolving a note, and saving and reopening the result all passed in packaged Studio. Resolving the note preserved the diagram.
- The SVG contained the expected labels. Inspection of the exported PowerPoint found four native shapes, three native connectors and six endpoint attachments. This check examined the actual package structure. Interactive PowerPoint editing was outside this run.
- Seven focused installed Python tests covered recognition, Windows OCR, strict proposal validation, grouping, redesign, and round trips. Both final variants rebuilt from generated R programs using the existing installed R 4.5.2 package, with exact native records. The Studio test suite passed 17 tests.

With the qualified ReasoningIntelligence owner installed in the Studio interpreter, use the [packaged Studio verification driver](../../studio/verify-image-reconstruction.cjs) with the fixture, a portable Studio build, a separate evidence directory and the installed Python interpreter. The driver launches Studio in the background with a private test profile.

```powershell
node studio/verify-image-reconstruction.cjs C:/path/to/portable C:/path/to/evidence tests/fixtures/reconstruction-flowchart.png
```

The local Ollama server was version 0.1.44. Its installed LLaVA 7B model completed a JSON response in about 12.7 seconds on a fresh four-box image. It misread two of four labels, placed all four boxes at the same coordinates and replaced the branch with a third link in a chain. It also supplied an unsupported field. Validation refused the result. The local Ollama route remains available for better models and the proposal-file route works with other interpreters. Photos, sketches and unrestricted diagrams still need qualified interpretation.

## Apply an edit to the reconstructed graph

The follow-up packaged run applied the redesign, selected the reconstructed **Review rejects** node, and used **Preview exact request** to add a root-level **Audit review** node and a directed connector. The reported graph stayed unchanged during Preview. The committed edit added exactly one node and one connector, preserving the original four node records, three connector records and document metadata. It used zero model calls. Undo and Redo recovered each exact state, and the saved project reopened with the edit.

SVG output included all five labels. The exported PowerPoint slide contained five editable shape records, four connector records, eight endpoint attachments and no picture fallback. This was structural inspection of the exported file. The run used an authored raster fixture and explicit placement coordinates. It does not qualify open-ended requests or live PowerPoint editing.

## Mounted operator

The [operator driver](../../studio/verify-operator.cjs) exercised eight actions in one mounted preview and apply, including typed label editing, styling, adding a connected component, grouping, moving and arranging. The result listed six changed records. Undo/Redo, native reopen, retained node DOM, SVG export, and unrelated records including signed zero passed. Invalid and stale plans, wrong mounts, read-only editing and protected layers refused.

The local Mistral 7.2B model took about 11.0 seconds for a four-action task. The response substituted an unsupported operation and selected the string identity where an integer was requested. A narrower attempt took about 4.8 seconds and returned the right action and typed identity inside an incomplete provider response without the required action envelope. The resulting requests were refused with zero changes.

The standalone operator panel owns the revision envelope and accepts a single action or ordered array. A third Mistral call requested one action on a fresh sample. The provider completed a one-action response in 4.89 seconds with 31 output tokens. The [packaged verifier](../../studio/verify-studio-operator.cjs) pasted the provider's exact response into the actual editor. Preview showed only the intended label edit, and Apply, project Undo/Redo, and save/reopen matched the expected native records. A subsequent native edit invalidated a staged plan. Malformed JSON and duplicate keys also refused, with zero mutations. This qualifies one locally generated label edit. Multi-action model reliability and automatic model transport for operator plans need further verification.

The versioned discover, inspect, preview and apply separation follows AnalyticsWorkstation's existing agent-operation conventions. The diagram actions use the DiagramEngine editor store, with host-owned persistence and export.
