# DiagramEngine agent contract

Read README.md and docs/CONTRACT.md. Use installed `diagramengine` or `DiagramEngine`, not source injection. `Discover()` exposes explicit signatures. Build with Node/Edge and named *Params helpers; use prepared Polars/data.table for rows. IDs are typed: 1 and "1" differ. Keep supplied relationships and metadata; never infer causality or execute workflow nodes.

Use Inspect before targeted Update. In the browser, activate a Find in diagram result to focus its typed node or connection without rearranging it. A connection result links its declared Source and Target for individual focus on wide diagrams. A node result lists only its declared connections. Use those typed links to follow a relationship rather than inferring one from proximity. Host Update returns a new native value. Browser component.Update changes the mounted editor with an optional expected revision. Configurations replace complete typed records; omitted NodeParams x/y preserve positions in host Update. Rename updates dependent references. Removing dependent nodes requires explicit cascade in host APIs; visual Delete is an explicit cascade action.

Use InsertStep to add a prepared node to a directed connection in one edit. Keep the existing upstream connection identity and supply a new downstream identity. Match any declared endpoint types with explicit ports on the new node. In MCP, discover InsertStep and call diagram_insert_step. In the browser, select a connection and choose Insert step, or open its keyboard context menu with Shift+F10.

Opt in to make_room only for an aligned same-container process. Verify the moved run and preserve all other authored positions. ReplaceShape changes one basic shape while retaining its ports and connections. Use diagram_replace_shape over MCP.

Use Template for the editable starters, including purchase-approval and causal-hypothesis. Use MoveStep to relocate a linear step into an explicitly chosen compatible connection, including a different lane. Inspect the retained connectors and typed endpoints. ReorderStep swaps adjacent interior nodes and refuses authored relationship annotations, branches and type changes. Inspect the reordered edges and retain their declared identities. The MCP names are diagram_template and diagram_reorder_step.

Use MoveSection to relocate siblings as a unit and retain their existing internal and external attachments. CopySection and PasteSection persist and reuse connected sections with fresh IDs. Check the remapped parent and edge references. Edges to unselected nodes stay with the source. The MCP operations are diagram_copy_section and diagram_paste_section.

Use RemoveStep for a linear reconnection within one container. Inspect the returned upstream edge and both outer port attachments. Refusals leave the diagram intact. The MCP operation is diagram_remove_step. Treat cross-container and branching removal as explicit edits.

Save/Open native JSON; export readable Code to reconstruct. Preserve manual geometry unless the caller requests Arrange. Browser SVG/PNG are static images, not editable diagram files. Keep native JSON or readable source for future editing. Native events acknowledge model changes, not compositor completion.

Do not modify other ecosystem packages. Tests live in tests; keep temporary installs/screenshots/logs outside source.

5.2 browser Layout(ids=null,fixed=[]) explicitly arranges siblings around preserved sibling anchors; ordinary Save/Open never arranges. Routing() is read-only bounded orthogonal obstacle diagnostics, not a universal collision certificate. See docs/GRAPH-AUTHORING.md.

6.0 technical content, compound Arrange, bounded foreign interchange and optional stateless MCP reuse this same model. Await browser Layout for ELK; no timers or second state store. Native version 4 adds literal NodeContentParams, with additive version-3 opening. See docs/TECHNICAL-DIAGRAMMING.md for exact import, solver, semantic and persistence limits.

Use Composition with ComponentParams and SelectionBinding to host trusted owner-exported analytical artifacts. Use UpdateComponent for targeted panel changes. Save the native owner files and the composition manifest, then export HTML beside the trusted artifacts. See docs/ANALYTICAL-COMPOSITION.md.

Use PreparePublication for a hashed reader handoff and ExportCompositionSlides with explicit chart, table, and text representations. Keep report evidence and native owner files authoritative.

For Studio reconstruction, use the staged request and the public R or Python API. Return native diagram JSON and the matching authored source. Keep reference-only interpretations distinct from confirmed relationships.

Use [agent visual review](docs/AGENT-VISUAL-REVIEW.md) to import local source evidence, render a fitted PNG and SVG, inspect typed findings and verify native refinements before publishing.

The standalone application is frozen, except the authorized read-only scene3d viewer. Backend work continues in R, Python, the shared kernel and MCP. Keep the installed Studio release, its tag, and its pinned Windows assets intact. The exception is recorded in the [frozen-state record](docs/architecture/DIAGRAM-STUDIO-FROZEN-STATE.md). The historical [engineering backlog](studio/BACKLOG.md) stays suspended. Author a scene with the Scene3D constructors and open the `.scene3d.json` in Studio. See [scene3d](docs/SCENE3D.md).

## DiagramEngine publication

Use the existing Git Credential Manager account over HTTPS. Compare the live private main to the local ancestry before publishing verified work directly to main.

```sh
git -c credential.https://github.com.username=AdrianAntico ls-remote origin refs/heads/main
git -c credential.https://github.com.username=AdrianAntico push origin HEAD:main
```

Use a normal fast-forward and verify the remote SHA after pushing. If main advances, preserve the concurrent work and verify the combined source before publishing. For unattended commands, disable terminal and Git Credential Manager prompts.
