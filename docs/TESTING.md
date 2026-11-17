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
