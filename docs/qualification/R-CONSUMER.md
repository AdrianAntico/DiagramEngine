# Bounded R README consumer record

Scope: installed R consumer only; no implementation internals, other evidence, evaluators, browser rendering, dependency installation, source modifications, or publication. Consulted the focused diagram-authoring skill, README.md, docs/API.md, and installed Discover() signatures. The skill recommends the repository contract, but this bounded task restricted documentation to the skill/README/API; no contract/source was inspected.

Runtime: Windows R 4.5.2, isolated DiagramEngine 1.0.0 and existing data.table 1.17.8. Machine paths are abbreviated in this portable copy; the original report and scripts remain in external campaign evidence.

## Task and observations

consumer.R builds three stable node IDs source/review/archive and two declared edges from data.table. Authored positions are (30,60), (340,60), (650,60). The extra quantity column contains the exact supplied character strings 1.0000000000000002, -0, 9007199254740993, which become metadata. Named NodeStyleParams sets the review fill/color/border. Inspect returns the native record, including metadata quantity = "-0". Update changes the middle label to Reviewed observations. A comparison with an expected whole-document label-only edit is strictly identical, and explicit geometry/metadata comparisons also pass.

Save/Open and R source execution preserve complete native values with zero-tolerance all.equal and exact supplied strings. Fresh-process execution of reconstructed.R succeeds. The complete saved native JSON text from source execution equals process.json byte-for-text-line (same saved JSON model). There is a strict R storage-type distinction: Save/Open converts 43 numeric double leaves to integer; executing readable constructor source converts those same 43 integer leaves to double. Their values are exactly equal. identical() is FALSE at those boundaries. save-open-type-differences.txt and strict-type-differences.txt enumerate every exact path; before-save-native.R, after-open-native.R and after-code-native.R retain full values. This is a public-contract ambiguity in wording that says native document reconstruction: JSON/value identity succeeds here, while strict R storage-type identity does not. No authored inputs were changed to force identity.

Readable exports use public Diagram/Node/Edge and named Params constructors: reconstructed.R (3487 bytes), reconstructed.py (3067 bytes). Python was exported and inspected as text, not executed. Standalone process.html (509354 bytes) exported successfully; no browser/rendered appearance claim is made.

## First attempts and errors

1. Initial PowerShell session loading emitted an unsigned profile warning while successfully reading the skill. Later shell calls used login=false.
2. The initial Rscript -e invocation lost double-quote arguments through Windows PowerShell native argument handling; R reported unexpected '/' in .libPaths(c(C:/. No package call ran.
3. Writing discover.R with PowerShell Set-Content -Encoding UTF8 inserted a BOM; R reported unexpected invalid token. Rewriting with UTF8Encoding(false) fixed this transport error.
4. The first native consumer run built/styled/inspected/edited successfully, then stopped at stopifnot(identical(diagram, restored)). consumer-first-attempt.log and consumer-first-attempt-stderr.log retain it. Subsequent run retained and reported identical=FALSE, used zero-tolerance complete-value comparison, and continued exports. consumer.log is the full successful bounded workflow with the type distinction explicitly printed.
5. A first attempt to write the fresh-process check had a PowerShell closing-quote typo. PowerShell rejected parsing before the check file was written; correcting the quote allowed successful execution.
6. All R runs emit existing locale startup warnings for LC_COLLATE/LC_CTYPE/LC_MONETARY/LC_TIME C.UTF-8. Final Rscript exit codes are 0. PowerShell formats redirected native stderr as NativeCommandError records; these are startup warnings, not failed final R executions.

## Documentation/skill usability

The README example provided usable Update/Inspect/Save/Open/Export calls; the skill's precision-sensitive metadata-string advice directly fits this task. Discover() exposes actual installed R formals. Table ingestion needed only README's explanation plus the NodeParams column names in API.md; x/y and extra quantity worked on the first package attempt. API.md prints Python-style signatures, so Discover() was needed for the actual R defaults. No package API misuse was needed to complete this bounded consumer task. The main observed ambiguity is exact native equality versus R scalar storage types described above.

## Evidence

consumer.R and consumer.log reproduce main authoring/persistence/export operations; fresh-source-check.R and fresh-source-check.log reproduce fresh-process execution, complete JSON equality, exact string checks and storage-type diagnostics. supplied-nodes.csv/supplied-edges.csv preserve input tables. inspection-before.R/inspection-after.R preserve targeted records. process.json is editable native output; reconstructed.R/reconstructed.py are readable code; process.html is standalone HTML. expected.rds/executed.rds retain complete post-Open and executed documents. SHA256SUMS.csv records output/script hashes.