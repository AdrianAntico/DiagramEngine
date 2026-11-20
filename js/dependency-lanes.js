import {clone, defaultSides, edgePath, edgePorts, key, labelMeasure, positions, routeContext, svgCaptionPadding, theme, validate} from './model';

const rowClearance = 12;
const terminalClearance = 22;
const opposite = {left:'right', right:'left'};
export const dependencyLaneVariants = ['lanes','columns','catalog-columns','catalog-lanes'];

function cardPort(node, edge, role) {
 const name = edge.EdgeParams[role + '_port'];
 if (name === null) return {side:defaultSides('LR')[role === 'source' ? 0 : 1], offset:.5};
 return node.ports.find(port => port.id === name);
}

function wingRows(items, variant) {
 if (variant === 'lanes' || items.length < 6) return [items];
 // Put wider caption plates in one column so both column gaps do not have
 // to accommodate the same longest label. Use the native order in each.
 const ranked = [...items].sort((a,b) => b.caption.width - a.caption.width || a.order - b.order);
 const middle = Math.ceil(ranked.length / 2);
 return [ranked.slice(0,middle), ranked.slice(middle)].map(rows => rows.sort((a,b) => a.order - b.order));
}

function placeWing(items, sign, variant, clearance) {
 if (!items.length) return {height:0};
 const rails = Math.max(2.5, ...items.map(item => item.edge.EdgeStyleParams.width + .5));
 const columns = wingRows(items, variant);
 let height = 0, width = 16 + Math.floor(items.length / 2) * rails;
 const passingClearance = Math.max(...items.map(({node,port,caption}) => {
  const h = node.NodeParams.height;
  return Math.max(port.offset * h, (1-port.offset) * h, caption.height / 2);
 })) + clearance;
 for (const [column, rows] of columns.entries()) {
  const corridor = Math.ceil(Math.max(...rows.map(item => item.caption.width))) + 2 * terminalClearance;
  const cards = Math.max(...rows.map(item => item.node.NodeParams.width));
  width += corridor;
  let cursor = 0;
  for (const [row,item] of rows.entries()) {
   const g = item.node.NodeParams;
   const above = Math.max(item.port.offset * g.height, item.caption.height / 2);
   const below = Math.max((1-item.port.offset) * g.height, item.caption.height / 2);
   // Far-column routes pass through the empty gaps between near cards.
   const center = columns.length === 1 ? cursor + above : passingClearance * (1 + row * 2 + column);
   g.x = sign === 1 ? width : -width - g.width;
   g.y = center - item.port.offset * g.height;
   cursor = center + below + clearance;
   height = Math.max(height, center + below);
  }
  width += cards;
 }
 return {height,rails};
}

// A candidate for derived publication pages with one labeled hub and distinct
// leaves. Use the native route and label model so SVG, the editor and Office
// can all keep the same edge identities and attachment records.
export function arrangeDependencyLanes(document, frame, {variant='lanes'}={}) {
 if (!dependencyLaneVariants.includes(variant)) return null;
 const {nodes,edges} = document;
 const catalog = variant.startsWith('catalog-');
 if (edges.length < (catalog ? 1 : 2) || edges.length > 32 || (!catalog && !edges.some(edge => edge.label)) ||
     !document.EditorParams.editable ||
     edges.some(edge => key(edge.source) === key(edge.target) || edge.EdgeParams.waypoints.length) ||
     nodes.some(node => node.NodeParams.parent !== null ||
      !['rectangle','roundrect'].includes(node.NodeParams.shape))) return null;
 const hubKey = [edges[0].source,edges[0].target].map(key).find(id =>
  edges.every(edge => key(edge.source) === id || key(edge.target) === id));
 if (hubKey === undefined) return null;
 const leaves = edges.map(edge => key(edge.source) === hubKey ? key(edge.target) : key(edge.source));
 const leafKeys = new Set(leaves);
 if (leafKeys.size !== edges.length || nodes.length > leaves.length + 3) return null;

 const candidate = clone(document);
 candidate.LayoutParams = {...candidate.LayoutParams, algorithm:'grid', direction:'LR'};
 const index = new Map(candidate.nodes.map(node => [key(node.id),node]));
 const hub = index.get(hubKey), center = hub.NodeParams;
 const font = theme(candidate).font;
 const wings = [[],[]];
 for (const [order,edge] of candidate.edges.entries()) {
  const role = key(edge.source) === hubKey ? 'source' : 'target';
  const leafRole = role === 'source' ? 'target' : 'source';
  const node = index.get(leaves[order]);
  const hubPort = cardPort(hub,edge,role), port = cardPort(node,edge,leafRole);
  if (opposite[hubPort.side] !== port.side) return null;
  const s = edge.EdgeStyleParams;
  const caption = edge.label ? labelMeasure(edge.label,s.font_size,s.font_family || font) : {width:0,height:0};
  wings[hubPort.side === 'left' ? 0 : 1].push({edge,node,role,port,caption,order});
 }
 const extents = wings.map((items, side) => placeWing(items, side === 0 ? -1 : 1,
  variant.replace('catalog-', ''), catalog ? 8 : rowClearance));
 const height = Math.max(center.height,...extents.map(extent => extent.height));
 center.x = 0;
 center.y = (height - center.height) / 2;
 for (const [side,items] of wings.entries()) {
  const dy = (height - extents[side].height) / 2;
  for (const {node} of items) {
   node.NodeParams.y += dy;
   if (side === 1) node.NodeParams.x += center.width;
  }
 }
 const outline = candidate.nodes.filter(node => key(node.id) !== hubKey && !leafKeys.has(key(node.id)));
 let top = 0, bottom = height + rowClearance, spare = center.y + center.height + rowClearance;
 for (const {NodeParams:g,metadata} of outline.toReversed()) {
  g.x = (center.width - g.width) / 2;
  if (['editorial-heading','editorial-context'].includes(metadata.publicationRole)) {
   top -= g.height + rowClearance;
   g.y = top;
  } else if (metadata.publicationRole === 'relationship-link' && g.width <= center.width && spare + g.height <= height) {
   // The navigation card can use the unconnected part of the hub column
   // without lengthening an otherwise well-fitted relationship sheet.
   g.y = spare;
   spare += g.height + rowClearance;
  } else {
   g.y = bottom;
   bottom += g.height + rowClearance;
  }
 }
 const world = positions(candidate), routing = routeContext(candidate);
 for (const [side,items] of wings.entries()) {
  const sign = side === 0 ? -1 : 1;
  const banks = [[],[]];
  for (const item of items) {
   const {edge,role} = item;
   const source = index.get(key(edge.source)), target = index.get(key(edge.target));
   const ports = edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),candidate.LayoutParams);
   const central = ports[role === 'source' ? 0 : 1], leaf = ports[role === 'source' ? 1 : 0];
   banks[leaf.y < central.y ? 0 : 1].push({...item,ports,central,leaf});
  }
  for (const bank of banks) {
   bank.sort((a,b) => Math.abs(b.leaf.y-b.central.y)-Math.abs(a.leaf.y-a.central.y) || a.order-b.order);
   for (const [rank,{edge,role,ports,central,leaf,caption}] of bank.entries()) {
    // Keep a compact catalog's common attachment lead inside the normal
    // shared-port clearance while preserving distinct terminal rails.
    const rail = central.x + sign * ((catalog ? 9.5 : 16) + rank * extents[side].rails);
    const points = [[rail,central.y]];
    if (central.y !== leaf.y) points.push([rail,leaf.y]);
    edge.EdgeParams.routing = 'orthogonal';
    edge.EdgeParams.waypoints = role === 'source' ? points : points.reverse();
    const [,x,y,route] = edgePath(edge,...ports,false,routing);
    if (route.collisions) return null;
    if (edge.label) {
     const plate = leaf.x - sign * (caption.width/2 + terminalClearance);
     edge.EdgeParams.label_offset_x = plate - x;
     edge.EdgeParams.label_offset_y = leaf.y - y;
    }
   }
  }
 }
 const bounds = candidate.nodes.map(node => node.NodeParams);
 const width = Math.max(...bounds.map(g => g.x+g.width)) - Math.min(...bounds.map(g => g.x));
 const bodyHeight = Math.max(...bounds.map(g => g.y+g.height)) - Math.min(...bounds.map(g => g.y));
 const scale = Math.min(frame.width/(width+2*svgCaptionPadding),frame.height/(bodyHeight+2*svgCaptionPadding));
 const smallest = Math.min(...nodes.filter(node => node.label).map(node => node.NodeStyleParams.font_size),
  ...edges.filter(edge => edge.label).map(edge => edge.EdgeStyleParams.font_size));
 // Measured Chromium review remains the authority. Decline only the
 // clearly overfull proposals before spending a rendered-page trial.
 if (smallest * scale < frame.minimum_label * .82) return null;
 return validate(candidate);
}
