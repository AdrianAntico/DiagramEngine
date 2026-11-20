# Autonomous visual engineering at scale

The same native diagram can travel from a literal source declaration or raster observation through design, rendered review, and editable publication. The workflows below use installed packages and invoke the same operations exposed to agents.

## Refine routes and captions together

Review a native page through `ExploreLayouts(page, output, reflow=True, polish=True)` or its existing MCP operation. When ordinary reflow moves congestion from captions to connector channels, review can separate attachments before laying out the captions again. A second branch keeps the initial shape positions and measures the resulting routes before relocating captions. The comparison tests each candidate against the original page. It withholds suggestions when a measured metric worsens or when the search cannot complete.

| Published source | Caption conflicts | Crowded connector pairs | Smallest fitted label | Selected proposal |
| --- | ---: | ---: | ---: | --- |
| Prometheus client_golang 1.23.2 | 8 → 0 | 17 → 3 | 18.985 → 20.005 px | Channel-separated reflow |
| OpenTelemetry Go 1.34.0 | 9 → 4 | 21 → 0 | 16.242 → 17.586 px | Separated attachments and captions |
| Viper 1.21.0 | 16 → 4 | 45 → 45 | 17.895 px | Caption placement |

![Prometheus before reflow, after ordinary reflow, and after the selected channel-separated reflow](agent-first/scale-routing-comparison.png)

Viper's original caption review had more than twelve interfering connectors on one caption. The renderer now completes geometric measurement within its work bound and records how many connector identities it omits from the individual finding. It still withholds channel replacements that give up fitted text size. [Prometheus manifest](https://github.com/prometheus/client_golang/blob/8179a560819f2c64ef6ade70e6ae4c73aecaca3c/go.mod) · [OpenTelemetry manifest](https://github.com/open-telemetry/opentelemetry-go/blob/edc378fa8d0ce3f00fa8f3939b423436b3f230cf/go.mod) · [Viper manifest](https://github.com/spf13/viper/blob/394040caccbdf5821fa6839386a35f0fb1b1ee9e/go.mod) · [Visual review API](../AGENT-VISUAL-REVIEW.md#explore-layouts-and-keep-editable-candidates)

The Prometheus overview was rendered in muted infrastructure and editorial paper styles using the same shape positions, connectivity, source appendix, and reviewed node and connector colors. An early paper render flagged one approved pale caption on a light plate. Darker plates cleared the finding in the next actual render. In installed PowerPoint, moving an attached node and editing its text persisted after SaveAs, Close, and Open. All twelve overview connectors kept their endpoint shapes and site references. The reader preserved both pages and the exact original source appendix at desktop and phone widths. [Design operations](../DESIGN-SYSTEMS.md) · [Native PowerPoint contract](../POWERPOINT.md)

## Compare dense routing candidates

Explicit frame reflow can compare two ELK reading axes, Coffman–Graham rank balance, and longest-path layering. It checks fitted text, connector conflicts, caption distance, and shared fan corridors before taking a new candidate.

| Prepared graph | DiagramEngine crossed pairs | Best matched Graphviz crossed pairs |
| --- | ---: | ---: |
| World Dynamics | 288 → 63 | 48 |
| Bazel Abseil | 8 → 1 | 1 |
| UNIX lineage | 51 → 2 | 2 |

These Graphviz comparisons use the same native labels, box sizes, relationship set, orthogonal routing and 1440 × 900 frame in both orientations. DiagramEngine retained larger fitted labels on these fixtures. gprof and pprof control outputs remained byte-identical. Browser waypoint editing and Undo/Redo used the same native graph, and generated R and Python recreated all 133 routes across the three measured improvements. [World Dynamics](https://graphviz.org/Gallery/directed/world.html) · [Bazel](https://graphviz.org/Gallery/directed/bazel.html) · [UNIX](https://graphviz.org/Gallery/directed/unix.html) · [Native graph authoring](../GRAPH-AUTHORING.md)

## Start from a manifest or an unfamiliar raster

`ImportPythonProject()` reads literal installation requirements, build settings, extras, local development groups, and entry-point references from a bounded local `pyproject.toml`. A Flask 3.1.0 → 3.1.2 refresh grew from 17 to 43 native objects and 16 to 47 connectors, retaining the older typed identities and a reviewed project border. A separately selected installation view cut crossed pairs from 15 to zero and increased minimum fitted labels from 16.741 to 18.735 px. The focused three-page editor supported a retained label edit, Undo, Redo, and Save. [Flask 3.1.2 manifest](https://github.com/pallets/flask/blob/2c1b30d0503cfb064f1cb252e6614a06915a362a/pyproject.toml) · [Python manifest API](../PYTHON-PROJECT-SOURCE.md)

The raster importer recovered 41 of 41 Graphviz Polygons shapes and 70 of 75 Synchronous Digital Hierarchy shapes as editable native contours. A separate evidence-backed revision supplied 41 labels and 49 relationships using the published vector source. Raster recognition alone withheld those relationships. The saved draft and Studio handoff retain observed source coordinates and the scale used to place them in the native document. [Polygons reference](https://graphviz.org/Gallery/directed/crazy.html) · [SDH reference](https://graphviz.org/Gallery/directed/sdh.html) · [Raster and review scope](../IMAGE-RECONSTRUCTION.md)

The new examples advance reconstruction, native authoring, layout, publication and source maintenance. Broader image interpretation, crowded layouts beyond the supported search bounds, and independent best-in-class qualification remain open.
