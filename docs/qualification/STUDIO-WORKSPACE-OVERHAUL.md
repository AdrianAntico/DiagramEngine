# Diagram Studio workspace overhaul

## Reproducing the blank canvas

The installed build from `2a989686bddce2de9012586a1245fa7c14046aa0` reproduced the reported failure with the supplied analytics infographic. At 1360 × 860, opening the review list displayed 25 entries and grew the shared grid row to 5,140 CSS pixels inside a 724-pixel workspace. Wheeling over the left list moved the whole workspace by 2,400 pixels. Visible canvas height fell from 203 pixels to zero while the camera stayed identical. Switching Code → Compare restored the original view. At 767 × 680, the stacked preview began below the workspace at scroll position zero.

## Workspace and workflow

- The application owns a fixed viewport. Source, code, and the active authoring panel scroll separately. Dividers resize the available canvas without moving its camera. Fit reframes the drawing on demand.
- Compare puts Paste, Add files, and Convert at the top of the source pane. The progressive draft appears beside the original. Stop keeps the current candidate. Use this diagram applies one undoable project change. The toolbar targets draft history while a draft is active and project history after adoption.
- Findings summarize actual categories and reveal one item at a time. Navigation can select and frame the native object, show its source crop when available, and open the existing correction commands. Deferral leaves the current document and evidence intact.
- The desktop canvas keeps creation, Fit, and selection actions visible. Canvas tools holds options for layout, grouping, publication, and playback. The workspace Tools menu and Commands keep design and dependency analysis available.

The resizable panels and persistent Fit action are supported by established editor patterns. [draw.io editor workspace](https://www.drawio.com/docs/manual/editor/) · [draw.io format panel](https://www.drawio.com/docs/manual/editor/panels/format-panel/) · [Figma design-file navigation](https://help.figma.com/hc/en-us/articles/15297425105303-Explore-design-files)

## Verify on Windows

Set `DIAGRAMENGINE_PLAYWRIGHT` to the installed Playwright module. Run these drivers against a packaged build and an external evidence directory. The Electron windows stay hidden and use independent profiles. The paste driver replaces the clipboard adapter with a fixture for the test process. Source images and captures from the supplied infographic remain in the workstation evidence directory.

| Driver | Coverage |
| --- | --- |
| `node studio/verify-direct-reconstruction.cjs EXE EVIDENCE FLOWCHART_PNG INFOGRAPHIC_PNG` | Paste, drop, progressive conversion and cancellation, native drag and resize, label and caption, apply, Undo/Redo, fresh-process reopen, SVG, source scrolling, window resize, and mode switching. |
| `node studio/verify-workspace.cjs PORTABLE EVIDENCE 1.25` | Side and bottom Properties, keyboard and pointer divider control, independent scrolling, command popovers, retained selection and inspector drafts, project persistence, and all workspace modes. |
| `node studio/verify-reconstruction-correction.cjs PORTABLE EVIDENCE FLOWCHART_PNG PROPOSAL_JSON candidate` | With `DIAGRAMENGINE_STUDIO_ELECTRON` set to the packaged EXE, test native review actions, typed endpoints, source captions, history, and persistence. |
| `node studio/verify-night-mode.cjs PORTABLE EVIDENCE` | Contrast, hover, keyboard activation, compatible native appearance, and preference retention in a fresh packaged process. |

## Observed outcomes

- In packaged Compare at 1400 by 920, a 470-pixel scroll was confined to the source pane. The workspace and page stayed at scroll position zero. The canvas kept the same bounds, about 869 by 475 CSS pixels, and the same camera before and after the wheel gesture.
- Compare stayed usable at 1040 by 710, 780 by 760, 620 by 720, and 560 by 780. Wider windows display the source beside the diagram. The smallest tested Compare size stacked the source and left a canvas about 543 by 156 CSS pixels.
- The Windows workspace driver at 125% display scale passed from 620 by 720 to 1920 by 1080. Expanding the Properties form increased its content to 1,346 CSS pixels while its scrollport and the canvas each stayed 584 pixels high. The saved project reopened with the tested native identities, values, and relationships.
- The correction workflow reversed typed endpoints, retained the connector identity, reversed authored waypoints, applied direction and caption, and exported both SVG arrow markers. Draft Undo/Redo and adopted project Undo/Redo both worked. The corrected graph reopened in a fresh process.
- All 42 Studio Node tests passed. The bundled R and Python editors matched the compiled Studio asset. Generated R and Python rebuilt an edited native project with the same parsed document and exact numeric values. PowerPoint structure for that graph contained five native shape or text records and three attached connectors. Night mode and its contrast passed in the sampled controls and persisted across packaged processes.

The original infographic remains a difficult reconstruction input. Its automatic draft recovered 27 objects and no confirmed connections. The maintained flowchart recovered four labeled shapes and three directed relationships. Commercial readiness still needs unaided customer testing and stronger recall for dense references.

## Everyday editing follow-up

The packaged baseline switched to the reference workspace when its file picker was cancelled. It also saved the original project from the visible reconstruction draft and suggested the filename `studio.json`. The revised Image workspace stays put on cancellation and identifies the displayed draft. Save and Export are available after applying it. Returning to Diagram lets the user save the original without invalidating a matching staged draft. New saves suggest a title-based `.destudio` filename. Save As keeps the current filename.

Properties now follows the selected native shape or connection. Label and title fields come first, advanced identity details are collapsed, and Apply stays visible in long forms. The main canvas tools stay in place on selection changes. The initial authoring check exposed a toolbar variable that shadowed the model's selection-style operation. Quick styles and appearance reuse call the native operation after the correction.

Run `studio/verify-draft-scope.cjs` against the installed package with a flowchart PNG and `tests/fixtures/artifact-release-review.json`. The driver verifies actual Studio Save and Save As dialogs, scopes the disabled commands, and checks that the file holds the native identity the user intended to save.
