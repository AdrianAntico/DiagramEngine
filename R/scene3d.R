# Scene3D constructors. Scene3D() returns a plain DiagramEngineScene3D record.
# Argument names match python/diagramengine/scene3d.py. from_ is the JSON key "from".

.s3d_obj <- function(...) {
  x <- list(...)
  x[!vapply(x, is.null, logical(1))]
}
.s3d_vec <- function(x) {
  if (is.null(x)) return(NULL)
  if (is.list(x)) return(unname(x))
  if (is.atomic(x)) return(as.list(unname(x)))
  .de_fail("coordinates must be numeric")
}
.s3d_pts <- function(x) {
  if (is.null(x)) return(NULL)
  if (is.matrix(x)) return(lapply(seq_len(nrow(x)), function(i) as.list(unname(x[i, ]))))
  if (!is.list(x)) .de_fail("points must be a list of coordinates")
  lapply(unname(x), function(p) if (is.list(p)) unname(p) else as.list(unname(p)))
}
.s3d_strs <- function(x) {
  if (is.null(x)) return(NULL)
  if (is.character(x)) return(as.list(unname(x)))
  if (is.list(x)) return(unname(x))
  .de_fail("expected text")
}
.s3d_seq <- function(x, cls, message) {
  if (is.null(x)) return(NULL)
  if (!is.list(x) || !all(vapply(x, inherits, logical(1), cls))) .de_fail(message)
  unname(x)
}
.s3d_prim <- function(type, x, keys) {
  out <- list(type = type)
  for (k in keys) {
    v <- x[[k]]
    if (is.null(v)) next
    if (inherits(v, "Scene3DTransformParams") || inherits(v, "Scene3DMeshGeometry")) v <- .s3d_emit(v)
    out[[k]] <- v
  }
  out
}
.s3d_el <- function(type, x, keys) {
  out <- list(type = type)
  for (k in keys) {
    v <- x[[if (k == "from") "from_" else k]]
    if (!is.null(v)) out[[k]] <- v
  }
  for (k in c("node", "follow", "style")) if (!is.null(x[[k]])) out[[k]] <- x[[k]]
  out
}
.s3d_emit <- function(x) {
  if (inherits(x, "Scene3DMetaParams")) return(.s3d_obj(id = x$id, title = x$title, subtitle = x$subtitle, units = x$units, theme = x$theme, description = x$description, xray = x$xray))
  if (inherits(x, "Scene3DMaterialParams")) return(.s3d_obj(color = x$color, metal = x$metal, gloss = x$gloss, spec = x$spec))
  if (inherits(x, "Scene3DAssembly")) {
    out <- list(id = x$id, label = x$label, parent = x$parent)
    if (!is.null(x$expanded)) out$expanded <- x$expanded
    return(out)
  }
  if (inherits(x, "Scene3DFloor")) return(.s3d_obj(y = x$y, grid = x$grid, show = x$show))
  if (inherits(x, "Scene3DSpec")) return(.s3d_obj(name = x$name, value = x$value, unit = x$unit, source = x$source))
  if (inherits(x, "Scene3DTransformParams")) return(.s3d_obj(translate = x$translate, rotate_deg = x$rotate_deg, scale = x$scale))
  if (inherits(x, "Scene3DBox")) return(.s3d_prim("box", x, c("min", "max", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DCylinder")) return(.s3d_prim("cylinder", x, c("radius", "z0", "z1", "center", "caps", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DTube")) return(.s3d_prim("tube", x, c("inner", "outer", "z0", "z1", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DRoundedBox")) return(.s3d_prim("roundedBox", x, c("size", "radius", "center", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DTorus")) return(.s3d_prim("torus", x, c("major", "minor", "z", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DExtrude")) return(.s3d_prim("extrude", x, c("profile", "z0", "z1", "smooth_deg", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DHullExtrude")) return(.s3d_prim("hullExtrude", x, c("circles", "z0", "z1", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DLathe")) return(.s3d_prim("lathe", x, c("profile", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DCrankThrow")) return(.s3d_prim("crankThrow", x, c("pin_angle_deg", "throw", "pin_radius", "pin_length", "web_thickness", "web_radius", "counterweight_radius", "counterweight_span_deg", "z", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DMeshGeometry")) return(.s3d_obj(positions = x$positions, indices = x$indices, normals = x$normals))
  if (inherits(x, "Scene3DMesh")) return(.s3d_prim("mesh", x, c("src", "format", "bounds", "geometry", "material", "transform", "glow", "segments")))
  if (inherits(x, "Scene3DDrillSection")) return(.s3d_obj(kind = "section2d", view = x$view, label = x$label, note = x$note))
  if (inherits(x, "Scene3DDrillExploded")) return(.s3d_obj(kind = "exploded", assembly = x$assembly, camera = x$camera, label = x$label, note = x$note))
  if (inherits(x, "Scene3DDrillFocus")) return(.s3d_obj(kind = "focus", camera = x$camera, label = x$label, note = x$note))
  if (inherits(x, "Scene3DFiring")) return(.s3d_obj(order = x$order, glow = x$glow))
  if (inherits(x, "Scene3DRevolute")) return(.s3d_obj(type = "revolute", id = x$id, parts = x$parts, origin = x$origin, ratio = x$ratio, phase_deg = x$phase_deg, direction = x$direction))
  if (inherits(x, "Scene3DSliderCrank")) return(.s3d_obj(type = "sliderCrank", id = x$id, crank = x$crank, rod = x$rod, piston = x$piston, throw = x$throw, rod_length = x$rod_length, pin_phase_deg = x$pin_phase_deg, axis_deg = x$axis_deg, z = x$z, cylinder = x$cylinder))
  if (inherits(x, "Scene3DFourBar")) return(.s3d_obj(type = "fourBar", id = x$id, ground = x$ground, crank_length = x$crank_length, coupler_length = x$coupler_length, rocker_length = x$rocker_length, crank = x$crank, coupler = x$coupler, rocker = x$rocker, phase_deg = x$phase_deg, direction = x$direction, branch = x$branch, z = x$z))
  if (inherits(x, "Scene3DKinematics")) return(.s3d_obj(rpm = x$rpm, rate = x$rate, cycle_deg = x$cycle_deg, playing = x$playing, rpm_range = x$rpm_range, joints = lapply(x$joints, .s3d_emit), firing = if (is.null(x$firing)) NULL else .s3d_emit(x$firing)))
  if (inherits(x, "Scene3DFitAssembly")) return(list(assembly = x$assembly))
  if (inherits(x, "Scene3DFitParts")) return(list(parts = x$parts))
  if (inherits(x, "Scene3DCamera")) {
    fit <- x$fit
    if (inherits(fit, "Scene3DFitAssembly") || inherits(fit, "Scene3DFitParts")) fit <- .s3d_emit(fit)
    else if (!is.null(fit) && !is.character(fit)) .de_fail("fit must be \"all\", Scene3DFitAssembly or Scene3DFitParts")
    return(.s3d_obj(az_deg = x$az_deg, el_deg = x$el_deg, fit = fit, zoom = x$zoom, target = x$target, distance = x$distance))
  }
  if (inherits(x, "Scene3DPolygon")) return(.s3d_el("polygon", x, "points"))
  if (inherits(x, "Scene3DPath")) return(.s3d_el("path", x, "subpaths"))
  if (inherits(x, "Scene3DCircle")) return(.s3d_el("circle", x, c("center", "r")))
  if (inherits(x, "Scene3DLine")) return(.s3d_el("line", x, c("from", "to")))
  if (inherits(x, "Scene3DPolyline")) return(.s3d_el("polyline", x, "points"))
  if (inherits(x, "Scene3DGroup")) return(.s3d_el("group", list(children = lapply(x$children, .s3d_emit), node = x$node, follow = x$follow, style = x$style), "children"))
  if (inherits(x, "Scene3DDimension")) return(.s3d_el("dimension", x, c("from", "to", "text", "text_at", "text_rotate_deg")))
  if (inherits(x, "Scene3DArcDimension")) return(.s3d_el("arcDimension", x, c("center", "radius", "from_deg", "to_deg", "text", "text_at")))
  if (inherits(x, "Scene3DText")) return(.s3d_el("text", x, c("at", "text", "size", "anchor", "weight", "rotate_deg", "bind")))
  if (inherits(x, "Scene3DCallout")) return(.s3d_obj(text = x$text, sub = x$sub, anchor = x$anchor, label = x$label, side = x$side, nodes = x$nodes))
  if (inherits(x, "Scene3DView2D")) return(.s3d_obj(id = x$id, title = x$title, subtitle = x$subtitle, camera = x$camera, view_box = x$view_box, elements = lapply(x$elements, .s3d_emit), callouts = if (is.null(x$callouts)) NULL else lapply(x$callouts, .s3d_emit), title_block = x$title_block))
  if (inherits(x, "Scene3DCounterpart")) return(.s3d_obj(part = x$part, view = x$view, nodes = x$nodes, role = x$role, note = x$note))
  if (inherits(x, "Scene3DCounterpartMap")) return(list(version = 1, entries = lapply(x$entries, .s3d_emit)))
  if (inherits(x, "Scene3DPart")) return(.s3d_obj(id = x$id, label = x$label, kind = x$kind, parent = x$parent, material = x$material, ghost = x$ghost, description = x$description, specs = if (is.null(x$specs)) NULL else lapply(x$specs, .s3d_emit), geometry = lapply(x$geometry, .s3d_emit), explode = x$explode, explode_label = x$explode_label, drill_down = if (is.null(x$drill_down)) NULL else lapply(x$drill_down, .s3d_emit)))
  .de_fail("internal scene3d record")
}

Scene3DMetaParams <- function(id, title, units = "mm", subtitle = NULL, theme = NULL, description = NULL, xray = NULL)
  structure(list(id = id, title = title, units = units, subtitle = subtitle, theme = theme, description = description, xray = xray), class = c("Scene3DMetaParams", "list"))
Scene3DMaterialParams <- function(color, metal = NULL, gloss = NULL, spec = NULL)
  structure(list(color = color, metal = metal, gloss = gloss, spec = spec), class = c("Scene3DMaterialParams", "list"))
Scene3DAssembly <- function(id, label, parent = NULL, expanded = NULL)
  structure(list(id = id, label = label, parent = parent, expanded = expanded), class = c("Scene3DAssembly", "list"))
Scene3DFloor <- function(y = NULL, grid = NULL, show = NULL)
  structure(list(y = y, grid = grid, show = show), class = c("Scene3DFloor", "list"))
Scene3DSpec <- function(name, value, unit = NULL, source = NULL)
  structure(list(name = name, value = value, unit = unit, source = source), class = c("Scene3DSpec", "list"))
Scene3DTransformParams <- function(translate = NULL, rotate_deg = NULL, scale = NULL)
  structure(list(translate = .s3d_vec(translate), rotate_deg = .s3d_vec(rotate_deg), scale = .s3d_vec(scale)), class = c("Scene3DTransformParams", "list"))
.s3d_xform <- function(transform) if (!is.null(transform) && !inherits(transform, "Scene3DTransformParams")) .de_fail("transform must be Scene3DTransformParams")
Scene3DBox <- function(min, max, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(min = .s3d_vec(min), max = .s3d_vec(max), material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DBox", "Scene3DGeometry", "list"))
}
Scene3DCylinder <- function(radius, z0, z1, center = NULL, caps = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(radius = radius, z0 = z0, z1 = z1, center = .s3d_vec(center), caps = caps, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DCylinder", "Scene3DGeometry", "list"))
}
Scene3DTube <- function(inner, outer, z0, z1, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(inner = inner, outer = outer, z0 = z0, z1 = z1, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DTube", "Scene3DGeometry", "list"))
}
Scene3DRoundedBox <- function(size, radius, center = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(size = .s3d_vec(size), radius = radius, center = .s3d_vec(center), material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DRoundedBox", "Scene3DGeometry", "list"))
}
Scene3DTorus <- function(major, minor, z = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(major = major, minor = minor, z = z, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DTorus", "Scene3DGeometry", "list"))
}
Scene3DExtrude <- function(profile, z0, z1, smooth_deg = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(profile = .s3d_pts(profile), z0 = z0, z1 = z1, smooth_deg = smooth_deg, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DExtrude", "Scene3DGeometry", "list"))
}
Scene3DHullExtrude <- function(circles, z0, z1, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(circles = .s3d_pts(circles), z0 = z0, z1 = z1, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DHullExtrude", "Scene3DGeometry", "list"))
}
Scene3DLathe <- function(profile, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(profile = .s3d_pts(profile), material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DLathe", "Scene3DGeometry", "list"))
}
Scene3DCrankThrow <- function(pin_angle_deg, throw, pin_radius, pin_length, web_thickness, web_radius, counterweight_radius, z, counterweight_span_deg = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  structure(list(pin_angle_deg = pin_angle_deg, throw = throw, pin_radius = pin_radius, pin_length = pin_length, web_thickness = web_thickness, web_radius = web_radius, counterweight_radius = counterweight_radius, z = z, counterweight_span_deg = counterweight_span_deg, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DCrankThrow", "Scene3DGeometry", "list"))
}
Scene3DMeshGeometry <- function(positions, indices, normals = NULL)
  structure(list(positions = .s3d_vec(positions), indices = .s3d_vec(indices), normals = .s3d_vec(normals)), class = c("Scene3DMeshGeometry", "list"))
Scene3DMesh <- function(src, format, bounds_min, bounds_max, geometry = NULL, material = NULL, transform = NULL, glow = NULL, segments = NULL) {
  .s3d_xform(transform)
  if (!is.null(geometry) && !inherits(geometry, "Scene3DMeshGeometry")) .de_fail("geometry must be Scene3DMeshGeometry")
  structure(list(src = src, format = format, bounds = list(min = .s3d_vec(bounds_min), max = .s3d_vec(bounds_max)), geometry = geometry, material = material, transform = transform, glow = glow, segments = segments), class = c("Scene3DMesh", "Scene3DGeometry", "list"))
}
Scene3DDrillSection <- function(view, label = NULL, note = NULL)
  structure(list(view = view, label = label, note = note), class = c("Scene3DDrillSection", "Scene3DDrill", "list"))
Scene3DDrillExploded <- function(assembly, camera = NULL, label = NULL, note = NULL)
  structure(list(assembly = assembly, camera = camera, label = label, note = note), class = c("Scene3DDrillExploded", "Scene3DDrill", "list"))
Scene3DDrillFocus <- function(camera = NULL, label = NULL, note = NULL)
  structure(list(camera = camera, label = label, note = note), class = c("Scene3DDrillFocus", "Scene3DDrill", "list"))
Scene3DFiring <- function(order, glow = NULL) {
  if (is.atomic(order)) order <- as.list(unname(order))
  if (!is.list(order) || !length(order)) .de_fail("firing order must be a non-empty sequence")
  structure(list(order = unname(order), glow = glow), class = c("Scene3DFiring", "list"))
}
Scene3DRevolute <- function(id, parts, origin = NULL, ratio = NULL, phase_deg = NULL, direction = NULL)
  structure(list(id = id, parts = .s3d_strs(parts), origin = .s3d_vec(origin), ratio = ratio, phase_deg = phase_deg, direction = direction), class = c("Scene3DRevolute", "Scene3DJoint", "list"))
Scene3DSliderCrank <- function(id, crank, rod, piston, throw, rod_length, pin_phase_deg, axis_deg, z = NULL, cylinder = NULL)
  structure(list(id = id, crank = crank, rod = rod, piston = piston, throw = throw, rod_length = rod_length, pin_phase_deg = pin_phase_deg, axis_deg = axis_deg, z = z, cylinder = cylinder), class = c("Scene3DSliderCrank", "Scene3DJoint", "list"))
Scene3DFourBar <- function(id, ground, crank_length, coupler_length, rocker_length, crank, coupler, rocker, phase_deg = NULL, direction = NULL, branch = NULL, z = NULL)
  structure(list(id = id, ground = .s3d_pts(ground), crank_length = crank_length, coupler_length = coupler_length, rocker_length = rocker_length, crank = crank, coupler = coupler, rocker = rocker, phase_deg = phase_deg, direction = direction, branch = branch, z = z), class = c("Scene3DFourBar", "Scene3DJoint", "list"))
Scene3DKinematics <- function(joints, rpm = NULL, rate = NULL, cycle_deg = NULL, playing = NULL, rpm_range = NULL, firing = NULL) {
  joints <- .s3d_seq(joints, "Scene3DJoint", "joints must be Scene3DRevolute, Scene3DSliderCrank or Scene3DFourBar")
  if (!is.null(firing) && !inherits(firing, "Scene3DFiring")) .de_fail("firing must be Scene3DFiring")
  structure(list(joints = joints, rpm = rpm, rate = rate, cycle_deg = cycle_deg, playing = playing, rpm_range = .s3d_vec(rpm_range), firing = firing), class = c("Scene3DKinematics", "list"))
}
Scene3DFitAssembly <- function(assembly) structure(list(assembly = assembly), class = c("Scene3DFitAssembly", "list"))
Scene3DFitParts <- function(parts) structure(list(parts = .s3d_strs(parts)), class = c("Scene3DFitParts", "list"))
Scene3DCamera <- function(az_deg = NULL, el_deg = NULL, fit = NULL, zoom = NULL, target = NULL, distance = NULL)
  structure(list(az_deg = az_deg, el_deg = el_deg, fit = fit, zoom = zoom, target = .s3d_vec(target), distance = distance), class = c("Scene3DCamera", "list"))
Scene3DPolygon <- function(points, node = NULL, follow = NULL, style = NULL)
  structure(list(points = .s3d_pts(points), node = node, follow = follow, style = style), class = c("Scene3DPolygon", "Scene3DElement", "list"))
Scene3DPath <- function(subpaths, node = NULL, follow = NULL, style = NULL)
  structure(list(subpaths = lapply(unname(subpaths), .s3d_pts), node = node, follow = follow, style = style), class = c("Scene3DPath", "Scene3DElement", "list"))
Scene3DCircle <- function(center, r, node = NULL, follow = NULL, style = NULL)
  structure(list(center = .s3d_vec(center), r = r, node = node, follow = follow, style = style), class = c("Scene3DCircle", "Scene3DElement", "list"))
Scene3DLine <- function(from_, to, node = NULL, follow = NULL, style = NULL)
  structure(list(from_ = .s3d_vec(from_), to = .s3d_vec(to), node = node, follow = follow, style = style), class = c("Scene3DLine", "Scene3DElement", "list"))
Scene3DPolyline <- function(points, node = NULL, follow = NULL, style = NULL)
  structure(list(points = .s3d_pts(points), node = node, follow = follow, style = style), class = c("Scene3DPolyline", "Scene3DElement", "list"))
Scene3DGroup <- function(children, node = NULL, follow = NULL, style = NULL) {
  children <- .s3d_seq(children, "Scene3DElement", "children must be scene3d 2D elements")
  structure(list(children = children, node = node, follow = follow, style = style), class = c("Scene3DGroup", "Scene3DElement", "list"))
}
Scene3DDimension <- function(from_, to, text, text_at = NULL, text_rotate_deg = NULL, node = NULL, follow = NULL, style = NULL)
  structure(list(from_ = .s3d_vec(from_), to = .s3d_vec(to), text = text, text_at = .s3d_vec(text_at), text_rotate_deg = text_rotate_deg, node = node, follow = follow, style = style), class = c("Scene3DDimension", "Scene3DElement", "list"))
Scene3DArcDimension <- function(center, radius, from_deg, to_deg, text, text_at = NULL, node = NULL, follow = NULL, style = NULL)
  structure(list(center = .s3d_vec(center), radius = radius, from_deg = from_deg, to_deg = to_deg, text = text, text_at = .s3d_vec(text_at), node = node, follow = follow, style = style), class = c("Scene3DArcDimension", "Scene3DElement", "list"))
Scene3DText <- function(at, text, size = NULL, anchor = NULL, weight = NULL, rotate_deg = NULL, bind = NULL, node = NULL, follow = NULL, style = NULL)
  structure(list(at = .s3d_vec(at), text = text, size = size, anchor = anchor, weight = weight, rotate_deg = rotate_deg, bind = bind, node = node, follow = follow, style = style), class = c("Scene3DText", "Scene3DElement", "list"))
Scene3DCallout <- function(text, anchor, label, side = NULL, nodes = NULL, sub = NULL)
  structure(list(text = text, anchor = .s3d_vec(anchor), label = .s3d_vec(label), side = side, nodes = .s3d_strs(nodes), sub = sub), class = c("Scene3DCallout", "list"))
Scene3DView2D <- function(id, title, view_box, elements, subtitle = NULL, camera = NULL, callouts = NULL, title_block = NULL) {
  elements <- .s3d_seq(elements, "Scene3DElement", "elements must be scene3d 2D elements")
  callouts <- .s3d_seq(callouts, "Scene3DCallout", "callouts must be Scene3DCallout")
  structure(list(id = id, title = title, view_box = .s3d_vec(view_box), elements = elements, subtitle = subtitle, camera = camera, callouts = callouts, title_block = .s3d_strs(title_block)), class = c("Scene3DView2D", "list"))
}
Scene3DCounterpart <- function(part, view, nodes, role = NULL, note = NULL)
  structure(list(part = part, view = view, nodes = .s3d_strs(nodes), role = role, note = note), class = c("Scene3DCounterpart", "list"))
Scene3DCounterpartMap <- function(entries) {
  entries <- .s3d_seq(entries, "Scene3DCounterpart", "entries must be Scene3DCounterpart")
  structure(list(entries = entries), class = c("Scene3DCounterpartMap", "list"))
}
Scene3DPart <- function(id, label, parent, material, geometry, kind = NULL, description = NULL, specs = NULL, explode = NULL, explode_label = NULL, drill_down = NULL, ghost = NULL) {
  geometry <- .s3d_seq(geometry, "Scene3DGeometry", "geometry must be a Scene3D primitive")
  specs <- .s3d_seq(specs, "Scene3DSpec", "specs must be Scene3DSpec")
  drill_down <- .s3d_seq(drill_down, "Scene3DDrill", "drill_down must be a Scene3D drill")
  structure(list(id = id, label = label, parent = parent, material = material, geometry = geometry, kind = kind, description = description, specs = specs, explode = .s3d_vec(explode), explode_label = explode_label, drill_down = drill_down, ghost = ghost), class = c("Scene3DPart", "list"))
}
.s3d_map <- function(x, cls, message) {
  if (!is.list(x) || is.null(names(x)) || !length(x) || any(!nzchar(names(x))) || !all(vapply(x, inherits, logical(1), cls))) .de_fail(message)
  x
}
Scene3D <- function(meta, materials, assemblies, parts, cameras, kinematics = NULL, views2d = NULL, counterpart_map = NULL, floor = NULL) {
  if (!inherits(meta, "Scene3DMetaParams")) .de_fail("meta must be Scene3DMetaParams")
  materials <- .s3d_map(materials, "Scene3DMaterialParams", "materials must be a non-empty mapping of Scene3DMaterialParams")
  assemblies <- .s3d_seq(assemblies, "Scene3DAssembly", "assemblies must be a non-empty sequence of Scene3DAssembly")
  if (!length(assemblies)) .de_fail("assemblies must be a non-empty sequence of Scene3DAssembly")
  parts <- .s3d_seq(parts, "Scene3DPart", "parts must be a non-empty sequence of Scene3DPart")
  if (!length(parts)) .de_fail("parts must be a non-empty sequence of Scene3DPart")
  cameras <- .s3d_map(cameras, "Scene3DCamera", "cameras must map names to Scene3DCamera and include home")
  if (!"home" %in% names(cameras)) .de_fail("cameras must map names to Scene3DCamera and include home")
  if (!is.null(kinematics) && !inherits(kinematics, "Scene3DKinematics")) .de_fail("kinematics must be Scene3DKinematics")
  views2d <- .s3d_seq(views2d, "Scene3DView2D", "views2d must be a sequence of Scene3DView2D")
  if (!is.null(counterpart_map) && !inherits(counterpart_map, "Scene3DCounterpartMap")) .de_fail("counterpart_map must be Scene3DCounterpartMap")
  if (!is.null(floor) && !inherits(floor, "Scene3DFloor")) .de_fail("floor must be Scene3DFloor")
  .s3d_obj(format = "DiagramEngineScene3D", version = 1, meta = .s3d_emit(meta), materials = lapply(materials, .s3d_emit), assemblies = lapply(assemblies, .s3d_emit), parts = lapply(parts, .s3d_emit), kinematics = if (is.null(kinematics)) NULL else .s3d_emit(kinematics), cameras = lapply(cameras, .s3d_emit), views2d = if (is.null(views2d)) NULL else lapply(views2d, .s3d_emit), counterpart_map = if (is.null(counterpart_map)) NULL else .s3d_emit(counterpart_map), floor = if (is.null(floor)) NULL else .s3d_emit(floor))
}
ValidateScene3D <- function(scene, node = "node", timeout = 60) {
  if (!is.list(scene)) return(list(ok = FALSE, errors = list(list(severity = "error", path = "", code = "SCHEMA_TYPE", message = "expected a DiagramEngineScene3D record", fix = "build the scene with Scene3D()")), warnings = list()))
  .de_kernel(list(operation = "validateScene3D", scene = scene), node, timeout)
}
.s3d_mesh_format <- function(path, format) {
  if (is.null(format)) {
    ext <- tolower(tools::file_ext(path))
    format <- c(glb = "glb", gltf = "gltf", step = "step", stp = "step")[[ext]]
  }
  if (is.null(format) || !is.character(format) || length(format) != 1L || is.na(format) || !format %in% c("gltf", "glb", "step")) .de_fail("format is required")
  format
}
.s3d_mesh_bytes <- function(path) {
  if (!is.character(path) || length(path) != 1L || is.na(path) || !file.exists(path)) .de_fail("mesh file cannot be read")
  size <- file.info(path)$size
  if (is.na(size)) .de_fail("mesh file cannot be read")
  readBin(path, "raw", size)
}
ImportScene3DMesh <- function(path, format = NULL, scale = 1, buffers = NULL, node = "node", timeout = 60) {
  if (!is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)) .de_fail("path must name a mesh file")
  format <- .s3d_mesh_format(path, format)
  if (!is.numeric(scale) || length(scale) != 1L || is.na(scale) || !is.finite(scale) || scale == 0) .de_fail("scale must be a finite non-zero number")
  payload <- list(operation = "importScene3DMesh", format = format, bytes_base64 = jsonlite::base64_enc(.s3d_mesh_bytes(path)), scale = scale, src = path)
  if (!is.null(buffers)) {
    if (!is.list(buffers) || is.null(names(buffers)) || !length(names(buffers)) || any(!nzchar(names(buffers)))) .de_fail("buffers must map a URI to bytes or a filesystem path")
    payload$buffers_base64 <- lapply(buffers, function(value) {
      if (is.raw(value)) return(jsonlite::base64_enc(value))
      if (is.character(value) && length(value) == 1L && !is.na(value)) return(jsonlite::base64_enc(.s3d_mesh_bytes(value)))
      .de_fail("buffers must map a URI to bytes or a filesystem path")
    })
  }
  result <- .de_kernel(payload, node, timeout)
  geom <- result$mesh$geometry
  mesh <- Scene3DMesh(result$mesh$src, result$mesh$format, result$mesh$bounds$min, result$mesh$bounds$max, geometry = Scene3DMeshGeometry(geom$positions, geom$indices, geom$normals))
  structure(list(mesh = mesh, triangles = result$triangles, unsupported = result$unsupported, source_unit = result$source_unit, unit_basis = result$unit_basis, scale = result$scale), class = c("Scene3DMeshImport", "list"))
}
.s3d_open <- function(source) {
  if (!is.list(source) || is.null(source$version) || length(source$version) != 1L || is.na(source$version) || source$version != 1)
    .de_fail("Unsupported DiagramEngine scene3d")
  source
}
.de_scene3d_names <- c("Scene3D", "Scene3DMetaParams", "Scene3DMaterialParams", "Scene3DAssembly", "Scene3DFloor", "Scene3DPart", "Scene3DSpec", "Scene3DTransformParams", "Scene3DBox", "Scene3DCylinder", "Scene3DTube", "Scene3DRoundedBox", "Scene3DTorus", "Scene3DExtrude", "Scene3DHullExtrude", "Scene3DLathe", "Scene3DCrankThrow", "Scene3DMesh", "Scene3DMeshGeometry", "Scene3DDrillSection", "Scene3DDrillExploded", "Scene3DDrillFocus", "Scene3DKinematics", "Scene3DFiring", "Scene3DRevolute", "Scene3DSliderCrank", "Scene3DFourBar", "Scene3DCamera", "Scene3DFitAssembly", "Scene3DFitParts", "Scene3DView2D", "Scene3DPolygon", "Scene3DPath", "Scene3DCircle", "Scene3DLine", "Scene3DPolyline", "Scene3DGroup", "Scene3DDimension", "Scene3DArcDimension", "Scene3DText", "Scene3DCallout", "Scene3DCounterpart", "Scene3DCounterpartMap", "ValidateScene3D", "ImportScene3DMesh")
