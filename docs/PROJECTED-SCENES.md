# Projected scenes

Use `ProjectScene(parts, projection)` to generate ordinary DiagramEngine nodes. Each `SpatialPart` has a string ID, position, dimensions, Euler rotation in degrees, scale, material, and optional parent. Transforms are applied in scale, X/Y/Z rotation, and translation order before ancestor transforms. The native groups retain the authored part parameters in metadata. Cameras accept isometric, oblique, and perspective modes, a target, azimuth, elevation, zoom, and distance. Perspective rejects geometry at or beyond its near plane.

A solid named `rack` produces the editable group `rack` and stable faces such as `rack.front`. Attach a connector to a face ID to move its anchor with the projected geometry. Hidden back faces retain their IDs. `SurfaceParams` takes a normalized (left, top, width, height) rectangle in one named face. It becomes a separately editable polygon. `EquipmentParams` generates separately editable bezels, bays, modules, and indicators in those same face coordinates.

Use `ProjectScene(parts, projection, document=diagram)` to update a retained native diagram. The browser exposes `component.ProjectScene(parts, projection, expectedRevision)` in author mode. The browser accepts the plain records from `metadata.projectedPart` and the fields of `ProjectionParams`. Reprojection retains existing edges, typed identities, authored text, ports, metadata, and overridden fill. It regenerates geometry from the spatial parts. A manual edit to projected vertices stays in the native diagram until the next reprojection.

Camera-facing faces are sorted back to front by mean depth, with optional `depth_bias` for authored overlaps. Intersecting faces and cables need explicit separation. Native Office retains editable shapes and grouping. Cross-group draw order and interpenetrating objects do not have a pixel-depth guarantee. A label stays ordinary editable text inside its face, with optional text rotation. It is not warped onto the face.

See the [Python equipment inset](../examples/projected-equipment.py) and [R equipment inset](../examples/projected-equipment.R), exercised by the isometric reference study.
