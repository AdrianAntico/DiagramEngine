# Editable PowerPoint routing

PowerPoint 16.0 rendered the same two four-leg review routes from the [baseline deck](before.pptx) and [candidate deck](after.pptx). Three probes per leg sampled the authored stroke color. The baseline hit 1 of 24 probes. The independently installed R and Python exporters each hit 24 of 24. Both candidate arrowheads also passed two color probes at the target. R and Python produced byte-identical 880 × 405 PNGs. The samples measure these particular routes. They do not establish general obstacle avoidance.

| Baseline | Candidate |
| --- | --- |
| ![PowerPoint replaces the authored elbow routes with diagonals](before.png) | ![Both attached native elbow connectors follow their authored routes](after.png) |

The candidate deck contains a native group, four labeled nodes, and two editable connectors. In each language's exported deck, hidden PowerPoint changed a node's text, position, fill and font weight, moved the group, and reconnected one endpoint. The saved edits, connector attachments, connection sites, and embedded original document survived close/reopen and another PowerPoint process. These were native automation edits. The round trip covers persistence in PowerPoint. DiagramEngine's embedded source represents the original authored document.

The [measurements](measurements.json) identify the source, artifact hashes, individual probes, and edit receipts. The archived baseline writer reproduced every OOXML package part in the before deck. The candidate wheel, Python installation, and working source contained identical writer bytes. The installed R 4.5.2 namespace matched all five functions' source bodies and formals.

## Reproduce

Use an installed DiagramEngine package in each language. Run the following commands from the repository root with an empty working output directory. The Office checks require desktop PowerPoint, pywin32 and Pillow. The drivers refuse to start when another PowerPoint process is running.

```powershell
New-Item -ItemType Directory office-run
$env:PYTHONPATH = (Resolve-Path tests).Path
python -c "from test_pptx_perpendicular_ports import review_diagram; from diagramengine import Export; Export(review_diagram(), 'office-run/python.pptx')"
Rscript --vanilla tests/pptx_perpendicular_ports.R office-run
python tools/verify_office_perpendicular_routes.py office-run/renders docs/qualification/gpt62-challenge/office/before.pptx office-run/python.pptx office-run/r-elbows-4.pptx
python tools/verify_office_editing.py office-run/edits office-run/python.pptx office-run/r-elbows-4.pptx
python tools/verify_office_reopen.py office-run/edits office-run/fresh-process
```
