# ReportIntelligence 9.0 handoff — DiagramEngine

Base: `c98dd0e5e360d66d453e43d7f8fa7127c854002b` (tree `b66550f59c5749627074ad7afaa3056c1b93d9ff`). Main had not moved when this branch was published. Branch: `grok/ri90-slides-a11y`. Implementation commit `18455c73ce406fa528c0a44e10b61efab898b258` (tree `e3b4cf936bec2b7db99de4d51ea57a8169cda02a`). Version remains 8.0.0. Native diagram version remains 6. This does not claim Product-Ready 10.

## What is done

Accessible names on the authoring toolbar, and the `slides/1` composition API beside the qualified PowerPoint writer.

`drawing()` in `python/diagramengine/pptx.py` is the one spTree generator. `Export(format="pptx")` with no frame still writes the qualified hand-written package (byte-identical slide, custom XML, and presentation parts for the regression fixtures) and now also writes `<name>.slides.json`. It does not import python-pptx. `AddToSlide` and `Export` with `PptxFrameParams` or `SlideExportParams` insert that same drawing into a python-pptx slide, inside one component group, scaled uniformly into the frame.

R `Export(format="pptx")` stays the qualified `.de_pptx` writer. R `AddToSlide` validates natively and runs `python -m diagramengine.slides` (`DIAGRAMENGINE_PYTHON`, else `python3`, else `python`). The manifest records `executor: python`.

## Accessible names

Every button in the header, the tool row (including the 12 inside `de-tool-details`), and the selection bar has an `aria-label` equal to the action. Visible text `Front` is named `Bring selection to front`. `Back` is named `Send selection to back`. `aria-pressed` follows the Properties toggle. `aria-disabled` is `true` exactly when `disabled` is set. Space on the Align & layers summary toggles the menu because Chromium does not toggle `<details>` on Space by itself. Escape closes it and returns focus to the summary.

Automated browser driver: `tests/browser_accessible_names.js` (Playwright page function, not a human test). On a blank author mount it checked Chromium's accessibility tree for every exposed button, tab order through all 12 align actions once two nodes are selected, Enter and Space open, Escape returns to the summary, and focus stayed on `Check connector routes` after that action. Reader mode names `Focus selection`, `Fit`, and `Home`.

Automated Orca 46.1 + speech-dispatcher + AT-SPI 2.52 under `dbus-run-session` and Xvfb, Chrome `--force-renderer-accessibility`. The speech log announced `Screen reader on.`, `Accessible names - Google Chrome frame.`, and the editor status `Ready0 nodes | 0 connections | revision 0`. Further Tab delivery from Xvfb stayed in Chrome's own UI (bookmarks and the sign-in bubble), so Orca did not speak each toolbar button. Those names were read from Chromium's accessibility tree, which is the tree Orca uses. This is an automated session, not human acceptance.

## Slide contract

Constructors, identical in R and Python: `PptxFrameParams`, `SlideExportParams`, `SlideTargetParams`. Optional extra: `pip install diagramengine[slides]` (`python-pptx>=1.0.2,<2`). Without it, `AddToSlide` raises `SLIDES_UNAVAILABLE: install diagramengine[slides]`.

`AddToSlide(component, slide, PptxFrameParams, SlideExportParams=...)` accepts a python-pptx slide or, from R and Python, a `SlideTargetParams`. It does not add slides or change slide size. Shape ids start after the slide's current maximum. Names look like `DiagramEngine:flow:node:n:1` and `DiagramEngine:flow:node:s:1`. One `p:grpSp` is named `DiagramEngine:<id>:component`. Connector `stCxn`/`endCxn` ids are the ids written on that slide. Uniform scale is `min(frame / diagram)` in EMU; the manifest records `scale` and `placement`. `SlideExportParams.values` is ignored and listed in `not_represented`. A requested caption is listed as not represented because a diagram has no caption separate from its title. `title=True` draws the diagram title inside the frame. Non-inline images use the picture fallback or `SLIDES_UNSUPPORTED` / `SLIDES_PICTURE_REQUIRED`. Signed zero in the native document is kept in the custom XML text (`-0.0`). The package shell of the qualified `Export` path is still not python-pptx, so existing PowerPoint tests and `tools/inspect_pptx.py` keep their `DE node` names, group counts, and `customXml/item1.xml`.

## Tests

Isolated install: `/tmp/de-venv` via `pip install /workspace[slides]` plus Polars so the optional table tests run. Python 3.12.3, python-pptx 1.0.2, R 4.3.3.

```text
/tmp/de-venv/bin/python -m unittest discover -s tests -v
# 64 tests, OK, 0 failed, 0 skipped
Rscript tests/native.R
# 31 native R assertions passed
R_LIBS=/tmp/de-r-lib Rscript tests/performance_pptx.R
# 20 R optimization and PPTX assertions passed
node tests/model.mjs
# nativeValidation true
```

Without Polars, discover reports 3 errors in pre-existing tests that import Polars directly (`test_content6`, `test_ports7`, `test_waypoints`) and 2 skips. Those tests were not changed.

`tests/slides_conformance.py` passed inside that 64, including LibreOffice 24.2.7.2. Manifests from that run are the JSON files under the evidence directory used for the run (`structure.json`, `libreoffice.json`, `r-parity.json`). The venv does not import `uno` (it is bound to system Python). A separate automated UNO run with `/usr/bin/python3` and `python3-uno` loaded the deck, moved `DiagramEngine:flow:node:s:1` with `setPosition`, stored with filter `Impress MS PowerPoint 2007 XML`, and reopened a connector whose `stCxn`/`endCxn` ids were the renamed node ids `68` and `69`.

LibreOffice python-pptx edit: gap from the moved shape to the connector was 600000 EMU before Impress re-saved and 0 after. Impress rewrites numeric `cNvPr` ids and keeps the names and attachment indices. That is a target-application difference. LibreOffice is not Microsoft PowerPoint. No PowerPoint process was available.

## Connector glue

`endpoint` still picks the roundRect site from the port side: 0 top, 1 left, 2 bottom, 3 right. A left-to-right edge stays `stCxn` idx 3 and `endCxn` idx 1. The defect was the preset frame. Preset connectors leave along local +x. The vertical quarter-turn used the opposite flips, so the path start sat on the target and the path end sat on the source (the whole connector length, about 1.2–2.2 million EMU on a vertical stack). Backward curves used `curvedConnector3` with no adjust, so the tangent ran into the shape.

`edge` now turns flipH on for a vertical port when the target is not above the source, and flipV when the target is to the left. Path start is the source site and path end is the target site. A backward port, including a curve, uses a five-segment preset with negative `adj1` and `adj3` above 100000 so both legs leave the sites instead of crossing the nodes. Python and R write the same frame.

That changes qualified Export bytes for vertical connectors (the flip attributes; `rot` stays `5400000`) and for backward curves (`curvedConnector3` becomes `curvedConnector5` plus those adjusts). Forward horizontal curves stay `curvedConnector3` with an empty adjust list. No diagram-format change.

`tests/connector_glue.py` checks the written preset ends for LR, TB, and a mixed-port diagram, for `Export` and `AddToSlide`. Colinear detours keep a 0.25px cross-axis floor so the adjust stays inside the DrawingML int32 range; that floor is the 2500 EMU budget. The same test moves each node with UNO `setPosition`, saves with the Impress PowerPoint filter, reopens, and requires every connector end within 12000 EMU of the documented site. Measured reopened glue was 180 EMU on LR curves, TB orthogonal, and the mixed diagram. Before this fix a top-to-bottom stack was already off by the connector length, and a move left the preset corner on the moved shape behind by the move (about 595000–628000 EMU here). LibreOffice 24.2 still does not rewrite that preset corner when `setPosition` moves a shape — connectors authored inside Impress behave the same way — and reopening snaps to the glue id. LibreOffice is not Microsoft PowerPoint.

## Format

No diagram-format change. Documents from the e8fa8634 era still open through the existing version 1–6 upgrade. Qualified `Export(format="pptx")` bytes change only for the vertical flip pair and for backward curves, as described above. Forward horizontal packages keep their connector preset bytes. New files beside a deck are `<name>.slides.json` and the existing `<name>.diagram.json`.

## What is next

ReportIntelligence composes with `AddToSlide` and reads `slides/1` manifests. It should treat the qualified `Export(format="pptx")` package as the unchanged one-diagram download and the python-pptx path as the composition path. Re-check main before rebasing; do not force-push.

## Reproduce

```text
npm ci && npm run build
python -m venv /tmp/de-venv
/tmp/de-venv/bin/pip install '.[slides]' 'polars>=1'
/tmp/de-venv/bin/python -m unittest discover -s tests -v
R CMD INSTALL -l /tmp/de-r-lib .
DIAGRAMENGINE_R_LIBRARY=/tmp/de-r-lib DIAGRAMENGINE_PYTHON=/tmp/de-venv/bin/python Rscript tests/native.R
```
