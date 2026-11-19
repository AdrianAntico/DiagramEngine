library(DiagramEngine)

styles <- NodeStyleParams(fill="#CFEAFA",fill_end="#4C81A7",font_family="Arial")
source <- Diagram(list(
 Node("outer","Operations",NodeParams=NodeParams(shape="group",width=600,height=350)),
 Node("inner","Signals",NodeParams=NodeParams(shape="group",parent="outer",x=16,y=48,width=550,height=230)),
 Node(1,"Supplied signal",NodeParams=NodeParams(parent="inner",x=20,y=48),
      metadata=list(estimate=list(-0.0,1.0000000000000002))),
 Node("1","Status service",NodeParams=NodeParams(parent="inner",x=280,y=48),
      NodeContentParams=NodeContentParams(kind="service"),NodeStyleParams=styles),
 Node("note","Source note",NodeParams=NodeParams(shape="note",x=12,y=388))
),list(Edge("signal",1,"1","Exact readings",EdgeParams=EdgeParams(
 routing="orthogonal",waypoints=list(c(240,125),c(240,145))
))))

archival <- serialize(source,NULL)
design <- DesignParams(
 typography=TypographyParams(body_size=16,scale=1.25,heading_family="Georgia",annotation_family="Consolas"),
 spacing=DesignSpacingParams(gap=65,header=42)
)
styled <- Restyle(source,design,preserve_nodes=list(1L))
font <- function(index) styled$nodes[[index]]$NodeStyleParams
stopifnot(
 identical(archival,serialize(source,NULL)),
 identical(styled$nodes[[3]],source$nodes[[3]]),
 identical(lapply(styled$nodes,"[[","NodeParams"), lapply(source$nodes,"[[","NodeParams")),
 identical(styled$edges[[1]]$EdgeParams,source$edges[[1]]$EdgeParams),
 identical(styled$nodes[[4]]$id,"1"),
 identical(font(4)$fill_end,styles$fill_end),
 identical(font(4)$font_family,"Georgia"),
 font(4)$font_weight==700,
 font(1)$font_size==25, font(2)$font_size==20, font(4)$font_size==20,
 font(5)$font_size==12.8,
 styled$edges[[1]]$EdgeStyleParams$font_size==12.8,
 styled$edges[[1]]$EdgeStyleParams$font_family=="Consolas",
 styled$LayoutParams$gap==65, styled$LayoutParams$header==42,
 identical(styled$LayoutParams$rank_gap,source$LayoutParams$rank_gap),
 1/styled$nodes[[3]]$metadata$estimate[[1]]==-Inf,
 identical(styled$nodes[[3]]$metadata$estimate[[2]],1.0000000000000002)
)

grid <- Diagram(list(Node("first"),Node("second")),
                LayoutParams=LayoutParams(algorithm="grid",columns=2))
result <- Arrange(Restyle(grid,DesignParams(spacing=DesignSpacingParams(gap=65))))
a <- result$nodes[[1]]$NodeParams
b <- result$nodes[[2]]$NodeParams
stopifnot(b$x-a$x-a$width==65)

path <- tempfile(fileext=".json")
Save(styled,path)
stopifnot(isTRUE(all.equal(styled,Open(path),tolerance=0,check.attributes=TRUE)))
regenerated <- new.env()
eval(parse(text=Code(styled,language="r")),regenerated)
stopifnot(isTRUE(all.equal(styled,regenerated$diagram,tolerance=0,check.attributes=TRUE)))

refused <- function(expr, message) {
 error <- tryCatch({force(expr);NULL},error=conditionMessage)
 stopifnot(is.character(error),grepl(message,error,fixed=TRUE))
}
refused(Restyle(source,DesignParams(typography=list())),"TypographyParams")
refused(Restyle(source,DesignParams(typography=TypographyParams(scale=TRUE))),"scale")
refused(Restyle(source,DesignParams(typography=TypographyParams(body_size=40,scale=2))),"Invalid number")
refused(Restyle(source,DesignParams(spacing=list(gap=42))),"DesignSpacingParams")
refused(Restyle(source,DesignParams(spacing=DesignSpacingParams(header=201))),"Invalid number")
stopifnot(
 "heading_family" %in% names(Discover("TypographyParams")[[1]]),
 "rank_gap" %in% names(Discover("DesignSpacingParams")[[1]])
)
