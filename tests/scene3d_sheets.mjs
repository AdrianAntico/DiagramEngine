// Sheet export of the scene3d fixtures. SVG, PDF, and PowerPoint share js/scene3d/sheets.js.
// Run with: node tests/scene3d_sheets.mjs
import {readFileSync} from 'node:fs';
import {unzipSync} from 'fflate';
import {exportScene3DSheets} from '../js/scene3d/sheets.js';

const root = new URL('./fixtures/scene3d/', import.meta.url);
const names = ['ls1', 'fourbar', 'single'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function bytesOf(result) {
  return result.encoding === 'utf8' ? Buffer.from(result.body, 'utf8') : Buffer.from(result.body, 'base64');
}

let fixtures = 0;
for (const name of names) {
  const scene = JSON.parse(readFileSync(new URL(name + '.scene3d.json', root), 'utf8'));
  const title = scene.views2d[0].title;
  for (const format of ['svg', 'pdf', 'pptx']) {
    const first = exportScene3DSheets(scene, format);
    const second = exportScene3DSheets(scene, format);
    if (first.body !== second.body || first.encoding !== second.encoding)
      fail(name + ' ' + format + ' export is not deterministic');
    const raw = bytesOf(first);
    if (format === 'svg') {
      if (!first.body.startsWith('<?xml') || !first.body.includes(title) || !first.body.includes('kinematic rest') || !first.body.includes('\u03b8 = '))
        fail(name + ' svg is missing the sheet title, the angle footer, or the kinematic-rest note');
    } else if (format === 'pdf') {
      const text = raw.toString('latin1');
      if (!text.startsWith('%PDF-') || !text.includes('/theta'))
        fail(name + ' pdf is missing the PDF header or the theta glyph');
    } else {
      if (raw[0] !== 0x50 || raw[1] !== 0x4b) fail(name + ' pptx is not a zip');
      const files = unzipSync(raw);
      const slide = new TextDecoder().decode(files['ppt/slides/slide1.xml']);
      const all = Object.values(files).map(part => new TextDecoder().decode(part)).join('\n');
      if (!slide.includes('<p:sp') || !slide.includes('<a:t') || !all.includes(title))
        fail(name + ' pptx is missing editable shapes or the sheet title');
      if (all.includes('<p:pic') || all.includes('<a:blip'))
        fail(name + ' pptx embedded a picture');
    }
  }
  fixtures += 1;
}

function proofScene(elements) {
  return {
    format: 'DiagramEngineScene3D',
    version: 1,
    meta: {id: 'proof', title: 'Proof', units: 'mm'},
    materials: {steel: {color: '#9da3ab'}},
    assemblies: [{id: 'root', label: 'Root', parent: null}],
    parts: [{
      id: 'arm', label: 'Arm', parent: 'root', material: 'steel',
      geometry: [{type: 'cylinder', radius: 4, z0: 0, z1: 10}],
    }],
    cameras: {home: {az_deg: 35, el_deg: 20}},
    kinematics: {joints: [{type: 'revolute', id: 'spin', parts: ['arm'], origin: [0, 0], phase_deg: 90, direction: 'cw'}]},
    views2d: [{id: 'front', title: 'FRONT', view_box: [-20, -20, 40, 40], elements}],
  };
}

const followed = exportScene3DSheets(proofScene([
  {type: 'line', from: [0, 0], to: [0, 10], follow: 'arm'},
  {type: 'text', at: [5, 5], text: 'TURN', rotate_deg: 90},
]), 'svg').body;
if (!followed.includes('L10 0') || followed.includes('L0 -10'))
  fail('revolute rest pose did not map scene (0, 10) to sheet (10, 0): ' + followed.slice(followed.indexOf('L') - 20, followed.indexOf('L') + 40));
const deck = unzipSync(bytesOf(exportScene3DSheets(proofScene([
  {type: 'line', from: [0, 0], to: [0, 10], follow: 'arm'},
  {type: 'text', at: [5, 5], text: 'TURN', rotate_deg: 90},
]), 'pptx')));
const slide = new TextDecoder().decode(deck['ppt/slides/slide1.xml']);
if (!slide.includes('rot="5400000"')) fail('a 90 degree sheet angle did not become rot="5400000"');

const bare = proofScene([]);
delete bare.views2d;
try {
  exportScene3DSheets(bare, 'svg');
  fail('export accepted a scene with no views2d');
} catch (error) {
  if (!String(error.message).includes('this scene has no views2d')) fail(error.message);
}

if (fixtures !== 3) fail('fixture count ' + fixtures);
console.log('PASS scene3d sheet export fixtures 3 follow 1 refusal 1');

// Hatch pitch and weight are measured from each file in that file's page units,
// then divided by the page scale read from the same file. The three results have
// to match the SVG pattern cell. The committed emitter fails this: its PDF clips
// stroked lines (W n / W* n) and then fills an even-odd section with default black,
// and its PowerPoint uses a preset with no numeric pitch.
function box(node, style, x0, y0, x1, y1) {
  return {type: 'polygon', node, style, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]};
}
const hatchScene = proofScene([
  box('padA', 'hatchA', -18, 8, 18, 18),
  box('padB', 'hatchB', -18, -4, 18, 6),
  box('padC', 'hatchC', -18, -18, 18, -6),
  {type: 'path', node: 'crown', style: 'hatchA', subpaths: [
    [[-16, -2], [16, -2], [16, 6], [-16, 6]],
    [[-6, 0], [6, 0], [6, 4], [-6, 4]],
  ]},
]);

function shapesOf(xml) {
  return xml.split('<p:sp>').slice(1).map(chunk => {
    const name = (/name="([^"]*)"/.exec(chunk) || [])[1] || '';
    const off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(chunk);
    const ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(chunk);
    const weight = (/<a:ln w="(\d+)"/.exec(chunk) || [])[1];
    const pts = [...chunk.matchAll(/<a:pt x="(-?\d+)" y="(-?\d+)"\/>/g)].map(m => [Number(m[1]), Number(m[2])]);
    return {name, x: Number(off[1]), y: Number(off[2]), cx: Number(ext[1]), cy: Number(ext[2]), weight: weight ? Number(weight) : 0, pts};
  });
}
function svgPatterns(sheetBody) {
  return [...sheetBody.matchAll(/<pattern id="([^"]+)" width="([^"]+)" height="([^"]+)" patternUnits="userSpaceOnUse" patternTransform="rotate\((-?\d+)\)"><line x1="0" y1="0" x2="0" y2="[^"]*" stroke="[^"]*" stroke-width="([^"]+)"\/><\/pattern>/g)].map(m => ({
    id: m[1], rot: Number(m[4]), gap: Number(m[2]), line: Number(m[5]),
  }));
}
function pdfPatterns(pdf) {
  return [...pdf.matchAll(/\/PatternType 1 \/PaintType 1 \/TilingType 1 \/Resources << >> \/BBox \[([^\]]+)\] \/XStep ([0-9.]+) \/YStep ([0-9.]+) \/Matrix \[([^\]]+)\] \/Length \d+ >>\nstream\n([0-9.]+) w\n/g)].map(m => ({
    step: Number(m[2]), yStep: Number(m[3]), line: Number(m[5]),
    matrix: m[4].trim().split(/\s+/).map(Number),
  }));
}
function ringsOf(d) {
  const rings = [];
  let ring = null;
  const tokens = d.match(/[MLCZ]|-?\d+(?:\.\d+)?/g) || [];
  for (let i = 0; i < tokens.length;) {
    const tok = tokens[i];
    if (tok === 'M' || tok === 'L') {
      const x = Number(tokens[i + 1]), y = Number(tokens[i + 2]);
      if (tok === 'M') { ring = [[x, y]]; rings.push(ring); }
      else ring.push([x, y]);
      i += 3;
    } else if (tok === 'Z') {
      const a = ring[0], b = ring[ring.length - 1];
      if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
      i += 1;
    } else fail('hatch measurement cannot read a curve command in ' + d.slice(0, 40));
  }
  return rings;
}
function evenOdd(x, y, rings) {
  const yy = y + 1e-7;
  let hits = 0;
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const y0 = ring[i][1], y1 = ring[i + 1][1];
      if ((y0 > yy) === (y1 > yy)) continue;
      const xInt = ring[i][0] + (yy - y0) / (y1 - y0) * (ring[i + 1][0] - ring[i][0]);
      if (xInt > x) hits++;
    }
  }
  return hits % 2 === 1;
}
function ringCenter(ring) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * (y1 - y0)];
}
function toUser(pt, sheet, vb) {
  return [vb[0] + (pt[0] - sheet.x) / sheet.cx * vb[2], vb[1] + (pt[1] - sheet.y) / sheet.cy * vb[3]];
}
function segmentsOf(shape) {
  const out = [];
  for (let i = 0; i + 1 < shape.pts.length; i += 2) {
    const a = [shape.x + shape.pts[i][0], shape.y + shape.pts[i][1]];
    const b = [shape.x + shape.pts[i + 1][0], shape.y + shape.pts[i + 1][1]];
    if (a[0] !== b[0] || a[1] !== b[1]) out.push([a, b]);
  }
  return out;
}
function parallel(dx, dy, ex, ey, where) {
  const den = Math.hypot(dx, dy) * Math.hypot(ex, ey);
  if (!(den > 0) || Math.abs(dx * ey - dy * ex) / den > 0.02)
    fail(where + ' direction ' + dx + ',' + dy + ' is not parallel to ' + ex + ',' + ey);
}

function measureHatch(scene, label) {
  const svg = exportScene3DSheets(scene, 'svg').body;
  const pdf = bytesOf(exportScene3DSheets(scene, 'pdf')).toString('latin1');
  const deck = unzipSync(bytesOf(exportScene3DSheets(scene, 'pptx')));
  const slide = new TextDecoder().decode(deck['ppt/slides/slide1.xml']);
  const nested = /<svg x="0" y="[^"]*" width="([^"]+)" height="[^"]*" viewBox="([^"]+)">([\s\S]*?)<\/svg>/.exec(svg);
  if (!nested) fail(label + ' svg has no sheet');
  const svgWidth = Number(nested[1]);
  const vb = nested[2].split(/\s+/).map(Number);
  const patterns = svgPatterns(nested[3]);
  const used = new Set([...nested[3].matchAll(/fill:url\(#(h[^)]+)\)/g)].map(match => match[1]));
  const active = patterns.filter(pattern => used.has(pattern.id));
  if (!active.length) fail(label + ' svg references no hatch cell');
  const svgScale = svgWidth / vb[2];
  const media = /\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]/.exec(pdf);
  if (!media) fail(label + ' pdf has no MediaBox');
  const pdfScaleX = Number(media[1]) / vb[2], pdfScaleY = Number(media[2]) / vb[3];
  if (Math.abs(pdfScaleX - pdfScaleY) > 1e-3) fail(label + ' pdf scale is not uniform: ' + pdfScaleX + ' vs ' + pdfScaleY);
  if (!pdf.includes('/PatternType 1')) fail(label + ' pdf hatch has no PatternType 1 tiling pattern');
  if (/(^|\n)W\*? n(\n|$)/.test(pdf)) fail(label + ' pdf hatch is a clipped stroke (W n), which the old emitter used before a default black fill');
  for (const group of pdf.split(/\nq\n/)) {
    if ((group.includes('\nB*\n') || group.includes('\nB\n')) && !group.includes('/Pattern cs') && !group.includes(' rg\n'))
      fail(label + ' pdf fills a path with the default black instead of a color or a tiling pattern');
  }
  if (slide.includes('a:pattFill') || slide.includes('ltDnDiag') || slide.includes('ltUpDiag') || slide.includes('dkDnDiag'))
    fail(label + ' pptx hatch is an Office preset with no numeric pitch');
  const shapes = shapesOf(slide);
  const sheetShape = shapes.find(shape => shape.name === 'sheet');
  if (!sheetShape) fail(label + ' pptx has no sheet shape to measure scale');
  const pptxScale = sheetShape.cx / vb[2];
  const painted = pdfPatterns(pdf);
  const hatches = shapes.filter(shape => shape.name.endsWith('-hatch'));
  if (!hatches.length) fail(label + ' pptx has no -hatch strokes');
  let matched = 0;
  for (const pattern of active) {
    const rad = pattern.rot * Math.PI / 180;
    const svgPage = pattern.gap * svgScale;
    if (!(svgPage > pattern.line * svgScale * 2)) fail(label + ' svg hatch page pitch ' + svgPage + ' px is solid, not a line spacing');
    const pdfPage = pattern.gap * pdfScaleX;
    const pdfWeight = pattern.line * pdfScaleX;
    const found = painted.find(item => Math.abs(item.step - pdfPage) <= 0.01 && Math.abs(item.line - pdfWeight) <= 0.01 && Math.abs(item.yStep - item.step) <= 0.01);
    if (!found) fail(label + ' pdf pattern pitch/weight does not match SVG ' + pattern.id + ' page pitch ' + pdfPage + ' pt and weight ' + pdfWeight + ' pt; patterns ' + JSON.stringify(painted));
    const [a, b, c, d] = found.matrix;
    parallel(c, d, -Math.sin(rad), -Math.cos(rad), label + ' pdf ' + pattern.id);
    if (Math.abs(Math.hypot(a, b) - 1) > 1e-3) fail(label + ' pdf pattern spacing axis is not unit length');
    const pptxPage = pattern.gap * pptxScale;
    const pptxWeight = pattern.line * pptxScale;
    const shape = hatches.find(item => {
      const segs = segmentsOf(item);
      if (segs.length < 2) return false;
      let best = segs[0];
      for (const seg of segs) if (Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) > Math.hypot(best[1][0] - best[0][0], best[1][1] - best[0][1])) best = seg;
      const dx = best[1][0] - best[0][0], dy = best[1][1] - best[0][1];
      if (Math.abs(dx * Math.cos(rad) - dy * (-Math.sin(rad))) / Math.hypot(dx, dy) > 0.02) return false;
      const nx = Math.cos(rad), ny = Math.sin(rad);
      const offsets = segs.map(([p, q]) => ((p[0] + q[0]) / 2) * nx + ((p[1] + q[1]) / 2) * ny).sort((p, q) => p - q);
      const clusters = [];
      for (const value of offsets) if (!clusters.length || value - clusters[clusters.length - 1] > 2) clusters.push(value);
      const diffs = [];
      for (let i = 1; i < clusters.length; i++) diffs.push(clusters[i] - clusters[i - 1]);
      return diffs.some(gap => Math.abs(gap - pptxPage) <= 4) && Math.abs(item.weight - pptxWeight) <= 1;
    });
    if (!shape) fail(label + ' pptx -hatch pitch/weight does not match SVG ' + pattern.id + ' page pitch ' + pptxPage + ' EMU and weight ' + pptxWeight + ' EMU');
    matched += 1;
  }
  if (matched !== active.length) fail(label + ' matched ' + matched + ' hatch cells');
  const evenPaths = [...nested[3].matchAll(/<path d="([^"]+)" style="([^"]*)"\/>/g)]
    .filter(match => match[2].includes('fill:url(#h') && match[2].includes('fill-rule:evenodd'))
    .map(match => ringsOf(match[1]));
  if (!evenPaths.length) fail(label + ' has no even-odd hatched section');
  for (const rings of evenPaths) {
    const box = boundsOf(rings);
    const outline = shapes.find(shape => {
      if (shape.name.endsWith('-hatch') || shape.name.endsWith('-arrow')) return false;
      const edge = shapeUserBounds(shape, sheetShape, vb);
      return Math.abs(edge[0] - box[0]) < 0.25 && Math.abs(edge[1] - box[1]) < 0.25 && Math.abs(edge[2] - box[2]) < 0.25 && Math.abs(edge[3] - box[3]) < 0.25;
    });
    if (!outline) fail(label + ' even-odd section has no matching PowerPoint shape');
    const hatch = shapes.find(shape => shape.name === outline.name + '-hatch');
    if (!hatch) fail(label + ' section ' + outline.name + ' has no -hatch strokes');
    const segs = segmentsOf(hatch).map(([p, q]) => [toUser(p, sheetShape, vb), toUser(q, sheetShape, vb)]);
    if (segs.length < 2) fail(label + ' section ' + outline.name + ' hatch has fewer than two lines');
    for (const [p, q] of segs) {
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (!evenOdd(mid[0], mid[1], rings)) fail(label + ' hatch stroke leaves ' + outline.name + ' or crosses its hole');
    }
    const hole = rings.map(ringCenter).sort((p, q) => p[2] - q[2])[0];
    if (rings.length < 2 || evenOdd(hole[0], hole[1], rings)) fail(label + ' section ' + outline.name + ' has no unhatched hole');
    const userWeight = hatch.weight / pptxScale;
    for (const [p, q] of segs) {
      const dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1;
      let t = ((hole[0] - p[0]) * dx + (hole[1] - p[1]) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      if (Math.hypot(hole[0] - (p[0] + t * dx), hole[1] - (p[1] + t * dy)) <= userWeight)
        fail(label + ' hatch line passes through the hole in ' + outline.name);
    }
  }
  return matched;
}
function boundsOf(rings) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
function shapeUserBounds(shape, sheet, vb) {
  const a = toUser([shape.x, shape.y], sheet, vb);
  const b = toUser([shape.x + shape.cx, shape.y + shape.cy], sheet, vb);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

const hatchMatched = measureHatch(hatchScene, 'proof');
const singleScene = JSON.parse(readFileSync(new URL('single.scene3d.json', root), 'utf8'));
measureHatch(singleScene, 'single');
if (hatchMatched !== 3) fail('hatch cell count ' + hatchMatched);
console.log('PASS scene3d sheet hatch spacing 3');
