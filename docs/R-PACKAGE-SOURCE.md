# R package declarations to editable diagrams

Import `DESCRIPTION` files from prepared local R source releases. In a dependency diagram, an arrow points from a package to the package or R runtime named in its declaration. The connector's caption identifies the declaration field. Each connector retains all matching literal clauses, including repeated constraints on a package or the R runtime.

```python
from diagramengine import Arrange, Export, ImportRPackageSource, Save

source = ImportRPackageSource(
    "release-source",
    ["dplyr/DESCRIPTION", "tibble/DESCRIPTION", "vctrs/DESCRIPTION", "rlang/DESCRIPTION"],
    fields=["Imports"],
    include_uninspected=False,
    title="Declared imports between selected tidyverse packages",
)
diagram = Arrange(source)
Save(diagram, "r-imports.diagram.json")
Export(diagram, "r-imports.html", mode="reader")
```

Choose any of `Depends`, `Imports`, `LinkingTo`, `Suggests`, or `Enhances`. Omit `fields` to read all five. A separate connector represents each declared category between the same pair. The importer preserves the category because the fields describe different relationships. The graph does not interpret a suggestion or enhancement as a required installation, and it does not check whether supplied versions satisfy recorded constraints.

By default, a declared name without a selected `DESCRIPTION` appears as a reference-only node. Its installed version remains unknown. R runtime requirements have a separate source kind. Use `include_uninspected=False` to keep only the supplied packages on the canvas. Omitted relationships then remain in the source package's `unshown_dependencies` metadata. Use `DependencyView` when you need to follow specific edges through an existing graph.

Pass relative `DESCRIPTION` paths explicitly for nested packages. With no file list, the adapter reads a `DESCRIPTION` at the source root when present. Otherwise, it checks immediate child directories. A source root can contain at most 128 selected files of 128 KiB each, with at most 4,096 declarations and 512 graph nodes. Choose one source file per package name.

```powershell
python -m diagramengine --workspace . import-r-package-source release-source r-imports.diagram.json --field Imports --selected-only
```

The equivalent MCP operation is `diagram_import_r_package_source`. Set `source_root`, optional `files`, `fields`, and `include_uninspected` just as in Python. The standard layout, review, render, and native revision tools work on the same value. The source adapter runs in Python. R can open, edit, and reconstruct the native diagram and export its editable PowerPoint.

Each inspected file has a relative path, byte count, exact SHA-256, package name and spelled version. Dependency evidence retains the literal clause with continuation whitespace, the parsed operator and version spelling, and a one-based inclusive source line span. The parser reads these ASCII declarations while leaving unrelated field values untouched. It refuses malformed dependency clauses, ambiguous inspected fields or multiple DCF records. Package names and declared edge categories give stable native IDs across source revisions. The adapter does not install or load packages, interpret `Authors@R`, infer dependencies from NAMESPACE or R code, read package repositories, or claim that the diagram describes runtime behavior. [Writing R Extensions](https://cran.r-project.org/doc/manuals/r-release/R-exts.html#Package-Dependencies) · [R's DCF rules](https://stat.ethz.ch/R-manual/R-devel/library/base/html/dcf.html)

## Verified release sources

The installed agent workflow read `DESCRIPTION` bytes from five archived CRAN releases. The 141 declarations matched R's independent `read.dcf` field values. The focused imports view kept ten editable connectors with their source evidence. Explicit publication reflow and native route refinement raised the smallest observed label from 9.34 to 39.79 CSS pixels at the same 1,600 by 900 frame. The final render had no clipped, covered, undersized or low-contrast labels. Three crossing pairs and several displaced constraint captions remain. [dplyr archive](https://cran.r-project.org/src/contrib/Archive/dplyr/) · [pillar archive](https://cran.r-project.org/src/contrib/Archive/pillar/) · [rlang archive](https://cran.r-project.org/src/contrib/Archive/rlang/) · [tibble archive](https://cran.r-project.org/src/contrib/Archive/tibble/) · [vctrs archive](https://cran.r-project.org/src/contrib/Archive/vctrs/)

![Editable imports among five CRAN releases in the installed Chromium renderer](qualification/agent-first/dplyr-package-declarations.png)

Generated R and Python reconstructed the native view exactly. The editable PowerPoint files retained matching attachments for all ten connectors. The scripted workflow ran without manual diagram edits. To reproduce it, pass a folder holding the five pinned `DESCRIPTION` files and a fresh output directory to `python tools/verify_agent_r_package_workflow.py INPUT OUTPUT`. The driver checks the exact file digests before starting MCP.

A follow-up compared caption-only refinement with publication reflow. Both preserved the exact declarations and ten connector identities. [Four actual caption variants](qualification/AUTONOMOUS-VISUAL-ENGINEERING.md#keep-r-package-version-captions-associated-with-their-routes)
