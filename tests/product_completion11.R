library(DiagramEngine)
e <- commandArgs(TRUE)[[1]]
names <- c("approval","pipeline","experiment","incident","onboarding","organization","eligibility",
           "service","cloud","release","dependencies","handoff")
for (name in names) {
 d <- Template(name)
 py <- Open(file.path(e,"gallery",paste0(name,".json")))
 stopifnot(isTRUE(all.equal(d,py,tolerance=0)))
 Save(d,file.path(e,"gallery",paste0(name,"-r.json")))
 Export(d,file.path(e,"gallery",paste0(name,"-r.pptx")))
}
before <- Open(file.path(e,"transfer-before.json"))
after <- MoveStep(before,"review","flow-3")
stopifnot(isTRUE(all.equal(after,Open(file.path(e,"transfer-after.json")),tolerance=0)),
          identical(1/after$nodes[[4]]$metadata$zero,-Inf))
Export(before,file.path(e,"transfer-r.html"))
Export(after,file.path(e,"transfer-r.pptx"))
cat("12 R/Python template values and typed lane transfer agree exactly\n")
