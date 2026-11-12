# Custom polygon stencils

Search the editor palette for **Custom polygon**. Add it by clicking the palette button, pressing Enter from the search, or dragging it onto the canvas. Select it to change the label, fill, border, ports and **Polygon vertices** in NodeParams. Enter 3?64 coordinate pairs in the unit square, then choose **Apply properties**. The outline scales with the node. Ordinary Undo and Redo apply to the edit.

Open **Components** and choose **Insert component or SVG polygon** to bring in a plain SVG with one polygon. The importer extracts and normalizes its vertices. It accepts geometry only and refuses transforms, embedded styles, scripts and other SVG elements. Set the label, ports, fill and border in the editor. Save the selection as a named native component. Browse that component's local folder to search and reuse it. Each insertion creates independent editable objects and new identities.

In Python use `NodeParams(shape="polygon", vertices=[(0, 0.5), (0.2, 0), (0.8, 0), (1, 0.5), (0.8, 1), (0.2, 1)])`. In R pass the same coordinate pairs as `vertices = list(c(0, 0.5), c(0.2, 0), c(0.8, 0), c(1, 0.5), c(0.8, 1), c(0.2, 1))` to `NodeParams(shape = "polygon", ...)`. The native geometry also works through MCP's typed NodeParams.

Save/Open, reconstruction, SVG, browser print and editable PowerPoint preserve the polygon. PowerPoint uses a native freeform with four contour connection sites at the side midlines. The exact authored ports, vertices and metadata remain in the native archive. PNG and PDF are presentation output. The visual body of Mermaid, DOT and draw.io exports uses a basic shape for custom polygons; the native companion retains the outline.
