# DiagramEngine 4.0 - visual authoring and export fidelity

Baseline: `68a69dd1a6ab7ca07cc40f93b528d4a8bd215369`, tree `2c4f76f2c897a19169cf4ec4ffee498db4ef6964`.
The final publication commit is identified by this document's containing Git revision. No other package's production source was changed.

## Corrected findings

| Finding | Cause and implementation | Actual evidence |
|---|---|---|
| Dragged captions disappear outside PowerPoint | The old canvas considered nodes alone. Both exporters now use the same caption rectangles for object placement and canvas bounds, including nested-group world coordinates and negative offsets. Original geometry is unchanged. Caption boxes reserve conservative wrapped-text height. | The same fixture opens in installed Microsoft PowerPoint: parent has two off-slide captions; both final R/Python exports have zero. Four native nodes, two attached connectors, one group and two editable captions. Direct caption text, nested-node position and fill editing are verified by `tools/verify_export4.ps1`. |
| Multiple diagrams interfere through SVG identities | Live mounts already had separate scopes. Static exports used global `de-shadow`, node-based clip IDs and edge-based marker IDs. Each SVG export now has a fresh safe scope for all definitions and references, even repeated copies of the same document. Canonical identities are unchanged. | Parent: seven duplicate IDs and 11 cross-SVG references. Candidate: three exports, zero duplicates, all 33 references resolve inside the correct SVG. Actual browser-rendered combined output and a PDF were inspected. |
| Explicit Fit loses manually moved captions | Fit/Home previously considered nodes only. They now include captions through the same canonical endpoints, route anchors and offsets. | Physical caption drag, Fit at 1440/768/390, retained native flow and exact unaffected nodes/companion; all caption rectangles inside the canvas. The existing phone Properties toggle exposes the canvas beneath its overlay. |
| Caption precision editing needs keyboard access | Arrow/Shift-arrow move one/ten diagram pixels in one undoable transaction per key. Native portal lifecycle restores caption focus until ordinary pointer/focus navigation. | Two sequential physical key commands, exact undo/redo, physical drag, native instance preservation and literal code export. No fake paint acknowledgments. |

These reproductions implement the reported failure classes on a new maintained public fixture; they are not represented as Dots' unavailable original browser recordings. SVG export definition IDs are intentionally fresh, while native diagram/node/edge identities and PowerPoint semantic object names remain stable.

## Installed qualification

- Windows, Python 3.12.6 and R 4.5.2; existing dependencies reused, not a new cross-platform dependency campaign.
- **33 installed Python unit tests passed**, including positive/negative caption offsets, slide bounds through group transforms, Office-size refusals, exact embedded model, unique native object IDs and attached endpoints.
- **71 R checks passed**: native 31, authoring 7, source generation 8, prior export/performance invariants 20, new export invariants 5. R locale startup warnings are retained; they did not fail execution.
- Eight Python source/wheel/install files and four paired R/Python runtime assets match exactly. Thirty-nine R function body/formal bindings match installed functions. Shared template and schema bindings pass.
- Existing bundled model tests pass: typed identities, grouping/ungrouping world positions, nested duplication, explicit layout, repeated layout stability, containment, clipboard IDs and structured refusals.
- Maintained real Chrome retained-embedding, security and blank-authoring drivers pass: targeted Update, unchanged companion DOM/model, stale revision refusal, selection, theme changes, grouping, native layout, explicit Destroy/remount, read-only keyboard protection and literal markup/duplicate-key refusals.
- Final-wheel browser fixture passes physical caption drag, keyboard movement, undo/redo, SVG export/reference inspection, 1440/768/390 resizing and exact exported standalone HTML reopen. Installed R exports render at 1440/390 with the exact binary64 metadata witness and no horizontal document overflow.
- Browser-generated R and Python constructors reconstruct the exact edited native document. The double `1.0000000000000002` remains little-endian `010000000000f03f`. R and Python original fixtures compare equal through their public Open APIs. Exact numeric strings remain exact strings.
- PowerPoint actually opens, renders, edits and saves the R/Python artifacts. Structural inspection verifies eight mappings (four nodes, two edges, two captions), nested groups, unique object IDs, exact embedded original source and valid endpoint references. Save/Open native companions remain the authoritative original, not reverse imports of Office edits.

## Visual evidence and reproduction

![Current architecture editor](../images/architecture-4-editor.png)

The hero is correctly labeled **Publication service architecture**. All four current gallery screenshots were regenerated by executing the existing examples with the final installed 4.0 wheel. Their native diagram inputs were not cosmetically changed. Historical screenshots and the complete predecessor README remain under [history/3.0](../history/3.0/README.md). Current screenshot hashes are in [4.0-assets.json](4.0-assets.json).

| Same prepared caption fixture | Actual Microsoft PowerPoint rendering |
|---|---|
| Parent: two off-slide captions | ![Parent PowerPoint clipping](../images/powerpoint-before-4.png) |
| Candidate: both captions present | ![Current PowerPoint captions](../images/powerpoint-4.png) |

- [Python public fixture](../../examples/export-fidelity-4.py), [R public fixture](../../examples/export-fidelity-4.R).
- [Python deck](../examples/fidelity-4-python.pptx), [R deck](../examples/fidelity-4-r.pptx); preserve their adjacent `.diagram.json` companions.
- Install each package externally, run its example in an output folder, then run `powershell -File tools/verify_export4.ps1 -base <output-folder>` with Microsoft PowerPoint available. `-IncludeParent` additionally checks a separately prepared `parent/python.pptx`.
- Run `python -m unittest discover -s tests -p 'test_*.py' -v`; set `DIAGRAMENGINE_EVIDENCE` to an existing external directory and run the five R test scripts. `node tests/model.mjs <maintained-model-fixture.json>` runs from repository root.
- Serve the generated example folder on loopback. The CLI-driven `tests/browser_excellence4.js` starts from that origin, uses the generated two-diagram fixture, and downloads actual edited code/model/SVG/HTML outputs. Existing `tests/browser_embed.js`, `browser_security.js` and `browser_authoring2.js` retain their documented fixture requirements.

## Host integration note for Dots / ReportIntelligence

Consume the updated DiagramEngine assets/package and retain the exported SVG definition IDs and references unchanged. No RI production correction is needed for the reproduced global-ID defect. A host that rewrites IDs must rewrite every corresponding fragment reference consistently. Host SVG publication must also fit intrinsic SVG dimensions into its printable container (for example `max-width:100%; height:auto`); raw oversized SVGs can extend past a physical PDF page even when their native viewBox includes the full diagram. That page-layout responsibility is separate from identity isolation and is not claimed as a new RI qualification. The initial unconstrained PDF reproduction is retained and its right-edge clipping is disclosed.

## Remaining limitations

- Native Office routing/font metrics can differ; captions are independent text boxes and do not follow later connector edits. Conservative label sizing is not exact browser/Office text-metric equivalence. Custom port offsets still use native side sites; native groups and attachments are preserved.
- The 56-inch Office canvas limit now includes captions and refuses extreme offsets. This does not clamp or silently move the original graph.
- Explicit Fit/Home include captions. React Flow's small built-in fit-view control still uses node bounds. Very spread-out or dense diagrams require zoom/pan for readable text; fitting all content is not a readability/collision-free guarantee. On a phone, Properties is an intentional scrollable overlay.
- No speculative PowerPoint reverse import, new diagram model, layout authority or external dependency was introduced. Signed-zero textual spelling in browser numeric JSON remains outside the existing contract; use exact strings where required.
- No new speed, cross-platform, full-accessibility or independent certification claim. Historical performance is preserved separately rather than presented as a fresh 4.0 measurement.

## First failures retained

Unsupported punctuation in an initial test ID correctly refused; the fixture was changed to an admitted ASCII ID. File URLs were blocked by the CLI, so the owned loopback fixture server was used. An inline CLI parser failure was avoided with its supported `--filename` option; its VM disallowed filesystem dynamic import, so outputs use real browser downloads. Keyboard focus failures led to the native portal-effect correction; an interleaved viewport/undo run was corrected by waiting for the actual viewport transaction. An intermediate JSX delimiter build failure was corrected before final packaging. R harness BOM and PowerPoint forward-slash output paths were corrected without relaxing product guards. The model driver initially received the wrong fixed-shape fixture and later the wrong cwd; both original failures are retained alongside the successful unchanged driver. The first PDF page probe requested page four of three; the actual third page was rasterized and inspected. All final tests above use the actual final installed runtime, not these failed intermediate runs.
