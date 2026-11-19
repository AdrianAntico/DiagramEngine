# Native revision and dependency qualification

The scripts below exercise the installed R and Python packages from runtime commit `3503d8613ae95d4baed4294ca3a2bd2a1e935904`, tree `3897651967091730bb2f744a1585256b6508f0b0`. Both packages were installed from an immutable archive with existing dependencies. The wheel and installed package matched 29 Python sources and assets byte for byte. The R installation matched six shared assets, including the same native kernel.

## Source revision review

The [production module witness](MODULE-DEPENDENCY-WITNESS.md) supplies 38 modules from each of two real source revisions. The incoming revision adds the directed import from `js/kernel.js` to `js/slide-layout.js`. The reviewed revision separately moves the kernel node, changes its fill, and attaches exact test values to its containing group.

The accepted proposal keeps the three reviewed changes and all 85 incoming imports, with the original import declarations and source provenance. Both languages agreed with the same reopened native document and reconstructed it from generated code. The three input archive hashes matched before and after replay. The exact-value check covered signed zero, one binary64 step above one, and separate numeric and textual identities.

A separate competing geometry edit returned the typed node, native field path and three exact positions. Regression fixtures confirmed that connector endpoint choices and moving a node into another group require review when automatic reconciliation would create a relationship or local position absent from both revisions. An independently valid edit that would leave a dangling edge returns a refusal without a partial document. Studio also refuses to replay visual edits on a different diagram ID.

## Explicit dependencies

The earlier production diagram's 84 exact import edges were selected with the imported module as the prerequisite. Both languages returned the same deterministic order for all 38 modules. The core model reported two transitive prerequisites and 26 downstream modules. The qualification checked native edge IDs, shortest-hop paths and prerequisite order against independent graph traversal. Cyclic fixtures returned actual closed edge witnesses and withheld the plan. The results describe structure and execution order. Executable scenarios remain open.

## Reproduce

Use a DiagramEngine checkout with both pinned source commits and pass a new evidence directory outside the checkout.

```powershell
python tools/verify_reviewed_dependencies.py C:/path/to/new-review --repo C:/path/to/DiagramEngine
Rscript --vanilla tests/revisions.R C:/path/to/new-review
Rscript --vanilla tests/dependencies.R
```

The installed verification returned 47 Python tests and 10 subtests, four R scripts, and 20 Studio project tests. The public scope is documented in [native revision review](../REVISION-REVIEW.md) and [declared dependency analysis](../DEPENDENCIES.md).
