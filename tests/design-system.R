library(DiagramEngine)

document <- Diagram(
 nodes=list(
  Node("group","Review",NodeParams=NodeParams(x=0,y=0,width=620,height=300,shape="group")),
  Node(1,"Supplied sensor",NodeParams=NodeParams(x=20,y=68,parent="group"),
       NodeStyleParams=NodeStyleParams(fill="#6B481F",color="#FFFFFF"),
       ports=list(Port("out",direction="output",value_type="record")),
       metadata=list(supplied=list(-0.0,1.0000000000000002))),
  Node("1","Technical consumer",NodeParams=NodeParams(x=300,y=68,parent="group",height=100),
       NodeContentParams=NodeContentParams(kind="service",details="Supplied station keys"),
       ports=list(Port("in",side="left",direction="input",value_type="record"))),
  Node("note","Source note",NodeParams=NodeParams(x=0,y=316,shape="note"))
 ),
 edges=list(Edge("flow",1,"1","Observed",EdgeParams=EdgeParams(
    routing="orthogonal",source_port="out",target_port="in",waypoints=list(c(250,113),c(250,118)))))
)
design <- DesignParams(
 theme=ThemeParams(mode="hud"), group_style=NodeStyleParams(fill="#152C32"),
 note_style=NodeStyleParams(fill="#203C3D"),
 technical_style=NodeStyleParams(fill="#23454B",fill_end="#152B33",font_size=16),
 edge_style=EdgeStyleParams(color="#9BDECB",width=3)
)
before <- serialize(document,NULL)
variant <- Restyle(document,design,preserve_nodes=list(1))
stopifnot(identical(before,serialize(document,NULL)),
          identical(variant$nodes[[2]],document$nodes[[2]]),
          identical(variant$nodes[[3]]$id,"1"),
          identical(variant$nodes[[3]]$NodeStyleParams$fill,"#23454B"),
          identical(variant$nodes[[4]]$NodeStyleParams$fill,"#203C3D"),
          identical(variant$nodes[[1]]$NodeStyleParams$fill,"#152C32"),
          variant$edges[[1]]$EdgeStyleParams$width==3,
          identical(variant$edges[[1]]$EdgeParams,document$edges[[1]]$EdgeParams),
          1/variant$nodes[[2]]$metadata$supplied[[1]]==-Inf,
          variant$nodes[[2]]$metadata$supplied[[2]]==1.0000000000000002)
roundtrip <- new.env()
eval(parse(text=Code(variant,language="r")),roundtrip)
stopifnot(isTRUE(all.equal(variant,roundtrip$diagram,tolerance=0,check.attributes=TRUE)))
path <- tempfile(fileext=".json")
Save(variant,path)
stopifnot(isTRUE(all.equal(variant,Open(path),tolerance=0,check.attributes=TRUE)))
second <- document
second$id <- "second"
pages <- Restyle(DiagramDocument(list(document,second)),design)
stopifnot(identical(vapply(pages$pages,function(page)page$ThemeParams$mode,character(1)),c("hud","hud")),
          identical(pages$pages[[2]]$id,"second"))
refused <- function(expr, message) {
 error <- tryCatch({force(expr);NULL},error=conditionMessage)
 stopifnot(is.character(error),grepl(message,error,fixed=TRUE))
}
refused(Restyle(document,list()),"DesignParams")
refused(Restyle(document,DesignParams(note_style=EdgeStyleParams())),"NodeStyleParams")
refused(Restyle(document,design,preserve_nodes=list(1,1L)),"distinct")
refused(Restyle(document,design,preserve_nodes=list("unknown")),"Unknown preserved node")
refused(Restyle(pages,design,preserve_nodes=list(1)),"page-local")
stopifnot("technical_style" %in% names(Discover("DesignParams")[[1]]),
          "preserve_edges" %in% names(Discover("Restyle")[[1]]))
