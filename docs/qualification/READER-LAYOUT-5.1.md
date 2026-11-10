# DiagramEngine 5.1 — reader mode, layout and authoring

## Exact source and boundaries

Parent `5ab38e06ef159e8863ea09778164cafae394acd7`, tree `0fa42acf4ccc1353dd62a56ac12ca3dbbef73e3c`. The commit containing this document is the publication identity; external receipts record its exact tree and installed bindings. All predecessor worktrees and evidence are preserved. DiagramEngine production only was changed. There is no new canonical model, theme registry or report authority.

Qualified on Windows Python 3.12.6, R 4.5.2, Chrome and Microsoft PowerPoint using installed packages. Dependencies were reused; no fresh closed-dependency, cross-platform or full accessibility certification is claimed. This is builder-directed verification, not independent Product-Ready certification.

## Reader API and semantics

`Render(document, assets=True, mode="author")` and `Export(document, path, format=None, mode="author")` expose explicit mode in Python. R has the same mode parameter and TRUE/NULL equivalents. Reader export applies only to HTML; non-HTML mode requests refuse. Discover, signatures, docstrings and R help expose it. [Public integration contract](../READER-MODE.md).

Native mounting accepts `{mode:"reader"}`. `component.Mode("author"/"reader")` changes presentation on the retained flow. Unknown modes/options and malformed options refuse before mounting. No automatic author-switch control appears in reader UI. Reader removes authoring toolbars, inspectors and dialogs, disables native drag/resize/connect/reconnect/caption changes and editing shortcuts, and rejects structural/geometry/history methods. Invisible handle geometry remains for edges; native connection/editing is disabled. This is not merely CSS hiding.

Zoom, pan, Fit/Home, typed selection, literal label hover and keyboard-accessible supplied-content inspection remain available. Reader exploration does not overwrite the authored viewport, native document or undo history. Explicit trusted host ViewportParams updates are honored. Selection events retain supplied typed IDs. Host Update/Open/Select remain deliberate report-binding/restoration operations. Reader mode is presentation policy, not authentication or a JavaScript sandbox; the host owns authorization.

## Actual reader and author browser acceptance

[Maintained reader driver](../../tests/browser_reader51.js), [additional contract guards](../../tests/browser_contract51.js), [gallery driver](../../tests/browser_gallery51.js), [existing advanced authoring driver](../../tests/browser_authoring5.js).

Both installed R/Python readers reject node drag, delete, duplicate, undo, label/caption editing and native geometry operations. Twelve negative operations per language refuse; five invalid mount forms refuse without modifying the empty root. Actual native navigation changes the detached reader viewport while Save stays exact. Typed numeric `1` remains distinct from string `"1"`. Stale host updates refuse; explicit host updates and subsequent author label editing work on the same flow, preserving selection and unrelated content. Mode changes preserve native state/history. Standalone browser HTML export reopens in reader mode with exact native data.

Desktop/tablet/phone pairs 1440×1000, 768×650 and 390×500 retain useful canvas space and have no horizontal overflow. The native minimap is omitted from reader canvases below600px to avoid covering content; author navigation is unchanged. Eight R/Python flagship galleries also pass author→reader and phone continuity with exact canonical documents. Whole-diagram text can be small on a phone: zoom/pan or use accessible content inspection.

![Architecture reader](../images/architecture-51-reader.png)
![Architecture author](../images/architecture-51-author.png)
![Phone reader](../images/process-51-phone.png)

## Explicit layout and caption intelligence

In the pure-model parent witness, caption assistance moved a crowded lane caption104.4px outside its container and reported success. The candidate keeps the conflicting authored caption in place and reports one unresolved collision. After the caller explicitly enlarges that lane, the same operation finds a valid interior location. Nodes, relationships, metadata and source values are preserved; undo/redo restores the exact states.

The existing bounded caption search now respects a valid common ancestor's content bounds. Local spatial buckets reduce repeated full obstacle scans. Authored positions never move merely on Open. Invalid/overflowing authored containers do not invent new geometry. This is not global collision-free layout or an obstacle-avoiding edge router.

Actual browser checks confirm unresolved crowded placement, successful roomy placement, exact unchanged nodes, undo/redo and retained flow. Explicit Dagre arrangement produces non-overlapping sibling nodes in that witness and preserves identities/metadata. Existing native model tests cover group containment, nested grouping/ungrouping, ancestor-selection refusals, clipboard identity remapping and layout stability.

![Crowded caption remains unresolved](../images/caption-51-crowded.png)
![Explicitly enlarged lane allows placement](../images/caption-51-roomy.png)
![Explicit arrangement](../images/caption-51-layout.png)

## Native PowerPoint routing

Five-segment native orthogonal detours now cover backward same-level horizontal and opposite vertical ports, plus the earlier cross-level horizontal cases. Detours clear actual endpoint rectangles rather than a fixed center offset. All outward legs and side detours participate in slide bounds. A zero cross-axis native frame is at least0.25px to keep DrawingML adjustments bounded; canonical coordinates, metadata and embedded source stay exact.

Twelve actual Office routing decks (six cases×two languages) open, render, retain correct endpoint attachments and support individual native edits/saving. Eight bilingual flagship decks also pass actual Office render/edit/save and XML source/object/group inspection. Nested groups remain native; Office COM may enumerate a top-level grouped hierarchy differently from its nested XML. Captions remain editable independent text boxes. [Python process deck](../examples/process-51-python.pptx) / [R deck](../examples/process-51-r.pptx), with exact `.diagram.json` companions.

![Vertical native routing](../images/routing-51-vertical.png)
![Native process deck](../images/powerpoint-51.png)

These are bounded endpoint detours. Avoidance of unrelated intermediate nodes, arbitrary port combinations, self-loop polishing and exact browser/Office path/font pixels are not promised. PowerPoint edits do not reverse-import. Keep the native companion/source.

## R/Python reconstruction and tests

All four bilingual flagship programs execute against installed packages. Concise and complete exported code reconstruct all four documents:16 program executions. Strict R comparison verifies1,540 numeric binary64 witnesses. Typed IDs, parent relationships, caption offsets and exact supplied strings (`"1.0000000000000002"`, `"-0"`) remain intact. Native JSON Save/Open is exact. Reader mode is outside native serialization; HTML preserves presentation while native/code preserve diagram data.

- Complete final installed Python suite: **37 tests pass**.
- Complete maintained R scripts: **93 checks/cases pass** —31 native,7 authoring,8 code generation,20 performance/PPTX,5 export invariants,6 earlier routing,10 reader contract checks,6 extended route cases.
- Existing model/model5 and new model51 contracts pass.
- Eight Python Git-source/wheel/installed file bindings and four paired R/Python assets match;39 R function body/formal bindings match.
- R's existing locale warnings remain disclosed. A separate process check confirms the binding checker exits0 despite PowerShell's stderr/warning presentation.
- Current documentation links, disclosures, executable snippets and exact visual/example hashes are checked. Previous5.0 README and galleries remain in versioned history.

## Current ReportIntelligence integration

Authenticated accessible private RI main: `b6962766002349b6e14bed768415544f5f042eb9`, tree `79fd289f6793cbef30da661f541a8563924ad34c` (repository campaign3.1; package version11.0.0). No RI production changes were made.

Both installed hosts pass using the public DiagramEngine Mode seam: two diagrams with identical native IDs remain independent; bound target label updates preserve the other component, flow instances and supplied ULP value; inherited report design changes preserve explicit fill; actual Save reading/fresh Open restores exact native documents. Reader mode is explicitly reapplied by the host after restoration, because it is presentation policy. Phone host layout has no horizontal overflow.

Actual print-media preparation creates two SVG snapshots with14 scoped fragment references and no duplicate IDs; actual PDFs are produced. The current RI adapter still defaults to author mode until its owner adopts the supplied mount/mode contract. This seam test does not claim RI3.2 has shipped reader integration or general RI qualification. The host needs no internal DiagramEngine CSS manipulation or forced remount.

![Latest installed report host using public reader mode](../images/report-51-reader.png)

## Performance

Identical prepared workloads remain50/250/1,000 nodes with47/237/950 edges. Host timings are single scoped local observations; SVG is a median of three synchronous exports. Model/DOM work is distinguished from compositor completion. The final source-bound1,000-node pair measures SVG111.7ms parent/96.0ms candidate, explicit layout290.7/295.3ms and20 browser updates2591.9/2509.8ms. Every case retains its flow, unchanged record/DOM and exact SVG metadata. No causal or general speedup is inferred from these small differences.

Host1,000-node candidate: Python construct0.1504s, HTML0.2065s,20 updates3.8959s; R construct0.51s, HTML2.70s,20 updates6.26s. These preserve the prior scale; R host updates remain a bounded performance limitation. No validation/scientific guarantees were removed. The maintained benchmark tools and browser driver reproduce the workloads. Initial runs with a final-label mismatch or an HTML-template rather than payload match are explicitly invalid, preserved and excluded from these matched figures.

## First failures and remaining scope

Preserved first failures include R BOM/locale parsing, standalone browser export losing reader mode (fixed), a wrong command cwd, the original caption escape, inadequate center-based Office detours, missing route-bound padding, a wrong host print selector returning zero, and invalid benchmark fixture/template parsing. Corrected drivers use the actual public contracts and record the original failures separately; no success receipts were reconstructed.

Reader policy is not security isolation. Host adapter adoption remains RI-owned. Caption placement and routing remain bounded assistance; arbitrary dense graphs still need explicit arrangement, zoom and manual design. Browser numeric JSON does not preserve the spelling of signed zero; exact strings do. History/selection and reader viewport are ephemeral. Full accessibility, cross-platform qualification and independent unfamiliar-user certification remain unclaimed.

The implemented reader contract and bounded authoring/export improvements are verified for adoption on the tested Windows stack. This is an evidence-based implementation assessment, not an independent readiness score.
