# Draw a Go module or workspace from its manifests

`ImportGoModule` reads a local `go.mod` or `go.work` and creates a native editable diagram of the recorded declarations. The same operation is available from Python, the CLI, and MCP.

```python
from diagramengine import Arrange, ImportGoModule, Save

chart = ImportGoModule(
    'go.work',
    members=['staging/src/k8s.io/cri-client', 'staging/src/k8s.io/cri-api'],
    include_indirect=False,
    title='Kubernetes container runtime modules',
)
Save(Arrange(chart), 'container-runtime.diagram.json')
```

Pass `go.mod` for one module. Omit `members` to include every declared `use` directory. Use `members` to inspect only selected directories in a larger workspace, or to work with a prepared copy of just those manifests. The other membership declarations remain in the workspace node's review evidence. A relative directory with an initial `./` and the same directory without that prefix identify the same member.

For CLI use `python -m diagramengine --workspace . import-go-module go.work diagram.json --member staging/src/k8s.io/cri-api`. In MCP call `diagram_import_go_module` with the same named fields and a workspace-relative `path`. R can reopen, edit and export the native result. `Code(chart, 'r')` produces reproducible R authoring code.

## Interpret the evidence

- A dotted **use** arrow identifies a selected member in `go.work`. A requirement arrow points from the declaration's module to the stated module path. Its label is the declared version. Indirect requirements use dashed arrows. When `include_indirect=False`, those declarations remain in the module's review metadata.
- A requirement targets the same native node when its module path exactly matches a selected member's `module` directive. That is a visible match between two source declarations. An external node represents a stated module path. Review its version on each incoming arrow.
- Exact file, line, and directive evidence lives on each membership and requirement. File SHA-256 hashes contain the exact original bytes. Module and requirement identities stay stable through version changes. Replacement, exclusion and other scope-only declarations stay in source metadata.
- `replace` evidence distinguishes a module/version alternative and a local path. The importer records portable local path text without visiting it. Absolute replacement paths are withheld. `exclude` records identify the literal module and version. Tool, retraction, ignore, and debugging directives carry their source location without adding graph relationships.

The import covers observable declarations in the supplied files. Build-list selection, retrieval, replacement precedence, Go runtime or platform compatibility, import-level usage, and dependency execution are separate. Prefer the exact Go toolchain for questions about actual resolution. [Go Modules Reference](https://go.dev/ref/mod) · [go.mod directives](https://go.dev/doc/modules/gomod-ref)

## Prepared input and refresh

Workspace member directories must be relative and contained alongside `go.work`. Linked member paths, parent traversal, absolute or UNC inputs, missing selected manifests, and duplicate module identities are refused. Inputs are bounded at 1 MiB per file, 8 MiB of selected files, and 64 declared members. Each view accepts up to 256 nodes, 1,200 connectors, and 4,000 selected module declaration records. Unsupported directives or escapes in double-quoted strings are reported with the file and line. Unquoted, raw-quoted, and ordinary double-quoted tokens are supported.

For a new revision, use the same scope and diagram `id`. Pass the old imported diagram, its reviewed native copy, and the new imported diagram to `ReconcileRevisions`. Retain the original manifests and their source revisions separately so observations can be replayed.

The sample uses two unedited staging manifests and `go.work` from Kubernetes 1.32.0. [Pinned Kubernetes workspace](https://github.com/kubernetes/kubernetes/blob/70d3cc986aa8221cd1dfb1121852688902d3bf53/go.work) · [Pinned CRI client manifest](https://github.com/kubernetes/kubernetes/blob/70d3cc986aa8221cd1dfb1121852688902d3bf53/staging/src/k8s.io/cri-client/go.mod) · [Pinned CRI API manifest](https://github.com/kubernetes/kubernetes/blob/70d3cc986aa8221cd1dfb1121852688902d3bf53/staging/src/k8s.io/cri-api/go.mod)
