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
  if (nzchar(py)) status <- system2(py, c(shQuote(script_path), shQuote(dest), "--compile"))
  else status <- system2("py", c("-3", shQuote(script_path), shQuote(dest), "--compile"))
  if (!identical(as.integer(status), 0L)) stop(paste("Python example failed:", script_path), call. = FALSE)
}
run_r <- function(script_path, dest) {
  status <- system2(rscript_bin, c("--vanilla", shQuote(script_path), shQuote(dest), "--compile"))
  if (!identical(as.integer(status), 0L)) stop(paste("R example failed:", script_path), call. = FALSE)
}

for (name in c("fourbar", "single", "ls1")) {
  py_out <- file.path(td, paste0(name, "-py.scene3d.json"))
  r_out <- file.path(td, paste0(name, "-r.scene3d.json"))
  fix <- file.path(root, "tests", "fixtures", "scene3d", paste0(name, ".scene3d.json"))
  run_py(file.path(root, "examples", paste0("scene3d-", name, ".py")), py_out)
  run_r(file.path(root, "examples", paste0("scene3d-", name, ".R")), r_out)
  html <- function(path) sub("[.]scene3d[.]json$", ".html", path)
  if (!same_bytes(html(py_out), html(r_out)))
    stop(paste(name, "compiled R and Python HTML differ"), call. = FALSE)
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

# Nine named suites share the three fixtures. The coverage scene adds the four
# constructor arguments those fixtures omit. Both hosts count the same 40
# round-trips: nine suites and the coverage scene, in R and Python, concise
# and complete. Cache the fresh-session Save by file.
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
coverage_scene <- function() {
  paint <- list(
    material = "steel",
    transform = Scene3DTransformParams(translate = c(1, 0, 0), rotate_deg = c(0, 90, 0), scale = c(1, 2, 1)),
    glow = "power", segments = 12)
  geometry <- list(
    Scene3DBox(c(0, 0, 0), c(1, 1, 1), material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DCylinder(2, 0, 10, center = c(0, 0), caps = TRUE, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DTube(1, 2, 0, 5, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DRoundedBox(c(4, 4, 4), 0.5, center = c(0, 0, 0), material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DTorus(8, 1, z = 2, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DExtrude(list(c(0, 0), c(1, 0), c(0, 1)), 0, 2, smooth_deg = 30, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DHullExtrude(list(c(0, 0, 1), c(0, 4, 1)), 0, 2, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DLathe(list(c(1, 0), c(2, 3), c(1, 6)), material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DCrankThrow(0, 20, 5, 10, 4, 12, 18, 0, counterweight_span_deg = 90, material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments),
    Scene3DMesh("parts/carb.glb", "glb", c(0, 0, 0), c(10, 10, 10), material = paint$material, transform = paint$transform, glow = paint$glow, segments = paint$segments))
  elements <- list(
    Scene3DPolygon(list(c(0, 0), c(1, 0), c(0, 1)), node = "n1", follow = "box", style = "hatchA"),
    Scene3DPath(list(list(c(0, 0), c(2, 0), c(1, 1)), list(c(3, 3), c(4, 3), c(3, 4))), style = "outline"),
    Scene3DCircle(c(5, 5), 1, style = "thin"),
    Scene3DLine(from_ = c(0, 0), to = c(1, 1), style = "center"),
    Scene3DPolyline(list(c(0, 0), c(1, 2)), style = "bold"),
    Scene3DGroup(list(Scene3DCircle(c(0, 0), 0.5)), style = "fill"),
    Scene3DDimension(from_ = c(0, 0), to = c(10, 0), text = "10", text_at = c(5, 1), text_rotate_deg = 15, style = "solid"),
    Scene3DArcDimension(c(0, 0), 4, 0, 90, "90", text_at = c(1, 1), style = "moving"),
    Scene3DText(c(2, 2), "angle", size = 3, anchor = "middle", weight = 700, rotate_deg = 10, bind = "angle", style = "fluid"))
  Scene3D(
    Scene3DMetaParams("coverage", "Coverage", "cm", subtitle = "all fields", theme = "light", description = "every constructor", xray = FALSE),
    list(steel = Scene3DMaterialParams("#9da3ab", 0.3, 40, 0.5), "cast-iron" = Scene3DMaterialParams("#555555")),
    list(Scene3DAssembly("root", "Root"), Scene3DAssembly("sub", "Sub", "root", TRUE)),
    list(
      Scene3DPart("box", "Box", "sub", "steel", geometry, kind = "sample", description = "covers fields",
        specs = list(Scene3DSpec("Bore", 68, "mm", "measured"), Scene3DSpec("Note", "cast")),
        explode = c(1, 0, 0), explode_label = "Box",
        drill_down = list(
          Scene3DDrillSection("front", "Section", "cut"),
          Scene3DDrillExploded("sub", "home", "Exploded", "spread"),
          Scene3DDrillFocus("home", "Focus", "close")),
        ghost = TRUE),
      Scene3DPart("rod", "Rod", "sub", "steel", list(Scene3DCylinder(1, 0, 4))),
      Scene3DPart("piston", "Piston", "sub", "steel", list(Scene3DCylinder(2, 0, 3))),
      Scene3DPart("crank", "Crank", "sub", "steel", list(Scene3DBox(c(0, 0, 0), c(1, 1, 1)))),
      Scene3DPart("coupler", "Coupler", "sub", "steel", list(Scene3DBox(c(0, 0, 0), c(1, 1, 1)))),
      Scene3DPart("rocker", "Rocker", "sub", "cast-iron", list(Scene3DBox(c(0, 0, 0), c(1, 1, 1))))),
    list(
      home = Scene3DCamera(az_deg = 10, el_deg = 20, fit = "all", zoom = 1.5, target = c(0, 1, 2), distance = 300),
      asm = Scene3DCamera(fit = Scene3DFitAssembly("sub")),
      picked = Scene3DCamera(fit = Scene3DFitParts(c("box", "rod")))),
    kinematics = Scene3DKinematics(
      list(
        Scene3DRevolute("spin", "box", origin = c(0, 0), ratio = 2, phase_deg = 15, direction = "cw"),
        Scene3DSliderCrank("slide", "spin", "rod", "piston", 20, 80, 345, 0, z = 5, cylinder = 1),
        Scene3DFourBar("link", list(c(0, 0), c(200, 0)), 60, 180, 140, "crank", "coupler", "rocker", phase_deg = 15, direction = "ccw", branch = -1, z = 3)),
      rpm = 60, rate = 0.5, cycle_deg = 720, playing = FALSE, rpm_range = c(10, 100),
      firing = Scene3DFiring(1, TRUE)),
    views2d = list(Scene3DView2D("front", "Front", c(0, 0, 100, 80), elements, subtitle = "sheet", camera = "home",
      callouts = list(Scene3DCallout("note", c(0, 0), c(5, 5), side = "left", nodes = "n1", sub = "sub")),
      title_block = c("A", "B"))),
    counterpart_map = Scene3DCounterpartMap(list(Scene3DCounterpart("box", "front", "n1", role = "section", note = "note"))),
    floor = Scene3DFloor(0, 10, TRUE))
}
scene <- coverage_scene()
oracle_path <- file.path(td, "coverage.scene3d.json")
Save(scene, oracle_path)
oracle <- readBin(oracle_path, "raw", file.info(oracle_path)$size)
for (language in c("python", "r")) {
  for (mode in c("concise", "complete")) {
    source <- Code(scene, language, mode)
    out <- file.path(td, paste0("coverage-", language, "-", mode, ".json"))
    quoted <- gsub("\\", "/", out, fixed = TRUE)
    stem <- paste("coverage", language, mode, sep = "-")
    if (identical(language, "python")) {
      script <- file.path(td, paste0(stem, ".py"))
      cat(source, "Save(scene, r'", quoted, "')\n", file = script, sep = "")
      status <- if (nzchar(py)) system2(py, shQuote(script)) else system2("py", c("-3", shQuote(script)))
    } else {
      script <- file.path(td, paste0(stem, ".R"))
      cat(source, 'Save(scene, "', quoted, '")\n', file = script, sep = "")
      status <- system2(rscript_bin, c("--vanilla", shQuote(script)))
    }
    if (!identical(as.integer(status), 0L)) stop(paste("generated", language, mode, "failed for coverage"), call. = FALSE)
    got <- readBin(out, "raw", file.info(out)$size)
    if (!identical(got, oracle)) stop(paste("coverage", language, mode, "Code round-trip is not the original Save"), call. = FALSE)
    code_count <- code_count + 1L
  }
}
if (!identical(code_count, 40L)) stop(paste("scene3d Code round-trip count", code_count), call. = FALSE)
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

mesh_dir <- file.path(root, "tests", "fixtures", "scene3d", "meshes")
cube_path <- gsub("\\\\", "/", file.path(mesh_dir, "cube-mm.step"), fixed = FALSE)
box_path <- gsub("\\\\", "/", file.path(mesh_dir, "Box.glb"))
gltf_path <- gsub("\\\\", "/", file.path(mesh_dir, "Box.gltf"))
bin_path <- gsub("\\\\", "/", file.path(mesh_dir, "Box0.bin"))
imported <- ImportScene3DMesh(cube_path)
if (!identical(as.numeric(imported$triangles), 12)) stop(paste("step triangles", imported$triangles), call. = FALSE)
if (!identical(imported$source_unit, "mm") || !identical(imported$unit_basis, "declared")) stop("step units", call. = FALSE)
if (length(imported$unsupported)) stop("step listed unsupported features", call. = FALSE)
if (!isTRUE(all.equal(as.numeric(unlist(imported$mesh$bounds$min)), c(0, 0, 0), tolerance = 0))) stop("step min", call. = FALSE)
if (!isTRUE(all.equal(as.numeric(unlist(imported$mesh$bounds$max)), c(10, 10, 10), tolerance = 0))) stop("step max", call. = FALSE)
loaded <- Scene3D(
  Scene3DMetaParams("cube", "Cube", "mm"),
  list(steel = Scene3DMaterialParams("#9da3ab")),
  list(Scene3DAssembly("root", "Cube")),
  list(Scene3DPart("block", "Block", "root", "steel", list(imported$mesh))),
  list(home = Scene3DCamera(35, 20)))
checked <- ValidateScene3D(loaded)
if (!isTRUE(checked$ok)) stop("loaded step scene is invalid", call. = FALSE)
if (length(checked$warnings) && any(vapply(checked$warnings, function(item) identical(item$code, "W_MESH_PLACEHOLDER"), logical(1)))) stop("loaded mesh warned W_MESH_PLACEHOLDER", call. = FALSE)
if (!grepl("Scene3DMeshGeometry", Code(loaded, "r", "concise"), fixed = TRUE)) stop("Code omitted Scene3DMeshGeometry", call. = FALSE)
first_save <- file.path(td, "cube-r.scene3d.json")
second_save <- file.path(td, "cube-r2.scene3d.json")
Save(loaded, first_save)
Save(loaded, second_save)
if (!same_bytes(first_save, second_save)) stop("R Save of a loaded mesh is not deterministic", call. = FALSE)
glb <- ImportScene3DMesh(box_path)
if (!identical(as.numeric(glb$triangles), 12) || !identical(glb$source_unit, "m") || !identical(glb$unit_basis, "gltf convention")) stop("glb import", call. = FALSE)
if (!identical(unlist(glb$unsupported), "materials")) stop(paste(glb$unsupported, collapse = ","), call. = FALSE)
first <- as.numeric(unlist(glb$mesh$geometry$positions))[1:3]
if (!isTRUE(all.equal(first, c(-0.5, 0.5, 0.5), tolerance = 0))) stop(paste("glb first", paste(first, collapse = ",")), call. = FALSE)
buffers <- list()
buffers[["Box0.bin"]] <- bin_path
external <- ImportScene3DMesh(gltf_path, buffers = buffers)
ext_first <- as.numeric(unlist(external$mesh$geometry$positions))[1:3]
if (!identical(as.numeric(external$triangles), 12) || !isTRUE(all.equal(ext_first, c(-0.5, 0.5, 0.5), tolerance = 0))) stop("gltf import", call. = FALSE)
cat("PASS scene3d mesh import 12\n")
cat("scene3d R checks passed\n")
