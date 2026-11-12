from pathlib import Path
import sys

from diagramengine import CopySection, Diagram, DiagramDocument, Export, Node, NodeParams, NodeStyleParams, PasteSection, Save, Template

out = Path(sys.argv[1] if len(sys.argv) > 1 else "document-gallery")
out.mkdir(parents=True, exist_ok=True)

book = DiagramDocument([Template("order-erd"), Template("purchase-approval")],
                       title="Order fulfillment design")
Save(book, out / "fulfillment.diagram.json")
Export(book, out / "fulfillment.html")
Export(book, out / "fulfillment.pptx")

card = Diagram([
    Node("card", "Release evidence", NodeParams=NodeParams(shape="group", x=32, y=32, width=475, height=164),
         NodeStyleParams=NodeStyleParams(fill="#eff5fb", border_color="#637e9c")),
    Node("record", "Decision record", NodeParams=NodeParams(shape="document", parent="card", x=24, y=50, width=195, height=78)),
    Node("archive", "Evidence archive", NodeParams=NodeParams(shape="database", parent="card", x=249, y=50, width=195, height=78)),
], title="Release evidence card", id="evidence-card")
component = CopySection(card, ["card"], title="Release evidence card")
Save(component, out / "evidence-card.diagram.json")
board = PasteSection(Diagram([], title="Evidence components", id="evidence-board"), component, x=24, y=32)
board = PasteSection(board, component, x=550, y=32)
Save(board, out / "evidence-board.diagram.json")
Export(board, out / "evidence-board.html")
Export(board, out / "evidence-board.pptx")
