# Held-out professional layouts

Chrome 157.0.8103.79 rendered three independently authored diagrams using the baseline and combined installed packages. **All three published proposal images were pixel-identical before and after.** These cases establish preservation and expose room for improvement. Any improvement observed on the development cases has yet to generalize to this set.

| Workflow | Baseline / candidate / Graphviz images | Crossing pairs, candidate / Graphviz | Minimum fitted text, candidate / Graphviz |
| --- | --- | ---: | ---: |
| Assay release with nested quality review | [Before](assay-release-baseline.png) · [After](assay-release-candidate.png) · [Graphviz](assay-release-graphviz.png) | 0 / 0 | 9.51 / 10.33 px |
| Shipment settlement across two departments | [Before](settlement-baseline.png) · [After](settlement-candidate.png) · [Graphviz](settlement-graphviz.png) | 4 / 1 | 9.92 / 12.43 px |
| Fleet dispatch with a deferred branch | [Before](fleet-dispatch-baseline.png) · [After](fleet-dispatch-candidate.png) · [Graphviz](fleet-dispatch-graphviz.png) | 1 / 0 | 12.32 / 10.47 px |

On settlement, Graphviz used a more compact arrangement, achieved larger fitted text, and produced fewer transverse crossings between unrelated connectors. The DiagramEngine proposal left more space around captions. On dispatch, DiagramEngine achieved larger fitted text with one additional crossing pair. Both products cleared unrelated leaf interiors on all three cases. Caption text bounds intersected leaf bounds zero times in the DiagramEngine proposals and 7, 2 and 3 times respectively in the Graphviz outputs. Border contact can count even when text remains legible.

All 25 leaf labels, four group labels, 31 directed connections, and supplied captions were present. The ordinary editor Arrange action restored all source data on Undo. Installed Python and R 4.5.2 reconstructed the arranged native documents in fresh processes. Several R startup locale warnings appeared on this workstation. Each reconstruction completed and reopened successfully.

The companion comparison uses Graphviz 16.1.0 `dot` with left-to-right ranking and orthogonal routing. DiagramEngine's publication preview can also choose vertical reflow. The raw results include a separate left-to-right Arrange comparison. These runs measure rendered geometry. They establish neither comparative human productivity nor a product-readiness rating. The screenshots are original 1080 × 608 browser captures.

[Fixture and metric definitions](../../../../tests/fixtures/gpt62-challenge/README.md) · [Run the evaluator](../../../../tools/evaluate_gpt62_challenge.py) · [Raw pairs, hashes and measurements](metrics.json)
