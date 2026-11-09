# Architecture decision

The existing shinycapabilities canvas uses React Flow's custom nodes, handles, selection and NodeResizer with Dagre. Its Shiny transport also owns workflow revisions and execution; that domain authority is deliberately not part of DiagramEngine. This package reuses pinned React Flow 12.11.2, Dagre 3.1.1 and React 19.2.8 interaction primitives with one independent, renderer-neutral diagram model.

[React Flow](https://reactflow.dev/) supplies a native editing canvas and [relative parent/child positions](https://reactflow.dev/learn/layouting/sub-flows). [Cytoscape.js](https://js.cytoscape.org/) is strong for graph analysis and compound graphs, while a complete property editor would require more assembly. [AntV X6](https://x6.antv.antgroup.com/en/tutorial/about/) is a capable alternative SVG/HTML editor, but would add a new canvas stack to this ecosystem. React Flow is the smallest practical reuse choice here. No claim that these alternatives lack the requested capabilities is made.

R and Python construct the same JSON model. A shared schema validates explicit parameter records in all three languages. Bundled browser code validates before committing, uses native React Flow drag/resize/connect mechanics, and exports readable public R/Python constructors. Structural operations are pure transformations; manual editing and host updates share one canonical document per mount. Native SVG export reuses React Flow route utilities. A second canvas, workflow engine, scientific estimator, global theme registry and MCP transport are unnecessary.

Run npm ci and npm run build to reproduce the paired R/Python runtime assets. Third-party licenses are bundled in both packages. npm's initial dependency audit reported zero advisories at installation; that is not a comprehensive security assessment.


## PowerPoint conversion

R and Python emit native Office Open XML from the canonical diagram and the same minimal `pptx/template.json` OPC parts. No Office, Java, Node or second diagram model is needed at export time. R uses optional `zip`; Python uses `zipfile`. Libraries such as python-pptx and PptxGenJS were considered; direct DrawingML keeps export usable in both host languages without an additional language runtime.

Native editable [shapes](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.presentation.shape?view=openxml-3.0.1), [group shapes](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.presentation.groupshape?view=openxml-3.0.1) and presentation parts follow PresentationML. The shared template is maintained by `tools/build_pptx_template.py`. `tools/inspect_pptx.py` verifies OPC relationships, unique object IDs, native groups/connectors and exact source metadata. `tools/verify_powerpoint.ps1` separately opens, edits and renders the artifacts in installed PowerPoint. Structural success is not a claim of visual equivalence.

R caches only the last successfully validated value per configuration type, using complete value equality. Every externally mutable input document still undergoes full structural validation. A label/style-only output skips redundant structural validation after its changed record is checked; containment, endpoints, ports and geometry edits retain the full path. Per-serialization string caching leaves the 17-digit numeric formatter intact.
