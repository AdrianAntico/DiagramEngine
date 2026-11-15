# Unified Studio migration

The standalone app owns diagram authoring, project persistence and native diagram publication. DiagramEngine retains its general-purpose native diagram model, document workflows, R and Python APIs, and browser editor. An embedding host owns the surrounding layout, artifact identity, revision and durable storage.

The integrated analytical authoring snapshot is commit `8a7347d2e06315ceed4f50a9e9d9c879798366da`, tree `7ca7a842fddae35ca1be4d8472f6d709cc3de175`. Its full Studio source, tests, showcase and build instructions can be recovered with `git archive 8a7347d2e06315ceed4f50a9e9d9c879798366da studio`. This is historical source and is outside the standalone build.

| Former Studio capability | Snapshot location | Future integration boundary |
| --- | --- | --- |
| Analytical board pages, placement, dashboard layout, linked selection and publication | `analytical.mjs`, `board-layout.mjs`, `board-history.mjs` and board paths in the shell, project store, runner and CLI | Report or application host |
| Plot authoring and retained plot edits | `plot-editor.js`, `plot-authoring.mjs`, `native-r-plot.mjs`, `retained-plot.mjs` | PlotEngine authoring in the host |
| Table and text authoring | `table-editor.js`, `text-editor.js`, `retained-table.mjs` | TableEngine or TextEngine authoring in the host |
| Owner transactions and analytical PowerPoint | `native-authoring.mjs`, `native-driver.mjs`, `native-r-slides.mjs`, board export paths in `runner.mjs` | Host composition and publication |
| Examples and verification | `showcase/`, `tests-native.mjs`, `NATIVE-AUTHORING.md` `ACCEPTANCE.md`, `BACKLOG.md`, and board cases in `tests.mjs` | Historical evidence |

Keep analytical project files intact. Use the original Unified Studio build to recover their diagrams and analytical content separately before opening an extracted diagram in the standalone editor.

Existing screenshots remain in the historical source and current docs image directory. The old analytical application, local dashboards, and fixtures can be run from an isolated checkout of the preserved commit with its original dependencies.
