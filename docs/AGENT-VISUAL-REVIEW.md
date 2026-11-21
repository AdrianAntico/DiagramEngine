# Agent visual review

Use the installed browser renderer to check a native diagram at its intended viewing size. A preview produces an SVG, a fitted PNG, and a JSON receipt with typed findings. An agent can inspect the PNG and target exact shapes and connectors using ordinary editing operations.

## Create and inspect a preview

Install the optional `diagramengine[preview]` extra. Use an installed Chrome or Edge channel, or install Playwright Chromium with `python -m playwright install chromium`.

```python
from diagramengine import Open, RenderPreview

diagram = Open("architecture.diagram.json")
report = RenderPreview(diagram, "architecture-review", width=1440, height=900,
                       minimum_label_size=12, channel="chrome")
for finding in report["findings"]:
    print(finding["kind"], finding["id"], finding["issues"])
```

The directory must be new. The native source stays unchanged. The PNG uses the installed renderer's SVG export and fits it into the exact requested frame with its aspect ratio preserved. The SVG retains intrinsic output dimensions and its canonical diagram metadata. The receipt hashes the validated native value and both rendered files.

Set `pdf=True` or add `--pdf` on the CLI to publish a single PDF page from the same SVG at the requested frame. Chromium retains vector paths and selectable text and rounds physical paper dimensions. It embeds inline photographs and can rasterize areas with filter effects such as shadows. Keep the companion native document for full editing.

The receipt records observed browser text sizes, possible clipping against rectangular clip paths, and the fraction of the frame occupied by the drawing's bounding rectangle. The fitted label threshold is supplied by the caller. Findings use the original typed identity, so `1` and `"1"` remain distinct. The report bounds the finding list and includes the count omitted. Glyph boxes estimate clipping. The receipt measures stroked connector centerlines in the SVG used to produce the PNG. It reports typed crossing and shared-channel pairs, assessed paths, unsupported paths and whether searches reached their limits. Route details are sampled in a dense review. Exact measured counts and the omitted detail count are available separately. Zero reported pairs only covers the assessed paths. Glyph boxes, centerlines and fill colors do not establish general mask coverage or aesthetic quality.

The preview also flags `low-contrast-text` below a 4.5:1 foreground-to-backing ratio for a label or caption fully inside one opaque, solid rectangular fill. Native technical compartments qualify when other text and horizontal dividers stay clear of the glyph area. Unlabelled port markers outside that area also permit the estimate. Gradients, transparency, masks, filters, port labels, outside labels and ambiguous backings remain unassessed. The receipt distinguishes assessed from unassessed labels. This is a rendered fill-color estimate.

`covered-text` identifies text under a later-painted opaque native rectangle, including the backing of another connector caption. The finding identifies the typed covering node or connector. A rectangular card can cover the whole label. In a label-and-caption collision, one fully obscured nonspace character also qualifies. The search excludes ambiguous rounded corners and translucent backings and reports when coverage is incomplete. The caption polish targets the movable caption and can preserve the covered node, its text and the connector route. Deliberately offset captions need explicit reflow permission. Inspect the PNG for other overpainting and overall readability.

`distant-caption` identifies a caption plate with a proven gap from its own rendered straight or orthogonal connector. The receipt reports a conservative lower bound in fitted CSS pixels. A gap must exceed both 24 px and twice the rendered text size. Curves and oversized paths stay unassessed. Review deliberate callouts visually. To propose a repair, update the connector's native caption offsets and compare again.

The preview runs headless in a fresh Chromium context and accepts one validated native diagram, with at most 2,500 shapes, 5,000 connectors, and 24 MiB of serialized native data. Embed raster artwork before previewing. The browser page's content policy and routed requests keep the supplied document local. Choose an individual page from a multi-page document.

Use the `composition` receipt to compare space and hierarchy at the same fitted frame. It includes the drawing's four geometric margins, observed label sizes and bold counts by role, and the direct-child insets of rectangular groups. A negative group inset indicates the measured child bounds extend beyond the frame. Strokes, marks and effects can extend beyond those bounds. Row and column checks sample the first separated rectangular peer with at least half of the smaller cross-axis span in common. They report observed spacing and leading-edge offsets with typed identities. The receipt distinguishes incomplete coverage and omitted groups. Treat the results as context for inspecting the PNG. They leave intentional asymmetry, scene depth, non-rectangular objects and the final design decision to the reviewer.

## Refine and check again

Review the PNG beside the receipt. Use `FitLabels(document, ids=[...])` to size specific native shapes, or explicitly adjust `NodeStyleParams`, `EdgeStyleParams`, and layout. `FitLabels` estimates detached text measures and can refuse a new group overlap. Run another preview at the same frame to verify the change before saving. Use the publication solver only when the user has approved the geometry changes it can make.

An R-authored native file follows the same preview path. `FitLabels` is available directly in both packages. The installed CLI and MCP adapter expose preview to an agent without desktop interaction:

```powershell
python -m diagramengine --workspace . preview architecture.diagram.json review --channel chrome
python -m diagramengine --workspace . fit-labels architecture.diagram.json fitted.diagram.json --ids '[1]'
python -m diagramengine --workspace . preview fitted.diagram.json fitted-review --channel chrome
```

MCP uses `diagram_render_preview`, `diagram_fit_labels`, and `diagram_arrange_for_frame`. Preview returns the receipt and writes the PNG and SVG under the workspace. Set `include_png=true` to receive the actual PNG in an MCP image block. Images up to 2 MiB are returned inline. Larger images stay available as workspace artifacts. Inspect the image and publish the reviewed native value as editable PowerPoint, native JSON, readable source, or an HTML reader using the existing export APIs.

## Compare candidate designs

Give two to four named native values to `ComparePreviews()` or `diagram_compare_previews`. A single headless browser renders each candidate in its own isolated context at the same requested frame. Each independently fitted PNG and SVG stays available at full size. The labelled contact sheet shows the actual rendered candidates together, and the comparison receipt links exact source hashes, fitted text findings, native route observations, and artifact paths. Request `include_png=true` over MCP to receive the contact sheet directly.

Use `FitContainers(document, ids)` or `diagram_fit_containers` to apply Studio's detached group-fit operation before comparing. It fits authored children and preserves their world positions. Review the routes when choosing group padding for publication. [Installed four-candidate workflow](qualification/AUTONOMOUS-VISUAL-ENGINEERING.md)

`ExploreLayouts()` and the corresponding MCP tool list measured gains and regressions under `layoutSearch.tradeoffs`. For example, a route refinement can remove a shared channel while using less of the presentation frame. Both measurements are shown with their actual before and after values. A trade-off remains available for explicit review, while the automatic suggestion still requires verified improvement without any measured regression.

```python
from diagramengine import Arrange, ComparePreviews, LayoutParams, Open

base = Open("architecture.diagram.json")
across = Arrange(base, LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR"))
down = Arrange(base, LayoutParams=LayoutParams(algorithm="elk-layered", direction="TB"))
report = ComparePreviews({"Across": across, "Down": down}, "layout-review",
                         width=1600, height=900, minimum_label_size=16, channel="chrome")
```

The CLI accepts `compare-previews OUTPUT --candidate NAME FILE --candidate NAME FILE` inside the explicit workspace. The output directory is new. The batch bounds total native input to 32 MiB and rendered input to 12 million pixels. Each candidate includes up to 24 typed findings in the comparison receipt. The individual review file holds the full preview report. Review both the renders and fit measurements, including route coverage. `sameTopology` checks the typed node and edge identities, parent groups, endpoints and edge directions across candidates. Compare each candidate's native hash or use revision review for other changes. Adopting a candidate is a separate native save.

To compare a reconstruction with its original image, pass `reference="source.png"` and one to three native candidates. Use `--reference FILE` on the CLI or a workspace-relative `reference` in MCP. The contact sheet includes the source raster and the receipt records its original SHA-256, dimensions, and candidates that carry the same reconstruction hash. The saved reference PNG uses the same white-backed raster decoding as reconstruction. The original file stays unchanged. The reference uses the optional reconstruction extra and accepts single-frame PNG, JPEG or WebP within the existing 8 MiB and 4-million-pixel bounds.

## Explore layouts and keep editable candidates

Use `ExploreLayouts(document, output)` in Python, `diagram_explore_layouts` in MCP, or the CLI to generate proposals, render them at the same frame, and write a native diagram with each preview. The proposal loop is headless. The current diagram always appears in the comparison. Protected layout uses the existing frame solver. Explicit `reflow=True` also tries reflow in the current and alternate reading directions. It can fall back to compound arrangement if frame reflow refuses and there are no pinned waypoints or caption offsets. Proposals respect the same locked and hidden layer protections as Studio, including ancestor movement. Refused and identical proposals are recorded, so the current diagram may be the only rendered candidate.

```powershell
python -m diagramengine --workspace . explore-layouts architecture.diagram.json options --reflow --channel chrome
```

The receipt reports a suggestion only if one eligible alternative improves at least one checked metric without worsening any other. Comparisons check fitted size, label findings, frame occupancy, overlapping unrelated rectangular group frames, measured crossings and shared channels, and detached native route diagnostics. The test counts frame envelopes including visible strokes. Regular nesting is excluded. Missing supported route coverage or an incomplete search withholds a suggestion. Opaque native linear and radial rectangle gradients are measured over the fitted text bounds. Translucent, masked or patterned backing and unsupported route geometry still require inspection. The connector caption can use its own `EdgeStyleParams(label_color=...)` without changing the connector stroke or arrowheads. The `connectorInk` review also identifies solid native strokes below a 3:1 ratio on a flat canvas. This advisory finding leaves authored line colors and route diagnostics intact. Use the saved PNG, region inspection and native file for the next refinement. Select a native candidate and its full PNG hash explicitly when publishing with `ExportReviewedDiagram`.

Opt into `polish=True` or `--polish` for measured refinement. With explicit reflow, polishing can fit shapes around clipped text. Vertically clipped rectangle labels with enough horizontal room use measured Chrome glyph bounds, and a proposal refuses increased overlap between peer shapes. The contrast pass darkens or lightens the existing ink toward the nearest shade that clears the measured backing. It keeps the palette hue where possible and preserves gradient fills, connector strokes and arrowheads. The caption pass proposes offsets for orthogonal captions that are distant or share their label plate with a different painted route. A render finding identifies the typed crossing connector and whether its stroke paints above the caption. Existing authored offsets require explicit reflow. Each candidate gets a real render and a verified or withheld decision. A verified candidate must improve the measured quality over its comparison baseline without introducing a new finding. Refused, uncertain and unsuccessful candidates never replace the input. Lock and read-only settings still apply. The agent can inspect the contact sheet and open each exact candidate before publication.

The caption pass uses the rendered plate sizes when available. It searches near each caption's own connector inside the current drawing bounds, so a distant move cannot expand the frame and make the rest of the text smaller. The comparison receipt includes the measured conflict count when it has plate sizes for all captions. The rendered quality gate still decides whether to suggest the proposal.

With both reflow and polish enabled, a page with up to 48 connections can receive a **Channel-separated reflow** candidate. The planner gives measured label fitting and contrast repairs priority. A crowded orthogonal layout is tested with the native attachment separator and then arranged again so captions can follow the new routes. If the combined result fails review, the planner can separate attachments on the original shape positions and refit captions from the measured intermediate render. Both alternatives are checked against the current page. The comparison records the starting geometry and the quality baseline. Existing attachments and protected edits retain the normal native rules.

The planner is intended for a native page with 2–75 nodes and at most 150 connections. Larger diagrams can be scoped with `DependencyView` or `ComposePublication` before reviewing their pages. R-authored native pages work through the CLI or MCP. Neither the planner nor the review modifies the input.

## Inspect a candidate at full resolution

Use `InspectPreview()` or `diagram_inspect_preview` after the contact sheet points you to a candidate. Choose it by name or request the original raster with `reference=True`. A standalone preview needs only its directory. The operation returns the saved image and its full review receipt without starting Chromium. Use a region in source pixel coordinates `(x, y, width, height)` to read small labels and close connector joins at the original scale. Crops preserve pixels and can cover up to 500,000 pixels. MCP sends PNG bytes inline up to 2 MiB. For a larger render, request a region or read the saved PNG on disk.

The review identifies Latin words or numeric tokens split across visible lines in a native node title or connector caption. It compares the painted lines with the authored text, so an authored line break does not count. Check the `wordSplitAssessed` count before using this signal. It covers layout-induced splits in labels that match the SVG text and leaves compartment text and other scripts to visual review.

```python
from diagramengine import ExportReviewedDiagram, InspectPreview

evidence = InspectPreview("layout-review", candidate="Across", region=(480, 120, 500, 360))
receipt = ExportReviewedDiagram(across, "layout-review", "architecture-delivery",
                               candidate="Across",
                               expected_png_sha256=evidence["image"]["sourcePngSha256"])
```

Pass the full-image digest `sourcePngSha256` even when reviewing a crop. `ExportReviewedDiagram()` and `diagram_export_reviewed` refuse a changed native document or preview digest before creating the output directory. The new directory contains the exact reviewed PNG, SVG and any existing PDF, the native document, and a receipt with the hashes of the exported files. By default it includes an interactive HTML reader, editable PowerPoint and R/Python source. Select a subset with `formats`. These use the existing native exporters, so PowerPoint typography and routing can differ from the reviewed browser render. The receipt ties together the files from a specific review. It does not authenticate the author or certify the visual result.

The corresponding CLI commands are `inspect-preview REVIEW --candidate NAME --region X Y WIDTH HEIGHT --image FILE` and `export-reviewed INPUT REVIEW OUTPUT --candidate NAME --png-sha256 DIGEST`. The region and output image are optional. Run the CLI inside the declared workspace.

## Begin from source evidence

Use `ImportPythonSource()` or `diagram_import_python_source` to create a native graph from statically declared Python imports. The CLI command is `import-python-source SOURCE_ROOT OUTPUT`. Preserve unlinked declarations alongside the graph and review their evidence before describing runtime behavior. [Static source scope](DEPENDENCIES.md#from-a-python-source-tree-to-an-editable-dependency-diagram)

Use `ImportJavaScriptSource()` or `diagram_import_javascript_source` to map a selected JavaScript or TypeScript source scope. Follow evidence-bearing relative imports and re-exports, then open an entry-point view with `DependencyView`. Keep external, dynamic, unsupported, and ambiguous declarations available for review. [JavaScript and TypeScript source scope](JAVASCRIPT-SOURCE.md)

For a complex native source, inspect `SourceIndex`, then compare the candidate evidence from `DecomposeSource`. Use `SourceWorkspace` for local review and `ComposeSourcePublication` for a linked publication with an exact original appendix. Evaluate the rendered composition against a whole-source baseline. [Hierarchical source workflow](SOURCE-HIERARCHY.md)

Use `ImportPythonProject()` or `diagram_import_python_project` to visualize declared Python installation requirements, local developer groups and entry points. Review one scope or compose the focused native views into an editable publication. [Python project manifest views](PYTHON-PROJECT-SOURCE.md)

Use `ImportOpenAPI()` or `diagram_import_openapi` to visualize the stated request and response contracts of exact operation IDs from a local OpenAPI JSON document. [OpenAPI intake and examples](DEPENDENCIES.md#from-an-openapi-contract-to-an-editable-diagram)

Use `ImportRPackageSource()` or `diagram_import_r_package_source` to map declared R package prerequisites, compile-time relationships, suggestions and enhancements. Choose which categories belong in the view and keep the exact version clauses in native metadata. [R package intake and examples](R-PACKAGE-SOURCE.md)

Use `ImportSQLiteSchema()` or `diagram_import_sqlite_schema` to import an editable schema from a prepared SQLite database. The graph keeps known compound relationships and records excluded or unresolved declarations in native metadata. [SQLite intake and examples](SQLITE-SCHEMA.md)

Use `ImportCompose()` or `diagram_import_compose` to model local declared service references. The graph keeps source pointers and observations about declarations outside the selected view. [Compose source workflow](COMPOSE-SOURCE.md)

Use `diagram_publish_source` with `source_kind: "kubernetes"` for a prepared manifest and an optional exact namespace selection. The compact receipt links the editable source, publication and full review. Use `diagram_import_kubernetes` when the task calls for inspecting topology and field evidence before publishing. [Kubernetes source workflow](KUBERNETES-SOURCE.md)

Use `ImportNpmLock()` or `diagram_import_npm_lock` to map local npm v2/v3 dependency records. Exact installed slot identities and unresolved declarations remain separate from executable module behavior. [npm lockfile workflow](NPM-LOCK-SOURCE.md)

Use `ImportGoModule()` or `diagram_import_go_module` to map literal requirements in a local `go.mod` or selected members declared in `go.work`. Resolved build lists and replacement behavior are outside this view. [Go workspace workflow](GO-MODULE-SOURCE.md)

Use `ImportPDFNavigation()` or `diagram_import_pdf_navigation` for a local prepared PDF. Choose an authored bookmark hierarchy or scoped internal link graph. Keep the original PDF hash, exact physical page destinations and annotation evidence beside the editable result. [PDF intake and examples](PDF-NAVIGATION.md)

When the whole graph obscures the question, use `DependencyView()` or `diagram_dependency_view` to select the prerequisites or consumers of an exact module. The result retains its original links and required group frames. Render the whole source and focused view separately and keep both native files. [Scope and examples](DEPENDENCIES.md#derive-an-editable-view-around-a-module)

Use `ReconstructRaster(path, mode="faithful")` or `diagram_reconstruct_raster` to turn a supported local raster into native shapes and return the observed evidence separately. The CLI `reconstruct-raster INPUT OUTPUT --mode redesign` saves the native diagram and returns the source observations on standard output. A headless stroke can remain an observation without creating a connection. [Raster scope](IMAGE-RECONSTRUCTION.md)

For unevenly lit paper or whiteboard photos, pass `normalize_lighting=True` to Python or MCP, or `--normalize-lighting` on the CLI. Review any uncertain outline closures against the source image. Lighting normalization preserves source coordinates and does not confirm handwritten labels or ambiguous arrows.

Use `ReviewRoutes()` or `diagram_review_routes` for native connector geometry and estimated caption conflicts. `SeparateCaptions()` and `diagram_separate_captions` propose explicit connector-caption offsets without replacing their routes. Both operations are available directly in R and Python and through the CLI. Review the rendered result after applying a proposal. [Route review scope](GRAPH-AUTHORING.md#review-and-refine-from-r-or-python)

For distant captions, opt in with `attach_to_route` or CLI `separate-captions --attach-to-route`. Review the new placement at the intended frame. Unselected captions, authored ports and connector paths are preserved.

Use `SeparateChannels(document, ids)` or `diagram_separate_channels` on explicitly selected automatic orthogonal connectors whose ports crowd a shared channel. The detached proposal adds editable named ports only when guarded native routing metrics improve. The corresponding CLI command is `separate-channels INPUT OUTPUT --ids JSON`. Compare the new render at the same frame before saving the proposal. [Routing scope and limits](GRAPH-AUTHORING.md#review-and-refine-from-r-or-python)
