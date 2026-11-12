# Slides

`AddToSlide` writes one diagram into an existing slide. `Export(format="pptx")` is a different writer: one slide, no component group, contract `slides/1`. This note is the `slides/1.1` layout used by `AddToSlide`.

## Connectors sit on the slide

Nodes, pictures, the title and container groups stay inside one `p:grpSp` named `DiagramEngine:<id>:component`. With a title, that group also contains a `DiagramEngine:<id>:diagram` group. Each `p:cxnSp`, and each edge-label text box, is written after that component group as a direct child of the slide `spTree`.

The offset is the absolute slide position. Every enclosing group contributes `off + (child − chOff) × ext / chExt`. Extent, rotation, `flipH`, `flipV`, the preset, the adjustment list, the shape id, the name, the description, and `a:stCxn` / `a:endCxn` are the values `drawing()` produced. Groups emitted today are identity-scaled (`chExt == ext`, `chOff` at the origin), so the extent is already in slide EMU.

The component manifest uses contract `slides/1.1`. It sets `connectors_hoisted` to true. Connector objects and edge-label objects set `parent` to `"slide"`. `placement` is still the component group's box. A picture fallback stays contract `slides/1` and does not set `connectors_hoisted`. The qualified export manifest is unchanged.

A hoisted connector's geometry stays inside the component frame.

## What an editor move does

Moving the component group moves the nodes and the containers. It does not move the connectors, because they are not members of the group. Impress keeps the declared glue, so a fresh open puts the connector ends on the nodes they name. Moving one node does that too, and the saved preset path stays with the node. Edge labels are also outside the group. They do not travel with a group move, and they are not glued to a shape.

Moving the component group itself is a different save. In LibreOffice 24.2.7.2 and 25.2.3.2 the backward curve whose ends both lie in a nested container is stored without `flipH`, with exit and entry cosine -1, and with path ends about 10 million EMU from the sites. Reopening that file still reports glue of 0 or 180 EMU, inside the 12,000 EMU bound. The forward curve and a backward curve that leaves the container keep exit and entry cosine 1. The preset name is unchanged. This stored-path rewrite is LibreOffice's save of the group move.

## LibreOffice, and what was not run

LibreOffice is not Microsoft PowerPoint. Microsoft PowerPoint was not available, and this does not claim PowerPoint verification.

Ordinary save is a rendered Impress window: a private Xvfb display, the document visible, each slide shown, then `setPosition` and `store`. The qualification does not write `StartGluePointIndex`, `EndGluePointIndex`, `StartShape` or `EndShape`. `tests/test_slides_connector_roundtrip.py` is that check for LibreOffice 24.2 and 25.2. It skips, with that reason, when those programs are absent.

Headless `--convert-to` and a headless UNO save are a separate application limitation. They are not a property of the hoisted file, and the rendered test does not work around them:

- On a slide after the first, LibreOffice 24.2 headless save rewrites curved connectors as `curvedConnector2`.
- On a slide after the first, LibreOffice 25.2 headless save re-routes a backward curve.
- A headless UNO move that never reads connector geometry can store the previous connector frame. Showing the slide, or reading its geometry, is what makes Impress recalculate that page. That stale-frame case is the headless UNO behavior from the connector probe. The batch-conversion numbers below were measured on this hoisted deck.

Those headless results are not failures of the file written by `AddToSlide`.

Impress also assigns new `cNvPr` ids on save. `stCxn` / `endCxn` then carry those new ids. The site index and the named endpoint stay the ones that were written. That renumbering is LibreOffice's, on both grouped and hoisted connectors.

## Headless measurements

Measured with `--headless --convert-to pptx` on the same three-slide hoisted deck used for the rendered qualification. No glue properties were written. Slide 1 has no title. Slide 2 has a title. Slide 3 has no title. `back` is the backward curve inside the nested container, `cross` is a backward curve that leaves that container, and `fwd` is the forward curve.

LibreOffice 24.2.7.2:

- Slide 1 keeps `curvedConnector5` and `curvedConnector3`. `fwd` and `cross` keep exit cosine 1. `back` loses `flipH` and comes back with exit cosine -1.
- Slides 2 and 3 save every curve as `curvedConnector2`.

LibreOffice 25.2.3.2:

- Slide 1 matches 24.2: `back` loses `flipH` (exit cosine -1); `fwd` and `cross` keep exit cosine 1.
- Slides 2 and 3 keep the preset names, re-route both backward curves (rotation set, exit cosine 0), and keep `fwd` at exit cosine 1.

A rendered window does not do this. After a node move in that window, every slide in both versions keeps the preset, exit and entry cosine 1, and reopened glue of 0 or 180 EMU. The headless rewrite is an unrendered-page limitation of Impress. It is not hidden by a glue-index write.
