# Installed DiagramEngine regression suite

Build and install DiagramEngine from the source under test into a fresh Python environment and R library. The command below uses that Python interpreter and Rscript. Node.js 18 or newer and the R jsonlite and zip packages are required. The Python slides dependency is required for the cross-host slide-composition case. Use --python-library for a separately installed wheel target.

```sh
python tools/run_r_regressions.py --r-library /path/to/installed/r-library \
  --out /path/to/empty/evidence-directory
```

Use --rscript to specify an R executable outside PATH. The evidence directory must be outside the source checkout. The runner inventories every maintained R driver, prepares its inputs with the corresponding installed Python fixture producer or a pinned historical witness, and then invokes R in the case directory. The slide parity driver is invoked by its maintained Python test with a real component, deck, slide index and frame. Each case has separate fixture and test logs. The JSON summary classifies unit, integration, browser fixture and external application results.

Browser fixture success means the inputs for a browser case were generated. Run the corresponding browser driver separately for keyboard, rendering and interaction evidence. Run Microsoft PowerPoint verification separately with the installed application. LibreOffice availability is reported by the existing slide conformance test. An unavailable application is distinct from a failing application check.

The pinned fixture files in tests/fixtures preserve the original synthetic inputs and the historical lane-compaction output. Their SHA-256 values are recorded below. The maintained scientific and geometry assertions remain in the original drivers.

| Fixture | SHA-256 |
| --- | --- |
| alignment.json | ea789897ad89b15eecf1b15c8e300f2b6406061820b61171786705e709481ff0 |
| compact-before.json | 9fa5dd6eea00aa512955b91f8060cc12a0e9cbb033eab852c099b4c106ca34b4 |
| compact-after.json | bcf63321a7d2419c46013fa6bedb899e226cb37ad3af3bb654b3ab005dd3d3dc |

Run the Python unit and integration suite with python -m pytest -q tests -rs from the same installed environment. Set DIAGRAMENGINE_R_LIBRARY and DIAGRAMENGINE_PYTHON to the intended R library and Python executable for the optional cross-host tests.

## Staged edits and native Office

Build the focused source-guard test into an external directory with the existing esbuild dependency, then run the emitted module with Node. The twenty-five assertions cover content, identity, topology, signed zero, live viewport changes and reopening.

```powershell
node node_modules/esbuild/bin/esbuild tests/edit_source.mjs --bundle --platform=node --format=esm --outfile=EVIDENCE/edit-source.mjs
node EVIDENCE/edit-source.mjs
node studio/verify-edit-source.cjs PORTABLE EVIDENCE NATIVE_FIXTURE
```

The browser verifier uses one hidden Electron window, typed node identities 1 and "1", checked-field editing, Undo/Redo, source conflicts, selection changes and equivalent Open. Use the authored-handoff fixture from `examples/slide-process.py`. The [Office verifier](POWERPOINT.md#hidden-native-office-edit-and-reopen-check) runs the actual installed application without presentation windows and writes copies to a new evidence directory.

## Scene3D

The scene3d fixtures are the byte-identical `Save` output of `examples/scene3d-fourbar.py`, `examples/scene3d-single.py`, and `examples/scene3d-ls1.py`. The matching R examples write the same bytes. SHA-256 is of the file bytes, including the trailing newline.

| Fixture | SHA-256 |
| --- | --- |
| tests/fixtures/scene3d/fourbar.scene3d.json | 8d7b6a0d6933e60c8c97b02a6b8cc85d83f0ada83200887548cfba7c39d7e4a8 |
| tests/fixtures/scene3d/single.scene3d.json | 794125c50716200ff99a97e71ec79c9ed292aa57eeaf5b77140f41dada3d73ff |
| tests/fixtures/scene3d/ls1.scene3d.json | 0685cf8e7d64294f9e81e5436643f9946dba8d1beeeb7d613b5c8f79a6acdf64 |

Run the kernel and browser suites from the repository root after `npm run build`. They call `inst/assets/kernel.mjs` and a real Chromium WebGL2 context. Screenshots and the JSON summary go to an evidence directory outside the checkout. Set `DIAGRAMENGINE_PLAYWRIGHT` to the Playwright driver package already used by `python/diagramengine/preview.py` when `playwright` is not installed in Node. Do not add a Playwright or puppeteer dependency. A headless machine without a GPU may pass `--use-angle=swiftshader --enable-unsafe-swiftshader` from the harness only. That flag is not part of Diagram Studio. On this Windows host those timings are software WebGL. `tests/scene3d_software.mjs` launches Chromium with `--disable-3d-apis`, so `getContext('webgl2')` is null, and checks the software rasterizer. That flag is harness-only.

```powershell
node tools/run_scene3d_checks.mjs $env:TEMP\scene3d-evidence
node tests/scene3d_validator.mjs
node tests/scene3d_verify_ls1.mjs $env:TEMP\scene3d-evidence
node tests/scene3d_verify_fourbar.mjs $env:TEMP\scene3d-evidence
node tests/scene3d_verify_generic.mjs $env:TEMP\scene3d-evidence
node tests/scene3d_smoke.mjs
node tests/scene3d_mesh_reserve.mjs
node tests/scene3d_software.mjs
node tests/scene3d_edit.mjs
```

`studio/verify-scene3d.cjs` launches the source Studio (Electron from `studio/node_modules`) with a private temporary profile. It opens each fixture from the file path and from Recent, checks a non-blank WebGL2 canvas, runs one drill-down of each kind, accepts a compiled HTML file, rejects a tampered hash and a non-DiagramEngine HTML file, reloads a valid edit while keeping camera and selection, keeps the last good render when an edit is invalid, opens a temporary copy of the four-bar JSON and checks that a move, a label change, undo, and redo are written back to that file, keeps a compiled HTML file read-only, and confirms the open project is unchanged after `Close 3D view`. It does not launch the frozen Windows executable.

```powershell
node studio/verify-scene3d.cjs $env:TEMP\scene3d-studio-evidence
```

The R driver `tests/scene3d.R` is registered as a same-name producer (`tests/scene3d.py`) in `tools/run_r_regressions.py`. Pytest covers `tests/test_scene3d.py`, including the snippets in [scene3d](SCENE3D.md).
