# Write to the current directory or specify an output JSON path.
args <- commandArgs(trailingOnly = TRUE)
paths <- args[args != "--compile"]
dest <- if (length(paths)) paths[[1]] else "single.scene3d.json"
if (length(paths) > 1L || !grepl("[.]json$", dest, ignore.case = TRUE)) stop("Supply one JSON output path, for example engine.scene3d.json")
library(DiagramEngine)

up <- Scene3DTransformParams(rotate_deg = c(-90, 0, 0))
parts <- list(
  Scene3DPart("barrel", "Cylinder barrel", "engine", "alu", c(list(Scene3DTube(34, 42, 40, 190, transform = up)), lapply(c(70, 95, 120, 145, 170), function(z) Scene3DTorus(46, 3, z = z, transform = up))),
       kind = "air-cooled barrel", ghost = TRUE, specs = list(Scene3DSpec("Bore", 68, "mm")), drill_down = list(Scene3DDrillSection("sec"), Scene3DDrillFocus())),
  Scene3DPart("head", "Cylinder head", "engine", "alu", list(Scene3DExtrude(list(c(-50, 190), c(50, 190), c(50, 230), c(30, 250), c(-30, 250), c(-50, 230)), -50, 50)),
       kind = "cylinder head", ghost = TRUE, drill_down = list(Scene3DDrillSection("sec"))),
  Scene3DPart("carb", "Carburettor (imported mesh)", "engine", "alu", list(Scene3DMesh("parts/carb.glb", "glb", c(55, 200, -20), c(120, 240, 20))),
       kind = "placeholder for an imported glTF", drill_down = list(Scene3DDrillFocus())),
  Scene3DPart("crankshaft", "Crankshaft", "rotating", "steel",
       list(Scene3DCylinder(14, -45, -18), Scene3DCylinder(14, 18, 45), Scene3DCrankThrow(0, 30, 11, 24, 8, 18, 44, 0, counterweight_span_deg = 140)),
       kind = "single-throw crank", explode_label = "Crankshaft", drill_down = list(Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera = "exploded"))),
  Scene3DPart("flywheel", "Flywheel", "rotating", "iron", list(Scene3DCylinder(80, -62, -50, segments = 64), Scene3DCylinder(16, -50, -45)), kind = "flywheel",
       explode = c(0, 0, -60), explode_label = "Flywheel", drill_down = list(Scene3DDrillExploded("rotating", camera = "exploded"))),
  Scene3DPart("rod", "Connecting rod", "rotating", "steel", list(Scene3DHullExtrude(list(c(0, 0, 19), c(0, 110, 11)), -6, 6)), kind = "connecting rod",
       explode = c(0, 60, 0), explode_label = "Rod", drill_down = list(Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera = "exploded"))),
  Scene3DPart("piston", "Piston", "rotating", "alu2", list(Scene3DLathe(rbind(c(0, -18), c(33.6, -18), c(33.6, 24), c(30, 28), c(0, 28)), transform = up, glow = "power"), Scene3DCylinder(7, -24, 24, segments = 20, material = "steel")),
       kind = "piston", explode = c(0, 130, 0), explode_label = "Piston", drill_down = list(Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera = "exploded"))))
els <- list(
  Scene3DGroup(list(Scene3DPolygon(list(c(-42, 40), c(-34, 40), c(-34, 190), c(-42, 190)), style = "hatchA"), Scene3DPolygon(list(c(34, 40), c(42, 40), c(42, 190), c(34, 190)), style = "hatchA")), node = "n_barrel"),
  Scene3DPath(list(list(c(-50, 190), c(50, 190), c(50, 230), c(30, 250), c(-30, 250), c(-50, 230)), list(c(-30, 196), c(30, 196), c(24, 212), c(-24, 212))), node = "n_head", style = "hatchA"),
  Scene3DGroup(list(Scene3DPolyline(list(c(0, 0), c(0, 30)), style = "bold"), Scene3DCircle(c(0, 30), 11, style = "moving"), Scene3DCircle(c(0, 0), 14, style = "hidden")), node = "n_crank", follow = "crankshaft"),
  Scene3DPath(list(list(c(-14, 0), c(14, 0), c(9, 110), c(-9, 110)), list(c(-6, 110), c(6, 110), c(6, 104), c(-6, 104))), node = "n_rod", follow = "rod", style = "moving"),
  Scene3DGroup(list(Scene3DPolygon(list(c(-33.6, -18), c(33.6, -18), c(33.6, 24), c(30, 28), c(-30, 28), c(-33.6, 24)), style = "moving"), Scene3DCircle(c(0, 0), 7, style = "fill")), node = "n_piston", follow = "piston"),
  Scene3DLine(c(0, -60), c(0, 270), style = "center"),
  Scene3DArcDimension(c(0, 0), 60, -30, 30, "θ", text_at = c(0, 68)),
  Scene3DDimension(c(75, 110), c(75, 170), "stroke 60", text_at = c(80, 140), text_rotate_deg = -90),
  Scene3DText(c(-120, -70), "θ = {angle}", bind = "angle", anchor = "start"))
view <- Scene3DView2D("sec", "SECTION", c(-140, -90, 300, 360), els, subtitle = "Single-cylinder four-stroke, front section", camera = "front",
               callouts = list(Scene3DCallout("Piston", c(-20, 150), c(-110, 210), "left", "n_piston"), Scene3DCallout("Crankshaft", c(10, -10), c(110, -40), "right", "n_crank", "throw 30")),
               title_block = c("SINGLE-CYLINDER · SECTION", "Bore 68 · stroke 60 · rod 110"))
scene <- Scene3D(
  meta = Scene3DMetaParams(id = "single_cylinder", title = "Single-cylinder four-stroke", units = "mm", subtitle = "DiagramEngine 3D · R/Python constructor parity example"),
  materials = list(alu = Scene3DMaterialParams(color = "#9aa0a8", metal = 0.5, gloss = 30, spec = 0.3), alu2 = Scene3DMaterialParams(color = "#b8b9b6", metal = 0.6, gloss = 40, spec = 0.45), steel = Scene3DMaterialParams(color = "#9da3ab", metal = 0.9, gloss = 80, spec = 0.9), iron = Scene3DMaterialParams(color = "#5e6369", metal = 0.6, gloss = 30, spec = 0.4)),
  assemblies = list(Scene3DAssembly("single", "Single-cylinder engine"), Scene3DAssembly("engine", "Engine", "single"), Scene3DAssembly("rotating", "Rotating parts", "single", expanded = TRUE)),
  parts = parts,
  cameras = list(home = Scene3DCamera(35, 18), front = Scene3DCamera(0, 0, fit = Scene3DFitParts(c("barrel", "head", "crankshaft", "flywheel"))), exploded = Scene3DCamera(50, 15, fit = Scene3DFitAssembly("rotating"))),
  kinematics = Scene3DKinematics(list(Scene3DRevolute("crank", c("crankshaft", "flywheel"), origin = c(0, 0), direction = "cw"),
                               Scene3DSliderCrank("cyl_1", "crank", "rod", "piston", 30, 110, 0, 0, z = 0, cylinder = 1)),
                          rpm = 900, rate = 0.05, cycle_deg = 720, playing = TRUE, firing = Scene3DFiring(1, glow = TRUE)),
  views2d = list(view),
  counterpart_map = Scene3DCounterpartMap(list(Scene3DCounterpart("barrel", "sec", "n_barrel", "section"), Scene3DCounterpart("head", "sec", "n_head", "section"),
                                       Scene3DCounterpart("crankshaft", "sec", "n_crank", "section", note = "web drawn as a line"), Scene3DCounterpart("rod", "sec", "n_rod"),
                                       Scene3DCounterpart("piston", "sec", "n_piston"))),
  floor = Scene3DFloor(grid = 20))
dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
Save(scene, dest)
if ("--compile" %in% args) Export(scene, sub("([.]scene3d)?[.]json$", ".html", dest, ignore.case = TRUE))
