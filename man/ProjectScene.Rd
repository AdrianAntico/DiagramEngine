\name{ProjectScene}
\alias{ProjectScene}
\alias{ProjectionParams}
\alias{ProjectionLightParams}
\alias{ProjectionMaterialParams}
\alias{ProjectionShadowParams}
\alias{ProjectionEmitterParams}
\alias{SpatialPart}
\alias{SurfaceParams}
\alias{EquipmentParams}
\alias{CircuitParams}
\alias{InstrumentParams}
\alias{ProjectedRoute}
\alias{SurfacePort}
\alias{SurfaceWaypoint}
\title{Project editable technical scene components}
\description{Generate or reproject native editable nodes using the bundled Node.js kernel.}
\usage{
ProjectScene(parts, projection = ProjectionParams(), document = NULL,
  node = "node", timeout = 60, routes = NULL)
ProjectedRoute(id, source, target, points = list(), color = "#71E5FF", width = 2,
  parent = NULL, surface_points = list(), glow = 0, end_color = NULL)
SurfacePort(id, face, uv, color = "#79E7FF")
SurfaceWaypoint(part, face, uv)
ProjectionParams(mode = "isometric", azimuth = 45, elevation = 35.26438968,
  zoom = 1, distance = 1000, origin = c(0, 0), focus = c(0, 0, 0),
  occlusion = "painter", layer = 0, layer_step = 1, lighting = NULL)
ProjectionLightParams(direction = c(0.36, 0.45, 0.82), ambient = 0.53,
  diffuse = 0.47, emitters = list(), shadow = NULL)
ProjectionMaterialParams(reflection = 0.34, rim = 0.52, opacity = 1, tint = "#CCEFFF")
ProjectionShadowParams(elevation = 0, color = "#07111F", opacity = 0.4, layer = 160)
ProjectionEmitterParams(position, radius, color = "#79E7FF", intensity = 1, parent = NULL)
SpatialPart(id, position = c(0, 0, 0), size = c(80, 80, 80),
  rotation = c(0, 0, 0), scale = c(1, 1, 1), parent = NULL, label = "",
  kind = "solid", material = "#466E9D", outline = "#78CAED",
  attachments = list(), equipment = NULL, depth_bias = 0, visibility = "camera",
  circuits = list(), finish = NULL, surface_ports = list())
CircuitParams(id, face, rect, branches = 4, color = "#57D9EC")
SurfaceParams(id, face, rect, label = "", fill = "#183453",
  outline = "#83D5FF", label_angle = 0, path = "", fill_opacity = 1)
EquipmentParams(kind = "compute", bays = 6, face = "front",
  bay_kinds = character(), waveform = numeric(), waveform_domain = c(0, 1),
  bay_gap = 0.28, panel_fill = "#203957", bay_inset = 0.12, recess = 0,
  bay_depth = 0, module_scale = c(1, 1), displays = list())
InstrumentParams(bay, kind, values = numeric(), domain = c(0, 1), text = "",
  color = "#80E8FF")
}
\arguments{
\item{parts}{List of SpatialPart records.}
\item{routes}{Optional list of ProjectedRoute records.}
\item{source,target}{Native endpoint identities.}
\item{points}{List of finite three-axis waypoints. When a route names a surface port, the projected point is automatically inserted at the respective end.}
\item{surface_ports}{Typed, named face-local connection sites. A route addresses a site by the solid ID followed by a dot and the site ID.}
\item{glow,end_color}{Optional native route glow radius and terminal color. Hidden spans retain their place in the color progression.}
\item{surface_points}{Alternative typed surface waypoints. Repeat a shared coordinate on both faces at a seam.}
\item{part,uv}{Solid part identity and two normalized face coordinates.}
\item{color,width}{Visible route stroke or instrument color, and route width.}
\item{circuits,branches}{Typed surface circuit motifs and the number of branches per motif.}
\item{displays}{List of InstrumentParams records, one per selected bay.}
\item{bay,values,domain,text}{One-based bay index, supplied values, increasing scale and optional literal display text. Instrument kinds are gauge, counter, status and waveform.}
\item{projection}{Camera configuration.}
\item{finish,reflection,rim,opacity,tint}{Optional native face finish with bounded reflection, edge highlight and translucency.}
\item{shadow,layer,elevation}{Optional directional cast shadow on a horizontal world plane. The same layer and elevation names also configure camera layering and pitch.}
\item{emitters,radius,intensity}{Typed world-space point lights, finite radius, and strength from zero to one.}
\item{lighting,direction,ambient,diffuse}{Optional directional illumination, nonzero world vector, and ambient and diffuse factors whose sum is at most one.}
\item{document}{Optional existing native diagram to reproject.}
\item{node,timeout}{Bundled kernel launcher and timeout.}
\item{mode}{Isometric, oblique, or perspective projection.}
\item{azimuth}{Camera angles in degrees.}
\item{zoom,distance}{Positive projection scale and perspective distance.}
\item{occlusion}{Use painter ordering or clip opaque convex projected surfaces against foreground solids.}
\item{layer_step}{Center and positive increment of the projected face layer range in the native diagram.}
\item{origin,focus}{Diagram origin and spatial camera target.}
\item{id,parent}{Stable string ID and optional parent part ID.}
\item{position,size,rotation,scale}{Three-axis local transform and dimensions.}
\item{label,fill,material,outline,label_angle}{Editable literal label and surface paint.}
\item{kind}{Solid, group, or junction part, equipment profile, or instrument kind.}
\item{attachments,equipment}{Typed optional surface attachments and equipment.}
\item{depth_bias,visibility}{Authored painter offset and camera or all face visibility.}
\item{face,rect}{Named face and normalized left, top, width, and height.}
\item{path,fill_opacity}{Optional normalized face-local vector path and fill opacity.}
\item{bays}{Number of equipment bays, from one to twelve.}
\item{bay_kinds}{Optional equipment kind for each bay.}
\item{waveform,waveform_domain}{Optional supplied readings for power bays and their increasing domain.}
\item{bay_gap,panel_fill}{Gap as a fraction of bay pitch and the panel fill color.}
\item{bay_depth,module_scale}{Physical inset as a fraction of the cuboid depth and independent horizontal and vertical scale for tray modules.}
\item{bay_inset,recess}{Normalized side inset and editable recess shading fraction.}
}
\value{A node and edge collection, or an updated native diagram.}
