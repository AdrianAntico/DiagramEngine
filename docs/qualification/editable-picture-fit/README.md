# Image proportions in editable PowerPoint diagrams

The square image nodes below contain the same calibration disc drawn on either a landscape PNG or a portrait JPEG. From left to right the examples show PNG contain, PNG cover, JPEG contain and JPEG cover. Every panel has an editable native picture and a full-size backing node.

| Earlier PowerPoint export | PowerPoint with native image fit |
| --- | --- |
| ![Four calibration discs are stretched into ellipses](before.png) | ![All four discs retain their round proportions](after.png) |

At the slide's authored 630 × 180 pixel size, the earlier PNG discs measured 30 × 58 pixels and the JPEG discs 58 × 29. On both installed R and Python, PowerPoint 16.0 rendered contain at 30 × 30 and 30 × 29 and cover at 58 × 58 for both files. The native raster retains the original pixel data. Contain centers the full picture in its backing node. Cover uses a centered crop that remains adjustable in PowerPoint.

PowerPoint changed one picture's native crop and alternative text, saved a copy, closed it and reopened it. Both edits survived in the R and Python decks. Each reopened picture retained its exact source bytes. The connector still attached to the nodes' native shapes at the same sites. The original archived diagram also survived. Office edits remain in the presentation. Metadata-based pixel orientation, including camera EXIF rotation, was outside this test.

[Baseline presentation](before.pptx) · [Editable result](after.pptx) · [Source identities, hashes and measurements](measurements.json)

To reproduce from the repository root with installed packages, an available PowerPoint automation session, Pillow and pywin32:

```powershell
New-Item -ItemType Directory picture-run
$env:PYTHONPATH = (Resolve-Path tests).Path
python -c "from test_pptx_picture_fit import picture_document; from diagramengine import Export; Export(picture_document(),'picture-run/python.pptx')"
Rscript --vanilla tests/pptx_picture_fit.R picture-run/r.pptx
python tools/verify_office_picture_fit.py picture-run/results docs/qualification/editable-picture-fit/before.pptx picture-run/python.pptx picture-run/r.pptx
```
