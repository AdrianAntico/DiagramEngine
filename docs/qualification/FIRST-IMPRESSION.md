# First-impression qualification

This work starts at `f3ca1ead1a8d2bb32613eee2fd23f5823d87b882`. The evidence covers isolated Windows setup, scripted authoring, installed R and Python, headless Chrome layout, and editable export in Microsoft PowerPoint. Human evaluation and independent clean-machine setup are still open. [One-week evaluation](../../studio/EVALUATION.md)

## Start an editable project

On Windows, double-click **Start Diagram Studio.cmd** at the checkout root or run `node studio/start-windows.mjs`. **Add first shape** opens a label prompt on a blank canvas. **Shift+Enter** continues with a named attached shape. The opening sample fits the drawing before the first edit. The Properties panel stays out of the canvas until requested on an unconfigured sample.

**Open repository** lists exact supported root manifest names. It reads the chosen manifest as data and creates an editable draft through the existing importer. The first-view layout compares a small number of native candidates for label and route clarity. It retains the complete graph and frames the project and a nearby dependency when the full view would make type too small. **Fit** shows the whole graph.

**Review updated manifest** checks the declared project identity and carries compatible edits into a staged comparison. The change list puts source changes before generated geometry and names affected objects. Confirming the review records a single edit. Byte-identical manifests return unchanged. The [source publication workflow](../SOURCE-HIERARCHY.md#publish-directly-from-a-local-source) also writes an exact, navigable `refresh-review.html` after successful publication.

## Matched editable layouts

Chrome rendered equal 1280 × 760 frames with 24 px of inset and the same schema labels and foreign-key occurrences. Each entry gives minimum fitted type and unrelated connector crossings. The 24 px floor is explicitly requested for these comparison layouts. The figures represent schema overviews.

| Renderer | Northwind | Sakila | Chinook 1.4.5 |
| --- | ---: | ---: | ---: |
| Prior DiagramEngine, authored type | 15.77 px / 0 | 16.72 px / 3 | 25.44 px / 0 |
| Prior DiagramEngine, 24 px floor | 27.03 px / 0 | 23.67 px / 3 | 35.90 px / 0 |
| Revised DiagramEngine, 24 px floor | 26.90 px / 0 | 25.47 px / 2 | 33.95 px / 0 |
| Graphviz dot | 25.82 px / 0 | 21.35 px / 3 | 39.65 px / 0 |
| PlantUML Smetana | 25.17 px / 0 | 20.93 px / 3 | 37.99 px / 0 |
| Mermaid | 19.14 px / 1 | 13.50 px / 3 | 26.49 px / 0 |
| D2 Dagre | 10.81 px / 2 | 11.34 px / 2 | 17.37 px / 0 |

At the same requested floor, hard word splits fell from 8, 3, and 5 to zero. Northwind and Chinook give up a small amount of fitted type to preserve identifiers. The native tables and connector attachments remain editable. The complete column schemas and end-to-end commercial editor workflows merit separate qualification.

## Adoption friction

| Priority | User objective and observed problem | Resolution and evidence | Remaining limitation |
| --- | --- | --- | --- |
| High | Start Studio where the checkout and application-data paths are long. Playwright installed, then its native dependency failed to load. | Short checkout-specific environment, native import preflight, root launcher. An unprovisioned checkout with cached downloads prepared in 120 seconds. | A separate clean Windows machine and the modern Windows Python manager need direct verification. |
| High | Start an empty flow or inspect the supplied sample. The first visit began with clipped sample branches or unlabelled shape placement. | Initial fit and named-shape creation were exercised in hidden Electron. | Human effort and discoverability remain unmeasured. |
| High | Read a repository overview on the editing canvas. Raw imports spread labels and captions across the full graph. | Measured first-view reflow, local folder choice, and a readable starting focus for dense imports. | Heavily connected graphs still trade a complete overview for readable detail at a single scale. |
| High | Review a source update without redoing existing work. Previously the completed publication had no ready review beside it. | Studio stages named changes and protects unchanged source. A real three-release Bubble Tea workflow retained unrelated styles and published exact review navigation. | Go workspace refresh uses the public source workflow. Studio accepts recognized project manifests at the root. |
| Medium | Edit an exported return connector in PowerPoint. A same-side loop previously hugged the card border. | Native exterior loops rendered on all four card sides in PowerPoint 16. A live edit and reopen on Chinook preserved eleven connector pairs and sites. | Office can choose another exterior bend depth after a move. |
| Medium | Read every custom label. One deliberately pale opaque fill left white text hard to read while its label's contrast was unassessed. | The reviewer now measures text contrast on opaque rectangular backing with the native SVG drop shadow. | Human visual review is still needed for paint outside the automated assessment. |

The work strengthens first use, professional composition, Studio editing, source maintenance, and native publication. Product-Ready 10 remains unqualified. [Capability evidence ledger](../roadmap/DIAGRAMENGINE-10-KILLER-CAPABILITIES.md)
