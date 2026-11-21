# Index and publish a complex source

Use the native diagram produced by an existing source adapter, or a diagram with explicit relationships supplied by an author. `SourceIndex` lists typed entities, containment, interfaces, declared edges and available provenance. It records the source evidence already present in the native diagram. Relationships inferred from visual proximity or runtime execution are outside this workflow.

Use `DecomposeSource` to compare partition strategies and produce a plan for the current source. Start with `adaptive`. Choose `whole` to inspect the unpartitioned case, `authored` to emphasize existing containment, `source` for source-derived scopes, `community` for connector-based communities, or `scc` for strongly connected components. Inspect the plan's candidate evidence before choosing a strategy. A leaf-node target guides the planner. A source may exceed that target where its structure or the depth bound makes smaller partitions unsuitable.

```python
from diagramengine import (
    ComposeSourcePublication, DecomposeSource, Export, Open, PublicationParams,
    Save, SourceDecompositionParams, SourceIndex, SourceWorkspace,
)

source = Open("source.diagram.json")
index = SourceIndex(source)
settings = SourceDecompositionParams(strategy="adaptive", max_leaf_nodes=24, max_depth=4)
plan = DecomposeSource(source, settings)
root_scope = SourceWorkspace(source, plan)
Save(root_scope["document"], "root.workspace.diagram.json")
book = ComposeSourcePublication(source, plan, PublicationParams(width=1440, height=900))
Save(book, "source-publication.diagram.json")
Export(book, "source-publication.html", mode="reader")
```

```r
library(DiagramEngine)
source <- Open("source.diagram.json")
index <- SourceIndex(source)
settings <- SourceDecompositionParams(strategy = "adaptive", max_leaf_nodes = 24L)
plan <- DecomposeSource(source, settings)
root_scope <- SourceWorkspace(source, plan)
Save(root_scope$document, "root.workspace.diagram.json")
book <- ComposeSourcePublication(source, plan, PublicationParams(width = 1440L, height = 900L))
Save(book, "source-publication.diagram.json")
Export(book, "source-publication.html", mode = "reader")
```

## Review one component

Follow `plan["root"]["children"]` in Python or `plan$root$children` in R to select a descendant by its exact ID. A workspace contains an editable native `document`, its `component` ID, exact `boundary` evidence and a source-bound `fingerprint`. Review cross-component attachments in that evidence before restyling or arranging local details.

For a reviewed leaf, keep the original receipt fields and replace only its `document` value with the reviewed native diagram. Supply the receipt to `ComposeSourcePublication(..., workspaces=[reviewed])` in Python or `workspaces = list(reviewed)` in R. The reviewed leaf must map to a single final detail page. See `publicationIndex.workspaceReview` for the geometry decision. `retained` means the supplied placement passed the frame, caption and routing checks. `reflowed` means the composer used its normal arrangement with the reviewed styles. The composer checks identities, endpoints, labels, ports and exact source evidence against the receipt. A workspace that would drop a lock or hidden state inherited from an external parent is refused. Reimport and review changes to source structure before publication.

After a source change, call `RefreshPublication(previous, incoming)` to reconcile the original appendix, reuse the saved strategy and retain qualifying page designs. Compatible dependency caption changes can keep reviewed placement, routing and styling when the new captions pass the retained-layout checks. See the [Cobra release qualification](qualification/PUBLICATION-CAPTION-REFRESH.md). To choose a different strategy, generate a current plan and pass the previous native publication as `previous` to `ComposeSourcePublication`. Review the refreshed publication before replacing a delivered artifact. Receipt checks preserve array order, typed IDs and exact values, including signed zero.

## CLI and MCP

All paths are relative to the explicit workspace.

```text
python -m diagramengine --workspace . source-index source.diagram.json
python -m diagramengine --workspace . decompose-source source.diagram.json plan.json
python -m diagramengine --workspace . source-workspace source.diagram.json plan.json local.diagram.json --component COMPONENT_ID --receipt local-receipt.json
python -m diagramengine --workspace . compose-source-publication source.diagram.json plan.json publication.diagram.json --review local-receipt.json local.diagram.json
```

Omit `--review` for ordinary first composition. Select a leaf for reviews, and edit its native file before submitting it. `--previous prior.diagram.json` resumes from a saved native publication using a current plan. `--help` lists available frame and strategy options.

The matching MCP operations are `diagram_source_index`, `diagram_decompose_source`, `diagram_source_workspace` and `diagram_compose_source_publication`. Existing render, compare, save, and export tools apply to the resulting native diagrams. The operations are stateless. The caller keeps the source, plans under review and accepted native artifacts.

MCP accepts a native value or a workspace-relative file in `document`, `plan`, and `previous` when applicable. Use `output` to save the index or plan as JSON, or the workspace diagram or book as a native file. For a saved workspace the result includes the original boundary and fingerprint plus the file in `document`. Pass that receipt with the edited file to compose. This lets an agent work on one component without repeatedly inserting the entire source graph into its context.

Studio's **Source hierarchy publication** export uses the adaptive policy on the current native diagram. It writes an editable PowerPoint, a linked HTML reader, the native publication, and slide metadata through the standard staged export. The linked reader can follow overview cards to component pages and trace original relationships to either endpoint.

Review the rendered overview and relationship sheets at the intended dimensions. The adaptive score estimates local work and cohesion. It can miss a stronger layout, so compare candidate outputs for a consequential publication. `whole` skips semantic prepartitioning and still uses the existing publisher's frame-aware page grouping. [Native multi-scale publication](MULTISCALE-PUBLICATION.md) · [Five-source qualification](qualification/HIERARCHICAL-SOURCE-INTELLIGENCE.md)

## Select a quality-reviewed publication

Use `SelectSourcePublication` to compare whole-source and hierarchical alternatives at the intended publication size. It returns an editable `publication` and a separate `review` with the candidate decisions and rendered findings. When `selectionStatus` is `needs-review`, check the remaining `findings` before delivery. Use `SourceDeliveryParams` to bound candidates, refinement passes and page trials. A larger trial budget can let the operation compare more alternatives or finish reviewing a long book.

Use `objective="briefing"` to favor opening-page readability, `objective="trace"` to favor direct navigation to native connector detail, or `objective="flow"` to favor a forward reading order for directed relationships. Flow can compare a single editable overview arranged by prerequisite stages when a connected, ungrouped acyclic graph has six to 80 nodes, up to 160 connections and three to eight stages. These stages describe dependency order. They convey no duration or scheduling guarantees. Briefing gives opening-page defects the first local refinement pass. A covered connector caption or a split identifier can trigger an alternate layout based on the rendered caption size and the label's longest token. Trace gives pages with editable original relationships priority for local repair. All objectives honor the same structural and rendered review requirements as `balanced`, the default. The CLI takes `--objective` for `select-source-publication` and `publish-source`. MCP takes `objective` in the tools' `options` record. Refresh retains an eligible accepted architecture and reports the applied review objective.

When the rendered review finds recurring caption collisions, crowded dependency routes or severely compressed type, the selector can reflow the affected pages, repartition declared dependency scopes, or compare alternate dependency atlases and linked directories. A directory groups exact relationships by shared endpoints and can summarize repeated connection profiles. The detail pages show the original editable connectors and link back to the exact source. The evidence records the diagnosed defects, attempted architecture, measured pages and reasons for refusing alternatives. `redesign_trials` defaults to four. Set it to zero to use the existing candidate comparison and local refinements alone. [Structural redesign and delivery checks](qualification/STRUCTURAL-SOURCE-REDESIGN.md)

```python
from diagramengine import PublicationParams, Save, SelectSourcePublication, SourceDeliveryParams

selected = SelectSourcePublication(
    "source.diagram.json",
    PublicationParams(width=1440, height=900),
    SourceDeliveryParams(max_candidates=4, refinement_passes=1, max_review_pages=200),
    channel="chrome",
    evidence="publication-evidence",
)
Save(selected["publication"], "selected.diagram.json")
print(selected["review"]["selected"])
```

```r
library(DiagramEngine)

selected <- SelectSourcePublication(
  "source.diagram.json",
  PublicationParams(width = 1440L, height = 900L),
  SourceDeliveryParams(max_candidates = 4L, refinement_passes = 1L, max_review_pages = 200L),
  channel = "chrome",
  evidence = "publication-evidence"
)
Save(selected$publication, "selected.diagram.json")
print(selected$review$selected)
```

Both examples use the installed `diagramengine[preview]` package and headless Chrome. Use `"msedge"` for installed Edge. With no channel argument the operation uses `DIAGRAMENGINE_PREVIEW_CHANNEL` when set, or Playwright's installed Chromium. R uses that same Python implementation through its native file interface. Set `DIAGRAMENGINE_PYTHON` to the interpreter for the preview environment. The source indexing, decomposition and ordinary composition operations have their existing requirements.

Use a new evidence directory under an existing parent. After reviewing the selected output, supply it as `previous` when assessing an incoming source revision. That uses the existing native reconciliation and keeps the prior strategy rather than comparing new partition boundaries.

If a source change makes an accepted atlas or directory ineligible, refresh proposes an ordinary native book and reports `architectureChanged`. Review the replacement layout before publishing it. The previous book remains available for comparison.

```text
python -m diagramengine --workspace . select-source-publication source.diagram.json selected.diagram.json --channel chrome --evidence publication-evidence
```

The CLI saves a new native file and prints the decision report. MCP exposes `diagram_select_source_publication` with optional `output` and `evidence` workspace paths. Supply `output` to save the book and receive its file name, page count and review. For large books, add `--review-output decision.json` in the CLI or `review_output: "decision.json"` in MCP with `output`. The full page evidence goes to that new file. The response includes the decision, findings and selected metrics. Use the returned book or saved native file for HTML or editable PowerPoint publication.

In Studio, choose **Quality-reviewed publication** under **Editable PowerPoint**. It stages the deck, native book, slide metadata, linked reader and `.review.json` together. Studio shows any remaining material findings before you share the export. Its Python environment needs both preview and slide dependencies. Studio uses headless Chrome by default. Set `DIAGRAMENGINE_PREVIEW_CHANNEL` to `msedge` to use Edge. [Studio publication](../studio/README.md#publish-grouped-diagrams)

## Publish directly from a local source

Start from a saved manifest or one editable diagram. Python, CLI and MCP use the same importers and headless rendered review. No inference server or hosted account is required.

For a first run, save the following declarations as compose.yaml. This is input to the parser. You do not need Docker or the listed images.

```yaml
services:
  gateway:
    image: example/gateway:1
    depends_on: [database]
  database:
    image: postgres:17
```

```python
from diagramengine import PublicationParams, PublishSource

receipt = PublishSource(
    "compose.yaml",
    "architecture-review",
    PublicationParams(width=1440, height=900),
    powerpoint=True,
    vector=True,
    code=True,
    evidence=True,
    channel="chrome",
)
print(receipt["review"]["selectionStatus"], receipt["review"]["findings"])
```

```text
python -m diagramengine --workspace . publish-source compose.yaml architecture-review --channel chrome --powerpoint --vector --code --evidence
```

Alongside the editable `publication.diagram.json` and navigable `publication.html`, the output contains `source.diagram.json` for Studio, `review.json` with per-page findings and `delivery.json` with the artifact names and compact decision. `--powerpoint` adds a deck of native shapes, labels and connectors. `--code` adds Python and R reconstruction programs for the book. `--vector` adds a linked vector PDF and individual SVG pages with an ordered manifest and file hashes. The print view uses A4 and picks an orientation for each page. Keep the SVG pages together to follow their relative links. `--evidence` retains render samples. Use a new output directory under an existing parent. The installed Python package needs its `preview` extra, Node.js 18 or newer and a supported browser. Compose YAML needs the `compose` extra. Editable Office output needs `slides`. Python project declarations need `python-project`.

Conventional Docker Compose filenames, `go.mod`, `go.work`, `package-lock.json`, `npm-shrinkwrap.json`, `pyproject.toml`, `openapi.json`, SQLite extensions, Kubernetes manifests such as `kubernetes.yaml`, YAML under `.github/workflows/`, and `*.diagram.json` are recognized automatically. For other names, select the source kind with `--source-kind`. Use `--select` once per service, Go workspace member, npm package path, table, OpenAPI operation ID, Kubernetes namespace or GitHub Actions job. OpenAPI always requires explicit operation IDs. For Python, JavaScript or R repository source inspection and other adapter-specific settings, first use the relevant importer and save its result as native diagram JSON. [Kubernetes source and refresh](KUBERNETES-SOURCE.md), [GitHub Actions source and refresh](GITHUB-ACTIONS-SOURCE.md)

To revise a source diagram visually, choose **Open project** in Studio and select `source.diagram.json`. Save a separate Studio project and use **Export diagram ? Diagram JSON** for reviewed native edits. Publish the next revision of the same logical source with the earlier book and the reviewed source file:

```text
python -m diagramengine --workspace . publish-source compose.yaml architecture-next --previous architecture-review/publication.diagram.json --reviewed reviewed.diagram.json --channel chrome
```

The refresh uses native three-way reconciliation. Open `refresh-review.html` to see what the source changed, which edits carried over, and which pages need another look. The review opens the exact delivered edition and identifies new, removed and reused views. It also shows any remaining rendered findings. Use `publication.html` for the clean reader. Earlier output stays available. Agents can find the visual review under `artifacts.refreshReview` in the compact receipt, with full records in `review.json`.

If fields changed incompatibly, the output directory holds a read-only `review.html`, the exact incoming diagram, and a review receipt. The CLI reports exit code 2 and the number of conflicts and available decision files on stdout. Open the review to compare the saved, reviewed and incoming values. Where several choices can be presented together, set each decision and use **Download decisions** to save one `decisions.json`. For a single choice, download **Use incoming source** or **Keep reviewed edit**. The supplied `use-incoming.json` and `keep-reviewed.json` files apply their named choice to every listed conflict.

Add `--decisions` with the saved file path to the same command and choose a fresh output directory. A choice file carries earlier decisions and binds all three original inputs. The native resolver checks each choice against its current conflict and validates the combined diagram before delivery. A structural refusal can still require an explicit source revision. When the provisional combination cannot be validated, the review presents the first choice before continuing. Up to 32 decisions can be accepted in a refresh. Generate a fresh review for a new source revision. [Measured conflict review](qualification/PUBLICATION-CONFLICT-REVIEW.md)

Use the decoded choice file as `decisions` with Python `PublishSource` or `SelectSourcePublication`, or with R `SelectSourcePublication` for a prepared native source. MCP `diagram_publish_source` accepts the workspace-relative decision file directly. It returns `status: "conflict"` with artifact paths while a decision is needed.

For MCP, pass the same values as workspace-relative `source`, `output`, `previous` and `reviewed` to `diagram_publish_source`. Then pass the saved workspace path straight to `diagram_export` or `diagram_code`. Set `output` on `diagram_code` to receive a file reference. `diagram_render_preview` accepts a saved single diagram path, such as the source appendix, for one-page review. The MCP tools keep large native graph payloads on disk. Use an export path separate from the input and its PowerPoint companion paths. Source fingerprints reported for prepared native input are supplied metadata. Fingerprints for supported manifest intake come from the parsed input. [Workspace and workflow guidance](AGENT-VISUAL-REVIEW.md)
