import {assertLayerEdit, layersOf, placeOnLayer} from "../js/desktop-layers.js";
import {key, newNode, positions} from "../js/model.js";

export function reviewedOutlineRegions(document, guide) {
  const ledger = document.metadata?.reconstruction?.optimization?.ledger;
  if (!Array.isArray(ledger) || !guide) return [];
  const findings = new Map(ledger.filter(item => item.code === "region_unmatched" &&
    item.source_evidence?.kind === "unresolved_rounded_outline").map(item => [item.id,item.source_evidence]));
  return document.nodes.flatMap(node => {
    const witness = findings.get(node.metadata?.reconstructionConfirmedOutline);
    if (!witness || node.id !== "review-" + witness.id || !Array.isArray(witness.bounds) ||
        witness.bounds.length !== 4 || !witness.bounds.every(Number.isFinite)) return [];
    const [x,y,width,height] = witness.bounds.map((value,index) => value*guide.frameScale[index % 2]);
    return [{id:node.id,label:node.label,x,y,width,height,shape:"polygon",reviewedOutline:true}];
  });
}

// Suggestions describe measured ink in the reconstruction working frame. Only
// an explicit draft edit can turn that evidence into a native diagram object.
export function prepareReviewedOutline(document, findingId, sourceHash) {
  const source = document.metadata?.reconstruction;
  const item = source?.optimization?.ledger?.find(row => row.id === findingId);
  const witness = item?.source_evidence;
  if (!/^[a-f0-9]{64}$/.test(sourceHash ?? "") || source?.reference?.sha256 !== sourceHash ||
      item?.code !== "region_unmatched" || item.target != null || witness?.kind !== "unresolved_rounded_outline" ||
      !/^rounded-outline-\d+-\d+$/.test(witness.id) || !["oval","capsule"].includes(witness.rounded_fit))
    throw Error("Reopen the measured outline for this reference image.");
  if (source.rectification && source.rectification.method !== "bounded_photo_resize")
    throw Error("This reference uses a different working frame.");
  const frame = source.rectification ?? source.reference;
  const scale = source.analysis?.native_units_per_pixel ?? 1;
  const points = witness.outline, box = witness.bounds;
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(frame.width) || !Number.isFinite(frame.height) ||
      !Array.isArray(points) || points.length !== 32 || !Array.isArray(box) || box.length !== 4 ||
      !box.every(Number.isFinite) || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
        p[0] >= 0 && p[0] <= frame.width && p[1] >= 0 && p[1] <= frame.height &&
        p[0] >= box[0]-4 && p[0] <= box[0]+box[2]+4 && p[1] >= box[1]-4 && p[1] <= box[1]+box[3]+4))
    throw Error("The outline no longer fits the reference measurements.");
  const xs = points.map(p => p[0]*scale), ys = points.map(p => p[1]*scale);
  const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs)-x, height = Math.max(...ys)-y;
  if (width < 36 || height < 30) throw Error("The outline is below the native shape size limit.");
  const id = "review-" + witness.id;
  const origins = positions(document);
  for (const node of document.nodes) {
    const g = node.NodeParams, origin = origins.get(key(node.id));
    if (node.id === id || node.metadata?.reconstructionConfirmedOutline === findingId ||
        (Math.abs(origin.x-x) <= 3 && Math.abs(origin.y-y) <= 3 &&
         Math.abs(g.width-width) <= 5 && Math.abs(g.height-height) <= 5))
      throw Error("A shape already occupies this measured outline.");
  }
  const layer = layersOf(document).find(item => item.visible && !item.locked);
  if (!layer) throw Error("Show and unlock a layer before adding the outline.");
  const node = newNode(id, "", x, y, "polygon");
  Object.assign(node.NodeParams, {width, height, vertices:points.map((_, i) => [(xs[i]-x)/width, (ys[i]-y)/height])});
  node.metadata.reconstructionConfirmedOutline = findingId;
  node.metadata.reconstructionUncertainty = "Outline confirmed from the reference. Check its label.";
  const nodes = [...document.nodes, placeOnLayer(node, layer.id)];
  assertLayerEdit(document, {...document, nodes});
  return {nodes};
}
