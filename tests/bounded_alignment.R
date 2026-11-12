library(DiagramEngine)
root <- commandArgs(TRUE)[[1]]
d <- Open(file.path(root,"alignment.json"))
stopifnot("mode" %in% names(Discover("Align")[[1]]))
refused <- tryCatch({ Align(d,list(1,"read-right"),"left"); FALSE },
                    error=function(err) grepl("outside its group",conditionMessage(err),fixed=TRUE))
stopifnot(refused)
siblings <- Align(d,list(1,"1"),"left")
groups <- Align(d,list("left","right"),"top")
stopifnot(isTRUE(all.equal(siblings,Open(file.path(root,"aligned-siblings.json")),tolerance=0)),
          isTRUE(all.equal(groups,Open(file.path(root,"aligned-groups.json")),tolerance=0)),
          identical(1/groups$edges[[2]]$metadata$zero,-Inf),
          identical(groups$edges[[2]]$metadata$ulp,1.0000000000000002))
Export(d,file.path(root,"candidate-r.html"))
cat("Installed R and Python align the same typed nodes and preserve exact values\n")
