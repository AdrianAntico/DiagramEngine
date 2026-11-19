# Editable flowchart stencil ports

An installed R 4.5.2 package and an installed Python 3.12 wheel exported the same 17 nodes and 12 connectors from the prepared native fixture. Input / output, preparation, off-page, manual input and manual operation shapes all had their own fractional attachment sites on the corresponding silhouette. The two exporters produced identical canonicalized slide XML and identical embedded native payloads. The payload retained signed zero and the next binary64 value above one. The standard input / output control retained its Office preset and its midpoint attachment.

The focused installed Python suite passed 23 tests and 14 subtests. Installed R rectangle and perpendicular connector probes passed. The stencil resource matched the bytes in both installed packages. Run the [public API fixture and structural checks](../../tests/test_pptx_stencil_ports.py) with the tested Python installation.

## Hidden Office render and edit

The same three-node Preparation diagram was exported using the authenticated previous writer and both new installed exporters. Its two specified offsets were 20% and 80% along its right side. A hidden PowerPoint 16 process rendered each deck at 580 by 186 pixels with no presentation windows. The candidate connectors were sampled six pixels to the right of their sloping attachment contour. The baseline was sampled six pixels to the right of its shared midpoint.

| Export | Native sites on preparation shape | Upper and lower stroke rows before edit | Stroke rows after native edit and reopen |
| --- | ---: | --- | --- |
| Previous Python writer | 4 | 90.5 and 94 | Baseline captured before edit |
| Candidate Python writer | 7 | 55 and 131 | Within 3 px of both resized target sites |
| Candidate R writer | 7 | 55 and 131 | Within 3 px of both resized target sites |

PowerPoint moved and resized the preparation shape, changed its editable label, reconnected each connector to its published site, saved, and reopened the deck. Both candidate decks retained the separate attachments, editable text and exact original payload. The browser and Office routing models can place bends differently. Unsupported stencil families continue to use their available preset sites.

An editable geometry carries both the path and its connection-site list. [DrawingML custom geometry](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.customgeometry?view=openxml-3.0.1)
