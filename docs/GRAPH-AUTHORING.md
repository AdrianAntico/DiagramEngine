# Explicit graph arrangement and routing

Use the installed R/Python `NodeParams`, `Port`, `EdgeParams(routing="orthogonal")` and `LayoutParams` constructors. No additional persistent configuration is required.

## Keep authored anchors

Select sibling nodes or groups, open **Align & layers**, and choose **Arrange around selection**. Their complete node records and parent context stay exact. The operation places their siblings using the existing Dagre/grid layout and a bounded rectangle-separation pass. The first anchor determines translation; other anchors retain their individual positions. Ancestor/descendant or mixed-parent anchors refuse. With direct browser calls, use `Layout(ids, fixed)`; omitted ids means the anchor sibling set. Ordinary Arrange without anchors retains its existing behavior.

An anchored group keeps its descendants; sibling groups move with their contents. This is not a minimum-motion solver or fixed global constraints system. Overlapping anchors remain authored. Fit containers is an explicit separate operation. No layout runs during Save/Open, theme changes or label edits.

## Orthogonal paths

The existing router now indexes supplied rectangles in 160px buckets, keeps outward source/target stubs, and searches up to 16 channels per axis plus bounded corner candidates. It considers at most 64 nearby rectangles when proposing channels, but checks candidate segments against all indexed intersecting rectangles. Very large query regions use a complete rectangle fallback. Clear collinear facing ports use a direct-visibility fast path after indexed obstacle checks. Other routes prefer fewer obstacle intersections, then shorter paths with a bend penalty. Endpoints and their ancestor group interiors are treated as attachment/container context. Parallel supplied endpoint pairs use stable edge-array order for channel offsets. No node positions or identities are changed by derived routing.

The live renderer uses its measured handle positions; SVG uses canonical geometry. Those can differ slightly at node borders, while attachment direction and supplied identities are preserved. Fit and SVG bounds include route detours. A per-document geometry cache avoids repeating the same route calculation on selection-only renders; geometry changes invalidate it through the existing immutable document lifecycle.

## Diagnostics and captions

**Check connector routes** reports unresolved node-obstacle crossings through read-only `Routing()`. Counts concern segment/rectangle intersections. It does not assess edge-edge crossings, self-loop collisions, global optimality, arbitrary lane containment or readability at every zoom. Unknown self-loop assessment returns null.

**Separate captions** remains explicit and reversible. It now measures the same orthogonal route anchor as live/SVG. It can leave unresolved cases in crowded groups. Use Fit labels, Arrange and Fit containers deliberately; manual geometry remains authoritative until requested operations.

## Publication

Both languages reconstruct all resulting geometry and caption offsets using the existing native schema version3. Reader mode retains zoom/pan/typed selection and refuses explicit authoring operations. Native PowerPoint keeps editable shapes, attached connectors, groups and exact source companions. Office routing does not reproduce browser obstacle detours; do not flatten the diagram to imply equivalence. [PowerPoint contract](POWERPOINT.md).

[Executable routing Python](../examples/routing-52.py) ? [R](../examples/routing-52.R) ? [Actual browser acceptance driver](../tests/browser_graph52.js)
