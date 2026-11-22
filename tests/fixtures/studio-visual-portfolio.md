# Frozen Studio visual layouts

The portfolio uses the verified starting revision and five openly reproducible, prepared graphs. Each case fixes the labels, shapes, typed links and group memberships before either engine runs. Input counts include group objects. Sizes span 10, 11, 50, 100 and 200 objects, with up to 306 connectors. The recovered network reuses the prior benchmark’s semantics with **16 px nominal type** for the matched comparison. Compare historical recovery typography separately.

| Case | Objects | Links | Main constraint |
| --- | ---: | ---: | --- |
| Recovery network | 11 | 12 | Long dependency spine, orthogonal links, 800 × 520 |
| Instrument fault escalation | 10 | 11 | Top-down decision flow and complete branch captions, 720 × 450 |
| Environmental observation pipeline | 50 | 43 | Eight groups, nested archival stages and long labels, 960 × 600 |
| Emergency response authority | 100 | 99 | Directed rooted hierarchy, dense final rank, 960 × 600 |
| Regional telemetry deployment | 200 | 306 | Eight nested deployment groups and dense orthogonal dependencies, 1200 × 750 |

Create evidence directories outside the repository. Run these commands from the checkout with locked npm dependencies and the verified release Python distribution.

```powershell
node tools/benchmark_studio_visuals.mjs freeze $frozenInputs
node tools/benchmark_studio_visuals.mjs compare $frozenInputs $baselineResults
& $python tools/measure_studio_visuals.py $baselineResults --seconds 72
```

Use `--implementation $baselineCheckout` to freeze or run the native reference from a different worktree. For a single case use `--case recovery-11`. To compare a reviewed native candidate, save its exact file as `$candidateDirectory/<case-id>/diagram.json`, then use `--engine candidate --candidates $candidateDirectory`. Keep the original document identity. The comparison validates all typed relationships, labels, shapes, group memberships, styles except font size, ports, metadata and authored waypoints. It reports font changes separately. The loaded source bundle and frozen inputs have recorded SHA-256 identities.

The reference matrix executes the pinned local ELK and Graphviz builds. Graphviz receives identical semantic data, orthogonal routing and minimum box sizes. Its font shaping, margin semantics and automatic box growth are solver-specific. The radial and force-directed reference runs may change the ranking direction. Use `--engine graphviz-dot-polyline` to preserve a separate fallback result if Graphviz fails with orthogonal routing.

The headless runner captures actual SVGs and fitted PNGs in a shared CSS viewport and compares nominal label pixels, visible text, node overlap, sibling container overlap, parent containment, and sampled connector geometry. A connector crossing estimate checks at most 40 segments per curve and excludes path pairs sharing a native endpoint. Crossings and obstacle contacts use approximate samples. The report records coverage and preserves errors. Native layout time and Graphviz JSON-plus-SVG time have different boundaries. Use the separately measured browser time for explicit interpretation, and reserve performance claims for repeated workloads.

## Review large diagrams as linked publications

```powershell
& $python tools/measure_studio_detail_publications.py $frozenInputs $detailResults --seconds 72
```

The detail runner verifies exact editable appendices and one usable derived link home for each supplied edge, then renders the largest derived page of each role for the 50-, 100-, and 200-object fixtures. It checks that written documents reopen unchanged. It inspects the 50-object PowerPoint's native objects and attachments in OOXML. Target actual diagram sizes with `--minimum-label`, `--case`, and `--max-pages`. The sampled pages characterize the tradeoff between readable scope and navigation cost. Review the remaining pages before delivering a publication.
