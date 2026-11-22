# Workstation AI and Diagram Studio qualification

The [architecture inventory](../architecture/AW-DUAL-HOST.md) identifies the authoritative Workstation source, the optional standalone AWGenAI package, and the diagram-specific model operations. The [browser host contract](../../studio/HOST.md) covers native editing, revisioned saves, local model injection, reconstruction previews, and cancellation.

## Live authoring

The packaged Windows app used the installed AWGenAI service and Ollama 0.1.44 on the workstation's existing loopback listener. The NVIDIA TITAN RTX reported 24,576 MiB of VRAM. The live service reported 16 installed models and recognized `llava:latest` as image-capable through its legacy CLIP metadata. The inspected catalog contained no Qwen-VL or multimodal Gemma. The benchmark used the installed models and downloaded no weights.

| Model and task | Preview time | Observed outcome |
| --- | ---: | --- |
| `mistral:latest`, create Intake → Review on a blank canvas | 8.81 s | Two native editable text shapes and one directed connector. Preview left the document unchanged. Apply adopted all three records in one edit. |
| `mistral:latest`, rename the selected Intake step to Ready for audit | 9.09 s | Preview proposed one label change. Apply, Undo, Redo, and Save preserved the other node and connector. |
| `llama3.2:3b`, attempt the same blank authoring task | 14.90 s | The installed Ollama runner refused the model with a 255-versus-254 tensor count mismatch. Studio retained the blank document. |

Times are individual hidden Electron task measurements, including the owner bridge, inference, and native preview validation. The first Mistral response returned `validated_json` with unknown token counts. The label edit reported 52 output tokens and a provider `stop`. The model returned labels and relationships for creation. DiagramEngine supplied identities and layout, then required native validation and review. An earlier free-form proposal from Mistral attempted to recreate the selected record, and native validation refused it.

The live project produced matching R and Python generated source, an SVG with the same labels, and an editable PowerPoint. The inspected slide contains two native editable text shapes and one connector with both native attachments. The embedded and companion native models match the reopened document. PowerPoint checks inspect Office Open XML and native reconstruction.

## Frozen image cases

The measured slice uses two previously frozen technical holdouts and the supplied analytics infographic. The worker sees only the pinned raster. The scorer reads separate annotations. Each configuration uses four patch trials, a 60-second job budget, the production Chrome renderer, and the same raster bytes. Wall time includes worker launch, source and render analysis, and refinement. First-draft engine time is observation plus native compilation, before first paint and model inference.

| Case | Offline | Source vision | Full-frame critique baseline | Paired critique | First draft across modes | Final RGB mean absolute error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Harbor resilience | 14.04 s | 25.69 s | 24.39 s | 27.90 s | 1.78–1.91 s | 0.035333 |
| Batch release states | 9.61 s | 16.00 s | 22.12 s | 22.73 s | 2.00–2.11 s | 0.018314 |
| Analytics infographic | 26.00 s | 33.22 s | 37.01 s | 36.91 s | 4.66–5.97 s | 0.104167 |

Live LLaVA completed the source and full-frame requests and gave first priority to the repair the deterministic engine would already test. The subsequent paired comparison supplied aligned reference and render crops for each eligible repair. The engine rejected two paired replies that failed the ranking contract and one incomplete reply. All four configurations produced the same measured results for each reference. Across the dataset the extra inference cost ranged from 6.39 to 13.86 seconds per case compared with the deterministic run. Successful calls reported 11–84 output tokens, including calls whose proposed ranks were refused. The legacy service reported one input token for these image calls, which is insufficient to estimate actual visual token cost. Sampled workstation GPU memory peaked at 2,967 MiB offline, 8,039 MiB with source vision, 8,351 MiB with full-frame critique, and 8,251 MiB with paired critique.

These results support the deterministic default and explicitly reviewed local AI. The paired crops make individual discrepancies inspectable. The model did not improve structural or visual reconstruction scores on the measured cases. A separate injected fixture chose an alternate evidenced edit and confirmed that the native renderer accepted the improved patch while retaining the other objects.

| Case | Matched regions / annotated regions | Correct directed relationships / annotated relationships | Exact labels / matched regions | Correct groups / annotated groups | Accepted trials |
| --- | ---: | ---: | ---: | ---: | ---: |
| Harbor resilience | 12/12 | 3/10 | 10/12 | 4/4 | 2/4 |
| Batch release states | 7/8 | 3/11 | 4/7 | 0/0 | 4/4 |
| Analytics infographic | 39 editable regions | 11 retained native connectors | No complete annotation | 2 editable groups | 2/4 |

For the two fully annotated cases, each emitted region matched a truth region and each emitted connector matched its directed relationship. Missing relationships dominate the remaining error. Harbor recovered all 11 annotated immediate memberships. Batch recovered none of the five annotated connector-caption ownerships. The infographic supports native counts, retention and pixel comparison. Quantitative structural accuracy for this input needs complete independent annotation. Human correction time was outside this run.

## Reproduce

Use an installed DiagramEngine wheel with reconstruction dependencies, the bundled or an explicitly installed AWGenAI runtime, and a supported local browser. Use a new evidence directory per run. Repeat the same command with no AI flags for offline, `--ai-model llava:latest` for source vision, or both flags for paired render critique.

~~~powershell
python tools/verify_incremental_reconstruction.py $newEvidence tests/fixtures/reconstruction-benchmark/structural-cases.json --case harbor-resilience --case batch-release-states --trials 4 --seconds 60 --ai-model llava:latest --ai-critique
python tools/verify_incremental_reconstruction.py $newInfographicEvidence tests/fixtures/reconstruction-benchmark/portfolio-cases.json --inputs $frozenInputs --case analytics-infographic --trials 4 --seconds 60 --ai-model llava:latest --ai-critique
~~~

Per-case evidence includes native initial and final documents, production renders, scored correspondence, accepted and refused patch receipts, local model responses as bounded rankings, and hashes for the images shown to the model. With paired review enabled, `ai-critique.png` contains the actual aligned candidate crops submitted to the selected model. The captured timings are single observations and GPU memory is workstation-wide.

The packaged [Studio witness](../../studio/verify-aw-studio.cjs) verifies the installed owner service with a controlled loopback Ollama responder. The [embedded authoring witness](../../studio/verify-ai-host.cjs) verifies the same browser editor, native revision and save acknowledgments, stale and missing-provider refusals, native Undo/Redo, and SVG. A separate [embedded reconstruction witness](../../studio/verify-host-reconstruction.cjs) exercises the installed optimizer and preview-only contract. These browser checks qualify an AW-compatible host. Full Workstation application mounting and product acceptance remain separate validation work.

A fresh full Workstation R installation and the packaged standalone AWGenAI runtime had identical public request and nine shared implementation bodies from the published owner source. Both returned the same live catalog and preserved the legacy provider state during JSON validation. The installed owner fixture passed image transport, Unicode, structured output, cloud and redirect refusal, redaction, and isolated request cancellation. The Windows runtime probe also validated the isolated Python-only distribution path.

The final installed Python reconstruction and inference suites passed 186 tests and 173 subtests. One optional ReasoningIntelligence check was skipped. All 50 Studio JavaScript tests passed. A fresh hidden Windows process reopened the saved live-authored project and reproduced its native document exactly. In the packaged image witness, a pasted PNG produced four nodes and three native connectors, passed through both image review calls, and was applied directly without a confirmation dialog. One Undo restored the pre-conversion diagram exactly.
