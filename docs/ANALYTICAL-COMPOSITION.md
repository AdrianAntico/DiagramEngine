# Analytical composition

Use the same constructors in [R](../examples/analytical-board.R) and [Python](../examples/analytical-board.py). Each package creates and exports its own artifact. DiagramEngine anchors those artifacts to diagram nodes and coordinates explicit relationships.

| Operation | Use |
| --- | --- |
| `ComponentParams(id, node, kind, source, title, ...)` | Attach trusted owner HTML to an existing diagram node. `kind` selects PlotEngine, TableEngine, or TextEngine. |
| `SelectionBinding(key, node)` | Bind an explicit text key to a typed node ID. The integer `1` and string `"1"` identify different nodes. |
| `CompositionParams(min_width, initial_selection)` | Set the width at which the host can anchor panels and optionally restore a declared selection. |
| `Composition(diagram, components, bindings, CompositionParams)` | Build a validated single-page manifest. |
| `UpdateComponent(composition, id, source, title, height)` | Return a new manifest with one panel changed. |
| `Discover("ComponentParams")` | Inspect the installed public signature. |

Run either example into a new directory and serve it from a local HTTP origin.

```sh
python examples/analytical-board.py path/to/board
Rscript examples/analytical-board.R path/to/another-board
python -m http.server --bind 127.0.0.1 --directory path/to/board
```

Add `--reopen` to reopen the saved composition and restore missing owner artifacts from their native archives. The browser expects the HTML and its owner assets next to the board. For R PlotEngine, this includes its companion directory. `--filter` on initial creation enables table filtering for the example.

## Browser behavior

Panels align to visible node bounds when there is enough room and stack when bounds cannot accommodate them. Resizing moves the original iframes. Linked-item buttons support keyboard selection at every width, including when the chart marks are difficult to reach. A source replacement navigates only the targeted iframe. The diagram, other charts, other tables, and their browser state remain mounted.

Plot links use names from one explicitly configured native ECharts series. Table links use the display text of one explicitly configured text column. Use distinct keys for one-to-one selection. Tables with duplicate keys select the first matching row when the selection originates elsewhere. Text components display owner-produced content and do not emit selections. DiagramEngine never infers a binding from chart position or row number. `filter_on_selection` reserves the linked table column's filter while selected and restores its prior value when cleared, preserving filters on other columns. Use a TableEngine artifact with filtering enabled for that operation.

The mounted root exposes `diagramComposition.Inspect()`, `Select(key)`, `UpdateComponent(id, changes)`, `Save()`, and `Destroy()`. Pass `null` to clear. `Save()` returns a data-only value that the host can persist with DiagramEngine `Save` after validation. It captures the current binding key and panel references. Native chart edits and table view state remain owner-managed. A panel marked ready has mounted its adapter and is available for interaction. Readiness is independent of compositor completion.

## Trust and export

The manifest carries no executable code and does not accept URLs, absolute paths, navigation fragments, or inline HTML. The HTML exports are trusted application content with full same-origin browser access. Serve them from a controlled origin and keep untrusted files out of that origin. The manifest is neither a sandbox nor a sanitizer. The owner export determines editing permissions.

`Export` supports a composition as JSON or HTML. Keep the relative artifact paths and assets intact. DiagramEngine does not copy external artifact files or turn charts and tables into pictures. For native editable PowerPoint, export the contained diagram separately. Interactive analytical panels and their owner state are outside that export. ReportIntelligence would need a trusted component or frame policy that preserves a companion directory, isolates it from data-only report input, and selects explicit static representations for non-HTML publication. This guide specifies the DiagramEngine side of that interface.


## Publication and editable slides

After running the board example, run the [Python publication example](../examples/analytical-publication.py)
or the [R publication example](../examples/analytical-publication.R) with the same directory.
Python PowerPoint export uses the optional `diagramengine[slides]` extra. The R publication
and slide functions use the existing installed Python bridge. Set `DIAGRAMENGINE_PYTHON`
to the interpreter with DiagramEngine and its slide dependencies.

`PreparePublication(composition, directory, files, evidence)` creates
`composition-reader.html` and `composition-native.json` beside the owner files and returns
a versioned data-only handoff. Include all supporting owner assets in `files`.
The handoff gives each artifact's relative path, byte length, and SHA-256. Optional evidence
references map component IDs to supplied evidence IDs. The publication host resolves those IDs
against its existing evidence registry and chooses which references may be published.
The handoff does not admit or manufacture evidence.

A ReportIntelligence host would need to verify the allowlist and hashes, stage only those files,
and serve the reader on an application origin separate from the report. The board and its trusted
child artifacts must share that application origin. The report can link to the reader or mount it
through an explicit trusted frame policy. Apply the report's access rules to the reader and every
child artifact, and preserve their relative paths. Keep the handoff out of the data-only report
body. Reader mode controls DiagramEngine's author UI. The owner exports still control their
own editing permissions. Current ReportIntelligence integration is a handoff, without a report-side mount.

`ExportCompositionSlides(composition, path, representations)` writes the diagram as an
editable first slide, followed by one native slide per component in manifest order. Supply one
explicit representation per component.

| Constructor | Native object and scope |
| --- | --- |
| `ChartSlideParams(..., series=[ChartSeries(...)])` | Clustered columns or a line chart with categories, series, optional axis titles, and an embedded editable workbook. |
| `TableSlideParams(..., columns=..., rows=...)` | An editable table of supplied display strings. Pass the full exact spelling for large integers, signed zero, or high-precision values. |
| `TextSlideParams(..., paragraphs=...)` | Editable text with a common font size and optional bold first paragraph. |

The PowerPoint inputs are explicit presentation values. The exporter does not scrape HTML,
recalculate observations, infer series from their appearance, or silently substitute a picture.
PowerPoint uses Office formatting and numeric behavior. Keep exact source data in the original
owner archives. The composition sidecar preserves the manifest. Native charts, tables, and text
stay editable. Browser selection and filtering stay with the reader, and PowerPoint edits do
not sync back to the original owners. The desktop
PowerPoint check selected the chart and opened Edit Data, then typed the new value
into the Excel chart-data window. Both R and Python exports kept the updated plot,
embedded workbook cell, and workbook-series formula after save and reopen. Assigning
the Excel cell value through COM alone left the plot cache stale on this workstation,
including for a chart created in PowerPoint. The acceptance launcher uses the
interactive edit path and never assigns values directly to a chart series.

Run the check on Windows with desktop PowerPoint, Excel, and pywin32. The launcher
opens a copy and briefly takes focus to edit the known chart-data window. Use a new
output directory for each deck.

```powershell
py -3.12 tools/verify_analytical_powerpoint.py path/to/analytical.pptx path/to/office-evidence
```
