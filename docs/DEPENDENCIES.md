# Declared dependency analysis

Use `AnalyzeDependencies` to review what a deliverable requires and what may depend on a proposed change. Supply the directed edges that carry dependency semantics. Decorative connectors, labels, metadata, grouping and spatial proximity supply no additional relationships.

```python
from diagramengine import AnalyzeDependencies, Diagram, Edge, Node

delivery = Diagram(
    [Node("verify", "Verify input"), Node("publish", "Publish package"), Node("deploy", "Deploy")],
    [Edge("verified", "verify", "publish"), Edge("published", "publish", "deploy")],
)
review = AnalyzeDependencies(delivery, ["verified", "published"], ["publish"])
print(review["plan"])          # ['verify', 'publish']
print(review["impact_paths"])  # deploy via publish and the published edge
```

```r
library(DiagramEngine)

delivery <- Diagram(
  list(Node("verify", "Verify input"), Node("publish", "Publish package"), Node("deploy", "Deploy")),
  list(Edge("verified", "verify", "publish"), Edge("published", "publish", "deploy"))
)
review <- AnalyzeDependencies(delivery, c("verified", "published"), "publish")
print(review$plan)
print(review$impact_paths)
```

The default `prerequisite_end = "source"` treats the source of each declared edge as a prerequisite for its target. Use `prerequisite_end = "target"` for a graph whose arrows point from a consumer to what it depends on, such as source-module imports. The operation preserves the diagram's authored connector directions.

- `required` contains the chosen targets and the transitive prerequisites needed for them. Use `targets = None` in Python or `NULL` in R to include all declared edge endpoints, or explicitly choose one or more target IDs. An independent target may be analyzed with an empty edge sequence.
- `prerequisite_paths` records a shortest-hop witness for each additional prerequisite. Its `via` node is the next step toward a target. In `impact_paths`, `via` is the preceding node on a shortest-hop path from a target. Each record's `edge` is the exact declared connector used for that step. Chosen targets are the roots and are omitted from the witness records.
- `plan` gives one deterministic prerequisite-first order for the required nodes. Source node and connector order break ties. A cycle in the required closure withholds the entire plan. `cycles` contains the members and one closed, edge-identified witness per cyclic component, including self-loops. Specify the whole declared graph to inspect cycles outside an individual target's dependencies.
- Numeric `1` and string `"1"` are separate identities. R callers use `list(1L, "1")` to preserve mixed kinds. Duplicate IDs, unknown IDs and extra selected edge directions produce a diagnostic. Choose a native page explicitly for a multi-page document.

`structure = True` in Python or `structure = TRUE` in R adds original non-group orphan IDs, cross-subsystem relationships among authored top-level groups, and critical reachability edges. An edge is critical when removing it would eliminate every directed path from its prerequisite to its dependent. The review reports how many selected relationships it checked and flags partial results when its work bound is reached. Unadmitted edges supply no alternate path.

The result is a read-only structural plan. It performs no steps and does not interpret code, labels, conditions, durations, probabilities, or metadata. For a supported BPMN structural check, use [BPMN validation](BPMN.md).

[The production dependency witness](qualification/MODULE-DEPENDENCY-WITNESS.md) provides a larger source-derived example. Pass its exact import edge IDs with `prerequisite_end = "target"` to inspect transitive prerequisites and downstream import impact.
