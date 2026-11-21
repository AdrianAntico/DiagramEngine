# Motion extension boundary

Motion extends a native DiagramEngine page through an optional, versioned data record. Core owns node and connector identities, layout records, styles, planar transforms, route geometry, and save/reopen. Motion owns the timeline compiler, constraint expressions, sampled and live inputs, clock, playback interaction and video exposure. Browser preview samples the timeline and updates an indexed Core SVG surface. It sends posed bounds to the same Core router used by the editor.

The browser and R/Python kernel call the same function to attach or remove a timeline. Browser commits go through the existing revision guard and undo store. Live overrides, time and inspection camera state live in the open player. Opening a different native document uses the same DiagramEngine mount and clears an earlier preview through normal cancellation.

The motion extension owns the editor and preview dialogs. An ordinary reader without motion mounts neither dialog nor player. Its offline HTML still includes the shared code bundle so opening an animated native page can expose the controls without a network fetch. The author can attach a timeline to a static document directly. Preview geometry, routing indexes and frame scheduling are initialized on playback-panel entry. This boundary keeps offline export and existing native files intact and leaves a separate extension distribution possible.

## Verification

The browser regression mounts a static reader, opens a native animated document in the same host, opens and closes its preview, then returns to a static page. It checks ephemeral controls, keyboard focus and stable API identity. The camera regression compares the same native point before and after pointer-centered wheel zoom, performs an actual touch pinch, and checks that a subsequent seek preserves the chosen view.

See the [motion routing qualifications](MOTION-ROUTING.md) for viewport-pose routing, [live inputs](LIVE-MOTION-INPUTS.md) for host updates, and [time exposure](MOTION-EXPOSURE.md) for the publication path.
