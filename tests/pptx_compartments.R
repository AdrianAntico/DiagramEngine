library(DiagramEngine)

args <- commandArgs(trailingOnly=TRUE)
target <- if (length(args)) args[[1L]] else tempfile(fileext=".pptx")
card <- NodeContentParams(kind="service", details="Review record", footer="Signed")
document <- Diagram(list(
  Node(1, "Request", NodeParams=NodeParams(x=0, y=0, width=210, height=160), NodeContentParams=card),
  Node("1", "Review", NodeParams=NodeParams(x=240, y=0, width=210, height=160), NodeContentParams=card)
))
Export(document, target)
xml <- paste(readLines(unz(target, "ppt/slides/slide1.xml"), warn=FALSE), collapse="")
matches <- regmatches(xml, gregexpr('<p:cNvPr id="[0-9]+" name="[^"]*"', xml))[[1L]]
names <- sub('^<p:cNvPr id="[0-9]+" name="([^"]*)"$', '\\1', matches)
dividers <- names[startsWith(names, "DE compartment divider ")]
expected <- outer(c("details", "footer"), c("n:1", "s:1"),
                  function(role, identity) paste("DE compartment divider", role, identity))
stopifnot(length(dividers)==4L, setequal(dividers, expected), !anyDuplicated(names))

compact_style <- NodeStyleParams(font_family="Arial", font_size=9, border_width=1)
compact_content <- NodeContentParams(kind="uml-class", details="+ property\n...", footer="+ method\n...")
compact <- function(height) Diagram(list(
  Node("IO", "I/O class", NodeParams=NodeParams(x=0, y=0, width=59, height=height),
       NodeStyleParams=compact_style, NodeContentParams=compact_content)
), id="compact-card-fixture")
compact_path <- tempfile(fileext=".pptx")
small <- compact(74)
Export(small, compact_path)
compact_xml <- paste(readLines(unz(compact_path, "ppt/slides/slide1.xml"), warn=FALSE), collapse="")
stopifnot(identical(Inspect(small), Inspect(compact(74))),
          lengths(regmatches(compact_xml, gregexpr("<a:noAutofit/>", compact_xml, fixed=TRUE)))==3L,
          grepl('sz="675"', compact_xml, fixed=TRUE),
          grepl('<a:spcPts val="945"/>', compact_xml, fixed=TRUE))
refusal <- tryCatch(Export(compact(54), tempfile(fileext=".pptx")), error=conditionMessage)
stopifnot(is.character(refusal), grepl("Technical compartments exceed node height", refusal, fixed=TRUE))

# The same 300px Arial card has room for its three explicit lines. The general
# character estimate allocates an unnecessary wrap for the first line.
schema_card <- function(first_line){
  body <- paste(first_line,"parameters: array","format: string",sep="\n")
  Diagram(list(Node("input","Input schema",
    NodeParams=NodeParams(x=0,y=0,width=300,height=120),
    NodeStyleParams=NodeStyleParams(font_family="Arial",font_size=14),
    NodeContentParams=NodeContentParams(kind="erd-entity",details=body))))
}
schema_path <- tempfile(fileext=".pptx")
schema_source <- schema_card("source: resourceReferenceChoice")
Export(schema_source,schema_path)
schema_xml <- paste(readLines(unz(schema_path,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
stopifnot(lengths(regmatches(schema_xml,gregexpr("<a:noAutofit/>",schema_xml,fixed=TRUE)))==2L,
          grepl('sz="1050"',schema_xml,fixed=TRUE),
          grepl('lIns="76200"',schema_xml,fixed=TRUE),
          grepl("source: resourceReferenceChoice",schema_xml,fixed=TRUE),
          isTRUE(all.equal(Inspect(Open(sub("\\.pptx$",".diagram.json",schema_path))),Inspect(schema_source),tolerance=0)))
wide <- tryCatch(Export(schema_card(strrep("W",34L)),tempfile(fileext=".pptx")),error=conditionMessage)
stopifnot(is.character(wide),grepl("Technical compartments exceed node height",wide,fixed=TRUE))
