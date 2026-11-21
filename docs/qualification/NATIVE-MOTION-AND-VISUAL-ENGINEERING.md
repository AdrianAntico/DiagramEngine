# Native motion and visual engineering qualification

The release adds deterministic motion to the native diagram, an authoring panel in Studio and HTML, typed kinematic drivers, timed cues, and sampled frame and video exports. The visual engineering work also improves source ingestion, connector reconstruction, publication layout, and editable Office routing.

## Reproduce the installed motion studies

Run the examples with the installed package and open their HTML readers. The readers start paused. Open **Motion** and use the time slider, frame buttons, or named cues. The native JSON passes through R and Python, and the generated sources reproduce the same diagram and motion model.

```console
python examples/engine-motion.py motion-engine
python examples/four-bar-motion.py motion-linkage
python examples/pump-transfer-motion.py motion-pump
python examples/otel-pipeline-motion.py motion-pipeline
python examples/damped-oscillator-motion.py motion-oscillator
python examples/inspection-cell-motion.py motion-inspection
python tools/verify_motion_editor.py motion-editor-evidence --channel chrome
```

![Native LS1 V8 at a cycle angle of 495 degrees](../images/native-motion-v8.png)

The figure was exported from the archive-installed `e3058ed0cdf5cd8cde85aebe0eee114232a36044` with local Chrome at 1280 × 720. Timestamp 5.5 s, 15 rpm. Figure SHA-256 `d438d159c0900f96c6c09cfcf776b4491aa1358c5a077e1994da87f51ecb2e16`.

| Workflow | Observed result |
| --- | --- |
| Engine mechanism | Independent checks measured crank throw, rod length, piston travel, cam lift, cylinder phasing, and all eight firing transitions from actual sampled positions. See the [mechanical studies](../ENGINE-MOTION-EXAMPLES.md). |
| Four-bar mechanism | Eight independently solved poses agreed within 2.49 × 10⁻¹⁶ m. Named identities, dashboard values, and all ten connector terminals were checked in Chrome. The example replays prepared encoder samples and accepts explicit live readings. [Published exercise](https://ingmec.ual.es/tmm/L02_05_example1.html) |
| Pump transfer | Two cues switch a process diagram using nine supplied synthetic observations. Before/at boundary checks, seek and rewind, actual readouts, and four attached native routes passed. [Runnable study](../../examples/pump-transfer-motion.py) |
| Collector pipeline | Synthetic span counts and two cues animate a native trace batch over three connectors. Installed verification checked all prepared samples, adjacent cue boundaries, and actual browser seek and rewind. [Public OpenTelemetry topology](https://opentelemetry.io/docs/collector/deploy/other/agent-to-gateway/) |
| Damped oscillator | A separate numerical integrator checked six positions and velocities. The maximum errors were 9.29 × 10⁻¹² m and 2.63 × 10⁻¹¹ m/s. Actual Chrome readouts and spring attachment matched the expected pose. [Independent verifier](../../tools/verify_damped_motion.py) |
| Manufacturing inspection | Two synthetic parts follow different branches. Exact R/Python replay, five adjacent cue-boundary observations, and Chrome rewind preserved all four native attachments and the displayed 6.10 mm and 6.28 mm values. [Runnable study](../../examples/inspection-cell-motion.py) |
| Editing and persistence | The installed Chrome workflow checked typed selection, keyframe validation, parameter expressions, and Undo/Redo. A hidden Electron process edited and saved the single-cylinder project, then a fresh process reopened the same motion records. |
| Publication | The V8 pose was rendered as SVG and PNG. The sampled PDF contained extractable readouts and native vector draw operations. An eight-frame H.264 clip decoded as 640 × 360 at 8 fps. The authored PowerPoint study contains 158 editable static shapes and the exact motion definition in its companion. |
| Playback | Five one-second Chrome trials in one 1560 × 1000 viewport recorded 60–61 distinct rendered V8 poses per second, with 16.7–16.8 ms p95 frame intervals. The paused controls produced zero pose updates. These results cover the flagship on the measured machine. |

## Source maintenance and visual engineering

| Workflow | Observed result |
| --- | --- |
| Continuous source editions | The uv GitHub Actions CI study used three tagged releases with 53, 65, and 72 declared jobs, and 50, 62, and 69 prerequisites. A review choice resolved a real name conflict and preserved an independent fill change through the next refresh and native Studio reopening. The largest publications retain readability findings. [GitHub Actions source intake](../GITHUB-ACTIONS-SOURCE.md) |
| Agent file-first handoff | The installed MCP client imported and published the same Ruff workflow across 0.12.0 and 0.14.0. All 18 native identities and 30 relationships replayed, including seven references to reusable workflows. The refresh measured one unique page and retained the exact source appendix. The review flagged 25 undersized labels and one caption-route conflict. |
| Objective-aware composition | The Airflow branch-label candidate improved from 16.32 to 23.83 px minimum fitted text and eliminated its crowded channel pair. The quality gate selected it with 7/7 paths reading forward, up from 4/7 in the previously selected whole view. [Airflow branch-label example](https://airflow.apache.org/docs/apache-airflow/2.10.5/_modules/airflow/example_dags/example_branch_labels.html) |
| Matched layout comparison | On the common 11-job Ruff release graph at 1440 × 900, crossing pairs and minimum fitted labels measured 1 and 28.16 px for Graphviz dot, 1 and 17.30 px for Mermaid, 5 and 12.45 px for D2, and 7 and 15.55 px for DiagramEngine's selected whole view. All four had 23 directed relationships. [Ruff release workflow](https://github.com/astral-sh/ruff/blob/beea8cdfec826802a7d9ecada3b38156eb693e77/.github/workflows/release.yml) |
| Direct Graphviz interchange | The original gallery files imported as eight nodes and 15 connections for Bazel, and 125 nodes and 131 connections for Ninja. The native outputs preserved literal labels and source identities. Chrome and the public host importer produced the same native records. Ninja retains 70 markerless directed edges. The full-view preview still has small labels in both cases. [Bazel](https://graphviz.org/Gallery/directed/bazel.html) · [Ninja](https://graphviz.org/Gallery/directed/ninja.html) |
| Raster reconstruction | Two official PlantUML examples each improved from zero to one correctly recovered open-ended relationship. Named contacts remained editable in Chrome and transferable to an attached PowerPoint connector. The low-resolution Graphviz UML reference still yielded zero. [Supported image inputs](../IMAGE-RECONSTRUCTION.md) |
| Editable authored routes | On a district-cooling diagram, PowerPoint 16 verified seven individually editable line segments and six shared joints. End connections, moved geometry, an edited caption, and the exact native companion survived Save As and reopening. Actual Office renders eliminated the earlier route pixels through both selected obstructions. [PowerPoint routing and bounds](../POWERPOINT.md) |

## Scope

Motion represents planar kinematics and explicitly supplied simulation values. The mechanical demonstrations use idealized valves and illustrative gas effects. Standard editable PowerPoint uses static native geometry, while HTML and the native project retain playback. Continuous obstacle avoidance during motion and target-native animation in Office remain open. This evidence covers the named workflows. Broad customer task studies, stronger dense static layouts, and reconstruction of the low-resolution UML reference remain open.
