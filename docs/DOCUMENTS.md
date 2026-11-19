# Multi-page diagram documents

An ordered document contains ordinary native diagrams with distinct typed IDs. Use the same diagram constructors, themes, and layout operations to prepare each page.

## Python

```python
from diagramengine import DiagramDocument, Export, Save, Template

document = DiagramDocument(
    [Template("order-erd"), Template("purchase-approval")],
    title="Order fulfillment design",
)
Save(document, "fulfillment.json")
Export(document, "fulfillment.html")
```

## R

```r
library(DiagramEngine)

document <- DiagramDocument(
  pages = list(Template("order-erd"), Template("purchase-approval")),
  title = "Order fulfillment design"
)
Save(document, "fulfillment.json")
Export(document, "fulfillment.html")
```

MCP exposes the same constructor as `diagram_document`. Pass native pages from `diagram_create`, `diagram_template`, or `diagram_open`; use the existing save, open, code and export tools on the resulting document.

Open the HTML and use the **Page** selector to navigate. In author mode, add a blank page, duplicate the active page, rename it, move it earlier or later, or confirm deletion. Page changes retain one mounted editor. Leaving a page captures its edits and resets the editor's page-local Undo and Redo history. **Undo page action** and **Redo page action** reverse additions, duplications, deletions, renames and moves. Page history survives navigation and resets when opening a different document. Undoing an insertion retains the removed page's latest content for Redo. Page names and page identities are managed at the document boundary.

Use **Save document** and **Open document** for all pages. The existing editor's **Save** and **Open** operate on the active diagram. In R and Python, `Open()`, `Code()`, and `Inspect()` accept the whole document. Inspect returns the ordered page identities and detached document. Apply node and edge edits to the individual page.

For a hierarchical technical system, use `ComposePublication` to derive linked views and an exact appendix. [Multi-scale workflow](MULTISCALE-PUBLICATION.md)

Use **Print document** to print all pages in order or save a PDF through the browser. The paper size applies to the whole job. **Match each page** chooses landscape or portrait from each drawing's proportions in browsers that honor named print pages. Select **Landscape** or **Portrait** to apply one orientation throughout. Export the document as editable PowerPoint with one widescreen slide per page. Install the existing Python slides extra for this operation, including when calling from R. R uses the installed Python executor selected by DIAGRAMENGINE_PYTHON. Export Mermaid, DOT, draw.io, and BPMN from individual pages.

For a hierarchical publication with a valid navigation index, the same page links work in PowerPoint Slide Show and in PDFs printed by supporting browsers. Underlined diagram shapes open their linked page. **Parent view** opens the enclosing presentation, and **Original graph** opens the exact source appendix. The appendix links back to the overview. Static formats open the destination page. The HTML reader can also select its specific component.

![Page navigator and native ERD on a phone-width Chrome viewport](images/document-phone.png)
