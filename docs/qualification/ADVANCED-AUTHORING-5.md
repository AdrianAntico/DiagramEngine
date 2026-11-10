# DiagramEngine 5.0 â€” advanced visual authoring

## Source and scope

Parent: `61227eb2a869acc2c0b7d9d507ae5b321bdfe862` (4.0). The 5.0 publication commit identifies the exact source containing this report. The native schema remains version 3; no second diagram, persistence or theme model was introduced. R/Python host functions retain their public contracts; the paired bundled browser implements the new authoring operations. No other package production source was changed.

Tested on Windows, Python 3.12.6, R 4.5.2, Chrome 156 and Microsoft PowerPoint. Existing host dependencies were reused; this is not fresh closed-dependency or cross-platform qualification. Native change events acknowledge model changes, not compositor completion.

## Implemented behavior

- Schema-driven mixed-selection editing changes only checked scalar fields, with atomic validation and stale-revision refusal. Individual styles, geometry, ports and metadata remain independent unless explicitly changed. Full single-object inspectors remain available.
- Group keeps common-parent siblings in their lane. Ungroup supports nested selected containers while retaining surviving world coordinates; selected leaves keep their established no-op behavior. Ancestor/descendant Group, Align and Arrange selections refuse instead of distorting geometry.
- The contextual strip stays at a stable height. Parent selection moved the canvas by **38px**; candidate selection moves it by **0px**. This also fixes the reproduced direct-label double-click failure.
- Native reconnection remains available, now checking the current editable/connectable state and endpoints. Physical reconnect, Undo and Redo were exercised; the final Undo restores the supplied relationship before export.
- **Separate captions** explicitly adjusts existing EdgeParams offsets through the native revision/history lifecycle. It avoids nodes, group headers and other labels with a bounded search and reports unresolved cases. It never changes nodes, endpoints or scientific metadata.
- SVG and layout lookups use indexes rather than repeated per-edge linear searches. Validation remains intact.

## Actual browser evidence

Maintained drivers: [authoring](../../tests/browser_authoring5.js), [flagships](../../tests/browser_flagships5.js), [host compatibility](../../tests/browser_report5.js), [performance](../../tests/browser_performance5.js).

The installed authoring workflow physically selects numeric `1` and string `"1"`, applies two checked style fields, refuses a negative border width atomically, groups/ungroups inside a lane, separates captions, reconnects an edge and undoes/redoes it, saves native/code/HTML/SVG, and reopens standalone HTML. Native flow instances, unrelated DOM and exact companion objects remain retained. Width/height pairs 390Ã—500, 768Ã—650 and 1440Ã—1000 remain usable without horizontal overflow.

![Before: parent selection moves the canvas](../images/selection-parent-5.png)
![After: stable contextual strip](../images/selection-candidate-5.png)
![Checked-field mixed selection](../images/bulk-selection-5.png)
![Phone authoring](../images/authoring-5-390.png)

Four substantial executable flagships cover architecture, process lanes, nested dependency ownership and a scientific review workflow. Their final code comes from actual browser edits. Eight published R/Python programs execute through installed packages and reproduce the exact native final documents; all eight final gallery editors render every node label without page overflow. These are builder-directed workflows, not an independent unfamiliar-user acceptance trial. Interaction steps and recovery are visible in the maintained drivers; no total productivity or human-task-time claim is made.

## Reconstruction and PowerPoint

Concise and complete R/Python exported code reconstructs all four documents: **16 source-mode executions**. R reconstruction compares **1,540 numeric binary64 witnesses**, including supplied geometry; typed identities and exact precision-sensitive metadata strings remain intact. Native JSON Save/Open is exact. Browser JSON does not promise textual signed-zero preservation; supplied `"-0"` stays a string.

Eight native R/Python PowerPoint exports pass structural inspection and actual Microsoft PowerPoint open/render/individual-text-position-fill-edit/save. Architecture has 12 nodes/8 attached connectors/3 groups; process 12/9/3; hierarchy 13/6/4; scientific 12/9/3. Office COM enumerates the hierarchy as one top-level group; XML inspection verifies all four native nested groups. Captions remain editable text boxes and connectors retain native attachments. The embedded canonical source and companion JSON retain source identities; subsequent Office edits do not reverse-import. Actual Office inspection exposed backward orthogonal cross-lane connectors running through endpoint labels despite correct attachments. R/Python now use a native five-segment connector with outward 30px stubs for opposite horizontal ports and distinct vertical levels. LR/RL attachment sites, embedded source and unchanged native documents are tested. Straight/curved paths retain their previous semantics. Browser/Office routing, text metrics and exact pixel appearance can still differ; this is not general obstacle-avoiding Office routing. The adjustment follows the native [DrawingML preset geometry](https://raw.githubusercontent.com/apache/poi/trunk/poi/src/main/resources/org/apache/poi/sl/draw/geom/presetShapeDefinitions.xml).

[Python process deck](../examples/process-5-python.pptx) / [R process deck](../examples/process-5-r.pptx). Other decks are reproducible from the four bilingual programs.

<details><summary>Actual Office routing before and after the bounded correction</summary>

![Before: attached backward connectors cross node labels](../images/powerpoint-before-route-5.png)
![After: native outward connector legs](../images/powerpoint-5.png)

</details>

## ReportIntelligence compatibility

Tested read-only against installed RI 11.0.0 source `f4afecd740f271fe1d848c291300db4eb23d06a7`, tree `d6147547455d9df89284f2055af6202fcfa0d06f` (see exact local receipts for source identity). Two independent diagrams deliberately reuse native node/edge IDs. Actual drag, a report-bound target label change, inherited design change, explicit style preservation, Save reading/fresh Open and phone layout pass in both language hosts. Explicit caption separation is performed before print; it does not silently alter loaded manual geometry. Actual print-media preparation creates two isolated SVG snapshots with 14 scoped fragment references and zero duplicate IDs. PDF output was rendered and visually inspected. This is DiagramEngine embedding evidence, not general RI product qualification.

![Installed ReportIntelligence host](../images/ri-python-5.png)

## Tests and build correspondence

- Final installed Python: **34 tests, all pass**.
- Final installed R: **77 checks, all pass** (31 native, 7 authoring, 8 code generation, 20 performance/PowerPoint, 5 export invariants, 6 native routing cases). R emits existing LC_TIME locale warnings.
- Existing native model tests plus the additive 5.0 model contracts pass: atomic fields, invalid/prototype patch refusal, grouping context/world coordinates, caption separation/idempotence and unchanged input.
- **8** Python source/wheel/installed file bindings and **4** paired R/Python assets match; **39** R function body/formal bindings match. Final runtime SHA-256: `9540ed342f5d6eaa760979abcdf6a05bb9636d07b1d5f5120ea63088b1ca5f28`.
- Clean `npm ci` and deterministic build pass. The previous 4.0 lockfile incorrectly changed transitive d3-drag 3.x pins to nonexistent 4.x while using older installed dependencies. Original valid dependency pins are restored; build now rejects installed/locked notice-package version mismatches and root manifest/lock disagreement.
- Documentation checks verify local links, balanced disclosures, current gallery provenance hashes and executable README programs. No temporary build/install/evidence directories are committed.

## Performance

Identical sparse prepared graphs, 50/250/1,000 nodes and 47/237/950 edges. These are ordered local measurements, not general performance or rendering superiority claims. Browser SVG is the median of three synchronous exports; native metadata remains exact. Layout and 20-update times are single workload observations. Timing does not claim compositor completion.

| Operation | Parent 4.0 | Candidate 5.0 |
|---|---:|---:|
| Browser SVG, 50 nodes | 7.5ms | 4.3ms |
| Browser SVG, 250 nodes | 62.7ms | 24.9ms |
| Browser SVG, 1,000 nodes | 696.2ms | 101.2ms |
| Explicit browser layout, 1,000 nodes | 435.3ms | 288.7ms |
| 20 browser label updates, 1,000 nodes | 2,543.1ms | 2,535.6ms |
| R construct / HTML, 1,000 nodes | 0.53s / 2.67s | 0.54s / 2.75s |
| R 20 host updates | 6.27s | 6.34s |
| Python construct / HTML, 1,000 nodes | 0.1488s / 0.2016s | 0.1507s / 0.2083s |
| Python 20 host updates | 3.8579s | 4.0194s |

Host update performance is effectively unchanged; earlier R improvements are preserved, not newly attributed to 5.0. R 20 full immutable host updates remain 6.34s on this workload. Browser export/layout benefit from indexed lookups. Tools [Python](../../tools/benchmark_authoring5.py), [R](../../tools/benchmark_authoring5.R) reproduce the host workloads.

## Preserved first failures and limits

Original external logs retain: the invalid d3 lockfile, direct-label double-click timeout exposing the selection-strip shift, test-driver syntax/path mistakes, an initial guessed RI Template API, an offscreen drag, screen-mode print assertions and the actual reader-envelope correction. Additional final verification failures retained externally include ComponentHTML string conversion, a wrong verification cwd, Office XML/path probe failures and the companion suffix assumption. These affect drivers, not canonical source recovery. They were fixed through authenticated installed interfaces; no compatibility aliases or weakened value checks were introduced. Earlier dev installs and before-cleanup PDFs remain preserved separately.

Office backward same-level or vertical-port obstacle routing remains outside the bounded five-segment correction. Caption separation is bounded, route-aware assistance, not universal node/edge/caption collision elimination. Group dimensions remain authored unless Fit containers/Arrange is requested. Dense diagrams need zoom/pan. The phone inspector overlays the canvas until closed. Multi-selection edits common scalar fields; arbitrary rich/nested records remain single-object edits. Native Office rendering is editable but not pixel-identical to the browser. Cross-platform and full accessibility certification remain unqualified. Independent usability/product-readiness certification has not been awarded.
