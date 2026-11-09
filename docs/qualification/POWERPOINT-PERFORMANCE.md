# Editable PowerPoint and R performance qualification

Builder verification on Windows, R 4.5.2, Python 3.12, Chrome and installed Microsoft PowerPoint, 2026-11-09. This extends the [initial foundation baseline](RESULTS.md); it is not independent product certification or cross-platform qualification.

## Delivered behavior

Installed R/Python `Export(document, "diagram.pptx")` creates editable native DrawingML shapes, text, groups, lines/connectors and inline PNG/JPEG picture objects. The source is still the existing canonical diagram; there is no PowerPoint state authority. The shared OPC template is byte-bound between R/Python packages. R optionally uses `zip`, Python uses the standard library. No Office or Node installation is required for export.

The full original document and typed object map are embedded in custom XML. Actual Office SaveAs removed that custom XML, so export **also writes a `.diagram.json` companion**. Keep it for exact source recovery. PowerPoint edits are not imported into DiagramEngine.

[Actual native artifact](../examples/editable-architecture-python.pptx) | [R artifact](../examples/editable-architecture-r.pptx) | [Original native source](../examples/editable-architecture.json) | [PowerPoint render](../history/3.0/images/powerpoint-native.png) | [Native text/position/fill edit](../history/3.0/images/powerpoint-edited.png) | [All-property ink fixture](../history/3.0/images/powerpoint-properties.png)

## Verification boundaries

- Complete installed Python suite: **25 tests pass**, including six PowerPoint-specific tests and existing optional Polars coverage.
- Installed R: **31 original assertions plus 20 optimization/PowerPoint assertions pass**. Standard source-archive R CMD check completed with **Status: OK** (0 errors/warnings/notes). These check cache safety, caller mutation rejection, immutable targeted output, exact ULP values, Unicode, relative output paths and native sidecars.
- Native browser model tests pass: duplicate keys, structural refusal, explicit layout, group/ungroup world positions and nested duplication.
- Actual Chrome maintained drivers pass: blank-canvas creation; native connection/reconnection/resize; nested grouping/duplication; undo/redo; 390/768/1280 widths at 500/800 heights; inspector/footer reachability; same editor across resizing; retained updates with same React Flow instance and unaffected DOM; linked component isolation; typed selection; stale revisions; native keyboard movement/undo; read-only/metadata security; SVG/PNG; file input; standalone save/reopen.
- Eight downloaded programs (R and Python for four actual browser-edited fixtures) execute and reconstruct the complete native documents exactly. The fixtures cover manually authored nodes, a hand-authored R input, nested containers and all 65 configuration fields. Scientific metadata includes exact binary64 ULP and supplied `"-0"` strings; no signed-zero claim is inferred from approximate comparisons.
- Both language architecture artifacts opened and rendered in PowerPoint. Actual native text, fill and position edits saved successfully. Each contains six canonical nodes, three native connectors, two nested XML groups and nine canonical identity mappings. COM flattens nested GroupItems enumeration, so nested XML is inspected separately after Office saves.
- Eight further reconstructed presentations opened, rendered and saved in PowerPoint: edited architecture, two-node R cycle, all-property ink fixture and a browser-created nested graph, in both languages. Distinct slides were visually inspected; paired R/Python renders were pixel-identical in that run. This is fixture-specific evidence, not a universal fidelity claim.

Structural inspection verifies valid XML/OPC relationship targets, unique IDs, connector references, canonical node/edge counts and the exact embedded original source. See [machine-readable structure evidence](PPTX-STRUCTURE.json), [Office evidence](PPTX-OFFICE.json), [code round trips](PPTX-ROUNDTRIPS.json), [source bindings](PPTX-BINDINGS.json) and [R function bindings](PPTX-R-BINDINGS.json).

## Identical R workload

One ordered installed baseline/final comparison: 1,000 nodes, 999 edges, fixed native identities, exact supplied ULP metadata on every node, standalone HTML and 20 immutable label edits on n500. This is the same workload on both implementations, not a timing comparison against the historical foundation numbers from a different run.

| Operation | Installed baseline | Installed final |
|---|---:|---:|
| Construct document | 1.14 s | 0.52 s |
| Export standalone HTML | 7.92 s | 2.77 s |
| 20 immutable host label updates | 24.02 s | 6.78 s |

Saved native JSON is **byte-identical**, SHA-256 `22e0e03c376c5c164b43b0047335937765104788b673a3db3a947bf297411e65`. No math, identities, layout, values or public editing semantics changed. [Machine-readable timings](PPTX-PERFORMANCE.json). `tools/benchmark_r.R <existing-output-directory>` reproduces the workload and profile. Measurements include local runtime and profiling overhead; they are not latency/FPS guarantees.

The profile identified repeated configuration validation and per-scalar JSON string encoding. The implementation caches only the last completely validated configuration value per type, validated by exact value equality. It still fully validates every externally mutable input. Non-structural targeted outputs validate their changed record instead of redundantly validating unchanged graph structure. Structural edits retain the full path. A per-serialization string cache preserves the original 17-significant-digit numeric formatter. JSON key/ID lookups use a hash environment during validation.

## Known limits and dispositions

The [PowerPoint contract](../POWERPOINT.md) details connector-route approximations, native side sites, independent edge labels, normal/bold font mapping, picture stretching, plain multiline text and font availability. Manual coordinates and original metadata are retained even where Office geometry must be rounded to EMU. Office custom XML retention is not promised; keep the native companion. No reverse import of PowerPoint edits, SmartArt, mixed rich-text runs or exact browser/Office pixel equivalence is claimed.

Large-graph R updates still validate the complete caller-modifiable input, so the 20-update result remains slower than the earlier scoped Python result. Further optimization is not achieved by trusting mutable lists or dropping validation. Browser and R/Python code round trips remain the lossless authoring path. Cross-platform, other Office clients and broad accessibility/production certification remain unqualified.

## Preserved first failures

Actual PowerPoint rejected the initial wrong presentation MIME type and initial R ZIP path/attribute encoding. Those were corrected (OPC presentation.main+xml, mirror ZIP mode, integer DrawingML attributes). Relative R output initially vanished with temporary staging; final paths resolve against the caller directory and have regression coverage. Numeric R/Python ID storage is normalized for native object references. Picture labels now render above pictures, matching the browser layering. Invalid XML controls and unsupported image sources refuse explicitly.

Harness failures included CP1252 decoding of UTF-8 JSON and an example-generation read (fixed by generating both examples directly through the installed Code API with explicit UTF-8), missing browser setup pages/preselected node, shell quoting, absent test output environment and forward-slash COM image-export paths. Original failed logs remain in external campaign evidence. An early profiling run reused baseline output filenames; it is disclosed and not used as the preserved comparison. Baseline-replay and candidate-final records are separate. No failed run is represented as passing. The original foundation raw evidence and source are unchanged.
