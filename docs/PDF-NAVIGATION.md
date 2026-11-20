# Native diagrams from PDF navigation

Use this source adapter to see how an authored technical document is organized or which physical pages it explicitly links. The returned diagram uses ordinary editable nodes, connectors, and metadata. Save, reopen, arrange, restyle, render, and export it with the same APIs as other native diagrams.

Install the optional Python dependency with `python -m pip install "diagramengine[pdf]"` in the environment where DiagramEngine is installed.

```python
from diagramengine import Arrange, Export, ImportPDFNavigation, RenderPreview, Save

outline = ImportPDFNavigation("reference.pdf", pages=[11, 12, 13, 16],
                              title="Language reference · Selected sections")
outline = Arrange(outline)
Save(outline, "outline.diagram.json")
RenderPreview(outline, "outline-preview", width=1400, height=900)
Export(outline, "outline.pptx")

links = ImportPDFNavigation("reference.pdf", mode="links",
                            pages=[3, 11, 12, 13, 16, 18, 24])
Save(Arrange(links), "navigation.diagram.json")
```

```powershell
python -m diagramengine --workspace . import-pdf-navigation reference.pdf outline.diagram.json --page 11 --page 12 --page 13 --page 16
python -m diagramengine --workspace . import-pdf-navigation reference.pdf navigation.diagram.json --mode links --page 3 --page 11 --page 12 --page 13 --page 16 --page 18 --page 24
```

The MCP tool `diagram_import_pdf_navigation` returns the same native data inside the declared workspace. Pass the root-relative `path`, `mode`, and selected `pages`. Use the ordinary `diagram_save` or `diagram_export` operation when ready.

The source reader runs in Python. R can open the native result and publish it without a PDF reader.

```r
library(diagramengine)
outline <- Open("outline.diagram.json")
Save(outline, "outline-from-r.diagram.json")
Export(outline, "outline-from-r.pptx")
```

## Interpret the diagrams

- `mode="outline"` follows the declared bookmark tree. With a page scope, it keeps matching bookmarks plus their ancestors. A bookmark without a supported local destination has no page claim. The declared title and structural path stay in `metadata$pdf_bookmark`.
- `mode="links"` creates nodes for the selected physical pages and connects pages only when the PDF has a local link annotation between them. Repeated links between the same pages share one edge with individual annotation indices, PDF-space rectangles and navigation parameters. Excluded link records remain in `unshown_links` on the source page. External destinations, executable actions and chained actions stay inert.
- Use one-based physical page order throughout. Printed page numbers and PDF page labels can differ. A destination records its physical page, fit, positional operands and named destination when supplied. A rectangle uses the PDF page's untransformed coordinate space. The document records the input filename, exact byte count, SHA-256, scope and counts.
- Use a local prepared PDF of at most 24 MiB and 512 physical pages. Scope accepts up to 64 distinct pages. Link mode requires a scope for a document with more than 64 pages. Outline and annotation limits apply to 512 bookmarks at 32 levels and 4,096 annotations on selected pages. The reader refuses encrypted PDFs and over-limit navigation structures. Page content, OCR, online fetches, attachments and scripts are outside this adapter's scope.

The example page selections refer to the Python 3.12.0 Language Reference in the [official A4 release archive](https://docs.python.org/3.12/archives/python-3.12.0-docs-pdf-a4.zip). Extract its `docs-pdf/reference.pdf` locally. The PDF has SHA-256 `6f9af488b84b5af4c1aaba961d7ddf04ee39b636f31f0a80ccc8260c21e59fc6`.
