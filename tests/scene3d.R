# Scene3D regression driver for tools/run_r_regressions.py.
# Compares example R and Python Save bytes to the committed fixtures.
# docs/SCENE3D.md snippets are executed by a later test; a missing doc is not a failure.
args <- commandArgs(trailingOnly = FALSE)
script <- sub("^--file=", "", args[grep("^--file=", args)])
root <- normalizePath(file.path(dirname(script), ".."))
suppressPackageStartupMessages(library(DiagramEngine))

doc <- file.path(root, "docs", "SCENE3D.md")
if (!file.exists(doc)) cat("NOTE docs/SCENE3D.md is not present; snippet execution is left to a later test\n")

td <- tempfile("scene3d-r-")
dir.create(td)
on.exit(unlink(td, recursive = TRUE), add = TRUE)

same_bytes <- function(a, b) {
  identical(readBin(a, "raw", file.info(a)$size), readBin(b, "raw", file.info(b)$size))
}
py <- Sys.getenv("DIAGRAMENGINE_PYTHON", "")
rscript_bin <- Sys.getenv("DIAGRAMENGINE_RSCRIPT", "")
if (!nzchar(rscript_bin)) {
  rscript_bin <- file.path(R.home("bin"), "Rscript.exe")
  if (!file.exists(rscript_bin)) rscript_bin <- file.path(R.home("bin"), "Rscript")
}
run_py <- function(script_path, dest) {
  if (nzchar(py)) status <- system2(py, c(shQuote(script_path), shQuote(dest)))
  else status <- system2("py", c("-3", shQuote(script_path), shQuote(dest)))
  if (!identical(as.integer(status), 0L)) stop(paste("Python example failed:", script_path), call. = FALSE)
}
run_r <- function(script_path, dest) {
  status <- system2(rscript_bin, c("--vanilla", shQuote(script_path), shQuote(dest)))
  if (!identical(as.integer(status), 0L)) stop(paste("R example failed:", script_path), call. = FALSE)
}

for (name in c("fourbar", "single", "ls1")) {
  py_out <- file.path(td, paste0(name, "-py.scene3d.json"))
  r_out <- file.path(td, paste0(name, "-r.scene3d.json"))
  fix <- file.path(root, "tests", "fixtures", "scene3d", paste0(name, ".scene3d.json"))
  run_py(file.path(root, "examples", paste0("scene3d-", name, ".py")), py_out)
  run_r(file.path(root, "examples", paste0("scene3d-", name, ".R")), r_out)
  if (!same_bytes(py_out, r_out) || !same_bytes(py_out, fix))
    stop(paste(name, "R and Python Save are not byte-identical to the fixture"), call. = FALSE)
  cat("PASS", name, "R and Python Save match the fixture\n")
}

scene <- Open(file.path(root, "tests", "fixtures", "scene3d", "fourbar.scene3d.json"))
round <- file.path(td, "round.scene3d.json")
Save(scene, round)
if (!identical(scene, Open(round))) stop("Open(Save(x)) is not structurally identical", call. = FALSE)
cat("PASS Open(Save(x)) structural equality\n")

refused <- tryCatch({ Open(list(format = "de3d.scene3d", version = 1)); FALSE }, error = function(e) TRUE)
if (!isTRUE(refused)) stop("Open accepted the M2 envelope", call. = FALSE)
bad <- file.path(td, "m2-envelope.json")
writeLines('{"format":"de3d.scene3d","version":1}', bad, useBytes = TRUE)
refused_file <- tryCatch({ Open(bad); FALSE }, error = function(e) TRUE)
if (!isTRUE(refused_file)) stop("Open accepted an M2 envelope file", call. = FALSE)
cat("PASS M2 envelope de3d.scene3d is refused\n")

box_error <- tryCatch({ Scene3DBox(c(0, 0, 0), c(1, 1, 1), transform = "no"); "" }, error = function(e) conditionMessage(e))
if (!grepl("transform must be Scene3DTransformParams", box_error, fixed = TRUE)) stop(box_error, call. = FALSE)
meta_error <- tryCatch({ Scene3D("no", list(), list(), list(), list()); "" }, error = function(e) conditionMessage(e))
if (!grepl("meta must be Scene3DMetaParams", meta_error, fixed = TRUE)) stop(meta_error, call. = FALSE)
part_error <- tryCatch({ Scene3DPart("p", "P", "parent", "mat", list(1)); "" }, error = function(e) conditionMessage(e))
if (!grepl("geometry must be a Scene3D primitive", part_error, fixed = TRUE)) stop(part_error, call. = FALSE)
cat("PASS constructor type errors\n")

validated <- ValidateScene3D(setNames(list(), character()))
if (isTRUE(validated$ok)) stop("empty scene validated", call. = FALSE)
code <- validated$errors[[1]]$code
if (!is.character(code) || length(code) != 1L || !nzchar(code)) stop("ValidateScene3D error code missing", call. = FALSE)
cat("PASS ValidateScene3D empty object ok=false code=", code, "\n", sep = "")

invalid <- Open(file.path(root, "tests", "fixtures", "scene3d", "single.scene3d.json"))
invalid$parts[[1]]$label <- NULL
out <- file.path(td, "invalid.html")
raised <- tryCatch({ Export(invalid, out); FALSE }, error = function(e) TRUE)
if (!isTRUE(raised) || file.exists(out)) stop("invalid Export did not refuse without writing", call. = FALSE)
cat("PASS Export of an invalid scene raises and writes nothing\n")
cat("scene3d R checks passed\n")
