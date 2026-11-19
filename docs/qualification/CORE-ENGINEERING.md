# DiagramEngine core engineering

The maintained [capability scorecard](../roadmap/DIAGRAMENGINE-10-KILLER-CAPABILITIES.md) and [machine-readable ledger](../roadmap/killer-capabilities.json) describe the supported workflows and remaining acceptance work. This checkpoint extends the engine and its native authoring surfaces. Comparable workflows in other products were reviewed through their documentation.

## Product audit

| Area | Exercised DiagramEngine capability | Remaining professional gap |
| --- | --- | --- |
| Layout and composition | Explicit compound ELK layout, saved authored geometry, and linked publication views with an exact source appendix. | Dense and cyclic compositions can still need authored arrangement. Page budget and grouping affect how many detail pages result. [Graphviz dot](https://graphviz.org/docs/layouts/dot/) and [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) document comparable layered controls. |
| Connector routing | Geometric crowding is considered when reviewing publication routes, including shared endpoints. Reviewed authored paths remain retained. | Shared corridors and bounded routing search can leave visible overlap. [yFiles EdgeRouter](https://docs.yworks.com/yfiles-html/dguide/polyline_router/) documents incremental edge-only routing, bus-style routing and label-aware paths. |
| Typography and label placement | Design roles provide reusable hierarchy. Publication caption association has measured route distance and retained positions. | Longer text and locked dense canvases can require explicit label fitting or reflow. |
| Shapes, stencils and ports | Native reusable shapes and typed ports. An attached port ID can be renamed atomically from the inspector or host APIs. | Advanced stencils still depend on the native shape vocabulary and format-specific export fidelity. [draw.io connectors](https://www.drawio.com/docs/manual/connectors/) describes fixed and floating anchors and manual route editing. |
| Grouping and hierarchy | Nested native groups, preserved manual geometry, and compound layout. The PowerPoint package can retain native groups and endpoint relationships. | Review high-density cross-group corridors and mixed hierarchy in the target application. |
| Design systems | Named style, typographic and spacing profiles preserve content and typed graph identities. | Existing authored exceptions and tight canvases need individual review. [draw.io design guidance](https://www.drawio.com/docs/best-practice/consistent-diagrams/) documents reusable style and consistency practices. |
| Interactive editing | Native single-transaction inspector edits, document history and Save/Open. Renaming one port changed four endpoint references across three connectors, including both ends of a self-loop. | Continued mouse and keyboard authoring evaluation is needed across complex edits and long sessions. |
| Large graphs | Publication routing was measured on an existing 255-node, 419-relationship graph. | Higher density and thousands of objects require a matched interactive benchmark. A publication composition timing excludes browser interactivity and editor startup. |
| Publication fidelity | Native editable PowerPoint shapes and attachments, a navigable HTML reader, vector PDF and SVG. | Manual PowerPoint editing was outside this checkpoint. Native Office packages need visual inspection when typography or path styles are critical. [Visio publication options](https://support.microsoft.com/en-us/visio/copy-a-visio-drawing-to-word-powerpoint-or-excel) describe app-specific insertion and copying paths. |
| Source synchronization | Supplied native revisions can produce a reviewed refresh that retains unaffected layout and explains conflicts. | External discovery, data-driven source refresh and reverse updates are adapter-specific. [Visio Data Visualizer](https://support.microsoft.com/en-us/visio/data-visualizer-frequently-asked-questions) documents its supported source refresh workflow. |
| Visual version control | Typed comparison and three-way proposals retain exact values and refuse unresolved conflicts. | A broader side-by-side authoring and conflict resolution workflow remains open. |
| Semantic graph analysis | Declared dependency edges support reachability, prerequisite plans and witnesses. Native BPMN exchange validates the supported process subset. | General diagrams stay flexible. Further domain constraints need explicit schemas and separate proof. |
| Executable diagrams | BPMN scenario inspection now traces timed, parallel and explicitly selected branches without process side effects. | The scope is a selected reproducible scenario. Full BPMN execution, inclusive joins and arbitrary external actions are outside it. [OMG BPMN](https://www.omg.org/spec/BPMN/2.0.2/) · [bpmn.io token simulation](https://github.com/bpmn-io/bpmn-js-token-simulation) |
| R/Python API | Both host APIs expose the native scenario, design and port operations alongside current Save/Open and Code. | Broader format and platform parity requires separately scoped qualification. |

## Reproducible demonstrations

- **Operational infrastructure.** The [cutover example](../../examples/infrastructure-cutover.py) publishes a native program, a browser reader, an editable presentation and a portable BPMN file. The [browser and Office structure check](../../tools/verify_bpmn_trace.py) and [R replay](../../tests/bpmn_trace.R) read the same prepared inputs.
- **Enterprise architecture and scientific systems.** The [multi-scale qualification](MULTISCALE-PUBLICATION.md) identifies the source-specific enterprise, scientific and operations graphs. The [routing regression](../../tests/publication_routing_crowding.mjs) exercises shared endpoints, authored route retention and exact typed source records.
- **Technical connectors.** The [connected-port interaction witness](../../tools/verify_connected_port_edits.py) performs a keyboard-driven inspector edit, checks the retained canvas and rendered route paths, and exercises Undo, Redo, Save, Open and refusal behavior.
- **Scientific systems.** The [Python](../../examples/typography-system.py) and [R](../../examples/typography-system.R) coastal observation examples apply two design systems to a native graph with nested groups, typed IDs and a preserved sensor style.

## Rendered examples

| Example | Chrome capture |
| --- | --- |
| Dense architecture detail | [Before routing review](core-engineering/architecture-before.png) · [After routing review](core-engineering/architecture-after.png) |
| Coastal observation typography | [Uniform type](core-engineering/typography-before.png) · [Editorial hierarchy](core-engineering/typography-after.png) |
| Infrastructure cutover | [Native reader](core-engineering/cutover-reader.png) |
| Attached-port edit | [Inspector after the rename](core-engineering/connected-ports.png) |

## Measurements

The 255-node architecture retains 419 source relationships and 53 pages. Unrelated crossing points fell from 242 to 141 and shared-route pairs from 411 to 367. On the sampled dense page, crossings fell from 82 to 13 and the smallest fitted label grew from 16.33 to 18.24 px. Total collinear route length rose 0.45%. One measured composition rose from 1.88 to 2.49 seconds. The comparison used the same supplied source and matched frames. It leaves page economy and remaining shared corridors open.

The computation book exported 15 pages with 178 native PowerPoint shapes, 95 attached connectors and 67 in-deck links. Chrome generated 15 SVGs and a 15-page PDF with 67 internal links, and the reader reopened the exact native source. This is structural Office evidence. No PowerPoint editor session was run for this checkpoint.

The cutover's two supplied decisions yielded identical R, Python and browser event records at 10,000 ms and 9,500 ms. The timer, parallel join and original signed-zero and binary64 values survived the native round trip. Its PowerPoint slide retained 12 native connectors with both endpoint references. In the coastal example, the editorial heading grew from 16 to 24.60 px and the instrument heading from 16 to 22.28 px. Independent R and Python exports retained the same styled labels, routes, exact values and named attachments.

A bounded installed host probe used the existing [Python](../../tools/benchmark_authoring5.py) and [R](../../tools/benchmark_authoring5.R) fixtures. Each entry is a single run in seconds. The operations are construction, a sequence of 20 targeted label edits, and native reopening. The probe excludes browser startup, paint and interaction.

| Nodes / edges | Python construct / edits / reopen | R construct / edits / reopen |
| --- | --- | --- |
| 50 / 47 | 0.014 / 0.109 / 0.015 | 0.07 / 0.07 / 0.03 |
| 250 / 237 | 0.070 / 0.571 / 0.045 | 0.22 / 0.32 / 0.16 |
| 1,000 / 950 | 0.276 / 2.272 / 0.160 | 0.84 / 1.48 / 0.59 |

## Verification scope

The integrated engine commit `96134f652eb1c8fd43b9ce6a9e2f5e4e1c9fbe59` supplied a fresh Python wheel and R 4.5.2 package. The runtime, kernel, schema and stylesheet match their Git blobs in both installed packages. Focused checks passed 69 installed Python tests and 22 subtests, five distinct installed R regression scripts, 21 Studio tests and three native routing regressions. The browser checks used headless Chrome. Exact cross-host comparisons cover the supplied native documents and both declared cutover traces.

Existing dependencies and the workstation's installed fonts were reused. Larger interactive workloads, screen-reader and manual Office workflows, matched competitor authoring tasks, and independent product qualification remain open. The capability ratings are unchanged.
