# Caption placement on crowded wires

Explicit slide reflow can now move a neighboring caption along its own connector to free up space for a detached caption. It preserves the connections, layout, text and source document. The selected placement must preserve fitted scale, provide clearance from other captions and unrelated wires, and keep each repositioned caption at least as close to its own wire.

## Architecture diagram

The baseline placed **Prepared job** next to captions for two other relationships, 162.98 screen pixels from its own connector. The revised placement puts it directly over its wire on the left. **Stored event** also moves slightly closer. The other five labels keep their measured gaps.

| Baseline | Coordinated placement |
| --- | --- |
| ![Architecture with detached Prepared job label](joint-before.png) | ![Architecture with Prepared job on its connector](joint-after.png) |

| Chrome SVG at 800 × 608 | Baseline | Revised |
| --- | ---: | ---: |
| Prepared job gap | 162.98 px | 0 px |
| Stored event gap | 15.78 px | 12.63 px |
| Largest remaining gap | 162.98 px | 81.02 px |
| Sum of seven gaps | 332.4 px | 166.3 px |
| Smallest fitted label | 14.73 px | 14.73 px |
| Unrelated crossing points / overlapping pairs | 5 / 2 | 5 / 2 |

**Audit event** remains 81.02 px from its connector and **Verified identity** remains 61.03 px away. These distances describe label placement on the rendered artifact. They do not measure how quickly a person can correctly trace each relationship. [Baseline measurements](joint-before.json) · [Revised measurements](joint-after.json)

## Competing slots

A new four-node fixture puts two parallel named relationships 30 native units apart and gives both captions a measured 112 × 28 footprint. The short wire has one usable slot. The other caption starts on its own wire and occupies that slot. Keeping the other caption fixed leaves the detached caption 116 native units from the short wire. With both available, one label returns to the short wire and the other slides 254 native units along the long wire. Both finish at zero gap with the original route data and no caption-review findings. [Regression fixture](../../../tests/publication_caption_attachment.mjs)

The search applies to clear orthogonal proposals of up to 48 labeled connections. It considers bounded groups of moves, with a shared finite search budget. When a better clear assignment is unavailable, the previous placement remains available. Group bounds, exact identities and the native document continue to govern the output.

## Reproduce

Use baseline `731992d0f4aef8beddad8f147f791ce678d80a15` and the candidate in separate worktrees. Generate the seven existing input documents using the [caption corpus example](../../../examples/professional-caption-corpus.py), then run the following commands from the candidate. Each comparison uses the same prepared architecture document.

```text
python tools/verify_publication_caption_distance.py BASELINE_WORKTREE CORPUS BEFORE_OUTPUT --case architecture
python tools/verify_publication_caption_distance.py CANDIDATE_WORKTREE CORPUS AFTER_OUTPUT --case architecture
node tests/publication_caption_attachment.mjs
```
