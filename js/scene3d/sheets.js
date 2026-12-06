// One sheet layout for SVG, PDF, and editable PowerPoint.
// Pose matches js/scene3d/runtime/r3.js at theta 0, including its float32 matrices.
// The WebGL viewport is not in these files. Export HTML for that view.
import {zipSync, strToU8} from 'fflate';
import {validate} from './validate.js';

const DEG = Math.PI / 180;
const ID2 = {a: 1, b: 0, c: 0, d: 1, e: 0, f: 0};
const THEMES = {
  dark: {sheet: '#0f151d', ink: '#c3cfdb', ink2: '#7f8d9b', ink3: '#3c4855', hatch: '#536170', move: '#6a7888', hov: '#5cc8ff'},
  light: {sheet: '#fbfbf8', ink: '#1d2733', ink2: '#5d6b7a', ink3: '#c4ccd5', hatch: '#9aa7b4', move: '#cfd6de', hov: '#0a78d0'},
};

function matI() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
function matMul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function matT(x, y, z) { const m = matI(); m[12] = x; m[13] = y; m[14] = z; return m; }
function matRZ(t) { const c = Math.cos(t), s = Math.sin(t), m = matI(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }
function matChain(...ms) { return ms.reduce((a, b) => matMul(a, b)); }
const dsg = j => j && j.direction === 'ccw' ? -1 : 1;
const dir2 = a => [Math.sin(a * DEG), Math.cos(a * DEG)];
function crankAngle(c, th) { return (c.ratio ?? 1) * th + (c.phase_deg || 0); }
function sliderEval(j, joints, th) {
  const c = joints.get(j.crank), o = c.origin || [0, 0], psi = j.pin_phase_deg + dsg(c) * crankAngle(c, th);
  const g = (psi - j.axis_deg) * DEG, r = j.throw, L = j.rod_length;
  const s = r * Math.cos(g) + Math.sqrt(L * L - r * r * Math.sin(g) ** 2), dp = dir2(psi), da = dir2(j.axis_deg);
  return {p: [o[0] + r * dp[0], o[1] + r * dp[1]], q: [o[0] + s * da[0], o[1] + s * da[1]]};
}
function fourBarEval(j, th) {
  const A = j.ground[0], B = j.ground[1], a = (j.phase_deg || 0) + dsg(j) * th, d = dir2(a);
  const P = [A[0] + j.crank_length * d[0], A[1] + j.crank_length * d[1]];
  const bx = B[0] - P[0], by = B[1] - P[1], dd = Math.hypot(bx, by);
  const al = (j.coupler_length ** 2 - j.rocker_length ** 2 + dd * dd) / (2 * dd);
  const h = Math.sqrt(Math.max(0, j.coupler_length ** 2 - al * al)), br = j.branch ?? 1;
  const Q = [P[0] + al * bx / dd - br * h * by / dd, P[1] + al * by / dd + br * h * bx / dd];
  return {A, B, P, Q};
}
const toward = (a, b, z) => matChain(matT(a[0], a[1], z || 0), matRZ(Math.atan2(-(b[0] - a[0]), b[1] - a[1])));

export function planarWorld(spec) {
  const worlds = new Map((spec.parts || []).map(part => [part.id, matI()]));
  const joints = spec.kinematics && spec.kinematics.joints || [];
  const byId = new Map(joints.map(joint => [joint.id, joint]));
  for (const joint of joints) {
    if (joint.type === 'revolute') {
      const origin = joint.origin || [0, 0];
      const world = matChain(matT(origin[0], origin[1], 0), matRZ(-dsg(joint) * crankAngle(joint, 0) * DEG), matT(-origin[0], -origin[1], 0));
      for (const id of joint.parts) worlds.set(id, world);
    } else if (joint.type === 'sliderCrank') {
      const pose = sliderEval(joint, byId, 0), z = joint.z || 0;
      worlds.set(joint.rod, toward(pose.p, pose.q, z));
      worlds.set(joint.piston, matChain(matT(pose.q[0], pose.q[1], z), matRZ(-joint.axis_deg * DEG)));
    } else if (joint.type === 'fourBar') {
      const pose = fourBarEval(joint, 0), z = joint.z || 0;
      worlds.set(joint.crank, toward(pose.A, pose.P, z));
      worlds.set(joint.coupler, toward(pose.P, pose.Q, z));
      worlds.set(joint.rocker, toward(pose.B, pose.Q, z));
    }
  }
  const out = {};
  for (const [id, m] of worlds) out[id] = {a: m[0], b: m[1], c: m[4], d: m[5], e: m[12], f: m[13]};
  return out;
}

function compose(parent, local) {
  return {
    a: parent.a * local.a + parent.c * local.b, b: parent.b * local.a + parent.d * local.b,
    c: parent.a * local.c + parent.c * local.d, d: parent.b * local.c + parent.d * local.d,
    e: parent.a * local.e + parent.c * local.f + parent.e, f: parent.b * local.e + parent.d * local.f + parent.f,
  };
}
function sheetPoint(m, x, y) {
  return [m.a * x + m.c * y + m.e, -(m.b * x + m.d * y + m.f)];
}
function sheetAngle(m, deg) {
  const r = (deg || 0) * DEG, vx = Math.cos(r), vy = Math.sin(r);
  const cx = vx, cy = -vy, fx = m.a * cx + m.c * cy, fy = m.b * cx + m.d * cy;
  return Math.atan2(-fy, fx) * 180 / Math.PI;
}
function num(v) {
  if (!Number.isFinite(v)) throw new Error('Export cannot express a non-finite sheet coordinate');
  const x = Object.is(Math.round(v * 1e6) / 1e6, -0) ? 0 : Math.round(v * 1e6) / 1e6;
  return String(x);
}
function angleReadout(cycle) {
  const shown = (0).toFixed(1).padStart(5) + '\u00b0';
  return cycle === 720 ? shown + ' \u00b7 0\u00b0 of 720\u00b0 cycle' : shown;
}
function themeOf(scene) {
  return scene.meta && scene.meta.theme === 'light' ? THEMES.light : THEMES.dark;
}
function paintOf(kind, style, sw, theme) {
  if (kind === 'dimension' || kind === 'arcDimension')
    return {fill: null, stroke: theme.ink, sw: sw * 0.9, dash: null, cap: 'butt', opacity: 1, hatch: null, arrows: true};
  const name = style || (kind === 'line' || kind === 'polyline' ? 'thin' : 'solid');
  const ink = theme.ink, ink2 = theme.ink2, base = {dash: null, cap: 'butt', opacity: 1, hatch: null, arrows: false};
  const table = {
    hatchA: {...base, fill: null, stroke: ink, sw: sw * 1.4, hatch: {rot: 45, gap: sw * 7, line: sw * 0.7, color: theme.hatch}},
    hatchB: {...base, fill: null, stroke: ink, sw, hatch: {rot: -45, gap: sw * 4, line: sw * 0.7, color: theme.hatch}},
    hatchC: {...base, fill: null, stroke: ink, sw: sw * 1.3, hatch: {rot: 45, gap: sw * 12, line: sw * 0.55, color: theme.hatch}},
    solid: {...base, fill: theme.ink3, stroke: ink, sw: sw * 1.3},
    moving: {...base, fill: theme.move, stroke: ink, sw: sw * 1.4},
    outline: {...base, fill: null, stroke: ink, sw: sw * 1.3},
    hidden: {...base, fill: theme.sheet, stroke: ink, sw: sw * 1.3, dash: [sw * 5, sw * 3]},
    center: {...base, fill: null, stroke: ink2, sw: sw * 0.8, dash: [sw * 22, sw * 4, sw * 3, sw * 4]},
    fluid: {...base, fill: theme.hov, stroke: null, sw: 0, opacity: 0.14},
    thin: {...base, fill: null, stroke: ink2, sw: sw * 0.9},
    bold: {...base, fill: null, stroke: ink, sw: sw * 3, cap: 'round'},
    fill: {...base, fill: ink2, stroke: ink, sw},
  };
  const paint = table[name];
  if (!paint) throw new Error(`Export cannot express scene3d sheet style "${name}"`);
  if (kind === 'polyline') return {...paint, fill: null};
  return paint;
}
function circleCmds(cx, cy, r) {
  const k = r * 0.5522847498307936;
  const pt = (x, y) => [x, y];
  return [
    {op: 'M', p: pt(cx + r, cy)},
    {op: 'C', p: [cx + r, cy + k, cx + k, cy + r, cx, cy + r]},
    {op: 'C', p: [cx - k, cy + r, cx - r, cy + k, cx - r, cy]},
    {op: 'C', p: [cx - r, cy - k, cx - k, cy - r, cx, cy - r]},
    {op: 'C', p: [cx + k, cy - r, cx + r, cy - k, cx + r, cy]},
  ];
}
function mapCmd(m, cmd) {
  if (cmd.op === 'C') {
    const a = sheetPoint(m, cmd.p[0], cmd.p[1]), b = sheetPoint(m, cmd.p[2], cmd.p[3]), c = sheetPoint(m, cmd.p[4], cmd.p[5]);
    return {op: 'C', p: [...a, ...b, ...c]};
  }
  return {op: cmd.op, p: sheetPoint(m, cmd.p[0], cmd.p[1])};
}
function pushText(items, text) {
  const lines = String(text.text).split('\n');
  lines.forEach((line, index) => items.push({...text, text: line, y: text.y + index * text.size * 1.2}));
}
function arrowsFor(points, sw, theme, follow, name) {
  const length = 7 * sw, half = 2.8 * sw, out = [];
  const add = (tip, inward) => {
    const dx = tip[0] - inward[0], dy = tip[1] - inward[1], span = Math.hypot(dx, dy);
    if (span < 1e-9) return;
    const ux = dx / span, uy = dy / span, px = -uy, py = ux;
    const bx = tip[0] - ux * length, by = tip[1] - uy * length;
    out.push({
      kind: 'path', follow, name: name + '-arrow', evenodd: false,
      contours: [{close: true, cmds: [{op: 'M', p: tip}, {op: 'L', p: [bx + px * half, by + py * half]}, {op: 'L', p: [bx - px * half, by - py * half]}]}],
      fill: theme.ink, stroke: null, sw: 0, dash: null, cap: 'butt', opacity: 1, hatch: null,
    });
  };
  add(points[0], points[1]);
  add(points[points.length - 1], points[points.length - 2]);
  return out;
}

function drawElement(el, path, m, sw, fs, theme, items, worlds) {
  const kind = el.type;
  const follow = el.follow || null;
  const paint = paintOf(kind, el.style, sw, theme);
  const name = el.node || kind;
  const contour = (cmds, close) => items.push({kind: 'path', follow, name, evenodd: false, contours: [{close, cmds}], ...paint, arrows: false});
  if (kind === 'polygon') contour(el.points.map((p, i) => ({op: i ? 'L' : 'M', p: sheetPoint(m, p[0], p[1])})), true);
  else if (kind === 'path') items.push({
    kind: 'path', follow, name, evenodd: true, ...paint, arrows: false,
    contours: el.subpaths.map(sub => ({close: true, cmds: sub.map((p, i) => ({op: i ? 'L' : 'M', p: sheetPoint(m, p[0], p[1])}))})),
  });
  else if (kind === 'circle') contour(circleCmds(el.center[0], el.center[1], el.r).map(cmd => mapCmd(m, cmd)), true);
  else if (kind === 'line') contour([{op: 'M', p: sheetPoint(m, el.from[0], el.from[1])}, {op: 'L', p: sheetPoint(m, el.to[0], el.to[1])}], false);
  else if (kind === 'polyline') contour(el.points.map((p, i) => ({op: i ? 'L' : 'M', p: sheetPoint(m, p[0], p[1])})), false);
  else if (kind === 'group') el.children.forEach((child, index) => walk(child, path + '/children/' + index, m, sw, fs, theme, items, worlds));
  else if (kind === 'dimension' || kind === 'arcDimension') {
    let pts;
    if (kind === 'dimension') pts = [sheetPoint(m, el.from[0], el.from[1]), sheetPoint(m, el.to[0], el.to[1])];
    else pts = Array.from({length: 41}, (_, k) => {
      const a = (el.from_deg + (el.to_deg - el.from_deg) * k / 40) * DEG;
      return sheetPoint(m, el.center[0] + el.radius * Math.sin(a), el.center[1] + el.radius * Math.cos(a));
    });
    contour(pts.map((p, i) => ({op: i ? 'L' : 'M', p})), false);
    items.push(...arrowsFor(pts, paint.sw, theme, follow, name));
    const mid = (el.from_deg + el.to_deg) / 2 * DEG;
    const at = el.text_at || (kind === 'dimension'
      ? [(el.from[0] + el.to[0]) / 2, (el.from[1] + el.to[1]) / 2]
      : [el.center[0] + (el.radius + fs * 1.1) * Math.sin(mid), el.center[1] + (el.radius + fs * 1.1) * Math.cos(mid)]);
    const spot = sheetPoint(m, at[0], at[1]);
    pushText(items, {kind: 'text', follow, name: name + '-text', x: spot[0], y: spot[1], text: el.text, size: fs, weight: 600, anchor: 'middle', rotate: kind === 'dimension' ? sheetAngle(m, el.text_rotate_deg) : 0, fill: theme.ink, mono: false, tracking: 0});
  } else if (kind === 'text') {
    const spot = sheetPoint(m, el.at[0], el.at[1]);
    const raw = el.bind ? String(el.text).replace('{angle}', angleReadout(el._cycle)) : el.text;
    pushText(items, {kind: 'text', follow, name, x: spot[0], y: spot[1], text: raw, size: el.size || fs, weight: el.weight || 400, anchor: el.anchor || 'start', rotate: sheetAngle(m, el.rotate_deg), fill: theme.ink, mono: !!el.bind, tracking: 0});
  } else throw new Error(`Export cannot express scene3d sheet element "${kind}" at "${path}"`);
}
function walk(el, path, parent, sw, fs, theme, items, worlds) {
  if (!el || typeof el !== 'object' || typeof el.type !== 'string')
    throw new Error(`Export cannot express scene3d sheet element at "${path}"`);
  let local = ID2;
  if (el.follow) {
    local = worlds[el.follow];
    if (!local) throw new Error(`Export cannot express scene3d sheet follow "${el.follow}" at "${path}"`);
  }
  const m = compose(parent, local);
  if (el.type === 'text') el = {...el, _cycle: walk.cycle};
  drawElement(el, path, m, sw, fs, theme, items, worlds);
}

function layoutView(scene, view, index, worlds, theme) {
  const [x0, y0, w, h] = view.view_box;
  const base = Math.max(w, h * 1.35), fs = base / 78, sw = base / 760, pad = w * 0.02, head = h * 0.1;
  const foot = view.title_block && view.title_block.length ? h * 0.15 : h * 0.06;
  const vb = [x0 - pad, -(y0 + h) - head, w + 2 * pad, h + head + foot];
  const L = vb[0] + pad * 0.6, R = vb[0] + vb[2] - pad * 0.6;
  const items = [];
  const rect = (x, y, rw, rh, paint, name) => items.push({
    kind: 'path', follow: null, name, evenodd: false,
    contours: [{close: true, cmds: [{op: 'M', p: [x, y]}, {op: 'L', p: [x + rw, y]}, {op: 'L', p: [x + rw, y + rh]}, {op: 'L', p: [x, y + rh]}]}],
    ...paint,
  });
  rect(vb[0], vb[1], vb[2], vb[3], {fill: theme.sheet, stroke: null, sw: 0, dash: null, cap: 'butt', opacity: 1, hatch: null}, 'sheet');
  rect(vb[0] + pad * 0.3, vb[1] + pad * 0.3, vb[2] - pad * 0.6, vb[3] - pad * 0.6, {fill: null, stroke: theme.ink2, sw: sw * 1.2, dash: null, cap: 'butt', opacity: 1, hatch: null}, 'border');
  pushText(items, {kind: 'text', follow: null, name: 'title', x: L + pad * 0.5, y: vb[1] + head * 0.42, text: view.title, size: fs * 1.28, weight: 700, anchor: 'start', rotate: 0, fill: theme.ink, mono: false, tracking: fs * 0.08});
  if (view.subtitle) pushText(items, {kind: 'text', follow: null, name: 'subtitle', x: L + pad * 0.5, y: vb[1] + head * 0.42 + fs * 1.6, text: view.subtitle, size: fs * 0.96, weight: 400, anchor: 'start', rotate: 0, fill: theme.ink2, mono: false, tracking: 0});
  walk.cycle = scene.kinematics ? (scene.kinematics.cycle_deg || 360) : 360;
  let bound = false;
  const see = elements => elements.forEach(el => { if (el && el.bind) bound = true; if (el && el.type === 'group') see(el.children || []); });
  see(view.elements || []);
  (view.elements || []).forEach((el, i) => walk(el, '/views2d/' + index + '/elements/' + i, ID2, sw, fs, theme, items, worlds));
  for (const callout of view.callouts || []) {
    const anchor = [callout.anchor[0], -callout.anchor[1]], label = [callout.label[0], -callout.label[1]];
    const edge = callout.side === 'left' ? L + pad * 0.4 : R - pad * 0.4;
    items.push({
      kind: 'path', follow: null, name: 'callout', evenodd: false,
      contours: [{close: false, cmds: [{op: 'M', p: anchor}, {op: 'L', p: label}, {op: 'L', p: [edge, label[1]]}]}],
      fill: null, stroke: theme.ink2, sw: sw * 0.9, dash: null, cap: 'butt', opacity: 1, hatch: null,
    });
    items.push({
      kind: 'path', follow: null, name: 'callout-dot', evenodd: false,
      contours: [{close: true, cmds: circleCmds(anchor[0], anchor[1], sw * 2.4)}],
      fill: theme.ink2, stroke: null, sw: 0, dash: null, cap: 'butt', opacity: 1, hatch: null,
    });
    const align = callout.side === 'left' ? 'start' : 'end';
    pushText(items, {kind: 'text', follow: null, name: 'callout-text', x: edge, y: label[1] - fs * 0.4, text: callout.text, size: fs, weight: 600, anchor: align, rotate: 0, fill: theme.ink, mono: false, tracking: 0});
    if (callout.sub) pushText(items, {kind: 'text', follow: null, name: 'callout-sub', x: edge, y: label[1] + fs * 1.1, text: callout.sub, size: fs * 0.88, weight: 400, anchor: align, rotate: 0, fill: theme.ink2, mono: false, tracking: 0});
  }
  if (view.title_block && view.title_block.length) {
    const rows = view.title_block.length, rh = foot * 0.78 / Math.max(rows, 3), tbw = Math.min(w * 0.46, vb[2] * 0.5);
    const bx = R - pad * 0.3 - tbw, by = vb[1] + vb[3] - pad * 0.9 - rh * rows;
    rect(bx, by, tbw, rh * rows, {fill: null, stroke: theme.ink2, sw, dash: null, cap: 'butt', opacity: 1, hatch: null}, 'title-block');
    view.title_block.forEach((line, i) => {
      if (i) items.push({
        kind: 'path', follow: null, name: 'title-rule', evenodd: false,
        contours: [{close: false, cmds: [{op: 'M', p: [bx, by + rh * i]}, {op: 'L', p: [bx + tbw, by + rh * i]}]}],
        fill: null, stroke: theme.ink2, sw: sw * 0.8, dash: null, cap: 'butt', opacity: 1, hatch: null,
      });
      pushText(items, {kind: 'text', follow: null, name: 'title-line', x: bx + fs * 0.8, y: by + rh * i + rh * 0.66, text: line, size: i ? fs * 0.9 : fs, weight: i ? 400 : 700, anchor: 'start', rotate: 0, fill: i ? theme.ink2 : theme.ink, mono: false, tracking: 0});
    });
  }
  if (scene.kinematics && !bound) pushText(items, {kind: 'text', follow: null, name: 'angle', x: L + pad * 0.5, y: vb[1] + vb[3] - pad * 1.2, text: '\u03b8 = ' + angleReadout(walk.cycle), size: fs * 0.95, weight: 400, anchor: 'start', rotate: 0, fill: theme.ink2, mono: true, tracking: 0});
  return {id: view.id, title: view.title, vb, sw, fs, theme, items};
}

export function layoutSheets(scene) {
  const checked = validate(scene);
  if (!checked.ok) throw new Error('scene3d spec is invalid: ' + JSON.stringify({errors: checked.errors, warnings: checked.warnings}));
  const views = scene.views2d || [];
  if (!views.length) throw new Error('Scene3D svg, pdf and pptx export the 2D sheets; this scene has no views2d. Export HTML for the WebGL view.');
  const worlds = planarWorld(scene);
  const theme = themeOf(scene);
  return views.map((view, index) => layoutView(scene, view, index, worlds, theme));
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[ch]));
}
function pathData(contour) {
  let d = '';
  for (const cmd of contour.cmds) {
    if (cmd.op === 'M') d += 'M' + num(cmd.p[0]) + ' ' + num(cmd.p[1]);
    else if (cmd.op === 'L') d += 'L' + num(cmd.p[0]) + ' ' + num(cmd.p[1]);
    else d += 'C' + cmd.p.map(num).join(' ');
  }
  return d + (contour.close ? 'Z' : '');
}
function svgPaint(item, hatchId) {
  const fill = item.hatch ? 'url(#' + hatchId + ')' : item.fill ? item.fill : 'none';
  const stroke = item.stroke || 'none';
  let style = 'fill:' + fill + ';stroke:' + stroke + ';stroke-width:' + num(item.sw || 0) + ';stroke-linejoin:round';
  if (item.cap === 'round') style += ';stroke-linecap:round';
  if (item.dash) style += ';stroke-dasharray:' + item.dash.map(num).join(' ');
  if (item.opacity !== 1) style += ';fill-opacity:' + num(item.opacity);
  if (item.evenodd) style += ';fill-rule:evenodd';
  return style;
}
function svgOf(sheets) {
  const widths = sheets.map(sheet => sheet.vb[2]);
  const width = 960;
  const heights = sheets.map(sheet => width * sheet.vb[3] / sheet.vb[2]);
  const total = heights.reduce((a, b) => a + b, 0);
  let y = 0;
  const parts = sheets.map((sheet, index) => {
    const hatch = (id, rot, gap, line) => '<pattern id="' + id + '" width="' + num(gap) + '" height="' + num(gap) + '" patternUnits="userSpaceOnUse" patternTransform="rotate(' + rot + ')"><line x1="0" y1="0" x2="0" y2="' + num(gap) + '" stroke="' + sheet.theme.hatch + '" stroke-width="' + num(line) + '"/></pattern>';
    const defs = hatch('hA' + index, 45, sheet.sw * 7, sheet.sw * 0.7) + hatch('hB' + index, -45, sheet.sw * 4, sheet.sw * 0.7) + hatch('hC' + index, 45, sheet.sw * 12, sheet.sw * 0.55);
    const body = sheet.items.map(item => {
      if (item.kind === 'text') {
        const anchor = item.anchor === 'middle' ? 'middle' : item.anchor === 'end' ? 'end' : 'start';
        const transform = item.rotate ? ' transform="rotate(' + num(item.rotate) + ' ' + num(item.x) + ' ' + num(item.y) + ')"' : '';
        const tracking = item.tracking ? ';letter-spacing:' + num(item.tracking) : '';
        const family = item.mono ? 'Consolas, Courier New, monospace' : 'Segoe UI, Helvetica, Arial, sans-serif';
        return '<text x="' + num(item.x) + '" y="' + num(item.y) + '"' + transform + ' text-anchor="' + anchor + '" style="fill:' + item.fill + ';font-family:' + family + ';font-weight:' + item.weight + ';font-size:' + num(item.size) + tracking + '">' + esc(item.text) + '</text>';
      }
      const hid = item.hatch ? (item.hatch.rot < 0 ? 'hB' : item.hatch.gap > sheet.sw * 9 ? 'hC' : 'hA') + index : '';
      const follow = item.follow ? ' data-follow="' + esc(item.follow) + '"' : '';
      return '<path' + follow + ' d="' + item.contours.map(pathData).join(' ') + '" style="' + svgPaint(item, hid) + '"/>';
    }).join('');
    const block = '<svg x="0" y="' + num(y) + '" width="' + width + '" height="' + num(heights[index]) + '" viewBox="' + sheet.vb.map(num).join(' ') + '"><defs>' + defs + '</defs>' + body + '</svg>';
    y += heights[index];
    return block;
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + num(total) + '" viewBox="0 0 ' + width + ' ' + num(total) + '">\n<!-- DiagramEngine 8.0.0 scene3d sheets at kinematic rest. The WebGL view remains the HTML export. -->\n' + parts + '\n</svg>\n';
}

const WIN1252 = new Map([[0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C], [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B], [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F]]);
function pdfByte(cp, where) {
  if (cp >= 32 && cp <= 126) return cp;
  if (cp >= 0xA0 && cp <= 0xFF) return cp;
  if (WIN1252.has(cp)) return WIN1252.get(cp);
  throw new Error('Export cannot express scene3d sheet text U+' + cp.toString(16).toUpperCase().padStart(4, '0') + ' at "' + where + '"');
}
function pdfString(bytes) {
  let out = '(';
  for (const b of bytes) out += b === 0x28 || b === 0x29 || b === 0x5C ? '\\' + String.fromCharCode(b) : b < 32 || b > 126 ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b);
  return out + ')';
}
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(v => num(v)).join(' ');
}
function pdfStream(body) {
  return '<< /Length ' + Buffer.byteLength(body, 'latin1') + ' >>\nstream\n' + body + '\nendstream';
}
function flattenCubic(x0, y0, x1, y1, x2, y2, x3, y3, pts, depth) {
  const dx = x3 - x0, dy = y3 - y0, len = Math.hypot(dx, dy) || 1;
  const flat = Math.abs((x1 - x0) * dy - (y1 - y0) * dx) / len < 0.2 && Math.abs((x2 - x0) * dy - (y2 - y0) * dx) / len < 0.2;
  if (flat || depth > 8) { pts.push([x3, y3]); return; }
  const x01 = (x0 + x1) / 2, y01 = (y0 + y1) / 2, x12 = (x1 + x2) / 2, y12 = (y1 + y2) / 2, x23 = (x2 + x3) / 2, y23 = (y2 + y3) / 2;
  const x012 = (x01 + x12) / 2, y012 = (y01 + y12) / 2, x123 = (x12 + x23) / 2, y123 = (y12 + y23) / 2;
  const x0123 = (x012 + x123) / 2, y0123 = (y012 + y123) / 2;
  flattenCubic(x0, y0, x01, y01, x012, y012, x0123, y0123, pts, depth + 1);
  flattenCubic(x0123, y0123, x123, y123, x23, y23, x3, y3, pts, depth + 1);
}
function contourRing(contour) {
  const pts = [];
  let cx = 0, cy = 0;
  for (const cmd of contour.cmds) {
    if (cmd.op === 'M' || cmd.op === 'L') { cx = cmd.p[0]; cy = cmd.p[1]; pts.push([cx, cy]); }
    else { flattenCubic(cx, cy, cmd.p[0], cmd.p[1], cmd.p[2], cmd.p[3], cmd.p[4], cmd.p[5], pts, 0); cx = cmd.p[4]; cy = cmd.p[5]; }
  }
  if (contour.close && pts.length > 1) {
    const a = pts[0], b = pts[pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) pts.push([a[0], a[1]]);
  }
  return pts;
}
function segmentHit(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return null;
  return Math.min(1, Math.max(0, t));
}
function insideEvenOdd(x, y, rings) {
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
function hatchSegments(item) {
  const rings = item.contours.map(contourRing).filter(ring => ring.length > 2);
  if (!rings.length) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const rot = item.hatch.rot * DEG, dx = -Math.sin(rot), dy = Math.cos(rot), px = Math.cos(rot), py = Math.sin(rot);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const half = Math.hypot(x1 - x0, y1 - y0) / 2 + item.hatch.gap;
  let min = Infinity, max = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
    const t = (x - cx) * px + (y - cy) * py;
    min = Math.min(min, t); max = Math.max(max, t);
  }
  const gap = item.hatch.gap, out = [];
  for (let t = Math.ceil(min / gap) * gap; t <= max + 1e-6; t += gap) {
    const ox = cx + px * t, oy = cy + py * t;
    const a = [ox - dx * half, oy - dy * half], b = [ox + dx * half, oy + dy * half];
    const cuts = [0, 1];
    for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) {
      const hit = segmentHit(a, b, ring[i], ring[i + 1]);
      if (hit !== null) cuts.push(hit);
    }
    cuts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 1e-6) continue;
      const mid = (cuts[i] + cuts[i + 1]) / 2;
      const x = a[0] + (b[0] - a[0]) * mid, y = a[1] + (b[1] - a[1]) * mid;
      if (!insideEvenOdd(x, y, rings)) continue;
      out.push([[a[0] + (b[0] - a[0]) * cuts[i], a[1] + (b[1] - a[1]) * cuts[i]], [a[0] + (b[0] - a[0]) * cuts[i + 1], a[1] + (b[1] - a[1]) * cuts[i + 1]]]);
    }
  }
  return out;
}
function pdfPattern(pattern) {
  const rad = pattern.rot * DEG, cos = Math.cos(rad), sin = Math.sin(rad);
  const pad = pattern.width;
  const body = num(pattern.width) + ' w\n0 J\n' + rgb(pattern.color) + ' RG\n0 0 m\n0 ' + num(pattern.step) + ' l\nS\n';
  // Pattern space is y-up. SVG sheet space is y-down, so a vertical cell line
  // rotated by theta must land on the same undirected page line. This rotation
  // has determinant +1: (1, 0) goes to (cos, -sin) and (0, 1) goes to (sin, cos).
  const matrix = [cos, -sin, sin, cos, 0, 0].map(num).join(' ');
  const box = [-pad, 0, pattern.step + pad, pattern.step].map(num).join(' ');
  return '<< /Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /Resources << >> /BBox [' + box + '] /XStep ' + num(pattern.step) + ' /YStep ' + num(pattern.step) + ' /Matrix [' + matrix + '] /Length ' + Buffer.byteLength(body, 'latin1') + ' >>\nstream\n' + body + 'endstream';
}
function pdfOf(sheets) {
  const longSide = 720;
  const theta = pdfStream('80 w\n1 J\n350 400 m\n350 510 439 600 550 600 c\n661 600 750 510 750 400 c\n750 290 661 200 550 200 c\n439 200 350 290 350 400 c\nS\n120 400 m\n780 400 l\nS\n');
  const objects = [null];
  const pageIds = [];
  const fontTheta = 6, gs = 7, thetaProc = 8;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>';
  objects[thetaProc] = theta;
  objects[fontTheta] = '<< /Type /Font /Subtype /Type3 /FontMatrix [0.001 0 0 0.001 0 0] /FontBBox [0 0 800 800] /Encoding << /Type /Encoding /Differences [1 /theta] >> /FirstChar 1 /LastChar 1 /Widths [800] /CharProcs << /theta ' + thetaProc + ' 0 R >> >>';
  objects[gs] = '<< /Type /ExtGState /ca 0.14 >>';
  const plans = [];
  sheets.forEach(sheet => {
    const scale = longSide / Math.max(sheet.vb[2], sheet.vb[3]);
    const pageW = sheet.vb[2] * scale, pageH = sheet.vb[3] * scale;
    const map = (x, y) => [(x - sheet.vb[0]) * scale, pageH - (y - sheet.vb[1]) * scale];
    const ops = [];
    const patterns = [];
    const patternName = hatch => {
      const step = hatch.gap * scale, width = hatch.line * scale;
      const key = num(hatch.rot) + ' ' + num(step) + ' ' + num(width) + ' ' + hatch.color;
      let found = patterns.find(entry => entry.key === key);
      if (!found) {
        found = {key, name: 'H' + patterns.length, step, width, color: hatch.color, rot: hatch.rot};
        patterns.push(found);
      }
      return found.name;
    };
    const writeContour = contour => {
      contour.cmds.forEach(cmd => {
        if (cmd.op === 'M' || cmd.op === 'L') { const [x, y] = map(cmd.p[0], cmd.p[1]); ops.push(num(x) + ' ' + num(y) + (cmd.op === 'M' ? ' m' : ' l')); }
        else { const p = [0, 1, 2, 3, 4, 5].map(i => i % 2 ? map(cmd.p[i - 1], cmd.p[i])[1] : map(cmd.p[i], cmd.p[i + 1])[0]); ops.push(p.map(num).join(' ') + ' c'); }
      });
      if (contour.close) ops.push('h');
    };
    for (const item of sheet.items) {
      if (item.kind === 'text') {
        const [x, y] = map(item.x, item.y);
        const size = Math.max(item.size * scale, 0.01);
        const width = [...item.text].reduce((sum, ch) => sum + (ch === '\u03b8' ? 0.8 : item.mono ? 0.6 : 0.52), 0) * size + Math.max(0, [...item.text].length - 1) * item.tracking * scale;
        const shift = item.anchor === 'middle' ? width / 2 : item.anchor === 'end' ? width : 0;
        const rad = -item.rotate * DEG, a = Math.cos(rad), b = Math.sin(rad);
        const ex = x - a * shift, ey = y - b * shift;
        ops.push('q', 'BT', rgb(item.fill) + ' rg', rgb(item.fill) + ' RG');
        ops.push(num(a) + ' ' + num(b) + ' ' + num(-b) + ' ' + num(a) + ' ' + num(ex) + ' ' + num(ey) + ' Tm');
        if (item.tracking) ops.push(num(item.tracking * scale) + ' Tc');
        const font = item.mono ? '/F3' : item.weight >= 600 ? '/F2' : '/F1';
        let bytes = [], flush = () => { if (!bytes.length) return; ops.push(font + ' ' + num(size) + ' Tf ' + pdfString(bytes) + ' Tj'); bytes = []; };
        for (const ch of item.text) {
          if (ch === '\u03b8') { flush(); ops.push('/F4 ' + num(size) + ' Tf (\\001) Tj'); continue; }
          bytes.push(pdfByte(ch.codePointAt(0), item.name));
        }
        flush();
        ops.push('ET', 'Q');
        continue;
      }
      ops.push('q');
      if (item.opacity !== 1) ops.push('/GS1 gs');
      for (const contour of item.contours) writeContour(contour);
      if (item.hatch) ops.push('/Pattern cs /' + patternName(item.hatch) + ' scn');
      else if (item.fill) ops.push(rgb(item.fill) + ' rg');
      if (item.stroke) ops.push(rgb(item.stroke) + ' RG', num((item.sw || 0) * scale) + ' w', item.cap === 'round' ? '1 J 1 j' : '0 J 1 j', item.dash ? '[' + item.dash.map(v => num(v * scale)).join(' ') + '] 0 d' : '[] 0 d');
      const painted = item.hatch || item.fill;
      const fillOp = item.evenodd ? (item.stroke && painted ? 'B*' : painted ? 'f*' : item.stroke ? 'S' : 'n') : item.stroke && painted ? 'B' : painted ? 'f' : item.stroke ? 'S' : 'n';
      ops.push(fillOp, 'Q');
    }
    plans.push({ops, patterns, pageW, pageH});
  });
  let nextId = 9;
  for (const plan of plans) {
    const contentId = nextId++;
    for (const pattern of plan.patterns) pattern.id = nextId++;
    const pageId = nextId++;
    objects[contentId] = pdfStream(plan.ops.join('\n') + '\n');
    for (const pattern of plan.patterns) objects[pattern.id] = pdfPattern(pattern);
    const patternDict = plan.patterns.map(pattern => '/' + pattern.name + ' ' + pattern.id + ' 0 R').join(' ');
    const patternRes = patternDict ? ' /Pattern << ' + patternDict + ' >>' : '';
    objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(plan.pageW) + ' ' + num(plan.pageH) + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> /ExtGState << /GS1 7 0 R >>' + patternRes + ' >> /Contents ' + contentId + ' 0 R >>';
    pageIds.push(pageId);
  }
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Count ' + pageIds.length + ' /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] >>';
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    if (!objects[i]) throw new Error('Export cannot express scene3d PDF object ' + i);
    offsets[i] = Buffer.byteLength(out, 'latin1');
    out += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const start = Buffer.byteLength(out, 'latin1');
  out += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i++) out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  out += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
  return Buffer.from(out, 'latin1');
}

const SLIDE_W = 12192000, SLIDE_H = 6858000, MARGIN = 365760;
function emuColor(hex) { return hex.slice(1).toUpperCase(); }
function pptxOf(sheets) {
  const slides = sheets.map((sheet, index) => {
    const boxW = SLIDE_W - 2 * MARGIN, boxH = SLIDE_H - 2 * MARGIN;
    const scale = Math.min(boxW / sheet.vb[2], boxH / sheet.vb[3]);
    const drawnW = sheet.vb[2] * scale, drawnH = sheet.vb[3] * scale;
    const ox = MARGIN + (boxW - drawnW) / 2, oy = MARGIN + (boxH - drawnH) / 2;
    const map = (x, y) => [ox + (x - sheet.vb[0]) * scale, oy + (y - sheet.vb[1]) * scale];
    let nextId = 2;
    const shapes = [];
    const paint = item => {
      let fill = '<a:noFill/>';
      if (item.fill && !item.hatch) {
        const alpha = item.opacity !== 1 ? '<a:alpha val="' + Math.round(item.opacity * 100000) + '"/>' : '';
        fill = '<a:solidFill><a:srgbClr val="' + emuColor(item.fill) + '">' + alpha + '</a:srgbClr></a:solidFill>';
      }
      let ln = '<a:ln><a:noFill/></a:ln>';
      if (item.stroke) {
        const dash = item.dash ? '<a:custDash>' + pairDash(item.dash, item.sw) + '</a:custDash>' : '';
        ln = '<a:ln w="' + Math.max(1, Math.round(item.sw * scale)) + '" cap="' + (item.cap === 'round' ? 'rnd' : 'flat') + '"><a:solidFill><a:srgbClr val="' + emuColor(item.stroke) + '"/></a:solidFill><a:round/>' + dash + '</a:ln>';
      }
      return fill + ln;
    };
    for (const item of sheet.items) {
      if (item.kind === 'text') {
        const size = Math.max(item.size * scale / 127, 1);
        const width = Math.max(size * 127, [...item.text].reduce((sum, ch) => sum + (ch === '\u03b8' ? 0.8 : item.mono ? 0.6 : 0.56), 0) * item.size * scale * 1.15);
        const height = item.size * scale * 1.25;
        const [ax, ay] = map(item.x, item.y);
        const left = item.anchor === 'middle' ? ax - width / 2 : item.anchor === 'end' ? ax - width : ax;
        const top = ay - item.size * scale * 0.92;
        const cx = left + width / 2, cy = top + height / 2;
        const vx = item.anchor === 'middle' ? 0 : item.anchor === 'end' ? width / 2 : -width / 2;
        const vy = ay - cy;
        const rad = (item.rotate || 0) * DEG, rx = vx * Math.cos(rad) - vy * Math.sin(rad), ry = vx * Math.sin(rad) + vy * Math.cos(rad);
        const centerX = ax - rx, centerY = ay - ry;
        let deg = item.rotate % 360; if (deg < 0) deg += 360;
        const rot = Math.round(deg * 60000);
        const align = item.anchor === 'middle' ? 'ctr' : item.anchor === 'end' ? 'r' : 'l';
        const face = item.mono ? 'Consolas' : 'Arial';
        const spc = item.tracking ? ' spc="' + Math.round(item.tracking * scale / 127) + '"' : '';
        shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (nextId++) + '" name="' + esc(item.name) + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="' + rot + '"><a:off x="' + Math.round(centerX - width / 2) + '" y="' + Math.round(centerY - height / 2) + '"/><a:ext cx="' + Math.max(1, Math.round(width)) + '" cy="' + Math.max(1, Math.round(height)) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"/><a:lstStyle/><a:p><a:pPr algn="' + align + '"/><a:r><a:rPr lang="en-US" sz="' + Math.round(size) + '" b="' + (item.weight >= 600 ? 1 : 0) + '"' + spc + ' dirty="0"><a:solidFill><a:srgbClr val="' + emuColor(item.fill) + '"/></a:solidFill><a:latin typeface="' + face + '"/></a:rPr><a:t>' + esc(item.text) + '</a:t></a:r></a:p></p:txBody></p:sp>');
        continue;
      }
      const pts = item.contours.flatMap(contour => contour.cmds.flatMap(cmd => cmd.op === 'C' ? [[cmd.p[0], cmd.p[1]], [cmd.p[2], cmd.p[3]], [cmd.p[4], cmd.p[5]]] : [cmd.p]));
      const mapped = pts.map(p => map(p[0], p[1]));
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of mapped) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
      const pad = item.fill || item.hatch ? 0 : Math.max(1, Math.round((item.sw || 0) * scale / 2));
      const offX = Math.round(minX - pad), offY = Math.round(minY - pad);
      const extX = Math.max(1, Math.round(maxX + pad) - offX), extY = Math.max(1, Math.round(maxY + pad) - offY);
      const local = (x, y) => [Math.max(0, Math.min(extX, Math.round(x - offX))), Math.max(0, Math.min(extY, Math.round(y - offY)))];
      const commands = item.contours.map(contour => contour.cmds.map(cmd => {
        if (cmd.op === 'M') { const p = local(...map(cmd.p[0], cmd.p[1])); return '<a:moveTo><a:pt x="' + p[0] + '" y="' + p[1] + '"/></a:moveTo>'; }
        if (cmd.op === 'L') { const p = local(...map(cmd.p[0], cmd.p[1])); return '<a:lnTo><a:pt x="' + p[0] + '" y="' + p[1] + '"/></a:lnTo>'; }
        const p = [0, 1, 2].map(i => local(...map(cmd.p[i * 2], cmd.p[i * 2 + 1])));
        return '<a:cubicBezTo><a:pt x="' + p[0][0] + '" y="' + p[0][1] + '"/><a:pt x="' + p[1][0] + '" y="' + p[1][1] + '"/><a:pt x="' + p[2][0] + '" y="' + p[2][1] + '"/></a:cubicBezTo>';
      }).join('') + (contour.close ? '<a:close/>' : '')).join('');
      shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (nextId++) + '" name="' + esc(item.name) + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + offX + '" y="' + offY + '"/><a:ext cx="' + extX + '" cy="' + extY + '"/></a:xfrm><a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="' + extX + '" h="' + extY + '" fill="' + (item.evenodd ? 'evenOdd' : 'norm') + '">' + commands + '</a:path></a:pathLst></a:custGeom>' + paint(item) + '</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>');
      if (!item.hatch) continue;
      const segments = hatchSegments(item).map(([p, q]) => [map(p[0], p[1]), map(q[0], q[1])]);
      let hx0 = Infinity, hy0 = Infinity, hx1 = -Infinity, hy1 = -Infinity;
      for (const [a, b] of segments) for (const [x, y] of [a, b]) { hx0 = Math.min(hx0, x); hy0 = Math.min(hy0, y); hx1 = Math.max(hx1, x); hy1 = Math.max(hy1, y); }
      if (!Number.isFinite(hx0)) continue;
      const hoffX = Math.round(hx0), hoffY = Math.round(hy0);
      const hextX = Math.max(1, Math.round(hx1) - hoffX), hextY = Math.max(1, Math.round(hy1) - hoffY);
      const hlocal = (x, y) => [Math.max(0, Math.min(hextX, Math.round(x - hoffX))), Math.max(0, Math.min(hextY, Math.round(y - hoffY)))];
      const hpaths = segments.map(([a, b]) => {
        const p = hlocal(a[0], a[1]), q = hlocal(b[0], b[1]);
        if (p[0] === q[0] && p[1] === q[1]) return '';
        return '<a:path w="' + hextX + '" h="' + hextY + '"><a:moveTo><a:pt x="' + p[0] + '" y="' + p[1] + '"/></a:moveTo><a:lnTo><a:pt x="' + q[0] + '" y="' + q[1] + '"/></a:lnTo></a:path>';
      }).join('');
      if (!hpaths) continue;
      const weight = Math.max(1, Math.round(item.hatch.line * scale));
      shapes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (nextId++) + '" name="' + esc(item.name) + '-hatch"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + hoffX + '" y="' + hoffY + '"/><a:ext cx="' + hextX + '" cy="' + hextY + '"/></a:xfrm><a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst>' + hpaths + '</a:pathLst></a:custGeom><a:noFill/><a:ln w="' + weight + '" cap="flat"><a:solidFill><a:srgbClr val="' + emuColor(item.hatch.color) + '"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>');
    }
    const bg = emuColor(sheet.theme.sheet);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld name="' + esc(sheet.title) + '"><p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + bg + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/><a:chOff x="0" y="0"/><a:chExt cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/></a:xfrm></p:grpSpPr>' + shapes.join('') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  });
  const rel = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  const files = {
    '[Content_Types].xml': contentTypes(slides.length),
    '_rels/.rels': rel + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    'docProps/core.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + esc(sheets.map(sheet => sheet.title).join('; ')) + '</dc:title><dc:creator>DiagramEngine 8.0.0</dc:creator><cp:lastModifiedBy>DiagramEngine 8.0.0</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:modified></cp:coreProperties>',
    'docProps/app.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>DiagramEngine 8.0.0</Application><PresentationFormat>On-screen Show (16:9)</PresentationFormat><Slides>' + slides.length + '</Slides></Properties>',
    'ppt/presentation.xml': presentationXml(slides.length),
    'ppt/_rels/presentation.xml.rels': rel + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' + slides.map((_, i) => '<Relationship Id="rId' + (i + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (i + 1) + '.xml"/>').join('') + '</Relationships>',
    'ppt/slideMasters/slideMaster1.xml': masterXml(),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rel + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>',
    'ppt/slideLayouts/slideLayout1.xml': layoutXml(),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rel + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>',
    'ppt/theme/theme1.xml': themeXml(),
  };
  slides.forEach((xml, i) => {
    files['ppt/slides/slide' + (i + 1) + '.xml'] = xml;
    files['ppt/slides/_rels/slide' + (i + 1) + '.xml.rels'] = rel + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>';
  });
  const packed = {};
  for (const name of Object.keys(files)) packed[name] = strToU8(files[name]);
  // DOS dates start in 1980, so an epoch mtime is rejected. One UTC instant stays stable on a machine.
  return zipSync(packed, {level: 6, mtime: Date.UTC(2026, 0, 1), os: 0});
}
function pairDash(dash, sw) {
  const unit = sw || 1;
  let out = '';
  for (let i = 0; i < dash.length; i += 2) out += '<a:ds d="' + Math.round(dash[i] / unit * 100000) + '" sp="' + Math.round((dash[i + 1] || 0) / unit * 100000) + '"/>';
  return out;
}
function contentTypes(count) {
  const slides = Array.from({length: count}, (_, i) => '<Override PartName="/ppt/slides/slide' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>').join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' + slides + '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
}
function presentationXml(count) {
  const ids = Array.from({length: count}, (_, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>').join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + ids + '</p:sldIdLst><p:sldSz cx="' + SLIDE_W + '" cy="' + SLIDE_H + '" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>';
}
function masterXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld name="DiagramEngine"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/><a:chOff x="0" y="0"/><a:chExt cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>';
}
function layoutXml() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/><a:chOff x="0" y="0"/><a:chExt cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
}
function themeXml() {
  const scheme = 'dk1:1d2733,lt1:ffffff,dk2:0f151d,lt2:fbfbf8,accent1:5cc8ff,accent2:ff8a1f,accent3:536170,accent4:6a7888,accent5:7f8d9b,accent6:c3cfdb,hlink:0a78d0,folHlink:dd6a00'.split(',').map(pair => {
    const [name, hex] = pair.split(':');
    return '<a:' + name + '><a:srgbClr val="' + hex.toUpperCase() + '"/></a:' + name + '>';
  }).join('');
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = '<a:ln w="6350" cap="flat"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>';
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="DiagramEngine"><a:themeElements><a:clrScheme name="DiagramEngine">' + scheme + '</a:clrScheme><a:fontScheme name="DiagramEngine"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="DiagramEngine"><a:fillStyleLst>' + fill + fill + fill + '</a:fillStyleLst><a:lnStyleLst>' + line + line + line + '</a:lnStyleLst><a:effectStyleLst>' + effect + effect + effect + '</a:effectStyleLst><a:bgFillStyleLst>' + fill + fill + fill + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
}

function b64(bytes) { return Buffer.from(bytes).toString('base64'); }

export function exportScene3DSheets(scene, format) {
  const sheets = layoutSheets(scene);
  if (format === 'svg') return {encoding: 'utf8', media: 'image/svg+xml', body: svgOf(sheets)};
  if (format === 'pdf') return {encoding: 'base64', media: 'application/pdf', body: b64(pdfOf(sheets))};
  if (format === 'pptx') return {encoding: 'base64', media: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', body: b64(pptxOf(sheets))};
  throw new Error('exportScene3D format is svg, pdf or pptx');
}
