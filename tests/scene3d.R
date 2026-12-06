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

# Nine named suites share the three fixtures. Cache the fresh-session Save by file.
code_suites <- list(
  list("ls1", "ls1"), list("four-bar", "fourbar"), list("single-cylinder", "single"),
  list("generic-ls1", "ls1"), list("generic-fourbar", "fourbar"), list("generic-single", "single"),
  list("smoke-ls1", "ls1"), list("smoke-fourbar", "fourbar"), list("smoke-single", "single"))
code_cache <- new.env(parent = emptyenv())
code_count <- 0L
for (suite in code_suites) {
  label <- suite[[1]]
  name <- suite[[2]]
  fix <- file.path(root, "tests", "fixtures", "scene3d", paste0(name, ".scene3d.json"))
  fixture <- readBin(fix, "raw", file.info(fix)$size)
  scene <- Open(fix)
  for (language in c("python", "r")) {
    for (mode in c("concise", "complete")) {
      key <- paste(name, language, mode, sep = "|")
      got <- code_cache[[key]]
      if (is.null(got)) {
        source <- Code(scene, language, mode)
        out <- file.path(td, paste0(name, "-", language, "-", mode, ".json"))
        quoted <- gsub("\\", "/", out, fixed = TRUE)
        stem <- paste(name, language, mode, sep = "-")
        if (identical(language, "python")) {
          script <- file.path(td, paste0(stem, ".py"))
          cat(source, "Save(scene, r'", quoted, "')\n", file = script, sep = "")
          status <- if (nzchar(py)) system2(py, shQuote(script)) else system2("py", c("-3", shQuote(script)))
        } else {
          script <- file.path(td, paste0(stem, ".R"))
          cat(source, 'Save(scene, "', quoted, '")\n', file = script, sep = "")
          status <- system2(rscript_bin, c("--vanilla", shQuote(script)))
        }
        if (!identical(as.integer(status), 0L)) stop(paste("generated", language, mode, "failed for", name), call. = FALSE)
        got <- readBin(out, "raw", file.info(out)$size)
        code_cache[[key]] <- got
      }
      if (!identical(got, fixture)) stop(paste(label, language, mode, "Code round-trip is not the fixture"), call. = FALSE)
      code_count <- code_count + 1L
    }
  }
}
if (!identical(code_count, 36L)) stop(paste("scene3d Code round-trip count", code_count), call. = FALSE)
cat("PASS scene3d Code round-trip", code_count, "\n")

fourbar <- file.path(root, "tests", "fixtures", "scene3d", "fourbar.scene3d.json")
scene <- Open(fourbar)
scene$meta$not_a_field <- "x"
unknown <- tryCatch(Code(scene, "r", "concise"), error = function(e) conditionMessage(e))
scene <- Open(fourbar)
scene[["$schema"]] <- "scene3d.schema.json"
schema_msg <- tryCatch(Code(scene, "r", "concise"), error = function(e) conditionMessage(e))
scene <- Open(fourbar)
scene$meta["subtitle"] <- list(NULL)
blank <- tryCatch(Code(scene, "r", "concise"), error = function(e) conditionMessage(e))
refusal <- 0L
for (item in list(
  list(unknown, 'Code cannot express scene3d field "/meta/not_a_field"'),
  list(schema_msg, 'Code cannot express scene3d field "/$schema"'),
  list(blank, 'Code cannot express scene3d field "/meta/subtitle"'))) {
  if (!grepl(item[[2]], item[[1]], fixed = TRUE)) stop(item[[1]], call. = FALSE)
  refusal <- refusal + 1L
}
if (!identical(refusal, 3L)) stop(paste("scene3d Code refusal count", refusal), call. = FALSE)
cat("PASS scene3d Code refusal", refusal, "\n")

export_count <- 0L
for (name in c("fourbar", "single", "ls1")) {
  scene <- Open(file.path(root, "tests", "fixtures", "scene3d", paste0(name, ".scene3d.json")))
  for (fmt in c("svg", "pdf", "pptx")) {
    first <- file.path(td, paste0(name, "-a.", fmt))
    second <- file.path(td, paste0(name, "-b.", fmt))
    Export(scene, first, fmt)
    Export(scene, second, fmt)
    left <- readBin(first, "raw", file.info(first)$size)
    right <- readBin(second, "raw", file.info(second)$size)
    if (!identical(left, right)) stop(paste(name, fmt, "export is not deterministic"), call. = FALSE)
    magic <- if (fmt == "svg") charToRaw("<?xml") else if (fmt == "pdf") charToRaw("%PDF-") else charToRaw("PK")
    if (!identical(left[seq_along(magic)], magic)) stop(paste(name, fmt, "export has the wrong signature"), call. = FALSE)
    export_count <- export_count + 1L
  }
}
if (!identical(export_count, 9L)) stop(paste("scene3d sheet export count", export_count), call. = FALSE)
cat("PASS scene3d sheet export", export_count, "\n")
scene <- Scene3D(
  Scene3DMetaParams("bare", "Bare", "mm"),
  list(steel = Scene3DMaterialParams("#9da3ab")),
  list(Scene3DAssembly("root", "Bare")),
  list(Scene3DPart("bar", "Bar", "root", "steel", list(Scene3DCylinder(4, 0, 10)))),
  list(home = Scene3DCamera(35, 20)))
refused <- tempfile(fileext = ".svg")
sheet_refusal <- tryCatch(Export(scene, refused, "svg"), error = function(e) conditionMessage(e))
if (!grepl("this scene has no views2d", sheet_refusal, fixed = TRUE)) stop(sheet_refusal, call. = FALSE)
if (file.exists(refused)) stop("sheet export wrote a file for a scene with no views2d", call. = FALSE)
cat("PASS scene3d sheet refusal 1\n")
cat("scene3d R checks passed\n")
