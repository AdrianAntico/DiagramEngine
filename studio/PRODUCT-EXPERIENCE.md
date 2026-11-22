# Diagram Studio product experience

The Windows qualification compared private main `0f5ee3d229264ea53ae6ee496672ea190854a329` with the revised Studio. Each journey uses an isolated profile and keeps application windows hidden. The drivers supply temporary paths to the file picker and use a private clipboard fixture. Screenshots come from Electron's rendered web contents.

## Findings and changes

| Workflow | Baseline finding | Revised interaction |
| --- | --- | --- |
| Start a diagram | A fresh profile opened an editable approval sample. A blank document or template first required creating another project. | The blank canvas offers **Add first shape**, **Start from template**, and **From image**. **File → New from sample** keeps the editable example available. |
| Edit a selection | Everyday fields used schema terminology. The inspector could scroll horizontally and inherit a prior object's deep scroll position. | Common appearance, dimensions, and arrows are visible near the top. Bulk editing shows mixed values and applies only the chosen fields. **Organize selection** opens grouping, alignment, distribution, and stacking. The inspector resets scroll for a new target and keeps focused fields above Apply. |
| Resize or dock a panel | React Flow kept the top-left viewport transform as the canvas shrank. The canvas could become blank while its minimap still showed the graph. | When a resize would hide previously readable content, Studio keeps an object readable at the existing zoom and prefers the selection. The authored viewport returns when it becomes usable. |
| Work with an image draft | Switching or removing the image, cancelling the proposal picker, or leaving a project could lose authored changes. Camera movement could count as an edit. | Adding a reference or cancelling a picker preserves the exact draft. Camera movement and Undo to the original content leave it clean. Destructive actions default to **Keep editing**. Applying the draft is one project edit. |

Desktop design references covered blank and template starts, frequent commands, and contextual formatting. [diagrams.net new diagrams](https://www.drawio.com/docs/manual/new-diagram/) · [Editor tools](https://www.drawio.com/docs/manual/editor/toolbars/) · [Format panel](https://www.drawio.com/docs/manual/editor/panels/format-panel/)

## Measured journeys

Each count is from a matched scripted run at 1,366 × 768 CSS pixels. A click, text entry, template choice, or explicit focus move counts as one action. Timing includes application waits and describes one observed run per task.

| Task from launch | Actions before → after | Observed task time before → after | Mode changes |
| --- | ---: | ---: | ---: |
| Create the first named shape | 4 → 3 | 2,201 → 118 ms | 0 |
| Create the prepared-data pipeline from a template | 4 → 3 | 6,092 → 131 ms | 0 |
| Reach a focused Paste image control | 2 → 1 | 57 → 76 ms | 1 |

The revised first launch exposed all three start actions and Open project. Each trace ended without a renderer error. The matched purchase-approval workflow completed with nine shapes and eight connectors on each build. Both used 84 authoring actions and 10 reopen/export actions, with exact fresh-process reopen. The observed authoring times were 12.44 s before and 13.37 s after. A separate headless Chrome comparison at 620 × 720 found zero hit-testable objects before and three after. Resize kept the document bytes, zoom, and revision. Returning to a wide canvas restored the authored transform. Actual wheel zoom created one viewport change.

## Packaged verification

The workspace driver keeps a hit-testable shape label in Diagram at all five requested sizes, from 1,920 × 1,080 to 620 × 720 CSS pixels, at a 1.25 device scale. Changing dock tabs preserves selection and the native document. Source and inspector panels scroll independently. The workspace, manual editing, and nested-group drivers cover undo/redo, reopening, native export, signed zero, adjacent binary64 precision, and distinct numeric and string object identities. The manual driver also changes a width and arrowhead through Properties, groups two distinct typed shapes through Organize selection, and undoes each edit back to the exact prior document. A separate installed Python and R run reconstructed the exported pipeline from public constructor source, including its named port attachments. The desktop export produced six diagram shapes, three editable caption shapes, and five attached native PowerPoint connectors. A loopback browser embedding check also passed create, edit, save, reopen, and stale-revision refusal.

The local paste-to-diagram workflow produced four editable shapes and three directed connectors. One trace reached its initial draft after 3.90 s and its editable result after 13.19 s. It passed draft edit, apply without a modal, Undo/Redo, SVG export, and exact fresh-process reopen. The dense case produced a useful partial draft of 27 shapes with zero confirmed connectors. Connector recognition on that input remains open.

## Reproduce

Set `DIAGRAMENGINE_PLAYWRIGHT` to an installed Playwright module and use an evidence directory outside the repository. `PORTABLE` is the directory containing `DiagramEngine Studio.exe`.

```text
node --test studio/tests.mjs
node studio/verify-start-experience.cjs PORTABLE EVIDENCE candidate
node studio/verify-manual-authoring.cjs PORTABLE EVIDENCE
node studio/verify-workspace.cjs PORTABLE EVIDENCE 1.25
node studio/verify-group-content-edit.cjs PORTABLE EVIDENCE tests/fixtures/publication-nested.json
node studio/verify-connected.cjs PORTABLE EVIDENCE
node studio/verify-draft-protection.cjs PORTABLE EVIDENCE tests/fixtures/reconstruction-flowchart.png tests/fixtures/artifact-release-review.json
node studio/verify-direct-reconstruction.cjs ELECTRON_EXE EVIDENCE tests/fixtures/reconstruction-flowchart.png DENSE_IMAGE
node studio/verify-professional-workflows.cjs PORTABLE EVIDENCE candidate process
node studio/verify-desktop.cjs PORTABLE EVIDENCE
node studio/verify-night-mode.cjs PORTABLE EVIDENCE
```

Use the `baseline` argument for the startup driver with the original portable build. Use `candidate` for both professional workflow runs so both use the file export contract. `DENSE_IMAGE` is a local reference image.

## Acceptance boundary

Scripted runs measure task completion, focus, recovery, and editable output structure. Unaided first-time users are needed to assess discovery and comparative human performance. The PowerPoint check inspected native Office Open XML objects and their attachments. Edits in an image draft stay in the current session until Apply. Properties edits require Apply before changing the selection.
