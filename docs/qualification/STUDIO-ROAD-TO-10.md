# Diagram Studio product qualification

Evaluated against `7ff3603be4c6d9eefc96340a14dd1fa6adf3a792` on Windows. This record covers installed authoring, a frozen visual portfolio, held-out raster inputs and native PowerPoint verification. Scripted interactions and agent review are identified separately from human acceptance.

## Large-diagram navigation

**Explore groups** projects the current level of the native diagram. It shows direct contents, descendant counts and dashed summaries of actual declared links between the visible groups. **Connections** can trace a specific cross-group link to its original typed endpoints and ports. Navigate keeps a camera for each visited level. Returning to the full diagram restores its saved camera and selection. The browser project uses ordinary native edit and history operations throughout. The summaries, filters and navigation cameras stay out of saved documents and exports.

The installed Windows witness traversed five regional groups and their nested collection and validation responsibilities, focused one typed object, traced an external relay, edited a nested label, and used Undo, Redo and Save. The 500-object document survived a fresh-process reopen with identical native records. It retained integer and string identifiers with the same spelling, exact metadata, membership and named ports. The overview rendered five group boxes with at least 12 px fitted text. Navigating and changing zoom preserved the stored camera. A separate nested creation test verified the exact parent and Undo. A visible locked group stayed browsable and read-only. Real captures cover the overview, cross-boundary trace and nested Properties editor.

| Objects / links | Display overview | Locate from overview | Trace an external link | Edit label | Save | Matched linked pages |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 50 / 31 | 142 ms | 67 ms | 59 ms | 84 ms | 99 ms | 23 |
| 100 / 81 | 139 ms | 60 ms | 56 ms | 91 ms | 162 ms | 23 |
| 200 / 181 | 239 ms | 72 ms | 63 ms | 123 ms | 303 ms | 53 |
| 500 / 481 | 554 ms | 92 ms | 80 ms | 216 ms | 637 ms | Refused at 64-page budget |

Each timing is one scripted observation, including the relevant input and DOM confirmation. Screenshot capture is measured separately from the tasks. Linked publications were composed against the same native records at 960 × 600 with a 16 px planning target. They took 0.61, 0.85 and 1.37 seconds for the first three documents and preserved an exact original appendix. The 500-object attempt refused in 0.52 seconds. These are different workflows. The navigation check measures active authoring while the publication check measures preparing a separate delivery artifact.

The previous installed build completed the same 500-object edit using global Find. Looking up the already-known typed identity took 106 ms, tracing the named connection took 134 ms, and editing the label took 333 ms. The new route starts in an overview, follows the hierarchy, and restores the incoming camera. One isolated sample during navigation showed 308 MiB resident for the renderer and 198 MiB for the main process. These timings and memory observations describe individual runs. Long-session stability and human lookup time need separate evaluation.

The comparison is reproducible using `tests/fixtures/studio-navigation-fixture.py` with installed Python, then `studio/verify-large-navigation.cjs` with an isolated hidden Studio profile. The fixture is synthetic but describes ordinary nested telemetry responsibilities and proves precise editing and link tracking. It does not measure human navigation time or qualify similarly dense ungrouped graphs.

## Staged Assistant authoring

Substantial requests on a blank canvas can first identify components and nested groups, then validate links against numbered source statements. A correction can retry its own stage while preserving accepted inventory. Exact explicit directions can bypass another model call. Outputs use DiagramEngine’s existing native compiler and remain detached until Apply.

Frozen controlled responses reproduced 15 objects and 13 directed links in a water system, 38 and 33 in another grouped workflow, and 84 and 78 in a wider grouped workflow. Tests exercised missing links, changed directions, containment used as false evidence, count validation and inventory retention. The live Qwen 2.5 14B response returned 12 requested components and an extra title group in 16.68 seconds. That run was refused by the original guard. The same response replayed against the revised guard, using explicit memberships and 13 stated relationships, yielded the exact 15-object graph and a production-rendered draft. Replay and render took 7.36 seconds. Installed R and Python reconstructed its generated code. The larger witnesses used controlled responses. Independent live planning at 50–200 objects remains open. [Assistant workflow](../../studio/AGENT.md)

## Unfamiliar raster references

The reader now considers multiple separated orthogonal strands in the same paint color and can measure small open arrowheads on bent routes. It refuses marked junctions and ambiguous same-color crossings. The frozen Harbor input, with the same four-trial budget, improved from **5/10 to 9/10** correct directed links with zero false links. Initial recovery improved from 3/10 to 7/10. It retained 12 shapes, 4 groups and 11 memberships. Text remained 10/12. One-pixel rendered edge recall rose from 0.572 to 0.704 while end-to-end time rose from 13.04 to 16.18 seconds. A native edit, exact reconstruction in R and Python, and all nine relationships survived persistence.

Two separate annotated controls retained their previous 3/11 and 1/6 directed-link results at 100% precision. The Harbor Security boundary title still clips, and validation rejected one remaining relationship because its render degraded shape evidence. Shape recovery and link precision on these cases coexist with large recall gaps.

## Publication and Motion

Two generated captions hid horizontal connector arrows in the original pipeline overview. Publication now reserves clearance when an overview caption covers the arrow. In the same 960 × 600 Chrome frame, the corridor grew from 51 to 149 browser pixels, both arrowheads became visible, and the smallest fitted text remained 18.045 px. The 15-slide candidate kept every page identity, native attachment and exact appendix, including all 92 connectors. Existing layout comparison with Dagre, ELK and Graphviz remains in the [frozen visual portfolio](STUDIO-VISUAL-QUALITY.md). Large single-page readability remains materially limited.

Actual PowerPoint 16.0 opened the baseline 15-slide deck in one hidden session. Text and bold formatting edits, a node move, a group move and a native connector reattachment survived Save and Reopen. All 92 connector attachment pairs and the original archived diagram were present afterwards. The corrected overview went through Chrome, SVG, PDF and PowerPoint package inspection. The native interactive editing witness was the baseline file. A separate joint-caption regression reports a 12 px offset where its assertion expects zero. The same failure reproduces at the published baseline.

A four-bar linkage passed 13 native browser frame checks spanning a full cycle. All five connector pairs stayed attached to their moving joints within 0.000049 px. Median seek and DOM observation was 18.05 ms and the largest observation was 21.29 ms. Cue editing, Undo, Redo, reopening, vector SVG and generated R/Python reconstruction passed. Browser and host trigonometric results differed by at most 5.69e-14 while typed fields and readouts matched. The witness covers one mechanism and a short sequence.

## Product-Ready assessment

The integrated verification passed 93 scoped JavaScript tests, both targeted publication checks, and 77 installed Python cases plus 43 subtests. The optional Windows OCR case passed in a separate run. The installed Assistant regression checked controlled AWGenAI editing, Motion, native publication, provider cancellation and loss, and Save/Reopen. The pre-existing joint-caption failure remains recorded above.

These are engineering confidence scores for the tested workflows. A score of 8 reflects multiple repeatable end-to-end witnesses, 7 reflects controlled success with material limits, and 6 reflects a major unresolved gap. A 10 requires independent product-level evidence.

| Dimension | Score | Verified evidence | Remaining qualification |
| --- | ---: | --- | --- |
| Native authoring | 8 | Typed 500-object document edited and reopened | Long mixed editing sessions |
| Manual editing | 8 | Nested Properties, history and actual native Office edits | Independent discovery, regrouping and error recovery |
| Layout | 7 | Recovery alternatives improve fitted text, established engines executed | Dense nested single frames still lose readability |
| Typography | 7 | 12 px scoped group headers and 18 px pipeline overview | Complex reference and compact page clipping |
| Connector routing | 7 | Named ports survive editing, publication arrowheads visible | Dense caption and crossing cases |
| Large-diagram usability | 8 | Four installed sizes and exact 500-object reopening | Unfamiliar users, ungrouped cases and repeated long sessions |
| AI authoring | 7 | Audited stages across three controlled scopes and recorded live response | Independent live 50–200-object planning |
| Conversational editing | 7 | Scoped exact requests and controlled AWGenAI walks | Broader open-ended provider and refusal coverage |
| Image reconstruction | 6 | Harbor 9/10 and conservative annotated controls | Low recall on other references and remaining clipped text |
| Motion | 8 | Multi-part browser frames, cue edits, exact native reopening | More mechanisms and ordinary timeline usability |
| Publication | 8 | Editable Office witness and improved vector outputs | Current deck edits in Office and broader publication families |
| R/Python parity | 8 | Generated code, signed zero and native readers | Independent large diverse public API cases |
| Performance | 7 | Bounded installed navigation and render timings | Long-session memory, monitor scales and repeated timings |
| Reliability | 8 | Detached revisions, exact fresh reopen, rollback and refusal tests | Crash/recovery under longer professional sessions |
| User experience | 7 | Discoverable navigation and Properties-based editing | Independent human sessions unavailable for this run |
| Competitive standing | 6 | Executed matched layout engines and installed prior workflow | Matched human editing and broader commercial comparisons |

Product-Ready 10 remains open. The next high-value work is generalizing connector recall beyond Harbor, qualifying free-form planning with independent visible artifacts, and observing unfamiliar authors use the large-diagram workflow.
