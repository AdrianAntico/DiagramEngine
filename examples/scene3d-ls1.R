# Write to the current directory or specify an output JSON path.
args <- commandArgs(trailingOnly = TRUE)
paths <- args[args != "--compile"]
dest <- if (length(paths)) paths[[1]] else "ls1.scene3d.json"
if (length(paths) > 1L || !grepl("[.]json$", dest, ignore.case = TRUE)) stop("Supply one JSON output path, for example engine.scene3d.json")
library(DiagramEngine)

q <- function(x) {
  x <- as.numeric(x)[[1]]
  if (abs(x) < 1e-12) 0 else as.numeric(formatC(x, digits = 14, format = "g"))
}
BORE <- 99.0; STROKE <- 92.0; ROD <- 154.8892
DECK <- 234.7; BS <- 111.76; BANK <- 90
CH <- 33.8; MAIN_D <- 64.99; PIN_D <- 53.34; BANK_OFFSET <- 22.0
FIRING <- c(1, 8, 7, 2, 6, 5, 4, 3)
PIN_PHI <- c(45, 135, -45, -135)
throw_mm <- STROKE / 2; BORE_R <- BORE / 2
D <- pi / 180
bank_beta <- function(cyl) (if (cyl %% 2) 1 else -1) * BANK / 2
pin_idx <- function(cyl) (cyl - 1) %/% 2
pin_z <- function(i) q((1.5 - i) * BS)
cyl_z <- function(cyl) q(pin_z(pin_idx(cyl)) + (if (cyl %% 2) 1 else -1) * BANK_OFFSET / 2)
bank_pt <- function(beta_deg, u, s) {
  b <- beta_deg * D
  c(q(u * cos(b) + s * sin(b)), q(-u * sin(b) + s * cos(b)))
}
bank_poly <- function(beta, pts) lapply(pts, function(p) bank_pt(beta, p[[1]], p[[2]]))
circle <- function(cx, cy, r, n = 32, a0 = 0, a1 = 2 * pi) {
  full <- a1 - a0 >= 2 * pi - 1e-9
  denom <- n - (if (full) 0 else 1)
  lapply(0:(n - 1), function(k) {
    a <- a0 + (a1 - a0) * k / denom
    c(q(cx + r * cos(a)), q(cy + r * sin(a)))
  })
}
hull <- function(pts) {
  pts <- lapply(pts, function(p) c(as.numeric(p[[1]]), as.numeric(p[[2]])))
  xs <- vapply(pts, `[[`, numeric(1), 1)
  ys <- vapply(pts, `[[`, numeric(1), 2)
  p <- pts[order(xs, ys)]
  cross <- function(o, a, b) (a[[1]] - o[[1]]) * (b[[2]] - o[[2]]) - (a[[2]] - o[[2]]) * (b[[1]] - o[[1]])
  lo <- list(); up <- list()
  for (pt in p) {
    while (length(lo) >= 2 && cross(lo[[length(lo) - 1]], lo[[length(lo)]], pt) <= 0) lo <- lo[-length(lo)]
    lo[[length(lo) + 1]] <- pt
  }
  for (pt in rev(p)) {
    while (length(up) >= 2 && cross(up[[length(up) - 1]], up[[length(up)]], pt) <= 0) up <- up[-length(up)]
    up[[length(up) + 1]] <- pt
  }
  c(lo[-length(lo)], up[-length(up)])
}
rrect <- function(x0, y0, x1, y1, r, seg = 6, bottom_square = FALSE) {
  o <- list()
  C <- function(cx, cy, a0) {
    for (k in 0:seg) {
      a <- a0 + k / seg * pi / 2
      o[[length(o) + 1]] <<- c(q(cx + r * cos(a)), q(cy + r * sin(a)))
    }
  }
  if (bottom_square) {
    o[[length(o) + 1]] <- c(x1, y0); C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, pi / 2); o[[length(o) + 1]] <- c(x0, y0)
  } else {
    C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, pi / 2); C(x0 + r, y0 + r, pi); C(x1 - r, y0 + r, 1.5 * pi)
  }
  o
}
web_profile <- function(phi) {
  d <- c(q(sin(phi * D)), q(cos(phi * D)))
  pts <- c(circle(d[[1]] * throw_mm, d[[2]] * throw_mm, 37, 28), circle(0, 0, 37 * 1.12, 28))
  base <- q(atan2(-d[[2]], -d[[1]]))
  hull(c(pts, circle(0, 0, 76, 22, base - 62 * D, base + 62 * D)))
}
pipe <- function(a, b, z) {
  dx <- b[[1]] - a[[1]]; dy <- b[[2]] - a[[2]]
  list(q(sqrt(dx * dx + dy * dy)), Scene3DTransformParams(translate = c(a[[1]], a[[2]], z), rotate_deg = c(-90, 0, q(atan2(-dx, dy) * 180 / pi))))
}

b <- 45
Rr <- list(c(112, -105), c(112, 10), bank_pt(b, 62, 112), bank_pt(b, 62, DECK), bank_pt(b, -62, DECK), bank_pt(b, -62, 94))
BLOCK <- c(list(c(-112, -105)), Rr, lapply(head(rev(Rr), -1), function(p) c(-p[[1]], p[[2]])))
PAN <- list(c(-112, -105), c(112, -105), c(108, -150), c(94, -172), c(-94, -172), c(-108, -150))
HEAD <- list(c(-70, DECK), c(70, DECK), c(70, 340), c(62, 352), c(-62, 352), c(-70, 340))
src <- "LS1 public specification (2002 Corvette)"

materials <- list(
  alu = Scene3DMaterialParams(color = "#8a8f96", metal = 0.55, gloss = 28, spec = 0.3), alu2 = Scene3DMaterialParams(color = "#9a9ea4", metal = 0.6, gloss = 34, spec = 0.35), iron = Scene3DMaterialParams(color = "#6f7276", metal = 0.5, gloss = 20, spec = 0.25),
  cover = Scene3DMaterialParams(color = "#2a2c30", metal = 0.25, gloss = 40, spec = 0.45), coil = Scene3DMaterialParams(color = "#18191b", metal = 0.1, gloss = 30, spec = 0.3), comp = Scene3DMaterialParams(color = "#232427", metal = 0.05, gloss = 16, spec = 0.18),
  tb = Scene3DMaterialParams(color = "#c9ccd0", metal = 0.85, gloss = 70, spec = 0.8), exh = Scene3DMaterialParams(color = "#5d554f", metal = 0.35, gloss = 12, spec = 0.15), steel = Scene3DMaterialParams(color = "#9da3ab", metal = 0.9, gloss = 80, spec = 0.9),
  rod = Scene3DMaterialParams(color = "#858b93", metal = 0.85, gloss = 60, spec = 0.7), piston = Scene3DMaterialParams(color = "#b4b5b3", metal = 0.6, gloss = 40, spec = 0.45), ring = Scene3DMaterialParams(color = "#2c2e31", metal = 0.6, gloss = 50, spec = 0.5),
  crown = Scene3DMaterialParams(color = "#6f6c68", metal = 0.4, gloss = 30, spec = 0.3), rubber = Scene3DMaterialParams(color = "#141416", metal = 0, gloss = 10, spec = 0.1), mark = Scene3DMaterialParams(color = "#f2f2f2", metal = 0, gloss = 10, spec = 0.2),
  flex = Scene3DMaterialParams(color = "#5e6369", metal = 0.8, gloss = 50, spec = 0.6), pan = Scene3DMaterialParams(color = "#7d8188", metal = 0.55, gloss = 24, spec = 0.3), red = Scene3DMaterialParams(color = "#b4302a", metal = 0.2, gloss = 30, spec = 0.4))
assemblies <- list(
  Scene3DAssembly("ls1", "LS1 5.7L V8"), Scene3DAssembly("structure", "Block & heads", "ls1"), Scene3DAssembly("induction", "Induction", "ls1"),
  Scene3DAssembly("exhaust", "Exhaust", "ls1"), Scene3DAssembly("rotating_assembly", "Rotating assembly", "ls1", expanded = TRUE))
SEC <- "section_AA"
MAPPED <- list(
  crankshaft = c("n_main_journal", "n_crank_web", "n_crankpin"), piston_1 = c("n_piston_L", "n_wristpin_L"), piston_2 = c("n_piston_R", "n_wristpin_R"),
  rod_1 = "n_rod_L", rod_2 = "n_rod_R", liner_1 = "n_liner_L", liner_2 = "n_liner_R", block = "n_block",
  head_left = "n_head_L", head_right = "n_head_R", valve_cover_left = "n_cover_L", valve_cover_right = "n_cover_R",
  oil_pan = "n_pan", intake_manifold = "n_intake", exhaust_left = "n_exhaust_L", exhaust_right = "n_exhaust_R")
EXPL <- Scene3DDrillExploded("rotating_assembly", camera = "exploded", label = "Exploded rotating assembly",
  note = "Pistons, rods, balancer and flexplate pulled apart along their axes; crank stays put")
drills <- function(pid, rotating = FALSE) {
  d <- list()
  if (pid %in% names(MAPPED)) d[[length(d) + 1]] <- Scene3DDrillSection(SEC, label = "2D section A–A")
  if (rotating) d[[length(d) + 1]] <- EXPL
  if (!length(d)) d[[length(d) + 1]] <- Scene3DDrillFocus()
  d
}
parts <- list()
P <- function(id, label, kind, parent, material, geometry, rotating = FALSE, ...) {
  parts[[length(parts) + 1]] <<- Scene3DPart(id, label, parent, material, geometry, kind = kind, drill_down = drills(id, rotating), ...)
}
P("block", "Engine block", "cylinder block (aluminum)", "structure", "alu", list(Scene3DExtrude(BLOCK, -240, 240)),
  ghost = TRUE, specs = list(Scene3DSpec("Bore", BORE, "mm", src), Scene3DSpec("Deck height", DECK, "mm", src), Scene3DSpec("Bore spacing", BS, "mm", src), Scene3DSpec("Bank angle", BANK, "deg", src)))
for (cyl in 1:8) {
  P(paste0("liner_", cyl), paste0("Cylinder liner ", cyl), "cylinder liner (cast iron)", "structure", "iron",
    list(Scene3DTube(BORE_R, BORE_R + 4.5, 92, DECK, segments = 56, transform = Scene3DTransformParams(translate = c(0, 0, cyl_z(cyl)), rotate_deg = c(-90, 0, -bank_beta(cyl))))),
    ghost = TRUE)
}
for (i in 1:2) {
  side <- c("left", "right")[[i]]; beta <- c(45, -45)[[i]]; out <- c(1, -1)[[i]]; label <- c("left bank", "right bank")[[i]]
  bank_cyls <- seq(if (out == 1) 1 else 2, 8, by = 2)
  P(paste0("head_", side), paste0("Cylinder head, ", label), paste0("cylinder head (", paste(bank_cyls, collapse = "-"), ")"), "structure", "alu2",
    list(Scene3DExtrude(HEAD, -236, 236, transform = Scene3DTransformParams(rotate_deg = c(0, 0, -beta)))), ghost = TRUE)
  geo <- list(Scene3DExtrude(rrect(-60, 352, 60, 398, 20, 6, TRUE), -226, 226, smooth_deg = 40, transform = Scene3DTransformParams(rotate_deg = c(0, 0, -beta))))
  for (cyl in bank_cyls) {
    xform <- Scene3DTransformParams(translate = c(bank_pt(beta, out * 26, 398), cyl_z(cyl)), rotate_deg = c(0, 0, -beta))
    geo <- c(geo, list(
      Scene3DBox(c(-19, 0, -24), c(19, 34, 24), material = "coil", transform = xform),
      Scene3DBox(c(-12, 34, -8), c(12, 40, 8), material = "coil", transform = xform),
      Scene3DCylinder(6.5, 0, 46, segments = 14, material = "red", transform = Scene3DTransformParams(translate = c(bank_pt(beta, out * 36, 414), cyl_z(cyl)), rotate_deg = c(0, out * 90, -beta)))))
  }
  P(paste0("valve_cover_", side), paste0("Valve cover + coils, ", side), "valve cover", "structure", "cover", geo, ghost = TRUE)
  geo <- list()
  for (cyl in bank_cyls) {
    placed <- pipe(bank_pt(beta, out * 62, 284), bank_pt(beta, out * 136, 284), cyl_z(cyl))
    geo[[length(geo) + 1]] <- Scene3DCylinder(19, 0, placed[[1]], segments = 24, transform = placed[[2]])
    geo[[length(geo) + 1]] <- Scene3DBox(c(-30, -30, 0), c(30, 30, 8), transform = Scene3DTransformParams(translate = c(bank_pt(beta, out * 70, 284), cyl_z(cyl)), rotate_deg = c(0, out * 90, -beta)))
  }
  lp <- bank_pt(beta, out * 150, 284)
  geo <- c(geo, list(Scene3DCylinder(27, -215, 205, center = lp, segments = 32), Scene3DCylinder(30, -219, -213, center = lp, segments = 32), Scene3DCylinder(30, 203, 209, center = lp, segments = 32)))
  P(paste0("exhaust_", side), paste0("Exhaust manifold, ", side), "exhaust manifold", "exhaust", "exh", geo, ghost = TRUE)
}
P("oil_pan", "Oil pan", "oil pan (cast aluminum)", "structure", "pan",
  list(Scene3DExtrude(PAN, -238, 238), Scene3DCylinder(9, 0, 10, segments = 16, material = "steel", transform = Scene3DTransformParams(translate = c(60, -172, -150), rotate_deg = c(90, 0, 0)))),
  ghost = TRUE)
geo <- list(Scene3DExtrude(rrect(-92, 292, 92, 368, 24, 6), -206, 206, smooth_deg = 40), Scene3DExtrude(rrect(-70, 366, 70, 378, 6, 3), -190, 190, smooth_deg = 40))
for (cyl in 1:8) {
  out <- if (cyl %% 2) 1 else -1
  placed <- pipe(c(out * 70, 318), bank_pt(bank_beta(cyl), -out * 60, 296), cyl_z(cyl))
  geo[[length(geo) + 1]] <- Scene3DCylinder(22, 0, placed[[1]], segments = 24, transform = placed[[2]])
}
P("intake_manifold", "Intake manifold", "intake manifold (composite)", "induction", "comp", geo, ghost = TRUE)
tb <- Scene3DTransformParams(translate = c(0, 334, 0))
P("throttle_body", "Throttle body", "throttle body (75 mm)", "induction", "tb",
  list(Scene3DTube(32, 40, 206, 252, segments = 40, transform = tb), Scene3DCylinder(31, 228, 229.5, segments = 32, material = "iron", transform = tb), Scene3DBox(c(-46, -44, 206), c(46, 44, 214), transform = tb)),
  ghost = TRUE)
geo <- lapply(0:4, function(j) Scene3DCylinder(MAIN_D / 2, -12 + (2 - j) * BS, 12 + (2 - j) * BS))
geo <- c(geo, lapply(0:3, function(i) Scene3DCrankThrow(PIN_PHI[[i + 1]], throw_mm, PIN_D / 2, 44, 21.8, 37, 76, pin_z(i), counterweight_span_deg = 124)))
geo <- c(geo, list(Scene3DCylinder(22, 235, 254, segments = 32), Scene3DCylinder(50, -254, -235)))
P("crankshaft", "Crankshaft", "crankshaft (cross-plane)", "rotating_assembly", "steel", geo, rotating = TRUE, explode_label = "Crankshaft",
  description = "Cross-plane crank, 4 crankpins at 90°, 5 main journals. Turns piston thrust into torque.",
  specs = list(Scene3DSpec("Stroke", STROKE, "mm", src), Scene3DSpec("Main journal Ø", MAIN_D, "mm", src), Scene3DSpec("Crankpin Ø", PIN_D, "mm", src),
               Scene3DSpec("Crankpins", 4, NULL, src), Scene3DSpec("Firing order", paste(FIRING, collapse = "-"), NULL, src)))
flex_deg <- q(0.3 * 180 / pi)
P("damper", "Harmonic balancer", "torsional damper", "rotating_assembly", "steel",
  c(list(Scene3DCylinder(38, 254, 292), Scene3DTube(72, 101, 260, 286, segments = 64, material = "rubber"), Scene3DTube(38, 73, 268, 276, material = "iron"), Scene3DBox(c(-3, 86, 286), c(3, 100, 288), material = "mark")),
    lapply(0:2, function(k) Scene3DCylinder(6, 290, 296, center = c(0, 24), segments = 16, material = "iron", transform = Scene3DTransformParams(rotate_deg = c(0, 0, k * 120))))),
  rotating = TRUE, explode = c(0, 0, 170), explode_label = "Harmonic balancer")
P("flexplate", "Flexplate", "flexplate", "rotating_assembly", "flex",
  c(list(Scene3DCylinder(140, -262, -258, segments = 72), Scene3DTube(136, 150, -266, -256, segments = 96, material = "iron")),
    lapply(0:2, function(k) Scene3DBox(c(-14, 108, -270), c(14, 128, -262), material = "steel", transform = Scene3DTransformParams(rotate_deg = c(0, 0, k * 120 + flex_deg)))),
    lapply(0:5, function(k) Scene3DCylinder(6, -270, -262, center = c(0, 36), segments = 14, material = "iron", transform = Scene3DTransformParams(rotate_deg = c(0, 0, k * 60))))),
  rotating = TRUE, explode = c(0, 0, -160), explode_label = "Flexplate")
PR_ <- BORE_R - 0.25
up <- Scene3DTransformParams(rotate_deg = c(-90, 0, 0))
for (cyl in 1:8) {
  dir <- c(q(sin(bank_beta(cyl) * D)), q(cos(bank_beta(cyl) * D)), 0)
  P(paste0("rod_", cyl), paste0("Connecting rod ", cyl), "connecting rod", "rotating_assembly", "rod", list(Scene3DHullExtrude(list(c(0, 0, 33), c(0, ROD, 14)), -9.8, 9.8)),
    rotating = TRUE, explode = dir * 125, explode_label = if (cyl == 3) "Connecting rods ×8" else NULL,
    specs = list(Scene3DSpec("Length c-c", ROD, "mm", src), Scene3DSpec("Cylinder", cyl)))
}
for (cyl in 1:8) {
  dir <- c(q(sin(bank_beta(cyl) * D)), q(cos(bank_beta(cyl) * D)), 0)
  rings <- list(
    Scene3DCylinder(PR_ + 0.2, CH - 9, CH - 7.2, segments = 48, caps = FALSE, material = "ring", transform = up),
    Scene3DCylinder(PR_ + 0.2, CH - 14, CH - 12.2, segments = 48, caps = FALSE, material = "ring", transform = up),
    Scene3DCylinder(PR_ + 0.2, CH - 19.5, CH - 16.5, segments = 48, caps = FALSE, material = "ring", transform = up))
  P(paste0("piston_", cyl), paste0("Piston ", cyl), "piston (hypereutectic)", "rotating_assembly", "piston",
    c(list(Scene3DCylinder(PR_, -22, CH - 3, segments = 48, transform = up), Scene3DCylinder(PR_ - 0.4, CH - 3, CH, segments = 48, material = "crown", glow = "power", transform = up)),
      rings, list(Scene3DCylinder(11, -31, 31, segments = 24, material = "steel"))),
    rotating = TRUE, explode = dir * 250, explode_label = if (cyl == 1) "Pistons ×8" else NULL,
    specs = list(Scene3DSpec("Bore", BORE, "mm", src), Scene3DSpec("Compression height", CH, "mm", src), Scene3DSpec("Cylinder", cyl), Scene3DSpec("Bank", if (cyl %% 2) "left" else "right")))
}
kin <- Scene3DKinematics(c(
  list(Scene3DRevolute("crank", c("crankshaft", "damper", "flexplate"), origin = c(0, 0), direction = "cw")),
  lapply(1:8, function(cyl) Scene3DSliderCrank(paste0("cyl_", cyl), "crank", paste0("rod_", cyl), paste0("piston_", cyl), throw_mm, ROD, PIN_PHI[[pin_idx(cyl) + 1]], bank_beta(cyl), z = cyl_z(cyl), cylinder = cyl))),
  rpm = 800, rate = 0.025, cycle_deg = 720, rpm_range = c(500, 6500), firing = Scene3DFiring(FIRING))

cl <- function(a, bb) Scene3DLine(a, bb, style = "center")
els <- list(
  Scene3DPath(list(PAN, list(c(-107, -105), c(107, -105), c(103, -148), c(90, -167), c(-90, -167), c(-103, -148))), node = "n_pan"),
  Scene3DPolygon(list(c(-102, -146), c(102, -146), c(90, -167), c(-90, -167)), style = "fluid"))
cav_r <- list(c(95, 15), bank_pt(b, 54, 80), bank_pt(b, 54, DECK), bank_pt(b, -54, DECK), bank_pt(b, -54, 80))
cav <- c(list(c(-95, -105), c(95, -105)), cav_r, list(c(0, 72)), lapply(rev(cav_r), function(p) c(-p[[1]], p[[2]])))
els[[length(els) + 1]] <- Scene3DPath(list(BLOCK, cav), node = "n_block", style = "hatchA")
for (i in 1:2) {
  side <- c("L", "R")[[i]]; beta <- c(45, -45)[[i]]; o <- if (side == "L") 1 else -1
  els[[length(els) + 1]] <- Scene3DGroup(lapply(c(1, -1), function(sg) Scene3DPolygon(bank_poly(beta, list(c(sg * 49.5, 92), c(sg * 54, 92), c(sg * 54, DECK), c(sg * 49.5, DECK))), style = "hatchB")), node = paste0("n_liner_", side))
  els[[length(els) + 1]] <- Scene3DPath(list(
    bank_poly(beta, HEAD),
    bank_poly(beta, list(c(-38, DECK), c(38, DECK), c(30, DECK + 11), c(-30, DECK + 11))),
    bank_poly(beta, list(c(-o * 70, 270), c(-o * 70, 302), c(-o * 26, DECK + 11), c(-o * 12, DECK + 11))),
    bank_poly(beta, list(c(o * 70, 268), c(o * 70, 296), c(o * 26, DECK + 11), c(o * 12, DECK + 11)))), node = paste0("n_head_", side), style = "hatchA")
  for (sg in c(-o, o)) {
    els[[length(els) + 1]] <- Scene3DLine(bank_pt(beta, sg * 30, DECK + 12.5), bank_pt(beta, sg * 9, DECK + 12.5), style = "bold")
    els[[length(els) + 1]] <- Scene3DLine(bank_pt(beta, sg * 19.5, DECK + 13), bank_pt(beta, sg * 34, 346), style = "thin")
  }
  els[[length(els) + 1]] <- Scene3DGroup(list(
    Scene3DPolygon(bank_poly(beta, rrect(-60, 352, 60, 398, 20, 6, TRUE))),
    Scene3DPolygon(bank_poly(beta, list(c(o * 7, 398), c(o * 45, 398), c(o * 45, 432), c(o * 7, 432))))), node = paste0("n_cover_", side))
  lc <- bank_pt(beta, o * 150, 284)
  els[[length(els) + 1]] <- Scene3DGroup(list(
    Scene3DPolygon(bank_poly(beta, list(c(o * 62, 265), c(o * 132, 265), c(o * 132, 303), c(o * 62, 303)))),
    Scene3DPolygon(bank_poly(beta, list(c(o * 70, 254), c(o * 78, 254), c(o * 78, 314), c(o * 70, 314)))),
    Scene3DPath(list(circle(lc[[1]], lc[[2]], 27, 40), circle(lc[[1]], lc[[2]], 21, 40)))), node = paste0("n_exhaust_", side))
}
runners <- list()
for (i in 1:2) {
  beta <- c(45, -45)[[i]]; o <- c(1, -1)[[i]]
  a <- c(o * 70, 318); bb <- bank_pt(beta, -o * 60, 296)
  len <- q(sqrt((bb[[1]] - a[[1]])^2 + (bb[[2]] - a[[2]])^2))
  n <- c(q(-(bb[[2]] - a[[2]]) / len * 22), q((bb[[1]] - a[[1]]) / len * 22))
  runners[[length(runners) + 1]] <- Scene3DPolygon(list(c(a[[1]] + n[[1]], a[[2]] + n[[2]]), c(bb[[1]] + n[[1]], bb[[2]] + n[[2]]), c(bb[[1]] - n[[1]], bb[[2]] - n[[2]]), c(a[[1]] - n[[1]], a[[2]] - n[[2]])), style = "hatchC")
}
els[[length(els) + 1]] <- Scene3DGroup(c(runners, list(
  Scene3DPath(list(rrect(-92, 292, 92, 368, 24, 6), rrect(-84, 300, 84, 360, 18, 6)), style = "hatchC"),
  Scene3DPolygon(rrect(-70, 366, 70, 378, 6, 3)))), node = "n_intake")
els[[length(els) + 1]] <- Scene3DGroup(list(Scene3DPolygon(web_profile(PIN_PHI[[1]]), style = "moving"), Scene3DCircle(c(0, 22), 5, style = "hidden")), node = "n_crank_web", follow = "crankshaft")
els[[length(els) + 1]] <- Scene3DCircle(c(0, 0), MAIN_D / 2, node = "n_main_journal", style = "hidden")
for (i in 1:2) {
  side <- c("L", "R")[[i]]; cyl <- c(1, 2)[[i]]
  els[[length(els) + 1]] <- Scene3DPath(list(hull(c(circle(0, 0, 33, 32), circle(0, ROD, 14, 24))), circle(0, ROD, 11.5, 28), circle(0, 0, PIN_D / 2 + 0.6, 36)), node = paste0("n_rod_", side), follow = paste0("rod_", cyl), style = "moving")
}
els[[length(els) + 1]] <- Scene3DCircle(c(q(throw_mm * sin(PIN_PHI[[1]] * D)), q(throw_mm * cos(PIN_PHI[[1]] * D))), PIN_D / 2, node = "n_crankpin", follow = "crankshaft", style = "outline")
for (i in 1:2) {
  side <- c("L", "R")[[i]]; cyl <- c(1, 2)[[i]]; RR <- BORE_R - 0.25
  rings <- list()
  for (y in c(CH - 8, CH - 13, CH - 18)) for (sg in c(-1, 1)) rings[[length(rings) + 1]] <- Scene3DLine(c(sg * RR, y), c(sg * (RR - 4), y), style = "bold")
  els[[length(els) + 1]] <- Scene3DGroup(c(list(Scene3DPolygon(list(c(-RR, -22), c(-RR, CH), c(RR, CH), c(RR, -22), c(RR - 5, -22), c(RR - 5, 18), c(-RR + 5, 18), c(-RR + 5, -22)), style = "moving")), rings), node = paste0("n_piston_", side), follow = paste0("piston_", cyl))
  els[[length(els) + 1]] <- Scene3DGroup(list(Scene3DCircle(c(0, 0), 11, style = "fill"), Scene3DCircle(c(0, 0), 5, style = "outline")), node = paste0("n_wristpin_", side), follow = paste0("piston_", cyl))
}
for (beta in c(45, -45)) els[[length(els) + 1]] <- cl(bank_pt(beta, 0, -30), bank_pt(beta, 0, 445))
els <- c(els, list(cl(c(-60, 0), c(60, 0)), cl(c(0, -60), c(0, 60))))
text_pt <- bank_pt(45, 0, 222)
els[[length(els) + 1]] <- Scene3DDimension(bank_pt(45, -49.5, 214), bank_pt(45, 49.5, 214), sprintf("Ø%.1f", BORE), text_at = c(text_pt[[1]] - 22, text_pt[[2]] + 14), text_rotate_deg = -45)
sT <- ROD + throw_mm; sB <- ROD - throw_mm
for (s in c(sT, sB)) els[[length(els) + 1]] <- Scene3DLine(bank_pt(-45, -58, s), bank_pt(-45, -176, s), style = "thin")
tt <- bank_pt(-45, -186, 155)
els[[length(els) + 1]] <- Scene3DDimension(bank_pt(-45, -166, sB), bank_pt(-45, -166, sT), sprintf("%.1f stroke", STROKE), text_at = c(tt[[1]] - 40, tt[[2]]))
els[[length(els) + 1]] <- Scene3DArcDimension(c(0, 0), 420, -45, 45, sprintf("%d° bank angle", BANK))
callouts <- list(
  Scene3DCallout("Cylinder head (R bank)", bank_pt(-45, 0, 315), c(-340, 335), "left", "n_head_R", "aluminum, cathedral ports"),
  Scene3DCallout("Piston, cylinder 2", bank_pt(-45, -30, 150), c(-340, 215), "left", "n_piston_R", sprintf("Ø%g bore · CH %g", BORE, CH)),
  Scene3DCallout("Connecting rod 2", bank_pt(-45, 0, 70), c(-340, 120), "left", "n_rod_R", sprintf("%.1f mm (6.098 in) c-c", ROD)),
  Scene3DCallout("Crankshaft", c(-30, -26), c(-340, 22), "left", c("n_main_journal", "n_crank_web", "n_crankpin"), sprintf("main Ø%g · pin Ø%g", MAIN_D, PIN_D)),
  Scene3DCallout("Oil pan", c(-98, -150), c(-340, -120), "left", "n_pan", "cast aluminum, structural"),
  Scene3DCallout("Intake manifold", c(40, 372), c(340, 372), "right", "n_intake", "composite, 8 runners"),
  Scene3DCallout("Cylinder head (L bank)", bank_pt(45, 40, 326), c(340, 290), "right", "n_head_L"),
  Scene3DCallout("Exhaust manifold (L)", bank_pt(45, 150, 284), c(340, 170), "right", "n_exhaust_L", "cast iron log"),
  Scene3DCallout("Cylinder liner 1", bank_pt(45, 52, 120), c(340, 70), "right", "n_liner_L", "cast iron in aluminum block"),
  Scene3DCallout("Engine block", c(104, -60), c(340, -50), "right", "n_block", "aluminum, deep skirt"))
view <- Scene3DView2D(SEC, "SECTION A–A", c(-470, -215, 940, 665), els, camera = "front",
  subtitle = "Front view through crankpin 1 · cylinders 1 (left bank) & 2 (right bank)", callouts = callouts,
  title_block = c("LS1 5.7L V8 (Gen III) · SECTION A–A", sprintf("Bore %g · stroke %g · rod %.1f · deck %g · %d° V", BORE, STROKE, ROD, DECK, BANK),
                  "Units mm · view section_AA · counterpartMap v1 · compiled by de3d"))
cmap <- Scene3DCounterpartMap(lapply(names(MAPPED), function(part) Scene3DCounterpart(part, SEC, MAPPED[[part]], role = "section")))
cameras <- list(
  home = Scene3DCamera(az_deg = round(0.66 * 180 / pi, 3), el_deg = round(0.36 * 180 / pi, 3)),
  front = Scene3DCamera(az_deg = 0, el_deg = 0),
  exploded = Scene3DCamera(az_deg = round(0.78 * 180 / pi, 3), el_deg = round(0.30 * 180 / pi, 3), fit = Scene3DFitAssembly("rotating_assembly"), zoom = 0.95))
scene <- Scene3D(
  meta = Scene3DMetaParams(id = "ls1_v8", title = "LS1 5.7L V8", units = "mm", subtitle = "DiagramEngine 3D · compiled from scene3d spec",
    description = "Gen III small-block V8, self-built parametric geometry from public LS1 dimensions."),
  materials = materials, assemblies = assemblies, parts = parts, cameras = cameras, kinematics = kin, views2d = list(view), counterpart_map = cmap)
dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
Save(scene, dest)
if ("--compile" %in% args) Export(scene, sub("([.]scene3d)?[.]json$", ".html", dest, ignore.case = TRUE))
