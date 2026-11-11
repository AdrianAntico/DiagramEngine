# Engineering Maturity 7.0

## Scope and method

Private baseline `fbbdf7af16dc935538c2d644048d8abc8f6d3843`, tree `b9511806031393de04d4f8e989367fbd06b40586`. The comparison uses official product documentation and published demonstrations. Competitor entries indicate documented workflows. Relative grades are scoped capability judgments, with lower confidence where there is no matched hands-on trial.

| Capability | DiagramEngine | Visio | Lucidchart | diagrams.net | SmartDraw | Miro |
| --- | --- | --- | --- | --- | --- | --- |
| Shape libraries, domain types, templates and custom shapes | 3 ? typed BPMN/UML/ERD compartments, custom styling and image assets. Smaller palette, no full stencil editor or catalog | Stencils and templates | Shape libraries, shape manager | Shape libraries, templates and custom XML stencils | Templates and custom libraries | Shapes, diagram templates and custom shapes |
| Hierarchies, containers, lanes and nested architectures | 2 ? nested groups, sibling arrangement and compound ELK. Dedicated lane authoring and semantic containment are limited | Cross-functional flowchart templates and containers | Containers and swimlane flowcharts | Nested container and swimlane shapes | Swimlane and org-chart templates | Nested containers and swimlane diagrams |
| Drag/drop, attachment, insertion and deletion | 4 for bounded insertion ? selected connector or keyboard menu, one transaction with typed ports. 2 for deletion healing ? deletion is explicit, no inferred reconnect | AutoConnect, static/dynamic glue | Inline add-and-connect | Directional quick connect and library-drop attachment | Automatic rearrangement/reconnect and quick-add | Insert shape on connector and automatic attachment |
| Alignment, spacing, snapping, grouping, ordering and bulk editing | 3 ? guides, grids, arrangement, group and bulk-edit actions. No full feature comparison of layered documents | Visual aids and grouping | Arrange tools and layers | Arrange, alignment, shortcuts and layers | Intelligent spacing and formatting | Grouping, alignment and layers |
| Contextual editing, clipboard, Undo/Redo, keyboard | 3 ? context and selection tools, clipboard, local undo/redo. Keyboard insertion now verified; no complete screen-reader audit | AutoConnect mini toolbar | Keyboard shortcuts and inline editor | Keyboard and mouse shortcuts | Quick-add controls | Context menu and diagram toolbar |
| Layout, routing, ports and captions | 4 within tested native cases ? explicit arrangement, pinned anchors, bounded orthogonal obstacles, parallel lanes and captions. No universal collision guarantee | Glue, connector controls and layout options | Line routing and formatting | Fixed/floating anchors and routing | Intelligent layout and spacing | Connection lines and nested layout tools |
| Visual styles, typography, icons and publication | 3 ? theme/palette, style controls, native reader mode and SVG. Narrower stencil and icon breadth; no matched visual preference study | Themed shapes and stencils | Shape and line styles | Configurable palettes and custom shape artwork | Template-driven styles | Diagram styling and shapes |
| Data-driven diagrams and conditional formatting | 2 ? prepared Polars/data.table, typed metadata and validation; styling programmable. No live spreadsheet-driven rules editor | Data graphics and data linking | Data-linked formatting and flowcharts | CSV-generated diagrams | Shape data and data-generated diagrams | Diagram AI and integrations; comparable data binding unverified |
| Import, export and editable Office objects | 2 ? SVG, native editable PowerPoint, bounded Mermaid/DOT/draw.io, exact native companions. No VSDX ingestion or semantic equivalence for arbitrary external files | Native Visio, connectors and Office ecosystem | Import and export via supported formats | Native draw.io, XML and external text generators | Visio import and Office integrations | Board exports; editable connector fidelity unverified |
| Collaboration, comments, version history and embedding | 2 ? native reader embedding and editor undo; collaborative sessions, comments and server-side history absent | Product collaboration features | Product collaboration features | Depends on storage/integration | Product collaboration features | Collaborative boards and layers |
| Reproducibility, scientific fidelity, programmatic and agent workflows | 4 within tested native boundary ? R/Python, JS author API, literal typed IDs and precision, Save/Open, source reconstruction, MCP. No matched agent superiority claim | Programming and export automation not audited | Automation not audited | XML and embedding configuration | Data generators; agent workflow not audited | AI-assisted diagrams; exact native workflow not audited |

Grade key: 1 missing, 2 partial, 3 works with documented competitive gaps, 4 competitive within stated scope, 5 demonstrably superior. No grade 5 assigned. Confidence is high for tested DiagramEngine boundaries and the linked vendor instructions, medium for broader capability comparisons, and insufficient for relative speed, visual preference, or human/agent effort.

Official references: [Visio connectors](https://support.microsoft.com/en-us/visio/add-connectors-between-visio-shapes), [Lucidchart shapes](https://help.lucid.co/hc/en-us/articles/16390096079764-Add-and-customize-shapes-in-Lucidchart), [lines](https://help.lucid.co/hc/en-us/articles/16157138194836-Add-and-style-lines-in-Lucidchart), [flowcharts](https://help.lucid.co/hc/en-us/articles/31745848620308-Flowcharts-A-guide-from-start-to-finish), [accessibility](https://help.lucid.co/hc/en-us/articles/18956546325140-Make-Lucid-documents-more-accessible), [import](https://help.lucid.co/hc/en-us/articles/16389149809428-Import-files-into-Lucidchart), [export](https://help.lucid.co/hc/en-us/articles/16324571257492-Export-or-print-a-Lucid-document), [draw.io connection shortcuts](https://www.drawio.com/docs/manual/connectors/connect-shapes/), [templates](https://www.drawio.com/docs/manual/insert/insert-template/), [custom shapes](https://www.drawio.com/docs/tutorials/custom-shapes/), [editor configuration](https://www.drawio.com/docs/reference/configure-diagram-editor/), [SmartDraw intelligent formatting](https://support.smartdraw.com/intelligent-formatting-for-connecting-shapes), [quick-add](https://support.smartdraw.com/quick-add-controls), [data and integrations](https://www.smartdraw.com/about/official-smartdraw-faq.htm), [Miro connector workflows](https://help.miro.com/hc/en-us/articles/360017730733-Connection-lines), [diagramming and layers](https://help.miro.com/hc/en-us/articles/25275263961874-Miro-Diagrams), [custom shapes](https://help.miro.com/hc/en-us/articles/20352896814866-Custom-Shapes-for-Diagramming).

## Implementation decision

Inserting a step is a common edit with three dependent structural changes. The baseline editor exposed separate node creation, connector retargeting, and connection creation, leaving the author responsible for preserving the typed endpoints through each action. The new operation validates the resulting graph before any change becomes visible and records the edit as one history entry. Automatic placement moves no existing shapes. This preserves authored geometry and limits the scope of arrangement. Automatic deletion healing is a separate semantic decision because reconnecting a removed typed transform can create a relationship that the supplied data did not declare.

The editor uses the same structural operation as R, Python and MCP. Chrome exposed a transient stale projection during Undo. The editor now waits for matching endpoint and routing records before drawing that connector, keeping the mounted editor and current history intact.

## Reproduction

- Build/install the R package and Python wheel from this source.
- Run `python tests/process_insert.py <evidence>` and `Rscript tests/process_insert.R <evidence>` with those installs. Run `python tests/agent_maturity7.py <evidence>` with the optional MCP dependencies.
- Use `tools/prepare_process7.py <evidence>/final 25 60 100 250 500 1000` with the candidate Python install, and repeat into `baseline` with the baseline install. Serve the evidence directory on loopback. In Chrome, run `tests/browser_maturity7_insert.js` and `tests/browser_maturity7_bench.js` against that server.

## Installed evidence

- Python installed wheel: 58 unit tests passed, plus the insertion witness. R installed package: all 15 maintained scripts passed, including exact Python/R layout and technical content comparisons. Ten JavaScript model scripts passed. The installed bindings covered 53 R bodies/formals, 11 Python package files and five paired browser/kernel assets.
- Chrome executed pointer insertion at 1440 and 390 px and keyboard context insertion at 800 px. Each run added a node and a connection, retained exact upstream caption text and typed attachments, preserved signed zero and the adjacent binary64 value, kept focus in the canvas, and consumed one undo entry. All three captions cleared the other shapes and no page horizontal overflow was measured. The test used responsive emulation, not a touch device or a screen-reader audit.
- Bilingual native Save/Open and generated code reconstructed the typed connection and preserved exact metadata. R's existing JSON reader may decode integral coordinates into integer storage; tests check numeric equality without tolerance and signed-zero sign separately.
- Microsoft PowerPoint rendered the R and Python presentations. Both retained two attached native connectors before and after native text and fill edits. The new ungrouped fixture did not exercise native nested group editing.
- Installed MCP stdio exposed 14 tools. A three-call insertion workflow discovered the signature, rejected an invalid typed insertion, and returned the exact intended document. The existing longer workflow passed 23 calls with four planned refusals and exact reconstruction. No independent agent trial, human study, token baseline or competitor latency comparison was conducted.

[Before](../images/process-insert-before.png) ? [After](../images/process-insert-after.png) ? [Phone width](../images/process-insert-phone.png) ? [Screenshot hashes](maturity-7-screenshots.json) ? [Raw measurements](maturity-7-measurements.json)

## Realistic workload timings

Chrome on the same Windows workstation and loopback server. Five samples per variant and size, alternating baseline/candidate order. Values below are median / maximum milliseconds. Mount is navigation-to-observation of the full node projection, so it includes scheduling and loading. Update/Insert/Undo end at a DOM observation and are not compositor measures. Save is a browser native value snapshot, not disk persistence.

| Objects | Baseline mount | Candidate mount | Baseline update | Candidate update | Candidate insert | Candidate undo | Candidate snapshot |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 | 86.0 / 105.8 | 83.2 / 87.5 | 2.1 / 2.4 | 1.9 / 2.2 | 8.2 / 9.7 | 3.4 / 4.2 | 0.2 / 0.3 |
| 60 | 87.9 / 93.1 | 87.4 / 3607.5 | 2.2 / 2.4 | 2.3 / 2.9 | 10.7 / 13.0 | 3.9 / 5.2 | 0.4 / 0.5 |
| 100 | 89.8 / 94.4 | 95.5 / 3608.5 | 2.2 / 2.3 | 2.4 / 3.2 | 13.6 / 17.2 | 4.7 / 12.2 | 0.6 / 0.7 |
| 250 | 93.4 / 110.5 | 95.7 / 3604.7 | 2.2 / 2.3 | 2.2 / 3.0 | 22.9 / 28.3 | 5.7 / 10.7 | 1.4 / 1.5 |
| 500 | 103.9 / 113.4 | 106.7 / 3664.4 | 2.1 / 2.8 | 2.1 / 2.7 | 44.7 / 46.7 | 7.7 / 8.7 | 2.6 / 2.8 |
| 1000 | 134.2 / 139.6 | 140.7 / 3783.0 | 2.2 / 2.5 | 2.5 / 3.0 | 73.8 / 78.2 | 12.8 / 15.6 | 5.1 / 5.3 |

Candidate mount samples from 60 through 1,000 objects included first-navigation outliers around 3.6?3.8 seconds. An earlier run showed similarly sized first-navigation outliers on both builds. Cause and cold-start parity remain unresolved. The small sample supports scoped medians and maxima, rather than a stable p95 estimate. The suite did not repeat the extreme-scale or broad competitive latency campaigns.

## Assessment

This is a qualified professional authoring improvement. The evidence supports atomic insertion, preservation of declared connections and geometry, and an editable export. Automatic placement is bounded to sibling layouts with room; explicit placement is required across containers. Automatic deletion healing, broader stencil and template editing, collaborative history, VSDX fidelity, and full accessibility and comparative usability remain open. The evidence does not establish competitive superiority or Product-Ready 10. No long-term freeze is recommended.
