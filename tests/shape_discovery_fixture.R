library(DiagramEngine)
root <- Sys.getenv("DIAGRAMENGINE_EVIDENCE")
d <- Diagram(
  list(Node(7, "Prepared observation", NodeParams=NodeParams(x=20,y=30),
            metadata=list(zero=-0.0,ulp=1.0000000000000002))),
  id="stencil-search", title="Start a technical diagram",
  ThemeParams=ThemeParams(mode="ink"), EditorParams=EditorParams(inspector=FALSE))
Export(d,file.path(root,"candidate-ink-r.html"))
