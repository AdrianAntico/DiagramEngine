# JavaScript and TypeScript source relationships

`ImportJavaScriptSource()` creates an editable source dependency diagram from a local directory. An arrow means the source file contains a literal top-level import or re-export that matches a selected target file. Dashed arrows represent exclusively type-only declarations. A solid arrow includes a value or mixed declaration. This records source evidence prior to compilation or execution.

```python
from diagramengine import (
    ComposePublication, DependencyView, ImportJavaScriptSource,
    PublicationEditorialParams, PublicationParams, Save,
)

graph = ImportJavaScriptSource("repository/src", resolution="typescript")
paths = {node["metadata"]["source_path"]: node["id"]
         for node in graph["nodes"] if "source_path" in node["metadata"]}
entry = paths["index.ts"]
declared = [edge["id"] for edge in graph["edges"] if edge["source"] == entry]
scope = DependencyView(graph, declared, [entry], id="entry-point",
                       title="Entry-point declarations", prerequisite_end="target")
book = ComposePublication(scope["document"], PublicationParams(
    editorial=PublicationEditorialParams(
        context="Direct selected-source relationships from the public entry point."
    )
))
Save(book, "entry-point.diagram.json")
```

Install the optional `diagramengine[javascript-source]` extra to use the maintained Tree-sitter parsers. The native diagram can then be opened, styled, and published in either R or Python. MCP exposes `diagram_import_javascript_source`. In a workspace run `python -m diagramengine import-javascript-source src imports.diagram.json --resolution typescript`. Use repeated `--file` arguments or Python's `files` argument to select an explicit subset. The optional source intake is implemented in Python.

## Resolution and evidence

- The default `explicit` resolution matches exact relative source paths. It covers JavaScript, JSX, TS, TSX, and the `.mjs`, `.cjs`, `.mts`, and `.cts` variants.
- Opt into `typescript` to admit a single selected match among extensionless siblings and directory index files, or a single TypeScript source counterpart of a JS specifier. Exact selected paths take priority. Multiple alternatives stay unlinked, with the candidate paths available for review. This is an explicitly selected source convention. Use the project's compiler or bundler to establish its actual resolution.
- Each selected module has a stable relative-path identity and SHA-256 of its original UTF-8 bytes. Each connection retains all contributing declarations and their one-based lines and zero-based UTF-8 columns and byte ranges. The matching raw literal, including quotes, is available in `raw_specifier`. A diagram-level digest binds the selected paths and their file digests.
- Bare imports, unsupported URL or escape forms, out-of-scope relatives, dynamic import expressions, and CommonJS require calls remain in `unlinked_declarations`. The adapter does not evaluate expressions, resolve workspace aliases, consult package exports or configuration, load packages, or claim runtime behavior. Use [npm lock intake](NPM-LOCK-SOURCE.md) for the separate installation-declaration perspective.
- Each selection admits up to 512 source files, each at most 1 MB and up to 24 MB total. Discovery skips dot directories and the standard build and package-install directories. The parser refuses syntax it cannot parse. Review the file and line from the error, then supply an explicit file scope if that still answers the question. Unselected imports remain unlinked even when they are known to a compiler.

Use the same root convention, file scope, diagram ID, and resolution mode when refreshing. `RefreshPublication(previous, incoming, reviewed=reviewed)` retains approved edits according to [the native source-review workflow](MULTISCALE-PUBLICATION.md#refresh-and-review-a-source-change). File moves and renames create new path identities. Compare those as source changes.
