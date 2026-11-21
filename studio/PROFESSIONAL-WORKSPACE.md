# Professional workspace

The [Windows workspace overhaul](../docs/qualification/STUDIO-WORKSPACE-OVERHAUL.md) documents the scroll failure, the repaired Compare workflow, and the packaged tests.

The authoring dock uses one resizable area for Layers, Shape library, Find, and Properties. It sits beside the drawing in a wide view and below it in a narrow view. Its panels scroll separately. Properties stays mounted through a panel switch so an unapplied edit survives while the selection is still current. The canvas and its native editor stay mounted. A bounded workspace keeps the source, code, and Properties scroll positions separate from the canvas. Changing a divider or window size preserves the camera. Use **Fit** or pan when you want to reframe the drawing.

Select a tab with the pointer or use Left/Right and Home/End from the focused tab. Use Hide panel to recover the full canvas. The dock divider accepts pointer dragging and arrow keys. Studio remembers the active tab and the separate wide and narrow proportions. Split and Compare retain separate proportions for their code and reference panes.

Find matches labels, typed identities, or layer names. A result shows its assigned layer and indicates the selected object. Search results for hidden or locked objects remain visible, and their focus buttons are disabled until they can be selected. Toggle the layer through Layers, then return to Find. Shapes and reusable components are available from one dock tab. Studio saves components through the native file chooser and confirms only a completed write. In a diagram with the palette disabled, Components remains in the toolbar.

For connector creation and reconnection, drag from an allowed handle to an allowed destination and drop. A rejected drop over a handle reports the native validation reason when available. It does not create or relocate a connector. Connection and reconnect operations still use the existing DiagramEngine port and attachment rules.

## Competitive comparison

Descriptions of other applications come from their official guides, tutorial images, and published reviews. This work only executed Diagram Studio.

| Workflow | Diagram Studio | Visio | diagrams.net | Gadwin DiagramStudio |
| --- | --- | --- | --- | --- |
| Canvas and navigation | One dock, typed search, layer visibility, focus, zoom, and a minimap. At narrow widths, the dock can be hidden or resized below the canvas. | Separate Shapes pane and Pan & Zoom controls. | Separate Shapes and Format panels in Classic, and keyboard navigation with a Text Outline tree. | Ribbon, Object Explorer, rulers, and a Pan & Zoom window. |
| Shapes and direct editing | Template recommendations, categories, favorites, reusable native components, shape drag, contextual styling, and concrete named ports. | Stencils, Quick Shapes, and AutoConnect. | Libraries and Scratchpad, direct shape insertion, fixed and floating connectors, and format controls. | Template libraries, Quick Styles, and reusable appearance through Match Properties. |
| Layer and connector editing | One layer per object, locked and hidden endpoint rules, native connector identity, typed ports, and exact endpoint values. | Multiple layer memberships and separate snap/glue/print settings. | Ordered single-membership layers, connector attachment, route-around obstacles, and waypoints. | Documented layers, attachment points, and smart rerouting. |
| Precision and publication | Native R/Python reconstruction, exact native JSON, SVG and editable PowerPoint object export. | Size & Position tools, Visio file and automation ecosystem. | Structured diagram files, export and embedding, and manual route styling. | Grid and alignment, bitmap/metafile and OLE export; equivalent native programmatic reconstruction was not established. |

[Visio Stencils](https://support.microsoft.com/en-us/visio/use-the-shapes-window-to-organize-and-find-shapes) · [Visio AutoConnect](https://support.microsoft.com/en-us/visio/visio/add-and-connect-shapes-in-visio) · [Visio layer settings](https://support.microsoft.com/en-us/visio/video-manage-shapes-by-adding-layers) · [Visio Size & Position](https://support.microsoft.com/en-us/visio/set-the-dimensions-and-position-of-a-shape-by-using-the-size-position-window) · [Visio Pan & Zoom](https://support.microsoft.com/en-us/visio/zoom-and-pan-in-a-diagram) · [draw.io panels](https://www.drawio.com/docs/manual/editor/panels/) · [draw.io keyboard and Text Outline](https://www.drawio.com/docs/reference/shortcuts/keyboard-navigation/) · [draw.io layers](https://www.drawio.com/docs/manual/layers/) · [draw.io connector editing](https://www.drawio.com/docs/manual/connectors/) · [Gadwin feature and formatting guide](https://www.gadwin.com/ds/features.htm) · [Softpedia Gadwin review](https://www.softpedia.com/get/Others/Finances-Business/Diagram-Studio.shtml)

Short windows and an expanded Properties panel leave less space for detailed diagrams. Hide the panel or use the divider and **Fit**. Independent customer testing and specialized screen-reader qualification remain open.

## Reproduce the workflow checks

With a packaged Windows build and Playwright installed, point `DIAGRAMENGINE_PLAYWRIGHT` to the Playwright module and pass the portable and external evidence folders to each driver. Each launch is hidden. The drivers separate controlled setup from user-interface edits and save screenshots outside the repository.

| Driver | Workflow |
| --- | --- |
| `node studio/verify-direct-reconstruction.cjs EXE EVIDENCE FLOWCHART_PNG INFOGRAPHIC_PNG` | Paste and convert, edit the native draft, save and reopen, export SVG, and reproduce the dense-image scroll trace inside the fixed workspace. |
| `node studio/verify-workspace.cjs PORTABLE EVIDENCE SCALE` | Check the four device sizes at each scale, switch dock panels, scroll long forms, resize with pointer and keyboard, preserve drafts and editor state, reload preferences, and exercise Split, Compare, and project history. |
| `node studio/verify-layers.cjs PORTABLE EVIDENCE 1.25` | Build a small branched process from blank. Edit a typed architecture with nested groups and cross-layer connectors. Reopen a saved architecture, locate and revise a connection, then export native JSON and SVG. |
| `node studio/verify-navigation.cjs PORTABLE EVIDENCE` | Navigate 252 nodes and 231 connections in an illustrative regional service architecture. Find and focus a distant node, zoom, edit its label, hide its layer, and verify that hidden content remains discoverable. |

Run `node studio/verify-components.cjs PORTABLE EVIDENCE` to save and reinsert a reusable component from the dock with fresh object identities and exact values.

Elapsed measurements include automation and event settling. They describe this workstation and these controlled fixtures. They provide no unaided completion-time or competitor performance comparison. Native PowerPoint structure can be checked without opening Office. Office UI editing requires separate qualification.
