# Closed ovals in offline reconstruction

The offline reader preserves an axis-aligned oval as a native editable ellipse
when a closed field matches its contour in both directions. Matching the visible
outline does not infer a workflow role. A straight arrow touching a cardinal
point can become a native connection without changing the existing direction
requirements. Off-center, incomplete, curved, and ambiguous contacts require
review. Rotated ovals, capsules, and open outlines are outside this rule.

## Evidence

[Incident triage](../../tests/fixtures/graphviz-incident-ovals.dot) is a
mixed flowchart rendered by local Graphviz 16.1.0 `neato`. The previous raster
reader found 4 of 7 exact labels and 1 of 5 directed links. The closed-oval
reader found all 7 labels, including the 3 native ellipses, and 2 of 5 directed
links. It recovered the exact right-to-left attachment from **Page primary**
to **Case assigned**. The other 3 visible arrows did not meet the continuous
cardinal-contact rule. The headless audit stroke did not become a relationship.

[Audit publication](../../tests/fixtures/graphviz-audit-ovals.dot) is a separate
top-to-bottom Graphviz `dot` flowchart. The reader recovered both ovals and all
3 labels. It withheld both visibly separated arrows. A controlled pixel test
separately verifies vertical cardinal attachment when the ink is continuous.
These workloads qualify basic outline recovery. Both require operator review
for links interrupted at their tips or tails.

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
