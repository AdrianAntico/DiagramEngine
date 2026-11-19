# Apply a visual design system

Use `DesignParams()` and `Restyle()` to apply one visual system to an existing native diagram. A design combines the same typed theme and style records that the editor and exports already consume.

| Design field | Where it applies |
| --- | --- |
| `theme` | The document's `ThemeParams`, including background, inherited colors and font. |
| `node_style` | Plain shapes other than groups and notes. |
| `group_style` | Group containers and their labels. |
| `note_style` | Note nodes. |
| `technical_style` | Nodes with declared technical or BPMN content. |
| `edge_style` | Connectors and their caption styling. |
| `section_style` and `reference_style` | Section cards and cross-page references in a composed publication. |
| `typography` | A shared font scale, family choices, and weights across headings, labels and annotations. |
| `spacing` | Native distance settings used when explicitly arranging and editing. |

Each supplied role replaces its complete native style record. Omit a role to keep its stored styles. Objects may still pick up a new background color or font through inherited theme values. Use `preserve_nodes` and `preserve_edges` to keep explicit design exceptions. Preserve numeric `1` with `[1]` in Python or `list(1)` in R. The string identity `"1"` is a different target. Unknown and repeated identities refuse before a result is returned.

## Reuse across diagrams

Construct a design once and pass it to `Restyle` for multiple native diagrams. A design can use an existing `ThemeParams` mode, explicit brand colors or a report's supplied font. Existing native node and edge records expose gradients, dash patterns, opacity, color and other visual effects subject to each export format's fidelity. An omitted value inside a supplied style record uses that constructor's default. Use a complete record when an exception must retain particular properties.

```python
from diagramengine import DesignParams, Edge, EdgeStyleParams, Diagram, Node, NodeStyleParams, Restyle, ThemeParams

source = Diagram([Node(1, "Archive"), Node("1", "Review")], [Edge("handoff", 1, "1")])
system = DesignParams(
    theme=ThemeParams(mode="executive", font_family="Arial"),
    node_style=NodeStyleParams(fill="#FFFFFF", fill_end="#DBE8F6", color="#18354B", shadow=False),
    edge_style=EdgeStyleParams(color="#315879", width=2.4),
)
result = Restyle(source, system, preserve_nodes=[1])
```

```r
library(DiagramEngine)

source <- Diagram(list(Node(1, "Archive"), Node("1", "Review")), list(Edge("handoff", 1, "1")))
system <- DesignParams(
  theme = ThemeParams(mode = "executive", font_family = "Arial"),
  node_style = NodeStyleParams(fill = "#FFFFFF", fill_end = "#DBE8F6", color = "#18354B", shadow = FALSE),
  edge_style = EdgeStyleParams(color = "#315879", width = 2.4)
)
result <- Restyle(source, system, preserve_nodes = list(1))
```

The returned diagram keeps its typed identities, labels and compartments, ports, parent hierarchy, authored coordinates, connection waypoints, and metadata. The same design applies to every page of a `DiagramDocument`. Apply `Restyle` to an individual page when it needs local exceptions, then return it to the document using the existing page workflow. Apply designs to native diagrams separately when publishing an analytical composition.

## Create a typographic hierarchy

Set `body_size` to the default label size. `TypographyParams` multiplies it by `scale` for technical nodes and nested groups, and by `scale²` for root group and publication-section headings. Notes, cross-page references, and connector captions use `body_size / scale`. Choose a scale from 1 to 2, with derived sizes within native node and connector bounds. Optional heading and annotation families fall back to the supplied body family. Omit the family choices to retain each native style's existing font. Connector captions retain their ordinary renderer weight.

Typography applies after the theme and role styles, keeping their colors, gradients, strokes and effects. Use a native identity exception when an object's existing label treatment matters. Indexed publication appendices keep their original diagram by default.

```python
from diagramengine import DesignParams, DesignSpacingParams, Restyle, TypographyParams

review = Restyle(result, DesignParams(
    typography=TypographyParams(
        body_size=16, scale=1.24, font_family="Arial", heading_family="Georgia",
    ),
    spacing=DesignSpacingParams(gap=34, rank_gap=68, padding=24, header=50),
), preserve_nodes=[1])
```

```r
review <- Restyle(result, DesignParams(
  typography = TypographyParams(
    body_size = 16, scale = 1.24, font_family = "Arial", heading_family = "Georgia"
  ),
  spacing = DesignSpacingParams(gap = 34, rank_gap = 68, padding = 24, header = 50)
), preserve_nodes = list(1))
```

Restyling keeps authored positions, routes, and frame sizes. The supplied spacing values become ordinary native layout settings. Use the existing label-fit or arrangement operations explicitly when a larger label needs room. Preview target shapes and installed fonts before publication. [Python example](../examples/typography-system.py) · [R example](../examples/typography-system.R)

## Preview and publish

Open an exported reader or render the candidate in a separate host mount for review. A trusted host can apply the reviewed result to an existing editor using the native revision guard. Capture the revision when reading the original diagram, then supply the candidate's theme, layout settings, and complete node and edge arrays to `component.Update(patch, revision)`. Apply changes in one editor transaction, using the existing Undo and Redo.

The bilingual coastal observation example runs two complete systems over the same native graph. It retains a warm sensor encoding while changing group hierarchy, technical panels, node gradients, captions and connector treatments. Both versions export native JSON, editable PowerPoint and an interactive HTML reader. [Python example](../examples/design-system.py) · [R example](../examples/design-system.R) · [Editable PowerPoint fidelity](POWERPOINT.md)
