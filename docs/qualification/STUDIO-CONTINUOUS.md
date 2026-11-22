# Studio continuous qualification

The machine-readable [Studio ledger](../../studio/qualification.json) holds all 16 readiness dimensions, evidence, open gaps and next experiments. This record starts at private main `6672d6a7bd5dc3ca81d49abf92e84bea97920ac5`. Readiness scores remain unchanged.

## Reconstruction on frozen references

The baseline and candidate used the same Python interpreter, installed packages, source hashes, headless Chrome and four-trial deterministic budget. The scoring instructions are in the [benchmark README](../../tests/fixtures/reconstruction-benchmark/README.md).

| Frozen image | Matched objects before → after | Exact directed links before → after | False directed links | Final edge recall before → after |
| --- | ---: | ---: | ---: | ---: |
| Batch release states | 7/8 → 8/8 | 3/11 → 6/11 | 0 | 31.35% → 39.74% |
| Specimen inventory scan surrogate | 3/6 → 6/6 | 1/6 → 4/6 | 0 | 20.34% → 40.17% |
| Harbor resilience | 12/12 → 12/12 | 9/10 → 9/10 | 0 | 70.37% → 70.37% |

Batch mixed-pigment wire cells had displaced real nodes. The resolver now uses measured boundary color and shaft continuation to separate those cases. Compact terminals near independently painted walls recover a short bent connection. Windows OCR word boxes are transformed from the deskewed coordinate frame back to source pixels. Batch exact labels rose from 4/8 to 8/8. Visual edge precision fell from 84.97% to 79.73% in this comparison. Released still clipped in the first candidate. The five remaining source-confirmed Batch links appear as hypotheses requiring review at same-paint crossings. Precision counts only saved native predictions.

A follow-up fixes that clipped ellipse. The original OCR envelope was 21 px tall after back-projection while measured glyph ink was 12 px. The reconstruction now uses observed glyph ink where it can corroborate the estimate, and constrains ellipse labels to the native padded curved outline. In matched Chrome, Released fits on a single line at 12.6 px with identical shape geometry and links. An independent narrow ellipse also renders Operational on one line. The larger Archive pending control retains its prior 19.5 px font. The fit is conservative when the exact source font is unknown.

Inventory now evaluates faint record frames alongside strict ones. All six first-line headings are correct. The unchanged exact-text score compares the entire editable block to the title-only annotation and remains 0/6. Some field underscores and key prefixes are mistranscribed. Two overlapping routes are still absent from the native graph. Its recovered boxes and all four initial links retained their identities and attachments through refinement. The shared prior Aliquot-to-Assay link also retained its initial native identity.

Against the annotations, the Batch lower bound on missing object, label and connection corrections dropped from 12 to 5. Inventory's lower bound on correcting table objects and adding links dropped from 8 to 2. This does not count actions for formatting, field transcription or reviewing ambiguous routes. No human correction time was measured. A changed Batch label preserved all connection attachments through native Save/Open and generated Python and bundled R reconstruction. Harbor remains a regression control and one known link remains missing.

The separate first-draft Graphviz UML and state-machine holdouts kept all nine node anchors and shape classes in each case. The UML kept 4/11 links with zero false and 0/9 exact shorthand labels. The state graph kept 5/14 links with zero false and 8/9 exact labels. Both installed versions preserved exact native Save/Open. Curved paths, self-loops and semantic open heads remain under-recovered.

Compact isolated U-shaped self-loops can now retain two measured ports on the same oval and their explicit editable path. An independent antialiased witness added one directed native loop and left its previous connector byte-exact. Save/Open and generated R and Python reconstructed the same document. Thirteen other frozen editable documents and three existing refusals were unchanged. The caption strokes touching both crowns in the original Graphviz state machine still prevent automatic promotion.

Studio presents measured crossing strands for explicit review in the detached image draft. The reviewer can trace the proposed route over an unrectified original, then add the editable line and exact attachment ports in one undoable operation. Changed endpoint geometry or an incompatible port makes the measured addition unavailable. After one draft Undo and Redo, the hidden Electron run confirmed all five withheld Batch routes. The graph went from 6 to 11 of 11 directed links, with no extra links and all six original connectors unchanged. Applying the draft preserved the same native graph, and project Undo and Redo restored both document states. Installed R and Python generated-source round trips and Python Save/Open preserved the exact final diagram. This run measures a known review workflow. Automatic extraction remains at six links, and no unaided human correction time was measured. [Reproduction](../../studio/verify-direct-reconstruction.cjs)

The Inventory scan now presents two additional measured strands for review. A bounded, wall-contact check identifies two open arrowheads, including one terminal previously too short to separate. The four automatic links remained exact. Confirming both choices produced all six annotated directions, kept native open arrowheads and precise attachment offsets, and passed draft and project Undo/Redo. The same check accepted a separately drawn witness in both axes and refused plain, detached, textured and junction controls. Installed R and Python reproduced all six connections exactly. Automatic extraction still yields four links, and field-level OCR is imperfect.

## Readability and reliability

The [visual quality ledger](../../studio/QUALITY-LEDGER.md) preserves the paired joint-caption and fixed-frame pprof results, including the added layout time and small fitted labels that remain. A matched long-session harness can run keyboard selection, editing, Undo/Redo and save/reopen over 25–500 objects in a window held hidden. Rendering wait, model acknowledgment and process memory are reported separately.

On a 500-object, 481-connector project, the baseline completed 12 label-edit, Undo/Redo and save/reopen cycles with exact retained geometry and connections. In 15 repeated host-only Undo/Redo pairs, reusing the retained base and comparing the exact edits reduced median time from 507 to 366 ms and the slowest observed pair from 518 to 397 ms. History saves also reuse the hashes of shared snapshots within each save. Independent saved-state checks include stale history refusal, amended camera state and signed zero. The baseline renderer private working memory grew from 129 to 295 MiB over the 12 cycles. This observation includes retained history, cached rendering state and unreclaimed allocations. A longer matched run is needed to distinguish them.

The paired hidden Electron check also passed all 12 cycles and exact fresh-process reopening on each build. Median Undo/Redo acknowledgment fell from 769 to 694 ms and p95 fell from 852 to 763 ms. Edit acknowledgment was 193 to 203 ms median. The fresh open took 3.11 and 3.43 s. The renderer's final private memory was 306 and 391 MiB respectively in the paired runs. These endpoints do not identify retained state or a leak. The two-frame renderer wait was measured separately and depends on hidden Chromium scheduling.

The installed candidate completed eight comparable edit and history cycles on an ungrouped 48-object, 69-connector diagram and retained exact geometry, relationships and saved state through fresh reopen. Median edit acknowledgment was 51 ms and the Undo/Redo pair was 164 ms. The observed mounted counts stayed at 15 nodes and 38 edges. The private memory sample rose from 69 to 171 MiB while the coarse JavaScript heap observation did not change. Attribution requires a separate precise heap and renderer lifetime check.

The separate precise-heap run repeated the same 48-object schedule in a hidden process. After explicit collection, live JavaScript heap was 16.5 MB at the beginning and 21.1 MB after cycle eight. Committed JavaScript heap grew from 27.7 MB to 92.9 MB. The renderer process's private memory was 69 to 154 MiB and the mounted counts again stayed unchanged. This identifies committed heap capacity as a contributor. It does not establish a long-session allocation leak.

The editor now receives its effective diagram once per host response. The authoritative base and history stay in the host. On the exact saved 500-node workload, serializing the former and new response shapes with the same lossless encoder reduced the combined project and diagram wire material from 1,821,012 to 911,348 bytes, excluding IPC headers.

## Live Assistant authoring

The Studio controller ran through installed AWGenAI and local Qwen 2.5 14B. The four [frozen requests and separate structural oracles](../../tests/fixtures/studio-live-authoring.mjs) were scored after native drafts were written.

| Request | Exact objects and memberships | Directed links | Provider calls | Time through render | 800 × 520 preview |
| --- | ---: | ---: | ---: | ---: | --- |
| Partner orders | 25/25 | 24/24 | 1 | 21.237 s | 25 small labels, 27 crossing pairs |
| River warning | 50/50 | 47/47 | 1 | 22.414 s | 50 small labels, six crossing pairs |
| Orbit survey | 100/100 | 89/89 | 1 | 30.173 s | 100 small labels, ten clipped labels, zero crossing pairs |
| Regional transit | Refused | Refused | 0 | 0.008 s | Above the bounded prose authoring envelope |

The accepted drafts had no extra relationships. The model proposed inventories. The verified source clauses supplied all final directed relationships, restored 13 omitted names in the 50-object case, and corrected 81 memberships in the 100-object case. Exact edits remained independently executable in the installed R and Python runtimes. Earlier 25- and 50-object attempts refused invalid inventories or unsupported links. The successful runs qualify explicit prose grounding and preservation. Professional readability and general relationship inference still need separate evidence.

The [live authoring verifier](../../tools/verify_studio_live_authoring.mjs) keeps raw calls, source hashes, native render files and phase timings. Run each workload separately with an installed local provider.

A separate held-out 27-object maintenance brief omitted the connection count and used different relationship language. The local model twice returned real component names as groups and copied three prompt examples. Studio refused at inventory after 36.698 seconds and accepted no changes. This case keeps broader live semantic authoring open.

The external follow-up repaired all 23 component names and four groups in one actual model call. The best of two relationship proposals contained 19 of 24 directions, five missing and one wrong. The controller refused the proposal. That experimental follow-up stays outside the shipped controller.

The native source parser now recognizes explicit handoffs from multiple named senders to a receiver, and from a named supplier to a list of recipients. Conditional, alternative, negative and multi-subject statements stay open. The same held-out briefing now has 12 of 24 provable directions, up from three, with zero false directions and eight unresolved clauses. Closed clauses refuse any additional model-proposed links or unrequested captions. A new live run of the production controller still refused the inventory after two actual calls and 37.106 s. No draft was applied.

Studio now recovers a rejected inventory when explicitly counted component lists fully establish group membership. In a subsequent live hidden Electron run, that reached connection review. The run recovered 23 components and four groups and showed 12 source-verified directions and eight unresolved clauses in 48.438 s. The user's project stayed exact and the Apply button remained disabled. The keyboard command selects the exact unresolved sentence in the existing request. This is evidence of actionable refusal under a live provider. It does not qualify free-form resolution of the eight clauses.

In a separate offline Electron run, the same request reached the same clarification in 64 ms. The test then supplied the source's explicitly annotated 24 connections as named arrows with an exact count. Studio compiled, inspected and applied the exact 27 native objects and 24 connections with zero provider calls. The corrected input was supplied by the test, which measures the completion path after a user has clarified the source. [Reproduction](../../studio/verify-agent-clarification.cjs)

**Inspect draft** opens the accepted native draft in an isolated reader before Apply. On a prepared 100-shape, 103-connection graph, keyboard Find selected a specific shape and zoomed from 0.15× to 1×. The active project stayed exact and Apply and project Undo preserved native data. A layered witness excluded hidden shapes and incident links from both its canvas and Find. Ordinary project Undo cleared stale controls. A stale host refusal moved focus to Run agent. [Packaged inspection witness](../../studio/verify-agent-inspection.cjs)

## Packaged Studio and Office

The Windows packager now includes the prepared-topology worker. A fresh candidate compiled a four-object, two-link prepared draft through that installed worker. The worker runs beside the actual Studio runner. The bundled Python, R, and AWGenAI checks passed.

Orbit survey's single slide exceeds PowerPoint's 56-inch limit. Studio now offers to export linked editable slides after that specific refusal. The packaged Electron check exercised explicit multi-scale export, refusal to overwrite files, refusal while layers were hidden, cancellation with no output, and acceptance of the linked-slide fallback. The 13-slide result retained the unchanged native appendix. The PowerPoint, HTML reader and native companions were written together. [Installed publication witness](../../studio/verify-group-publication.cjs)

Actual PowerPoint 16 opened both the explicit 13-slide export and the deck produced by the size-limit fallback. In the fallback deck, the test edited and bolded text on detail slide 11, moved its shape and a group, then reattached and rerouted a native connector. Saving and reopening preserved those edits, all 186 native attachments, the exact native archive, and the other slides. All 51 navigation hyperlinks still resolve. This measured actual Office behavior through automation. Independent manual usability and slide-by-slide visual judgment remain open.

The isolated runtime checks caught a missing R `zip` dependency when a tested R authoring workflow tried to write an editable deck. The qualified package includes the existing Windows R 4.5.2-compatible `zip` 2.3.3 library. The packager now fails its runtime probe unless the isolated R library can write and read a native PowerPoint package.

The actual fallback HTML reader opened the Support detail and downloaded its vector SVG. Chrome printed all 13 pages with extractable titles, vector drawing operators and 51 valid internal PDF destinations. In the actual edited PowerPoint render, the Office reroute crosses a neighboring box. The attachment and edited shape remained native.

Derived publication details can now arrange an unpinned, uncaptioned serial workflow across alternating rows and attach each connection to the facing side. On the exact Orbit Support detail, the nine native routes shortened from 5,600 to 692 diagram units and from 36 to four bends. The eight forward routes became straight and the feedback retained a separate four-turn path. Minimum fitted label size rose from 29.89 to 33.33 px. Measured crossings, shared routes and collisions stayed at zero. All 13 page identities and the source appendix were exact. A held-out narrower workflow also passed. Existing authored routes and ports, captioned details and branch-heavy graphs keep their existing layout path.

Installed R and Python composed identical 13-page Orbit documents from the saved native source. Chrome displayed the shorter Support routes, downloaded an SVG with its nine native shape groups, and printed a vector PDF with 13 pages and 51 valid navigation links. Actual PowerPoint 16 rendered the new layout, moved a native group and shape, edited text and reattached a native connector on slide 11. Save and reopen preserved that edit, the connector attachments across all 13 slides and the exact source archive. PowerPoint remains responsible for its own reroute after edits.

## Linked Motion

The installed V8 witness exercises 381 editable shapes and 167 tracks across eight linked cylinder mechanisms. Independent rod, piston and valve checks passed at eight times across the configured RPM and timing range. Generated R and Python reconstructed the exact editable document, with binary64 values compared from persisted data. Three Chrome reader poses retained all 381 native SVG objects and 319 paths. The installed exporter produced a vector pose at 495°. Continuous authoring usability and MP4 export remain open. An FFmpeg encoder was unavailable in the tested installation.

## Matched layout comparison

The same 28-connector pprof call graph was rendered in a 1440 × 900 Chrome frame with DiagramEngine's fixed-frame reflow and the original DOT source through Graphviz 16.1.0. A common 3-unit path sampling pass found 19 unrelated crossing points in DiagramEngine and two in Graphviz. Minimum fitted type was 10.28 px and 5.60 px respectively. Native reflow fills the wider page and keeps larger text. The original Graphviz profile keeps sparser connectors and preserves its variable edge styling. Its installed solver reported fallback font metrics. These are measured output tradeoffs for this graph and source styling. Comparative authoring speed and independent human acceptance require separate evidence.

A second fixed-frame pass considers alternate clear inner channels on a bounded number of unpinned connectors. On the same saved pprof graph and frame, Chrome measured 15 unrelated crossing points, down from 19, and 17 crossing pairs fell to 15. Only two native routes changed. The figure retained 10.28 px minimum text and all 28 captions with no measured clipping, shape contacts, caption conflicts or unrelated overlap. Seven held-out layouts were byte-identical. Across three matched native trials, median reflow time changed from 2.65 to 2.71 s. The candidate still has more crossings than the measured Graphviz output and falls below the 16 px publication target. Existing authored routes and the source document stayed exact.

```powershell
$env:DIAGRAMENGINE_PREVIEW_CHANNEL = 'chrome'
python tools/verify_incremental_reconstruction.py $evidence tests/fixtures/reconstruction-benchmark/structural-cases.json --case batch-release-states --case specimen-inventory-scan --case harbor-resilience --trials 4 --seconds 60
node studio/verify-large-navigation.cjs $installedStudio $evidence $frozenDiagram endurance 12
```
