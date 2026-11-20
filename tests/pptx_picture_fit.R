library(DiagramEngine)
args <- commandArgs(trailingOnly=TRUE)
target <- if(length(args))args[[1]] else tempfile(fileext=".pptx")
fixtures <- if(length(args)>1L)args[[2]] else file.path("tests","fixtures","picture-fit")
files <- c("landscape.png","landscape.png","portrait.jpg","portrait.jpg")
fits <- rep(c("contain","cover"),2L)
nodes <- lapply(seq_along(files),function(i) {
  path <- file.path(fixtures,files[i])
  mime <- if(endsWith(path,".png"))"png" else "jpeg"
  src <- paste0("data:image/",mime,";base64,",jsonlite::base64_enc(readBin(path,"raw",file.size(path))))
  Node(paste(mime,fits[i],sep="-"), NodeParams=NodeParams(x=(i-1)*150,y=0,width=120,height=120,shape="image"),
       ImageParams=ImageParams(src=gsub("[[:space:]]","",src),fit=fits[i],
                               alt=paste0(mime," calibration disc, ",fits[i])))
})
d <- Diagram(nodes,list(Edge("calibration","png-contain","png-cover")),id="picture-fit",title="Instrument symbols")
Export(d,target)
xml <- paste(readLines(unz(target,"ppt/slides/slide1.xml"),warn=FALSE),collapse="")
stopifnot(grepl('<a:srcRect l="25000" r="25000"/>',xml,fixed=TRUE),
          grepl('<a:srcRect t="25000" b="25000"/>',xml,fixed=TRUE),
          grepl('<a:ext cx="1143000" cy="571500"/>',xml,fixed=TRUE),
          grepl('<a:ext cx="571500" cy="1143000"/>',xml,fixed=TRUE))
d$nodes[[1]]$ImageParams$src <- "data:image/png;base64,YmFk"
invalid <- tempfile(fileext=".pptx")
error <- tryCatch({Export(d,invalid);NULL},error=identity)
stopifnot(inherits(error,"error"),grepl("pixel dimensions",conditionMessage(error)),!file.exists(invalid))
