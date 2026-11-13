# Reference-fidelity capability checklist

The original reference images are the acceptance targets. This checkpoint covers the projected equipment inset of the isometric study. Status VERIFIED applies only to the behavior described in the verification column.

| ID | Status | API and source | Example and verification | Remaining boundary |
| --- | --- | --- | --- | --- |
| G01 | VERIFIED | [ProjectScene and ProjectionParams](../PROJECTED-SCENES.md), [kernel](../../js/projection.js) | Isometric cabinet inset. Installed Python compared all three camera modes, and both installed browser hosts reprojected the inset from isometric to perspective. Save/Open and code reconstruction matched. | The projection compiles to a 2D native document. |
| G02 | VERIFIED | SpatialPart parent, position, scale and rotation in the [kernel](../../js/projection.js) | [Installed regression](../../tests/test_projected_scene.py) verifies simultaneous parent translation, rotation and scaling, preserved local attachment identity, unchanged native edge records and exact reopen. Browser acceptance used the same retained path for camera changes. | Manual geometry edits to generated faces are replaced by reprojection. |
| G03 | VERIFIED | SurfaceParams in [R](../../R/projection.R) and [Python](../../python/diagramengine/projection.py) | [Isometric equipment inset](../../examples/projected-equipment.py), both browser hosts preserved an edited bay label through reprojection, and PowerPoint reopened a natively edited bay with attached connectors intact. | Attachments are normalized rectangles. Text is editable and can rotate, without surface warping. |
| G04 | IN PROGRESS | Camera-facing visibility, mean-depth sorting and depth bias in the [kernel](../../js/projection.js) | Installed tests verify hidden back-face identities. | Projected cable crossings now clip against opaque convex faces. General face/face intersections and per-pixel depth remain open. |
| G05 | VERIFIED | ProjectScene retained native assemblies in [R](../../R/projection.R), [Python](../../python/diagramengine/__init__.py) and [browser](../../js/runtime.jsx) | Nested equipment inset, stale revisions refused in both Chrome hosts, group identities and bay labels retained, editable Office groups and exact native reconstruction. | Reprojection uses supplied SpatialPart records. |
| E01 | IN PROGRESS | EquipmentParams in [projection kernel](../../js/projection.js) | Editable network cabinet bays, modules and indicators. Storage component identities and count checked after resize in the [installed test](../../tests/test_projected_scene.py). | Trays, fans, handles, and recessed hardware remain open. |
| E02 | IN PROGRESS | EquipmentParams kinds and face layouts in [projection kernel](../../js/projection.js) | Network inset and storage test. | Compute and power layouts share a basic module footprint. Four differentiated hardware assemblies have not passed the visual acceptance. |
| E03 | NOT STARTED | Existing patterns and isometric motifs are prior capabilities. | â€” | Projected local grooves, fasteners, and procedural detailing remain open. |
| E04 | NOT STARTED | â€” | â€” | Editable projected meters and instrument displays remain open. |
| C01 | NOT STARTED | â€” | â€” | Split and merge at explicit junctions. |
| C02 | NOT STARTED | â€” | â€” | Surface-local routes across adjoining projected faces. |
| C03 | NOT STARTED | â€” | â€” | Cable segmentation and visibility with retained endpoints. |
| C04 | NOT STARTED | â€” | â€” | Procedural pads, vias, traces and junctions. |
| L01 | IN PROGRESS | Shared directional face shading in [projection kernel](../../js/projection.js) | Projected cabinet and plinth. | Coherent material controls and independent shading acceptance remain open. |
| L02 | NOT STARTED | â€” | â€” | Nearby surface illumination. |
| L03 | NOT STARTED | Existing bevel, gradient and halo controls are prior capabilities. | â€” | New recessed details and reflections remain open. |
| L04 | NOT STARTED | â€” | â€” | Scene-level light and depth compositing. |
| H01 | NOT STARTED | â€” | â€” | General placement of arbitrary editable objects in polar coordinates. |
| H02 | NOT STARTED | â€” | â€” | Arc-following labels, ticks and glyphs. |
| H03 | NOT STARTED | â€” | â€” | Exact supplied-value radial encoding. |
| H04 | NOT STARTED | â€” | â€” | Composable fine instrument assemblies. |
