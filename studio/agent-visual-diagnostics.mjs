import {key} from "../js/model.js";
import {separateEditableCaptions} from "../js/route-review.js";

const activeFindings = new Set(["covered-text","clipped-text","interfering-connector","low-contrast-text",
  "group-overlap","route-crossing","distant-caption","split-word"]);
const isIdentity = value => typeof value === "string" || Number.isSafeInteger(value);
const issueList = finding => Array.isArray(finding?.issues) ? finding.issues : [];

function diagnostics(observation) {
  const report = observation?.receipt?.diagnostics;
  return Array.isArray(report?.findings) ? report : null;
}

function selectedFindings(report, scope) {
  if (!report) return [];
  const nodes = new Set(scope.nodes.map(key)), edges = new Set(scope.edges.map(key));
  return report.findings.filter(finding=>{
    if (finding?.kind === "route" || finding?.kind === "group") {
      const candidates = finding.kind === "route" ? edges : nodes;
      return Array.isArray(finding.ids) && finding.ids.some(id=>isIdentity(id) && candidates.has(key(id)));
    }
    const candidates = finding?.kind === "edge" ? edges : finding?.kind === "node" ? nodes : null;
    return candidates && isIdentity(finding.id) && candidates.has(key(finding.id));
  });
}

export function diagnosticContext(observation, scope) {
  const report = diagnostics(observation);
  if (!report) return null;
  const findings = selectedFindings(report,scope);
  return {findings:findings.slice(0,6), omitted:Math.max(0,findings.length-6)+(report.omitted ?? 0),
    occupied_frame_ratio:report.occupied_frame_ratio, group_review_complete:report.group_review_complete};
}

export function recommendedVisualCrop(observation, scope) {
  const report = diagnostics(observation);
  const chosen = selectedFindings(report,scope).find(finding=>issueList(finding).some(issue=>activeFindings.has(issue))
    && Array.isArray(finding.crop) && finding.crop.length===4
    && finding.crop.every(value=>Number.isFinite(value) && Math.abs(value)<=1e9)
    && finding.crop[2]>0 && finding.crop[3]>0);
  return chosen?.crop ?? null;
}

function observedIssues(report) {
  const tokens = new Set();
  for (const finding of report.findings) {
    const location = [finding.kind,finding.id,finding.ids,finding.role];
    for (const issue of issueList(finding)) {
      if (activeFindings.has(issue)) tokens.add(JSON.stringify([...location, issue]));
    }
  }
  return tokens;
}

export function preservesVisualFindings(before, after) {
  const prior = diagnostics(before), next = diagnostics(after);
  if (!prior) return true;
  if (!next || (prior.group_review_complete && !next.group_review_complete) ||
      next.group_overlaps > prior.group_overlaps) return false;
  if (prior.omitted !== 0) return true;
  const known = observedIssues(prior);
  return [...observedIssues(next)].every(issue=>known.has(issue));
}

export function captionRepairActions(document, observation, scope) {
  const report = diagnostics(observation);
  const [, , width, height] = observation?.receipt?.document_view_box ?? [];
  if (!Array.isArray(report?.caption_plates) || !report.caption_plates.length || !(width>0 && height>0)) return [];
  const measured = new Set(report.caption_plates.map(item=>key(item.id)));
  const edges = new Map(document.edges.map(edge=>[key(edge.id),edge]));
  const ready = [];
  for (const finding of selectedFindings(report,scope)) {
    if (ready.length === 3) break;
    if (finding.kind !== "edge" || !issueList(finding).some(issue=>
      ["covered-text","interfering-connector","distant-caption"].includes(issue))) continue;
    const target = key(finding.id), existing = edges.get(target);
    if (!existing || !measured.has(target) || ready.some(action=>key(action.id)===target)) continue;
    const current = existing.EdgeParams;
    if (current.routing !== "orthogonal" || current.label_offset_x !== 0 || current.label_offset_y !== 0) continue;
    const [x,y] = observation.receipt.document_view_box;
    try {
      const planned = separateEditableCaptions(document,[existing.id],{attachToRoute:true,
        measurements:report.caption_plates,viewBox:{x,y,width,height}});
      const revised = planned.document.edges.find(edge=>key(edge.id)===target)?.EdgeParams;
      if (revised && (current.label_offset_x !== revised.label_offset_x ||
          current.label_offset_y !== revised.label_offset_y))
        ready.push({action_type:"set_route",id:existing.id,
          route:{label_offset_x:revised.label_offset_x,label_offset_y:revised.label_offset_y}});
    } catch {
      // Read-only, locked, or unsupported caption evidence stays visible for manual review.
    }
  }
  return ready;
}
