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

For a reviewed leaf, keep the original receipt fields and replace only its `document` value with the reviewed native diagram. Supply the receipt to `ComposeSourcePublication(..., workspaces=[reviewed])` in Python or `workspaces = list(reviewed)` in R. Local geometry and styling can be adopted where the final publication admits them. The composer checks the source identities, endpoints, labels, ports and evidence against the current receipt. Reimport and review changes to supplied source structure before publication.

After a source change, generate a current plan from the incoming source. Pass the previous native publication as `previous` to composing the new book. The existing native publication refresh checks for compatible views and retains qualifying styles and geometry. Review the new publication before replacing a delivered artifact. Receipts from a stale plan are refused.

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

Review the rendered overview and relationship sheets at the intended publication dimensions. A good local layout can need reflow to fit the selected frame, and a small or densely cross-connected graph may read better as a whole. [Native multi-scale publication](MULTISCALE-PUBLICATION.md)
