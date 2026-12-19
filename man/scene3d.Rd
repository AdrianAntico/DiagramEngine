\name{Scene3D}
\alias{Scene3D}
\alias{Scene3DMetaParams}
\alias{Scene3DMaterialParams}
\alias{Scene3DAssembly}
\alias{Scene3DFloor}
\alias{Scene3DPart}
\alias{Scene3DSpec}
\alias{Scene3DTransformParams}
\alias{Scene3DBox}
\alias{Scene3DCylinder}
\alias{Scene3DTube}
\alias{Scene3DRoundedBox}
\alias{Scene3DTorus}
\alias{Scene3DExtrude}
\alias{Scene3DHullExtrude}
\alias{Scene3DLathe}
\alias{Scene3DCrankThrow}
\alias{Scene3DMesh}
\alias{Scene3DMeshGeometry}
\alias{Scene3DDrillSection}
\alias{Scene3DDrillExploded}
\alias{Scene3DDrillFocus}
\alias{Scene3DKinematics}
\alias{Scene3DFiring}
\alias{Scene3DRevolute}
\alias{Scene3DSliderCrank}
\alias{Scene3DFourBar}
\alias{Scene3DCamera}
\alias{Scene3DFitAssembly}
\alias{Scene3DFitParts}
\alias{Scene3DView2D}
\alias{Scene3DPolygon}
\alias{Scene3DPath}
\alias{Scene3DCircle}
\alias{Scene3DLine}
\alias{Scene3DPolyline}
\alias{Scene3DGroup}
\alias{Scene3DDimension}
\alias{Scene3DArcDimension}
\alias{Scene3DText}
\alias{Scene3DCallout}
\alias{Scene3DCounterpart}
\alias{Scene3DCounterpartMap}
\alias{ValidateScene3D}
\alias{ImportScene3DMesh}
\title{Author an interactive scene3d diagram}
\description{
Build a \code{DiagramEngineScene3D} record (format version 1). \code{Scene3D()} returns the plain record. \code{ValidateScene3D()} asks the shared Node kernel for \code{{ok, errors, warnings}} and does not stop on an invalid scene. \code{Save()} writes the canonical JSON. \code{Export()} to HTML compiles the offline WebGL2 view through that same kernel and writes nothing when validation fails. This record is not a \code{ProjectScene} and it is not a native diagram.
}
\usage{
Scene3D(meta, materials, assemblies, parts, cameras, kinematics = NULL,
  views2d = NULL, counterpart_map = NULL, floor = NULL)
ValidateScene3D(scene, node = "node", timeout = 60)
Scene3DMeshGeometry(positions, indices, normals = NULL)
ImportScene3DMesh(path, format = NULL, scale = 1, buffers = NULL,
  node = "node", timeout = 60)
Scene3DMetaParams(id, title, units = "mm", subtitle = NULL, theme = NULL,
  description = NULL, xray = NULL)
Scene3DMaterialParams(color, metal = NULL, gloss = NULL, spec = NULL)
Scene3DPart(id, label, parent, material, geometry, kind = NULL,
  description = NULL, specs = NULL, explode = NULL, explode_label = NULL,
  drill_down = NULL, ghost = NULL)
Scene3DTransformParams(translate = NULL, rotate_deg = NULL, scale = NULL)
Scene3DKinematics(joints, rpm = NULL, rate = NULL, cycle_deg = NULL,
  playing = NULL, rpm_range = NULL, firing = NULL)
Scene3DCamera(az_deg = NULL, el_deg = NULL, fit = NULL, zoom = NULL,
  target = NULL, distance = NULL)
Scene3DView2D(id, title, view_box, elements, subtitle = NULL, camera = NULL,
  callouts = NULL, title_block = NULL)
Scene3DCounterpartMap(entries)
}
\arguments{
\item{id, title, subtitle, description}{Stable identifier, display title and optional descriptive text.}
\item{units, theme, xray}{Scene length unit, display theme and X-ray setting.}
\item{color, metal, gloss, spec}{Surface color, metallic appearance, gloss and specular settings.}
\item{label, parent, material, geometry, kind}{Part name, containing assembly ID, material key, geometry record and optional part kind.}
\item{specs, explode, explode_label, drill_down, ghost}{Part specifications, exploded-view displacement and caption, inspection settings and ghost display.}
\item{translate, rotate_deg}{Translation vector and rotation in degrees about each axis.}
\item{joints, rpm, rate, cycle_deg, playing, rpm_range, firing}{Joint definitions, speed in revolutions per minute, playback rate, cycle angle, initial playback flag, speed limits and firing schedule.}
\item{az_deg, el_deg, fit, zoom, target, distance}{Camera azimuth and elevation in degrees, framing rule, magnification, aim point and viewing distance.}
\item{view_box, elements, camera, callouts, title_block}{Sheet bounds, drawing elements, associated camera, annotations and title block.}
\item{entries}{Links between 3D parts and their 2D counterparts.}
\item{meta}{A \code{Scene3DMetaParams} value.}
\item{materials}{A named list of \code{Scene3DMaterialParams}.}
\item{assemblies}{A list of \code{Scene3DAssembly} values. The first may omit \code{parent}.}
\item{parts}{A list of \code{Scene3DPart} values.}
\item{cameras}{A named list of \code{Scene3DCamera} values, including \code{home}.}
\item{kinematics}{An optional \code{Scene3DKinematics} value.}
\item{views2d}{An optional list of \code{Scene3DView2D} values.}
\item{counterpart_map}{An optional \code{Scene3DCounterpartMap}. It is the only link between a 3D part and 2D nodes.}
\item{floor}{An optional \code{Scene3DFloor}.}
\item{scene}{A \code{DiagramEngineScene3D} record.}
\item{node}{Node.js 18+ executable. The default is \code{"node"}.}
\item{timeout}{Seconds to allow the kernel.}
\item{positions}{Flat XYZ coordinates of a loaded mesh.}
\item{indices}{Triangle indices, three per triangle.}
\item{normals}{Optional flat XYZ normals, one per position.}
\item{path}{Mesh file. \code{src} on the returned mesh is this string.}
\item{format}{\code{gltf}, \code{glb}, or \code{step}. Omitted, it is inferred from \code{.gltf}, \code{.glb}, \code{.step}, or \code{.stp}.}
\item{scale}{Finite non-zero multiplier for positions. The default \code{1} leaves file numbers unchanged.}
\item{buffers}{Named list of glTF buffer URIs. Each value is raw bytes or a file path.}
}
\details{
Angles are degrees, measured from +Y toward +X. \code{rotate_deg} is applied as T · Rz · Ry · Rx · S. Coordinates are right-handed, Y up. The envelope \code{de3d.scene3d} is not accepted. \code{Code()} regenerates these constructors in R or Python through one kernel emitter. Argument names and order match. A field that cannot be expressed raises and names that field. \code{Render()} does not embed this record. \code{Export()} writes the offline HTML view, and writes the 2D sheets as SVG, PDF, or editable PowerPoint. A mesh whose file is not loaded is a quiet reserved volume of its bounds, in the part material, with a thin edge. \code{ImportScene3DMesh()} reads glTF 2.0, GLB, and tessellated STEP into \code{Scene3DMeshGeometry}. Compile does not read \code{src}. Exact B-rep, NURBS, and CSG are not converted.
}
\examples{
scene <- Scene3D(
  meta = Scene3DMetaParams(id = "demo", title = "Demo", units = "mm"),
  materials = list(steel = Scene3DMaterialParams(color = "#9da3ab", metal = 0.9, gloss = 80)),
  assemblies = list(Scene3DAssembly("root", "Demo")),
  parts = list(Scene3DPart("shaft", "Shaft", "root", "steel",
    list(Scene3DCylinder(10, -50, 50)))),
  cameras = list(home = Scene3DCamera(35, 20)))
source <- Code(scene, "r", "concise")
stopifnot(grepl("Scene3DCylinder", source, fixed = TRUE))
env <- new.env(parent = globalenv())
eval(parse(text = source), envir = env)
original <- tempfile(fileext = ".json")
rebuilt <- tempfile(fileext = ".json")
Save(scene, original)
Save(env$scene, rebuilt)
stopifnot(identical(
  readBin(original, "raw", file.info(original)$size),
  readBin(rebuilt, "raw", file.info(rebuilt)$size)))
}
\seealso{\code{\link{ProjectScene}}, \code{\link{Save}}, \code{\link{Export}}, \code{\link{Open}}}
\keyword{utilities}
