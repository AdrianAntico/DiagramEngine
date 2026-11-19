library(DiagramEngine)

args <- commandArgs(trailingOnly=TRUE)
stopifnot(length(args)==2L)
source <- args[[1]]
output <- args[[2]]
dir.create(output,recursive=TRUE,showWarnings=FALSE)

systems <- list(
 editorial=DesignParams(
  typography=TypographyParams(body_size=16,scale=1.24,font_family="Arial",
                               heading_family="Georgia",annotation_family="Arial"),
  spacing=DesignSpacingParams(gap=34,rank_gap=68,padding=24,header=50)
 ),
 instrument=DesignParams(
  typography=TypographyParams(body_size=16,scale=1.18,font_family="Segoe UI",
                               heading_family="Segoe UI",annotation_family="Consolas"),
  spacing=DesignSpacingParams(gap=24,rank_gap=52,padding=22,header=44)
 )
)

for(name in names(systems)) {
 before <- Open(file.path(source,paste0(name,"-before.diagram.json")))
 after <- Restyle(before,systems[[name]],preserve_nodes=list(1L))
 Save(after,file.path(output,paste0(name,".diagram.json")))
 Export(after,file.path(output,paste0(name,".html")),mode="reader")
 Export(after,file.path(output,paste0(name,".pptx")))
}
