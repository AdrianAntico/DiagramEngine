import {arrange, equalNative, fitLabels, key, positions, validate} from "../js/model.js";
import {assertLayerEdit, layerView} from "../js/desktop-layers.js";
import {motionField} from "../js/motion.js";
import {alternateLayoutDirection, visualLayoutCandidates} from "../js/visual-layout-candidates.js";

const countMetrics=["clippedLabels","coveredLabels","smallLabels","lowContrastLabels","splitWords","crossingPairs",
  "crossingPointCount","obstacleContacts","overlappingGroupPairs","sharedRoutePairs","crowdedChannelPairs","nativeCaptionConflicts",
  "captionRouteConflicts","distantCaptions","unassessedContrast"];
const without=(record,fields)=>Object.fromEntries(Object.entries(record).filter(([name])=>!fields.includes(name)));
const textMinimum=12;

export function layoutRequest(text) {
  return /^(?:please )?(?:(?:improve|optimize|refine) (?:the |this )?(?:layout|readability|diagram|composition)(?: automatically)?|reduce (?:the )?(?:connector|edge) crossings|compare (?:alternative )?layouts|increase (?:the )?text size without clipping|reorganize (?:this|the) diagram|make (?:this|the diagram) presentation-ready)[.!]?(?:\s+Preserve (?:all|every) relationships?[.!]?)?$/i.test(text.trim());
}

function eligibleNodes(doc, scope) {
  const layers=layerView(doc);
  const allowed=scope===null ? null : new Set(scope.map(key));
  const fixed=new Set(doc.edges.filter(edge=>edge.EdgeParams.waypoints.length ||
    edge.EdgeParams.label_offset_x || edge.EdgeParams.label_offset_y).flatMap(edge=>[key(edge.source),key(edge.target)]));
  return doc.nodes.filter(node=>(allowed===null || allowed.has(key(node.id))) && !fixed.has(key(node.id)) &&
    layers?.nodes.get(key(node.id))?.editable!==false).map(node=>node.id);
}

function overlapCount(document) {
  const shapes=document.nodes.filter(node=>node.NodeParams.shape!=="group");
  let overlaps=0;
  for (const [index,{NodeParams:a}] of shapes.entries()) {
    for (let prior=0;prior<index;prior++) {
      const {NodeParams:b}=shapes[prior];
      if (Object.is(a.parent,b.parent) && a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height)
        overlaps++;
    }
  }
  return overlaps;
}

export function preservesLayout(before, candidate, eligible, {allowDirectionChange=false}={}) {
  const settings=["gap","rank_gap","fit_groups","columns","algorithm",
    ...(allowDirectionChange ? ["direction"] : [])];
  if (!equalNative(without(before,["nodes","LayoutParams"]),without(candidate,["nodes","LayoutParams"])) ||
      !equalNative(without(before.LayoutParams,settings),without(candidate.LayoutParams,settings)) ||
      before.nodes.length!==candidate.nodes.length || overlapCount(candidate)>overlapCount(before)) return false;
  const allowed=new Set(eligible.map(key)), originalWorld=positions(before), nextWorld=positions(candidate);
  for (const [position,node] of before.nodes.entries()) {
    const next=candidate.nodes[position], id=key(node.id);
    if (!allowed.has(id)) {
      if (!equalNative(node,next) || !equalNative(originalWorld.get(id),nextWorld.get(id))) return false;
      continue;
    }
    if (!equalNative(without(node,["NodeParams","NodeStyleParams"]),without(next,["NodeParams","NodeStyleParams"])) ||
        !equalNative(without(node.NodeParams,["x","y","width","height"]),without(next.NodeParams,["x","y","width","height"])) ||
        !equalNative(without(node.NodeStyleParams,["font_size"]),without(next.NodeStyleParams,["font_size"])) ||
        next.NodeStyleParams.font_size<node.NodeStyleParams.font_size) return false;
  }
  try { assertLayerEdit(before,candidate); }
  catch { return false; }
  return true;
}

function better(before, after) {
  const a=before?.quality,b=after?.quality;
  if (!a || !b || before.labels!==after.labels ||
      countMetrics.some(name=>!Number.isFinite(a[name]) || !Number.isFinite(b[name]) || b[name]>a[name])) return false;
  if (!Number.isFinite(a.assessedWordSplits) || !Number.isFinite(b.assessedWordSplits) ||
      b.assessedWordSplits>a.assessedWordSplits) return false;
  if (!Number.isFinite(a.smallestLabelPx) || !Number.isFinite(b.smallestLabelPx) ||
      b.smallestLabelPx>a.smallestLabelPx+0.05) return false;
  return b.smallestLabelPx<=a.smallestLabelPx-0.4 || countMetrics.some(name=>b[name]<a[name]);
}

export async function reviewNativeLayout(value, evaluate, {scope=null,preserve=[],allowDirectionChange=false,
  signal,width=800,height=520}={}) {
  const document=validate(value);
  const protectedIds=new Set(preserve.map(key));
  const eligible=eligibleNodes(document,scope).filter(id=>!protectedIds.has(key(id)));
  const unavailable=reason=>({reason,document:null,layouts:[],needsPages:false});
  if (!document.EditorParams.editable) return unavailable("read_only");
  if (document.metadata[motionField]) return unavailable("motion_protected");
  if (document.nodes.length<2 || document.nodes.length>75 || document.edges.length>150)
    return unavailable("coverage_limit");
  if (!eligible.length) return unavailable("protected_scope");

  const all=eligible.length===document.nodes.length;
  const grouped=document.nodes.some(node=>node.NodeParams.shape==="group");
  const proposals=[];
  // Arrange also separates captions. Keep their exact records so this review
  // measures layout changes without turning automatic captions into fixed ones.
  const arranged=(value,ids=null)=>({...arrange(value,ids),edges:document.edges});
  const add=(id,label,proposal)=>{
    try {
      const candidate=validate(proposal());
      if (!equalNative(document,candidate) && preservesLayout(document,candidate,eligible,{allowDirectionChange}) &&
          !proposals.some(item=>equalNative(item.document,candidate)))
        proposals.push({id,label,document:candidate});
    } catch { /* An unsupported native layout remains unavailable for this document. */ }
  };
  if (all && !grouped)
    for (const item of visualLayoutCandidates(document,{width,height,minimumLabelPixels:14,allowDirectionChange})) {
      add(item.id,item.label,()=>item.document);
    }
  const sizedCards=proposals.length>0;
  if (all && proposals.length<2)
    add("arranged","Arrange with the current layout",()=>arranged(fitLabels(document,null)));
  if (all && document.LayoutParams.algorithm==="dagre" && !sizedCards) {
    const layout=document.LayoutParams;
    const arrows=Math.max(8,...document.edges.map(edge=>edge.EdgeParams.arrow_size));
    const stroke=Math.max(2,...document.edges.map(edge=>edge.EdgeStyleParams.width));
    const compact=direction=>{
      const fitted=fitLabels(document,null,{expandContainers:false});
      const result=arranged({...fitted,LayoutParams:{...layout,direction,fit_groups:true,
        gap:Math.min(layout.gap,Math.max(14,4*stroke)),
        rank_gap:Math.min(layout.rank_gap,Math.max(26,arrows+4*stroke))}});
      return {...result,LayoutParams:{...layout,direction}};
    };
    add(grouped ? "compact-groups" : "compact-diagram",
      grouped ? "Fit labels and compact nested groups" : "Fit labels and compact the diagram",
      ()=>compact(layout.direction));
    if (allowDirectionChange)
      add("compact-alternate","Fit labels with an alternate direction",()=>compact(alternateLayoutDirection(layout.direction)));
  }
  if (proposals.length<3 && (grouped || proposals.length<2))
    add("fit-labels","Fit labels in their current locations",()=>fitLabels(document,all ? null : eligible,{expandContainers:false}));
  if (!all && proposals.length<2 && eligible.length>=2)
    add("selected","Arrange the eligible selection",()=>arranged(document,eligible));
  if (!proposals.length) return unavailable("no_eligible_alternative");

  signal?.throwIfAborted();
  const candidates={current:document,...Object.fromEntries(proposals.slice(0,3).map(item=>[item.id,item.document]))};
  const receipt=await evaluate({candidates,width,height},{signal});
  signal?.throwIfAborted();
  if (!receipt?.sameTopology || !Array.isArray(receipt.entries)) return unavailable("unverified_topology");
  const baseline=receipt.entries.find(item=>item.id==="current");
  const alternatives=receipt.entries.filter(item=>Object.hasOwn(candidates,item.id)&&item.id!=="current");
  const layouts=alternatives.map(item=>{
    const {id,quality,imageHash,nativeHash}=item;
    return {
    id,label:proposals.find(item=>item.id===id).label,quality,imageHash,nativeHash,
    recommended:better(baseline,item),
    };
  });
  const safe=alternatives.filter(item=>better(baseline,item));
  safe.sort((a,b)=>a.quality.smallLabels-b.quality.smallLabels ||
    a.quality.smallestLabelPx-b.quality.smallestLabelPx || a.quality.crossingPairs-b.quality.crossingPairs);
  const choice=safe[0];
  const chosen=choice ?? baseline;
  return {document:choice ? candidates[choice.id] : null,
    name:choice ? proposals.find(item=>item.id===choice.id).label : null,
    reason:choice ? "measured_layout" : baseline?.quality ? "no_safe_improvement" : "incomplete_measurement",
    before:baseline?.image??null,after:choice?.image??null,
    minimumBefore:baseline?.quality ? -baseline.quality.smallestLabelPx : null,
    minimumAfter:chosen?.quality ? -chosen.quality.smallestLabelPx : null,
    needsPages:Boolean(chosen?.quality?.smallLabels || (chosen?.quality && -chosen.quality.smallestLabelPx<textMinimum)),
    baseline:baseline?.quality??null,layouts,selected:choice?.id??null,elapsed_ms:receipt.elapsed_ms};
}
