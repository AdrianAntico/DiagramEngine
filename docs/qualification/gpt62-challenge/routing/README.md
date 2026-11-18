# Routing and publication comparisons

The purchase-approval example places a typed connector between two crowded equipment rows. In the baseline image the connector passes behind “Verify invoice” and “Archive record”, making both appear connected. The candidate turns inside the gap at each port. Both images use identical authored coordinates and the same 800 × 608 viewing frame.

| Baseline | Candidate |
| --- | --- |
| ![Purchase workflow before routing correction](before-purchase-800.png) | ![Purchase workflow after routing correction](after-purchase-800.png) |
| ![Prepared pipeline before reflow correction](before-pipeline-800.png) | ![Prepared pipeline after reflow correction](after-pipeline-800.png) |

For the seven maintained development examples at two frame widths, Chrome measured 60 crossing points in the baseline and 50 in the candidate. Overlapping unrelated edge pairs fell from 19 to 10. Seven views improved and seven kept the same counts. The maximum decrease in the smallest fitted label was 0.354 px. The pipeline screenshots show three crossing points before and two after. Some captions in this example remain visibly separated from their connectors. [Per-case Chrome measurements](chrome-publication.json)

The installed R and Python packages agree on all four matched crowded-port observations. Model and painted obstacle counts both fall from four to zero in that example. Its mounted SVG route stays 498.20 native units long. [Installed browser paths and intersection records](installed-crowded-ports.json)

The model timing used one discarded warmup and nine paired passes with alternating execution order. Each pass averaged 12 fresh routing contexts and measured one explicit 800 × 608 pipeline reflow. [Raw model timings](model-timing.json)

## Reproduce

Use baseline commit `a6a3a18c410a43857933763b4de90a18ffd54295` and the candidate in separate worktrees. Both worktrees need their locked JavaScript dependencies. The Python driver uses Playwright and Chrome. Generate the native inputs using the candidate's installed DiagramEngine Python package and run the commands from the candidate worktree. Supply external output directories for `CORPUS`, `ROUTES` and `RESULTS`.

```text
python examples/professional-caption-corpus.py CORPUS
node tests/crowded_ports.mjs ROUTES
python tools/verify_gpt62_routing.py BASELINE_WORKTREE CANDIDATE_WORKTREE CORPUS ROUTES/purchase.json RESULTS
```

The driver builds each worktree’s native browser renderer, opens a local page in headless Chrome, reflows the same source fixtures, measures the emitted SVG paths and fitted text, and captures the rendered output. The seven documents belong to the earlier professional caption corpus and served as development cases for this change. Measurements of independently frozen workflows are reported separately.
