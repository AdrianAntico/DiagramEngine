# Closed ovals in offline reconstruction

The offline reader preserves an axis-aligned oval as a native editable ellipse
when a closed field matches its contour in both directions. Matching the visible
outline does not infer a workflow role. A straight arrow touching a cardinal
point can become a native connection without changing the existing direction
requirements. Off-center, incomplete, curved, and ambiguous contacts require
review. Rotated ovals, capsules, and open outlines are outside this rule.

## Evidence

[Incident triage](../../tests/fixtures/graphviz-incident-ovals.dot) is a
mixed flowchart rendered by local Graphviz 16.1.0 `neato`. The rectangle reader
found 4 of 7 exact labels and 1 of 5 directed links. The first closed-oval
reader found all 7 labels, including 3 editable ellipses, and 2 directed links.
[Audit publication](../../tests/fixtures/graphviz-audit-ovals.dot) was rendered
independently with Graphviz `dot`. The first oval reader found all 3 labels and
both ovals, with both arrow contacts withheld.

In both rasters, the missing arrows have a continuously painted shaft, a
tapered head, and one final painted pixel too faint for the binary ink mask.
That pixel fits an RGB blend of the shaft and the local backing. Its next pixel
is a unique receiving outline. Requiring that evidence recovers all 5 directed
Incident triage connections and both Audit publication connections. The
Incident triage audit stroke remains headless and produces no relationship.
Each faint contact has a review note. A true background gap, mismatched color,
interior break, headless line, competing receiver, or unresolved crossing is
still refused.

The [verifier](../../tools/verify_raster_ellipses.py) accepts the two Graphviz
SVGs or the original rasters and runs the installed package in hidden Chrome.
It checks native geometry, visible labels, retained label editing and Undo,
exact Python code reconstruction, and DrawingML oval presets and connector
attachments. DrawingML inspection establishes native objects and attachments
without claiming a manual PowerPoint editing session.

```powershell
node tools/evaluate_gpt62_challenge_graphviz.mjs tests/fixtures/graphviz-incident-ovals.dot INCIDENT.svg neato
node tools/evaluate_gpt62_challenge_graphviz.mjs tests/fixtures/graphviz-audit-ovals.dot AUDIT.svg dot
python tools/verify_raster_ellipses.py EVIDENCE INCIDENT.svg AUDIT.svg
```
