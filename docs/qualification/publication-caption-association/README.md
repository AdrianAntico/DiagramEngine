# Keeping a publication caption near its connector

For later work on captions competing for the same clear space, see [coordinated caption placement](joint.md).

The prepared pipeline exposed a caption that looked detached from its relationship. In an 800 × 608 publication preview, the nearest edge of the **Supplied batch** label was 104.97 screen pixels from its own connector. Explicit reflow now checks available positions around clear captions and brings that gap to 11.35 px. The operation keeps a proposed change only when the estimated fitted scale is preserved or improved.

| Baseline | Revised explicit reflow |
| --- | --- |
| ![Prepared pipeline with detached labels](before.png) | ![Prepared pipeline with a closer Supplied batch label](after.png) |

| Chrome SVG measurement | Baseline | Revised |
| --- | ---: | ---: |
| Supplied batch gap | 104.97 px | 11.35 px |
| Lineage reference gap | 130.82 px | 126.97 px |
| Other five captions, gap to their own wires | 0 px each | 0 px each |
| Smallest fitted label | 13.54 px | 14.45 px |
| Unrelated connector crossing points | 2 | 2 |
| Unrelated shared connector channels | 0 | 0 |

**Lineage reference remains visibly detached.** The bounded search can use available space around a caption while respecting routing, other labels and container bounds. It cannot always find a nearby clear location. The architecture, nested and business fixtures retained their original measurements. Ordinary caption separation and exports keep their existing behavior. [Baseline measurements](before.json) · [Candidate measurements](after.json)

## Reproduce

Use baseline `857e9ef978c5e4c12bec3465780d04751cde7e11` and the candidate in worktrees with their locked JavaScript dependencies. The comparison requires headless Chrome and Playwright. From the candidate, generate the corpus with an installed DiagramEngine Python package, then pass external directories to the measurement driver.

```text
python examples/professional-caption-corpus.py CORPUS
python tools/verify_publication_caption_distance.py BASELINE_WORKTREE CORPUS BEFORE_OUTPUT
python tools/verify_publication_caption_distance.py CANDIDATE_WORKTREE CORPUS AFTER_OUTPUT
node tests/publication_caption_attachment.mjs
```

The driver measures distances between actual rendered SVG caption rectangles and the orthogonal segments of each corresponding path, scaled to the requested frame. It records each caption separately. The test also checks that ordinary separation preserves clear authored offsets and that association preserves the other caption, source identities and signed zero.
