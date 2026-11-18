# Competitive core-quality engineering

Baseline: `ffdab2a3920ef2d89c6dc70bea92f2728d219b40`. This record separates native correctness, actual rendered output and competitive limitations. Product-Ready 10 is not established by these results.

## Actionable caption placement

Studio's **Check connector routes** now includes **Caption placement**. Named findings identify intersections with shapes, group headings and other captions. Select a finding to frame its native connection; **Separate this caption** changes only that caption's offsets through the existing operation. Stale content, reader mode and locked/hidden layers prevent repair. The default separation action also leaves locked or hidden captions untouched; explicitly choosing one refuses.

Review uses measured mounted caption boxes where available, with native text estimates for unmounted captions. It is bounded to 500 captions and 100,000 pair/obstacle checks, with explicit incomplete status. It does not certify absence of text/stroke intersections, arbitrary group containment or publication readability. Temporary findings do not create another document authority.

The explicit separation search first considers nearby obstacle boundaries. For an anchor inside the diagram, it prefers free interior space before moving beyond the scene. It retains the existing bounded fallback. Clear captions stay put. The search is deterministic and local, not a global minimum-displacement optimizer. Nodes, routes, endpoints, styles and supplied values remain exact.

## Rendered and installed checks

The original twenty-figure routing portfolio contains no edge captions; it cannot qualify caption placement. A new [public-Python fixture producer](../../examples/professional-caption-corpus.py) creates seven explicitly illustrative labeled diagrams with distinct business, hub architecture, linear pipeline, scientific split/join, organization, ERD and nested structures. It contains prepared relationships, not inferred analytical findings. Organization, ERD and nested structures are reserved as held-out cases. No placement parameters were tuned against their results.

Actual Chrome operation exercised baseline and candidate versions of all seven cases. The candidate retained every native field except the explicitly changed caption offsets, with the same mounted chart. Following the existing Fit action, all 49 candidate captions were visible. The original nested layout retained two caption/shape intersections after separation at baseline; the candidate retained zero. Other six cases cleared their measured intersections at both versions. The geometry experiment reduced total displacement from 4,635.70 to 2,736.94 diagram units; this is a movement measurement, not a speed or human-quality score.

The maintained whitespace-sensitive caption fixture passed actual Python rendering at 1440 pixels and R rendering at 900 and 390 pixels. Measured overlaps became zero; group containment, exact native values, Undo/Redo and save/reopen passed. Packaged Electron checks additionally verified named findings, targeted repair, project history, lock refusal and a 352-pixel-wide review with no horizontal overflow. An initial test assumed Redo was synchronous; the corrected driver waits for the actual native offset change rather than a timer or paint acknowledgment.

Installed baseline checks passed 27 Python native tests, 31 R assertions, 17 Studio tests and three connected-authoring tests. Focused source cases verify typed numeric/string identities, work bounds, source isolation, signed zero and idempotence. Installed R/Python reconstruction also passed for edited diagrams. Dependencies were reused on Windows/R 4.5.2; this is not fresh-machine qualification.

## Translation-independent native publications

SVG and both native PowerPoint writers previously included world coordinate zero in their canvas bounds. Moving an identical diagram across the canvas produced unnecessary empty space; PowerPoint could refuse an ordinary translated diagram as exceeding 56 inches. The correction changes framing, not native coordinates, routes, identities, scientific values or editor state.

SVG includes actual node extents, conservative curve/control-point and self-loop bounds, port-label measurements and effect margins. These bounds protect strokes, arrowheads and lighting; they are not a mathematically minimum crop. R and Python PowerPoint use occupied extents with a one-inch native slide minimum. Genuinely excessive extents still refuse.

| SVG witness | Baseline canvas | Corrected canvas |
| --- | --- | --- |
| Base diagram | 1150 by 1041.4 | 776 by 851.4 |
| Same diagram translated by +10000, -4000 | 11150 by 4096 | 776 by 851.4 |
| Port-label witness | One label outside the viewBox | Full label inside the viewBox |

Actual installed Python/R browser exports preserve exact embedded source and caller state. All six current witnesses have measured paths and nonempty text inside the viewBox. Floating subtraction changes the translated frame height by about 1e-13 diagram units; the presentation-frame check allows 1e-8 units. Native scientific values require exact comparisons, including signed zero, with no such tolerance.

<details>
<summary>Actual SVG framing before and after at the same publication dimensions</summary>

![Baseline shifted diagram with unnecessary origin space](../images/core-quality/svg-offset-before.png)

![Corrected shifted diagram with curves, authored trace and effects](../images/core-quality/svg-offset-after.png)

Unmodified Chrome captures of actual native SVG exports in the same 1080 by 608 frame. Deliberately strong effects and existing caption positions are retained. This is a framing regression witness, not a polished flagship or a collision-free layout claim.

</details>

Five installed Python origin tests pass; four valid cases failed against the parent writer and its genuine-extent refusal already passed. Three existing slide connector geometry/parity cases also pass. Installed R exports at positive and negative offsets retain the same dimensions and exact native companions. Translated nested Python diagrams have byte-identical slide graphics XML. Structural checks verify unique object IDs and both attachments of every connector. The smallest supported node dimensions also produce an accepted one-inch slide.

PowerPoint 16.0 edited the translated grouped Python and R decks through hidden COM sessions. Text/formatting changes, group movement, a different connector target and Office rerouting survived SaveAs and a separate application process. Connector shapes/sites and archival payloads remained exact. This proves native application editability, not unassisted human UI usability or reconstruction of arbitrary Office edits into archived source.

The Office verifier initially assumed the newer slides object-name prefix. It now also uses native Export's object mapping to identify actual non-container nodes. Product objects were not renamed to satisfy the verifier. An initial tiny fixture used dimensions below schema minima; it was corrected to the supported 36 by 30 values without relaxing validation. A separate R AddToSlide parity run needed the existing explicit `DIAGRAMENGINE_PYTHON` bridge setting. Ordinary native R Export still requires no Python. Original failure logs remain preserved.

## Layout comparison and explicit publication reflow

<details>
<summary>Actual installed caption result: baseline and current nested workflow</summary>

![Baseline nested diagram after caption separation](../images/core-quality/caption-baseline.png)

![Current nested diagram after caption separation](../images/core-quality/caption-current.png)

Unmodified Chrome captures at the same viewport dimensions, following the normal Fit action in each version. Camera scale can differ with the resulting caption envelope. These show the engine authoring interface; the packaged Studio history and review behavior were checked separately.

</details>

The same frozen native inputs and their maintained DOT exports were executed through Dagre, ELK and Graphviz. Each Graphviz result retained the declared shape, group and connection counts. Native layouts retained typed identities, relationships and supplied metadata. Twenty-one actual SVG figures were rendered at a 1080 by 608 frame. Default fonts and visual encodings differ across engines; compare these as actual export workflows, not a controlled typography experiment or an overall ranking.

That layout comparison was recorded at the caption checkpoint before the framing correction. Its raw images and engine samples remain source-specific historical evidence.

Seven warm serial CPU samples per case are recorded for each engine. Native layout returns a validated DiagramEngine document, while Graphviz parses DOT and produces Graphviz JSON. Their scopes differ, so the timings do not establish relative user effort or product speed. The bounded [comparison driver](../../tools/compare_professional_layouts.mjs) records the exact runtime version and raw samples.

Rendered nested native layouts were substantially wider and had smaller fitted text than Graphviz in this witness. Graphviz also showed crossings through labels and a group heading. Neither result warrants universal superiority. The immediate native improvement is explicit aspect-aware publication and group reflow, preserving the original and protected routes. See the [engineering ledger](../../studio/QUALITY-LEDGER.md).

## Reproduce

Build and install from the exact source under test, then use new external evidence paths:

```powershell
python examples/professional-caption-corpus.py EXTERNAL_CORPUS
node tools/benchmark_caption_quality.mjs EXTERNAL_CORPUS BASELINE_MODEL_MODULE NEW_RESULT_JSON
node studio/verify-caption-review.cjs PORTABLE EXTERNAL_EVIDENCE CAPTION_FIXTURE_JSON
node tools/compare_professional_layouts.mjs EXTERNAL_CORPUS NEW_LAYOUT_RESULT_JSON
```

The layout comparison additionally requires each corpus case's `comparison.dot`, produced through installed `Export(Open(native_file), dot_file)`. Browser drivers and hashes of the installed artifacts, raw logs, screenshots and source identities are retained in the external qualification packet. Human usability, manual Office UI and independent competitive editor qualification remain separate work.


## Explicit viewing frames and group-content reflow

The existing slide preview now offers landscape 16:9, standard 4:3, square and portrait viewing frames. These are display-size estimates, not a second export page-size authority: SVG and native PowerPoint continue to frame occupied content. The default proposal protects internal group geometry and authored routes. **Reflow contents and rebuild routes** is a separate, unchecked-by-default authorization to move shapes, resize containers, change flow direction, replace waypoints and reposition captions in the proposal. Nothing changes until Apply.

Reflow uses the existing Dagre/ELK layout and caption operations, then compares clear candidates for the requested frame. It preserves labels, ports, styles, semantic edge direction, typed identities and metadata. It refuses when it cannot verify shape clearance or caption placement. It does not certify crossing-free routing or globally optimal layout. The operation supports 2?75 shapes and up to 150 orthogonal connections between distinct shapes; self-loops, curved routes and external BPMN labels remain outside this bounded preview. Hidden/locked layers must first be shown and unlocked.

Four-frame source tests pass, including mixed undirected/bidirectional relationships, cancellation, invalid-frame refusal and exact source isolation. Fourteen native-model proposals across seven distinct professional scenarios preserve every field outside explicitly authorized layout geometry. These are model checks, not fourteen browser workflows or stable performance estimates.

Actual packaged Electron checks on nested and ungrouped process diagrams verify keyboard activation, read-only preview, concurrent-edit refusal, retained React Flow identity, project Undo/Redo, Save/Open and generated source. Portrait fitted-label estimates improve from 7.8 to 14.1 px in the nested case, and 6.2 to 17.9 px in the pipeline. Nested output remains below the 16 px caution threshold. The nineteen-node protected-route workflow also passes without opting into reflow. At 420 by 650 the dialog has no horizontal overflow and its action footer remains accessible; preview artwork scales to the available viewport rather than disappearing under the footer.

Generated R/Python programs execute against installed packages and reproduce the saved native fields, including signed zero and the binary64 witness. Native R/Python Save/Open and editable PowerPoint export succeed. R's numeric versus integer storage differs for integral constructor literals; comparison uses the native numeric identity contract and exact serialized values, not R storage-mode identity. No numerical tolerance is applied to scientific witnesses. The automatic proposal policy is an editor operation; generated R/Python source reproduces its explicit resulting geometry.

<details>
<summary>Actual portrait preview and applied nested layout</summary>

![Actual native editor showing an explicit portrait reflow proposal](../images/core-quality/portrait-preview.png)

![Applied nested layout through the native authoring interface](../images/core-quality/portrait-applied.png)

Unmodified Chrome captures of the installed native editor with first-party Studio styling. The packaged Electron host's project persistence and history were exercised separately. These images are not native desktop screen captures or independent usability acceptance.

</details>

The first corpus driver tried to render SVG inside Node without a browser canvas and failed; rendering was moved to actual Chrome rather than emulated. The first Chrome driver looked for the host-only Commands palette in a native editor embed; it now invokes the real Align & layers action. Both failed logs are retained. An initial R `identical` assertion compared numeric constructor IDs with integer JSON-decoded IDs; zero-tolerance native field comparison plus exact persisted R/Python records verifies the intended numeric identity semantics.


## Captions and unrelated connector corridors

A follow-on rendered inspection reproduced connector strokes passing behind captions that were already clear of shapes and other captions. Caption diagnostics and the existing explicit separation action now include conservative native orthogonal-route corridors. A caption's own connection is excluded. Rounded bends retain a conservative corridor; curves and self-loops are not approximated. Review names the unrelated connector so the finding is actionable.

The route scan is bounded to 500 eligible routes and 10,000 segments; caption review retains its 500-caption/100,000-check limits and reports incomplete work. Extremely broad obstacles use a separate candidate list rather than allocating arbitrarily many spatial tiles. These bounds are not a large-graph performance claim. Explicit separation reports when its orthogonal-route scan is incomplete.

Three matched installed Chrome examples retain the same frozen diagrams and camera throughout each edit. Sampled actual SVG centerlines cross 1, 4 and 6 unrelated caption interiors respectively at baseline, both before and after separation. The current action reduces all three to zero while preserving every native field except caption offsets and retaining the mounted React Flow instance. These rendered centerline checks use one-screen-pixel sampling with a one-pixel interior margin; they do not certify all stroke effects, curves or arbitrary scales. Actual packaged Electron additionally verifies named diagnosis, stale refusal, one targeted offset edit, project Undo/Redo and Save/Open. Four edited documents reconstruct through installed R/Python source and exact persisted values, including signed zero, binary64 and typed identities. The installed native suites pass 27 Python tests and 31 R assertions.

The fourteen prior frame proposals contained 114 native caption/route intersections. New proposals from the same seven input diagrams clear those intersections and retain all non-authorized fields. Their layouts can differ, so this model-corpus result is separate from the matched offsets-only Chrome comparison. An initial attempt rejected five proposals when compact packing failed under the stricter corridor checks. Reflow now also considers the existing solver's arrangement, without relaxing any clearance test; all fourteen produce verified proposals. Original failures remain preserved.

<details>
<summary>Actual matched nested diagram after baseline and current separation</summary>

![Baseline caption separation leaves unrelated connectors through text](../images/core-quality/corridors-before.png)

![Current separation clears unrelated connector corridors](../images/core-quality/corridors-after.png)

Unmodified Chrome captures of installed native authoring with first-party Studio styling, at the same viewport. The action changes caption offsets, preserving authored shape and connector geometry. Remaining edge-edge crossings and overall diagram composition require separate judgment.

</details>

Focused source tests protect own-route exclusion, numeric/string edge identities, individual-caption targeting, idempotence, source isolation and work-limit behavior. The initial browser path lookup assumed JSON-form IDs; it was corrected against the actual typed native DOM keys before collecting any crossing measurements. The first packaged driver used visible button text instead of its descriptive accessible name; the corrected role/name lookup exercises the real control. Failed logs remain retained. Dependencies are reused on Windows/R 4.5.2; independent usability and fresh-machine acceptance remain outstanding.


## Unrelated connector intersections and preview clarity

The existing route review now distinguishes three findings: shape obstacles, shared straight channels, and intersections between unrelated orthogonal connections. Named controls focus either connection without changing the document; ordinary keyboard activation works. A crossing is a review cue, not an inferred junction or semantic error. Connections sharing an endpoint, curves and self-loops are excluded. The scan is bounded to 2,000 routes, 10,000 segments, 100,000 candidate checks and 200 distinct connection pairs, with explicit partial reporting.

Slide previews now show crossing-pair counts alongside fitted text size. They warn when the proposal introduces more intersections. This makes a real tradeoff visible: a read-only instrumentation probe of the seven frozen workflows found that the lowest-crossing existing candidate often had substantially smaller fitted text. No arbitrary global crossing penalty or silent change in layout preference was introduced. The candidate measurements are model evidence rather than independently timed human workflows.

Integrated qualification found a material regression after corridor-aware separation: the nested portrait proposal fell from 14.1 to 11.5 px because compact packing first required the narrow automatic caption-placement pass to succeed. Explicit reflow now compacts clear geometry before its broader final caption pass. Protected default layouts retain the earlier checks, and the final proposal must still clear all assessed captions and shape obstacles. Actual packaged output restores 14.1 px. The preserved 11.5 px run remains in the external evidence. The actual-browser driver accepts a minimum fitted-label threshold so this regression is checked at the rendered boundary, rather than guessed from Node font approximations.

A first source-only threshold assumed Node's approximate font metrics matched the installed browser and failed at 10.36 px. That exact test version is retained. Source tests now protect native isolation and route clearance, while the packaged test checks actual preview typography. The native fixture is maintained in [tests/fixtures/publication-nested.json](../../tests/fixtures/publication-nested.json); no prepared observations were replaced. Tests additionally preserve caller spacing, snap and grid settings while authorizing only algorithm, direction and group-fit layout changes.

The reference-reconstruction showcase now includes an actual headless Chrome comparison, with the supplied image beside the installed native authoring canvas. Studio separately imported the image, prepared a guarded handoff, adopted the maintained 1,075-object/38-connection example and saved the complete project. The hidden Electron screenshot channel timed out; this is explicitly a browser comparison, not an Electron screenshot. No visible application was launched for the final capture. Actual label editing and Undo preserve every native field except viewport, including object identities and supplied metadata. No automatic image-inference capability is claimed.


## Quiet implicit connection anchors

The actual reference reconstruction exposed control clutter across a dense editable scene: default anchors painted over many unselected equipment faces. Implicit anchors now reveal on hover, selection, keyboard focus or active connection dragging. Authored named ports keep their existing visibility. Only opacity changes; boxes remain measurable and no port, node, connection or persisted field is removed.

Installed Python and R pages pass actual Chrome interaction checks using numeric 1 and string "1" as distinct endpoints. A real pointer drag creates a connector with the declared default attachments, and the rendered SVG stroke endpoints remain within the normal arrow/handle margin (about 2.83 screen pixels in the witness). Undo/Redo, native Save/Open, retained React Flow identity, exact source fields, signed zero and binary64 pass. Pixel-space attachment checks do not relax native-value comparisons. Prototype source-built assets and final installed qualification are recorded separately.

This removes incidental editor controls from passive viewing; it does not hide authored port labels or certify every pointer target's size or accessibility. No renderer replacement, model/schema change or public parameter was introduced.

## Reproduce the reference showcase

Use an installed package to execute `examples/enterprise-ai-platform.py` into a new external output directory. Run `tools/build_reference_showcase.py` with the supplied `docs/visual-references/enterprise-ai-reference.png`, the produced native JSON and a new external comparison directory. Serve that directory on loopback, open `comparison.html` in headless Chrome, run `tools/capture_reference_showcase.js` through Playwright CLI and capture a full-page screenshot at its 2200-pixel viewport. The driver exercises the real label dialog, visible edited/restored DOM text, Undo, native exactness and settled native routes. The resulting image is an unmodified browser capture; it is not an inferred reconstruction or an independently accepted visual-fidelity score.

## Explicit publication typography

The existing slide preview now offers a separate, opt-in minimum native font size after content reflow is enabled. It raises smaller node/caption fonts, fits native labels and reserves group headings before layout. Other styles, ports, typed identities and supplied values remain intact. Protected default layout and ordinary exports retain authored typography. The option uses existing native style fields, not another publication document model or public configuration family.

Actual installed R and Python assets, mounted through the public desktop host interface in headless Chrome, give these portrait-frame measurements:

| Prepared workflow | Original fitted minimum | Layout-only reflow | Explicit 24 px typography |
| --- | ---: | ---: | ---: |
| Nested groups | 7.8 px | 14.1 px | 20.8 px |
| Organization (held-out corpus) | 11.4 px | 16.6 px | 23.6 px |
| ERD compartments (held-out corpus) | 11.4 px | 16.7 px | 22.1 px |

Both languages agree in all six runs. Actual Apply, Undo/Redo, native reopening and retained React Flow instances pass, with exact comparison of every field outside authorized geometry, fonts and heading spacing. Hidden packaged Studio also verifies stale refusal, reset-to-protected typography, project history, save/reopen and a 420-by-650 dialog with accessible footer and no horizontal overflow. The generated R/Python programs reconstruct identical binary64 native values, including signed zero and the supplied ULP witness. Each exported PowerPoint contains seven native connectors with both attachments and editable text; this continuation used structural inspection, without launching Office or claiming a new manual Office test.

`tests/slide_frames.mjs` covers explicit authorization, no font shrinking, invalid values, native isolation and unchanged default behavior. `tests/browser_publication_typography.js` exercises installed language fixtures. `studio/verify-publication-frames.cjs` accepts an optional final minimum-font argument; `tools/capture_publication_typography.js` prepares the actual nested preview for a headless screenshot.

Limitations: native font sizes differ from fitted publication sizes; port-label typography remains unchanged. Label-fitting or geometry bounds can refuse complex containers. Crossing counts remain diagnostic, and readable text is not a universal collision or composition-quality guarantee. These measurements are implementation evidence, not independent competitive superiority or Product-Ready certification.

## Shorter clear routes through staggered corridors

A new prepared, explicitly illustrative infrastructure case reproduced a 4,550-unit clear perimeter route despite an available zigzag corridor. The earlier first-64-obstacle ordering hypothesis did not reproduce a defect and was not implemented. The actual cause here was the small number of bends in the existing automatic candidate family. A bounded alternate search now reuses existing orthogonal channels and the collision counter for unusually long clear detours. Native positions, identities and semantic relationships remain unchanged.

Actual installed Python and R browser pages preserve zero model/painted obstacle intersections and reduce this case from 4,550 to 2,010 native units. Actual painted lengths are approximately 4,544 and 2,004 units because React Flow uses handle centers inset by three units; equal-length turn locations can also differ. Native values use exact comparisons, independently of those rendered-coordinate checks. Real mounted SVG paths, Undo/Redo, explicit authored pins, native reopening, retained editor instances, signed zero and supplied ULP values pass. Source cases additionally cover LR/RL/TB/BT, named ports, nested group containment, unchanged straight fast paths and incremental-cache equivalence to a fresh context.

The same fixture measured over 25 bounded fresh-context model samples has parent median/p95/worst 0.47/1.17/4.67 ms and candidate 0.94/2.73/6.67 ms. This is extra computation for a shorter route, not a speed improvement or browser-settlement benchmark. Existing shared-channel fixtures and publication-frame tests pass unchanged. Thirty-two installed Python tests plus five subtests and 31 R native assertions pass. Generated R/Python source reconstructs exact native values, and both PowerPoint exports keep a native connector with both endpoint attachments and an exact companion. Office itself was not launched in this continuation.

The additional search is bounded to 20-by-20 channel coordinates and 800 expanded states, only for clear unlaned automatic paths whose length exceeds twice the Manhattan endpoint distance plus 160 units. It keeps the old route on exhaustion or no improvement. Authored pins, self-loops and parallel lanes are untouched. It does not guarantee global shortest paths, complete maze navigation, crossing minimization or identical PowerPoint routing. See [the maintained fixture](../../tests/fixtures/staggered-corridors.json), `tests/route_detours.mjs`, `tests/orthogonal_search.mjs` and `tests/browser_route_detours.js`.
