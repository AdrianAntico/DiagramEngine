# Technical diagramming in 6.0

All operations use the existing native diagram, React Flow editor, Params constructors, undo history and exports. There is no separate layout or agent document store.

## Compound arrangement

Use `LayoutParams(algorithm="elk-layered")`, then explicit host `Arrange(document)` or browser `await component.Layout()`. The bundled ELK layered solver sees nested groups and cross-hierarchy connections together. Header/padding are reserved in each container. Existing Dagre and grid remain available. R/Python host arrangement requires Node.js18+; standalone browser editing does not.

`ids` and `fixed` are typed sibling identities. Anchors keep their exact authored records; movable siblings are separated around them after solving. This is bounded anchored arrangement, not a globally optimal constrained layout. Selected groups are atomic. Full arrangement can grow groups when `fit_groups` is enabled; otherwise insufficient authored bounds refuse. Save/Open never arrange. Browser compound solving runs in an owned ELK Web Worker (CSP must permit `worker-src blob:`); blocked workers refuse, with no main-thread fallback. Each mount allows one active solve and destroys its worker on completion or unmount. Browser asynchronous completion refuses if the revision or editing permission changes while solving.

## Technical content

`NodeContentParams(kind, details, footer, stereotype)` is persistent, typed, inspectable and editor-accessible. `uml-class`, `erd-entity`, `service` and `bpmn-task` render separate literal compartments in the browser, SVG and native editable PowerPoint. Double-click a details/footer block or focus it and press Enter to edit through the existing revision-guarded dialog and one undo transaction. Properties and method/type text are supplied annotations, not executable code or inferred schema.

BPMN start/end/gateway kinds validate their declared shapes; events require equal width/height, and end events use a three-times-weight circle outline. UML/ER nodes default to rectangular compartments when geometry is omitted. Start nodes cannot have incoming links; end nodes cannot have outgoing links. Links touching start/end must be directed. These are a bounded BPMN vocabulary, not complete BPMN/UML/ERD standards conformance or workflow execution. Dependencies/processes remain explicit supplied edges. Cardinalities and relation labels are caller-supplied text.

When NodeParams is omitted, the host provides initial semantic shape and bounded text-dependent sizing, using only that node's literal content. Gateway defaults are square. Explicit geometry is preserved. Browser **Fit labels** explicitly enlarges compartments. Tiny authored nodes can clip; PowerPoint refuses a technical body that exceeds its estimated node height rather than silently dropping it. Font wrapping can differ between browsers and Office. Native version4 adds NodeContentParams; older documents gain only plain-content defaults.

When ordinary compartment spacing cannot fit a short card, an explicitly authored `font_family="Arial"` allows smaller insets if each supplied line fits at its authored size and the compact line boxes fit inside the frame. The shared width check covers printable ASCII and guillemets and uses measured Arial regular and bold glyph bounds with headroom. The browser also checks its actual line measurement before using the same compact band positions as the native PowerPoint exporters. The fit preserves the font size, frame, text and relationships. Font substitution in an Office viewer can change the result. If the fit cannot be established, enlarge the frame explicitly and check the export.

Prepared data.table/Polars node tables accept the explicit `kind`, `details`, `footer`, and `stereotype` columns alongside existing geometry columns. Extra columns remain supplied metadata. These four names are reserved technical-content fields in 6.0; use the metadata column for literal properties with those names. No relationships or types are inferred.

## Interchange

R/Python `Import(path, format=NULL/None, preserve=TRUE/True)` and `Export(document, path, format=...)` support Mermaid, DOT, drawio and the [BPMN process subset](BPMN.md). Browser Export and Open expose the same compiler; `await component.Import(text, format, preserve=true)` uses the existing mount. Host interchange requires Node.js18+. Browser interchange requires Web Crypto in a secure context. It never executes diagram text.

- Mermaid: bounded literal flowcharts with ASCII node and subgraph identifiers, nested groups, four directions, labels and directed/undirected/bidirectional links. Unsupported directives, styles, callbacks and other diagram languages refuse.
- DOT: the maintained graphlib-dot parser handles directed graphs, compound subgraphs, labels and a bounded set of styling attributes and native hexadecimal colors. Unsupported attributes/shapes refuse. Group-endpoint DOT export refuses rather than introducing fake proxy vertices.
- VSDX import accepts ordinary drawing packages containing supported axis-aligned rectangles and groups and attached straight or cached polyline connectors. Select an exact page name through `Import(page=...)` or the browser Open dialog. See [VSDX import](#vsdx-import).
- diagrams.net import accepts one uncompressed or compressed mxGraphModel page with supported cells, groups, geometry and attached edges. The compressed page is decoded within the existing 10 MB interchange bound before the same literal label and shape/style validation. The default rectangle and diamond styles accept plain text even when the editor sets html=1. Markup and HTML entities in that mode refuse. The default orthogonal connector keeps its endpoint identities and arrow direction. DiagramEngine derives the drawn bends and label appearance with its own renderer. Multiple pages, relative vertices, custom routes and unsupported shapes/styles refuse. Export writes uncompressed diagrams.net XML. Fixed attachments on rectangular endpoints use normalized perimeter coordinates. A literal import creates native ports for those coordinates. For connectors whose two endpoints belong to a declared group, group-local manual waypoints are translated into native document coordinates. Import uses only the supplied file.

An exported file includes a native JSON companion bound by SHA-256 to the visible external body. Matching companions restore exact metadata, typed IDs, positions and configurations. An externally changed body refuses by default. `preserve=FALSE/False` explicitly imports supported external structure instead, with string IDs and no inferred metadata. External formats approximate presentation; they do not encode every native feature. Technical body text remains visible as literal external labels. The hash checks correspondence; it is not authentication. Retain native JSON for scientific interchange.

## Agents and command line

`python -m diagramengine --workspace PATH inspect native.json` inspects an explicit file. Other commands validate, arrange, import, export and generate code. Paths are relative to the selected workspace and resolved against traversal/symlinks. No server-side document registry is installed.

With Python3.11+ and `pip install 'diagramengine[agent]'`, run `python -m diagramengine --workspace PATH mcp` for the official MCP SDK stdio adapter. It exposes typed node/edge creation, creation, inspection, validation, targeted updates, explicit arrangement, code, save/open and exports. Tool input schemas derive from the installed native schema; native validation remains authoritative. Calls return structured values and save only when explicitly requested. There is no network listener, workflow execution or automatic persistent state.

Use `tools/list` to discover the input schema for each operation. An agent can inspect declared links with `diagram_analyze_dependencies`, rename an attached port with `diagram_rename_port`, and pass before and after native values to `diagram_compare_revisions`. That result contains the field records in `changes`. Use `diagram_reconcile_revisions` for a detached three-way proposal and inspect its status before saving. Both operations use the host's typed identity and conflict rules.

`diagram_restyle` accepts the native role styles, typography and spacing fields. `diagram_compose_publication` and `diagram_refresh_publication` return native book or review data that can be saved or published explicitly. Use `diagram_export_publication_review` to share the resulting standalone HTML review. `diagram_trace_bpmn` uses the same [bounded scenario semantics](BPMN.md#trace-a-supplied-scenario) as the R and Python APIs. See the [installed stdio workflow](../tests/agent_review_and_publish.py) for an executable example.

## Qualification scope

See the source-specific 6.0 qualification report when published. Passing model tests alone does not establish browser visibility, Office editability, universal collision avoidance, commercial superiority or an independent product-readiness score.


## 7.0 declared interfaces and literal flowcharts

`Port(id, ..., value_type="Observation", max_connections=1)` adds explicit interface constraints to the existing attachment record. R uses `NULL` and Python `None` for unlimited capacity; zero blocks that named port. Types compare literally when both endpoints declare a nonempty type. A self-loop using one port at both ends counts as one incident edge. These rules validate declared structure, not dataflow execution or scientific compatibility. Default node connections remain explicitly untyped and separate from named-port capacities. Both host `Update(..., ports=...)` and the existing MCP `diagram_update` replace the typed port list; invalid resulting connectivity refuses atomically.

Prepared Polars/data.table node tables may carry a `ports` list column containing the same named Port fields. Prepared edge tables accept named EdgeParams columns, including `source_port`, `target_port` and `routing`. Other supplied columns remain metadata. `NodeContentParams(kind="uml-component")` provides literal component compartments and a default component heading; this is not full UML conformance or inferred interface implementation.

Bounded Mermaid import also accepts literal inline declarations and chains, for example:

```text
flowchart LR
source["Prepared rows"] -->|"supplied"| model{"Validate"} --> report(["Publish"])
```

Bare node identities create nodes bearing those identities as labels. Repeated inline declarations must agree; conflicting labels/shapes refuse. Quoted edge labels and rectangle, diamond, and legacy stadium declarations are supported. Named shape declarations accept the literal form a@{ shape: win-pane, label: "Storage" } and the exact shape names stadium, lean-r, fr-rect, win-pane, hex, doc, cyl, sl-rect and trap-t. Additional attributes and alternate declaration order are outside this subset. Directives, clickable links, classes, HTML execution, unsupported syntax, and ambiguous conflicting declarations remain unsupported. Nested Mermaid subgraphs accept a bare ASCII identifier, or an identifier followed by a label in brackets. Links can attach directly to a group, including groups declared later in the file. Each imported group is an ordinary editable native container. The initial native compound layout applies the declared local direction. A link connecting a descendant to the outside causes that group to inherit its enclosing direction. Group-border links keep the interior direction. Declared and effective local directions are saved in native metadata. Where local directions differ, named native ports preserve the imported attachment sides. Subsequent explicit Arrange uses DiagramEngine's normal layout controls. [Mermaid's local direction rules](https://mermaid.js.org/syntax/flowchart.html#direction-in-subgraphs)

Exact native interchange still uses its hash-bound companion. No Mermaid renderer or second model is introduced.

Native version 5 persists declared port types/capacities. Older native versions normalize to default unspecified/unlimited ports without changing supplied identities, coordinates or metadata. PowerPoint retains exact declarations in its native companion; named-port labels/types are not yet native Office port UI, and custom port offsets may snap to shape connection sites during Office edits.

## VSDX import

Import one editable page from a non-macro Visio drawing. Use `Import(path, page="Page-1")` in R or Python when the file has multiple pages. The browser file picker lists available names and waits for a choice. For a mounted component, call `await component.Import(bytes, "vsdx", true, "Page-1")` with a `Uint8Array`. MCP uses `diagram_import` with `format="vsdx"` and the same optional `page` name. A single page is selected automatically. This import does not use a DiagramEngine companion.

Supported geometry includes unrotated relative rectangle paths, compatible nested rectangular groups and connectors with two declared dynamic perimeter attachments. A group-local connector must attach to two descendants of its declared group. Its endpoint and bend coordinates are translated into document coordinates, while the literal local caches are retained in metadata. Cached absolute endpoints produce native named ports. Supported polyline vertices become native waypoints. Shape and edge IDs remain strings, and the original inch coordinates and endpoint order are kept as literal metadata. Canvas coordinates convert to 96 pixels per inch with the vertical origin at the top. Compatible solid fills, line weight, simple dashes and basic arrow direction map to the native styles. Literal Shape Data rows retain their names, cached values, units, source formulas and error markers in native metadata. Numeric and Boolean caches are typed without running formulas. Date, duration, currency and other raw source values are retained as text. Unresolved theme effects use concrete inherited fallback cells. Rich text and unsupported stencils, glue types, transforms, fills, curve routes and background pages refuse with a diagnostic. Converted graphics use DiagramEngine rendering and layout rules.

Import reads only bounded XML parts from the local package. It neither executes formulas nor resolves external links. Save the edited result as native JSON, or export to SVG, diagrams.net or editable PowerPoint through the existing operations. Direct VSDX writing is outside this subset.

The regression fixtures are two [public VSDX files](../tests/fixtures/vsdx) at a pinned upstream revision. The tests use those original files for editable connector and geometry acceptance. Derived fixtures separately exercise supported nested groups, colors and manual bends. The original connector fixture also renders in diagrams.net. No Microsoft Visio editing result is claimed.
