# Reviewed placement through source refresh

An update to a dependency version can change an edge caption while the graph and its reviewed placement still fit. `RefreshPublication()` now keeps the reviewed positions, route geometry, caption offsets and styling when it can check the changed captions against the previous layout. The source appendix receives the exact new source. When captions introduce a new contact or fall below the applicable fit floor, the page is recomposed and eligible paint edits still carry forward. The native receipt shows which derived pages kept or rebuilt their layout.

## Pinned public release history

| Release | Dependency facts imported from the manifest |
| --- | --- |
| [Cobra v1.8.0](https://github.com/spf13/cobra/blob/a0a6ae020bb3899ff0276067863e50523f897370/go.mod) | go-md2man v2.0.3 and pflag v1.0.5 |
| [Cobra v1.8.1](https://github.com/spf13/cobra/blob/e94f6d0dd9a5e5738dca6bce03c4b1207ffbc0ec/go.mod) | go-md2man v2.0.4 |
| [Cobra v1.9.0](https://github.com/spf13/cobra/blob/5f9c40898e795a9fb0fd5ca83b6e05c3720523d1/go.mod) | go-md2man v2.0.6 and pflag v1.0.6 |

Import the three manifest files with `ImportGoModule()`, using the same source ID and title. Create a publication from v1.8.0 with `ComposePublication()` and a 1440 × 900 frame. Move the overview's go-md2man node down 16 diagram units and its incoming caption up 6 units. Save and reopen the native publication. Refresh it against v1.8.1 and then v1.9.0, using each refreshed publication as the next input.

| Observation | Baseline `46aedf81` | Revised |
| --- | --- | --- |
| Reviewed node y after each refresh | 0 | 16 |
| Reviewed caption y offset after each refresh | −0.3 | −6.3 |
| Smallest measured label at 1440 × 900, v1.9.0 | 28.983 px | 29.889 px |
| Clipped labels and connector crossings in v1.9.0 Chrome render | 0 | 0 |
| Native v1.9.0 source appendix, nodes, editable relationships | Exact, 5, 4 | Exact, 5, 4 |

The result uses Chrome 157 with actual rendered SVG measurements. Both editions had one crowded connector channel. Fresh R and Python installations produced exactly equivalent native v1.8.1 and v1.9.0 publications. A separate installed regression exercises caption growth that requires reflow and checks mixed numeric and string identities.

Graphviz 16.1.0 with the `dot` engine rendered the same exported dependencies, retaining five nodes, four directed edges and identical automatically generated node positions across all three editions. Its matched workflow regenerated DOT from each source edition afresh, so the reviewed native page was not an input. This comparison establishes automatic layout stability for this source history. Retention of reviewed arrangement is verified separately on the native DiagramEngine pages.
