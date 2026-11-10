from diagramengine import *
diagram = Diagram([
    Node(1, "Prepared input", NodeParams=NodeParams(x=40, y=160)),
    Node("1", "Reviewed output", NodeParams=NodeParams(x=780, y=160)),
    Node("obstacle", "Independent service", NodeParams=NodeParams(x=340, y=90, width=230, height=240)),
], [
    Edge("first", 1, "1", "Supplied dependency", EdgeParams=EdgeParams(routing="orthogonal")),
    Edge("second", 1, "1", "Independent link", EdgeParams=EdgeParams(routing="orthogonal"), EdgeStyleParams=EdgeStyleParams(dash="dashed")),
    Edge("back", "1", 1, "Explicit return", EdgeParams=EdgeParams(routing="orthogonal")),
], id="routing-52", title="Routing around supplied geometry", ThemeParams=ThemeParams(mode="ink"), EditorParams=EditorParams(inspector=False), metadata={"ulp":1.0000000000000002,"zero":"-0","scope":"Illustrative supplied connections; no inference"})
Save(diagram,"routing-52.json")
Export(diagram,"routing-52.html")
Export(diagram,"routing-52-reader.html",mode="reader")
Export(diagram,"routing-52.pptx")
