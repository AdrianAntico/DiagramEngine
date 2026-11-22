import {assertLayerEdit, layersOf, layerView, placeOnLayer} from "../js/desktop-layers.js";
import {connectionContext, defaults, key, newEdge, positions} from "../js/model.js";
import {equal} from "../js/revisions.js";

export function prepareReviewedRoute(document, witness) {
  const route = witness?.connection;
  if (!route || route.id !== witness.id || !/^review-strand-[a-f0-9]{24}$/.test(route.id) ||
      key(route.source) === key(route.target) || !["directed", "bidirectional"].includes(route.direction))
    throw Error("This measured route is unavailable. Reopen the reconstruction review.");
  if (document.edges.some(edge => edge.id === route.id ||
      edge.metadata.reconstructionConfirmedRoute === route.id))
    throw Error("This measured route is already in the draft.");
  if (!document.InteractionParams.connectable)
    throw Error("Allow connection editing before adding the measured route.");
  const byId = new Map(document.nodes.map(node => [key(node.id), node]));
  const origins = positions(document), visibility = layerView(document);
  const layer = layersOf(document).find(item => item.visible && !item.locked);
  if (!layer) throw Error("Show and unlock a layer before adding this route.");
  const replacements = new Map();
  const attach = (side, direction) => {
    const id = route[side], encoded = key(id), baseline = witness.endpoints?.[side];
    const node = byId.get(encoded), origin = origins.get(encoded);
    if (!node || !origin || baseline?.id !== id || !equal(baseline.NodeParams, node.NodeParams) ||
        !equal(baseline.world_position, [origin.x, origin.y]) ||
        baseline.outline_style?.radius !== node.NodeStyleParams.radius ||
        baseline.outline_style?.border_width !== node.NodeStyleParams.border_width)
      throw Error("A measured endpoint changed. Review and connect it manually.");
    if (visibility?.nodes.get(encoded)?.editable === false)
      throw Error("Show and unlock both endpoint layers before adding this route.");
    const anchor = route[side + "_anchor"];
    if (!["left", "right", "top", "bottom"].includes(anchor?.side) ||
        !Number.isFinite(anchor.offset) || anchor.offset < 0 || anchor.offset > 1)
      throw Error("The measured attachment is unavailable. Connect this endpoint manually.");
    const existing = node.ports.filter(port => port.side === anchor.side && Object.is(port.offset, anchor.offset));
    if (existing.length > 1)
      throw Error("This endpoint has more than one matching port. Choose a port manually.");
    if (existing.length) return existing[0].id;
    const idForPort = route.id + "-" + side;
    const port = {...defaults("Port"), ...anchor, id:idForPort, direction};
    replacements.set(encoded, {...node, ports:[...node.ports, port]});
    return idForPort;
  };
  const both = route.direction === "bidirectional";
  const sourcePort = attach("source", both ? "both" : "output");
  const targetPort = attach("target", both ? "both" : "input");
  const nodes = document.nodes.map(node => replacements.get(key(node.id)) ?? node);
  const candidate = newEdge(route.id, route.source, route.target, sourcePort, targetPort);
  // Explicit corners describe the measured polyline. Do not run the obstacle router.
  candidate.EdgeParams = {...candidate.EdgeParams, direction:route.direction,
    routing:"straight", waypoints:route.waypoints};
  if (witness.arrowhead === "arrow") candidate.EdgeParams.arrowhead = "arrow";
  if (route.color) candidate.EdgeStyleParams.color = route.color;
  candidate.EdgeStyleParams.width = route.width;
  candidate.metadata.reconstructionConfirmedRoute = route.id;
  if (document.edges.some(edge => {
    const params = edge.EdgeParams;
    return params.direction === route.direction && params.routing === "straight" && (
      (edge.source === route.source && edge.target === route.target &&
        params.source_port === sourcePort && params.target_port === targetPort &&
        equal(params.waypoints, route.waypoints)) ||
      (both && edge.source === route.target && edge.target === route.source &&
        params.source_port === targetPort && params.target_port === sourcePort &&
        equal(params.waypoints, route.waypoints.toReversed())));
  })) throw Error("A connection already follows the measured route.");
  const attachment = connectionContext({...document, nodes});
  const error = attachment.error(route.source, route.target, sourcePort, targetPort);
  if (error || (both && attachment.error(route.target, route.source, targetPort, sourcePort)))
    throw Error("The measured port cannot accept this direction or another connection.");
  const edge = placeOnLayer(candidate, layer.id);
  const edges = [...document.edges, edge];
  assertLayerEdit(document, {...document, nodes, edges});
  return {nodes, edges};
}
