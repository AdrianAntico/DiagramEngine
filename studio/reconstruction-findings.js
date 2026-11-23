export const findingGroups = {
  relationships: "Connections",
  objects: "Shapes and groups",
  labels: "Labels",
  appearance: "Appearance",
};

const observations = {
  grouping_differs: ["objects", "Check the object's group"],
  enclosure_missing: ["objects", "Check the missing enclosure"],
  enclosure_membership_unverified: ["objects", "Check which shapes belong in this enclosure"],
  enclosure_render_unverified: ["objects", "Check the enclosure outline"],
  incorrect_segmentation: ["objects", "Check whether this shape is two separate objects"],
  unsupported_spanning_object: ["objects", "Check the outline spanning these shapes"],
  region_unmatched: ["objects", "Check for a missing shape"],
  outline_bounds_differ: ["objects", "Check the shape's position or size"],
  shape_differs: ["objects", "Check the shape's outline"],
  extra_rendered_region: ["objects", "Check for an extra shape"],
  rendered_text_differs: ["labels", "Check the recognized text"],
  source_text_unresolved: ["labels", "Read the unclear source text"],
  heading_missing: ["labels", "Check for a missing page heading"],
  heading_render_unverified: ["labels", "Check the page heading against the original"],
  glyph_footprint_differs: ["labels", "Check the text size and line breaks"],
  connection_caption_differs: ["labels", "Check the connection label"],
  connection_direction_differs: ["relationships", "Check the connection direction"],
  connection_unmatched: ["relationships", "Check for a missing connection"],
  arrowhead_differs: ["relationships", "Check the arrowhead"],
  arrow_span_differs: ["relationships", "Check the arrowhead size"],
  extra_rendered_connection: ["relationships", "Check for an extra connection"],
  source_stroke_unresolved: ["relationships", "Check the unrecognized line"],
  source_crossing_unresolved: ["relationships", "Check whether these lines cross or join"],
  fill_color_differs: ["appearance", "Check the fill color"],
  stroke_color_differs: ["appearance", "Check the outline color"],
};

function objectGroup(kind, metadata) {
  if (kind === "edges") return metadata.reconstructionReviewScope === "caption" ? "labels" : "relationships";
  return "labels";
}

function observationBounds(evidence) {
  if (Array.isArray(evidence?.bounds) && evidence.bounds.length === 4 &&
      evidence.bounds.every(Number.isFinite) && evidence.bounds[2] > 0 && evidence.bounds[3] > 0) return evidence.bounds;
  const path = evidence?.stroke?.path;
  if (!Array.isArray(path) || !path.length || !path.every(point => Array.isArray(point) &&
      point.length === 2 && point.every(Number.isFinite))) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [x, y] of path) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return [left, top, Math.max(1, right - left), Math.max(1, bottom - top)];
}

function crossingRouteDescriptions(evidence, nodes) {
  const descriptions = new Set();
  if (!Array.isArray(evidence?.straight_through)) return descriptions;
  for (const route of evidence.straight_through.slice(0, 2)) {
    if (!Array.isArray(route?.ends) || route.ends.length !== 2) continue;
    const [first, last] = route.ends;
    if (typeof first?.arrowhead !== "boolean" || typeof last?.arrowhead !== "boolean" ||
        !(first.arrowhead || last.arrowhead) || first.region === last.region) continue;
    const a = nodes.get(first.region)?.label;
    const b = nodes.get(last.region)?.label;
    if (typeof a !== "string" || typeof b !== "string" || !a.trim() || !b.trim()) {
      descriptions.add("Follow the lines in the original image to verify any unnamed endpoints.");
    } else if (a.trim() === b.trim()) {
      descriptions.add("Follow the lines in the original image to distinguish endpoints with the same name.");
    } else if (first.arrowhead && last.arrowhead) {
      descriptions.add(`Possible two-way route between “${a}” and “${b}”.`);
    } else {
      const [start, end] = first.arrowhead ? [b, a] : [a, b];
      descriptions.add(`Possible route from “${start}” to “${end}”.`);
    }
  }
  return descriptions;
}

export function collectReconstructionFindings(diagram, choices = []) {
  const findings = new Map(), reviewed = new Set();
  const objects = {nodes: new Map(), edges: new Map()};
  const confirmedRoutes = new Set((diagram?.edges ?? []).map(edge => edge.metadata?.reconstructionConfirmedRoute));
  const confirmedOutlines = new Set((diagram?.nodes ?? []).map(node => node.metadata?.reconstructionConfirmedOutline));
  const routesByFinding = new Map();
  for (const choice of choices) {
    if (!routesByFinding.has(choice.findingId)) routesByFinding.set(choice.findingId, []);
    routesByFinding.get(choice.findingId).push(choice);
  }
  const optimization = diagram?.metadata?.reconstruction?.optimization;
  const report = optimization && typeof optimization === "object" && !Array.isArray(optimization) ? optimization : null;
  const ledger = Array.isArray(report?.ledger) ? report.ledger : [];
  const counts = Object.fromEntries(Object.keys(findingGroups).map(group => [group, 0]));
  const add = (key, group, kind, object) => {
    if (!findings.has(key)) findings.set(key, {key, group, kind, object, observations: []});
    return findings.get(key);
  };
  for (const kind of ["nodes", "edges"]) {
    for (const object of diagram?.[kind] ?? []) {
      objects[kind].set(object.id, object);
      const metadata = object.metadata ?? {}, note = metadata.reconstructionUncertainty;
      if (!note && !metadata.reconstructionReviewHistory?.length) continue;
      const group = objectGroup(kind, metadata);
      const key = JSON.stringify([group, kind, object.id]);
      if (typeof note === "string" && note.trim() && note.length <= 600)
        add(key, group, kind, object).note = note;
      else if (Array.isArray(metadata.reconstructionReviewHistory) &&
               metadata.reconstructionReviewHistory.some(entry => ["accepted", "label", "connection"].includes(entry?.resolution)))
        reviewed.add(key);
    }
  }
  const titles = new Map(), titleCounts = new Map();
  if (choices.length) for (const {id,label} of objects.nodes.values()) {
    const title = label?.split(/\r?\n/,1)[0].trim() || JSON.stringify(id);
    titles.set(id,title);
    titleCounts.set(title,(titleCounts.get(title) ?? 0) + 1);
  }
  const routeTitle = id => {
    const title = titles.get(id) ?? JSON.stringify(id);
    return titleCounts.get(title) > 1 ? title + " (" + JSON.stringify(id) + ")" : title;
  };
  for (const [index, item] of ledger.entries()) {
    if (typeof item?.code !== "string" || !Object.hasOwn(observations, item.code)) continue;
    const [group, text] = observations[item.code];
    const kind = item.target?.kind === "node" ? "nodes" : item.target?.kind === "edge" ? "edges" : null;
    const object = objects[kind]?.get(item.target.id);
    const outline = item.code === "region_unmatched" && item.target == null && typeof item.id === "string" &&
      item.source_evidence?.kind === "unresolved_rounded_outline";
    if (outline && confirmedOutlines.has(item.id)) continue;
    const key = kind ? JSON.stringify([group, kind, item.target.id]) : JSON.stringify([group, index]);
    if (reviewed.has(key)) continue;
    const measuredRoutes = item.code === "source_crossing_unresolved" ? routesByFinding.get(item.id) : undefined;
    const availableRoutes = measuredRoutes?.filter(route => !confirmedRoutes.has(route.id));
    if (availableRoutes && !availableRoutes.length &&
        measuredRoutes.length === item.source_evidence?.straight_through?.length) continue;
    const finding = add(key, group, kind, object);
    if (outline) finding.outlineId = item.id;
    if (!finding.observations.includes(text)) finding.observations.push(text);
    if (item.code === "source_crossing_unresolved") {
      if (availableRoutes) finding.routeChoices = availableRoutes.map(route => ({
        ...route, sourceLabel:routeTitle(route.source), targetLabel:routeTitle(route.target),
      }));
      if (!measuredRoutes || measuredRoutes.length !== item.source_evidence?.straight_through?.length) {
        for (const route of crossingRouteDescriptions(item.source_evidence, objects.nodes))
          if (!finding.observations.includes(route)) finding.observations.push(route);
      }
    }
    finding.sourceBounds ??= observationBounds(item.source_evidence);
  }
  const ordered = [];
  for (const group of Object.keys(findingGroups)) {
    const section = [...findings.values()].filter(finding => finding.group === group);
    section.sort((a, b) => Number(Boolean(b.note)) - Number(Boolean(a.note)));
    counts[group] = section.length;
    ordered.push(...section);
  }
  return {findings: ordered, counts, report, observationCount: ledger.length};
}
