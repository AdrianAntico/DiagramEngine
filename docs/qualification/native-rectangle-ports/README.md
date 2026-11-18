# Named ports survive native PowerPoint editing

This controller has two right-side outputs at 20% and 80% of its height. Both presentations initially draw the wires at the intended coordinates. Their behavior diverges when the receiving engineer edits the PowerPoint shape.

The same PowerPoint 16.0 operation moved the controller down by 6 points, enlarged its height by 12 points, revised its text, and reconnected both wires to their saved native sites. The screenshots show the slide after saving, closing and reopening.

| Baseline | Editable fractional sites |
| --- | --- |
| ![Reopened controller with both lines attached at its midpoint](before-edit-reopen.png) | ![Reopened controller with two independent output sites](after-edit-reopen.png) |

At native slide dimensions, the resized outputs belong at y = 81 and 211 pixels. Three pixels beyond the right edge, the earlier export painted the two wires at 143 and 146.5. Both installed R and Python exports painted them at 81 and 210. The independent native connection sites, edited text and embedded original source all survived. Both candidate languages produced identical reopened rasters.

The editable rectangle supplies the four ordinary side midpoints plus one connection site for each supplied off-center port. A third, unused port is available for native reconnection. Rectangles without off-center ports retain their preset geometry. Curved and irregular shape presets continue to have their existing native site limitations. The Deck stores these fractional sites to 1/100,000 of the dimension. The native DiagramEngine document preserves the supplied numeric values.

[Baseline deck](before.pptx) · [Candidate deck](after.pptx) · [Source identities and measurements](measurements.json)

The decks contain the initial export so the native edit can be repeated. From the repository root with installed R/Python packages, Pillow, pywin32 and an idle PowerPoint installation:

```powershell
New-Item -ItemType Directory port-run
$env:PYTHONPATH = (Resolve-Path tests).Path
python -c "from test_pptx_rectangle_ports import controller; from diagramengine import Export; Export(controller(),'port-run/python.pptx')"
Rscript --vanilla tests/pptx_rectangle_ports.R port-run/r.pptx
python tools/verify_office_rectangle_ports.py port-run/results docs/qualification/native-rectangle-ports/before.pptx port-run/python.pptx port-run/r.pptx
```
