.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"),.libPaths()));library(DiagramEngine)
e <- Sys.getenv("DIAGRAMENGINE_EVIDENCE");long <- paste(rep(intToUtf8(0x03bb),5000),collapse="")
d <- Diagram(list(Node("unicode","Unicode serialization")),id="long-unicode",metadata=list(long=long,ulp=1.0000000000000002,tiny=0.0000000000000002,quantity="12345678901234567890.123456789"))
path <- file.path(e,"long-unicode.json");Save(d,path);back <- Open(path)
stopifnot(isTRUE(all.equal(d,back,tolerance=0,check.attributes=FALSE)),back$metadata$long==long,back$metadata$ulp==1.0000000000000002,back$metadata$tiny==0.0000000000000002)
arranged <- Arrange(d,LayoutParams=LayoutParams(algorithm="elk-layered"));stopifnot(isTRUE(all.equal(arranged$metadata,d$metadata,tolerance=0)))
for(format in c("mermaid","dot","drawio")){path <- file.path(e,paste0("long-unicode.",format));Export(d,path,format=format);stopifnot(isTRUE(all.equal(Import(path),d,tolerance=0,check.attributes=FALSE)))}
cat("Long Unicode native/kernel/interchange serialization and exact binary64 preservation PASS\n")
