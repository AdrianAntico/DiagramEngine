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

## Remaining qualification boundaries

Windows Narrator is present. NVDA was not found at the checked standard installation paths. Native screen-reader speech and focus workflows have not been executed. They engage the live desktop/audio, which is deferred under the standing workstation policy.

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
py -3.12 tools/verify_office_editing.py NEW_OFFICE_EVIDENCE FIRST.pptx SECOND.pptx --reroute
py -3.12 tools/verify_office_reopen.py NEW_OFFICE_EVIDENCE FRESH_OFFICE_EVIDENCE
```

The Office tool creates copies in a new directory and uses WithWindow=false. It closes only presentations it opens. Both tools refuse an existing PowerPoint process and retain the application when ownership becomes ambiguous. Keep the original native document and companion files for exact DiagramEngine reconstruction.

