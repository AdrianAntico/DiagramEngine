# Frozen Studio Assistant tasks

These tasks fix the user instruction, selection, expected native records, and difficulty before comparing controllers. Store results outside the checkout. The harbor fixture has independently annotated raster truth. Its scoring remains in the raster evaluator. [Task manifest](studio-agent-effectiveness.json) · [Raster benchmark](reconstruction-benchmark/README.md)

Set `DIAGRAMENGINE_PYTHON` to a verified Studio or Python package that has the native renderer and AWGenAI bridge. Use separate evidence folders for each run.

```powershell
node tools/benchmark_studio_agent.mjs $baselineOutput --implementation $baselineCheckout
node tools/benchmark_studio_agent.mjs $candidateOutput --inputs $baselineOutput
node tools/benchmark_studio_agent.mjs $liveOutput --case text-pipeline --model mistral:latest --max-turns 2 --inputs $baselineOutput
node tools/benchmark_studio_agent.mjs $splitOutput --case layout-refinement --model mistral:latest --critic llava:latest --max-turns 2 --inputs $baselineOutput
node tools/benchmark_studio_agent.mjs $rasterOutput --case reference-harbor --reference llava:latest
```

The default run feeds prewritten valid task packets through the real native agent and installed renderer. It measures controller and tool behavior. Model runs query the local catalog, retain the exact requests and replies, and score changes against the same frozen goals. A `--replay` run sends previously observed responses through another controller. That comparison measures controller behavior on fixed replies.

The scorer records native completion separately from rendered label and connector quality. PowerPoint verification checks every slide's native shapes and attached connectors and compares its companion document to the native publication. Motion verification measures actual SVG positions at three timeline times. Each run retains the native inputs, intermediate and final renders, timed requests, provider refusals, and source bundle hash. The CPU counter covers the controller process. The model server, Python and headless Chrome run in separate processes.
