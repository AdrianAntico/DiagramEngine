# Layers and shape libraries in Diagram Studio

## Organize the canvas

Open **Layers** to name a layer, show or hide it, lock it, inspect its objects, or change its position in the stack. The list runs front to back. **Base** is the permanent back layer. Deleting a named layer moves its objects to Base. It never deletes diagram content. Use **Undo project edit** to restore the layer and its memberships.

Choose a visible, unlocked layer before adding shapes or creating connections. To organize existing objects, select them on the canvas, choose the destination layer, and use **Move selection here**. **Select layer objects** selects its editable members and opens the matching Properties view. An object's **Bring to front** and **Send to back** operations work within its layer.

An object has one layer. Nested objects retain their individual memberships. Hiding a parent hides its descendants, and locking a parent excludes its descendants from selection and editing. Moving a parent that would displace a hidden or locked descendant refuses until that descendant can be edited. React Flow keeps children above their parent; moving the layer of a child cannot put it behind its own containing shape.

A connector has its own layer and retains its typed endpoints and named ports. It is visible on the canvas only while it and both endpoint shapes are visible. A locked endpoint prevents editing the connector, and hidden or locked nodes are unavailable as new endpoints. Existing hidden connections still count against declared port limits. Layer locks protect interactive authoring. A programmatic host can still replace the native document explicitly.

Visibility and order are **Studio authoring-canvas** settings. Native JSON, generated R/Python, and supported publication exports retain the full native diagram. Export a diagram from which you explicitly removed any content that should be omitted from a publication.

## Start with the right shapes

Open **Shape library** and use the category selector to find flowchart, architecture, process, or technical-drawing shapes. Templates recommend the shapes and typed symbols they actually use. Search searches all shapes. Click a preview to insert at the current view or drag it to a precise position. The star saves a favorite to this Studio profile. **Recently used** retains up to eight successful insertions for this editor session. For complete editable groups with connections, use **Components**.

Layers and the Shape library retain their open or closed state through the existing workspace preferences. The canvas, resizable Properties pane, and split layouts retain their existing behavior. At narrow widths, the expanded Layers panel has its own scroll region. Collapse it to recover more canvas space.

## Native state

The ordered layer definitions live in the diagram's `metadata.diagramStudioLayers`. The optional `metadata.diagramStudioLayer` on each node or edge stores its one layer identity. Unassigned records and unrecognized layer IDs resolve to Base. Edits preserve the typed object IDs, parents, endpoint references, numeric values, and unrelated metadata. Use the Layers panel to change layer metadata interactively.

## Competitive workflow comparison

The competitor evidence is from product documentation, tutorial screenshots, and a published review. Their applications were not operated as part of this work. Feature availability varies by version and edition.

| Workflow | Documented patterns | Diagram Studio result |
| --- | --- | --- |
| Named layers | draw.io documents one layer per object, stack order, layer selection, and active insertion. Visio documents selectable layer membership and per-layer lock, visibility, snap, glue, and print controls. Gadwin lists layers and an Object Explorer. | A selectable named stack, one layer per object, lock, visibility, active insertion, move, select, and object inspection in one disclosure. Per-layer print, snap/glue policies, and Visio-style multiple memberships are outside the Studio contract. [draw.io layers](https://www.drawio.com/docs/manual/layers/) · [Visio layers](https://support.microsoft.com/en-gb/visio/use-layers-to-set-properties-for-multiple-shapes) · [Gadwin features](https://www.gadwin.com/ds/features.htm) |
| Shapes and reuse | Gadwin documents libraries that open with a template. Visio shows template stencils and Quick Shapes. draw.io combines searchable libraries and reusable Scratchpad shapes. | Actual native template recommendations alongside categories, search, favorites, recent shapes, and reusable components. Click and drag use the same insertion operation. [Gadwin symbols](https://www.gadwin.com/ds/add_symbols_to_your_diagram.htm) · [Visio Shapes window](https://support.microsoft.com/en-gb/visio/use-the-shapes-window-to-organize-and-find-shapes) · [draw.io Shapes panel](https://www.drawio.com/docs/manual/editor/panels/shapes-panel/) |
| Connector and styling edits | Gadwin shows Match Properties and Quick Styles. Visio and draw.io describe port-based attachment and rerouting. The independent Gadwin review corroborates template libraries, object browsing, and the Properties workflow in 6.0.1. | Existing typed attachment, Insert step, waypoints, and appearance controls remain available. Studio refuses interactive edits that involve locked endpoints or attachments. [Gadwin formatting](https://www.gadwin.com/ds/format_symbols.htm) · [Visio connectors](https://support.microsoft.com/en-us/visio/add-connectors-between-visio-shapes) · [draw.io connector workflows](https://www.drawio.com/blog/connector-updates/) · [Softpedia review](https://www.softpedia.com/get/Others/Finances-Business/Diagram-Studio.shtml) |

## Packaged Windows verification

Run `node studio/verify-layers.cjs PORTABLE_FOLDER EVIDENCE_FOLDER [DPI_SCALE]` with the installed Playwright module in `DIAGRAMENGINE_PLAYWRIGHT`. The verifier uses a hidden Electron window, performs real pointer and keyboard actions, and writes captures outside the repository. System file pickers receive reproducible temporary paths. The architecture's exact overlapping positions and typed ports are supplied as fixture setup so that the interactive checks can distinguish model, pointer, and persistence behavior.

| Task | Evidence |
| --- | --- |
| Start a process from a blank canvas | Favorite a shape, drag two shapes onto the canvas, rename a step, and create a labeled connection. |
| Build and inspect a layered architecture | Make Services, Cache and Transport layers, assign a nested group, objects and a typed connector, select objects by layer, and inspect the actual top pointer target over overlapping shapes. |
| Revise an existing diagram | Change a connector label. Keep its exact source, target, named ports and routing. Locked targets are excluded from the connection picker. |
| Reorganize and recover | Reorder layers, lock the front shape and select the one beneath it, hide a service and its cross-layer connection, undo and redo the hide, and restore a deleted layer. |
| Save, reopen and export | Restore all layer settings and object records including exact signed zero and an adjacent binary64 value. Native JSON uses the complete diagram even if a layer is hidden. |

These are controlled workflow checks. They do not measure unaided discoverability, human completion time, or competitor throughput. Active layer selection resets to Base on explicit project open. The evidence covers hidden Electron on the current Windows workstation, not a clean-machine install or Microsoft PowerPoint UI editability.
