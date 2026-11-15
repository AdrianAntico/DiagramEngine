import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {parseData, stringifyData, update} from "../js/model.js";
import {checkPublication, nativePublication} from "./analytical.mjs";

const nativeStart = Buffer.from('<div data-de-mount></div><script type="application/json" data-de-value>{');
const scriptEnd = Buffer.from("</script>");
const artifact = (path, bytes) => ({path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex")});

function canvasHeight(diagram, components) {
  const nodes = new Map(diagram.nodes.map(node => [node.id, node.NodeParams]));
  const anchors = components.map(panel => nodes.get(panel.node));
  if (!anchors.length || components.some(panel => panel.node !== panel.id + "-anchor" || panel.source !== panel.id + ".html") ||
      anchors.some(geometry => !geometry || geometry.parent !== null)) return diagram.EditorParams.height;
  return Math.min(2000, Math.max(680, Math.ceil(Math.max(...anchors.map(box => box.y + box.height))) + 160));
}

function publishLayout(publication, board, nodes) {
  const EditorParams = {...board.diagram.EditorParams, height: canvasHeight({...board.diagram, nodes}, board.components)};
  const diagram = update(board.diagram, {nodes, EditorParams});
  const archive = Buffer.from(stringifyData({...board, diagram}) + "\n");
  const fallback = {archive};
  const assets = publication.assets.slice(), manifest = {...publication.manifest, artifacts: publication.manifest.artifacts.slice()};
  const htmlIndex = manifest.artifacts.findIndex(file => file.path === manifest.entry);
  const nativeIndex = manifest.artifacts.findIndex(file => file.path === manifest.native);
  const reader = Buffer.from(assets[htmlIndex], "base64");
  const start = reader.indexOf(nativeStart);
  if (start === -1 || reader.indexOf(nativeStart, start + nativeStart.length) !== -1) return fallback;
  const body = start + nativeStart.length - 1;
  const end = reader.indexOf(scriptEnd, body);
  if (end === -1) return fallback;
  try {
    if (!isDeepStrictEqual(parseData(reader.toString("utf8", body, end)), board.diagram)) return fallback;
  } catch {
    // Older and custom publication readers continue through PreparePublication.
    return fallback;
  }
  const markup = Buffer.concat([reader.subarray(0, body),
    Buffer.from(stringifyData(diagram).replaceAll("<", "\\u003c")), reader.subarray(end)]);
  for (const [index, name, bytes] of [[htmlIndex, manifest.entry, markup], [nativeIndex, manifest.native, archive]]) {
    manifest.artifacts[index] = artifact(name, bytes);
    assets[index] = bytes.toString("base64");
  }
  return {archive, publication: checkPublication({manifest, assets})};
}

function checkGeometry(geometry) {
  const limits = {x: [0, 12000], y: [0, 12000], width: [120, 4000], height: [100, 1600]};
  if (!geometry || Object.getPrototypeOf(geometry) !== Object.prototype || Object.keys(geometry).length !== 4 ||
      !Object.entries(limits).every(([key, [min, max]]) => Object.hasOwn(geometry, key) &&
        Number.isFinite(geometry[key]) && geometry[key] >= min && geometry[key] <= max))
    throw Error("Enter positions from 0 to 12,000 and valid panel dimensions.");
}

export function moveBoardPanel(publication, panel, geometry) {
  checkGeometry(geometry);
  const board = parseData(nativePublication(publication).toString("utf8"));
  const target = board.diagram.nodes.find(node => node.id === panel.node);
  if (!target || target.NodeParams.parent !== null)
    throw Error("Use DiagramEngine to place a panel attached inside a group.");
  const nodes = board.diagram.nodes.map(node => node === target ?
    {...node, NodeParams: {...node.NodeParams, ...geometry}} : node);
  return publishLayout(publication, board, nodes);
}

export function applyBoardPreset(publication, scheme) {
  const board = parseData(nativePublication(publication).toString("utf8"));
  const {components} = board;
  const nodes = new Map(board.diagram.nodes.map(node => [node.id, node]));
  const positions = new Map();
  const width = 900, gap = 24;
  let y = 24;
  for (let start = 0; start < components.length;) {
    const count = scheme === "stack" || (scheme === "lead" && start === 0) ? 1 : 2;
    const row = components.slice(start, start + count);
    const columnWidth = (width - (row.length - 1) * gap) / row.length;
    let rowHeight = 0;
    row.forEach((panel, index) => {
      const geometry = nodes.get(panel.node)?.NodeParams;
      if (!geometry || geometry.parent !== null) throw Error("Layout presets require top-level panel anchors.");
      rowHeight = Math.max(rowHeight, geometry.height);
      positions.set(panel.node, {...geometry, x: 24 + index * (columnWidth + gap), y, width: columnWidth});
    });
    start += row.length;
    y += rowHeight + gap;
  }
  return publishLayout(publication, board, board.diagram.nodes.map(node => positions.has(node.id) ?
    {...node, NodeParams: positions.get(node.id)} : node));
}
