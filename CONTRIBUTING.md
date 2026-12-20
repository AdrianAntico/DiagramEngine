# Contributing to DiagramEngine

Start with the [quick start](README.md#quick-start) and the [diagram contract](docs/CONTRACT.md). Include a small synthetic example and the expected result when reporting a problem. Keep private diagrams, screenshots and customer data out of issues.

## Working on the editor

Use Node.js 18 or newer. Run `npm ci` and `npm run build` from the repository root. Edit the sources under `js/` and commit the generated assets for both packages. Check that the dependency notices reflect any library changes.

## Testing installed packages

Build from a clean checkout. Keep distributions and test output outside the repository. The following commands assume a disposable Python environment, an empty R library and a shell with `OUT` and `R_LIB` set to absolute paths.

```sh
python -m pip install build twine pytest
python -m build --outdir "$OUT"
python -m twine check --strict "$OUT"/*.whl "$OUT"/*.tar.gz
python -m pip install "$OUT"/*.whl
R CMD INSTALL -l "$R_LIB" .
```

The core Python install has no mandatory external Python libraries. Install the [extras](pyproject.toml) used by the features you change. Run `python -m pytest tests` from the checkout. For browser tests, install Playwright and Chrome and set `DIAGRAMENGINE_PREVIEW_CHANNEL=chrome`. Set `DIAGRAMENGINE_R_LIBRARY` to the installed library for parity tests. Some integrations need additional software, including specific versions of LibreOffice. Report any unavailable checks separately.

Run `R CMD build` from outside the repository with the checkout path as its argument. Run `R CMD check --no-manual` on the resulting archive. Tests that consume generated inputs need the cross-language runner, which prepares the inputs and runs each driver against the installed packages.

```sh
python tools/run_r_regressions.py --r-library "$R_LIB" --out "$OUT/r-tests"
python tools/check_distribution.py "$OUT"/*.whl "$OUT"/diagramengine-*.tar.gz "$OUT"/DiagramEngine_*.tar.gz
```

The archive check compares both hosts’ shipped assets and notices to the checkout. Use the same revision for all three archives. Keep test assertions intact and include a regression test for any behavior change.

## Preview the documentation

Use Node.js 18+ and matching installed Python and R packages. Run the following from the checkout, with a new output directory. The build executes the example scripts and embeds their actual readers. Open `index.html` in the result.

```sh
python -m pip install -r tools/requirements-docs.txt
python tools/verify_docs.py
python tools/build_site.py "$OUT/site"
python tools/check_site.py "$OUT/site"
```

Verification runs on code changes to main, pull requests and manual dispatch. The separate Python release workflow requires a version-matched tag and a configured trusted publisher. The static site is ready to serve from a project subdirectory. No deployment is required for local use.

## API Design 2.0 qualification

Vectorization is required for 10/10 across the package. Use data.table or Polars for prepared node and edge columns. Bind aligned keys and nodes together. Pass aligned port fields once. Keep distinct numeric and text identities through update and reopen.
Avoid per-row constructor loops and nested copies of the same constructor.
Keep loops for genuinely different objects and sequential work. Verify the
ordered results against explicit construction in both installed hosts.
The source and rendered-site checks include passing and failing examples.

A 10/10 rating requires both checks to pass on the same revision. From the
repository root with Python 3.10+ and Rscript on PATH, run the first command
before review and the second after a strict documentation build.

~~~sh
python tools/check_api_design.py
python tools/check_api_design.py --site PATH_TO_BUILT_SITE
~~~

In R and Python, spell structured settings in PascalCase and show the matching
constructor at the call site. Name its fields. A helper, variable, raw mapping
or different constructor hides the contract. Name the Scene3D fields and the configuration arguments on Node and Edge.
Keep ordinary data arguments separate from configuration.

The checks parse source programs, README and guide examples, R help examples,
rendered code blocks and downloadable programs. They run positive and negative
controls in both languages. Fix the originating example or generator and rebuild.
Record both counts and the revision with qualification evidence. Static checks
cannot validate runtime values or visual output. Keep the installed example
and rendering tests in the qualification run.
