import {layerView} from './desktop-layers.js';
import {arrange, estimatedCompartmentWidth, estimatedPlainLabelHeight, key, schema, validate} from './model.js';
import {motionField} from './motion.js';

const cardShapes = new Set(['rectangle','roundrect','diamond','database','terminator','document','subprocess']);
const frameInset = 80;
const alternateDirection = {LR:'TB',RL:'BT',TB:'LR',BT:'RL'};
export const alternateLayoutDirection=direction=>alternateDirection[direction];

function canReflowCards(document, fixed) {
  const {nodes,edges} = document;
  if (!document.EditorParams.editable || Object.hasOwn(document.metadata,motionField) || fixed.length ||
      nodes.length < 2 || nodes.length > 80 || edges.length > 140 ||
      document.LayoutParams.algorithm === 'elk-radial') return false;
  const layers = layerView(document);
  return nodes.every(node => {
    const geometry = node.NodeParams, style = node.NodeStyleParams;
    return layers?.nodes.get(key(node.id))?.editable !== false &&
      geometry.parent === null && cardShapes.has(geometry.shape) && !geometry.clip_path &&
      !style.mask_path && style.label_angle === 0 && !node.ports.length && !node.ImageParams.src &&
      node.NodeContentParams.kind === 'plain' && node.label.length <= 512 && node.label.trim();
  }) && edges.every(edge => {
    const params = edge.EdgeParams;
    return layers?.edges.get(key(edge.id))?.editable !== false &&
      params.routing === 'orthogonal' && params.direction === 'directed' && !params.waypoints.length && !edge.label &&
      params.label_offset_x === 0 && params.label_offset_y === 0 && key(edge.source) !== key(edge.target);
  });
}

function readableCard(node, fontFloor, charactersPerLine) {
  const original = node.NodeStyleParams;
  const fontSize = Math.max(original.font_size,fontFloor);
  const wordWidth = word => estimatedCompartmentWidth(word,fontSize,original.font_weight);
  // Refit the content in both axes. Keep each word intact while allowing
  // phrases to wrap onto words' natural reading lines.
  const longestWord = Math.max(...node.label.split(/\s+/u).map(wordWidth));
  const textWidth = Math.ceil(Math.max(fontSize*charactersPerLine,longestWord*1.08));
  const shape=node.NodeParams.shape;
  const plain=shape==='rectangle'||shape==='roundrect';
  // Keep text inside sloping boundaries and reserve space for end caps.
  const width=plain?textWidth+24:Math.ceil((textWidth+24)/(shape==='diamond'?.55:.70));
  const height = Math.ceil(estimatedPlainLabelHeight(node.label,textWidth,fontSize,original.font_weight)*(plain?1:shape==="diamond"?1.85:1.28));
  if (width > schema.params.NodeParams.width.max || height > schema.params.NodeParams.height.max) return null;
  return {...node,NodeParams:{...node.NodeParams,width,height},
    NodeStyleParams:{...original,font_size:fontSize}};
}

function contentSizedProposal(document, direction, fontFloor, frame) {
  const vertical = direction === 'TB' || direction === 'BT';
  const nodes = document.nodes.map(node => readableCard(node,fontFloor,vertical ? 9 : 5));
  if (nodes.some(node => node === null)) return null;
  const ink = Math.max(2,...document.edges.map(edge => edge.EdgeStyleParams.width));
  const arrow = Math.max(8,...document.edges.map(edge => edge.EdgeParams.arrow_size));
  const gap = Math.max(4*ink,vertical ? 9 : 8);
  const rankGap = Math.max(arrow + 2*ink + 4,vertical ? 24 : 16);
  const layout = {...document.LayoutParams,direction};
  const arranged = arrange({...document,nodes,LayoutParams:{
    ...layout,algorithm:'dagre',gap,rank_gap:rankGap,
  }});
  const bounds = arranged.nodes.map(node=>node.NodeParams);
  const width = Math.max(...bounds.map(box=>box.x+box.width))-Math.min(...bounds.map(box=>box.x));
  const height = Math.max(...bounds.map(box=>box.y+box.height))-Math.min(...bounds.map(box=>box.y));
  const scale = Math.min(frame.width/(width+frameInset),frame.height/(height+frameInset));
  const minimum = Math.min(...arranged.nodes.map(node=>node.NodeStyleParams.font_size));
  // Solving temporarily uses smaller clearances. Retain the user's stored
  // settings for the next ordinary Arrange operation.
  return {document:validate({...arranged,LayoutParams:layout}),estimatedLabelPixels:minimum*scale};
}

// Detached lower-cost options for explicit visual reflow. Final adoption
// belongs to the controller's full production render and native checks.
export function visualLayoutCandidates(document, {width=800, height=520, minimumLabelPixels=12,
   allowDirectionChange=false, fixed=[]} = {}) {
  if (![width,height,minimumLabelPixels].every(value=>Number.isFinite(value)&&value>0) ||
      !Array.isArray(fixed) || typeof allowDirectionChange !== 'boolean') return [];
  document = validate(document);
  if (!canReflowCards(document,fixed)) return [];
  const current = document.LayoutParams.direction;
  const directions = allowDirectionChange ? [current,alternateLayoutDirection(current)] : [current];
  const options = [];
  for (const direction of directions) {
    const small = contentSizedProposal(document,direction,18,{width,height});
    const larger = small?.estimatedLabelPixels >= minimumLabelPixels ? null :
      contentSizedProposal(document,direction,24,{width,height});
    const selected = (larger && (!small || larger.estimatedLabelPixels > small.estimatedLabelPixels)) ? larger : small;
    if (selected) options.push({id:'readable-'+direction.toLowerCase(),
      label: direction===current ? 'Readability with current direction' : 'Readability with alternate direction', ...selected});
  }
  return options;
}
