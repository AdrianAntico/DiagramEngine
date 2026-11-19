const profile = (name, summary, mode, colors, type, radius, gap) => {
  const [background, ink, accent, border, group, technical, note, grid] = colors;
  const [body_size, scale, font_family, heading_family] = type;
  const surface = (fill, border_color = border) =>
    ({fill, color: ink, border_color, radius, shadow: false});
  return {
    name, summary,
    theme: {mode, background, foreground: ink, accent, grid_color: grid, node_background: technical, font_family},
    styles: {
      node_style: surface(technical),
      group_style: {...surface(group, accent), border_width: 1.6},
      technical_style: {...surface(technical, accent), border_width: 1.8},
      note_style: {...surface(note), border_style: "dashed"},
      edge_style: {color: accent, width: 2.2},
    },
    typography: {body_size, scale, font_family, heading_family},
    spacing: {gap, rank_gap: gap + 32, padding: 24, header: 42},
  };
};

export const designProfiles = {
  editorial: profile("Editorial", "Warm paper, quiet notes, and serif headings.", "executive",
    ["#FBF7EF", "#2A3040", "#324D71", "#8C8390", "#F0E6D7", "#FFFDFA", "#FCF0D4", "#E7DCCB"],
    [16, 1.28, "Arial", "Georgia"], 10, 36),
  systems: profile("Systems blue", "Cool technical panels, compact labels, and clear links.", "executive",
    ["#F0F5FA", "#10263D", "#194E7D", "#7E9DB9", "#DCEAF6", "#FFFFFF", "#E7F1F9", "#CBDCEB"],
    [15, 1.20, "Segoe UI", "Segoe UI"], 6, 30),
  night: profile("Signal dark", "Dark teal surfaces with light labels and sea-glass links.", "ink",
    ["#111F2B", "#EAF5FB", "#89D9CD", "#62899B", "#1E3445", "#182B37", "#274451", "#263847"],
    [16, 1.20, "Segoe UI", "Segoe UI"], 8, 37),
  print: profile("Monochrome", "Quiet grayscale frames for print and documents.", "minimal-technical",
    ["#FFFFFF", "#20242B", "#3C4753", "#85909B", "#E9EDF0", "#FFFFFF", "#F3F4F5", "#E4E7EA"],
    [16, 1.18, "Arial", "Arial"], 3, 34),
};

export function designSettings(id, options) {
  if (typeof id !== "string" || !Object.hasOwn(designProfiles, id))
    throw Error("Choose a Studio design profile.");
  if (!options || Object.keys(options).sort().join(",") !== "body,keepSurfaces,scale,spacing" ||
      !Number.isFinite(options.body) || !Number.isFinite(options.scale) ||
      typeof options.keepSurfaces !== "boolean" || typeof options.spacing !== "boolean")
    throw Error("Enter a body size and heading scale.");
  const {theme, styles, typography, spacing} = designProfiles[id];
  return {
    ...(options.keepSurfaces ? {} : {theme, ...styles}),
    typography: {...typography, body_size: options.body, scale: options.scale},
    ...(options.spacing ? {spacing} : {}),
  };
}
