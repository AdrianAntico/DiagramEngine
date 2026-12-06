library(DiagramEngine)
args <- commandArgs(TRUE)
measure <- function(expr) {
 start <- as.numeric(Sys.time())
 force(expr)
 1000*(as.numeric(Sys.time())-start)
}
assets <- measure(parts <- AssetParts())
d <- Open("dense.json")
stage <- list()
stage$assets <- assets
stage$open <- measure(checked <- Open(d))
stage$encode <- measure(wire <- if ("tabulate" %in% names(formals(DiagramEngine:::.de_json))) DiagramEngine:::.de_json(checked,tabulate=TRUE) else DiagramEngine:::.de_json(checked))
stage$render_first <- measure(a <- Render(d,assets=FALSE,mode="reader"))
stage$render_repeat <- measure(b <- Render(d,assets=FALSE,mode="reader"))
stopifnot(identical(a,b),identical(wire, DiagramEngine:::.de_json(checked)))
stage$style_sha <- digest::digest(charToRaw(parts$style),algo="sha256",serialize=FALSE)
stage$script_sha <- digest::digest(charToRaw(parts$script),algo="sha256",serialize=FALSE)
cat(jsonlite::toJSON(stage,auto_unbox=TRUE,digits=10),"\n")
