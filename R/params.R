NodeParams <- function(x = NULL, y = NULL, width = 180, height = 90, shape = "roundrect", parent = NULL, z_index = 0, vertices = list(), sector_start = 0, sector_sweep = 90, sector_inner = 0.7, path = "", clip_path = "") structure(as.list(environment()), class=c("NodeParams","list"))
NodeStyleParams <- function(fill = NULL, color = NULL, border_color = NULL, border_width = 1.5, border_style = "solid", font_size = 14, font_family = NULL, font_weight = 600, opacity = 1, shadow = TRUE, radius = 12, fill_end = NULL, fill_middle = NULL, fill_middle_position = 0.5, fill_angle = 90, fill_opacity = 1, fill_end_opacity = 1, glow_color = NULL, glow_radius = 0, fill_kind = "linear", fill_stops = list(), pattern_path = "", pattern_size = 12, pattern_color = NULL, pattern_opacity = 0.35, mask_path = "", halo_color = NULL, halo_radius = 0, shadow_x = 0, shadow_y = 0, shadow_radius = 0, shadow_color = NULL, stroke_end = NULL, label_angle = 0) structure(as.list(environment()), class=c("NodeStyleParams","list"))
EdgeParams <- function(direction = "directed", routing = "curve", arrowhead = "triangle", arrow_size = 8, source_port = NULL, target_port = NULL, z_index = 0, label_offset_x = 0, label_offset_y = 0, waypoints = list()) structure(as.list(environment()), class=c("EdgeParams","list"))
EdgeStyleParams <- function(color = NULL, width = 2, dash = "solid", font_size = 12, font_family = NULL, opacity = 1, glow_color = NULL, glow_radius = 0, halo_color = NULL, halo_radius = 0, stroke_end = NULL, label_color = NULL) structure(as.list(environment()), class=c("EdgeStyleParams","list"))
ImageParams <- function(src = "", alt = "", fit = "contain") structure(as.list(environment()), class=c("ImageParams","list"))
Port <- function(id, side = "right", offset = 0.5, label = "", direction = "both", value_type = "", max_connections = NULL) structure(as.list(environment()), class=c("Port","list"))
ThemeParams <- function(mode = "paper", accent = NULL, background = NULL, foreground = NULL, muted = NULL, grid_color = NULL, font_family = "Inter,system-ui,sans-serif", node_background = NULL, selection_color = NULL) structure(as.list(environment()), class=c("ThemeParams","list"))
LayoutParams <- function(algorithm = "dagre", direction = "LR", gap = 40, rank_gap = 80, columns = 3, snap = TRUE, grid = 20, fit_groups = TRUE, padding = 28, header = 40) structure(as.list(environment()), class=c("LayoutParams","list"))
EditorParams <- function(editable = TRUE, toolbar = TRUE, inspector = TRUE, minimap = TRUE, height = 680, palette = TRUE, grid_visible = TRUE, guides = TRUE) structure(as.list(environment()), class=c("EditorParams","list"))
InteractionParams <- function(min_zoom = 0.15, max_zoom = 3, pan = TRUE, selection = TRUE, connectable = TRUE) structure(as.list(environment()), class=c("InteractionParams","list"))
ViewportParams <- function(x = 0, y = 0, zoom = 1) structure(as.list(environment()), class=c("ViewportParams","list"))
BpmnParams <- function(role = NULL, gateway_direction = NULL, default_flow = NULL, condition = NULL, documentation = NULL, duration = NULL) structure(as.list(environment()), class=c("BpmnParams","list"))
NodeContentParams <- function(kind = "plain", details = "", footer = "", stereotype = "") structure(as.list(environment()), class=c("NodeContentParams","list"))
.de_slide_whole <- function(value, name, positive=FALSE, code="SLIDES_FRAME") {
 if(is.logical(value)||length(value)!=1L||is.na(value)||!is.numeric(value)||!is.finite(value)||value!=trunc(value)||value<0||(positive&&value<=0))
  stop(paste0(code,": ",name," must be a whole-number EMU ",if(positive)"greater than 0" else "greater than or equal to 0"),call.=FALSE)
 value
}
PptxFrameParams <- function(left, top, width, height) {
 left <- .de_slide_whole(left,"left");top <- .de_slide_whole(top,"top");width <- .de_slide_whole(width,"width",TRUE);height <- .de_slide_whole(height,"height",TRUE)
 structure(list(left=left,top=top,width=width,height=height),class=c("PptxFrameParams","list"))
}
SlideExportParams <- function(fallback="picture", picture=NULL, title=FALSE, caption=FALSE, alt_text=NULL, values="display", sidecar=TRUE) {
 if(!is.character(fallback)||length(fallback)!=1L||!fallback %in% c("picture","refuse"))stop("SLIDES_UNSUPPORTED: fallback must be picture or refuse",call.=FALSE)
 if(!is.null(picture)&&(!is.character(picture)||length(picture)!=1L||is.na(picture)))stop("SLIDES_PICTURE_REQUIRED: picture must be a PNG path or omitted",call.=FALSE)
 if(!is.logical(title)||length(title)!=1L||is.na(title)||!is.logical(caption)||length(caption)!=1L||is.na(caption)||!is.logical(sidecar)||length(sidecar)!=1L||is.na(sidecar))stop("SLIDES_UNSUPPORTED: title, caption and sidecar must be booleans",call.=FALSE)
 if(!is.null(alt_text)&&(!is.character(alt_text)||length(alt_text)!=1L||is.na(alt_text)))stop("SLIDES_UNSUPPORTED: alt_text must be text or omitted",call.=FALSE)
 if(!is.character(values)||length(values)!=1L||!values %in% c("display","exact"))stop("SLIDES_UNSUPPORTED: values must be display or exact",call.=FALSE)
 structure(as.list(environment()),class=c("SlideExportParams","list"))
}
SlideTargetParams <- function(path, index) {
 if(!is.character(path)||length(path)!=1L||is.na(path)||!grepl("\\.pptx$",path,ignore.case=TRUE))stop("SLIDES_TARGET: path must be a .pptx file",call.=FALSE)
 index <- .de_slide_whole(index,"index",code="SLIDES_TARGET")
 structure(list(path=path,index=index),class=c("SlideTargetParams","list"))
}
