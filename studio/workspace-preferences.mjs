const modes = ["visual", "code", "split", "reference"];
const panes = {splitWidth: 35, referenceWidth: 36, splitHeight: 42, referenceHeight: 28, properties: 28, propertiesHeight: 34};
const docks = ["layers", "shapes", "find", "navigate", "properties", "closed"];
const sectionKeys = ["shape-library", "layers", "ThemeParams", "LayoutParams", "EditorParams",
  "InteractionParams", "ViewportParams", "NodeParams", "NodeStyleParams", "ImageParams",
  "NodeContentParams", "EdgeParams", "EdgeStyleParams", "ports", "metadata"];

export function workspacePreferences(value) {
  const input = value && typeof value === "object" ? value : {};
  const result = {mode: modes.includes(input.mode) ? input.mode : "visual", ...panes, sections: {}};
  for (const key of Object.keys(panes)) {
    if (Number.isFinite(input[key])) result[key] = Math.max(5, Math.min(95, Math.round(input[key])));
  }
  if (docks.includes(input.dock)) result.dock = input.dock;
  for (const key of sectionKeys) {
    if (typeof input.sections?.[key] === "boolean") result.sections[key] = input.sections[key];
  }
  return result;
}
