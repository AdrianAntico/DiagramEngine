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

Panels align to visible node bounds when there is enough room and stack when bounds cannot accommodate them. Resizing moves the original iframes. The compact layout also provides keyboard-operable buttons for linked items. A source replacement navigates only the targeted iframe. The diagram, other charts, other tables, and their browser state remain mounted.

Plot links use names from one explicitly configured native ECharts series. Table links use the display text of one explicitly configured text column. Use distinct keys for one-to-one selection. Tables with duplicate keys select the first matching row when the selection originates elsewhere. Text components display owner-produced content and do not emit selections. DiagramEngine never infers a binding from chart position or row number. `filter_on_selection` reserves the linked table column's filter while selected and restores its prior value when cleared, preserving filters on other columns. Use a TableEngine artifact with filtering enabled for that operation.

The mounted root exposes `diagramComposition.Inspect()`, `Select(key)`, `UpdateComponent(id, changes)`, `Save()`, and `Destroy()`. Pass `null` to clear. `Save()` returns a data-only value that the host can persist with DiagramEngine `Save` after validation. It captures the current binding key and panel references. Native chart edits and table view state remain owner-managed. A panel marked ready has mounted its adapter and is available for interaction. Readiness is independent of compositor completion.

## Trust and export

The manifest carries no executable code and does not accept URLs, absolute paths, navigation fragments, or inline HTML. The HTML exports are trusted application content with full same-origin browser access. Serve them from a controlled origin and keep untrusted files out of that origin. The manifest is neither a sandbox nor a sanitizer. The owner export determines editing permissions.

`Export` supports a composition as JSON or HTML. Keep the relative artifact paths and assets intact. DiagramEngine does not copy external artifact files or turn charts and tables into pictures. For native editable PowerPoint, export the contained diagram separately. Interactive analytical panels and their owner state are outside that export. ReportIntelligence would need a trusted component or frame policy that preserves a companion directory, isolates it from data-only report input, and selects explicit static representations for non-HTML publication. This guide specifies the DiagramEngine side of that interface.
