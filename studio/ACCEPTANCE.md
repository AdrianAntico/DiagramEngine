# Diagram Studio acceptance

The standalone editor and browser host were exercised with packaged Electron 45.3.2 on Windows. Test windows remained hidden. The harness substituted file pickers and trust confirmation. Canvas interactions, native rendering, file writes, and Python execution ran through the packaged app.

| Coverage | Verification |
| --- | --- |
| Standalone and Python-only | The packaged app opened directly in Diagram. Its distribution contained no R runtime, PlotEngine, TableEngine, or TextEngine package. Diagram, Code, Split, and Compare were available. Board controls and frames were absent. |
| Desktop and narrow | Created a node and an orthogonal connection, moved a node by dragging, used Undo/Redo, generated and rebuilt Python, saved and reopened the native project, and exported PowerPoint with both companion files. The deck contains nine native shapes and five native connectors attached at both ends. At a 536 CSS-pixel viewport Split retained code and canvas without page-level horizontal overflow. |
| Browser embedding | A separate hidden Chromium window loaded the browser adapter and one native editor. Create, retained edit, validation, save request, reopen, SVG, and reader mode worked. Stale and read-only edits were refused. Focused values included negative zero and the next binary64 value above one. |
| Native regressions | 15 Studio tests, 31 installed R native assertions, 27 bundled Python native tests, and 14 additional installed Python document, precision, and PowerPoint tests passed. The Studio CLI also rebuilt the exported six-node, five-edge example from generated R and recovered the same canonical model. |

## Reproduce the focused checks

```powershell
npm --prefix studio ci
npm --prefix studio run build
node --test --test-concurrency=1 studio/tests.mjs
node studio/package-windows.mjs C:/path/to/new/portable C:/path/to/runtime --python-only
node studio/verify-desktop.cjs C:/path/to/new/portable C:/path/to/evidence
```

The optional hidden desktop test needs Playwright resolvable from Node. Set `DIAGRAMENGINE_PLAYWRIGHT` to the module directory if it is installed outside this checkout. Put the evidence directory outside the source checkout and create it first. The test uses a separate Studio profile and writes a project, PowerPoint deck, and screenshots.

The [installed package instructions](../docs/TESTING.md) describe the broader native suites. The full cross-engine acceptance matrix from the former application is preserved at the commit recorded in the [migration notes](migration/README.md). Native Windows file picker behavior, a clean Windows machine, screen readers, and manual PowerPoint operations were outside this bounded run.
