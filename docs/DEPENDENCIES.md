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

## From a Python source tree to an editable dependency diagram

`ImportPythonSource(source_root, files=None, *, id="python-source-imports", title="Python module imports")` reads static imports with Python's parser. Use the directory that Python would add to its module path, for example a repository's `src` directory. Pass relative `.py` paths to restrict the view, or let the adapter discover importable filenames beneath the supplied root. It ignores dot directories, common build and virtual-environment directories, and linked directories during discovery. An explicit file must resolve to a regular local file with no redirected path.

```python
from diagramengine import AnalyzeDependencies, Arrange, Export, ImportPythonSource, Save

source = ImportPythonSource("repo/src", title="Product module imports")
edges = [edge["id"] for edge in source["edges"]]
evidence = AnalyzeDependencies(source, edges, prerequisite_end="target", structure=True)
diagram = Arrange(source)
Save(diagram, "module-imports.json")
Export(diagram, "module-imports.html", mode="reader")
```

Each local arrow points from the importing file to the declared module. Multiple occurrences share one edge with a JSON evidence entry for each declaration. An edge includes line ranges, zero-based UTF-8 parser columns, import aliases and enclosing lexical scopes. Find each module's selected file and exact byte digest in node metadata. Paths and edge identities are stable across reruns with the same root-relative paths. The diagram's source digest binds the ordered relative paths and their byte hashes.

`from package import member` connects to the selected file for `package`, when present. A selected `package.member` file appears as a candidate in evidence, since the member could also be an attribute. Relative imports resolve within the supplied root. Imports with no selected module, compiler directives and same-file declarations remain in the node's `unlinked_imports`. Dynamic imports, module search paths, runtime registration, call graphs and data flow are outside this model. A declaration in a conditional or function still describes source text and its scope. It does not establish invocation or reachability.

The Python adapter reads up to 512 files, 1 MB per file, 24 MB in total and 8,000 literal import names. Automatic discovery visits at most 2,048 directories. Invalid syntax, duplicate module definitions and oversized inputs refuse before returning a diagram. It uses no package import, code execution or environment inspection. Native Save/Open, editing, publication, dependency analysis and revision review work from the resulting document in both R and Python.

## Derive an editable view around a module

`DependencyView(document, edges, targets, id=..., direction="prerequisites", prerequisite_end="source")` makes a detached native document with a distinct identity and a scope receipt. Use `prerequisite_end="target"` for Python imports. Select `dependents` to see consumers, or `both` to include prerequisite and dependent closures.

The view keeps every selected link between retained dependency nodes in source order. It includes their ancestor groups so relative geometry remains valid. A group pulled in as context does not pull in other siblings or their links. Selected edge identities, authored ports, positions, data, and metadata are preserved. The scope distinguishes dependency nodes from context groups. Call Arrange explicitly when a focused view needs a different layout. Save it alongside the complete source diagram using its separate identity.

```python
focus = DependencyView(source, edges, ["py-module:package:validators.py"],
                       id="validator-prerequisites", prerequisite_end="target")
focused = Arrange(focus["document"])
Save(focused, "validator-prerequisites.json")
```

R supports the same selection. MCP exposes `diagram_dependency_view`. The CLI requires explicit JSON arrays for `--edges` and `--targets`.

## From an OpenAPI contract to an editable diagram

Supply a local OpenAPI 3.0 or 3.1 JSON file and choose the exact operation IDs for the question you want to answer. DiagramEngine traces request and response bodies to declared local components, following supported schema positions such as properties, item types and alternatives. Each edge records the original reference strings and JSON pointers. Repeated references share an edge and retain separate evidence. Node identities use declaration pointers, which stay stable after changes elsewhere in the source file.

```python
from diagramengine import Arrange, ImportOpenAPI, Save

contract = ImportOpenAPI("api.github.com.json", ["issues/get", "issues/create"],
                         title="GitHub issue request and response contracts")
Save(Arrange(contract), "issues-contract.diagram.json")
```

For MCP, use `diagram_import_openapi` with the workspace-relative path and an array of exact operation IDs. On the CLI use `import-openapi INPUT OUTPUT --operation issues/get --operation issues/create`. The native diagram can be edited, saved and published by the existing R and Python APIs.

Set `include_inline=True` in Python, `include_inline: true` in MCP or `--include-inline` on the CLI to display inline request and response media schemas as separate nodes. An inline link says the owning operation or reusable body declares that schema at the recorded pointer. Nested local references attach to that schema's node. An exact status code and media type distinguish payloads, even when two operations declare the same schema structure. Use `DependencyView` with an explicit edge selection to publish only the responses relevant to your question.

Set `include_parameters=True` in Python, `include_parameters: true` in MCP or `--include-parameters` on the CLI to show declared path, query, header and cookie parameters. An operation's declaration overrides the path-level declaration with the same name and location. The native operation records both source pointers in `parameter_overrides`. Links retain their scope and original reference. Inline parameters and reusable components remain separate editable records, including any local schema references. Identity follows the declaration pointer, so reordering an inline parameter array can change those node IDs.

If an unresolved operation reference could override a path declaration, the inherited link carries `inheritance: "unconfirmed"`. Check `parameter_list_complete` and the unresolved evidence before drawing conclusions about the request contract. A reserved OpenAPI header declaration is recorded as ignored. Parameter scope covers literal path items and operations, with at most 128 declarations per list and 64 local reference hops. Path Item references remain unresolved.

The adapter keeps unresolved references with their reasons. It never opens external references or calls an endpoint. Examples never create links. Callbacks, operation links, security policies and runtime behavior are outside this view. The adapter reads one UTF-8 JSON file up to 24 MiB, 64 selected operations, 256 nodes, 1,200 distinct relationships and 4,000 reference occurrences. [OpenAPI 3.1 specification](https://spec.openapis.org/oas/v3.1.html#parameter-object)
