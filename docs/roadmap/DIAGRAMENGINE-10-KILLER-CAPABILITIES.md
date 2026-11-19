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
| K07 | Interactive and executable diagrams | 3/10 | Functional | ☐ |
| K08 | Continuous source synchronization | 3/10 | Functional | ☐ |
| K09 | Visual version control | 4/10 | Functional | ☐ |
| K10 | Design-system transformation | 5/10 | Functional | ☐ |
| K11 | Local AI Studio operator | 4/10 | Functional | ☐ |

**Status progression** · Not Started → Foundation → Functional → Advanced → Product-Ready → Complete

**Score rubric** · 0 absent, 1–2 foundation or prototype, 3–4 limited working functionality, 5–6 common workflows with limitations, 7 strong with gaps, 8 product-ready in scope, 9 exceptional, 10 independently evidenced best-in-class capability.

**Engineering order** · K03 → K10 → K06 → K04 → K05 → K09 → K08 → K07 → K01 → K02 → K11

The initial source and evidence audit is anchored at `c97191b623f2df34a399ab084e8ef01fbcd19677`. A row's verification commit identifies the source behind its evidence. Historical evidence is cited where the underlying workflow was previously exercised.

See the [core-engineering audit and demonstrations](../qualification/CORE-ENGINEERING.md) for visual, performance and competitive evidence and the limits of the current checkpoint.

See [competitive workflow benchmarks and qualification gates](../qualification/COMPETITIVE-GAPS.md) for the current campaign's matched artifacts, scope and independent acceptance requirements.

The [professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) records the latest installed evidence and remaining scope.

## K01 · Image → editable diagram

Reconstruct a visual reference as native, editable shapes and connections.

- **Workflow** Select a reference in Compare, interpret locally or import a proposal, preview faithful and redesigned native diagrams, review uncertain objects, then apply, edit, save and publish. The guarded coding-agent handoff remains available.
- **Evidence** Reference-based agent handoff and guarded adoption work. The Enterprise AI witness has 1,075 editable objects and 38 connections. Faithful and redesign briefs give the agent different objectives. The packaged Studio check selected Professional Redesign, adopted the native candidate, focused the noted node, and saved and reopened it with all native objects preserved. Resolve removed only the review note and Undo restored the exact native records in the same packaged workflow. A 104-note packaged check used keyboard paging to select a connection after 103 node notes, resolved its note, and restored the original connection through Undo. A separate fresh four-box screenshot produced four exact labels and all three directed relationships through the offline reader. Both modes rendered in packaged Studio. Apply, note review, Undo/Redo, exact reopening, SVG and three attached native PowerPoint connectors passed. The LLaVA interpretation of a different fresh image was refused. Redesign reattached the displaced flowchart branch to its facing sides. The resulting native route cleared the adjacent node, and PowerPoint retained all six connector attachments. Image evidence review now preserves the original candidate, explains unsupported endpoint and region claims, and recovers a separate native document from local observations. The held-out controlled raster recovered two correct directed edges and withheld the unsupported headless line. The same skewed JPEG that refused on direct reading yielded four exact regions and two directed links from four caller-supplied corners. The optional owner sealed five unresolved stroke interpretations with no numeric beliefs. Packaged Studio then passed reconstruction, redesign, a confirmed natural-language edit to the recovered graph, exact reopening, and structural inspection of attached native PowerPoint connectors on the separate labeled raster fixture. Packaged Studio now suggests a source-bound board outline and asks for separate frame confirmation and native Apply. The controlled board recovered four regions and two directed links with declared working dimensions. Its encoded source and native provenance survived save/reopen. A low-contrast photograph and the Enterprise AI image both abstained. Identical Chrome raster input recovered six of six regions including a low-contrast group and all three routed connections. The baseline recovered five regions and zero connections. Native edits, Undo, exact R/Python reopening and PowerPoint attachments passed. Installed Chrome recovered both connectors and all four labels on each of two matched colored crossings, including an external Graphviz raster. The baseline recovered zero correct connectors in both. Withholding ambiguous monochrome and marked junctions preserved uncertainty. Native edits and reopening and two attached PowerPoint connectors passed. A caption plate interrupting a straight connector can now preserve its recognized text, visible endpoint anchors and an explicit review note. The identical native Chrome raster went from zero connectors to one. A short gap with only two horizontal lines withheld the connector. The offline reader recovered seven labels and six attached arrows on both dark Graphviz PNG and JPEG witnesses. Studio users can edit and independently review either generated draft before replacing the project. Studio recovers the controlled EXIF-rotated board from four manually staged source-pixel corners, preserves the exact CLI graph, and reopens in a fresh process. Typed proposals retain named port constraints, technical compartments, and polygon vertices. The closed-oval reader recovered seven of seven labels and three editable ovals on a matched Graphviz incident raster. Its earlier baseline recovered four labels. Directed links improved from one to two of five. Both reference workflows reopened with exact generated R and Python. A narrowly evidenced antialiased tip check recovered all five directed links on the incident raster and both links on the independent audit raster. The headless stroke and genuine gaps remained unresolved. Studio now checks an imported proposal against the selected raster and locates findings in an editable draft. An independent CLI injection on the same incident raster detected an incorrect shape and reversed arrow, with both native previews intact.
- **Missing** Same-color and complex multiway crossings, low-contrast photographs, freehand sketches and broader independent validation.
- **Dependencies** Native DiagramEngine validation and layout, Studio project revisions, and a chosen interpreter. Offline raster recognition uses optional Pillow and NumPy. Windows OCR supplies editable labels where available.
- **Acceptance** Reproduce several unseen images in both modes, preserve confirmed topology, expose unresolved interpretations, and verify native editing, reconstruction, reopening and publication.
- **Next** Qualify additional unseen professional references and make review of unbound strokes practical before extending the admitted geometry.
- **Verified source** `e49754863e4200ae525467ba38c46472506d4998`
- **Tests and demonstrations** [verify-reference-workspace.cjs](../../studio/verify-reference-workspace.cjs) · [enterprise-ai-platform.py](../../examples/enterprise-ai-platform.py) · [ACCEPTANCE.md](../../studio/ACCEPTANCE.md) · [verify-image-reconstruction.cjs](../../studio/verify-image-reconstruction.cjs) · [IMAGE-AND-OPERATOR.md](../../docs/qualification/IMAGE-AND-OPERATOR.md) · [IMAGE-EVIDENCE-REVIEW.md](../../docs/qualification/IMAGE-EVIDENCE-REVIEW.md) · [RECTIFIED-IMAGE-EVIDENCE.md](../../docs/qualification/RECTIFIED-IMAGE-EVIDENCE.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K02 · Natural-language authoring

Turn a user brief into reviewable diagram creation and edits.

- **Workflow** Select objects, describe routine edits in ordinary language, request a local proposal, and approve the revision-bound preview. A guarded coding-agent handoff remains available for larger tasks.
- **Evidence** The direct packaged Studio workflow completed two distinct label edits in one local Mistral proposal. In the matched three-task comparison, the revised guided workflow completed one exact task versus zero for the existing one-shot contract. Two guided tasks became valid native previews, including one with a group placement error. A development rerun recovered an exact branch and style edit with one requested connection ID correction. An explicit add-inside-and-connect request now compiles native requirements. Packaged Studio rejected root placement, verified a focused model correction, and rechecked the committed values. A separate packaged preview compiled a fully specified group-and-connection request with no model calls and preserved the typed IDs through Apply and reopening. A root placement request then extended the reconstructed graph and preserved every prior node and connector record. One adaptive preview now compiles rooted or grouped placement, typed rename, fill, and links. Packaged Studio verified a three-operation edit and a missing-label refusal. A separate exact request created two root nodes and their connector as one undoable edit without an existing selection, using 17 native goal checks.
- **Missing** Broader intent interpretation, consistently exact group placement, clarification of ambiguous requests, and robust branch-and-style plans.
- **Dependencies** Native typed identities, scoped Operator preview and optional installed communication and reasoning advice.
- **Acceptance** Create a diagram and apply several scoped conversational edits, preview the changes, refuse ambiguous edits and undo an accepted plan without altering unrelated records.
- **Next** Measure whether unfamiliar coding agents can use the expanded typed tool interface to finish complex authoring tasks with a clear review and refusal path.
- **Verified source** `a673eb19f7034a8d4980ed9b435d6624e81ccc75`
- **Tests and demonstrations** [tests.mjs](../../studio/tests.mjs) · [handoff.mjs](../../studio/handoff.mjs) · [HOST.md](../../studio/HOST.md) · [INTELLIGENCE-INTEGRATION.md](../../docs/architecture/INTELLIGENCE-INTEGRATION.md) · [INTELLIGENCE-STUDIO.md](../../docs/qualification/INTELLIGENCE-STUDIO.md) · [PLAN-TO-INTENT.md](../../docs/qualification/PLAN-TO-INTENT.md) ? [ADAPTIVE-STUDIO.md](../../docs/qualification/ADAPTIVE-STUDIO.md)

## K03 · Automatic professional redesign

Improve composition while preserving supplied relationships.

- **Workflow** Automatic multi-scale composition with declared-group and graph-aware partitioning, indexed original objects and exact appendices.
- **Evidence** The 255-node, 419-relationship book retained every source relationship. The crowding pass cut unrelated crossings from 242 to 141 and shared-route pairs from 411 to 367. On the densest reviewed page, crossings fell from 82 to 13 and the smallest fitted label grew from 16.33 to 18.24 px. Shared-endpoint packing reduced the operations publication from 24 to 23 pages while raising its smallest fitted relationship label from 18.80 to 19.44 px. A bounded typography reflow met the requested 16 px native planning threshold on all ten under-target views across six books. On the same Chrome A4 sheet, the dense desktop-host minimum improved from 6.65 to 11.45 CSS px with the same page plan and authored relationship index. At a requested 23 px planning target, intermediate font sizes increased actual Chrome A4 text from 9.23 to 11.82 CSS px on a 15-node architecture chapter, retaining the same 17 crossings, 22 shared route pairs and zero shape collisions. Matched R and Python Chrome exports now preserve authored break points for long technical names when they fit in the same number of lines. Two new OpenTelemetry architecture witnesses cleared 50 clipped print rows in Chrome after sizing their technical compartments. The collector gained one relationship page. Automatic self-loops with declared sides stay outside the owning shape and keep captions clear in installed Chrome and SVG. Geometry tests cover all side pairs, coincident ports and authored waypoint precedence.
- **Missing** Dense route separation, page economy and actual print legibility on larger held-out architectures. Some narrow cards wrap filenames.
- **Dependencies** Native arrangement, ELK/Dagre, route and caption review, Studio history.
- **Acceptance** Show repeated visual improvement across unrelated dense graphs while retaining topology and existing ports, with cancellation, Undo/Redo and exact native reconstruction.
- **Next** Improve readability and page economy on structurally distinct dense sources with at least the current label and routing quality.
- **Verified source** `6671501eb12062eba8b84c5dfd8fdd6b052931f1`
- **Tests and demonstrations** [SLIDE-LAYOUT.md](../../studio/SLIDE-LAYOUT.md) · [QUALITY-LEDGER.md](../../studio/QUALITY-LEDGER.md) · [slide_frames.mjs](../../tests/slide_frames.mjs) · [NATIVE-COMPOSITION.md](../../docs/qualification/NATIVE-COMPOSITION.md) · [MODULE-DEPENDENCY-WITNESS.md](../../docs/qualification/MODULE-DEPENDENCY-WITNESS.md) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K04 · Diagram ↔ code and structured models

Create editable diagrams from structured sources and return supported structured changes.

- **Workflow** Generate R or Python or exchange supported structured interchange, then compare or reconcile saved native revisions.
- **Evidence** Executable R/Python reconstruction and bounded Mermaid, DOT, draw.io and BPMN interchange are qualified. The reconciled production dependency diagram reconstructed exactly from generated R and Python, preserving 85 native connections and the supplied metadata. The attached-port edit preserves exact records through native Save/Open and generated R/Python reconstruction. Studio tested real R and Python source rebuilds and preserves compatible visual edits through a field-level review and saved reopening. The existing 255-node architecture preserved both disjoint native ordering edits, and R/Python handled typed identities with the same spelling. Reviewed reconstruction edits regenerate Python source from the validated native draft. The saved artifact-release project preserves its four routes and distinct numeric and string identities. Typed visual proposals preserve declared compartments, polygon vertices, connector attachments, and distinct numeric and string IDs through generated R and Python. Straight and orthogonal automatic self-loops retain exterior waypoint geometry and sequence-flow identity through installed BPMN export and reimport. Native automatic routing stays intact.
- **Missing** Reconciled reverse edits for more external source schemas and independent adapter qualification.
- **Dependencies** Native Save/Open and Code, K05 semantics, source adapters and stable identities.
- **Acceptance** On each declared adapter, round-trip authored examples, preserve identities and values, and refuse ambiguous or unsupported reverse transformations.
- **Next** Select a literal external schema with stable record identities and verify one reviewable reverse edit.
- **Verified source** `88706c9d48231bc14365b2f4e75e579e6b61da27`
- **Tests and demonstrations** [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [interchange6.mjs](../../tests/interchange6.mjs) · [precision8.mjs](../../tests/precision8.mjs) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [NATIVE-REVISION-REVIEW.md](../../docs/qualification/NATIVE-REVISION-REVIEW.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) · [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K05 · Semantic diagram intelligence

Explain and validate meaning that the author declares.

- **Workflow** Analyze explicitly selected directed connectors in Studio or through the native R, Python and stdio APIs. Inspect prerequisite, impact and cycle evidence and locate typed objects.
- **Evidence** Optional structure review reports exact critical reachability edges with a bounded completeness receipt. BPMN scenario tracing identifies explicit branch choices and unsatisfied token arrivals in a declared process. Every link in an 841-node, 1,262-link directed fan-out now receives critical-edge review under the existing work cap. The baseline reached 770 links. A structurally valid cutover with a sole guarded merge exit retains its literal BPMN condition through exchange. Installed R, Python and the reader refuse to report it as a completed scenario without an explicit branch model. Studio's Analyze dependencies command derives evidence only from selected directed connectors. On the production module graph it inspected 84 declared relationships, showed ten prerequisites and two downstream impacts for runner.mjs, and preserved typed Locate, exact project bytes, selection and history.
- **Missing** Additional explicitly declared domain rules and independently reviewed professional model results.
- **Dependencies** Typed node/edge identities, typed ports and public validation.
- **Acceptance** Explain invalid supplied relationships and unreachable components for supported models while a generic diagram retains ordinary semantics.
- **Next** Qualify a second professional domain and obtain independent feedback on dependency review.
- **Verified source** `5eceb5fe1ddddb03db3cbb6ce96714809782d46c`
- **Tests and demonstrations** [BPMN.md](../../docs/BPMN.md) · [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [test_bpmn.py](../../tests/test_bpmn.py) · [DEPENDENCIES.md](../../docs/DEPENDENCIES.md) · [test_dependencies.py](../../tests/test_dependencies.py) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md)


## K06 · Professional publication

Publish the same editable source as presentations, readers and figures.

- **Workflow** Publish linked editable PowerPoint, vector PDF, interactive HTML and SVG from the same native book.
- **Evidence** Six installed production and prepared books exported with selectable PDF text, internal destinations and native attached PowerPoint connectors. The cutover presentation also preserves 12 native PowerPoint connectors with both endpoint references and editable labels. The 23-page operations book passed installed Chrome vector PDF and SVG rendering with native attached Office objects and exact reader reopen. PowerPoint 16 rendered imported BPMN captions at their authored offsets as editable text and retained all 11 endpoint attachments after native edits and reopening in both host exports. The 59-page technical witness retained 426 PDF destinations and 856 attached deck connectors through structural inspection. Matched R and Python Chrome exports now preserve authored break points for long technical names when they fit in the same number of lines. The OpenTelemetry print witnesses retained 21 and five valid internal PDF destinations. Office-ready authored variants carried 66 editable compartments and 16 attached connectors in inspected native presentations. PowerPoint 16 edited and reopened a named technical compartment from both installed exports, moved a native group and reattached a connector while preserving the archived diagram. DiagramEngine SVG retains exterior loop routes and their exact native metadata.
- **Missing** Manual Office workflow review, complex authored path fidelity and browser print-engine coverage.
- **Dependencies** K03 composition, native SVG/HTML/Office writers, R/Python companions.
- **Acceptance** Produce readable, editable matched outputs from varied graphs with explicit limitations and exact original appendices.
- **Next** Close held-out complex Office editing and publication review with an independent operator.
- **Verified source** `6671501eb12062eba8b84c5dfd8fdd6b052931f1`
- **Tests and demonstrations** [POWERPOINT.md](../../docs/POWERPOINT.md) · [test_overview_publication.py](../../tests/test_overview_publication.py) · [verify_overview_reader.py](../../tools/verify_overview_reader.py) · [NATIVE-COMPOSITION.md](../../docs/qualification/NATIVE-COMPOSITION.md) · [NATIVE-STENCIL-PORTS.md](../../docs/qualification/NATIVE-STENCIL-PORTS.md) [Mixed PDF](../qualification/MIXED-PAGE-PDF.md) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K07 · Interactive and executable diagrams

Explore model behavior using explicitly defined execution semantics.

- **Workflow** Inspect dependency plans or use the browser Trace workflow to supply exact choices and durations, inspect the ordered event list and download a replay receipt.
- **Evidence** R, Python and the browser reader replayed the same infrastructure cutover for two branches. Parallel arrivals, a timer and explicit choices matched while the native document stayed exact. Installed browser readers and authors now stage choices, show selectable native timeline entries and download exact trace receipts. A controlled cutover repeated both outcomes, including focus and a 390 px author view. Nested inclusive pairs wait only for selected arrivals, preserve separate concurrent visits, and reproduce all three manufacturing release scenarios in R, Python and Chrome. A 64-level bound on nested inclusive pairs now refuses excess depth consistently regardless of authored node order. A conditioned single exit from an exclusive or inclusive merge now refuses during scenario admission. The exact condition remains editable and exchangeable. The commissioning trace supports parallel work within a selected inclusive leg and tracks its arrivals per activation. Three browser and R/Python scenarios matched exactly. The mounted reader pins a completed trace, compares exact authored inputs and outcome counters against a later run, and exports both complete replay receipts. The 390 px comparison fits and a source edit clears the baseline.
- **Missing** Unstructured inclusive synchronization, broader process semantics and independently executed scenario qualification.
- **Dependencies** K05 model semantics and a safe, isolated execution boundary.
- **Acceptance** Execute a closed, data-only model with reproducible steps, refuse undeclared actions, and preserve the original diagram.
- **Next** Qualify structurally different declared processes and preserve repeatable comparisons across host sessions only where explicitly saved.
- **Verified source** `52885973cd2d6594ea9fb30b67266709fcd1e97c`
- **Tests and demonstrations** [CONTRACT.md](../../docs/CONTRACT.md) · [TECHNICAL-DIAGRAMMING.md](../../docs/TECHNICAL-DIAGRAMMING.md) · [browser_reader52.js](../../tests/browser_reader52.js) · [DEPENDENCIES.md](../../docs/DEPENDENCIES.md) · [NATIVE-REVISION-REVIEW.md](../../docs/qualification/NATIVE-REVISION-REVIEW.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) · [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K08 · Continuous source synchronization

Update a diagram from an external source while retaining reviewed local edits.

- **Workflow** Preview a native source refresh in the indexed reader, reconcile compatible edits, and retain unchanged layouts.
- **Evidence** A real 90-to-99 dependency update retained reviewed styling, reused three views and reported affected pages. A conflicting label returned the previous publication and exact competing values. Studio can explicitly review R/Python builds before adopting a revised source and preserve unrelated canvas edits. Both conflict choices and stale refusal passed in hidden Electron. A saved publication now carries accepted style and layout edits across successive source revisions. Installed R and Python preserve the source base and distinguish a later source conflict from a replayed review edit. Source rebuild review can retain either complete connector relationship over a conflicting incoming source. Native validation protects declared ports, and hidden Studio checks covered Python and R, stale refusal and persisted native records.
- **Missing** Automated source watchers, continuous external adapter refresh and supplier-specific reverse updates.
- **Dependencies** K04 adapters and K09 conflict-aware change review.
- **Acceptance** Detect a source change, preview its effect, retain independent layout and styling, and refuse stale or conflicting updates without rewriting the project.
- **Next** Attach an explicit revision receipt to one supported structured source adapter.
- **Verified source** `6671501eb12062eba8b84c5dfd8fdd6b052931f1`
- **Tests and demonstrations** [README.md](../../studio/README.md) · [project.mjs](../../studio/project.mjs) · [tests.mjs](../../studio/tests.mjs) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [verify_reviewed_dependencies.py](../../tools/verify_reviewed_dependencies.py) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md)


## K09 · Visual version control

Review diagram-aware changes and reconcile compatible edits.

- **Workflow** Filter source and reviewed changes, locate native objects, inspect affected pages, and review conflicts.
- **Evidence** The standalone bilingual reader displays exact saved, reviewed and incoming values. Installed Chrome verified selected components, phone layout and exact Save for both proposed and refused refreshes. Studio presents previous source, current canvas and incoming values alongside native previews and typed Locate. Supported choices apply as one undoable project revision. Independent permutations within separate record spans merge while overlapping permutations retain a structured conflict. A second coastal source refresh replayed reviewed position and color, with typed Locate and exact competing color values in Chrome. A subsequent overlapping source edit refused without returning a changed publication. A competing connector edit exposes both endpoint-and-direction tuples. Keep canvas is offered only after native validation and Apply remains atomic. Hidden Studio checked the canvas and incoming choices, Undo/Redo and saved reopen.
- **Missing** Larger previews, broader structural conflict choices and independently exercised multi-author review.
- **Dependencies** Native identities, project history and validation.
- **Acceptance** Review added, removed, changed and moved records across projects, merge compatible edits, and preserve explicit conflicts for the user.
- **Next** Qualify varied structural conflicts and repeated reconciliation across independent author and source workflows.
- **Verified source** `6671501eb12062eba8b84c5dfd8fdd6b052931f1`
- **Tests and demonstrations** [project.mjs](../../studio/project.mjs) · [tests.mjs](../../studio/tests.mjs) · [README.md](../../studio/README.md) · [REVISION-REVIEW.md](../../docs/REVISION-REVIEW.md) · [test_revision_review.py](../../tests/test_revision_review.py) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) · [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md)

## K10 · Design-system transformation

Restyle an existing diagram while preserving data and topology.

- **Workflow** Apply consistent decisions to charts of the same graph, including section and reference roles.
- **Evidence** Two installed visual systems generated all three professional books while preserving each source appendix and native relationships. The bilingual coastal observation uses two typographic hierarchies and spacing profiles with nested groups, caller style exceptions, untouched routing and an exact source appendix. Installed stdio clients can apply the same native role styles, typed exceptions, typography and spacing used by R and Python. Studio now previews four native design profiles side by side. Hidden Electron verified protected layers and selection, revision-guarded apply, Undo/Redo and isolated Save/Open. Four R and Python profile transformations retained native geometry and exact values. Technical card bodies now have enough height for supplied compartment text in generated views, while the native appendix and styled links retain their role.
- **Missing** More diverse templates, current-frame fitting of larger typography and independent editorial and technical design review.
- **Dependencies** ThemeParams, native styles, K03 layout and retained Edit selection.
- **Acceptance** Preview and apply multiple visual systems to the same graph, preserve scientific data and authored design exceptions, and undo through the usual Studio workflow.
- **Next** Test the same designs on authored exceptions and constrained frames while preserving explicit label fitting and arrangement.
- **Verified source** `c77edcafaa2df6e032ec04c4ef40a6ac277ee877`
- **Tests and demonstrations** [API.md](../../docs/API.md) · [MANUAL-AUTHORING.md](../../studio/MANUAL-AUTHORING.md) · [README.md](../../studio/README.md) · [DESIGN-SYSTEMS.md](../../docs/DESIGN-SYSTEMS.md) · [design-system.py](../../examples/design-system.py) · [design-system.R](../../examples/design-system.R) [Multi-scale qualification](../qualification/MULTISCALE-PUBLICATION.md) · [Core engineering](../qualification/CORE-ENGINEERING.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md) ? [Competitive capability qualification](../qualification/AGGRESSIVE-COMPETITIVE-CAPABILITIES.md)


## K11 · Local AI Studio operator

Let local and frontier models propose scoped native edits through a compact, validated operation interface.

- **Workflow** Use typed public host APIs or discover installed stdio tools to construct, inspect, restyle, review, reconcile and publish native documents. Studio accepts scoped model or code-agent proposals.
- **Evidence** The deterministic eight-action plan changed six exact records and passed native history, reopening and SVG. Optional owner calls used the independently repaired CommunicationIntelligence wheel and installed ReasoningIntelligence compiler. Typed handles improved the same Mistral model from 0/3 to 1/3 exact tasks and from 0/3 to 2/3 valid native previews. Packaged Studio completed a separate two-label task, with exact save/reopen. The first matched grouping and branch cases did not complete exactly. A later targeted retry recovered the exact branch and style plan, with two calls and unchanged unrelated records. A fresh held-out group plan repeated a redundant move and was refused atomically. The five-profile follow-up returned 1/2 exact for typed goal evaluation versus 0/2 for baseline, structured context, communication cue, and combined cue plus reasoner. Packaged Studio verified the targeted parent repair, manual refusal, Undo/Redo and exact reopen. Reducing the model vocabulary yielded zero exact plans on two follow-up tasks. The direct specification path passed the held-out task with the same intent checks and explicit Apply. The packaged flow also applied an explicitly located node and connection to a reconstructed diagram, with exact history and editable publication records. The native action receipt now checks typed dependencies on records created by earlier steps. In two fresh matched editing cases and one ambiguity case, adaptive staging completed both edits and clarified the ambiguity with zero model calls. The fixed model completed one of the two edits. A bounded connector-direction repair used the same applied goal checks. The mounted fixed-provider witness passed a sole correction and refused an extra field and multiple unmet goals. A 35-tool installed stdio catalog exercised 14 successful calls and five expected refusals across reviewed styling, typed ports, publication, explicit dependencies and BPMN traces. A staged publication review, persisted native reopen, second source refresh and structured conflict passed through the installed stdio schema with the same native results. The structured preview CLI supports an optional source-hash-bound local comparison. Tests verified explicit disagreement, unsupported-reference abstention, precise object location and an unchanged editable proposal.
- **Missing** Independent usability and reliability evidence across richer editing, structured import and publication workflows.
- **Dependencies** The DiagramEngine editor store and native operation contract, an optional trusted model host, and host-managed persistence. Guidance and dependency review are optional owner calls.
- **Acceptance** A real local model completes representative typed tasks with no unintended edits. Users can inspect, approve, apply, undo, save, reopen and export. Stale and ambiguous requests refuse.
- **Next** Validate the end-to-end tool workflow with unfamiliar agents and prepared professional datasets, then address observed gaps.
- **Verified source** `e49754863e4200ae525467ba38c46472506d4998`
- **Tests and demonstrations** [OPERATOR.md](../../docs/OPERATOR.md) · [verify-operator.cjs](../../studio/verify-operator.cjs) · [verify-studio-operator.cjs](../../studio/verify-studio-operator.cjs) · [IMAGE-AND-OPERATOR.md](../../docs/qualification/IMAGE-AND-OPERATOR.md) · [INTELLIGENCE-INTEGRATION.md](../../docs/architecture/INTELLIGENCE-INTEGRATION.md) · [INTELLIGENCE-STUDIO.md](../../docs/qualification/INTELLIGENCE-STUDIO.md) · [PLAN-TO-INTENT.md](../../docs/qualification/PLAN-TO-INTENT.md) ? [ADAPTIVE-STUDIO.md](../../docs/qualification/ADAPTIVE-STUDIO.md) · [Competitive gaps](../qualification/COMPETITIVE-GAPS.md) ? [Professional workflow qualification](../qualification/PRODUCT-READY-DEVELOPMENT.md)
