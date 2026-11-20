# Publish a technical system at multiple levels

`ComposePublication()` turns a native diagram into an editable document with a linked overview, subsystem and component views, relationship sheets, and the unchanged original graph. Use the same native book for the interactive reader, editable PowerPoint, vector PDF, and SVG.

```python
from diagramengine import ComposePublication, Export, Open, PublicationParams, Save

source = Open("system.diagram.json")
book = ComposePublication(source, PublicationParams(width=1440, height=900))
Save(book, "system-publication.diagram.json")
Export(book, "system-publication.html", mode="reader")
Export(book, "system-publication.pptx")
```

```r
library(DiagramEngine)

source <- Open("system.diagram.json")
book <- ComposePublication(source, PublicationParams(width = 1440L, height = 900L))
Save(book, "system-publication.diagram.json")
Export(book, "system-publication.html", mode = "reader")
Export(book, "system-publication.pptx")
```

Open the HTML reader to select an overview card, follow its link and return to the parent. Search the publication for an original label or typed ID. Selecting a component exposes its declared relationships, including the original source, target and named ports. **Original graph** opens the editable source appendix. **Print document** produces a linked vector PDF in browsers that honor named print pages and internal destinations. **Download page SVG** exports the displayed page. The published geometry is editable in the native document and PowerPoint.

A generated overview with the default camera fits when the reader opens. An authored initial camera remains available. On narrow hosts, **Export and print** groups the document controls. Opening a search result focuses the diagram and brings the selected component or connector caption into the browser viewport. The adjacent disclosure still offers related objects. If a width change requires the reader to refit the linked view, it also keeps the selection in sight while navigation or canvas focus remains active. These reader interactions leave the saved page geometry and camera intact.

## How composition works

Authored groups determine the primary boundaries. When a view has too much projected shape and connector load, the planner compares spatial and connectivity orders and picks a cut based on estimated label space and the relationships that would cross it. View layout compares grid and ranked candidates using fitted text, connector crossings and obstacles, and page usage. Caption assistance applies when it can retain fitted text. The visual model uses the supplied relationship directions. It draws no inferred precedence or causality.

Each original component has a native typed view location. Each original relationship has one native editable home in the derived document. A relationship page may show the same endpoint as its component view. Roll-up connectors are generated summaries with exact original relationship IDs behind them. The original appendix preserves all native values, groups, author positions and routes. Derived pages can reposition shapes and route connectors. `minimum_label` is a planning target, and the exact appendix can remain dense. Use the label and route evidence to decide when further division is useful.

A relationship page centered on one hub can order endpoint cards by their existing port positions and route the arms along separate tracks. The planner preserves native attachments, direction, labels and metadata. It checks intersections even between lines entering the same hub, excluding their actual common terminal. The new layout must reduce those crossings, maintain the available fitted label target, and avoid increasing assessed collisions or shared routing. Branches with captions, incompatible port sides, or a denser topology use the ordinary layout search.

When a generated page falls below the label target, the planner can retry its layout with larger editable text and more compact spacing. It tries intermediate font sizes if the larger attempts still fall short, since wrapping and card widths can lower the resulting fitted size. It rejects alternatives that introduce more shape collisions, crossings, shared-route pairs, or caption problems. This keeps the original page plan and typed relationship index. Use the print preview to judge final readability at the selected paper size, orientation, and margins. The vector label renderer favors existing hyphens, slashes, and underscores when a long technical name fits within the same line count.

Technical cards reserve room for wrapped headers, details, and footers at the projected font size. When wrapping exceeds the card's authored height, the planner can widen its derived copy before assigning pages. It selects a bounded width only when the fitted card places less demand on the page. Generated component and relationship pages account for the browser and DrawingML text heights, including when a typography retry changes the font size. The exact original appendix keeps its authored geometry. HTML and vector print use the browser's actual font measurements, so check unusual fonts and tight frames in print preview. Printed card links underline the title while keeping explanatory text clear. See the [matched SPDX print and PowerPoint measurements](qualification/PUBLICATION-DENSITY.md).

For cross-page relationships, the planner compares authored order with a shared-endpoint order and tests spare capacity in nearby pages. It adopts the alternative when it requires fewer relationship pages within the same planning budget. Each original relationship still appears exactly once in a derived view, with its typed endpoints and supplied metadata.

Apply named `DesignParams` with `Restyle` before composing a distinct presentation, or restyle the generated book. In a published book `section_style` and `reference_style` distinguish visual navigation roles. The default `preserve_original` keeps the original appendix exact.

## Add editorial hierarchy to the derived pages

Use `PublicationEditorialParams` to place an editable heading above the graph with `placement="banner"` or to the left with `placement="rail"`. The overview takes its heading from the source diagram and can include short context you supply. Other derived pages use their own titles. The planner reserves space for the heading before splitting or arranging views, then places the editorial panels outside the measured bounds of the graph. The resulting layout may partition a dense source differently. Each declared component and relationship keeps its typed navigation identity and its exact source record in the appendix.

```python
from diagramengine import ComposePublication, NodeStyleParams, PublicationEditorialParams, PublicationParams

frame = PublicationParams(editorial=PublicationEditorialParams(
    placement="rail",
    context="Review the declared dependencies. Use the overview to find details.",
    heading_style=NodeStyleParams(fill="#173D59", color="#F6F4EA", font_size=34),
))
book = ComposePublication(source, frame)
```

```r
frame <- PublicationParams(editorial = PublicationEditorialParams(
  placement = "rail",
  context = "Review the declared dependencies. Use the overview to find details.",
  heading_style = NodeStyleParams(fill = "#173D59", color = "#F6F4EA", font_size = 34)
))
book <- ComposePublication(source, frame)
```

The optional overview copy accepts up to 450 characters. Use named `NodeStyleParams` for the heading or context if the theme-derived defaults need adjustment. Explicit line breaks reserve vertical space before panel placement, including in paired banners. Both panels are ordinary editable native shapes. They have no declared relationships and do not appear among the source identities in the navigation index. `Restyle` keeps their fitted styles when applying a graph-wide design. Edit the panels directly or pass a new editorial frame to `RefreshPublication` to recompose them. Width, height and minimum label size guide fitting. Dense pages or long copy warrant a review at the intended output size.

The [Airflow editorial publication driver](../tools/verify_airflow_editorial.py) imports the [official Apache Airflow 3.1.0 Compose YAML](https://airflow.apache.org/docs/apache-airflow/3.1.0/docker-compose.yaml). Download that file, then run `python tools/verify_airflow_editorial.py docker-compose.yaml airflow-publication` with the installed Compose and preview extras and Chrome. The driver verifies the YAML digest and produces a matched baseline, banner, and rail comparison, the editable books, and an editable PowerPoint. The edges describe declared startup dependencies. The example's authored color groups organize those declarations for review.

## Refresh and review a source change

Call `RefreshPublication(previous, incoming, reviewed=reviewed)` after importing a new native source revision. To add review edits, pass a copy of the previous book's appendix with those edits applied. Review the proposed publication before saving it. The appendix contains the accepted source and review edits. The book retains the prior source values needed to carry accepted edits through future refreshes after Save and Open. For older books without this receipt, the saved appendix supplies the source base.

The result reports `sourceChanges` between the previous and incoming source and `reviewedChanges` applied to the incoming source. It also lists `changedPages` and `removedPages`. Competing changes return a structured conflict and no publication. Provide further review edits through `reviewed` after the receipt has been saved. Direct edits to its associated appendix can invalidate the receipt and cause refresh to refuse. Previous and incoming documents stay untouched.

Unchanged projected views reuse their layout and visual review edits. A changed view also retains its reviewed positions, styles, and routes when the new source changes only compatible node labels or evidence metadata. Both projections must have the same planning inputs, including typed memberships, endpoint ports, and box geometry. New labels must fit the existing boxes without introducing additional estimated overflow. Change native content through the reviewed appendix so it can participate in conflict decisions.

The overview's `publicationIndex.retainedLayouts` identifies affected views with updated content and retained layout. `publicationIndex.rebuiltLayouts` identifies surviving views whose layouts were rebuilt. The review reader shows both outcomes under **Affected pages**. A changed publication frame, a changed relationship, or content that no longer fits can require a rebuild.

A rebuild can retain reviewed fill, text, border, connector, and caption colors in a surviving view. The earlier projection must be reproducible at the same frame, and the edited object must retain its identity and visual role. Connector endpoints, port attachments, and direction must still match. A source edit to the same group of color settings takes precedence. `publicationIndex.paintReview` lists the affected view and exact object IDs and fields that were retained or overlapped source changes. The review reader identifies those outcomes beside the rebuilt layout. Apply competing content or geometry edits through the reviewed appendix to use the native conflict workflow.

When a conflict offers `choices`, pass the exact receipt and your choice back in `decisions`. Choose `"visual"` for the reviewed value or `"source"` for the incoming value. The ready book retains the incoming source for later refreshes regardless of which label or style you chose for publication. [Decision records and stale refusals](REVISION-REVIEW.md#resolve-competing-field-edits)

The receipt contains replaced source values. Native HTML, editable PowerPoint companions and the overview page's SVG download can carry that history. To share native files containing only approved source values, compose a fresh book from approved material. To share the visible views as a vector PDF without the native records, use Print document.

Use `ExportPublicationReview(previous, proposal, "review.html")` to inspect the proposal in the reader. Filter additions, removals, connector, group, layout, and style changes. Locate an existing object directly on its native page or open an affected view. Conflicts open the previous book and show the saved, reviewed, and incoming values together. The review HTML carries the change history. Save or print from the reader to publish the native book alone.

Keep the full refresh result with its `reviewReceipt`. The export verifies the exact previous book and the proposed result before writing the HTML. A saved and reopened copy of the same native book remains valid. Its document identity alone is insufficient. Generate a new proposal for an older result without a receipt or after changing either book. The receipt checks content integrity and carries no author authentication.

Structural analysis remains opt-in. Pass `structure=True` in Python or `structure=TRUE` in R to `AnalyzeDependencies` to inspect explicitly declared edges for isolated components, cross-group links and critical reachability edges. These findings describe the declared graph and carry no causal interpretation. [Dependency contract](DEPENDENCIES.md)

Use the [three reproducible source examples](qualification/MULTISCALE-INPUTS.md) to build architecture, computation and operational publications. The [qualification driver](../tools/verify_multiscale_publication.py) renders the installed reader, native deck, PDF and per-page SVG files.
