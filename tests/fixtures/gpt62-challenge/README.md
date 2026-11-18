# Professional diagram challenge fixtures

These three synthetic tasks were authored for the held-out comparison. Each group, label and directed relationship was fixed before the candidate render was inspected. The tasks cover a laboratory release with a nested quality team, a shipment dispute crossing two departments, and a dispatch graph with a deferred branch. They contain 25 leaf nodes, four groups and 31 connections in total. They are illustrative workflows.

The frozen input is [heldout.json](heldout.json), SHA-256 `a83efdf0657780ea77fe97a3ea8667db69989dede5e786cab7c61c302202b002`.

## Reproduce the comparison

Install the DiagramEngine Python build under test. Install the repository's locked Node development dependencies, Python Playwright, and Google Chrome. Invoke the runner once per candidate, passing a new external output directory. Supply both optional R arguments to execute generated R against an installed DiagramEngine R package.

```sh
python tools/evaluate_gpt62_challenge.py PATH_TO_NEW_OUTPUT
python tools/evaluate_gpt62_challenge.py PATH_TO_SECOND_OUTPUT --rscript PATH_TO_RSCRIPT --rlib PATH_TO_INSTALLED_R_LIBRARY
```

The Python public API authors, saves and opens each graph. The browser uses the installed application runtime, executes the ordinary Arrange operation, and checks that Undo restores the input. It opens Studio's publication preview from the editor and explicitly enables content reflow. The runner keeps native font sizes, saves an SVG of each result, and captures it in headless Chrome at 1080 × 608. A refused publication proposal is recorded. Generated Python and optional R reconstruct the arranged diagram in separate processes.

The comparison uses the locally installed Graphviz `dot` engine through `@viz-js/viz`. The DOT inputs preserve leaf sizes, containment, labels, and ordered directed edges. Graphviz receives orthogonal routing and external edge labels (`xlabel`). Each engine chooses its own placement, spacing and caption locations. Graphviz receives the same input drawing units in points that DiagramEngine receives in native units. All scores are taken after each result is fitted into the same viewport. External labels, margins, typography and the choice of automatic layout can affect the outcome.

## Interpret the measurements

- **Crossing pairs** count two distinct nonincident connections whose straight route spans intersect transversely in their interiors. Collinear overlaps, shared endpoint routes and touches at span ends are excluded. Graphviz's collinear monotone cubic segments are evaluated as exact straight spans. The runner refuses unsupported SVG path geometry.
- **Node intrusions** count connection / unrelated-leaf pairs where a connector enters the rendered rectangular leaf bounds inset by 0.5 CSS px. Groups and arrowhead outlines are excluded.
- **Caption overlaps** compare rendered text boxes for two edge captions. **Caption / node overlaps** compare a caption text box to a leaf shape's bounds. A box intersection must exceed 0.25 CSS px in both dimensions. These measurements detect geometric contact and cannot determine whether a glyph is obscured.
- **Minimum fitted font** is the smallest rendered SVG text font size scaled by its screen transform. Shape counts, relationship counts, and all expected labels are checked separately.
- **Outputs** include native diagram JSON, DOT, generated R/Python, per-engine SVG and full-size Chrome PNG, and `results.json` with raw pair identities and source hashes. Ordinal task completion, manual authoring speed and end-user preference require separate evidence.

Use the same case file, driver, browser, library configurations and frame for each model candidate. Inspect the exported artifacts alongside the metrics.
