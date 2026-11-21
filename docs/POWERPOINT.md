# Editable PowerPoint export contract

Publication framing follows occupied content rather than the diagram's distance from coordinate zero. R/Python slide placement is normalized while native companion coordinates stay exact. Small diagrams retain the native one-inch slide minimum, and the 56-inch extent limit remains enforced. [Translation, precision and actual Office evidence](qualification/CORE-QUALITY.md#translation-independent-native-publications).

Studio offers **Overview and group details** for two to eight declared top-level groups, **Overview and workflow details** for two to eight disconnected workflows, and **Overview and section details** for a single connected ungrouped diagram within the documented size range. The derived document contains an overview, detail pages and an exact source appendix. All declared layers must be visible. Its `.diagram.json` companion preserves the entire native document, while `.slides.json` maps the native objects and `.html` provides a reader. The Studio project remains the original diagram. See the [publication workflow](../studio/README.md#publish-grouped-diagrams).

Derived views retain source themes and explicit relationship identities. Their simplified overview and translated detail coordinates are presentation views. The appendix preserves the original coordinates and supplied values. Choose a new basename for the output set. Studio publishes the deck last and refuses existing output paths. Publication spans separate files; a process crash can leave orphan companions.

`Export(document, "diagram.pptx")` in R and Python converts the validated canonical document into one slide of native Office Open XML objects. It does not rasterize the diagram. Python uses standard-library `zipfile`; R requires optional `zip`. Export does not need Office, Node or an online service. All changes remain within DiagramEngine.

| Canonical field | Editable PowerPoint representation |
|---|---|
| rectangle, roundrect, ellipse, diamond, note | Native preset shape with editable text and DrawingML style |
| group and nested parents | Native nested group with an editable background/header shape; authored relative coordinates retained |
| label, font family/size/color | Native text paragraphs with explicit line breaks; font weights mapped to normal/bold |
| BPMN event and gateway label bounds | Separate editable text boxes at supplied node-relative positions. Timer labels without bounds use the browser's below-event anchor. Gateway marks stay inside their shapes. Label bounds participate in slide framing. |
| fill, border, dash, opacity, shadow | Native fill/line/alpha and outer-shadow properties |
| manual x/y/width/height | 9,525 EMU per diagram pixel (96 dpi), with a 30-pixel canvas margin around nodes and caption text boxes; no automatic relayout |
| curve, straight, orthogonal | Editable native curved/bent/straight connectors, preserving declared direction and supported arrowhead kind (size mapped to native small/medium/large) |
| authored orthogonal paths | Two to five alternating horizontal/vertical legs can export as one attached elbow connector. Six to 24 eligible legs can export as a chain of editable, attached straight connectors. The first and last legs must align with the ports. Unrepresentable paths keep their exact waypoints in the native companion. |
| supplied ports | [Rectangles, ellipses, database cylinders, polygons and five flowchart stencils](#flowchart-stencil-connection-sites) expose authored off-center ports as native connection sites. Other shapes use their supported native sites. Port glyphs and labels remain in the original document. |
| node/edge identity | Stable typed names (`DE node n:1` versus `DE node s:1`) and a complete object-ID map, including edge-label text boxes |
| inline PNG/JPEG | Editable pictures with the original raster bytes. Contain centers the full image with its aspect ratio. Cover centers an editable crop at the node bounds. Attached connectors use the full-sized backing shape in either mode. |
| scientific/numeric metadata | Exact original canonical document embedded in `customXml/item1.xml` with the shape mapping |

Use [the Python example](../examples/powerpoint.py) or [the equivalent R example](../examples/powerpoint.R). Both construct their own complete fixture. [Python artifact](examples/editable-architecture-python.pptx), [R artifact](examples/editable-architecture-r.pptx), [actual PowerPoint render](history/3.0/images/powerpoint-native.png).

## Links between publication slides

A valid hierarchical publication index gives linked native shapes and page controls internal PowerPoint slide destinations. Activate the underlined shape or control in Slide Show. The linked diagram shapes and the page controls remain editable objects. The hyperlink opens the destination slide, and its connectors keep their native endpoint attachments. The exact source appendix retains its native diagram records. [Document printing and navigation](DOCUMENTS.md)

Multi-scale publication reserves DrawingML text space for generated technical views where it fits the native card dimension limit. Export the standalone view to produce one editable slide. Exporting a complete book still requires its original appendix to fit the native Office bounds. An exact authored card with insufficient space for its text leads to an explicit refusal. [Technical publication verification](qualification/PUBLICATION-DENSITY.md)

## Fidelity and editing boundaries

An eligible long route uses a solid, fully opaque orthogonal stroke without gradient, glow, or halo. Each leg is a standard PowerPoint connector. The two ends attach to their original node sites, and consecutive legs share transparent joints. In PowerPoint's Selection Pane, find the joints by their `DE route joint` names to move bends, or select a leg to edit its formatting. Moving a terminal node moves the adjacent leg. The editable caption starts at the route's length midpoint plus its authored offset. The companion still records one logical edge. Its object map uses `edge-part` and `edge-joint` for the additional PowerPoint objects. Routes outside these bounds, including dashed long routes, keep their exact pins in the companion while Office shows a simpler native route. [Microsoft's connector geometry notes](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oi29500/1bfa7d2d-ed08-48e8-a2f0-23c93755d1da)

Every exported node, text box, group and connector remains individually editable. The exporter does not create SmartArt or a second graph model. Native endpoint references connect shapes across container boundaries. Actual Office opening/saving retained both nested groups and attached connectors. Default ports use native shape connection sites. Supported off-center sites move and resize with the editable shape. Polygon sites follow the outermost contour along the requested side at the authored offset. If that scan line misses the polygon, the site falls back to the corresponding box boundary, matching the browser. DrawingML positions are quantized to 1/100,000 of the shape dimensions. Other shape geometries may snap custom offsets to native midpoint sites during Office edits. Native connector routing can cross authored shapes; it is an approximation of browser routing, not collision avoidance. Edge labels are separate editable text boxes and do not automatically follow moved connectors.

Multiline labels are plain editable text. If the standard estimate exceeds a technical card's height, the exporter checks explicit Arial rows against its conservative glyph widths and available space. Verified fits keep their authored font size and line breaks. Other unrepresentable cards still require a larger frame. HTML, mixed rich-text runs and automatic browser text wrapping are not imported. Office font availability, normal/bold mapping, corner radii, shadows and glyph metrics can differ. Existing diagram values, manual bounds and supplied metadata are not changed to accommodate those differences. Unsupported external/GIF/WebP images, invalid XML control text and canvases exceeding 56 inches refuse explicitly. Picture fitting uses the stored pixel dimensions. Orientation and pixel-aspect metadata, including camera EXIF rotation, are outside the verified fit contract.

An external BPMN label is an independent editable text box in its original container. Moving the container keeps both the shape and text together. A direct shape move in PowerPoint can require a corresponding move of the label. The native diagram companion retains the authored label offset and connector attachments.

The custom XML stores the **original source**, not a bidirectional PowerPoint synchronization model. PowerPoint edits do not update it or round-trip into DiagramEngine. Save the native JSON/code alongside the presentation; the existing code -> visual editor -> code workflow remains the lossless editing path. Older standalone exports used a package-root relationship that PowerPoint removed on SaveAs. Current standalone decks bind the archive through the presentation's custom data list. The Windows PowerPoint check retained the archive through a move, resize, text edit and restyle. Every standalone PPTX export also writes `<stem>.diagram.json`; preserve that native companion. It retains the exact original document independently of Office. It does not contain later manual PowerPoint edits.

## Verification

`tools/inspect_pptx.py` checks package relationships, native objects, unique object IDs, connector references and exact embedded source. `tools/verify_powerpoint.ps1 -base <fixture-directory>` opens the R/Python architecture exports in installed PowerPoint, renders them, edits native text/position/fill and saves copies. PowerPoint COM flattens nested `GroupItems` enumeration; nested groups are separately verified in the XML, including after Office saves.

[Current test, browser and performance evidence](qualification/POWERPOINT-PERFORMANCE.md). These checks establish native editability and bounded fidelity, not exact browser/Office pixel equivalence or lossless import of manual PowerPoint edits.


## Flowchart stencil connection sites

Input / output, preparation, off-page reference, manual input, and manual operation shapes export authored fractional ports as distinct native connection sites. The sites follow the polygon silhouette at the requested offset. Each shape uses editable DrawingML geometry and retains its text, fill and borders. A shape with midpoint ports uses its standard Office preset. Rectangles and user-defined polygons use the same site machinery.

Rounded rectangles with fractional ports use an editable custom shape. The four rounded arcs and text inset follow the standard preset's radius, scaled by the shorter side. Named sites use the diagram's rectangular side coordinates, so a port near a rounded corner can sit beyond the visible curve. The four midpoint sites remain available, and a rounded rectangle without fractional ports keeps its Office preset. [DrawingML arc reference](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.arcto)

Database cylinders with fractional ports use one editable shape with the browser's outline and cap rim. Each fractional port has its own native connection site and uses the same bounding-side coordinates as the diagram editor. Sites near the curved cap edges can sit slightly beyond the visible outline. A cylinder with only midpoint ports keeps the Office cylinder preset.

Ellipses with fractional ports use two editable native elliptical arcs and connection sites on the same contour as the diagram editor. An ellipse with only midpoint ports keeps the Office ellipse preset, whose four cardinal sites are interleaved with diagonal sites. Only the cardinal sites are used for those declared and implicit midpoint ports.

In the matched Preparation witness, two declared outputs shared one Office attachment with the previous exporter. The new R and Python decks rendered their connector strokes at the independently specified rows, 55 and 131 px. A native resize and text edit followed by SaveAs and reopen retained both attachments and the exact archived DiagramEngine payload.

[Installed qualification and reproduction](qualification/NATIVE-STENCIL-PORTS.md)

## 4.0 caption regression

Manually displaced captions now participate in slide bounds in both languages. Conservative text-box height reserves space for wrapping and explicit line breaks; native Office text remains editable. The canvas grows without changing authored node/group/caption coordinates. The 56-inch limit includes these captions. The editable caption text uses the diagram's resolved node background behind each run, with the authored opacity. The background follows the text while connector and shape geometry remain editable. [Current executable evidence and limitations](qualification/VISUAL-EXCELLENCE-4.md).

## 5.1 endpoint routing

Backward orthogonal connections with opposite horizontal or vertical ports use native five-segment connectors, including same-level endpoints. Detours clear the actual endpoint rectangles and remain included in slide bounds. Attachments, editable geometry and the exact canonical companion remain intact. The zero-cross-axis native export frame is at least0.25px to bound adjustment values. Arbitrary unrelated-node avoidance, custom routing shapes and exact browser/Office path identity are not promised.

An automatic orthogonal self-loop can use an exterior editable elbow on a rectangular card when its two native sites share one side and have room for an outward return. The outer rail and any editable caption contribute to the slide bounds. Other loop shapes, nearby sites, and manually pinned loops use the existing connector representation and retain their full native geometry in the companion. PowerPoint can change the elbow depth when the attached card moves.

For documents of up to 75 shapes and 150 connections, the exporter checks unpinned orthogonal connections between rectangular cards. This includes backward connections with opposite-facing ports and endpoints on different rows or columns. A bounded search considers routes with up to five legs when the usual native route crosses a card or the ports face different directions. It accounts for endpoint direction, card bounds and connector stroke width. The exported elbow is a single attached, editable connector. Captions follow the chosen route and keep their supplied offsets. Authored waypoints and clear offset elbows keep their existing geometry. The exporter uses the usual native preset when no alternate fits or the alternate would exceed the slide size limit. Office can reset the adjusted middle guide when a connected shape moves or an endpoint is reattached. In the Jinja dependency example, changing endpoint labels and reopening in PowerPoint preserved the guide and both attachments.

Long slash-delimited identifiers on plain rectangular cards can receive a native editable line break at a slash. The break requires room for two lines and is limited to common Office fonts. Authored multiline labels, identifiers that already fit, and the archived diagram keep their authored text.

After moving a connected shape in PowerPoint, inspect the connector again. PowerPoint can reset the elbow guide while keeping both attachments. Use the connector's middle adjustment handle to move the bend back to a clear channel. Automation can set the connector's first adjustment through the Office API after a move. Reusing the prior guide is appropriate when the along-route span is unchanged and the original channel is still clear. On two editable connectors in PowerPoint 16.0, the offset export cleared both obstructing cards. Moving the source reset one guide to the obstructed midpoint. Restoring its clear guide preserved the moved shape, edited text, connections, native site numbers, and original archive after a fresh-process reopen. [Microsoft connector adjustments](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.adjustments)

`AddToSlide` is a separate writer. It keeps this export's DrawingML for each shape, then places connectors and edge labels on the slide rather than inside the component group. That layout is contract `slides/1.1` and is described in [Slides](SLIDES.md). `Export(format="pptx")` does not use it.


## Verify Enterprise AI in desktop PowerPoint

Export the Enterprise AI example with R or Python, then run the following on Windows with desktop PowerPoint and pywin32 installed. Use a new output directory for each run.

```powershell
py -3.12 tools/verify_enterprise_powerpoint.py path/to/enterprise.pptx path/to/office-evidence
```

The launcher changes the training title and accuracy label, moves the registry group, reconnects an edge, and changes the governance fill. It captures the slide before editing and after reopening the saved presentation. The receipt verifies stable shape names, connector attachments, and the exact original diagram payload. Projected route strokes and clipped faces export as editable freeforms. PowerPoint can move or edit these objects but does not regenerate DiagramEngine projection, clipping, or lighting when you move an assembly.

## Hidden native Office edit and reopen check

`tools/verify_office_editing.py` exercises the installed Windows PowerPoint application through its native object model. Supply a new evidence directory and DiagramEngine slide-composition decks with groups, text and connectors.

```powershell
py -3.12 tools/verify_office_editing.py NEW_EVIDENCE FIRST.pptx SECOND.pptx
```

The verifier opens each presentation with `WithWindow=false`. It edits caption text, typography, fill and position, translates a native group, and reconnects a native connector to a different node. SaveAs and a fresh presentation Open verify all attachments and the asserted edits. The source hash and embedded original DiagramEngine payload are checked separately.

The tested PowerPoint 16.0 session retained these edits on the first slide of two source-specific decks with five and eleven connectors. Office can route a reattached connector through an unrelated label. The archived DiagramEngine payload continues to describe the original native model. Manual Office authoring and reverse reconstruction of Office edits require separate evidence. [Qualification scope](qualification/AUTHORING-OFFICE-CONTINUATION.md)

Add `--reroute` to ask PowerPoint to choose connection sites for the edited connector using its own shortest-path operation. The receipt verifies the resulting site numbers after SaveAs and reopen. Office's operation can cross unrelated shapes. [Microsoft RerouteConnections documentation](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.shape.rerouteconnections)

Run the fresh-process verifier after the editing tool has exited. It refuses to start while another PowerPoint process is running. It reads the existing receipt and original/exported decks, then writes its own receipt and actual Office renders to a new directory.

```powershell
py -3.12 tools/verify_office_reopen.py OFFICE_EVIDENCE FRESH_OFFICE_EVIDENCE
```

The tested fresh PowerPoint 16.0 instance preserves the changed text, bold, fill, caption position, group position, connector targets, connection sites and exact archival payload for both decks.
