# Authoring and Office qualification continuation

This continuation starts at `8ec2a5a5eeac467427d2a7d38907d5440a30fae2`. It preserves the existing Commands and overview/detail implementation.

## Corrected authoring failures

A finishing React Flow viewport movement advanced the native revision while a slide preview was being calculated. The proposed layout appeared, but Apply remained disabled. Bulk formatting could also refuse a checked field after a viewport movement. The source content had remained unchanged.

Both actions now compare the immutable source document with the current document, excluding only ViewportParams. Reopening invalidates the draft even when the content is equal. Content, geometry, attachments, themes, layout, metadata and signed-zero changes invalidate it. Apply uses the current viewport. A bulk draft takes its baseline when the first field is staged, allowing ordinary Undo followed by a fresh edit. Later fields retain that baseline.

The existing configuration, native store, layout solver, history and save paths remain authoritative. Export performs no implicit rearrangement or font change.

## Complete browser workflows

The common task uses nine labelled rectangles and eight explicit directed connections. Seven connections form a sequence and the third node has a separate branch. The third label is revised before saving. The purchase approval, analytical pipeline and technical architecture cases use the same graph structure and domain-specific illustrative labels.

| Editor | Actual execution | Persistence and output |
| --- | --- | --- |
| Diagram Studio | Three hidden packaged Electron create, connect, revise, layout and typography workflows | Exact native fresh-process reopen, JSON and SVG export, all nine nodes and eight connections |
| diagrams.net | Three headless Chrome create, connect and revise workflows | Downloaded native drawio file, UI file reopen, exported SVG retaining all native object IDs and labels |
| Excalidraw | Three headless Chrome create, bind and revise workflows | Native save, UI reopen, saved-again element comparison and SVG labels |
| Official React Flow Playground | One nine-node purchase workflow with eight handle-created edges and a revised label | Save in Browser and reload preserve rendered node IDs, labels, geometry and edge identities |

The diagrams.net file picker check uses its browser fallback. Excalidraw's file-system API is disabled in the test page to exercise its supported download/upload fallback. Original failures from incorrect harness assumptions are retained locally. Excalidraw normalizes empty reverse-binding fields from null to an empty array on import. All other element values and attachments match after that declared normalization.

The React Flow Playground witness covers its browser persistence interface. Portable native files and publication exports were outside that witness. Its documented purpose and controls differ from a complete desktop editor. [Official playground](https://play.reactflow.dev/)

These are builder-directed automated workflows. Recorded composite actions have different granularity across editors. Setup, script corrections, paced input, browser scheduling and file-dialog substitution prevent a defensible human speed or effort ranking. The three generic graph cases do not qualify semantic ERD/BPMN authoring or all twenty historical tasks end to end.

## Publication outcome

Initial Studio exports formed a narrow strip with an estimated six-pixel minimum fitted label. The existing explicit slide layout raises that estimate to thirteen pixels. Explicit bulk editing of the selected nodes to font size twenty raises the actual exported minimum to **18.52 pixels** in a 1080 × 608 frame. Other node fields and all connection records are checked unchanged by that formatting edit.

The final maintained driver recorded these individual automation samples.

| Task | Create, edit and save | Fresh-process reopen and export |
| --- | ---: | ---: |
| Purchase | 6.171 s | 3.407 s |
| Pipeline | 6.159 s | 3.418 s |
| Architecture | 7.196 s | 3.409 s |

These are single scripted samples, with explicit layout, font and save operations included. They establish execution of the workflow. They do not estimate stable human task times or comparative performance.

A separate reviewer inspected all nine baseline images and the three improved Studio exports. The improved labels are legible, revised labels wrap inside their boxes and the branches remain clear. Two long return paths still require tracing and leave unused lower-right space. This bounded layout is not universally optimal.

<details>
<summary>Actual publication exports from the three installed Studio workflows</summary>

![Purchase approval native SVG export at 1080 by 608](../images/authoring-continuation/purchase.png)

![Analytical pipeline native SVG export at 1080 by 608](../images/authoring-continuation/pipeline.png)

![Technical architecture native SVG export at 1080 by 608](../images/authoring-continuation/architecture.png)

</details>

## Actual PowerPoint editing

Installed PowerPoint 16.0 opened two original qualification decks without presentation windows. The first slide of each deck contains native groups, text objects and respectively five and eleven attached connectors.

The maintained verifier edits caption text, bold and fill, moves its position by six points, translates a native group by eight points, and reconnects a native connector to a different node. SaveAs and a fresh presentation Open verify the changed fields, object names and complete endpoint map. The original source file hash and embedded original DiagramEngine payload remain exact. A second verifier confirms that no PowerPoint process is running, starts a fresh hidden instance, and verifies the same edits, every connector target/site and the embedded payload again.

Office renders were inspected after explicit-site reattachment and the optional native RerouteConnections operation. The new connection sites persist on reopen. An unrelated node-label crossing remains visible in the overview. Office edits are not reverse-imported into the archival DiagramEngine model. Manual mouse/keyboard usability remains unqualified.

## Focused verification

- Twenty-five staged-source guard assertions cover viewport-only updates, same-revision content changes, identity, parent and port changes, geometry, edges, layout, theme, metadata, signed zero and reopening.
- Hidden Electron verifies bulk editing of typed identities 1 and "1", viewport preservation, exact Undo/Redo, concurrent-edit refusal, undo back to the baseline, selection-change draft clearing and equivalent Open.
- The grouped nineteen-node/eleven-edge slide regression preserves manual routes, child geometry, typed identities and numeric witnesses. Cancel, stale refusal, keyboard modal behavior, Undo/Redo and fresh-process reopen pass.
- Fresh installed package checks pass twenty-seven Python tests and thirty-one R assertions. Sixteen Studio tests and three connected-shape tests pass. Dependencies are reused. Windows R 4.5.2 emits locale warnings.
- Independent source review found no material defect in the corrected bounded guards. This review used the builder's supplied cases and artifacts.
- Nine Office-tool ownership tests protect refusal and cleanup. Both tools refuse a pre-existing PowerPoint process and recheck the sole hidden automation PID before quitting. Ambiguous ownership retains the application. These process observations are not operating-system isolation.

## Group headings and automatic connector channels

Independent visual inspection of the complete preserved twenty-figure portfolio identified automatic connectors crossing group headings and ambiguous shared channels. The existing router now treats the measured, visible ancestor heading as an obstacle while allowing a route through the rest of its container. A bounded exterior search handles blocked automatic paths. Deterministic identity-based channel spacing reduces coincident routes. Authored waypoint routes and explicit port attachments retain their existing treatment.

Actual Chrome SVG geometry checks at 1080 by 608 found thirty-four heading intersections on the published predecessor and zero on the successor. The successor has zero automatic shape-collision diagnostic records across all twenty figures. Four authored-route collision records remain preserved in their original manually pinned paths. Every fixture's native values compare exactly, including typed identities and signed zero.

The heading-only intermediate had seventeen disjoint shared-channel pairs. The bounded successor has two, in purchase-approval and research-org. This measure counts collinear overlap exceeding eight native coordinate units between connections with four distinct endpoints. Shared-endpoint trunks are excluded. Finite identity-based spacing does not guarantee distinct channels. Some corrected routes travel farther around the figure perimeter. This is a bounded readability improvement.

<details>
<summary>Technical architecture before and after automatic heading protection</summary>

![Predecessor routes cross two group headings](../images/authoring-continuation/routing-before.png)

![Successor preserves headings with bounded exterior connection paths](../images/authoring-continuation/routing-after.png)

Both are actual native SVG exports rendered by Chrome at 1080 by 608. The native graph is unchanged. Export fitting includes the longer successor paths.

</details>

Retained editing is checked against fresh native mounts after group label, font size, font family, font weight and theme font changes. The same React Flow instance remains mounted and its visible connection paths match the fresh instance. The source regression also checks ten incremental cache variants, nested parent movement, authored pins, explicit group ports and presentation-cache invalidation.

An independent reviewer executed the new group-heading regression and existing model52 routing suite successfully, recomputed all twenty geometry records and inspected representative final renders. The reviewer found no material defect in this bounded correction. These checks do not establish native speech, human task effort or universal routing quality.

### Bounded routing cost

A serial Node process compared the published e9bcda1 model with the successor using the identical twenty native fixtures. Each sample parses and projects the fixtures and computes all 214 connection paths. Seven alternating warm samples followed one warm-up per implementation.

| Model | Median | Observed p95 and worst |
| --- | --- | --- |
| Published predecessor | 51.47 ms | 60.14 ms |
| Heading and bounded-channel successor | 59.80 ms | 67.70 ms |

The additional search increases this small-workload CPU cost. These measurements exclude browser rendering and human input. They provide no large-graph or interaction-latency conclusion.

The successor repeats the installed twenty-seven Python tests and thirty-one R assertions, three Python compound-layout tests, nine Office-ownership tests, the installed R compound-layout regression, sixteen Studio tests and three connected-shape tests. Hidden packaged Studio repeats the nineteen-node/eleven-edge grouped workflow, source-guard test and all three ordinary create/edit/save/fresh-reopen/publication workflows. Their minimum fitted label remains 18.52 pixels. The grouped overview alone remains 9.19 pixels and needs its existing detail-page workflow for readable publication.

## Core routing and repair continuation

The continuation from 5c76c7b addresses the two remaining coincident-channel pairs. Deterministic endpoint-turn spacing and matching escape margins separate those paths while retaining explicit port positions. The same twenty original figures now have zero measured disjoint shared-channel pairs, zero heading intersections and zero automatic shape-obstacle collision records in actual Chrome SVG geometry. Four original manually pinned collision records remain. Every native source value remains exact. Aggregate path length changes from 92,432 to 93,284 diagram units, approximately 0.9 percent.

Studio's existing route command now presents named results in Find. It checks shape obstacles and exact collinear overlaps, selects/frames the original connection and respects locked/hidden layers. **Use automatic route** explicitly removes authored waypoints from the chosen connection. The packaged workflow verifies isolated changes, project Undo/Redo, native save/reopen, stale refusals, viewport continuity, shared-channel results, pagination and narrow layout. Numeric/string identities and supplied values remain distinct and exact.

<details>
<summary>Installed desktop authoring renderer with the route review panel</summary>

![Named route findings and explicit automatic-routing action beside the native diagram](../images/authoring-continuation/route-review.png)

Actual Chrome rendering of the installed Python runtime using the public desktopWorkspace mount option and maintained Studio stylesheet. The separate packaged Electron driver verifies the host editing, history and persistence workflow. Native desktop screenshot capture remains technically unavailable.

</details>

The overlap review excludes shared-endpoint channels, self-loops, unsupported curved geometry, perpendicular crossings, near-parallel crowding and caption collisions. It marks incomplete results at 100,000 candidate checks or 200 reported pairs. These are bounded diagnostics. New public constructors or document formats were unnecessary.

Seven alternating warm Node samples of the same twenty fixtures and 214 paths measured median 60.88 ms before and 57.33 ms after, with observed p95/worst 67.22 and 65.23 ms. These small serial CPU samples exclude rendering and human interaction and support no general performance ranking.

Independent source execution covers the original shared-channel fixtures and the overlap review's typed identities, threshold boundaries, source isolation, exclusions and work limit. Review identified an initially missing live layer guard in the repair handler. The final action enforces it alongside source/open-version, mode, read-only and revision checks.

Specialized assistive-technology qualification follows core authoring, publication, performance and API work. Standard keyboard behavior and accessibility semantics remain normal engineering checks. After Narrator closed, native Studio keys opened Commands, created nodes and opened Save As. Screenshot capture still times out, pointer input reports unavailable geometry and the Save As controls were absent from the helper's input cache despite appearing in its accessibility tree. Those helper results establish a partial desktop witness. Packaged background editing and actual Chrome rendering provide the current repeatable product evidence.

## Grouped publication through the normal Studio export workflow

The maintained overview/detail builder now ships with Studio. Choosing PowerPoint for an eligible grouped diagram offers Single diagram (the default), Overview and group details, or cancellation. This is an explicit export operation: it neither rearranges nor replaces the authored Studio project. It reuses public Python DiagramEngine operations and the existing DiagramDocument, reader and PowerPoint implementations.

The nineteen-node, eleven-connection telemetry source produced eight-page books in light and Ink presentation: one projected overview, six declared-group details and an exact full-source appendix. Both final packaged runs retained the mounted chart and project, refused existing output names without changing their bytes, and refused hidden layers without publishing files. Visible locked layers are supported. Theme colors and font are inherited in the overview; authored detail and appendix styling remain intact. Maximum-length source identities, typed numeric versus string identities, signed zero and deterministic derived IDs have focused regression coverage.

Installed Python and R Code reconstruction matched both native books. The original appendix and PowerPoint embedded document matched exactly. Every slide contained native editable shapes/groups and connectors attached to existing slide objects, with unique object IDs and no picture substitution in these fixtures. Seventeen host tests and five installed Python publication tests passed. The existing installed engine baseline remains 27 Python and 31 R assertions; this successor changes the host export workflow and maintained builder, not the engine runtime or scientific APIs.

PowerPoint 16.0 opened the final light deck (SHA-256 `6e325477c3e8610f231eb594deddec93cb2c25a9dad5b9f0dbb41e10a1779777`) with no presentation window. COM changed text and formatting, moved a native group, reattached a connector and requested Office rerouting. SaveAs and a separate PowerPoint process retained the edits, connector objects and attachment sites, and exact archival native document. This is actual Office application editing through COM, not an unassisted human UI test or evidence that arbitrary Office changes reconstruct into the embedded source. The final Ink deck's SHA-256 is `a2087f461fd6b14049da4b4a30d4d7be7c77945e0e08783c73f75676531ba244`.

Actual Chrome reader navigation exercised all sixteen pages and retained the editor within each book. At 1080 by 608 fitted publication dimensions, the overview's minimum label measured 17.20 pixels; details measured 22.40 to 25.60 pixels. The exact original remains 4.36 pixels when shrunk to a single frame. The new views make it readable without pretending the original is a publication-ready single slide.

<details>
<summary>Actual dark overview and light group-detail reader output</summary>

![Ink overview of the supplied telemetry groups](../images/authoring-continuation/publication-overview.png)

![Light group detail with readable editable labels](../images/authoring-continuation/publication-detail.png)

These are unmodified Chrome captures of the actual exported HTML readers. Packaged Electron export and project preservation were checked separately.

</details>

The workflow requires two through eight declared top-level groups, no ungrouped roots and all declared layers visible. It does not infer arbitrary partitions or merge unrelated scientific identities. The standalone Studio project remains a single-diagram project; the derived native book can be edited through R/Python and the document editor, and the deck through PowerPoint. The HTML export is a reader. Export uses no-overwrite publication with the deck linked last and rollback on observed failure. Publication across several files is not crash-atomic: interruption can leave orphan companion files. Choose a new basename and retain the native companions for exact reconstruction.

The packaged Electron checks used the existing installed Python target and reused dependencies. A later test invocation omitted that target from the environment and correctly refused export with `ModuleNotFoundError: No module named 'diagramengine'`; restoring the explicit installed target passed. This is not a fresh-machine or self-contained-runtime qualification. The final driver also checks that the default Single diagram choice still exports the exact native diagram and does not create the additional HTML reader.

## Remaining qualification boundaries

Interactive workstation qualification is explicitly authorized. The earlier native session launched Windows Narrator. Its secondary window returned `Accessibility is limited because the target window has higher Windows integrity than the Computer Use helper.` The user subsequently closed it. Native speech and focus workflows remain unqualified and follow the current core-product priorities. NVDA was absent at the previously checked standard paths.

Installed Diagram Studio and PowerPoint launch and expose their native Windows accessibility trees. Studio's tree includes diagram nodes, connection captions, ports, inspector fields, project controls and status. Before Narrator closed, Studio command-key input and PowerPoint Open input failed with `failed to activate captured window`, including refreshed bindings and a fresh helper JavaScript session. Subsequent Studio keyboard delivery succeeded as recorded above. Native screenshot capture separately times out waiting on the capture channel.

Read-only Windows diagnostics showed an active console session on the Default input desktop, visible unminimized targets and a 2560 by 1440 display. Narrator then owned the foreground. Cleanup of its exact test-owned process received `Access is denied`; the user closed the dialog. The activation error's underlying cause remains unproven. These are observed technical restrictions, with no attribution to user policy.

Manual Office interaction, unassisted human task time and effort, unfamiliar-user accessibility, a clean Windows machine, and independently executed semantic editor comparisons remain open. Automated DOM accessibility and hidden COM checks do not establish those results. Product-Ready 10 remains unqualified.

## Reproduce

Use a new external evidence directory, the matching packaged application, installed Python and desktop PowerPoint with optional pywin32 for the Office check.

```powershell
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE purchase
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE pipeline
node studio/verify-common-workflows.cjs PORTABLE EVIDENCE architecture
python examples/slide-process.py EVIDENCE/source.json --authored-handoff
node studio/verify-edit-source.cjs PORTABLE EVIDENCE EVIDENCE/source.json
node studio/verify-slide-layout.cjs PORTABLE EVIDENCE EVIDENCE/source.json
node studio/verify-group-publication.cjs PORTABLE EVIDENCE EVIDENCE/source.json
node tests/model52.mjs
node_modules/.bin/esbuild tests/group_headers.mjs --bundle --platform=node --format=esm --outfile=EVIDENCE/group-headers.mjs
node EVIDENCE/group-headers.mjs tests/fixtures/group-headers.json
py -3.12 tools/verify_office_editing.py NEW_OFFICE_EVIDENCE FIRST.pptx SECOND.pptx --reroute
py -3.12 tools/verify_office_reopen.py NEW_OFFICE_EVIDENCE FRESH_OFFICE_EVIDENCE
```

The Office tool creates copies in a new directory and uses WithWindow=false. It closes only presentations it opens. Both tools refuse an existing PowerPoint process and retain the application when ownership becomes ambiguous. Keep the original native document and companion files for exact DiagramEngine reconstruction.
