"""Installed-package example: caption placement and duplicate-ID-safe embedding."""
from pathlib import Path
from diagramengine import *

diagram = Diagram(
    nodes=[
        Node("group", "Evidence review", NodeParams=NodeParams(shape="group", x=30, y=30, width=680, height=280)),
        Node(1, "Supplied observations", NodeParams=NodeParams(parent="group", x=30, y=65, width=210, height=85), metadata={"ulp": 1.0000000000000002}),
        Node("1", "Review \u03bb", NodeParams=NodeParams(parent="group", x=380, y=65, width=220, height=85)),
        Node("out", "Retained publication", NodeParams=NodeParams(x=800, y=110, width=220, height=85)),
    ],
    edges=[
        Edge("shared-edge", 1, "1", "Supplied / reviewed", EdgeParams=EdgeParams(label_offset_y=-190)),
        Edge('shared-edge-2', "1", "out", "Exact metadata retained", EdgeParams=EdgeParams(routing="orthogonal", direction="bidirectional", label_offset_x=450, label_offset_y=270), EdgeStyleParams=EdgeStyleParams(color="#b95b34")),
    ],
    id="same-document-id",
    title="Caption placement and export fidelity",
    ThemeParams=ThemeParams(mode="paper"),
    EditorParams=EditorParams(height=740),
    metadata={"scope": "Illustrative supplied relationships; no scientific inference", "quantity": "1.0000000000000002", "zero": "-0"},
)
Export(diagram, "fidelity-4.html")
Export(diagram, "python.pptx")
Save(diagram, "fixture.json")
Path("fidelity-4.R").write_text(Code(diagram, "r"), encoding="utf8")
companion = Update(diagram, ThemeParams=ThemeParams(mode="ink", accent="#d599ed"))
Path("two-diagrams.html").write_text('<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0">'+str(Assets())+str(Render(diagram, assets=False))+str(Render(companion, assets=False))+'</body></html>', encoding="utf8")
