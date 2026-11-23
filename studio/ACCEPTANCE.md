# Diagram Studio acceptance

The [current release assessment](../docs/qualification/STUDIO-FINAL-RELEASE.md) covers the installed application, held-out results, regressions, and clean-machine and human acceptance procedures.

[Product experience](PRODUCT-EXPERIENCE.md) covers the current packaged Windows startup, manual authoring, viewport, and image-draft changes.

## Desktop workspace

Starting source `3d0adcdf02298085a85806ec6b4d8393821e6b9d`, tree
`ad46e760db9668d467b00ac07c1f345a286b1683`.

The Windows portable workspace was exercised in a hidden Electron 45.3.2
BrowserWindow. The driver used Electron's native content-size API, with
emulated 1.25 device scale. It captured standard, wide, short, narrow,
expanded Properties, Code, Split and Compare views. At the standard
1,362 × 862 CSS pixels the workspace viewport measured 726 pixels high and
the canvas 400 pixels high after the native toolbar and surrounding controls.
At 1,742 × 902 the canvas measured 440 pixels high. At 591 × 722 the
inspector stacked after the canvas. The tested heights also included 422
pixels. Definite overflow used the workspace scrollbar and the inspector and
toolbar exposed their content without independent scroll containers.

The native editor instance, authored diagram, revision, viewport, selected
node and unapplied title stayed equal through window changes. A real pointer
drag and keyboard input resized the Properties boundary. The outer divider
resized side-by-side panes and vertically stacked panes. Expanded sections,
mode and divider preferences were rehydrated from the same profile through a
renderer reload. Resizing changed no diagram revision.

The matching portable Python runtime was verified against the packaged editor
asset. The hidden desktop workflows covered native node/edge editing,
dragging, Undo/Redo, exact JSON save/reopen, source generation, Python rebuild,
PowerPoint export and the browser embedding seam. Compare imported a reference
image, wrote a handoff, checked the original receipt, and adopted an exact native
nested architecture. Sixteen Studio unit tests and the focused installed R
authoring and retained-state checks passed. Installed R, installed Python and
the packaged editor matched at the runtime asset boundary. The portable workflow
emulates file pickers. Screen readers, physical multi-monitor DPI changes,
visible OS-maximized state, human task timing and a clean Windows machine
remain separate verification. At narrow widths Studio preserves the authored
viewport, so the drawing can land outside the visible canvas. **Fit** is the
explicit way to regain the whole view.

An independent review assessed the tested Windows workspace and portable
build workflow at **8/10**. The assessment is scoped to that workflow.
Overall Studio and DiagramEngine readiness and competitive productivity
remain unscored.

[Competitive matrix and frozen tasks](DESKTOP-COMPARISON.md)

## Standalone baseline and retained workflows

The standalone editor and browser host were exercised with packaged Electron 45.3.2 on Windows. Test windows remained hidden. The harness substituted file pickers and trust confirmation. Canvas interactions, native rendering, file writes, and Python execution ran through the packaged app.

| Coverage | Verification |
| --- | --- |
| Standalone and Python-only | The packaged app opened directly in Diagram. Its distribution contained no R runtime, PlotEngine, TableEngine, or TextEngine package. Diagram, Code, Split, and Compare were available. Board controls and frames were absent. |
| Desktop and narrow | Created a node and an orthogonal connection, moved a node by dragging, used Undo/Redo, generated and rebuilt Python, saved and reopened the native project, and exported PowerPoint with both companion files. The deck contains nine native shapes and five native connectors attached at both ends. At a 536 CSS-pixel viewport Split retained code and canvas without page-level horizontal overflow. |
| Browser embedding | A separate hidden Chromium window loaded the browser adapter and one native editor. Create, retained edit, validation, save request, reopen, SVG, and reader mode worked. Stale and read-only edits were refused. Focused values included negative zero and the next binary64 value above one. |
| Native regressions | 15 Studio tests, 31 installed R native assertions, 27 bundled Python native tests, and 14 additional installed Python document, precision, and PowerPoint tests passed. The Studio CLI also rebuilt the exported six-node, five-edge example from generated R and recovered the same canonical model. |

## Reproduce the focused checks

```powershell
node studio/build-windows.mjs C:/path/to/new/portable C:/path/to/runtime --python-only
node --test --test-concurrency=1 studio/tests.mjs
node studio/verify-workspace.cjs C:/path/to/new/portable C:/path/to/evidence
node studio/verify-desktop.cjs C:/path/to/new/portable C:/path/to/evidence
```

With the matching bundled interpreter, run `studio/verify-task-fixtures.py`
with a new evidence directory to execute the three programmatic task witnesses.
`studio/verify-reference-workspace.cjs` verifies the guarded reference
adoption with the portable folder, an evidence directory, a PNG reference,
and the generated architecture JSON. `studio/verify-direct-reconstruction.cjs`
exercises clipboard intake, drag/drop, progressive native conversion, cancellation
with a draft, node and connector editing, undo/redo, and fresh-process reopen in
hidden Electron. It injects a test bitmap into the clipboard adapter to preserve the
workstation clipboard. Dense inputs exercise a partial draft or an explicit refusal
with the original reference and active diagram preserved.

The optional hidden desktop test needs Playwright resolvable from Node. Set `DIAGRAMENGINE_PLAYWRIGHT` to the module directory if it is installed outside this checkout. Put the evidence directory outside the source checkout and create it first. The test uses a separate Studio profile and writes a project, PowerPoint deck, and screenshots.

The [installed package instructions](../docs/TESTING.md) describe the broader native suites. The full cross-engine acceptance matrix from the former application is preserved at the commit recorded in the [migration notes](migration/README.md). Native Windows file picker behavior, a clean Windows machine, screen readers, and manual PowerPoint operations were outside this bounded run.

## Authoring and Office continuation

The [current continuation](../docs/qualification/AUTHORING-OFFICE-CONTINUATION.md) records three complete ordinary browser workflows in Diagram Studio, diagrams.net and Excalidraw, plus one official React Flow Playground browser-persistence witness. It distinguishes automated operation from independent human timing and native screen-reader qualification.

A reproduced viewport-settlement refusal is corrected for slide previews and bulk formatting. Nineteen-node grouped layout and typed-identity bulk-edit checks preserve native values, history and fresh-process restoration. Explicit layout plus selected font editing produces 18.52-pixel minimum labels in the three tested 1080 ? 608 figures. PowerPoint 16.0 application edit/SaveAs/reopen checks preserve the asserted native objects and changed attachments in two decks.

The twenty-figure routing continuation removes measured group-heading intersections and automatic shape-collision records, preserves authored pins and exact native values, and checks retained header/font edits against fresh mounts. Two disjoint shared-channel pairs remain. The continuation records the measured additional routing CPU cost and the independently executed source regressions.

Interactive workstation testing is authorized. Studio and PowerPoint launch and expose Windows accessibility trees. After the user closed Narrator's higher-integrity dialog, Studio keyboard commands resumed. Capture geometry and native Save As input-cache problems remain recorded in the continuation. Specialized screen-reader testing follows core product work. Unfamiliar-user effort, manual Office UI and clean-machine qualification remain open. Product-Ready 10 remains unqualified.

The current core route workflow removes the two measured shared-channel pairs in the twenty-figure portfolio. Find now presents named shape/collinear routing issues and an explicit automatic-routing repair with stale, read-only and layer guards. Packaged checks verify exact edge isolation, project Undo/Redo, save/reopen, pagination, lock behavior and narrow layout. See the continuation for geometry limits and measured CPU costs.

## Grouped publication from Studio

PowerPoint export offers Single diagram or Overview and group details when the diagram has two through eight top-level groups and no ungrouped roots. The latter produces a native multi-page document, editable deck and HTML reader without changing the Studio project. All declared layers must be visible; visible locked layers are supported.

Two actual packaged exports of the nineteen-node telemetry diagram, using light and Ink presentation, produced eight pages each. All sixteen reader pages rendered in Chrome with one retained editor per document. At a 1080 by 608 publication frame the overview's minimum fitted label measured 17.20 pixels and detail pages 22.40 to 25.60 pixels. The exact original appendix remains 4.36 pixels at that size: its purpose is preservation and inspection, not a readable single-slide replacement for the details.

Five installed Python publication cases and seventeen Studio tests passed. Installed R and Python reconstructed both exported books exactly. Structural inspection verified native shapes, groups and attached connectors on every slide, unique slide object IDs and an exact embedded native document. Existing-file and hidden-layer refusals preserved the project and existing output bytes. See the continuation for Office checks, artifact identities and transaction boundaries.

```powershell
node studio/verify-group-publication.cjs PORTABLE EXTERNAL_EVIDENCE GROUPED_NATIVE_JSON
```


### Viewing frames and explicit reflow continuation

The existing protected-layout acceptance remains valid. `verify-publication-frames.cjs` adds actual packaged checks for keyboard activation of the unchecked-by-default reflow option, portrait/square selection, exact non-geometry preservation, stale refusal, same React Flow instance, project Undo/Redo, Save/Open, source export and a 420 ? 650 dialog with no horizontal overflow. `tests/slide_frames.mjs` covers four viewing frames, typed/mixed-direction edges, cancellation and invalid options. `tools/verify_publication_frames.mjs` records bounded model-corpus evidence separately from browser rendering.

Nested portrait estimates improve 7.8 ? 14.1 px; pipeline 6.2 ? 17.9 px. The former is still below the 16 px caution. Installed R/Python execute the generated geometry and preserve native values through Save/Open and PowerPoint export. This is not independent human or competitive-editor acceptance. See [the evidence record](../docs/qualification/CORE-QUALITY.md).


### Unrelated crossings and rendered compactness

Route review distinguishes unrelated orthogonal intersections from shared channels and shape collisions. `verify-caption-strokes.cjs` verifies the named crossing, keyboard focus, read-only state, targeted caption repair, stale refusal and project history. `tests/route_review.mjs` checks typed IDs, duplicate bend-point deduplication, shared-endpoint exclusions and each work limit. Both packaged drivers assert that every owned window remains hidden. The optional final argument to `verify-publication-frames.cjs` specifies the minimum rendered proposal label size; the maintained nested fixture uses 13 px and currently measures 14.1 px. Node font estimates are not treated as rendered acceptance.


### Discoverable night mode

The appearance toggle is now visible in the top bar and discoverable through Commands. Startup resolves its existing local preference before CSS, with an operating-system default for a first launch. CodeMirror uses its native dark-theme compartment and explicit readable token colors; the former light editor override is removed. Inspector, toolbar and dialog surfaces use the workspace preference while artwork and exports retain native styling.

`verify-night-mode.cjs` exercises keyboard toggling, command discovery, unchanged source/native document, clean project/revision preservation, save/open across a fresh process, early initialization, hover colors and a 420 ? 650 viewport without horizontal overflow. Six measured text/surface pairs exceed 4.5:1; this is focused contrast evidence, not comprehensive accessibility certification. Every owned test window stays hidden. Existing Studio tests pass 17/17. Earlier driver assumptions about unscoped option counts and automatic reopening were corrected against actual behavior; original failures remain preserved.


The trusted Studio bridge now validates a dark/light appearance request and applies Electron's process-local native theme and window background. It does not modify Windows settings or project state. Hidden application tests confirm the native theme becomes dark, invalid values refuse, and the saved project/revision remains unchanged. Native title-bar pixels remain dependent on Windows and were not captured in this background run.


### Quiet default anchors

`quiet_ports_fixture.py` prepares an installed-package witness; `quiet_ports_fixture.R` renders the same prepared native input through installed R. `browser_quiet_ports.js` checks passive visibility, authored ports, hover, keyboard focus, selection, actual drag creation, visible routed geometry, typed endpoints, Undo/Redo and Save/Open with a retained instance. Signed zero and supplied binary64 metadata stay exact. Default anchors use opacity rather than removing measurable geometry.

### Explicit publication typography

The separately enabled text-size proposal uses existing native label fitting and style fields. Installed Python/R browser checks cover nested groups, organization and ERD compartments with exact non-authorized fields, retained editors, actual Apply, Undo/Redo and native reopen. Final nested portrait output measures 20.8 fitted px at a 24 native px minimum, versus 14.1 px with layout-only reflow. Hidden Studio additionally verifies protected defaults, reset-to-authored sizes, stale refusal, project save/reopen and a 420-by-650 dialog with accessible footer. Thirty-two installed Python tests, 31 R native assertions and 17 Studio tests pass; dependencies are reused. See [the evidence and limitations](../docs/qualification/CORE-QUALITY.md). Native PowerPoint structure is checked for the new proposal; no new Office application or manual editing claim is made.

### Reattaching an existing connection

After building the JavaScript runtime and Studio, create a grouped typed-port fixture with an installed DiagramEngine Python package and run the Windows Electron check:

```powershell
python studio/fixtures/reattach-metrology.py EXTERNAL_EVIDENCE/metrology-before.json
node studio/verify-reattach.cjs CHECKOUT EXTERNAL_EVIDENCE EXTERNAL_EVIDENCE/metrology-before.json
```

Set `DIAGRAMENGINE_PLAYWRIGHT` to an installed Playwright module and `DIAGRAMENGINE_PYTHON` to the interpreter used for the fixture with DiagramEngine's slides dependencies. The run checks Commands and keyboard context access, dock-independent editing, typed-ID selection, port capacity and layer guards, cancellation, undo/redo, fresh-process project reopening, and SVG, source and editable PowerPoint exports. All owned test windows stay hidden. Pass `baseline` as the fourth argument to run the matched Properties workflow against the predecessor checkout.
