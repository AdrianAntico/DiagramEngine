# DiagramEngine capability roadmap

This roadmap and its [machine-readable companion](killer-capabilities.json) track supported workflows and their verification. Scores are engineering assessments of the named capability. An independent reviewer has yet to certify any 10/10.

## Scorecard

| ID | Capability | Score | Status | Complete |
| --- | --- | ---: | --- | :---: |
| K01 | Image → editable diagram | 5/10 | Functional | ☐ |
| K02 | Natural-language authoring | 4/10 | Functional | ☐ |
| K03 | Automatic professional redesign | 6/10 | Functional | ☐ |
| K04 | Diagram ↔ code and structured models | 5/10 | Functional | ☐ |
| K05 | Semantic diagram intelligence | 4/10 | Functional | ☐ |
| K06 | Professional publication | 7/10 | Advanced | ☐ |
| K07 | Interactive and executable diagrams | 1/10 | Foundation | ☐ |
| K08 | Continuous source synchronization | 3/10 | Functional | ☐ |
| K09 | Visual version control | 4/10 | Functional | ☐ |
| K10 | Design-system transformation | 5/10 | Functional | ☐ |
| K11 | Local AI Studio operator | 4/10 | Functional | ☐ |

**Status progression** · Not Started → Foundation → Functional → Advanced → Product-Ready → Complete

**Score rubric** · 0 absent, 1–2 foundation or prototype, 3–4 limited working functionality, 5–6 common workflows with limitations, 7 strong with gaps, 8 product-ready in scope, 9 exceptional, 10 independently evidenced best-in-class capability.

**Engineering order** · K01 → K11 → K02 → K03 → K05 → K04 → K06 → K10 → K09 → K08 → K07

The initial source and evidence audit is anchored at `c97191b623f2df34a399ab084e8ef01fbcd19677`. A row's verification commit identifies the source behind its evidence. Historical evidence is cited where the underlying workflow was previously exercised.

## K01 · Image → editable diagram

Reconstruct a visual reference as native, editable shapes and connections.

- **Workflow** Select a reference in Compare, interpret locally or import a proposal, preview faithful and redesigned native diagrams, review uncertain objects, then apply, edit, save and publish. The guarded coding-agent handoff remains available.
- **Evidence** Reference-based agent handoff and guarded adoption work. The Enterprise AI witness has 1,075 editable objects and 38 connections. Faithful and redesign briefs give the agent different objectives. The packaged Studio check selected Professional Redesign, adopted the native candidate, focused the noted node, and saved and reopened it with all native objects preserved. Resolve removed only the review note and Undo restored the exact native records in the same packaged workflow. A 104-note packaged check used keyboard paging to select a connection after 103 node notes, resolved its note, and restored the original connection through Undo. A separate fresh four-box screenshot produced four exact labels and all three directed relationships through the offline reader. Both modes rendered in packaged Studio. Apply, note review, Undo/Redo, exact reopening, SVG and three attached native PowerPoint connectors passed. The LLaVA interpretation of a different fresh image was refused. Redesign reattached the displaced flowchart branch to its facing sides. The resulting native route cleared the adjacent node, and PowerPoint retained all six connector attachments. Image evidence review now preserves the original candidate, explains unsupported endpoint and region claims, and recovers a separate native document from local observations. The held-out controlled raster recovered two correct directed edges and withheld the unsupported headless line. The same skewed JPEG that refused on direct reading yielded four exact regions and two directed links from four caller-supplied corners. The optional owner sealed five unresolved stroke interpretations with no numeric beliefs. Packaged Studio then passed reconstruction, redesign, a confirmed natural-language edit to the recovered graph, exact reopening, and structural inspection of attached native PowerPoint connectors on the separate labeled raster fixture. Packaged Studio now suggests a source-bound board outline and asks for separate frame confirmation and native Apply. The controlled board recovered four regions and two directed links with declared working dimensions. Its encoded source and native provenance survived save/reopen. A low-contrast photograph and the Enterprise AI image both abstained.
- **Missing** Qualified photo, sketch, unrestricted shape and complex architecture inference. The installed LLaVA model misread label text and geometry and changed the topology.
- **Dependencies** Native DiagramEngine validation and layout, Studio project revisions, and a chosen interpreter. Offline raster recognition uses optional Pillow and NumPy. Windows OCR supplies editable labels where available.
- **Acceptance** Reproduce several unseen images in both modes, preserve confirmed topology, expose unresolved interpretations, and verify native editing, reconstruction, reopening and publication.
- **Next** Qualify physical whiteboard photographs and sketches with a stronger available interpreter. Investigate automatic corner proposals while retaining explicit confirmation. Extend faithful recognition and redesign checks to more layouts with complex routed connectors.
- **Verified source** `a673eb19f7034a8d4980ed9b435d6624e81ccc75`
- **Tests and demonstrations** [verify-reference-workspace.cjs](../../studio/verify-reference-workspace.cjs) · [enterprise-ai-platform.py](../../examples/enterprise-ai-platform.py) · [ACCEPTANCE.md](../../studio/ACCEPTANCE.md) · [verify-image-reconstruction.cjs](../../studio/verify-image-reconstruction.cjs) · [IMAGE-AND-OPERATOR.md](../../docs/qualification/IMAGE-AND-OPERATOR.md) · [IMAGE-EVIDENCE-REVIEW.md](../../docs/qualification/IMAGE-EVIDENCE-REVIEW.md) · [RECTIFIED-IMAGE-EVIDENCE.md](../../docs/qualification/RECTIFIED-IMAGE-EVIDENCE.md)

## K02 · Natural-language authoring

Turn a user brief into reviewable diagram creation and edits.

- **Workflow** Select objects, describe routine edits in ordinary language, request a local proposal, and approve the revision-bound preview. A guarded coding-agent handoff remains available for larger tasks.
- **Evidence** The direct packaged Studio workflow completed two distinct label edits in one local Mistral proposal. In the matched three-task comparison, the revised guided workflow completed one exact task versus zero for the existing one-shot contract. Two guided tasks became valid native previews, including one with a group placement error. A development rerun recovered an exact branch and style edit with one requested connection ID correction. An explicit add-inside-and-connect request now compiles native requirements. Packaged Studio rejected root placement, verified a focused model correction, and rechecked the committed values. A separate packaged preview compiled a fully specified group-and-connection request with no model calls and preserved the typed IDs through Apply and reopening. A root placement request then extended the reconstructed graph and preserved every prior node and connector record. One adaptive preview now compiles rooted or grouped placement, typed rename, fill, and links. Packaged Studio verified a three-operation edit and a missing-label refusal. A separate exact request created two root nodes and their connector as one undoable edit without an existing selection, using 17 native goal checks.
- **Missing** Broader intent interpretation, consistently exact group placement, clarification of ambiguous requests, and robust branch-and-style plans.
- **Dependencies** Native typed identities, scoped Operator preview and optional installed communication and reasoning advice.
- **Acceptance** Create a diagram and apply several scoped conversational edits, preview the changes, refuse ambiguous edits and undo an accepted plan without altering unrelated records.
- **Next** Expand supported request intent against independent cases, with particular attention to ambiguity and multiple linked edits.
- **Verified source** `a673eb19f7034a8d4980ed9b435d6624e81ccc75`
- **Tests and demonstrations** [tests.mjs](../../studio/tests.mjs) · [handoff.mjs](../../studio/handoff.mjs) · [HOST.md](../../studio/HOST.md) · [INTELLIGENCE-INTEGRATION.md](../../docs/architecture/INTELLIGENCE-INTEGRATION.md) · [INTELLIGENCE-STUDIO.md](../../docs/qualification/INTELLIGENCE-STUDIO.md) · [PLAN-TO-INTENT.md](../../docs/qualification/PLAN-TO-INTENT.md) ? [ADAPTIVE-STUDIO.md](../../docs/qualification/ADAPTIVE-STUDIO.md)

## K03 · Automatic professional redesign

Improve composition while preserving supplied relationships.

- **Workflow** Use ArrangeForFrame in R or Python, or preview and approve frame reflow in Studio. Publish a multi-panel overview and detail set for dense declared sections.
- **Evidence** The single-canvas proposal searches alternate attachment sides and checks per-caption gaps, crossings and fitted size. The architecture witness improved from 27.7 px to 7.2 px worst caption gap at 1080 × 608. A pinned 38-module production dependency graph passed installed bilingual frame reflow, with 84 exact source relationships. Smallest fitted text was 7.37 px versus 5.84 px on plain ELK, with more crossings. The nested overview fitted 21.60 px.
- **Missing** A single readable frame for dense directed graphs, reduced crossings without losing fitted label size, and broader independent real-world layout evidence.
- **Dependencies** Native arrangement, ELK/Dagre, route and caption review, Studio history.
- **Acceptance** Show repeated visual improvement across unrelated dense graphs while retaining topology and existing ports, with cancellation, Undo/Redo and exact native reconstruction.
- **Next** Improve dense connector ordering and shared channels on the pinned production graph and a separate held-out topology.
- **Verified source** `0f054f38c635829e17dd9fef7f2e7554b72fd787`
- **Tests and demonstrations** [SLIDE-LAYOUT.md](../../studio/SLIDE-LAYOUT.md) · [QUALITY-LEDGER.md](../../studio/QUALITY-LEDGER.md) · [slide_frames.mjs](../../tests/slide_frames.mjs) · [NATIVE-COMPOSITION.md](../../docs/qualification/NATIVE-COMPOSITION.md) · [MODULE-DEPENDENCY-WITNESS.md](../../docs/qualification/MODULE-DEPENDENCY-WITNESS.md)

## K04 · Diagram ↔ code and structured models

Create editable diagrams from structured sources and return supported structured changes.

- **Workflow** Generate R or Python or exchange supported structured interchange, then compare or reconcile saved native revisions.
- **Evidence** Executable R/Python reconstruction and bounded Mermaid, DOT, draw.io and BPMN interchange are qualified. The reconciled production dependency diagram reconstructed exactly from generated R and Python, preserving 85 native connections and the supplied metadata.
- **Missing** Schema-specific reverse patches into external authoring formats and independent source-specific acceptance.
- **Dependencies** Native Save/Open and Code, K05 semantics, source adapters and stable identities.
- **Acceptance** On each declared adapter, round-trip authored examples, preserve identities and values, and refuse ambiguous or unsupported reverse transformations.
- **Next** Select a literal external schema with stable record identities and verify one reviewable reverse edit.
- **Verified source** `3503d8613ae95d4baed4294ca3a2bd2a1e935904`
- **Tests and demonstrations** [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [interchange6.mjs](../../tests/interchange6.mjs) · [precision8.mjs](../../tests/precision8.mjs) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [NATIVE-REVISION-REVIEW.md](../../docs/qualification/NATIVE-REVISION-REVIEW.md)

## K05 · Semantic diagram intelligence

Explain and validate meaning that the author declares.

- **Workflow** Declare typed port attachments or explicitly select directed dependency relationships for read-only prerequisite and impact analysis.
- **Evidence** Native ports and the bounded BPMN subset validate declared structure. Installed R and Python agreed on reachability, shortest-hop evidence and a 38-node plan over 84 exact production imports. Cycle tests retain typed edge identities and withhold the plan.
- **Missing** Additional opt-in domain constraints and a Studio workflow for reviewing reachability and cycles.
- **Dependencies** Typed node/edge identities, typed ports and public validation.
- **Acceptance** Explain invalid supplied relationships and unreachable components for supported models while a generic diagram retains ordinary semantics.
- **Next** Present the declared dependency evidence on native diagrams and qualify a second professional dependency model.
- **Verified source** `3503d8613ae95d4baed4294ca3a2bd2a1e935904`
- **Tests and demonstrations** [BPMN.md](../../docs/BPMN.md) · [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [test_bpmn.py](../../tests/test_bpmn.py) · [DEPENDENCIES.md](../../docs/DEPENDENCIES.md) · [test_dependencies.py](../../tests/test_dependencies.py)

## K06 · Professional publication

Publish the same editable source as presentations, readers and figures.

- **Workflow** Export editable slides and SVG, publish native HTML overview and detail pages, or print each native sheet to a mixed-orientation PDF.
- **Evidence** Grouped and connected publications retain the exact original appendix. Native Office reconnect, reposition and fresh reopening were exercised. Reader navigation fits detail pages. Five flowchart stencils now preserve distinct off-center named connector sites. Actual PowerPoint edited, reconnected and reopened matched R and Python decks. The production dependency publication delivered five editable pages with exact attachments and archive. Installed R and Python readers produced matching Chrome PDFs. Matching each sheet made the tall detail example's selected label 50 percent larger, with selectable text and native vector geometry.
- **Missing** Broader native Office route and type fidelity for complex scenes, independent presentation review, and named-page PDF checks across other browser engines.
- **Dependencies** K03 composition, native SVG/HTML/Office writers, R/Python companions.
- **Acceptance** Produce readable, editable matched outputs from varied graphs with explicit limitations and exact original appendices.
- **Next** Qualify extended Office route and type fidelity and richer multi-page PDF compositions.
- **Verified source** `95f26fba559d9e01ac8ceb148608cb82f9f96be7`
- **Tests and demonstrations** [POWERPOINT.md](../../docs/POWERPOINT.md) · [test_overview_publication.py](../../tests/test_overview_publication.py) · [verify_overview_reader.py](../../tools/verify_overview_reader.py) · [NATIVE-COMPOSITION.md](../../docs/qualification/NATIVE-COMPOSITION.md) · [NATIVE-STENCIL-PORTS.md](../../docs/qualification/NATIVE-STENCIL-PORTS.md) [Mixed PDF](../qualification/MIXED-PAGE-PDF.md)

## K07 · Interactive and executable diagrams

Explore model behavior using explicitly defined execution semantics.

- **Workflow** Choose explicit dependency edges to inspect a deterministic prerequisite-first plan and the exact edges that support it.
- **Evidence** Installed R and Python produce matching typed plans and withhold them for cyclic prerequisites. The production witness ordered 38 reviewed source modules.
- **Missing** A closed data-only execution model, deterministic event traces and scenario controls.
- **Dependencies** K05 model semantics and a safe, isolated execution boundary.
- **Acceptance** Execute a closed, data-only model with reproducible steps, refuse undeclared actions, and preserve the original diagram.
- **Next** Specify a bounded scenario format for a single declared workflow family before adding a simulator.
- **Verified source** `3503d8613ae95d4baed4294ca3a2bd2a1e935904`
- **Tests and demonstrations** [CONTRACT.md](../../docs/CONTRACT.md) · [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [browser_reader52.js](../../tests/browser_reader52.js) · [DEPENDENCIES.md](../../docs/DEPENDENCIES.md) · [NATIVE-REVISION-REVIEW.md](../../docs/qualification/NATIVE-REVISION-REVIEW.md)

## K08 · Continuous source synchronization

Update a diagram from an external source while retaining reviewed local edits.

- **Workflow** Replay reviewed native edits over an explicitly supplied source revision from a common saved base.
- **Evidence** A real source revision added one import to the 38-module diagram. Both installed languages retained 85 connectors plus reviewed placement and styling. Studio refuses replay of visual edits on a different diagram identity and retains its canvas-view decision.
- **Missing** Automatic source notifications, persisted provenance contracts for other adapters and integration with external source writers.
- **Dependencies** K04 adapters and K09 conflict-aware change review.
- **Acceptance** Detect a source change, preview its effect, retain independent layout and styling, and refuse stale or conflicting updates without rewriting the project.
- **Next** Attach an explicit revision receipt to one supported structured source adapter.
- **Verified source** `3503d8613ae95d4baed4294ca3a2bd2a1e935904`
- **Tests and demonstrations** [README.md](../../studio/README.md) · [project.mjs](../../studio/project.mjs) · [tests.mjs](../../studio/tests.mjs) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [verify_reviewed_dependencies.py](../../tools/verify_reviewed_dependencies.py)

## K09 · Visual version control

Review diagram-aware changes and reconcile compatible edits.

- **Workflow** Compare two native diagrams by typed element identity, or reconcile reviewed edits with an incoming revision.
- **Evidence** Additions, removals, field values and order are inspectable in R and Python. Competing same-field edits and coupled connector endpoints or reparenting refuse; invalid combinations never return a partial result.
- **Missing** A Studio side-by-side revision view, conflict resolution interface and independently exercised Git review workflows.
- **Dependencies** Native identities, project history and validation.
- **Acceptance** Review added, removed, changed and moved records across projects, merge compatible edits, and preserve explicit conflicts for the user.
- **Next** Show two saved revisions and their exact typed differences in the Studio review surface.
- **Verified source** `3503d8613ae95d4baed4294ca3a2bd2a1e935904`
- **Tests and demonstrations** [project.mjs](../../studio/project.mjs) · [tests.mjs](../../studio/tests.mjs) · [README.md](../../studio/README.md) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [test_revision_review.py](../../tests/test_revision_review.py)

## K10 · Design-system transformation

Restyle an existing diagram while preserving data and topology.

- **Workflow** Build one DesignParams theme and role-style system. Preview or save Restyle results, and apply reviewed complete native arrays with the existing revision guard.
- **Evidence** Typed document themes and appearance reuse are working. They share native undoable style transactions. Installed R and Python produced two visual systems over the same coastal graph, with typed exceptions and unchanged geometry, ports, metadata and relationships. Browser Apply, Undo/Redo and stale refusal passed. Editable decks retained native gradients and attached connectors.
- **Missing** Broader study of expressive design systems, responsive restyling in demanding models, and a dedicated first-party preview workflow for reusable styles.
- **Dependencies** ThemeParams, native styles, K03 layout and retained Edit selection.
- **Acceptance** Preview and apply multiple visual systems to the same graph, preserve scientific data and authored design exceptions, and undo through the usual Studio workflow.
- **Next** Exercise the same reusable systems across independently composed scientific and technical examples, including readable responsive publications.
- **Verified source** `0f054f38c635829e17dd9fef7f2e7554b72fd787`
- **Tests and demonstrations** [API.md](../../docs/API.md) · [MANUAL-AUTHORING.md](../../studio/MANUAL-AUTHORING.md) · [README.md](../../studio/README.md) · [DESIGN-SYSTEMS.md](../../docs/DESIGN-SYSTEMS.md) · [design-system.py](../../examples/design-system.py) · [design-system.R](../../examples/design-system.R)

## K11 · Local AI Studio operator

Let local and frontier models propose scoped native edits through a compact, validated operation interface.

- **Workflow** Discover scoped operations and stage typed plans by JSON or by asking an installed local model. Review live before/after records, apply once, undo or redo, and persist through Studio.
- **Evidence** The deterministic eight-action plan changed six exact records and passed native history, reopening and SVG. Optional owner calls used the independently repaired CommunicationIntelligence wheel and installed ReasoningIntelligence compiler. Typed handles improved the same Mistral model from 0/3 to 1/3 exact tasks and from 0/3 to 2/3 valid native previews. Packaged Studio completed a separate two-label task, with exact save/reopen. The first matched grouping and branch cases did not complete exactly. A later targeted retry recovered the exact branch and style plan, with two calls and unchanged unrelated records. A fresh held-out group plan repeated a redundant move and was refused atomically. The five-profile follow-up returned 1/2 exact for typed goal evaluation versus 0/2 for baseline, structured context, communication cue, and combined cue plus reasoner. Packaged Studio verified the targeted parent repair, manual refusal, Undo/Redo and exact reopen. Reducing the model vocabulary yielded zero exact plans on two follow-up tasks. The direct specification path passed the held-out task with the same intent checks and explicit Apply. The packaged flow also applied an explicitly located node and connection to a reconstructed diagram, with exact history and editable publication records. The native action receipt now checks typed dependencies on records created by earlier steps. In two fresh matched editing cases and one ambiguity case, adaptive staging completed both edits and clarified the ambiguity with zero model calls. The fixed model completed one of the two edits. A bounded connector-direction repair used the same applied goal checks. The mounted fixed-provider witness passed a sole correction and refused an extra field and multiple unmet goals.
- **Missing** Reliable multi-action plans across more task types, broader live-model recovery and independent evidence of the owner packages' specific contributions.
- **Dependencies** The DiagramEngine editor store and native operation contract, an optional trusted model host, and host-managed persistence. Guidance and dependency review are optional owner calls.
- **Acceptance** A real local model completes representative typed tasks with no unintended edits. Users can inspect, approve, apply, undo, save, reopen and export. Stale and ambiguous requests refuse.
- **Next** Qualify bounded correction across distinct error classes and fresh multi-operation tasks while preserving the same native predicates.
- **Verified source** `a673eb19f7034a8d4980ed9b435d6624e81ccc75`
- **Tests and demonstrations** [OPERATOR.md](../../docs/OPERATOR.md) · [verify-operator.cjs](../../studio/verify-operator.cjs) · [verify-studio-operator.cjs](../../studio/verify-studio-operator.cjs) · [IMAGE-AND-OPERATOR.md](../../docs/qualification/IMAGE-AND-OPERATOR.md) · [INTELLIGENCE-INTEGRATION.md](../../docs/architecture/INTELLIGENCE-INTEGRATION.md) · [INTELLIGENCE-STUDIO.md](../../docs/qualification/INTELLIGENCE-STUDIO.md) · [PLAN-TO-INTENT.md](../../docs/qualification/PLAN-TO-INTENT.md) ? [ADAPTIVE-STUDIO.md](../../docs/qualification/ADAPTIVE-STUDIO.md)
