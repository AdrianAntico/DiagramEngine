# Hierarchical source intelligence

DiagramEngine now exposes a source-index, decomposition, workspace and recursive composition workflow through R, Python, CLI, MCP and Studio. The recommended use is targeted review of a difficult technical source. The comparison found clear visual gains for some inputs, and all five full hierarchy compositions took longer than the existing entry point.

## Structural and visual design

`SourceIndex` records original typed identities, containment, interfaces, available provenance and exact declared connections from a validated native source. It distinguishes relationships tagged as declared or inferred from native records without that evidence. The source appendix is the authoritative record, including metadata omitted by the lightweight index. No source is executed. No new relationship is created by the partitioner.

`DecomposeSource` compares authored containment, source paths, strongly connected components and bounded dependency communities. The adaptive score considers internal cohesion, cut edges, split containment, largest workspace and estimated local work. It can keep the source whole. Its SCC search uses two passes. Its community strategy coarsens a declared graph using local connectivity and load. These are deterministic bounded strategies. [Tarjan on strongly connected components](https://epubs.siam.org/doi/10.1137/0201010) · [Karypis and Kumar on multilevel graph partitioning](https://epubs.siam.org/doi/10.1137/S1064827595287997) · [ELK on compound layout and ports](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)

Agents can open one component as a native document with exact boundary records and external port declarations. The publisher maps recursively nested components to linked overview and detail pages. Each original connection has one indexed, editable derived home. Aggregate overview links carry the identities of the connections they summarize. Separate relationship sheets handle boundary congestion and retain links to the original endpoints. The composer uses the installed DiagramEngine layout, orthogonal routes, caption checks, theme and existing native publication model.

Reviewed presentation can be retained or reflowed within the publication frame. A reviewed component that spans multiple final pages requires smaller scopes before it can be accepted. Fingerprints validate the source and boundary evidence. The workspace rejects geometry projections that would drop inherited visibility or locks. Native refresh reconciles the current source, rebuilds affected views and can reuse unchanged or compatible layouts. [Public workflow](../SOURCE-HIERARCHY.md)

## Matched experiment

The frozen sources were the CPython email package, Acorn, the Chinook schema, GNU gprof's profile graph, and a larger pinned DiagramEngine source and dependency graph. The same native records and frame were used in every method. Method A used the existing whole-source entry point with its existing page partitioner. B explicitly selected dependency communities. C used the adaptive policy. Native baseline commit `707d5a3be51701d006f8328193a95f12a7fe0372`. The experimental package was built from `17d852aad8367133aea9201fb37ed77cea952f1e`, before the review-receipt corrections. Those corrections preserve the measured partition and arrangement logic.

All 15 books preserved their exact source appendix, with 388 typed entity locations and 637 unique derived relationship homes per method. Chrome sampled the overview and densest derived view at 1440 × 900. Those detail pages can contain different sets of routes. Zero clipped labels were observed across the 30 sampled pages.

| Source | Native pages A / B / C | Dense crossings A / B / C | Smallest fitted label A / B / C, px | Read + compose median A / B / C, s | Refresh time A / B / C, s |
| --- | ---: | ---: | ---: | ---: | ---: |
| CPython email | 5 / 5 / 5 | 14 / 1 / 15 | 14.405 / 16.107 / 12.548 | 1.197 / 1.275 / 1.581 | 1.014 / 0.773 / 1.020 |
| Acorn | 9 / 6 / 9 | 35 / 27 / 25 | 15.528 / 13.459 / 15.777 | 1.287 / 1.604 / 1.690 | 1.250 / 1.138 / 1.283 |
| Chinook | 5 / 6 / 5 | 0 / 0 / 0 | 17.143 / 20.480 / 17.143 | 0.512 / 0.915 / 0.848 | 0.591 / 0.585 / 0.610 |
| GNU gprof | 6 / 10 / 10 | 157 / 12 / 12 | 18.080 / 16.675 / 16.675 | 0.861 / 1.309 / 1.308 | 1.125 / 1.121 / 1.067 |
| Pinned source and dependency graph | 53 / 60 / 55 | 11 / 11 / 11 | 18.243 / 16.501 / 18.243 | 3.051 / 4.163 / 3.621 | 1.854 / 2.171 / 2.086 |

The gprof layout made the densest page easier to trace with 43 versus 25 routes and 27 versus zero shared-route pairs. It added four pages. On CPython email, the explicit community strategy improved both crossings and fitted type. The adaptive choice increased crossings and reduced type size. Adaptive kept Chinook whole. The larger dependency graph added pages without reducing dense-view crossings, and its automatic overview labels need editorial review.

Each read-and-compose median represents three runs on one workstation. From a frozen native input through save, reopen and HTML generation, gprof took 1.044 / 1.494 / 1.512 seconds and the larger graph took 3.654 / 4.764 / 4.224 seconds. Sampled aggregate model process-tree RSS ranged from 91.7–267.3 MiB in A, 94.6–285.6 MiB in B and 93.0–276.8 MiB in C. Shared pages can be counted twice in RSS. Browser memory is outside those figures.

A controlled removal of one declared edge let adaptive gprof reuse three views and cut the refresh from 1.125 to 1.067 seconds in one run. The larger graph already reused 51 of its views with A and rebuilt two in all three methods. A later gprof workspace-only styling edit retained all 85 source connections and reused eight derived views. Actual Chrome showed the approved style and downloaded an exact native book.

Largest nontrivial workspaces contained 11.8–91.7% of the whole native graph's serialized bytes, including boundary evidence. This is a proxy for a local payload. No model token consumption, source-interpretation accuracy improvement, or human time savings were measured.

## Supported scope

The workflow applies to validated native graphs from existing source adapters, including schemas and technical documents, or an authored diagram. It does not recover missing facts or split raster images before recognition. The planner's structural score does not predict rendered quality on every graph. Staged workspaces remain independent, so callers can prepare and review them separately. The current composer is sequential and evaluates layouts within the existing publisher's geometry and routing limits.

The repository has focused typed and numerical integrity tests, public installed-host tests, and an executable Chrome and Studio export verification driver. The latter accepts a decomposable source with a directly linked detail and a cross-page relationship, then exercises the real exports and reader links.

```sh
node studio/build.mjs
python tools/verify_source_hierarchy_workflow.py /path/to/gprof.diagram.json /path/to/new-evidence
```
