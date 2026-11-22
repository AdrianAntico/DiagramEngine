# Standalone Studio agent qualification

The Windows Studio uses its native project, editor and renderers with the installed AWGenAI 0.2.0 bridge. The shared provider code is pinned to AnalyticsWorkstation `d079c7c8aa5322aa91fd5f6a33533d5d134d640b`, tree `79f4a762a42efcb45a142d88f69d7f08f475745f`. The exact installed CLI matches Git blob `478d1d92aff228f9ff84f0686e300901a50c24de`. The owner changes expose provider discovery and optional LM Studio text inference on loopback through the existing OpenAI-compatible transport. The owner also corrected raw CLI packaging on Windows. [Studio workflow](../../studio/AGENT.md) · [Provider contract](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/main/docs/DIAGRAM-AI-PROVIDER.md)

## Live local models

One Mistral run asked for identifiers that Studio assigns itself. The wording that explicitly named two new steps produced two editable objects and the directed Intake-to-Review connection. Its editable result survived native validation and required explicit Apply. The full request and follow-up phase took 40.77 s across four calls. Three subsequent replies were refused. Two replies reported 190 and 126 output tokens, with provider times 8.07 s and 7.32 s. The older server did not report the initial proposal’s token counts.

An initial LLaVA run received the production render of overlapping Intake and Review nodes. Four incomplete replies exhausted its budget after 70.03 s. The canvas stayed unchanged. With a compact menu of local repairs, the installed model inspected the native render, selected a precise move and reduced measured overlaps from one to zero. The native roles, labels and connector records were preserved. The final packaged run took 14.15 s from Run to preview and made one call. The provider reported 19 output tokens and 5.78 s. LLaVA's legacy input-token count cannot estimate image cost. An explicit Operator action previewed the same placement in 1.60 ms once the coordinates were supplied. That measurement covers validation and staging of the known patch. The agent measurement includes rendering, selecting the correction, validation and rereview.

The probes use hidden Electron, isolated profiles, the existing Ollama service and installed models. During the first probe, workstation-wide NVIDIA memory ranged from 2,752 MiB to 8,959 MiB. These are individual observations. They include desktop activity, model loading, calls and native rendering.

## Packaged workflow and native artifacts

The controlled Ollama responder exercises the real packaged AW request path. The Windows witness checks creation, before-and-after production images, a refused arbitrary command, retained native refinement, Undo/Redo, a native theme and named port edit, connector reattachment, two Motion keyframes and an exact sample, save/reopen, cancellation and provider loss. It also opens a Python manifest, reviews an added declaration, enters the Assistant from the source review, applies the update, retains a manually styled node and undoes the update exactly.

The agent publication writes a native multi-slide deck, exact original native appendix, slide manifest and HTML reader. The two exported slides each contain four native shapes and one native connector attached at both ends. A separate installed R/Python witness reproduces the same Motion midpoint and native appendix. This run qualifies the package structure and companion reconstruction. Office desktop editing of this specific artifact remains unverified.

The packaged image witness uses the maintained flowchart raster through clipboard intake, real AWGenAI vision transport, the production reconstruction worker and native draft adoption. Four editable shapes and three directed connectors survive Apply and Undo. The complex image holdouts from the preceding qualification showed no live vision accuracy gain over the deterministic pipeline. Harbor retained three of ten true links, Batch Release retained three of eleven, and the infographic remained partially reconstructed. [Frozen complex-image comparison](AW-DUAL-HOST.md)

## Reproduce

Run from an authenticated checkout with installed native dependencies, AWGenAI and a supported headless browser. Supply the path to the packaged Windows executable and a new evidence directory.

~~~powershell
node --test studio/tests.mjs studio/agent-job.test.mjs studio/agent-native.test.mjs
node studio/verify-native-agent.cjs $studioExe $newEvidence
$env:DIAGRAMENGINE_AW_ASSIST_WITNESS = '1'
node studio/verify-aw-studio.cjs $studioExe $newEvidence tests/fixtures/reconstruction-flowchart.png
~~~

The packaged checks use an isolated loopback responder and a hidden Electron window. The reports label those runs as fixtures. The affected JavaScript suites passed 67 tests. The installed Python suites passed 71 tests and 43 subtests, with three optional owner checks skipped. Native capture coverage includes full-page, typed selection, crop, page identity, pixel framing and bounded cancellation. The Python runtime selects a locally installed Chrome or Edge. Real AI tasks require a reachable local provider and supported installed model.

## Remaining qualification

The agent is a bounded drafting and refinement feature. Local vision is useful for some measured corrections and remains variable on unfamiliar diagrams. There is no measured accuracy lift on the frozen complex image corpus. The largest practical next tests are independent review of dense repairs and unaided standalone use. Hosted providers, token streaming, organization-scale agent edits, and unsupervised project persistence are outside the verified standalone scope. LM Studio is verified through its loopback request contract and controlled responder. An installed LM Studio workstation session remains unverified.
