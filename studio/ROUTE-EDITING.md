# Refine a connector route

Right-click the visible connector and choose **Add waypoint here**. For orthogonal connections between distinct nodes, Studio chooses the leg you clicked, including any obstacle detours already drawn along it. The new point follows the diagram's grid snapping. A coarse grid can move the new point away from the visible line.

Use **Shift+F10** with the connector focused, then choose **Add waypoint**, to insert a point at the midpoint of the longest segment. The Properties panel offers the same command. Move a numbered handle by dragging it or using the arrow keys. To start over, choose **Clear waypoints** in the connector menu or its Properties panel. Undo restores the full set of authored points.

To enter a fractional location, open **Exact coordinates** under Connector waypoints in Properties. Edit X and Y in diagram units and choose **Apply properties**. The values are saved as entered within native numeric precision. Dragging and arrow-key moves still follow the grid. An empty or nonfinite value refuses the edit with the waypoint number and axis.

The inspector and creation dialog show the full selected port's label, ID, side, direction, declared value type, and capacity beneath the native selector. For connected-shape creation, open **Output port details** in the toolbar. The canvas shows short inline port names and keeps long descriptions available through the port handle and in Properties.

Select one or more connections and open **Quick styles** to set their line appearance together. Theme line, Emphasis, Secondary, and Reference apply color, width, and pattern in one undoable edit. The preview uses the current theme. Connector geometry, arrowheads, and labels keep their authored values.

Waypoint operations keep the routing mode, labels, attachment ports and identities. Clearing points lets the selected routing mode compute the path again. Curve and self-loop insertion continue to use anchor segments. If those anchors coincide and offer no distinct segment, the keyboard command refuses.

## Run the release-evidence example

```powershell
python examples/evidence-publication.py C:/path/to/evidence
node studio/verify-route-editing.cjs C:/path/to/portable C:/path/to/evidence C:/path/to/evidence/release-evidence.json
```

The installed Python API creates the 19-object process diagram with a typed review link, an audit row, and a revision branch. Open its reader-capable HTML to inspect the supplied result. The Studio driver loads the same native data and verifies pointer insertion, keyboard insertion and reset, undo/redo, save/reopen, and SVG output. Set `DIAGRAMENGINE_PLAYWRIGHT` to an installed Playwright module. The driver uses one hidden Studio window at a time. An optional final argument `baseline` runs the matching click against commit `ee3a0188` and requires the original misordering to reproduce.

For a second native example, run [measurement record and provenance](../examples/measurement-provenance.py). It creates two color-coded groups linked by typed attachments and writes a standalone reader plus reproducible R source.

PowerPoint retains editable shapes and attached native connectors. Its connector engine can approximate the browser's path. Keep the native diagram or reproducible source for exact authored waypoint data.
