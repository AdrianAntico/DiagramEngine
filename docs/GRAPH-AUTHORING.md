# Explicit graph arrangement and routing

Use the installed R/Python `NodeParams`, `Port`, `EdgeParams(routing="orthogonal")` and `LayoutParams` constructors. No additional persistent configuration is required.

## Keep authored anchors

Select sibling nodes or groups, open **Align & layers**, and choose **Arrange around selection**. Their complete node records and parent context stay exact. The operation places their siblings using the existing Dagre/grid layout and a bounded rectangle-separation pass. The first anchor determines translation; other anchors retain their individual positions. Ancestor/descendant or mixed-parent anchors refuse. With direct browser calls, use `Layout(ids, fixed)`; omitted ids means the anchor sibling set. Ordinary Arrange without anchors retains its existing behavior.

An anchored group keeps its descendants; sibling groups move with their contents. This is not a minimum-motion solver or fixed global constraints system. Overlapping anchors remain authored. Fit containers is an explicit separate operation. No layout runs during Save/Open, theme changes or label edits.

## Orthogonal paths

The existing router now indexes supplied rectangles in 160px buckets, keeps outward source/target stubs, and searches up to 16 channels per axis plus bounded corner candidates. It considers at most 64 nearby rectangles when proposing channels, but checks candidate segments against all indexed intersecting rectangles. Very large query regions use a complete rectangle fallback. Clear collinear facing ports use a direct-visibility fast path after indexed obstacle checks. Other routes prefer fewer obstacle intersections, then shorter paths with a bend penalty. Endpoints and their ancestor group interiors are treated as attachment/container context. Parallel supplied endpoint pairs use stable edge-array order for channel offsets. No node positions or identities are changed by derived routing.

The live renderer uses its measured handle positions; SVG uses canonical geometry. Those can differ slightly at node borders, while attachment direction and supplied identities are preserved. Fit and SVG bounds include route detours. A per-document geometry cache avoids repeating the same route calculation on selection-only renders; geometry changes invalidate it through the existing immutable document lifecycle.

## Stage a process split or join

To replace a direct link with parallel paths, select the original connections, open **Add connection**, and choose **Replace selected connection** or **Replace selected connections**. The dialog lists the selected typed identities. Pick the source, target, named ports and routing for each relationship. **Stage connection** adds the relationship to the visible list without editing the diagram. Review or remove staged items, then choose **Create staged connections** to apply the complete set. The replacement checkbox is optional when adding branches to existing paths. One Undo restores the original graph.

In R and Python, construct the supplied edges with `Edge()` and pass them to `Update(document, edges=...)`. Pass the original connector ID through `remove_edges` when replacing it. The final graph is checked as a whole for identities, endpoint compatibility and port capacity. MCP exposes both parameters on `diagram_update`. [Python witness](../tests/branch_batch_fixture.py), [R witness](../tests/branch_batch_fixture.R), and [Chrome workflow](../tests/browser_branch_batch.js).

## Diagnostics and captions

**Check connector routes** reports unresolved node-obstacle crossings through read-only `Routing()`. Counts concern segment/rectangle intersections. It does not assess edge-edge crossings, self-loop collisions, global optimality, arbitrary lane containment or readability at every zoom. Unknown self-loop assessment returns null.

Automatic self-loops leave and return on their declared port sides and wrap outside the owning shape. A shared port gets a short common stem and separate shoulders. The caption starts outside the shape, and its offsets and any authored waypoints remain editable. An automatic orthogonal loop with distinct port sides checks the opposite perimeter when its usual route hits another shape. Crossings and shared channels are reported separately.

In Studio, the command opens **Connector routes** in **Find**. Select a named result to select and frame its native connection. The review also identifies exact collinear channel overlaps longer than eight diagram units between connections with four distinct endpoints. Perpendicular crossings, near-parallel crowding and caption placement require visual review. Crowded overlap analysis stops at 100,000 candidate checks or 200 reported pairs and explicitly marks incomplete results.

For a flagged connection with authored waypoints, **Use automatic route** removes only that connection's waypoint list through the existing Update operation. Undo restores it. Other geometry, styling, endpoint identities and supplied metadata stay exact. Locked/hidden layers and stale results refuse the action. Changes to the diagram require checking again; camera movement preserves the review. Results are temporary editor state.

**Separate captions** remains explicit and reversible. It uses the same orthogonal route anchor as live/SVG and reads the rendered footprint of mounted captions. It can leave unresolved cases in crowded groups. Use Fit labels, Arrange and Fit containers deliberately. Fit labels can grow previously containing groups while keeping their authored positions. It refuses if that growth would create a new sibling overlap.

Studio's route review also lists named caption intersections. **Separate this caption** targets only its native offsets, preserving other captions and connection fields. Nearby obstacle boundaries are considered before coarse offsets, with a preference for available space inside the existing diagram. Locked/hidden layers refuse targeted repair and remain untouched by default separation. Review is bounded to 500 captions and 100,000 checks; incomplete results are marked. Mounted caption sizes are measured; unmounted sizes are estimated. This does not assess lines crossing text or guarantee publication readability. Use Fit to inspect the complete result. [Evidence and limitations](qualification/CORE-QUALITY.md).

### Group native nodes

Use `Group(document, ids, id, label)` in R or Python to add a native container around the listed nodes. Supply the new group's identity. Siblings keep their common parent. `Ungroup(document, ids)` promotes surviving children to their nearest retained parent in one edit. Both operations use world positions to preserve placement and keep named attachments and authored connector waypoints. Re-expressing coordinates in a different frame can round a subpixel binary64 coordinate or normalize signed zero. Use Studio Undo to restore the exact previous native revision. Both validate protected layers and read-only state. Ungrouping a frame with direct connectors requires explicit reattachment or removal first, in code and in the editor.

Use `diagram_group` and `diagram_ungroup` over MCP. Reopen the resulting native JSON in Studio or generate exact editable source with `Code`.

## Review and refine from R or Python

Use `ReviewRoutes(document)` before publication. `routes` contains canonical orthogonal path strings and obstacle collision counts. `coverage.complete` identifies whether all orthogonal paths fit the route prefix bound of 2,000. `coverage.unassessed` counts non-orthogonal edges and unprocessed routes. The intersection and collinear overlap reports also have separate work bounds and completeness fields. Intersections record typed edge identities and world-space points. An intersection does not declare a connection between wires. The review covers the entire authored document, including hidden layers.

`captions.problems` identifies typed node, caption and connector peers for each reported caption. The host uses estimated text sizes and marks the result with `footprints = "estimated"`. Studio can use actual mounted text footprints. Check rendered output at the final viewport before publishing.

Pass one or more caption IDs to `SeparateCaptions(document, ids=...)`. The result contains a detached `document`, the `moved` and `remaining` counts, and `routeReviewComplete`. It changes only selected caption offsets and retains typed IDs, endpoint attachments, waypoints, styles and metadata. When IDs are omitted, the operation selects all eligible captions. Read-only, explicitly chosen protected layers, unknown IDs, and requests above 500 captions refuse. Save the proposal explicitly after reviewing it.

Set `attach_to_route=True` in Python or `attach_to_route = TRUE` in R to also bring distant captions closer to their own wires. The bounded search places captions between nearby obstacles and may slide other selected captions a short distance along their own routes to make room. It accepts at most 48 orthogonal captions between distinct shapes and leaves unselected captions fixed. Some captions remain distant when adjacent geometry leaves no clear placement. The Python CLI option is `--attach-to-route` on `separate-captions`.

```python
from diagramengine import Open, ReviewRoutes, Save, SeparateCaptions

original = Open("prepared.diagram.json")
before = ReviewRoutes(original)
targets = [issue["id"] for issue in before["captions"]["problems"]]
if targets:
    proposal = SeparateCaptions(original, targets)
    after = ReviewRoutes(proposal["document"])
    if after["captions"]["complete"] and not after["captions"]["problems"]:
        Save(proposal["document"], "reviewed.diagram.json")
```

In R, use `ReviewRoutes(original)` and `SeparateCaptions(original, ids = list(1L, "1"))` for distinct numeric and character identities.

`SeparateChannels(document, ids)` proposes ordinary editable named ports for selected automatic endpoints. It orders attachments by peer position and keeps generated sites on the straight portion of rectangle and rounded rectangle sides. Existing named ports, all manual waypoints, native positions, relation identities, and unselected canonical paths are kept. Save a proposed result explicitly. MCP exposes `diagram_separate_channels`.

The result has `status` set to `improved` or `unchanged`, the detached `document`, a list of generated `attachments`, and `before` and `after` metrics. The operation requires at most 128 selected connections and complete assessment of at most 2,000 orthogonal connections between distinct shapes. Selected connections with waypoints, protected layers, or unsupported automatic attachment shapes refuse. Fan overlap counts shared collinear channels beyond the ordinary 24-unit common lead. A proposal must reduce the fan overlap count or shared length without increasing unrelated shared pairs, crossing pairs, crossing points, or any connection's obstacle contacts. Crossing locations and participating pairs can change. Use the rendered proposal to judge legibility and redistribution before adoption.

On diagrams with up to 64 nodes, 48 connections and 24 selected connections, the proposal also reviews up to 48 local attachment alternatives after separating channels. It starts with the longest routes and can move automatic ports to other sides to shorten feedback paths. Each accepted alternative keeps the overlap, crossing, and obstacle gains and leaves unselected paths exact. The `wireLength` metric is the total measured length in native diagram units. It can decrease in the local pass, while the initial separation can trade length for clearer channels. Verify caption placement in the rendered preview.

## Publication

Both languages reconstruct all resulting geometry and caption offsets using the native diagram format. Reader mode retains zoom/pan/typed selection and refuses explicit authoring operations. Native PowerPoint keeps editable shapes, attached connectors, groups and exact source companions. Office routing does not reproduce browser obstacle detours; do not flatten the diagram to imply equivalence. [PowerPoint contract](POWERPOINT.md).

[Executable routing Python](../examples/routing-52.py) ? [R](../examples/routing-52.R) ? [Actual browser acceptance driver](../tests/browser_graph52.js)


## Edit connections from the keyboard

Focus a node or connector and press Space to select it. If the inspector is hidden, use **Properties** to show it. Selecting a connector opens its **Connection properties**. Change the source or target in **Connection endpoints**, then choose the port beside it. Reassigning an endpoint that had a named port requires a deliberate choice of a new port or an untyped node connection. The native connector changes only when you apply the properties. Use **Add waypoint** to insert a control point on the longest available segment, then focus its numbered handle to move it with the arrow keys. **Clear waypoints** restores routing without manual control points and can be undone.


To rename an attached port, select its node, open **Ports and connection points** in the inspector, edit its ID and choose **Apply properties**. The connection count identifies ports in use. Applying the edit updates every matching attachment as one undoable change. Connector routes and waypoints remain in place when the port geometry is unchanged. To remove an attached port, reconnect or delete its connections first. R and Python expose the same rename through `RenamePort(document, node_id, port_id, new_id)`.


### Preview a publication frame

In standalone Studio, use **Commands ? Preview slide layout** (also under **Align & layers**). Choose landscape 16:9 or 16:10, standard 4:3, square or portrait. Review Current and Proposed before applying. The displayed minimum font size is an estimate at the chosen pixel dimensions; exports remain content-sized.

The default protects internal group geometry and authored connector routes. Enable **Reflow contents and rebuild routes** only to authorize rearranging contents, resizing groups, changing flow direction and replacing waypoints/caption positions in the proposal. Label text, data, ports and typed relationships are retained. Styles stay authored unless the separate **Proposal text sizes** option explicitly enlarges smaller fonts; native label fitting and group-heading space then follow those fonts. Apply is one undoable project operation; Keep leaves the native diagram unchanged. Concurrent edits disable the old proposal. Changing frame or closing the preview cancels outstanding worker work.

For a connected, ungrouped layout of rectangles or rounded rectangles with automatic ports, the protected proposal can spread shared connector exits across the relevant sides and retain the solver's bends as editable waypoints. The alternative is bounded to 80 connections and is used only when route review improves without shrinking the fit or increasing estimated caption distance. Existing named ports, authored waypoints and container arrangements keep their protected layout behavior. When explicit reflow selects compact tracks of identically sized ungrouped rectangles with unlabeled automatic connectors, it compares two ways to order shapes within the same slots. It adopts a reordered proposal only if fitted scale and clearance hold while crossings or shared channels improve.

With explicit reflow, the same editable route search supports mixed rectangles, ellipses and diamonds with automatic ports. It uses the ellipse outline for generated attachments and keeps diamond attachments at their cardinal points. If crossings remain, it can jointly solve the alternate reading axis and connector routes. Dense flat diagrams can also compare network-simplex, Coffman–Graham and longest-path layerings. Near-fit candidates with unlabeled connections can reclaim space between occupied bands while preserving shape dimensions, connector turns and clearance. Each candidate must preserve fitted text size within half a pixel and the same whole-pixel minimum, improve a measured route or caption result, and retain clearance and channel separation. Review the reading direction and remaining visual complexity before applying it.

A flat tree with many connections at one hub can fold its intact branches into two banks during explicit reflow. It reserves separate rails around the hub and retains the original terminal directions, identities and edge metadata. Existing authored attachments, connection labels and waypoints keep the ordinary proposal path. A folded candidate is offered only when it preserves the fitted scale and improves assessed routing without new shape contacts.

For a densely crossed flat layout of rectangles and rounded rectangles, explicit reflow can also try another attachment side at either end of an automatic connector. The search limits its work to the largest contributors to crossings and keeps the accepted shape placement. An accepted route reduces intersections while preserving or improving fitted type, channel separation and shape clearance. The flat pass leaves declared ports, captions and pinned routes to the existing layout behavior. For a nested layout, the attachment pass can reroute automatic connections between rectangular, rounded or diamond nodes after the group placement has been selected. It retains the positions and dimensions of every shape, including group boundaries. It favors fewer crossings or shared channels without reducing fitted scale. It checks clearance and caption association when the layout has up to 12 connector captions. The planner can then identify the remaining crowded connections and reconsider earlier automatic attachments. It makes up to two bounded passes and keeps a change only when crossings or shared channels improve with the selected shape geometry, fitted text, clearance and caption association intact. When an automatic trial is accepted, the retained ports stay editable. Declared ports, pinned routes, group-boundary terminals and self-loops keep their existing behavior.

Explicit reflow can also preserve successive ranks in a flat staged network when each declared source-to-target record advances exactly one stage. Arrowless connections retain their appearance and relationship direction. Short Arial letter and number badges that fit their authored ellipse, diamond or rectangle can keep their original dimensions. The planner reorders the cards within each rank and reuses orthogonal lanes only for disjoint spans. It keeps the requested reading direction and adopts the layout only if crossing, clearance, shared-channel and readable-scale checks pass. Longer labels, pinned routes, declared ports and non-consecutive relationships use the ordinary proposal path.

This bounded operation supports 2–75 shapes and up to 150 orthogonal connections including undirected and bidirectional relationships. Explicit reflow can place automatic orthogonal self-loops without authored waypoints and keeps connected feedback layouts together during frame packing. Other loops and curves require manual arrangement or the existing layout operations. Show and unlock layers first. A proposal can still contain connection crossings or small labels; review at actual publication size. Explicit reflow can be applied with a readability warning when it improves hierarchy/routing without increasing font size. The protected default only offers an arrangement with a material fit gain.


Caption placement review also names unrelated orthogonal connectors that cross caption corridors. **Separate this caption** changes only that caption's offsets; **Separate captions** handles all editable captions. Own connectors are excluded, and authored routes stay intact. Curves are outside this bounded corridor check. The review reports incomplete work rather than promising a globally collision-free diagram. Undo restores the prior caption placement.


**Check connector routes** names unrelated orthogonal connection intersections separately from obstacle collisions and shared channels. Focus either named connection to inspect it. Crossings may be intentional and never create an inferred junction. Shared-endpoint relationships and curves need visual inspection. Bounded scans report incomplete work. The slide preview also compares crossing-pair counts and warns when a proposal introduces more intersections; review that tradeoff alongside fitted text size before Apply.


For a flat diagram without authored ports or waypoints, explicit frame reflow can spread route attachments and give automatic self-loops distinct native ports on a clear side. When an uncaptioned diagram is severely crowded, it can choose a route proposal that removes at least three quarters of unrelated crossing pairs. Its estimated fitted type must remain at least 17.5 px and at least 87.5% of the prior size, and validated route contacts and shared channels must not increase. The preview shows the measured result for inspection before Apply. Authored diagrams stay intact until Apply, and Undo restores the original.

Default connection anchors appear when their shape is hovered, selected or keyboard-focused, and while a connection is being dragged. Authored named ports remain visible. Quiet default anchors retain their layout boxes and identities, so routed connections and hit testing use the same geometry. Reader mode keeps its existing non-editing presentation.

### Long automatic detours

Automatic orthogonal routes test an additional bounded channel search when an otherwise clear route exceeds twice the endpoint Manhattan distance plus 160 native units. This can follow zigzag corridors between staggered obstacles instead of wrapping around their entire perimeter. Ordinary short routes, authored waypoints, self-loops and parallel-channel lanes retain their existing paths. The alternate must pass the same obstacle/ancestor-heading checks and improve the existing route score; exhaustion leaves the previous candidate intact.

The search uses at most 20 coordinates per axis, 800 expanded states and four neighbor checks per state, reusing existing channel and collision caches. This is a bounded local improvement, not globally shortest routing for arbitrary graphs. Browser handle centers can select different equal-length bends from native SVG's abstract port coordinates. Native PowerPoint still uses its documented connector approximation, with exact original geometry retained in the companion; the new browser/SVG zigzag is not promised as an identical Office connector preset.
