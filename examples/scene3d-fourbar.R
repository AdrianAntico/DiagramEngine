# Write to the current directory or specify an output JSON path.
args <- commandArgs(trailingOnly = TRUE)
paths <- args[args != "--compile"]
dest <- if (length(paths)) paths[[1]] else "fourbar.scene3d.json"
if (length(paths) > 1L || !grepl("[.]json$", dest, ignore.case = TRUE)) stop("Supply one JSON output path, for example engine.scene3d.json")
library(DiagramEngine)

ss <- list(Scene3DDrillSection("schematic"))
link_drill <- list(Scene3DDrillSection("schematic"), Scene3DDrillExploded("linkage", camera = "exploded"), Scene3DDrillFocus())
parts <- list(
  Scene3DPart("base", "Base plate", "frame", "frame",
       list(Scene3DRoundedBox(c(300, 60, 10), 12, center = c(100, -40, -27)), Scene3DBox(c(-15, -40, -22), c(15, 0, -14)), Scene3DBox(c(185, -40, -22), c(215, 0, -14))),
       kind = "ground link (fixed)", description = "Fixed link. Carries pivot A (crank) and pivot B (rocker), 200 mm apart.",
       specs = list(Scene3DSpec("Ground length A-B", 200, "mm")), drill_down = list(Scene3DDrillSection("schematic"), Scene3DDrillFocus())),
  Scene3DPart("pivot_a", "Pivot A (crank bearing)", "frame", "pin", list(Scene3DCylinder(7, -22, 4, segments = 24), Scene3DCylinder(16, -24, -12, segments = 32)),
       kind = "revolute pair, fixed", drill_down = ss),
  Scene3DPart("pivot_b", "Pivot B (rocker bearing)", "frame", "pin", list(Scene3DCylinder(7, -22, 4, segments = 24, center = c(200, 0)), Scene3DCylinder(16, -24, -12, segments = 32, center = c(200, 0))),
       kind = "revolute pair, fixed", drill_down = ss),
  Scene3DPart("crank", "Crank", "moving_links", "crank", list(Scene3DHullExtrude(list(c(0, 0, 13), c(0, 60, 11)), -12, -4), Scene3DCylinder(6, -4, 9, center = c(0, 60), segments = 20, material = "pin")),
       kind = "input link (full rotation)", description = "Shortest link. Grashof: 60 + 200 <= 180 + 140, so it can turn a full revolution.",
       specs = list(Scene3DSpec("Length", 60, "mm"), Scene3DSpec("Motion", "full rotation")), explode = c(0, 0, 40), explode_label = "Crank", drill_down = link_drill),
  Scene3DPart("coupler", "Coupler", "moving_links", "coupler", list(Scene3DHullExtrude(list(c(0, 0, 11), c(0, 180, 11), c(-50, 95, 9)), -2, 6), Scene3DCylinder(5, 6, 14, center = c(-50, 95), segments = 20, material = "pin")),
       kind = "floating link (ternary)", description = "Joins crank pin P to rocker pin Q. Coupler point C traces the coupler curve.",
       specs = list(Scene3DSpec("Length P-Q", 180, "mm"), Scene3DSpec("Coupler point C", "(-50, 95) in link frame", "mm")), explode = c(0, 0, 80), explode_label = "Coupler", drill_down = link_drill),
  Scene3DPart("rocker", "Rocker", "moving_links", "rocker", list(Scene3DHullExtrude(list(c(0, 0, 13), c(0, 140, 11)), -12, -4), Scene3DCylinder(6, -4, 9, center = c(0, 140), segments = 20, material = "pin")),
       kind = "output link (oscillates)", specs = list(Scene3DSpec("Length", 140, "mm"), Scene3DSpec("Motion", "oscillation")), explode = c(0, 0, 40), explode_label = "Rocker", drill_down = link_drill))
els <- list(
  Scene3DGroup(list(Scene3DLine(c(0, 0), c(200, 0), style = "center"), Scene3DPolygon(list(c(-22, -14), c(22, -14), c(0, 0)), style = "outline"), Scene3DPolygon(list(c(178, -14), c(222, -14), c(200, 0)), style = "outline"),
             Scene3DPolygon(list(c(-30, -22), c(30, -22), c(30, -14), c(-30, -14)), style = "hatchA"), Scene3DPolygon(list(c(170, -22), c(230, -22), c(230, -14), c(170, -14)), style = "hatchA")), node = "n_ground"),
  Scene3DGroup(list(Scene3DPolygon(list(c(-5, 0), c(5, 0), c(5, 60), c(-5, 60)), style = "moving")), node = "n_crank", follow = "crank"),
  Scene3DGroup(list(Scene3DPolygon(list(c(0, 0), c(0, 180), c(-50, 95)), style = "moving"), Scene3DCircle(c(-50, 95), 4, style = "fill"), Scene3DText(c(-62, 95), "C", anchor = "end", weight = 700)), node = "n_coupler", follow = "coupler"),
  Scene3DGroup(list(Scene3DPolygon(list(c(-5, 0), c(5, 0), c(5, 140), c(-5, 140)), style = "moving")), node = "n_rocker", follow = "rocker"),
  Scene3DCircle(c(0, 0), 6, node = "n_pivot_A", style = "hidden"), Scene3DCircle(c(200, 0), 6, node = "n_pivot_B", style = "hidden"),
  Scene3DCircle(c(0, 60), 5, node = "n_pin_P", follow = "crank", style = "hidden"), Scene3DCircle(c(0, 140), 5, node = "n_pin_Q", follow = "rocker", style = "hidden"),
  Scene3DText(c(-8, -40), "A", anchor = "middle", weight = 700), Scene3DText(c(208, -40), "B", anchor = "middle", weight = 700),
  Scene3DDimension(c(0, -60), c(200, -60), "ground 200", text_at = c(100, -54)))
view <- Scene3DView2D("schematic", "KINEMATIC SCHEMATIC", c(-100, -80, 380, 300), els, subtitle = "Crank-rocker four-bar, front view; links follow the live 3D pose", camera = "front",
               callouts = list(Scene3DCallout("Crank (input)", c(0, 0), c(-60, 120), "left", "n_crank", "60 mm, full rotation"),
                               Scene3DCallout("Rocker (output)", c(200, 0), c(270, 140), "right", "n_rocker", "140 mm, oscillates"),
                               Scene3DCallout("Ground link", c(100, 0), c(270, -40), "right", "n_ground", "fixed, A-B 200 mm")),
               title_block = c("FOUR-BAR · CRANK-ROCKER", "s + l = 60 + 200 = 260 <= p + q = 320 (Grashof)", "Units mm · view schematic · counterpartMap v1"))
scene <- Scene3D(
  meta = Scene3DMetaParams(id = "fourbar_crank_rocker", title = "Crank-rocker four-bar linkage", units = "mm", subtitle = "DiagramEngine 3D · hand-written scene3d spec", theme = "light",
             description = "Grashof crank-rocker: ground 200, crank 60, coupler 180, rocker 140. The crank turns fully; the rocker oscillates. Written as JSON only.", xray = FALSE),
  materials = list(frame = Scene3DMaterialParams(color = "#59606a", metal = 0.4, gloss = 20, spec = 0.25), crank = Scene3DMaterialParams(color = "#d0632a", metal = 0.3, gloss = 40, spec = 0.45), coupler = Scene3DMaterialParams(color = "#2f7fc1", metal = 0.3, gloss = 40, spec = 0.45),
       rocker = Scene3DMaterialParams(color = "#3f9a5a", metal = 0.3, gloss = 40, spec = 0.45), pin = Scene3DMaterialParams(color = "#c9ccd0", metal = 0.9, gloss = 80, spec = 0.9)),
  assemblies = list(Scene3DAssembly("linkage", "Four-bar linkage"), Scene3DAssembly("frame", "Ground frame", "linkage"), Scene3DAssembly("moving_links", "Moving links", "linkage", expanded = TRUE)),
  parts = parts,
  cameras = list(home = Scene3DCamera(18, 24), front = Scene3DCamera(0, 0), exploded = Scene3DCamera(40, 22, fit = Scene3DFitAssembly("linkage"), zoom = 0.95)),
  kinematics = Scene3DKinematics(list(Scene3DFourBar("loop", list(c(0, 0), c(200, 0)), 60, 180, 140, "crank", "coupler", "rocker", direction = "ccw", branch = 1)), rpm = 30, rate = 1, cycle_deg = 360, rpm_range = c(5, 120)),
  views2d = list(view),
  counterpart_map = Scene3DCounterpartMap(list(Scene3DCounterpart("base", "schematic", "n_ground", "schematic"), Scene3DCounterpart("pivot_a", "schematic", "n_pivot_A", "symbol"),
                                       Scene3DCounterpart("pivot_b", "schematic", "n_pivot_B", "symbol"), Scene3DCounterpart("crank", "schematic", c("n_crank", "n_pin_P"), "schematic"),
                                       Scene3DCounterpart("coupler", "schematic", "n_coupler", "schematic"), Scene3DCounterpart("rocker", "schematic", c("n_rocker", "n_pin_Q"), "schematic"))),
  floor = Scene3DFloor(show = TRUE))
dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
Save(scene, dest)
if ("--compile" %in% args) Export(scene, sub("([.]scene3d)?[.]json$", ".html", dest, ignore.case = TRUE))
