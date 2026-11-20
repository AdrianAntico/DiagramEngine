# Diagram Python project declarations

Use `ImportPythonProject()` to inspect a local `pyproject.toml` with a static `[project].name`. The view shows how the manifest declares installation requirements, developer groups and commands. It keeps exact declaration strings, array indexes and TOML keys, plus a SHA-256 of the original UTF-8 file. A dependency arrow is a declaration. Conditional markers, available versions, installed distributions, build and runtime behavior are outside this view.

Install the optional `diagramengine[python-project]` extra for requirement parsing and Python 3.10 TOML support. The resulting native values use the same R and Python diagram and editing APIs. R can open these diagrams and reconstruct them from generated R source. Manifest parsing is available directly from Python, CLI or MCP.

## Choose a useful view

| View | Included declarations |
| --- | --- |
| `all` | All supported declarations |
| `requirements` | Installation requirements and local development groups |
| `installation` | Runtime requirements, installable extras and build prerequisites |
| `development` | Local dependency groups and their explicit include declarations |
| `entry_points` | Console commands, GUI commands and entry-point groups |

Call the importer on the same file for several views. By default, each view has its own stable page identity. Nodes and edges retain their identities when they appear in more than one view. A numeric `id` stays numeric if supplied explicitly.

```python
from diagramengine import Arrange, DiagramDocument, Export, ImportPythonProject, Save

pages = [
    Arrange(ImportPythonProject("pyproject.toml", view=view))
    for view in ("installation", "development", "entry_points")
]
book = DiagramDocument(pages, title="Python project release")
Save(book, "project-release.diagram.json")
Export(book, "project-release.html", mode="reader")
Export(book, "project-release.pptx")
```

Use `ComposePublication()` to divide a dense native view into an overview, detail pages and an exact appendix. Use `RenderPreview()` or `ComparePreviews()` to compare at the intended size before selecting an editable result. `RefreshPublication()` updates a prior book from the next imported manifest and reports changes and conflicts. For a single native diagram, use `ReconcileRevisions()` with the saved base, reviewed copy and incoming diagram. [Multiscale publication](MULTISCALE-PUBLICATION.md) · [Rendered review](AGENT-VISUAL-REVIEW.md)

```powershell
python -m diagramengine --workspace . import-python-project pyproject.toml commands.diagram.json --view entry_points
```

MCP exposes `diagram_import_python_project` with an explicit relative `path`, enumerated `view`, and optional document ID and title. The result is an ordinary editable native diagram. `Discover("ImportPythonProject")` returns the installed Python signature.

## Evidence and limits

- Each requirement edge groups declarations for one source scope and normalized distribution. Multiple version clauses, requested extras and markers stay separate in the exact declaration array. No dependency is installed or resolved. Standard distribution names use Python normalization. Group names normalize for inclusion and stable identity. Installable extras and local groups with the same name remain distinct objects.
- A local `include-group` becomes a separate connector to the declared group. The importer leaves individual declarations where they were written. Absent groups, cycles, and unsupported records refuse. Plugin targets and build backends are literal module or object references. Commands require `module:object`.
- Dynamic project fields are listed by name. The importer does not read their implementations, build anything, execute commands or import project modules. Tool-specific tables such as Poetry, tox, Hatch and uv are outside scope.
- Direct URL requirements retain the declared distribution, source pointer and an explicit review observation. The URL and any credentials are withheld from native artifacts. Backend search paths are never accessed or copied. The exact source hash still binds these observations to the supplied file.
- Import accepts one regular local `pyproject.toml`, up to one million bytes and 1,000 supported declaration records. Symlinked and network paths refuse in the direct API. View filters select displayed declarations after validating all supported fields. Very large views may benefit from publication pagination.

[PyPA project metadata](https://packaging.python.org/en/latest/specifications/pyproject-toml/) · [Local dependency groups](https://packaging.python.org/en/latest/specifications/dependency-groups/) · [Entry-point declarations](https://packaging.python.org/en/latest/specifications/entry-points/)
