# Reference-fidelity capability checklist

The original reference images are the acceptance targets. This checkpoint covers the projected equipment inset and the opaque rack overlap example. Status VERIFIED applies only to the behavior described in the verification column.

| ID | Status | API and source | Example and verification | Remaining boundary |
| --- | --- | --- | --- | --- |
| G01 | VERIFIED | [ProjectScene and ProjectionParams](../PROJECTED-SCENES.md), [kernel](../../js/projection.js) | Isometric cabinet inset. Installed Python compared all three camera modes, and both installed browser hosts reprojected the inset from isometric to perspective. Save/Open and code reconstruction matched. | The projection compiles to a 2D native document. |
| G02 | VERIFIED | SpatialPart parent, position, scale and rotation in the [kernel](../../js/projection.js) | [Installed regression](../../tests/test_projected_scene.py) verifies simultaneous parent translation, rotation and scaling, preserved local attachment identity, unchanged native edge records and exact reopen. Browser acceptance used the same retained path for camera changes. | Manual geometry edits to generated faces are replaced by reprojection. |
| G03 | VERIFIED | SurfaceParams in [R](../../R/projection.R) and [Python](../../python/diagramengine/projection.py) | [Isometric equipment inset](../../examples/projected-equipment.py), both browser hosts preserved an edited bay label through reprojection, and PowerPoint reopened a natively edited bay with attached connectors intact. | Attachments are normalized rectangles. Text is editable and can rotate, without surface warping. |
| G04 | VERIFIED (bounded) | `ProjectionParams(occlusion='opaque')` in [projection kernel](../../js/projection.js) | Installed R/Python overlap example clips eight editable nodes. Moving the gateway behind the rack clears the foreground clip in the same React Flow instance. SVG/PDF retain clips. | Convex opaque surfaces, no physical transparency or arbitrary meshes. PowerPoint preserves native geometry and exact clips in the companion. |
| G05 | VERIFIED | ProjectScene retained native assemblies in [R](../../R/projection.R), [Python](../../python/diagramengine/__init__.py) and [browser](../../js/runtime.jsx) | Nested equipment inset, stale revisions refused in both Chrome hosts, group identities and bay labels retained, editable Office groups and exact native reconstruction. | Reprojection uses supplied SpatialPart records. |
| E01 | IN PROGRESS | EquipmentParams and SurfaceParams in [projection kernel](../../js/projection.js) | The isometric cabinet has authored bay spacing and four editable module profiles, and the overlap example shows vents and fan faces. | Adjustable recess depth and individual hardware dimensions remain open. |
| E02 | VERIFIED | EquipmentParams bay_kinds in [R and Python help](../PROJECTED-SCENES.md) | Both installed isometric studies use mixed compute, storage, network and power bays. Same-editor reprojection retains the edited power readout and all 23 native edges. SVG/PDF and editable Office freeforms checked. | Native scene assemblies use the shared module profiles. |
| E03 | VERIFIED (bounded) | SurfaceParams path and fill_opacity in [R and Python help](../PROJECTED-SCENES.md) | Face-local routed channel, vent grooves and trace motifs render and persist as native paths. Browser/SVG/PDF and native reconstruction exercised. | Straight segments are exact. Perspective B?ziers use projected controls. |
| E04 | IN PROGRESS | EquipmentParams waveform and waveform_domain in [R and Python help](../PROJECTED-SCENES.md) | The isometric power readout uses six supplied samples. Installed R/Python tests preserve the exact input bits, and both Chrome hosts retain the edited readout and its data through reprojection and SVG/PDF export. | Reusable gauges, numeric counters, and independent per-bay readings remain open. |
| C01 | NOT STARTED | â€” | â€” | Split and merge at explicit junctions. |
| C02 | NOT STARTED | â€” | â€” | Surface-local routes across adjoining projected faces. |
| C03 | VERIFIED (bounded) | ProjectedRoute in [R and Python help](../PROJECTED-SCENES.md) | Cable behind a cuboid produces two spans and cable in front produces one. Installed browser and PowerPoint preserve the native edge and editable spans. | Straight spatial segments against opaque convex faces. |
| C04 | NOT STARTED | â€” | â€” | Procedural pads, vias, traces and junctions. |
| L01 | IN PROGRESS | Shared directional face shading in [projection kernel](../../js/projection.js) | Projected cabinet and plinth. | Coherent material controls and independent shading acceptance remain open. |
| L02 | NOT STARTED | â€” | â€” | Nearby surface illumination. |
| L03 | NOT STARTED | Existing bevel, gradient and halo controls are prior capabilities. | â€” | New recessed details and reflections remain open. |
| L04 | NOT STARTED | â€” | â€” | Scene-level light and depth compositing. |
| H01 | NOT STARTED | â€” | â€” | General placement of arbitrary editable objects in polar coordinates. |
| H02 | NOT STARTED | â€” | â€” | Arc-following labels, ticks and glyphs. |
| H03 | NOT STARTED | â€” | â€” | Exact supplied-value radial encoding. |
| H04 | NOT STARTED | â€” | â€” | Composable fine instrument assemblies. |
