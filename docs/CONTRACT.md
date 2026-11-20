# Native model and embedding contract

A native diagram contains format/version/id/title, nodes, edges, metadata and five typed configuration records: ThemeParams, LayoutParams, EditorParams, InteractionParams, ViewportParams. schema.json is the shared field definition. Node geometry, styles, image and ports are separate from structural source/target references. Unknown native fields refuse. Each configuration constructor has explicit parameters in R/Python. Inspect returns detached data.

Node and edge identities are distinct namespaces. A safe integer identity and its string spelling remain different. JSON has one numeric kind: R integer versus double storage is not a separate native identity or persistence promise. Compare native JSON values or all.equal(tolerance=0), rather than requiring R identical() across numeric storage classes. IDs outside JavaScript's safe-integer range must be supplied as strings. Geometry is finite numeric data. Metadata is finite JSON with string keys, explicit nulls and arrays; R arrays use lists and objects use named lists. Duplicate keys refuse. Classed R objects require explicit preparation as plain JSON values or supplied strings. Dates, executable callbacks, arbitrary HTML, script URLs, nonfinite values and unknown configurations are unsupported. Metadata supports finite binary64 values, including signed zero, subnormals and large finite doubles. Use strings for exact integers outside the safe range or precision beyond binary64. In Python use a float for a large double. In native JSON use a decimal point or exponent to declare a large double. Bare integers outside the safe range are refused. Native Save may change numeric spelling while preserving binary64 values.

A child position is relative to its parent group. Groups must exist and be acyclic. Ports declare side, offset and input/output/both direction. Unspecified ports follow LayoutParams.direction (LR/RL/TB/BT). In radial layouts, implicit attachments face across the larger positive gap between endpoint boxes. Named ports, self-loops, authored waypoints and overlapping boxes keep their existing attachment rules. Container relationships and connections are not scientific inference. Manual coordinates persist through style edits and Save/Open. Diagram's initial automatic grid only positions omitted coordinates; LayoutParams does not secretly re-run layout. The explicit Arrange browser operation applies Dagre or grid to each sibling set. The explicit Arrange operation fits group bounds when LayoutParams.fit_groups is enabled; ordinary edits preserve authored bounds.

For an ellipse, a named port’s fractional offset sets its position along the requested side. The connector attaches at the corresponding point on the ellipse. Implicit and named midpoint ports keep their cardinal locations.

## Retained editing

R/Python Update returns a detached validated value; it does not contact a mounted browser. Targeted *Params replace that complete configuration. A host NodeParams with omitted x/y preserves the existing manual position. Endpoint edits use source_id/target_id, avoiding conflict with the target identity of Update. Host node/edge arrays append new identities; existing identities need targeted edits. Host deletion requires cascade=True/TRUE when dependents exist. Rename updates endpoint/container references atomically. RenamePort updates a named port and its matching endpoint references atomically. Attached ports cannot be removed through the inspector until their connections are reassigned or removed. Visual Delete explicitly deletes selected containers and dependents.

Load Assets once per page and mount multiple Render(document, assets=False) fragments. Each empty mount root receives `.diagramEngine`. Standalone HTML embeds its assets and needs no Shiny, Python, R or network server to execute. A hosting page must permit the bundled scripts/styles under its CSP. Notebook hosts must trust executable HTML. The renderer exposes a React Flow instance as `.flow`; canonical state is read through Inspect/Save, not React Flow internals.

Browser methods: Inspect(), Update(patch, expectedRevision=null), Rename(target,new_id,kind), RenamePort(nodeID,portID,newID,expectedRevision=null), Open(value), Select(nodeIDs,edgeIDs), Layout(ids=null,fixed=[]), CancelLayout(), FitLabels(ids=null), FitContainers(ids=null), Copy(ids=selection), Paste(fragment=null,point=null), Group(ids,id,label), Ungroup(ids), Align(ids,mode), Undo(), Redo(), Save(), Code(language,mode="concise"), Export(format), Destroy(). Global Update replaces explicitly supplied top-level records/arrays. Targeted Update uses {target,kind,label,NodeParams,...} and source_id/target_id for reconnection. Unlike host APIs, browser arrays are full native replacements; inspect before editing. Update preserves mounted component and unaffected record/DOM identities. Invalid edits refuse before committing. Revision guards detect concurrent inspector/host edits. The editor's undo history is bounded to 64 transactions and is not persisted. Selection is ephemeral. Viewport is persistent.

`Operator(request)` exposes scoped, structured actions, revision-bound previews and one-transaction Apply on the same mounted component. See the [operator contract](OPERATOR.md).

`diagramengine:change` bubbles with {id,revision,reason}; this acknowledges canonical model application, not paint/compositor completion. The bubbling `diagramengine:selection` event provides `{id,nodes,edges}` on selection changes, including selections made by the host. Hosts can use typed IDs to coordinate selection without updating the canonical document. Destroy unmounts this component and restores its original mount attributes. No page-global selection, routing, Shiny session or workflow execution authority is installed.

Detached native revisions can be compared or reconciled in R and Python. The caller supplies the common saved base and chooses whether to persist the proposal. Studio uses the same native replay rules when rebuilding source with reviewed visual changes. [Native change review](REVISION-REVIEW.md)

`AnalyzeDependencies` reads the directed edges explicitly selected by the caller and reports exact relationship witnesses and a prerequisite-first plan. [Declared dependency analysis](DEPENDENCIES.md)

`TraceBpmn` reads a declared BPMN process using caller-supplied branch choices and task durations. **Trace workflow** in the browser author and reader uses this operation without changing the native document, and its explicit timeline selection uses the existing selection API. [Scenario controls and replay](BPMN.md#trace-a-supplied-scenario)

## Design integration

ThemeParams exposes explicit background/foreground/accent/muted/grid_color/font_family tokens node_background/selection_color plus paper/ink presets. A report host can map its existing theme into these values without registering a competing theme catalog. Per-node/edge styles override inherited tokens. No dependency on PlotEngine/TableEngine/TextEngine/ReportIntelligence runtime is required.

`DesignParams()` combines ordinary theme and role-specific style records. `Restyle()` applies supplied roles to a detached diagram or across a multi-page document and supports explicit page-local typed identity protection. It preserves geometry, native topology, semantic content and supplied metadata. [Design system workflow](DESIGN-SYSTEMS.md)

## Exports and limits

Native JSON and readable R/Python code preserve editable structure. HTML embeds the complete interactive editor. SVG and PNG are browser exports using the bundled route geometry; host Export refuses those formats with actionable guidance. PNG is raster and limited to 16 million output pixels. Inline raster images work; linked HTTPS images remain external and PNG refuses them rather than exporting an unreliable canvas. SVG text uses explicit line breaks, with no guarantee of identical browser font fallback or wrapping. CSS shadows/selection handles are editor decorations. Native editable PowerPoint export is available from installed R/Python Export. It uses the same document and shared OPC template, native shapes/text/connectors/nested groups and an embedded exact original document. See [the PowerPoint contract](POWERPOINT.md) for mapping, optional R zip dependency and fidelity limits. The standalone deck stores the exact original document in presentation-scoped custom data. Editing the slide in PowerPoint preserves that archival document; the companion does not synchronize PowerPoint changes back into DiagramEngine.

Graph count limits are 10,000 nodes / 20,000 edges with bounded metadata depth. Browser and Python additionally bound serialized payload length; R count/depth validation is separate and oversized transport is refused by the browser. These are validation limits, not an interactive-performance promise. Initial qualification is Windows R 4.5.2 / Python 3.12 / Chrome. Keyboard use includes native selectable nodes, arrow movement, inspector controls and undo/redo; full accessibility certification, touch-only connection authoring and cross-browser qualification are not claimed. The optional official MCP stdio adapter exposes the same installed public operations without a document registry; see [technical diagramming](TECHNICAL-DIAGRAMMING.md).


## Authoring 2.0

Native version 2 adds typed radius, inherited node/selection colors, group-fit spacing and palette/grid/guide controls. Open upgrades version 1 by adding only those defaults, preserving existing fields and identities. Unknown fields and incomplete old records still refuse.

Arrange is an explicit Dagre or grid operation, never an automatic response to an ordinary edit. It arranges descendants before parents, fits containers when LayoutParams.fit_groups is true, and projects supplied descendant edges to their containing sibling groups. This is deterministic layout, not an optimal-crossing guarantee. Layout(ids) requires sibling identities and leaves other geometry untouched. FitContainers expands/moves bounds while preserving leaf world positions. Groups remain subject to the existing 4,000-pixel dimension limit.

Copy returns a native fragment with descendants and internal edges. Paste creates fresh typed string identities and remaps parents/endpoints; metadata/styles are preserved. External edges are excluded. The browser clipboard envelope contains this same native document. Clipboard access can be denied by the browser; Copy/Paste within the same mount still works. Explicit pasted content is validated before mutation.

Double-click or Enter opens direct label editing; Ctrl/Cmd+Enter commits and Escape cancels. Connection creation asks for explicit endpoints before adding an edge. Default handles follow LR/RL/TB/BT; declared ports take precedence. Alignment guides are visual aids, while LayoutParams.snap controls geometric grid snapping. Distribution requires three nodes and sufficient space for nonnegative equal gaps.

On narrow components, Properties overlays the canvas and scrolls independently; the Properties button toggles it. Palette and tools scroll within their own strips. This is desktop-browser responsive qualification, not touch-only authoring certification. New shortcuts do not intercept text inputs. Copy/paste and undo history remain mount-local rather than new persistence authorities.


## Code and caption layout in 3.0

Code's concise mode omits only equal current defaults, not nondefault authored values. Node x/y and document identity always remain explicit. Complete mode lists every native field. There is no separate authored-default provenance to invent: equal values have equal native meaning. Both languages and browser modes emit public constructors, without parsing an opaque document string. Defaults are those of the installed package; version-independent regeneration across future default changes is not promised by concise source. Keep complete source or native JSON when that matters.

Native version3 adds two finite caption offsets; Open upgrades versions1/2 additively. Caption offsets are relative to the native route's label anchor, remain editable and move with endpoint geometry. Explicit Arrange may replace offsets while placing measured captions; manual drag stores offsets in the same EdgeParams record and is one undo transaction. Native SVG includes the offsets. Office applies them to its approximated native midpoint; exact cross-renderer label pixels are not promised.

FitLabels is an explicit browser action, preserving positions while enlarging selected non-group nodes. Selecting a group includes descendants. It measures current browser fonts, never shrinks authored sizes, and respects the existing4,000px bound. Group headers remain caller-owned. Apply FitLabels then Layout to reflow larger nodes. Layout reserves caption dimensions using the existing Dagre engine. This can produce a larger canvas and does not guarantee collision-free arbitrary graphs or readability of an entire dense graph at one zoom.


## Export isolation and navigation in 4.0

Each static SVG export gets a fresh safe identifier scope. Marker, clip-path and shadow references resolve inside that export, even if multiple copies share every canonical diagram/node/edge ID. Consumers must retain this scope rather than rewrite SVG IDs. Native identities and metadata remain unchanged; the serialized SVG bytes are intentionally not deterministic. Live mount scopes remain independent.

The existing Fit toolbar button and Home shortcut include displaced captions as well as nodes. Native React Flow's small fit-view control still uses node bounds. These are viewport operations, never graph rearrangement. Caption arrow keys move one pixel, Shift-arrow ten; Enter edits text. Keyboard focus follows the caption through the existing React Flow label portal. Ordinary pointer/focus navigation clears that intent.

PowerPoint bounds use the exact generated caption rectangle as well as authored node rectangles. Export translates the common canvas origin, not the canonical positions. The 56-inch Office bound applies to captions too; extreme offsets refuse rather than crop. Object mappings now include `edge-label` entries alongside nodes and connectors. Those are export metadata, not a second diagram model.

## 5.0 explicit authoring operations

Multi-selection inspector updates only checked schema fields in one validated revision; it preserves unrelated per-object values. Invalid or stale transactions leave the document unchanged. Grouping common-parent siblings retains that parent. Ungrouping selected nested containers computes surviving children's local positions from their unchanged world positions.

`component.SeparateCaptions(ids = null)` is an explicit geometry edit through existing caption offsets and the native undo/change lifecycle. It does not alter nodes, endpoints, supplied metadata or analytical relationships. It uses bounded collision search and reports unresolved cases. It is not an automatic collision-free layout authority.

## 5.1 presentation and assistance

Reader mode is a mount/HTML presentation option, outside the canonical schema. It suppresses author UI and disables native editing while retaining exploration. Reader pan/zoom and selection remain ephemeral; an explicit trusted host ViewportParams update is honored. Mode changes preserve instances, native values and history. Public host Update/Open remain deliberate host actions; reader mode does not authenticate script callers. Unknown mount options refuse before creating the component. See [the public reader contract](READER-MODE.md).

SeparateCaptions prefers collision-free candidates inside a valid common container. A crowded common group reports unresolved collisions rather than escaping into unrelated lanes. Placement is explicit and undoable; manual captions never move merely on Open. Local spatial buckets avoid scanning all rectangles for every candidate.

Native PowerPoint detours extend to same-level backward horizontal and vertical opposite ports. Outward stubs clear endpoint bounds; generated slide bounds include all stubs and detours. An otherwise zero cross-axis export extent uses a 0.25px native frame to keep DrawingML adjustments in range; canonical coordinates and embedded source remain exact. This is bounded endpoint routing, not a global obstacle-avoiding router.

## 5.2 anchored arrangement and derived routing

`Layout(ids=null,fixed=[])` is an explicit extension of Arrange, not a persistent automatic controller. Fixed identities must be siblings and are preserved exactly; Dagre/grid candidates for other selected siblings are translated relative to the first anchor and separated from already placed sibling rectangles. Multiple fixed anchors may already overlap: their manual positions are not silently corrected. Native validation and undo remain authoritative. Save/Open never invokes this operation. Both languages reconstruct its resulting ordinary NodeParams without additional model fields.

Orthogonal paths use the existing EdgeParams and native port attachment geometry with an indexed, bounded channel search. Routing is derived presentation geometry. No route registry or persisted path replaces supplied endpoints. Curved/straight/self-loop routing remains native. The browser, SVG, Fit and caption assistant use the same path helper. Native PowerPoint connectors remain attached/editable using Office geometry; browser detours are not flattened or claimed identical in Office. Diagnostics are bounded, not a universal collision certificate.


## 6.0 technical diagramming

Native version4 adds typed NodeContentParams. Compound ELK arrangement, literal technical compartments, bounded external-format interchange, and the stateless agent adapter use this same native model and existing lifecycle. See [the explicit scope and limitations](TECHNICAL-DIAGRAMMING.md).

### Cancel a running compound arrangement

`CancelLayout()` terminates the current ELK worker and returns true. With no active compound layout it returns false. A cancelled `Layout()` promise rejects and leaves the native document, revision, and undo history intact. Grid and Dagre remain synchronous explicit operations.

### Connection detail on large hubs

When a node has at least 512 incident connections, the mounted canvas initially focuses its incident edges on visible endpoints. Selected edges remain available to the canvas. The connection detail control reports the focused count and offers Show all connections. Find, Inspect, Save and export still use the complete native document. React Flow's edge collection represents the current canvas projection.

While an object is moving, the canvas reuses obstacle geometry for routing previews. Committed geometry determines settled paths. This does not change native endpoints, saved coordinates, or authored routing settings.

### Large canvas preparation

At 5,000 nodes or more the initial canvas projects the starting viewport and its containing groups. The complete validated native document is available to search, Inspect, Save, and the host while the visible preparation state is active. React Flow's node and edge collections are canvas projections. Obstacle paths settle against committed geometry. Retained paths are reused only when changed obstacles cannot affect their original routing queries. The canvas projection and routing caches are transient and do not become part of the saved document.

Offscreen nodes carry their authored dimensions and derived port boxes so React Flow can cull their DOM. Visible paths use committed routing geometry without replacing the connection collection. These projections are transient. Native node order, ports, endpoints and routes remain available through the existing document and browser contracts.

### Packed standalone HTML

Large host HTML exports can store the native JSON as a deflate payload when this reduces the file size. A browser with a built-in deflate decoder loads and validates the document before it exposes the mounted instance. Corrupt input or decompressed text above the existing native wire limit yields an alert in the empty mount. The standalone page opens without network dependencies. Ordinary host Render fragments initialize synchronously.

### Host fragment and camera lifecycle

Embed the synchronous Render fragment with the shared Assets markup. Standalone packed HTML owns its empty mount during decode. A packed request refuses a root claimed by another mount. Destroy restores the host attributes and clears retired editor callbacks. Its event still carries the document ID and revision.

Full Fit may complete asynchronously. A superseding fit, manual camera move, native edit, or teardown can cancel pending camera application. Fit includes native orthogonal paths and displaced captions, and uses the authored zoom bounds.


Native version 6 adds ordered EdgeParams.waypoints pairs. Open upgrades version 5 by supplying an empty array for each connector. The values remain part of the native edge record across Code, Save, Open and undo. Automatic bends and curve controls are derived geometry. Copying to another canvas translates waypoints by the same offset as the copied root shapes. Step rewiring refuses ambiguous connectors with authored points. Native node identities, port attachments, captions and arrows remain independent fields.


## Analytical composition

See [the analytical composition contract](ANALYTICAL-COMPOSITION.md) for the R/Python constructors, browser component lifecycle, artifact policies, and report handoff.
