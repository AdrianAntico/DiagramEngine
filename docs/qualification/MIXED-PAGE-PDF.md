# Mixed-orientation PDF qualification

The native reader now defaults to **Match each page** for a multi-page document. Each sheet takes its orientation from its own SVG bounds. The whole job shares one paper size. Landscape and Portrait remain available for a uniform publication. A single diagram still defaults to its own orientation.

The witness places the real 38-module repository overview next to a prepared vertical data pipeline. Their SVG dimensions are 1200 by 168 and 260 by 680. Both the previous and current packages used the same native diagram records and the same Chrome printer.

| Measured output | Previous | Current R and Python |
| --- | --- | --- |
| Overview sheet | A4 landscape | A4 landscape |
| Pipeline sheet | A4 landscape | A4 portrait |
| Effective size of the pipeline's Publish report label | 10.19 pt | 15.27 pt |
| Selectable text and SVG vector paths | Present | Present |
| Sheet count | 2 | 2 |

Chrome also verified the uniform Letter landscape override and the active page's standalone print action. The exact native book saved from both readers remained byte-identical. The bound browser runtime is from commit `95f26fba559d9e01ac8ceb148608cb82f9f96be7`, tree `c0e66bdeaaa9d1b20e0ade7edbe4e1f9014bea90`. Both installations used Git-archived package code and existing dependencies. The visual comparison uses PDFs rasterized at matched resolution for inspection.

The feature uses named CSS print pages. Chrome was exercised with CSS page sizes and backgrounds enabled. Firefox, Safari, and physical printer drivers were outside this test. The manual uniform orientation remains available in the print preview.

Reproduce with the native overview/detail book from the [composition witness](NATIVE-COMPOSITION.md), installed DiagramEngine, Chrome, Playwright, and pypdf. The maintained [print driver](../../tools/verify_print_document.py) also accepts a reader exported from installed R.

```powershell
python tools/verify_print_document.py C:/path/to/overview-and-details.diagram.json C:/path/to/new-print-evidence
```
