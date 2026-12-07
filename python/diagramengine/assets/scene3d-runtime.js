(function () {
'use strict';
function __scene3dStart(SPEC) {
const T_START = performance.now();
const DEG = Math.PI / 180;
const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);

/* ---------------- math (column-major mat4) ---------------- */
const M = {
  I() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) { const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; }
    return o; },
  T(x, y, z) { const m = M.I(); m[12] = x; m[13] = y; m[14] = z; return m; },
  RX(t) { const c = Math.cos(t), s = Math.sin(t), m = M.I(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  RY(t) { const c = Math.cos(t), s = Math.sin(t), m = M.I(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  RZ(t) { const c = Math.cos(t), s = Math.sin(t), m = M.I(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  chain(...ms) { return ms.reduce((a, b) => M.mul(a, b)); },
  persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; },
  look(e, c, u) { const f = V.norm(V.sub(c, e)), s = V.norm(V.cross(f, u)), uu = V.cross(s, f), m = M.I();
    m[0] = s[0]; m[4] = s[1]; m[8] = s[2]; m[1] = uu[0]; m[5] = uu[1]; m[9] = uu[2];
    m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2]; m[12] = -V.dot(s, e); m[13] = -V.dot(uu, e); m[14] = V.dot(f, e); return m; },
  xf(m, p) { const x = p[0], y = p[1], z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; }
};
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  sc: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
};

/* ---------------- engine-owned tessellation ---------------- */
function Geo() { this.p = []; this.n = []; this.i = []; }
Geo.prototype.v = function (p, n) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); return this.p.length / 3 - 1; };
Geo.prototype.t = function (a, b, c) { // auto-orient winding to agree with vertex normals
  const P = this.p, N = this.n;
  const ux = P[3*b]-P[3*a], uy = P[3*b+1]-P[3*a+1], uz = P[3*b+2]-P[3*a+2];
  const vx = P[3*c]-P[3*a], vy = P[3*c+1]-P[3*a+1], vz = P[3*c+2]-P[3*a+2];
  const fx = uy*vz-uz*vy, fy = uz*vx-ux*vz, fz = ux*vy-uy*vx;
  const nx = N[3*a]+N[3*b]+N[3*c], ny = N[3*a+1]+N[3*b+1]+N[3*c+1], nz = N[3*a+2]+N[3*b+2]+N[3*c+2];
  if (fx*nx + fy*ny + fz*nz < 0) this.i.push(a, c, b); else this.i.push(a, b, c); };
Geo.prototype.q = function (a, b, c, d) { this.t(a, b, c); this.t(a, c, d); };

function box(g, x0, y0, z0, x1, y1, z1) {
  const F = [[[1,0,0],[[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]]], [[-1,0,0],[[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]]],
             [[0,1,0],[[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]]], [[0,-1,0],[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]]],
             [[0,0,1],[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]]], [[0,0,-1],[[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0]]]];
  for (const [n, q] of F) { const id = q.map(p => g.v(p, n)); g.q(id[0], id[1], id[2], id[3]); }
  return g; }
function cyl(g, r, z0, z1, seg = 40, cx = 0, cy = 0, caps = true) {
  const ring = []; for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    ring.push([g.v([cx + r*c, cy + r*s, z0], [c, s, 0]), g.v([cx + r*c, cy + r*s, z1], [c, s, 0])]); }
  for (let k = 0; k < seg; k++) g.q(ring[k][0], ring[k+1][0], ring[k+1][1], ring[k][1]);
  if (caps) for (const [z, nz] of [[z0, -1], [z1, 1]]) { const ctr = g.v([cx, cy, z], [0, 0, nz]); const ids = [];
    for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * Math.PI; ids.push(g.v([cx + r*Math.cos(a), cy + r*Math.sin(a), z], [0, 0, nz])); }
    for (let k = 0; k < seg; k++) g.t(ctr, ids[k], ids[k+1]); }
  return g; }
function tube(g, ri, ro, z0, z1, seg = 48) {
  const R = (r, z, n) => { const a = []; for (let k = 0; k <= seg; k++) { const t = k / seg * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
    a.push(g.v([r*c, r*s, z], n ? [n[0], n[1], n[2]] : [c * (r === ri ? -1 : 1), s * (r === ri ? -1 : 1), 0])); } return a; };
  const o0 = R(ro, z0), o1 = R(ro, z1), i0 = R(ri, z0), i1 = R(ri, z1);
  const e0o = R(ro, z0, [0,0,-1]), e0i = R(ri, z0, [0,0,-1]), e1o = R(ro, z1, [0,0,1]), e1i = R(ri, z1, [0,0,1]);
  for (let k = 0; k < seg; k++) { g.q(o0[k], o0[k+1], o1[k+1], o1[k]); g.q(i0[k], i1[k], i1[k+1], i0[k+1]);
    g.q(e0o[k], e0i[k], e0i[k+1], e0o[k+1]); g.q(e1o[k], e1o[k+1], e1i[k+1], e1i[k]); }
  return g; }
const area2 = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i+1) % pts.length]; a += p[0]*q[1] - q[0]*p[1]; } return a; };
function earclip(pts) {
  const ar = (a, b, c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  const idx = pts.map((_, i) => i), tris = []; let guard = 0;
  while (idx.length > 3 && guard++ < 20000) { let found = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
      const a = pts[i0], b = pts[i1], c = pts[i2]; if (ar(a, b, c) <= 1e-9) continue; let ok = true;
      for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; const p = pts[j];
        if (ar(a, b, p) >= 0 && ar(b, c, p) >= 0 && ar(c, a, p) >= 0) { ok = false; break; } }
      if (ok) { tris.push([i0, i1, i2]); idx.splice(i, 1); found = true; break; } }
    if (!found) break; }
  if (idx.length === 3) tris.push(idx.slice()); return tris; }
function extrude(g, poly, z0, z1, smooth = 0) {
  const pts = area2(poly) < 0 ? poly.slice().reverse() : poly.slice(), n = pts.length, en = [];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i+1) % n], dx = b[0]-a[0], dy = b[1]-a[1], l = Math.hypot(dx, dy) || 1; en.push([dy/l, -dx/l]); }
  const cs = Math.cos(smooth * DEG), nrm = (u, v) => { const x = u[0]+v[0], y = u[1]+v[1], l = Math.hypot(x, y) || 1; return [x/l, y/l]; };
  for (let i = 0; i < n; i++) { const j = (i+1) % n, a = pts[i], b = pts[j], e = en[i], ep = en[(i-1+n) % n], enx = en[j];
    const na = smooth && e[0]*ep[0] + e[1]*ep[1] > cs ? nrm(e, ep) : e, nb = smooth && e[0]*enx[0] + e[1]*enx[1] > cs ? nrm(e, enx) : e;
    g.q(g.v([a[0], a[1], z0], [na[0], na[1], 0]), g.v([b[0], b[1], z0], [nb[0], nb[1], 0]), g.v([b[0], b[1], z1], [nb[0], nb[1], 0]), g.v([a[0], a[1], z1], [na[0], na[1], 0])); }
  const tris = earclip(pts), top = pts.map(p => g.v([p[0], p[1], z1], [0, 0, 1])), bot = pts.map(p => g.v([p[0], p[1], z0], [0, 0, -1]));
  for (const [a, b, c] of tris) { g.t(top[a], top[b], top[c]); g.t(bot[a], bot[b], bot[c]); }
  return g; }
function circle(cx, cy, r, n = 32, a0 = 0, a1 = 2 * Math.PI) { const o = []; for (let k = 0; k < n; k++) { const a = a0 + (a1 - a0) * k / (n - (a1 - a0 >= 2*Math.PI - 1e-9 ? 0 : 1)); o.push([cx + r*Math.cos(a), cy + r*Math.sin(a)]); } return o; }
function hull(pts) { const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0]); const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length-2], lo[lo.length-1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length-2], up[up.length-1], q) <= 1e-9) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1)); }
function rrect(x0, y0, x1, y1, r, seg = 6, bottomSquare = false) { const o = [];
  const C = (cx, cy, a0) => { for (let k = 0; k <= seg; k++) { const a = a0 + k / seg * Math.PI / 2; o.push([cx + r*Math.cos(a), cy + r*Math.sin(a)]); } };
  if (bottomSquare) { o.push([x1, y0]); C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, Math.PI / 2); o.push([x0, y0]); }
  else { C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, Math.PI / 2); C(x0 + r, y0 + r, Math.PI); C(x1 - r, y0 + r, 1.5 * Math.PI); }
  return o; }

/* ---------------- spec primitives -> meshes ---------------- */
function torus(g, R, r, z = 0, seg = 48, sseg = 20) { const id = [];
  for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, row = []; for (let j = 0; j <= sseg; j++) { const b = j / sseg * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    row.push(g.v([(R + r * cb) * ca, (R + r * cb) * sa, z + r * sb], [cb * ca, cb * sa, sb])); } id.push(row); }
  for (let i = 0; i < seg; i++) for (let j = 0; j < sseg; j++) g.q(id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]); return g; }
function lathe(g, prof, seg = 48) { // prof: [[r,z]...] revolved about Z; flat normals per profile segment, smooth around
  let ar = 0; for (let k = 0; k + 1 < prof.length; k++) ar += prof[k][0] * prof[k + 1][1] - prof[k + 1][0] * prof[k][1]; const fl = ar < 0 ? -1 : 1;
  for (let k = 0; k + 1 < prof.length; k++) { const [r0, z0] = prof[k], [r1, z1] = prof[k + 1], dr = r1 - r0, dz = z1 - z0, l = Math.hypot(dr, dz) || 1, nr = fl * dz / l, nz = -fl * dr / l;
    const ring = []; for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      ring.push([g.v([r0 * c, r0 * s, z0], [nr * c, nr * s, nz]), g.v([r1 * c, r1 * s, z1], [nr * c, nr * s, nz])]); }
    for (let i = 0; i < seg; i++) { const a = ring[i], b = ring[i + 1]; if (r0 < 1e-9) g.t(a[0], b[1], a[1]); else if (r1 < 1e-9) g.t(a[0], b[0], a[1]); else g.q(a[0], b[0], b[1], a[1]); } }
  return g; }
function webProfile(phiDeg, thr, webR, cwR, spanDeg) { const ph = phiDeg * DEG, d = [Math.sin(ph), Math.cos(ph)], pts = [];
  circle(d[0] * thr, d[1] * thr, webR, 28).forEach(p => pts.push(p)); circle(0, 0, webR * 1.12, 28).forEach(p => pts.push(p));
  if (cwR > webR) { const base = Math.atan2(-d[1], -d[0]), sp = (spanDeg || 124) / 2 * DEG; circle(0, 0, cwR, 22, base - sp, base + sp).forEach(p => pts.push(p)); }
  return hull(pts); }
function meshEdges(g, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const span = Math.max(dx, dy, dz, 1e-6), thin = Math.max(Math.min(dx, dy, dz), 1e-6);
  const h = Math.min(span * 0.02, thin * 0.12) * 0.5;
  const c = [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]],
    [a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]];
  for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) {
    const p = c[i], q = c[j], mn = [0, 1, 2].map(k => Math.min(p[k], q[k]) - h), mx = [0, 1, 2].map(k => Math.max(p[k], q[k]) + h);
    box(g, mn[0], mn[1], mn[2], mx[0], mx[1], mx[2]); }
  return g; }
function buildPrim(g, P, seg) { const S_ = seg || P.segments || 40;
  switch (P.type) {
    case 'box': return box(g, P.min[0], P.min[1], P.min[2], P.max[0], P.max[1], P.max[2]);
    case 'cylinder': return cyl(g, P.radius, P.z0, P.z1, S_, P.center ? P.center[0] : 0, P.center ? P.center[1] : 0, P.caps !== false);
    case 'tube': return tube(g, P.inner, P.outer, P.z0, P.z1, Math.max(S_, 24));
    case 'roundedBox': { const [sx, sy, sz] = P.size, c = P.center || [0, 0, 0]; const pr = P.radius > 0 ? rrect(c[0] - sx / 2, c[1] - sy / 2, c[0] + sx / 2, c[1] + sy / 2, P.radius, 6) : [[c[0] - sx / 2, c[1] - sy / 2], [c[0] + sx / 2, c[1] - sy / 2], [c[0] + sx / 2, c[1] + sy / 2], [c[0] - sx / 2, c[1] + sy / 2]];
      return extrude(g, pr, c[2] - sz / 2, c[2] + sz / 2, 40); }
    case 'torus': return torus(g, P.major, P.minor, P.z || 0, S_, 18);
    case 'extrude': return extrude(g, P.profile, P.z0, P.z1, P.smooth_deg || 0);
    case 'hullExtrude': return extrude(g, hull(P.circles.flatMap(c => circle(c[0], c[1], c[2], 32))), P.z0, P.z1, 35);
    case 'lathe': return lathe(g, P.profile, S_);
    case 'crankThrow': { const ph = P.pin_angle_deg * DEG, x = P.throw * Math.sin(ph), y = P.throw * Math.cos(ph), hl = P.pin_length / 2, t = P.web_thickness;
      cyl(g, P.pin_radius, P.z - hl, P.z + hl, 36, x, y); const prof = webProfile(P.pin_angle_deg, P.throw, P.web_radius, P.counterweight_radius, P.counterweight_span_deg);
      extrude(g, prof, P.z + hl, P.z + hl + t, 30); extrude(g, prof, P.z - hl - t, P.z - hl, 30); return g; }
    case 'mesh': {
      const G = P.geometry;
      if (G && G.positions && G.indices && G.positions.length >= 9 && G.indices.length >= 3) {
        const pos = G.positions, idx = G.indices, nv = pos.length / 3, ids = [];
        let nrm = G.normals && G.normals.length === pos.length ? G.normals : null;
        if (!nrm) {
          const acc = new Float64Array(pos.length);
          for (let t = 0; t + 2 < idx.length; t += 3) {
            const a = idx[t], b = idx[t + 1], c = idx[t + 2];
            const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
            const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
            const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
            const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
          }
          nrm = [];
          for (let v = 0; v < nv; v++) { const l = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]); nrm.push(l < 1e-12 ? 0 : acc[v * 3] / l, l < 1e-12 ? 1 : acc[v * 3 + 1] / l, l < 1e-12 ? 0 : acc[v * 3 + 2] / l); }
        }
        for (let v = 0; v < nv; v++) ids.push(g.v([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]]));
        for (let t = 0; t + 2 < idx.length; t += 3) g.t(ids[idx[t]], ids[idx[t + 1]], ids[idx[t + 2]]);
        return g;
      }
      const a = P.bounds.min, b = P.bounds.max; return box(g, a[0], a[1], a[2], b[0], b[1], b[2]); }
  } throw new Error('unknown primitive ' + P.type); }
function primLocal(P) { const t = P.transform || {}, r = t.rotate_deg || [0, 0, 0], tr = t.translate || [0, 0, 0], s = t.scale || [1, 1, 1];
  const S3 = M.I(); S3[0] = s[0]; S3[5] = s[1]; S3[10] = s[2];
  return M.chain(M.T(tr[0], tr[1], tr[2]), M.RZ(r[2] * DEG), M.RY(r[1] * DEG), M.RX(r[0] * DEG), S3); }


/* ---------------- WebGL2 rasterizer (engine-owned) ---------------- */
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
const SOFT = !gl;
let PR = null, emptyVao = null;
if (!SOFT) {
const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
uniform mat4 uVP, uM; out vec3 vN; out vec3 vW;
void main(){ vec4 w = uM*vec4(aP,1.0); vW = w.xyz; vN = mat3(uM)*aN; gl_Position = uVP*w; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; out vec4 o;
uniform vec3 uCam, uAlb, uEmis, uGhostC, uSky, uGnd; uniform float uMetal, uShin, uSpec, uAlpha, uGhost, uReserve; uniform vec4 uTint;
vec3 env(vec3 r){ vec3 c = mix(uGnd, uSky, smoothstep(-0.35, 0.65, r.y));
  c += 2.2*smoothstep(0.80, 0.97, dot(r, normalize(vec3(-0.45, 0.80, 0.40))));
  c += 0.9*smoothstep(0.86, 0.99, dot(r, normalize(vec3(0.85, 0.25, -0.45))));
  c += 0.5*smoothstep(0.90, 0.995, dot(r, normalize(vec3(0.2, 0.1, 1.0)))); return c; }
void main(){
  vec3 N = normalize(vN); if(!gl_FrontFacing) N = -N; vec3 Vd = normalize(uCam - vW);
  vec3 L1 = normalize(vec3(-0.45, 0.85, 0.55)), L2 = normalize(vec3(0.65, 0.3, -0.7));
  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0);
  vec3 amb = mix(vec3(0.13,0.12,0.11), vec3(0.30,0.32,0.36), N.y*0.5+0.5);
  float ndv = max(dot(N, Vd), 0.0), fr = pow(1.0 - ndv, 5.0);
  vec3 H = normalize(L1 + Vd); float sp = pow(max(dot(N, H), 0.0), uShin) * uSpec;
  vec3 f0 = mix(vec3(0.04), uAlb, uMetal);
  vec3 col = uAlb * (amb + d1*vec3(1.0,0.97,0.93)*0.95 + d2*vec3(0.75,0.82,1.0)*0.35) * (1.0 - 0.55*uMetal)
           + env(reflect(-Vd, N)) * mix(f0, vec3(1.0), fr) * (0.25 + 0.55*uMetal) + sp*vec3(1.0);
  col += uEmis;
  float a = 1.0;
  if(uReserve > 1.5){ col = uAlb; a = 0.92 * clamp(uAlpha, 0.0, 1.0); }
  else if(uReserve > 0.5){ a = 0.24 * clamp(uAlpha, 0.0, 1.0); }
  else if(uGhost > 0.5){ float rim = pow(1.0 - ndv, 2.2); col = mix(uGhostC, col, 0.35) + rim*uGhostC*0.6; a = clamp(uAlpha*(0.45 + 2.2*rim), 0.0, 0.92); }
  col = mix(col, uTint.rgb, uTint.a);
  col = col*(2.51*col + 0.03)/(col*(2.43*col + 0.59) + 0.14);
  o = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0/2.2)), a); }`;
const FS_ID = `#version 300 es
precision highp float; uniform vec3 uId; out vec4 o; void main(){ o = vec4(uId, 1.0); }`;
const VS_FULL = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
const FS_BG = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform vec3 uTop, uBot; uniform vec2 uAsp;
void main(){ vec3 c = mix(uBot, uTop, smoothstep(0.0, 1.0, vUv.y)); vec2 q = (vUv - vec2(0.5, 0.55))*uAsp; c *= 1.0 - 0.22*dot(q, q); o = vec4(c, 1.0); }`;
const FS_OUT = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uIdT; uniform vec2 uTx; uniform float uSel, uHov, uW; uniform vec3 uSelC, uHovC;
float idAt(vec2 uv){ vec4 c = texture(uIdT, uv); return floor(c.r*255.0+0.5) + floor(c.g*255.0+0.5)*256.0; }
void main(){ float c = idAt(vUv), es = 0.0, eh = 0.0;
  for(int i = 0; i < 12; i++){ float a = float(i)*0.5235988; for(int k = 1; k <= 2; k++){ vec2 off = vec2(cos(a), sin(a))*uTx*uW*float(k)*0.5;
    float n = idAt(vUv + off); if(uSel > 0.0 && ((c == uSel) != (n == uSel))) es += 1.0; if(uHov > 0.0 && ((c == uHov) != (n == uHov))) eh += 1.0; } }
  float as = clamp(es/5.0, 0.0, 1.0), ah = clamp(eh/5.0, 0.0, 1.0);
  if(as > 0.0) o = vec4(uSelC, as); else if(ah > 0.0) o = vec4(uHovC, ah*0.85); else discard; }`;
const VS_FLOOR = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vW; void main(){ vW = aP; gl_Position = uVP*vec4(aP,1.0); }`;
const FS_FLOOR = `#version 300 es
precision highp float; in vec3 vW; out vec4 o; uniform vec3 uShC, uGrC, uCtr; uniform float uShA, uGrA, uGs; uniform vec2 uShR, uFade;
float grid(vec2 p, float s){ vec2 g = abs(fract(p/s - 0.5) - 0.5)/fwidth(p/s); return 1.0 - min(min(g.x, g.y), 1.0); }
void main(){ vec2 rel = vW.xz - uCtr.xz; vec2 q = rel/uShR; float sh = exp(-dot(q, q)*1.6)*uShA;
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, length(rel)); float gr = max(grid(vW.xz, uGs)*0.45, grid(vW.xz, uGs*5.0))*uGrA*fade;
  float a = 1.0 - (1.0 - sh)*(1.0 - gr); vec3 c = mix(uGrC, uShC, sh/(sh + gr + 1e-4)); o = vec4(c, a); }`;
function prog(vs, fs) { const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u }; }
PR = { main: prog(VS, FS), id: prog(VS, FS_ID), bg: prog(VS_FULL, FS_BG), out: prog(VS_FULL, FS_OUT), floor: prog(VS_FLOOR, FS_FLOOR) };
emptyVao = gl.createVertexArray();
}

function upload(g) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let k = 0; k < g.p.length; k += 3) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], g.p[k + j]); mx[j] = Math.max(mx[j], g.p[k + j]); }
  if (SOFT) return { p: Float32Array.from(g.p), n: Float32Array.from(g.n), i: Uint32Array.from(g.i), count: g.i.length, tris: g.i.length / 3, mn, mx };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = (data, loc) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
  b(g.p, 0); b(g.n, 1); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: g.i.length, tris: g.i.length / 3, mn, mx }; }
function makeFloor(cx, cz, S, y) {
  const data = new Float32Array([cx - S, y, cz - S, cx + S, y, cz - S, cx + S, y, cz + S, cx - S, y, cz - S, cx + S, y, cz + S, cx - S, y, cz + S]);
  if (SOFT) return { p: data };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return vao; }



/* ---------------- materials + scene graph from the spec ---------------- */
const lin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.substr(i, 2), 16) / 255, 2.2));
const MAT = {}; for (const [k, m] of Object.entries(SPEC.materials)) MAT[k] = { c: lin(m.color), m: m.metal ?? 0.3, sh: m.gloss ?? 30, sp: m.spec ?? 0.3 };
MAT.__reserve = { c: lin('#8d939b'), m: 0.04, sh: 8, sp: 0.04 };
const asmById = new Map(SPEC.assemblies.map(a => [a.id, a]));
const parts = new Map(), byPick = [null], meshCache = new Map();
let TRIS = 0, DRAWS = 0;
for (const d of SPEC.parts) { const pt = { ...d, pieces: [], world: M.I(), exDir: d.explode || [0, 0, 0], pick: byPick.length, ghostable: !!d.ghost };
  for (const g of d.geometry) { const key = JSON.stringify({ ...g, material: 0, transform: 0, glow: 0 }); let m = meshCache.get(key); if (!m) { m = upload(buildPrim(new Geo(), g)); meshCache.set(key, m); }
    const matName = g.material || d.material || '__reserve';
    const loadedMesh = g.type === 'mesh' && g.geometry && g.geometry.positions && g.geometry.indices;
    if (g.type === 'mesh' && !loadedMesh) { const ekey = key + '\nedge'; let edge = meshCache.get(ekey); if (!edge) { edge = upload(meshEdges(new Geo(), g.bounds.min, g.bounds.max)); meshCache.set(ekey, edge); }
      pt.pieces.push({ mesh: m, local: primLocal(g), geom: g, mat: matName, glow: g.glow, reserve: 1 });
      pt.pieces.push({ mesh: edge, local: primLocal(g), geom: g, mat: matName, glow: 0, reserve: 2 }); TRIS += m.tris + edge.tris; }
    else { pt.pieces.push({ mesh: m, local: primLocal(g), geom: g, mat: matName, glow: g.glow, reserve: 0 }); TRIS += m.tris; } }
  parts.set(d.id, pt); byPick.push(pt); }
const allParts = () => [...parts.values()];
const partLabel = id => (parts.get(id) || asmById.get(id) || { label: id }).label;
function pathOf(id) { const out = []; let cur = parts.get(id) ? parts.get(id).parent : null; while (cur) { const a = asmById.get(cur); if (!a) break; out.unshift(a); cur = a.parent; } return out; }
function asmPartIds(aid) { const kids = new Set([aid]); let grew = true; while (grew) { grew = false; for (const a of SPEC.assemblies) if (kids.has(a.parent) && !kids.has(a.id)) { kids.add(a.id); grew = true; } }
  return SPEC.parts.filter(p => kids.has(p.parent)).map(p => p.id); }

/* ---------------- kinematics as data ---------------- */
const K = SPEC.kinematics || null, CYCLE = K ? (K.cycle_deg || 360) : 360, JOINTS = K ? K.joints : [];
const JBY = new Map(JOINTS.map(j => [j.id, j])), DRIVER = new Map();
for (const j of JOINTS) for (const p of j.type === 'revolute' ? j.parts : j.type === 'sliderCrank' ? [j.rod, j.piston] : [j.crank, j.coupler, j.rocker]) DRIVER.set(p, j);
const dsg = j => j && j.direction === 'ccw' ? -1 : 1;
const dir2 = a => [Math.sin(a * DEG), Math.cos(a * DEG)];
function crankAngle(c, th) { return (c.ratio ?? 1) * th + (c.phase_deg || 0); }
function sliderEval(j, th) { const c = JBY.get(j.crank), o = c.origin || [0, 0], psi = j.pin_phase_deg + dsg(c) * crankAngle(c, th), g = (psi - j.axis_deg) * DEG, r = j.throw, L = j.rod_length;
  const s = r * Math.cos(g) + Math.sqrt(L * L - r * r * Math.sin(g) ** 2), dp = dir2(psi), da = dir2(j.axis_deg);
  return { p: [o[0] + r * dp[0], o[1] + r * dp[1]], q: [o[0] + s * da[0], o[1] + s * da[1]], s }; }
function fourBarEval(j, th) { const A = j.ground[0], B = j.ground[1], a = (j.phase_deg || 0) + dsg(j) * th, d = dir2(a), P = [A[0] + j.crank_length * d[0], A[1] + j.crank_length * d[1]];
  const bx = B[0] - P[0], by = B[1] - P[1], dd = Math.hypot(bx, by), al = (j.coupler_length ** 2 - j.rocker_length ** 2 + dd * dd) / (2 * dd), h = Math.sqrt(Math.max(0, j.coupler_length ** 2 - al * al)), br = j.branch ?? 1;
  const Q = [P[0] + al * bx / dd - br * h * by / dd, P[1] + al * by / dd + br * h * bx / dd]; return { A, B, P, Q }; }
const toward = (a, b, z) => M.chain(M.T(a[0], a[1], z || 0), M.RZ(Math.atan2(-(b[0] - a[0]), b[1] - a[1])));
const FIRE = {}; if (K && K.firing) K.firing.order.forEach((c, k) => { FIRE[c] = k * CYCLE / K.firing.order.length; });
function pose() { const th = S.theta;
  for (const j of JOINTS) {
    if (j.type === 'revolute') { const o = j.origin || [0, 0], W = M.chain(M.T(o[0], o[1], 0), M.RZ(-dsg(j) * crankAngle(j, th) * DEG), M.T(-o[0], -o[1], 0)); for (const p of j.parts) parts.get(p).world = W; }
    else if (j.type === 'sliderCrank') { const k = sliderEval(j, th), z = j.z || 0; parts.get(j.rod).world = toward(k.p, k.q, z); parts.get(j.piston).world = M.chain(M.T(k.q[0], k.q[1], z), M.RZ(-j.axis_deg * DEG)); }
    else if (j.type === 'fourBar') { const k = fourBarEval(j, th), z = j.z || 0; parts.get(j.crank).world = toward(k.A, k.P, z); parts.get(j.coupler).world = toward(k.P, k.Q, z); parts.get(j.rocker).world = toward(k.B, k.Q, z); } } }
function powerGlow(pt) { const j = DRIVER.get(pt.id); if (!j || j.type !== 'sliderCrank' || !K.firing || K.firing.glow === false || FIRE[j.cylinder] === undefined) return 0;
  const rel = ((S.theta - FIRE[j.cylinder]) % CYCLE + CYCLE) % CYCLE, win = CYCLE / 4; return rel < win ? Math.pow(1 - rel / win, 1.6) : 0; }

/* ---------------- state ---------------- */
const FOV = 34 * DEG;
const S = { view: '3d', cam: { az: 0.6, el: 0.35, dist: 1000, tx: 0, ty: 0, tz: 0 }, sel: null, hov: 0, explode: 0, exAsm: null, fade: 0, keep: [], focusPart: null,
  xray: SPEC.meta.xray !== false, theta: 0, rpm: K ? (K.rpm ?? 60) : 0, rate: K ? (K.rate ?? 1) : 1, playing: !!K && K.playing !== false && !REDUCED, view2d: null, focus2d: null, theme: SPEC.meta.theme || 'dark' };
const THEMES = {
  dark: { top: lin('#1d2530'), bot: lin('#0b0f14'), sky: [0.55, 0.6, 0.68], gnd: [0.07, 0.07, 0.075], ghost: [0.42, 0.62, 0.85], shC: [0, 0, 0], shA: 0.55, grC: [0.55, 0.62, 0.72], grA: 0.10, sel: lin('#ff8a1f'), hov: lin('#5cc8ff') },
  light: { top: lin('#f6f8fb'), bot: lin('#d9dee5'), sky: [0.9, 0.93, 0.97], gnd: [0.3, 0.3, 0.31], ghost: [0.16, 0.34, 0.58], shC: [0.05, 0.07, 0.1], shA: 0.32, grC: [0.2, 0.25, 0.32], grA: 0.10, sel: lin('#dd6a00'), hov: lin('#0a78d0') } };
const srgb = c => c.map(v => Math.pow(v, 1 / 2.2));
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const exSet = () => new Set(S.exAsm ? asmPartIds(S.exAsm) : []);
let EXSET = new Set();
function partModel(pt) { if (!S.exAsm || !EXSET.has(pt.id) || !S.explode) return pt.world; const o = V.sc(pt.exDir, ease(Math.min(1, Math.max(0, S.explode)))); return M.mul(M.T(o[0], o[1], o[2]), pt.world); }
function partBox(pt) { const pm = partModel(pt), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const pc of pt.pieces) { const m = M.mul(pm, pc.local), a = pc.mesh.mn, b = pc.mesh.mx;
    for (let k = 0; k < 8; k++) { const p = M.xf(m, [k & 1 ? b[0] : a[0], k & 2 ? b[1] : a[1], k & 4 ? b[2] : a[2]]); for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], p[j]); mx[j] = Math.max(mx[j], p[j]); } } }
  return { mn, mx, c: V.sc(V.add(mn, mx), 0.5) }; }
function unionBox(list) { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const pt of list) { const b = partBox(pt); for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], b.mn[j]); mx[j] = Math.max(mx[j], b.mx[j]); } } return { mn, mx, c: V.sc(V.add(mn, mx), 0.5), r: V.len(V.sub(mx, mn)) / 2 }; }
function ghostAlpha(pt) { const base = pt.ghostable && S.xray ? 0.14 : 1; if (!(S.fade > 0)) return base; const f = Math.min(1, S.fade);
  return S.keep.includes(pt.id) ? base + (1 - base) * f : base + (0.035 - base) * f; }

/* camera */
let W = 1, H = 1, DPR = 1;
let softCtx = null, softColor = null, softDepth = null, softIds = null, softImage = null;
function eye(c = S.cam) { return [c.tx + c.dist * Math.cos(c.el) * Math.sin(c.az), c.ty + c.dist * Math.sin(c.el), c.tz + c.dist * Math.cos(c.el) * Math.cos(c.az)]; }
function camBasis(c = S.cam) { const e = eye(c), f = V.norm(V.sub([c.tx, c.ty, c.tz], e)), r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f); return { e, f, r, u }; }
function vpMatrix(c = S.cam) { const n = Math.max(SCENE.r * 0.004, c.dist * 0.04), f = c.dist * 4 + SCENE.r * 8; return M.mul(M.persp(FOV, W / H, n, f), M.look(eye(c), [c.tx, c.ty, c.tz], [0, 1, 0])); }
function project(p) { const v = M.xf(vpMatrix(), p); return [(v[0] * 0.5 + 0.5) * W, (1 - (v[1] * 0.5 + 0.5)) * H, v[2]]; }
function fitCam(box, az = S.cam.az, el = S.cam.el, k = 1) { const fovMin = Math.min(FOV, 2 * Math.atan(Math.tan(FOV / 2) * W / H));
  return { az, el, dist: Math.max(box.r, 1e-6) / Math.sin(fovMin / 2) * 0.8 * k, tx: box.c[0], ty: box.c[1], tz: box.c[2] }; }
function camFrom(id, fallbackList) { const c = SPEC.cameras[id] || {}; let list = allParts();
  if (c.fit && c.fit.assembly) list = asmPartIds(c.fit.assembly).map(i => parts.get(i)); else if (c.fit && c.fit.parts) list = c.fit.parts.map(i => parts.get(i)); else if (fallbackList) list = fallbackList;
  const cam = fitCam(unionBox(list), (c.az_deg ?? 35) * DEG, (c.el_deg ?? 20) * DEG, c.zoom ?? 1);
  if (c.target) { cam.tx = c.target[0]; cam.ty = c.target[1]; cam.tz = c.target[2]; } if (c.distance) cam.dist = c.distance; return cam; }
const homeCam = () => camFrom('home');
pose(); const SCENE = (() => { const b = unionBox(allParts()); return { ...b, size: V.sub(b.mx, b.mn) }; })();
const floorSpec = SPEC.floor || {}, FLOOR_Y = floorSpec.y ?? (SCENE.mn[1] - 0.07 * Math.max(...SCENE.size));
const GRID = floorSpec.grid || (() => { const raw = SCENE.r / 8, p = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 5, 10].map(k => k * p).find(v => v >= raw); })();
const floorVao = makeFloor(SCENE.c[0], SCENE.c[2], SCENE.r * 10, FLOOR_Y);

/* ---------------- GPU picking target ---------------- */
let idFbo = null, idTex = null, idDepth = null;
function resize() {
  if (SOFT) {
    const r = canvas.getBoundingClientRect(); DPR = 1; W = r.width || 1; H = r.height || 1;
    let w = Math.max(1, Math.round(W)), h = Math.max(1, Math.round(H));
    const cap = 960; if (w > cap || h > cap) { const s = cap / Math.max(w, h); w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s)); }
    if (canvas.width === w && canvas.height === h && softColor && softCtx) return;
    canvas.width = w; canvas.height = h; softCtx = canvas.getContext('2d');
    if (!softCtx) { softColor = null; return; }
    softImage = new ImageData(w, h); softColor = softImage.data;
    softDepth = new Float32Array(w * h); softIds = new Uint16Array(w * h); dirty = true; return;
  }
  const r = canvas.getBoundingClientRect(); DPR = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width * DPR)), h = Math.max(1, Math.round(r.height * DPR)); W = r.width || 1; H = r.height || 1;
  if (canvas.width === w && canvas.height === h && idFbo) return; canvas.width = w; canvas.height = h;
  if (!idFbo) { idFbo = gl.createFramebuffer(); idTex = gl.createTexture(); idDepth = gl.createRenderbuffer(); }
  gl.bindTexture(gl.TEXTURE_2D, idTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindRenderbuffer(gl.RENDERBUFFER, idDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, idFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, idTex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, idDepth); gl.bindFramebuffer(gl.FRAMEBUFFER, null); dirty = true; }

/* ---------------- frame ---------------- */
let dirty = true, frameNo = 0, firstFrameMs = null;
const px = new Uint8Array(4);
function drawPart(pt, prg, alpha, idMode, which) { const pm = partModel(pt), U = prg.u, th = THEMES[S.theme]; const glow = idMode ? 0 : powerGlow(pt);
  for (const pc of pt.pieces) { if (which === 'solid' && pc.reserve) continue; if (which === 'reserve' && !pc.reserve) continue;
    gl.uniformMatrix4fv(U.uM, false, M.mul(pm, pc.local));
    if (!idMode) { const mt = MAT[pc.mat] || MAT.__reserve, reserve = pc.reserve || 0; gl.uniform3fv(U.uAlb, mt.c);
      gl.uniform1f(U.uMetal, reserve ? 0.04 : mt.m); gl.uniform1f(U.uShin, reserve ? 8 : mt.sh); gl.uniform1f(U.uSpec, reserve ? 0.04 : mt.sp);
      const k = !reserve && pc.glow === 'power' ? glow : 0; gl.uniform3fv(U.uEmis, [1.25 * k, 0.22 * k, 0]);
      const isSel = S.sel === pt.id, isHov = S.hov === pt.pick;
      gl.uniform4fv(U.uTint, isSel ? [...th.sel, reserve ? 0.08 : 0.16] : isHov ? [...th.hov, reserve ? 0.08 : 0.2] : [0, 0, 0, 0]);
      gl.uniform1f(U.uReserve, reserve); gl.uniform1f(U.uGhost, !reserve && alpha < 0.999 ? 1 : 0);
      gl.uniform1f(U.uAlpha, (isSel || isHov) && !reserve && alpha < 0.999 && S.fade < 0.5 ? Math.max(alpha, 0.3) : alpha); }
    gl.bindVertexArray(pc.mesh.vao); gl.drawElements(gl.TRIANGLES, pc.mesh.count, gl.UNSIGNED_INT, 0); DRAWS++; } }

/* ---------------- software rasterizer (no WebGL context) ---------------- */
const SOFT_L1 = V.norm([-0.45, 0.85, 0.55]), SOFT_L2 = V.norm([0.65, 0.3, -0.7]);
const SOFT_E1 = V.norm([-0.45, 0.80, 0.40]), SOFT_E2 = V.norm([0.85, 0.25, -0.45]), SOFT_E3 = V.norm([0.2, 0.1, 1]);
function softStep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); }
function softClip(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; }
function softNorm(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]; }
function softShade(N, world, eyePos, alb, metal, shin, spec, emis, reserve, ghost, alpha, tint, th) {
  let nx = N[0], ny = N[1], nz = N[2], nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const Vd = V.norm(V.sub(eyePos, world));
  if (nx * Vd[0] + ny * Vd[1] + nz * Vd[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const d1 = Math.max(nx * SOFT_L1[0] + ny * SOFT_L1[1] + nz * SOFT_L1[2], 0);
  const d2 = Math.max(nx * SOFT_L2[0] + ny * SOFT_L2[1] + nz * SOFT_L2[2], 0);
  const ambv = ny * 0.5 + 0.5, amb = [0.13 + 0.17 * ambv, 0.12 + 0.20 * ambv, 0.11 + 0.25 * ambv];
  const ndv = Math.max(nx * Vd[0] + ny * Vd[1] + nz * Vd[2], 0), fr = Math.pow(1 - ndv, 5);
  const Hx = SOFT_L1[0] + Vd[0], Hy = SOFT_L1[1] + Vd[1], Hz = SOFT_L1[2] + Vd[2], Hl = Math.hypot(Hx, Hy, Hz) || 1;
  const sp = Math.pow(Math.max(nx * Hx / Hl + ny * Hy / Hl + nz * Hz / Hl, 0), shin) * spec;
  const Rx = 2 * ndv * nx - Vd[0], Ry = 2 * ndv * ny - Vd[1], Rz = 2 * ndv * nz - Vd[2];
  const rl = Math.hypot(Rx, Ry, Rz) || 1, r = [Rx / rl, Ry / rl, Rz / rl];
  const envT = softStep(-0.35, 0.65, r[1]); let e0 = th.gnd[0] + (th.sky[0] - th.gnd[0]) * envT, e1 = th.gnd[1] + (th.sky[1] - th.gnd[1]) * envT, e2 = th.gnd[2] + (th.sky[2] - th.gnd[2]) * envT;
  const add = (dir, gain, lo, hi) => { const k = gain * softStep(lo, hi, r[0] * dir[0] + r[1] * dir[1] + r[2] * dir[2]); e0 += k; e1 += k; e2 += k; };
  add(SOFT_E1, 2.2, 0.80, 0.97); add(SOFT_E2, 0.9, 0.86, 0.99); add(SOFT_E3, 0.5, 0.90, 0.995);
  const envc = [e0, e1, e2], metalK = 1 - 0.55 * metal, envK = 0.25 + 0.55 * metal;
  let col = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const light = amb[k] + d1 * [1, 0.97, 0.93][k] * 0.95 + d2 * [0.75, 0.82, 1][k] * 0.35;
    const f0 = 0.04 + (alb[k] - 0.04) * metal;
    col[k] = alb[k] * light * metalK + envc[k] * (f0 + (1 - f0) * fr) * envK + sp + emis[k];
  }
  let a = alpha;
  if (reserve > 1.5) { col = [alb[0], alb[1], alb[2]]; a = 0.92 * Math.min(1, Math.max(0, alpha)); }
  else if (reserve > 0.5) a = 0.24 * Math.min(1, Math.max(0, alpha));
  else if (ghost > 0.5) { const rim = Math.pow(1 - ndv, 2.2); for (let k = 0; k < 3; k++) col[k] = th.ghost[k] * 0.65 + col[k] * 0.35 + rim * th.ghost[k] * 0.6; a = Math.min(0.92, Math.max(0, alpha * (0.45 + 2.2 * rim))); }
  if (tint) for (let k = 0; k < 3; k++) col[k] = col[k] * (1 - tint[3]) + tint[k] * tint[3];
  for (let k = 0; k < 3; k++) { const c = col[k]; col[k] = Math.pow(Math.min(1, Math.max(0, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14))), 1 / 2.2); }
  return [col[0] * 255, col[1] * 255, col[2] * 255, Math.min(1, Math.max(0, a)) * 255];
}
function softLerp(a, b, t) {
  return { c: [a.c[0] + (b.c[0] - a.c[0]) * t, a.c[1] + (b.c[1] - a.c[1]) * t, a.c[2] + (b.c[2] - a.c[2]) * t, a.c[3] + (b.c[3] - a.c[3]) * t], r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t, wx: a.wx + (b.wx - a.wx) * t, wz: a.wz + (b.wz - a.wz) * t };
}
function softNear(poly) {
  const eps = 1e-4, out = [];
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], B = poly[(i + 1) % poly.length], ain = A.c[3] > eps, bin = B.c[3] > eps;
    if (ain && bin) out.push(B);
    else if (ain !== bin) { const hit = softLerp(A, B, (A.c[3] - eps) / (A.c[3] - B.c[3])); out.push(hit); if (bin) out.push(B); }
  }
  return out;
}
function softScreen(v) { const iw = 1 / v.c[3]; return { x: (v.c[0] * iw * 0.5 + 0.5) * canvas.width, y: (1 - (v.c[1] * iw * 0.5 + 0.5)) * canvas.height, z: v.c[2] * iw, w: v.c[3], r: v.r, g: v.g, b: v.b, a: v.a, wx: v.wx, wz: v.wz }; }
function softRaster(v0, v1, v2, cull, paint) {
  const area = (v1.x - v0.x) * (v2.y - v0.y) - (v2.x - v0.x) * (v1.y - v0.y);
  if (cull && area >= 0 || area === 0) return;
  const sw = canvas.width, sh = canvas.height;
  let minX = Math.floor(Math.min(v0.x, v1.x, v2.x)), maxX = Math.ceil(Math.max(v0.x, v1.x, v2.x)) - 1;
  let minY = Math.floor(Math.min(v0.y, v1.y, v2.y)), maxY = Math.ceil(Math.max(v0.y, v1.y, v2.y)) - 1;
  if (minX < 0) minX = 0; if (minY < 0) minY = 0; if (maxX >= sw) maxX = sw - 1; if (maxY >= sh) maxY = sh - 1;
  if (minX > maxX || minY > maxY) return;
  const inv = 1 / area;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const a0 = (v2.x - v1.x) * (py - v1.y) - (v2.y - v1.y) * (px - v1.x);
      const a1 = (v0.x - v2.x) * (py - v2.y) - (v0.y - v2.y) * (px - v2.x);
      const a2 = (v1.x - v0.x) * (py - v0.y) - (v1.y - v0.y) * (px - v0.x);
      if (area < 0 ? (a0 > 0 || a1 > 0 || a2 > 0) : (a0 < 0 || a1 < 0 || a2 < 0)) continue;
      const b0 = a0 * inv, b1 = a1 * inv, b2 = a2 * inv, iw = b0 / v0.w + b1 / v1.w + b2 / v2.w;
      if (!(iw > 0)) continue;
      paint(x, y, (b0 * v0.z / v0.w + b1 * v1.z / v1.w + b2 * v2.z / v2.w) / iw, b0, b1, b2, v0, v1, v2);
    }
  }
}
function softFan(poly, cull, paint) {
  const clipped = poly.some(v => v.c[3] <= 1e-4) ? softNear(poly) : poly;
  if (clipped.length < 3) return;
  const s = clipped.map(softScreen);
  for (let i = 1; i < s.length - 1; i++) softRaster(s[0], s[i], s[i + 1], cull, paint);
}
function softArgs(pt, pc, alpha, th) {
  const mt = MAT[pc.mat] || MAT.__reserve, reserve = pc.reserve || 0, isSel = S.sel === pt.id, isHov = S.hov === pt.pick;
  const tint = isSel ? [th.sel[0], th.sel[1], th.sel[2], reserve ? 0.08 : 0.16] : isHov ? [th.hov[0], th.hov[1], th.hov[2], reserve ? 0.08 : 0.2] : null;
  const glow = !reserve && pc.glow === 'power' ? powerGlow(pt) : 0;
  return { alb: mt.c, metal: reserve ? 0.04 : mt.m, shin: reserve ? 8 : mt.sh, spec: reserve ? 0.04 : mt.sp, emis: [1.25 * glow, 0.22 * glow, 0], reserve, ghost: !reserve && alpha < 0.999 ? 1 : 0, alpha: (isSel || isHov) && !reserve && alpha < 0.999 && S.fade < 0.5 ? Math.max(alpha, 0.3) : alpha, tint, th };
}
function softMesh(mesh, model, vp, eyePos, args, cull, writeZ) {
  const p = mesh.p, nrm = mesh.n, idx = mesh.i;
  for (let t = 0; t < mesh.count; t += 3) {
    const poly = [0, 1, 2].map(k => {
      const vi = idx[t + k] * 3, local = [p[vi], p[vi + 1], p[vi + 2]], world = M.xf(model, local);
      const N = nrm ? softNorm(model, nrm[vi], nrm[vi + 1], nrm[vi + 2]) : [0, 1, 0];
      const col = softShade(N, world, eyePos, args.alb, args.metal, args.shin, args.spec, args.emis, args.reserve, args.ghost, args.alpha, args.tint, args.th);
      return { c: softClip(vp, world[0], world[1], world[2]), r: col[0], g: col[1], b: col[2], a: col[3], wx: world[0], wz: world[2] };
    });
    softFan(poly, cull, (x, y, z, b0, b1, b2, v0, v1, v2) => {
      const i = y * canvas.width + x; if (z > softDepth[i]) return; if (writeZ) softDepth[i] = z;
      const r = b0 * v0.r + b1 * v1.r + b2 * v2.r, g = b0 * v0.g + b1 * v1.g + b2 * v2.g, b = b0 * v0.b + b1 * v1.b + b2 * v2.b, a = (b0 * v0.a + b1 * v1.a + b2 * v2.a) / 255;
      const o = i * 4, d = 1 - a;
      softColor[o] = r * a + softColor[o] * d; softColor[o + 1] = g * a + softColor[o + 1] * d; softColor[o + 2] = b * a + softColor[o + 2] * d; softColor[o + 3] = 255;
    });
  }
  DRAWS++;
}
function softIdMesh(mesh, model, vp, id, writeZ) {
  const p = mesh.p, idx = mesh.i;
  for (let t = 0; t < mesh.count; t += 3) {
    const poly = [0, 1, 2].map(k => {
      const vi = idx[t + k] * 3, world = M.xf(model, [p[vi], p[vi + 1], p[vi + 2]]);
      return { c: softClip(vp, world[0], world[1], world[2]), r: 0, g: 0, b: 0, a: 255, wx: world[0], wz: world[2] };
    });
    softFan(poly, true, (x, y, z) => { const i = y * canvas.width + x; if (z > softDepth[i]) return; if (writeZ) softDepth[i] = z; softIds[i] = id; });
  }
  DRAWS++;
}
function softPart(pt, which, alpha, vp, eyePos, th, writeZ, ids) {
  const pm = partModel(pt);
  for (const pc of pt.pieces) {
    if (which === 'solid' && pc.reserve) continue; if (which === 'reserve' && !pc.reserve) continue;
    const model = M.mul(pm, pc.local);
    if (ids) softIdMesh(pc.mesh, model, vp, pt.pick, writeZ);
    else softMesh(pc.mesh, model, vp, eyePos, softArgs(pt, pc, alpha, th), true, writeZ);
  }
}
function softGrid(px, pz, s, fw) {
  const fx = Math.abs((px / s - 0.5) - Math.floor(px / s - 0.5) - 0.5), fz = Math.abs((pz / s - 0.5) - Math.floor(pz / s - 0.5) - 0.5);
  return 1 - Math.min(Math.min(fx, fz) / Math.max(fw / s, 1e-6), 1);
}
function softBackground(th) {
  const top = srgb(th.top), bot = srgb(th.bot), w = canvas.width, h = canvas.height, asp = W / H;
  for (let y = 0; y < h; y++) {
    const uvY = 1 - y / Math.max(1, h - 1), ty = softStep(0, 1, uvY), row = y * w;
    for (let x = 0; x < w; x++) {
      const qx = (x / Math.max(1, w - 1) - 0.5) * asp, qy = uvY - 0.55, vig = 1 - 0.22 * (qx * qx + qy * qy), o = (row + x) * 4;
      softColor[o] = (bot[0] + (top[0] - bot[0]) * ty) * vig * 255; softColor[o + 1] = (bot[1] + (top[1] - bot[1]) * ty) * vig * 255; softColor[o + 2] = (bot[2] + (top[2] - bot[2]) * ty) * vig * 255; softColor[o + 3] = 255;
      softDepth[row + x] = 2; softIds[row + x] = 0;
    }
  }
}
function softFloor(vp, th) {
  const p = floorVao.p, shA = th.shA * (1 - 0.6 * Math.min(1, S.fade)), shR0 = SCENE.size[0] * 0.62 + 1e-6, shR1 = SCENE.size[2] * 0.62 + 1e-6;
  const fade0 = SCENE.r * 1.1, fade1 = SCENE.r * 3.4, gs = GRID, fw = Math.max(SCENE.r * 20 / canvas.width, 1e-4);
  for (const tri of [[0, 1, 2], [3, 4, 5]]) {
    const poly = tri.map(k => { const world = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]; return { c: softClip(vp, world[0], world[1], world[2]), r: 0, g: 0, b: 0, a: 255, wx: world[0], wz: world[2] }; });
    softFan(poly, false, (x, y, z, b0, b1, b2, v0, v1, v2) => {
      const i = y * canvas.width + x; if (z > softDepth[i]) return;
      const iw = b0 / v0.w + b1 / v1.w + b2 / v2.w, wx = (b0 * v0.wx / v0.w + b1 * v1.wx / v1.w + b2 * v2.wx / v2.w) / iw, wz = (b0 * v0.wz / v0.w + b1 * v1.wz / v1.w + b2 * v2.wz / v2.w) / iw;
      const relX = wx - SCENE.c[0], relZ = wz - SCENE.c[2], qx = relX / shR0, qz = relZ / shR1, sh = Math.exp(-(qx * qx + qz * qz) * 1.6) * shA;
      const fade = 1 - softStep(fade0, fade1, Math.hypot(relX, relZ)), gr = Math.max(softGrid(wx, wz, gs, fw) * 0.45, softGrid(wx, wz, gs * 5, fw)) * th.grA * fade, a = 1 - (1 - sh) * (1 - gr);
      const mix = sh / (sh + gr + 1e-4), o = i * 4, d = 1 - a;
      softColor[o] = (th.grC[0] + (th.shC[0] - th.grC[0]) * mix) * 255 * a + softColor[o] * d;
      softColor[o + 1] = (th.grC[1] + (th.shC[1] - th.grC[1]) * mix) * 255 * a + softColor[o + 1] * d;
      softColor[o + 2] = (th.grC[2] + (th.shC[2] - th.grC[2]) * mix) * 255 * a + softColor[o + 2] * d;
    });
  }
  DRAWS++;
}
function softOutline(th) {
  const sp = S.sel && parts.get(S.sel) ? parts.get(S.sel).pick : 0, hv = S.hov === sp ? 0 : S.hov;
  if (!sp && !hv) return;
  const w = canvas.width, h = canvas.height, sel = srgb(th.sel), hov = srgb(th.hov), mark = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const id = softIds[y * w + x]; if (id !== sp && id !== hv) continue;
    if (softIds[y * w + x - 1] !== id || softIds[y * w + x + 1] !== id || softIds[(y - 1) * w + x] !== id || softIds[(y + 1) * w + x] !== id) mark[y * w + x] = id === sp ? 1 : 2;
  }
  for (let i = 0; i < mark.length; i++) if (mark[i]) {
    const c = mark[i] === 1 ? sel : hov, a = mark[i] === 1 ? 1 : 0.85, o = i * 4, d = 1 - a;
    softColor[o] = c[0] * 255 * a + softColor[o] * d; softColor[o + 1] = c[1] * 255 * a + softColor[o + 1] * d; softColor[o + 2] = c[2] * 255 * a + softColor[o + 2] * d;
  }
}
function softRender() {
  resize();
  if (!softCtx || !softColor) {
    if (!document.querySelector('#stage .fail')) $('#stage').insertAdjacentHTML('beforeend', '<div class="fail">WebGL2 is not available, and this browser has no 2D canvas for the software rasterizer.</div>');
    return;
  }
  pose(); EXSET = exSet(); DRAWS = 0; const th = THEMES[S.theme], vp = vpMatrix(), e = eye();
  softBackground(th);
  const opaque = [], ghosts = [];
  for (const pt of allParts()) { const a = ghostAlpha(pt); if (a >= 0.999) opaque.push(pt); else ghosts.push([pt, a]); }
  for (const pt of opaque) softPart(pt, 'solid', 1, vp, e, th, true, false);
  if (floorSpec.show !== false) softFloor(vp, th);
  const d2 = pt => { const b = partBox(pt), v = V.sub(b.c, e); return V.dot(v, v); };
  const transparent = ghosts.map(([pt, a]) => ({ pt, alpha: a, which: 'solid', d: d2(pt) }));
  for (const pt of allParts()) if (pt.pieces.some(pc => pc.reserve)) transparent.push({ pt, alpha: ghostAlpha(pt), which: 'reserve', d: d2(pt) });
  transparent.sort((a, b) => (b.d - a.d) || ((a.which === 'reserve') - (b.which === 'reserve')));
  for (const item of transparent) softPart(item.pt, item.which, item.alpha, vp, e, th, false, false);
  softDepth.fill(2);
  for (const [pt, a] of ghosts) { if (a < 0.06) continue; softPart(pt, 'solid', 1, vp, e, th, false, true); }
  for (const pt of opaque) softPart(pt, 'solid', 1, vp, e, th, true, true);
  for (const pt of allParts()) if (pt.pieces.some(pc => pc.reserve)) softPart(pt, 'reserve', 1, vp, e, th, true, true);
  if (pendingHover) { readHover(); pendingHover = false; }
  softOutline(th); softCtx.putImageData(softImage, 0, 0);
  frameNo++; if (firstFrameMs === null) firstFrameMs = performance.now();
  updateOverlays(); drawGizmo();
}
function render() {
  if (SOFT) { softRender(); return; }
  resize(); pose(); EXSET = exSet(); DRAWS = 0; const th = THEMES[S.theme], vp = vpMatrix(), e = eye();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(PR.bg.p); gl.uniform3fv(PR.bg.u.uTop, srgb(th.top)); gl.uniform3fv(PR.bg.u.uBot, srgb(th.bot)); gl.uniform2f(PR.bg.u.uAsp, W / H, 1);
  gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.depthMask(true);
  const opaque = [], ghosts = []; for (const pt of allParts()) { const a = ghostAlpha(pt); if (a >= 0.999) opaque.push(pt); else ghosts.push([pt, a]); }
  const U = PR.main.u; gl.useProgram(PR.main.p); gl.uniformMatrix4fv(U.uVP, false, vp); gl.uniform3fv(U.uCam, e);
  gl.uniform3fv(U.uSky, th.sky); gl.uniform3fv(U.uGnd, th.gnd); gl.uniform3fv(U.uGhostC, th.ghost);
  for (const pt of opaque) drawPart(pt, PR.main, 1, false, 'solid');
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  if (floorSpec.show !== false) { const F = PR.floor.u; gl.useProgram(PR.floor.p); gl.uniformMatrix4fv(F.uVP, false, vp); gl.uniform3fv(F.uShC, th.shC); gl.uniform1f(F.uShA, th.shA * (1 - 0.6 * Math.min(1, S.fade)));
    gl.uniform3fv(F.uGrC, th.grC); gl.uniform1f(F.uGrA, th.grA); gl.uniform3fv(F.uCtr, SCENE.c); gl.uniform2f(F.uShR, SCENE.size[0] * 0.62 + 1e-6, SCENE.size[2] * 0.62 + 1e-6); gl.uniform1f(F.uGs, GRID); gl.uniform2f(F.uFade, SCENE.r * 1.1, SCENE.r * 3.4);
    gl.disable(gl.CULL_FACE); gl.bindVertexArray(floorVao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.enable(gl.CULL_FACE); }
  const d2 = pt => { const b = partBox(pt), v = V.sub(b.c, e); return V.dot(v, v); };
  const transparent = ghosts.map(([pt, a]) => ({ pt, alpha: a, which: 'solid', d: d2(pt) }));
  for (const pt of allParts()) if (pt.pieces.some(pc => pc.reserve)) transparent.push({ pt, alpha: ghostAlpha(pt), which: 'reserve', d: d2(pt) });
  transparent.sort((a, b) => (b.d - a.d) || ((a.which === 'reserve') - (b.which === 'reserve')));
  gl.useProgram(PR.main.p); for (const item of transparent) drawPart(item.pt, PR.main, item.alpha, false, item.which);
  gl.depthMask(true); gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, idFbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(PR.id.p); gl.uniformMatrix4fv(PR.id.u.uVP, false, vp);
  const idc = pt => gl.uniform3f(PR.id.u.uId, (pt.pick & 255) / 255, ((pt.pick >> 8) & 255) / 255, 0);
  gl.depthMask(false); for (const [pt, a] of ghosts) { if (a < 0.06) continue; idc(pt); drawPart(pt, PR.id, 1, true, 'solid'); }
  gl.depthMask(true); for (const pt of opaque) { idc(pt); drawPart(pt, PR.id, 1, true, 'solid'); }
  for (const pt of allParts()) if (pt.pieces.some(pc => pc.reserve)) { idc(pt); drawPart(pt, PR.id, 1, true, 'reserve'); }
  if (pendingHover) { readHover(); pendingHover = false; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const sp = S.sel ? parts.get(S.sel).pick : 0;
  if (sp || S.hov) { gl.useProgram(PR.out.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, idTex); gl.uniform1i(PR.out.u.uIdT, 0);
    gl.uniform2f(PR.out.u.uTx, 1 / canvas.width, 1 / canvas.height); gl.uniform1f(PR.out.u.uW, 2.2 * DPR); gl.uniform1f(PR.out.u.uSel, sp); gl.uniform1f(PR.out.u.uHov, S.hov === sp ? 0 : S.hov);
    gl.uniform3fv(PR.out.u.uSelC, srgb(th.sel)); gl.uniform3fv(PR.out.u.uHovC, srgb(th.hov)); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  gl.disable(gl.BLEND); gl.bindVertexArray(null);
  frameNo++; if (firstFrameMs === null) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); firstFrameMs = performance.now(); }
  updateOverlays(); drawGizmo(); }
function readId(x, y) {
  if (SOFT) {
    if (!softIds || x < 0 || y < 0 || x >= W || y >= H || !canvas.width || !canvas.height) return 0;
    const fx = Math.min(canvas.width - 1, Math.max(0, Math.floor(x * canvas.width / W)));
    const fy = Math.min(canvas.height - 1, Math.max(0, Math.floor(y * canvas.height / H)));
    return softIds[fy * canvas.width + fx];
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, idFbo); gl.readPixels(Math.floor(x * DPR), Math.floor(canvas.height - y * DPR - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + px[1] * 256; }
let mouse = null, pendingHover = false;
function readHover() { if (!mouse || S.view === '2d' || drag) return; const id = readId(mouse[0], mouse[1]); if (id !== S.hov) { S.hov = id; dirty = true; } showTip(); }
function pickAt(x, y) { render(); const id = readId(x, y); if (!SOFT) gl.bindFramebuffer(gl.FRAMEBUFFER, null); return id ? byPick[id] : null; }

/* ---------------- tweens + loop ---------------- */
const tweens = [];
function tween(dur, fn, done) { if (REDUCED || dur <= 0) { fn(1); done && done(); dirty = true; return; } tweens.push({ t0: performance.now(), dur, fn, done }); }
function camTween(to, dur, done) { const from = { ...S.cam }; let daz = ((to.az - from.az) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  const ang = Math.hypot(daz, to.el - from.el); if (dur === undefined) dur = Math.min(900, Math.max(380, 380 + ang * 300 + Math.abs(Math.log(to.dist / from.dist)) * 200));
  tween(dur, k => { const t = ease(k); S.cam = { az: from.az + daz * t, el: from.el + (to.el - from.el) * t, dist: Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * t),
    tx: from.tx + (to.tx - from.tx) * t, ty: from.ty + (to.ty - from.ty) * t, tz: from.tz + (to.tz - from.tz) * t }; if (k >= 1) S.cam = { ...to }; }, done); }
let last = performance.now(), ftimes = [], fpsShown = 0;
function loop(now) { const dt = Math.min(0.1, (now - last) / 1000); last = now; const busy = tweens.length > 0 || S.playing;
  for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i], k = Math.min(1, (now - tw.t0) / tw.dur); tw.fn(k); if (k >= 1) { tweens.splice(i, 1); tw.done && tw.done(); } }
  if (S.playing) { S.theta = (S.theta + S.rpm * 6 * S.rate * dt) % CYCLE; updateTransport(); }
  if ((busy || dirty || pendingHover) && S.view !== '2d') { render(); dirty = false; ftimes.push(dt * 1000); if (ftimes.length > 90) ftimes.shift(); }
  if (S.view === '2d') { update2D(); if (dirty) { render(); dirty = false; } }
  if (now - fpsShown > 500) { fpsShown = now; updateStats(busy); }
  requestAnimationFrame(loop); }
function updateStats(busy) { const med = ftimes.length ? ftimes.slice().sort((a, b) => a - b)[ftimes.length >> 1] : 0;
  $('#stats').textContent = `${SOFT ? 'Software' : 'WebGL2'} · own renderer · ${TRIS.toLocaleString()} tris · ${DRAWS} draws` + (busy && med ? ` · ${(1000 / med).toFixed(0)} fps` : ''); }


/* ---------------- 2D views from data (SVG-level primitives, scene XY, Y up) ---------------- */
const NS = 'http://www.w3.org/2000/svg', sheet = $('#sheet');
function E(tag, at, par) { const n = document.createElementNS(NS, tag); for (const k in at) if (at[k] !== undefined) n.setAttribute(k, at[k]); if (par) par.appendChild(n); return n; }
const dP = pts => 'M' + pts.map(p => (+p[0]).toFixed(3) + ',' + (+p[1]).toFixed(3)).join('L') + 'Z';
const VIEWS = new Map((SPEC.views2d || []).map(v => [v.id, v]));
const VIEW_NODES = new Map(); for (const v of VIEWS.values()) { const s = new Set(); const walk = els => els.forEach(e => { if (e.node) s.add(e.node); if (e.type === 'group') walk(e.children); }); walk(v.elements); VIEW_NODES.set(v.id, s); }
const S2 = { followers: [], binds: [], callouts: [], view: null };
function build2D(view) {
  sheet.innerHTML = ''; S2.followers = []; S2.binds = []; S2.callouts = []; S2.view = view.id;
  const [x0, y0, w, h] = view.view_box, base = Math.max(w, h * 1.35), fs = base / 78, sw = base / 760, pad = w * 0.02, head = h * 0.1, foot = (view.title_block && view.title_block.length) ? h * 0.15 : h * 0.06;
  const VB = [x0 - pad, -(y0 + h) - head, w + 2 * pad, h + head + foot]; sheet.setAttribute('viewBox', VB.join(' '));
  const L = VB[0] + pad * 0.6, R = VB[0] + VB[2] - pad * 0.6;
  const defs = E('defs', {}, sheet);
  const pat = (id, rot, gap, k) => { const p = E('pattern', { id, width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${rot})` }, defs); E('line', { x1: 0, y1: 0, x2: 0, y2: gap, style: `stroke:var(--hatch);stroke-width:${sw * k}` }, p); };
  pat('hA', 45, sw * 7, 0.7); pat('hB', -45, sw * 4, 0.7); pat('hC', 45, sw * 12, 0.55);
  const mk = E('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 10, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs); E('path', { d: 'M0,1 L10,5 L0,9 z', style: 'fill:var(--ink)' }, mk);
  E('rect', { x: VB[0] + pad * 0.3, y: VB[1] + pad * 0.3, width: VB[2] - pad * 0.6, height: VB[3] - pad * 0.6, rx: sw * 3, style: `fill:none;stroke:var(--ink2);stroke-width:${sw * 1.2}` }, sheet);
  const tx = (x, y, s, o = {}) => { const t = E('text', { x, y, style: `fill:${o.fill || 'var(--ink)'};font:${o.w || 400} ${o.sz || fs}px ${o.mono ? 'var(--mono)' : 'var(--font)'};letter-spacing:${o.ls || 0}px`, 'text-anchor': o.a || 'start', transform: o.rot ? `rotate(${o.rot} ${x} ${y})` : undefined }, o.par || sheet); t.textContent = s; return t; };
  tx(L + pad * 0.5, VB[1] + head * 0.42, view.title, { w: 700, sz: fs * 1.28, ls: fs * 0.08 }); if (view.subtitle) tx(L + pad * 0.5, VB[1] + head * 0.42 + fs * 1.6, view.subtitle, { fill: 'var(--ink2)', sz: fs * 0.96 });
  const G = E('g', { transform: 'scale(1,-1)' }, sheet);
  const STY = { hatchA: `fill:url(#hA);stroke:var(--ink);stroke-width:${sw * 1.4}`, hatchB: `fill:url(#hB);stroke:var(--ink);stroke-width:${sw}`, hatchC: `fill:url(#hC);stroke:var(--ink);stroke-width:${sw * 1.3}`,
    solid: `fill:var(--ink3);stroke:var(--ink);stroke-width:${sw * 1.3}`, moving: `fill:var(--f-move);stroke:var(--ink);stroke-width:${sw * 1.4}`, outline: `fill:none;stroke:var(--ink);stroke-width:${sw * 1.3}`,
    hidden: `fill:var(--sheet);stroke:var(--ink);stroke-width:${sw * 1.3};stroke-dasharray:${sw * 5} ${sw * 3}`, center: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.8};stroke-dasharray:${sw * 22} ${sw * 4} ${sw * 3} ${sw * 4}`,
    fluid: 'fill:var(--hov);opacity:.14;stroke:none', thin: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.9}`, bold: `fill:none;stroke:var(--ink);stroke-width:${sw * 3};stroke-linecap:round`, fill: `fill:var(--ink2);stroke:var(--ink);stroke-width:${sw}` };
  const lineDef = new Set(['line', 'polyline', 'dimension', 'arcDimension']);
  const draw = (e, par) => { let host = par;
    if (e.follow) { host = E('g', {}, host); S2.followers.push({ g: host, part: e.follow }); }
    if (e.node) { host = E('g', { class: 'node', 'data-node': e.node }, host); }
    const st = STY[e.style || (lineDef.has(e.type) ? 'thin' : 'solid')] + ';stroke-linejoin:round';
    switch (e.type) {
      case 'polygon': E('path', { d: dP(e.points), style: st }, host); break;
      case 'path': E('path', { d: e.subpaths.map(dP).join(''), 'fill-rule': 'evenodd', style: st }, host); break;
      case 'circle': E('circle', { cx: e.center[0], cy: e.center[1], r: e.r, style: st }, host); break;
      case 'line': E('line', { x1: e.from[0], y1: e.from[1], x2: e.to[0], y2: e.to[1], style: st }, host); break;
      case 'polyline': E('path', { d: 'M' + e.points.map(p => p.join(',')).join('L'), style: st + ';fill:none' }, host); break;
      case 'group': e.children.forEach(c => draw(c, host)); break;
      case 'dimension': { E('line', { x1: e.from[0], y1: e.from[1], x2: e.to[0], y2: e.to[1], style: `stroke:var(--ink);stroke-width:${sw * 0.9}`, 'marker-start': 'url(#arr)', 'marker-end': 'url(#arr)' }, host);
        const at = e.text_at || [(e.from[0] + e.to[0]) / 2, (e.from[1] + e.to[1]) / 2]; tx(at[0], -at[1], e.text, { w: 600, a: 'middle', rot: e.text_rotate_deg, par: E('g', { transform: 'scale(1,-1)' }, host) }); break; }
      case 'arcDimension': { const pts = []; for (let k = 0; k <= 40; k++) { const a = (e.from_deg + (e.to_deg - e.from_deg) * k / 40) * DEG; pts.push([e.center[0] + e.radius * Math.sin(a), e.center[1] + e.radius * Math.cos(a)]); }
        E('path', { d: 'M' + pts.map(p => p.join(',')).join('L'), style: `fill:none;stroke:var(--ink);stroke-width:${sw * 0.9}`, 'marker-start': 'url(#arr)', 'marker-end': 'url(#arr)' }, host);
        const mid = (e.from_deg + e.to_deg) / 2 * DEG, at = e.text_at || [e.center[0] + (e.radius + fs * 1.1) * Math.sin(mid), e.center[1] + (e.radius + fs * 1.1) * Math.cos(mid)]; tx(at[0], -at[1], e.text, { w: 600, a: 'middle', par: E('g', { transform: 'scale(1,-1)' }, host) }); break; }
      case 'text': { const t = tx(e.at[0], -e.at[1], e.text, { sz: e.size, a: e.anchor, w: e.weight, rot: e.rotate_deg, par: E('g', { transform: 'scale(1,-1)' }, host), mono: !!e.bind }); if (e.bind) S2.binds.push({ t, fmt: e.text }); break; } } };
  view.elements.forEach(e => draw(e, G));
  for (const c of view.callouts || []) { const a = [c.anchor[0], -c.anchor[1]], l = [c.label[0], -c.label[1]], edge = c.side === 'left' ? L + pad * 0.4 : R - pad * 0.4;
    const g = E('g', { class: 'callout' }, sheet);
    E('path', { d: `M${a[0]},${a[1]} L${l[0]},${l[1]} L${edge},${l[1]}`, style: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.9}` }, g); E('circle', { cx: a[0], cy: a[1], r: sw * 2.4, style: 'fill:var(--ink2)' }, g);
    const t = tx(edge, l[1] - fs * 0.4, c.text, { w: 600, a: c.side === 'left' ? 'start' : 'end', par: g }); if (c.sub) tx(edge, l[1] + fs * 1.1, c.sub, { fill: 'var(--ink2)', sz: fs * 0.88, a: c.side === 'left' ? 'start' : 'end', par: g });
    S2.callouts.push({ t, nodes: c.nodes || [] }); }
  if (view.title_block && view.title_block.length) { const tbw = Math.min(w * 0.46, VB[2] * 0.5), rows = view.title_block.length, rh = foot * 0.78 / Math.max(rows, 3), bx = R - pad * 0.3 - tbw, by = VB[1] + VB[3] - pad * 0.9 - rh * rows;
    const g = E('g', {}, sheet); E('rect', { x: bx, y: by, width: tbw, height: rh * rows, style: `fill:none;stroke:var(--ink2);stroke-width:${sw}` }, g);
    view.title_block.forEach((line, i) => { if (i) E('line', { x1: bx, y1: by + rh * i, x2: bx + tbw, y2: by + rh * i, style: `stroke:var(--ink2);stroke-width:${sw * 0.8}` }, g); tx(bx + fs * 0.8, by + rh * i + rh * 0.66, line, { w: i ? 400 : 700, sz: i ? fs * 0.9 : fs, fill: i ? 'var(--ink2)' : 'var(--ink)', par: g }); }); }
  if (K && !S2.binds.length) S2.binds.push({ t: tx(L + pad * 0.5, VB[1] + VB[3] - pad * 1.2, '', { fill: 'var(--ink2)', sz: fs * 0.95, mono: true }), fmt: 'θ = {angle}' });
  sheet.querySelectorAll('[data-node]').forEach(n => n.addEventListener('click', ev => { ev.stopPropagation(); on2DNode(n.dataset.node); }));
  update2D(); }
function update2D() { if (!S2.view) return; pose();
  for (const f of S2.followers) { const m = parts.get(f.part).world; f.g.setAttribute('transform', `matrix(${m[0].toFixed(6)},${m[1].toFixed(6)},${m[4].toFixed(6)},${m[5].toFixed(6)},${m[12].toFixed(4)},${m[13].toFixed(4)})`); }
  const ang = `${(S.theta % 360).toFixed(1).padStart(5)}°` + (CYCLE === 720 ? ` · ${S.theta.toFixed(0)}° of 720° cycle` : '');
  for (const b of S2.binds) b.t.textContent = b.fmt.replace('{angle}', ang); }

/* ---------------- CounterpartMap queries (validated at compile time; runtime fails closed too) ---------------- */
const CMAP = (SPEC.counterpart_map && SPEC.counterpart_map.entries) || [];
const CMAP_OK = CMAP.every(e => parts.has(e.part) && VIEW_NODES.has(e.view) && e.nodes.every(n => VIEW_NODES.get(e.view).has(n)));
const counterparts = (part, view) => CMAP_OK ? CMAP.filter(e => e.part === part && (!view || e.view === view)) : [];
const partsFor = (view, node) => CMAP_OK ? [...new Set(CMAP.filter(e => e.view === view && e.nodes.includes(node)).map(e => e.part))] : [];
function drillTargets(id) { const pt = parts.get(id); return (pt.drill_down || []).filter(d => d.kind !== 'section2d' || (VIEWS.has(d.view) && counterparts(id, d.view).length)); }
function targetLabel(d, id) { if (d.label) return d.label; if (d.kind === 'section2d') return '2D: ' + VIEWS.get(d.view).title;
  if (d.kind === 'exploded') return 'Exploded ' + (asmById.get(d.assembly) || { label: d.assembly }).label.toLowerCase(); return 'Focus on ' + partLabel(id).toLowerCase(); }
function targetNote(d, id) { if (d.note) return d.note; if (d.kind === 'section2d') { const n = counterparts(id, d.view).reduce((a, e) => a + e.nodes.length, 0); return `${VIEWS.get(d.view).subtitle || 'Drawing'}; ${n} mapped node${n === 1 ? '' : 's'} highlighted`; }
  if (d.kind === 'exploded') return `${asmPartIds(d.assembly).length} parts pulled apart along their explode vectors`; return 'Frame this part and fade everything else'; }


/* ---------------- history + breadcrumbs ---------------- */
const HIST = { stack: [], idx: -1 };
const KEYS = ['view', 'cam', 'sel', 'explode', 'exAsm', 'fade', 'keep', 'focusPart', 'xray', 'theta', 'rpm', 'rate', 'playing', 'view2d', 'focus2d'];
const snap = () => JSON.parse(JSON.stringify(Object.fromEntries(KEYS.map(k => [k, S[k]]))));
let navBusy = false;
// Editing is off until the host calls setEditable. HIST stays view navigation.
let editable = false, editMode = 'move', editDrag = null;
const EDIT_UNDO = [], EDIT_REDO = [], baseHint = ($('#hint') && $('#hint').textContent) || '';
function saveLive() { if (HIST.idx >= 0 && !navBusy) HIST.stack[HIST.idx] = snap(); }
function navigate(fn) { saveLive(); HIST.stack.length = HIST.idx + 1; HIST.stack.push(null); HIST.idx++; navBusy = true; closeChooser();
  fn(() => { navBusy = false; HIST.stack[HIST.idx] = snap(); refreshUI(); }); refreshUI(); }
function restore(s) { closeChooser(); navBusy = true; const from = { explode: S.explode, fade: S.fade };
  Object.assign(S, { sel: s.sel, xray: s.xray, rpm: s.rpm, rate: s.rate, playing: s.playing, theta: s.theta, focus2d: s.focus2d, view2d: s.view2d, focusPart: s.focusPart });
  if (s.view === '2d') { Object.assign(S, { cam: { ...s.cam }, explode: s.explode, fade: s.fade, exAsm: s.exAsm, keep: s.keep.slice(), view: '2d' }); show2D();
    requestAnimationFrame(() => requestAnimationFrame(() => { navBusy = false; refreshUI(); announce(crumbsOf().map(c => c.label).join(' › ')); })); return; }
  hide2D(); S.view = s.view; const keepUnion = [...new Set([...S.keep, ...s.keep])], exTarget = s.exAsm;
  if (s.exAsm) S.exAsm = s.exAsm; S.keep = from.fade > 0 && s.fade > 0 ? s.keep.slice() : (s.fade > 0 ? s.keep.slice() : S.keep);
  tween(520, k => { const t = ease(k); S.explode = from.explode + (s.explode - from.explode) * t; S.fade = from.fade + (s.fade - from.fade) * t; },
    () => { S.explode = s.explode; S.fade = s.fade; S.exAsm = exTarget; S.keep = s.keep.slice(); });
  camTween(s.cam, 560, () => { S.cam = { ...s.cam }; navBusy = false; refreshUI(); }); refreshUI(); announce(crumbsOf().map(c => c.label).join(' › ')); }
function back() { if (HIST.idx <= 0) return; saveLive(); HIST.idx--; restore(HIST.stack[HIST.idx]); }
function forward() { if (HIST.idx >= HIST.stack.length - 1) return; saveLive(); HIST.idx++; restore(HIST.stack[HIST.idx]); }
const rootAsm = SPEC.assemblies.find(a => a.parent === null);
function crumbsOf() { const c = [{ label: rootAsm.label, act: () => goHome() }]; const focus = S.view === '2d' ? (S.focus2d || S.sel) : S.sel;
  if (focus && parts.get(focus)) { for (const a of pathOf(focus).slice(1)) c.push({ label: a.label, act: () => goAssembly(a.id) }); c.push({ label: partLabel(focus), act: () => goPart(focus) }); }
  if (S.view === '2d') c.push({ label: VIEWS.get(S.view2d).title + ' (2D)' }); else if (S.view === 'exploded') c.push({ label: 'Exploded (3D)' }); else if (S.view === 'focus') c.push({ label: 'Focus (3D)' });
  return c; }
function renderCrumbs() { const nav = $('#crumbs'); nav.innerHTML = ''; const cs = crumbsOf();
  cs.forEach((c, i) => { if (i) { const s = document.createElement('span'); s.className = 'sepc'; s.textContent = '›'; nav.appendChild(s); }
    const b = document.createElement('button'); b.textContent = c.label; if (i === cs.length - 1) b.setAttribute('aria-current', 'page'); else b.onclick = c.act; nav.appendChild(b); }); }
function resetTo(done, cam, sel) { S.sel = sel; S.focus2d = null; hide2D(); S.view = '3d'; S.focusPart = null; const f = { e: S.explode, d: S.fade };
  tween(500, k => { const t = ease(k); S.explode = f.e * (1 - t); S.fade = f.d * (1 - t); }, () => { S.explode = 0; S.fade = 0; S.exAsm = null; S.keep = []; }); camTween(cam, undefined, done); }
function goHome() { navigate(done => resetTo(done, homeCam(), null)); }
function goAssembly(aid) { navigate(done => resetTo(done, fitCam(unionBox(asmPartIds(aid).map(i => parts.get(i)))), null)); }
function goPart(id) { for (let i = HIST.idx - 1; i >= 0; i--) { const h = HIST.stack[i]; if (h && h.view === '3d' && h.sel === id) { saveLive(); HIST.idx = i; restore(h); return; } }
  navigate(done => resetTo(done, fitCam(unionBox([parts.get(id)]), S.cam.az, S.cam.el, 1.6), id)); }

/* ---------------- drill-down targets ---------------- */
function go2D(id, viewId) { const v = VIEWS.get(viewId); navigate(done => { S.focus2d = id; S.sel = id; S.view2d = viewId; announce(`Opening ${v.title} with ${partLabel(id)} highlighted`);
  const cam = v.camera ? camFrom(v.camera) : camFrom('home'); if (!v.camera) { cam.az = 0; cam.el = 0; }
  camTween(cam, REDUCED ? 0 : 650, () => { S.view = '2d'; show2D();
    // done() is what callers treat as "the sheet is ready to capture". The
    // opacity is already final, but a hidden host embeds the picture from the
    // frame that has been presented. Waiting two frames lets that picture
    // include the sheet instead of the 3D view from the frame before it.
    requestAnimationFrame(() => requestAnimationFrame(done)); }); }); }
function explodedCam(d) { const e0 = S.explode, a0 = S.exAsm; S.explode = 1; S.exAsm = d.assembly; EXSET = exSet();
  const cam = d.camera ? camFrom(d.camera, asmPartIds(d.assembly).map(i => parts.get(i))) : fitCam(unionBox(asmPartIds(d.assembly).map(i => parts.get(i))), S.cam.az + 0.12, Math.max(0.2, S.cam.el), 0.95);
  S.explode = e0; S.exAsm = a0; EXSET = exSet(); return cam; }
function goExploded(id, d) { navigate(done => { hide2D(); const cam = explodedCam(d); S.view = 'exploded'; S.sel = id; S.focusPart = null; const f0 = S.fade;
  if (S.exAsm !== d.assembly) S.explode = 0; S.exAsm = d.assembly; S.keep = asmPartIds(d.assembly); const e0 = S.explode; announce(`Exploded ${partLabel(d.assembly)}`);
  tween(600, k => { S.fade = f0 + (1 - f0) * ease(k); });
  camTween(cam, 700, () => tween(900, k => { S.explode = e0 + (1 - e0) * k; }, () => { S.explode = 1; S.fade = 1; done(); })); }); }
function goFocus(id, d) { navigate(done => { hide2D(); S.view = 'focus'; S.sel = id; S.focusPart = id; S.keep = [id]; S.explode = 0; S.exAsm = null; const f0 = S.fade; announce(`Focus on ${partLabel(id)}`);
  const cam = d.camera ? camFrom(d.camera) : fitCam(unionBox([parts.get(id)]), S.cam.az, S.cam.el, 1.5);
  tween(600, k => { S.fade = f0 + (1 - f0) * ease(k); }, () => { S.fade = 1; }); camTween(cam, 700, done); }); }
function choose(d, id) { closeChooser(); if (d.kind === 'section2d') go2D(id, d.view); else if (d.kind === 'exploded') { if (S.view === 'exploded' && S.exAsm === d.assembly && S.explode >= 1) { S.sel = id; refreshUI(); } else goExploded(id, d); } else goFocus(id, d); }

/* ---------------- 2D page ---------------- */
const page2d = $('#page2d');
function show2D() { if (S2.view !== S.view2d) build2D(VIEWS.get(S.view2d)); page2d.hidden = false; update2D(); apply2DHighlight();
  // Opacity is applied now, with no transition. A deferred fade stays on the
  // first keyframe, which is still transparent, when no later frame is painted.
  page2d.style.transition = 'none'; page2d.style.opacity = '1'; page2d.classList.add('show'); dirty = true;
  $('#hint').style.display = 'none'; $('#inspector').hidden = true; $('#tip').style.display = 'none'; }
function hide2D() { page2d.classList.remove('show'); page2d.style.transition = 'none'; page2d.style.opacity = '0'; dirty = true;
  setTimeout(() => { if (S.view !== '2d') { page2d.hidden = true; page2d.style.opacity = ''; page2d.style.transition = ''; } }, 300); $('#hint').style.display = ''; }
function apply2DHighlight() { const v = VIEWS.get(S.view2d), ents = counterparts(S.focus2d, v.id), hi = new Set(ents.flatMap(e => e.nodes));
  sheet.querySelectorAll('[data-node]').forEach(n => n.classList.toggle('hi', hi.has(n.dataset.node))); sheet.classList.toggle('focus', hi.size > 0);
  for (const c of S2.callouts) c.t.style.fill = c.nodes.some(n => hi.has(n)) ? 'var(--sel)' : '';
  $('#mapcard').innerHTML = `<h2>${v.title}</h2><div class="meta">View <code>${v.id}</code>${v.subtitle ? ' · ' + v.subtitle : ''}</div>
   <div style="font-weight:600;margin-top:6px">Highlighted: ${partLabel(S.focus2d)}</div>
   <div class="meta">3D part <code>${S.focus2d}</code> → ${hi.size} node${hi.size === 1 ? '' : 's'} via counterpart_map</div>
   <ul>${ents.flatMap(e => e.nodes.map(n => `<li><code>${n}</code><span class="ok">✓ in view</span></li>`)).join('')}</ul>
   <p>Highlights come only from the explicit counterpart_map. Equal ids mean nothing; parts without an entry get no 2D option.</p>
   <div class="meta">Map: ${CMAP_OK ? `<span class="ok">✓ ${CMAP.length} entries resolve</span>` : '<span class="bad">✗ invalid, 2D links disabled</span>'}</div>
   <p>Click any shape to see which 3D part it maps to.</p><div id="nodePick"></div>
   <div style="display:flex;gap:6px;margin-top:10px"><button class="btn primary" id="btnTo3d">Back to 3D</button></div>`;
  $('#btnTo3d').onclick = back; }
function on2DNode(nid) { const ps = partsFor(S.view2d, nid), box = $('#nodePick'); if (!box) return;
  if (!ps.length) { box.innerHTML = `<p>Node <code>${nid}</code> has no 3D counterpart, so "View in 3D" is not offered.</p>`; return; }
  S.focus2d = ps[0]; apply2DHighlight(); const b2 = $('#nodePick');
  b2.innerHTML = `<p>Node <code>${nid}</code> ↔ ${ps.map(p => `<code>${p}</code>`).join(', ')}</p>` + ps.map(p => `<button class="btn" data-p="${p}" style="margin:2px 4px 0 0">View ${partLabel(p)} in 3D</button>`).join('');
  b2.querySelectorAll('button').forEach(b => b.onclick = () => { const id = b.dataset.p; navigate(done => resetTo(done, fitCam(unionBox([parts.get(id)]), (SPEC.cameras.home.az_deg ?? 35) * DEG, (SPEC.cameras.home.el_deg ?? 20) * DEG, 2.2), id)); });
  renderCrumbs(); }

/* ---------------- chooser ---------------- */
const chooserEl = $('#chooser'); let chooserFor = null;
const ICONS = { section2d: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 22h20M7 22V12l7-6 7 6v10"/><circle cx="14" cy="17" r="3"/><path d="M14 6v14" stroke-dasharray="2 1.5"/></svg>',
  exploded: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="10" y="11" width="8" height="6" rx="1"/><path d="M14 3v5M14 20v5M3 14h5M20 14h5"/><path d="m12 5 2-2 2 2M12 23l2 2 2-2M5 12l-2 2 2 2M23 12l2 2-2 2"/></svg>',
  focus: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="14" cy="14" r="5"/><path d="M4 9V4h5M24 9V4h-5M4 19v5h5M24 19v5h-5"/></svg>' };
function openChooser(id, x, y) { chooserFor = id; const pt = parts.get(id), ts = drillTargets(id);
  let h = `<h3>${pt.label}</h3><div class="sub">${pt.kind || ''}${pt.kind ? ' · ' : ''}<code style="font:11px var(--mono)">${id}</code></div>`;
  if (!ts.length) h += `<div class="none">No drill-down targets are declared for this part.</div>`;
  ts.forEach((d, i) => { h += `<button class="opt" data-i="${i}"><span class="ic">${ICONS[d.kind]}</span><span><b>${targetLabel(d, id)}</b><small>${targetNote(d, id)}</small></span><span class="k">${i + 1}</span></button>`; });
  h += `<div class="foot"><span>${ts.length ? 'Enter or 1–' + ts.length : ''}</span><span>Esc to close</span></div>`;
  chooserEl.innerHTML = h; chooserEl.style.display = 'block';
  const sw = $('#stage').clientWidth, sh = $('#stage').clientHeight, cw = chooserEl.offsetWidth, ch = chooserEl.offsetHeight;
  let px_ = x + 22, py = y - 30; if (px_ + cw > sw - 300 && x - cw - 22 > 8) px_ = x - cw - 22; px_ = Math.max(8, Math.min(sw - cw - 8, px_)); py = Math.max(8, Math.min(sh - ch - 80, py));
  chooserEl.style.left = px_ + 'px'; chooserEl.style.top = py + 'px';
  chooserEl.querySelectorAll('.opt').forEach(b => b.onclick = () => choose(ts[+b.dataset.i], id));
  const f = chooserEl.querySelector('.opt'); if (f) f.focus({ preventScroll: true });
  announce(`${pt.label}: ${ts.length} drill-down option${ts.length === 1 ? '' : 's'}: ${ts.map(d => targetLabel(d, id)).join(', ')}`); }
function closeChooser() { chooserEl.style.display = 'none'; chooserFor = null; }

/* ---------------- selection, inspector, tree ---------------- */
function select(id) { S.sel = id; dirty = true; refreshUI(); if (id) announce(`Selected ${partLabel(id)}`); }
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderInspector() { const el = $('#inspector'); if (!S.sel || S.view === '2d') { el.hidden = true; placeHandles(); return; } const id = S.sel, pt = parts.get(id);
  const cps = counterparts(id), nn = cps.reduce((a, e) => a + e.nodes.length, 0), rows = pt.specs || [], path = pathOf(id).map(a => a.label).join(' › '), j = DRIVER.get(id), ts = drillTargets(id);
  const meshNote = pt.geometry.some(g => g.type === 'mesh' && !(g.geometry && g.geometry.positions && g.geometry.indices)) ? '<div class="meta">Mesh file is not loaded. The drawing shows the reserved bounds in the part material.</div>' : '';
  const facts = `${rows.length ? `<table>${rows.map(r => `<tr><td>${escH(r.name)}</td><td>${escH(r.value)}${r.unit ? ' ' + escH(r.unit) : ''}</td></tr>`).join('')}</table>` : ''}
   ${j ? `<div class="meta">Driven by joint <code>${j.id}</code> (${j.type})</div>` : ''}
   <div class="meta">2D counterpart: ${nn ? `${nn} node${nn > 1 ? 's' : ''} in ${[...new Set(cps.map(e => e.view))].map(v => `<code>${v}</code>`).join(', ')}` : 'none'}</div>
   ${meshNote}
   <div class="acts">${ts.length ? '<button class="btn primary" id="btnDrill">Drill down…</button>' : ''}<button class="btn" id="btnFitSel">Fit</button></div>`;
  el.hidden = false;
  if (!editable) el.innerHTML = `<h2>${escH(pt.label)}</h2><div class="meta">${escH(pt.kind || '')}${pt.kind ? ' · ' : ''}<code>${id}</code></div><div class="meta">${escH(path)}</div>
   ${pt.description ? `<p>${escH(pt.description)}</p>` : ''}
   ${facts}`;
  else {
    const sp = specById(id), mats = Object.keys(SPEC.materials), t = (sp.geometry[0] && sp.geometry[0].transform) || {};
    const tr = t.translate || [0, 0, 0], ro = t.rotate_deg || [0, 0, 0], sc = t.scale || [1, 1, 1];
    const nums = (key, arr) => [0, 1, 2].map(a => `<input id="ed-${key}${a}" data-k="${key}" data-a="${a}" inputmode="decimal" value="${escH(formatEditNum(arr[a]))}" aria-label="${key} ${'XYZ'[a]}">`).join('');
    el.innerHTML = `<h2>Edit part</h2><div class="meta"><code>${id}</code> · ${escH(path)}</div>
      <label class="fld"><span>Label</span><input id="ed-label" value="${escH(sp.label || '')}"></label>
      <label class="fld"><span>Kind</span><input id="ed-kind" value="${escH(sp.kind || '')}"></label>
      <label class="fld"><span>Description</span><textarea id="ed-desc">${escH(sp.description || '')}</textarea></label>
      <label class="fld"><span>Material</span><select id="ed-mat">${mats.map(m => `<option value="${escH(m)}"${m === sp.material ? ' selected' : ''}>${escH(m)}</option>`).join('')}</select></label>
      <div class="edit-grid"><b>Move</b>${nums('tr', tr)}</div>
      <div class="edit-grid"><b>Rotate</b>${nums('ro', ro)}</div>
      <div class="edit-grid"><b>Scale</b>${nums('sc', sc)}</div>
      <div class="meta">Part axes. Move adds the same translation to every primitive. Rotation is about each primitive's own origin.</div>
      ${facts}`;
    $('#ed-label').onchange = () => setPart({ label: $('#ed-label').value });
    $('#ed-kind').onchange = () => setPart({ kind: $('#ed-kind').value });
    $('#ed-desc').onchange = () => setPart({ description: $('#ed-desc').value });
    $('#ed-mat').onchange = () => setPart({ material: $('#ed-mat').value });
    el.querySelectorAll('.edit-grid input').forEach(input => { input.onchange = () => commitEditNumber(input.dataset.k, +input.dataset.a, input.value); });
  }
  if (ts.length) $('#btnDrill').onclick = () => { const c = centroidScreen(id); openChooser(id, c[0], c[1]); }; $('#btnFitSel').onclick = fitSelection; placeHandles(); }
function centroidScreen(id) { const b = partBox(parts.get(id)); const p = project(b.c); return [p[0], p[1]]; }
function buildTree() { const ul = $('#tree'); ul.innerHTML = ''; const kids = pid => SPEC.assemblies.filter(a => a.parent === pid);
  const mk = (item, isPart, level) => { const li = document.createElement('li'); li.setAttribute('role', 'treeitem'); li.tabIndex = -1; li.dataset.id = item.id; li.setAttribute('aria-level', level);
    const row = document.createElement('div'); row.className = 'row'; const sub = isPart ? [] : kids(item.id), ps = isPart ? [] : SPEC.parts.filter(p => p.parent === item.id);
    if (!isPart) li.setAttribute('aria-expanded', item.parent === null || item.expanded ? 'true' : 'false');
    const sw = isPart ? `<span class="sw" style="background:rgb(${srgb(MAT[parts.get(item.id).pieces[0].mat].c).map(v => Math.round(v * 255)).join(',')})"></span>` : '';
    row.innerHTML = `<span class="tw">${isPart ? '' : '▾'}</span>${sw}<span>${escH(item.label)}</span>${isPart ? '' : `<span class="cnt">${asmPartIds(item.id).length}</span>`}`;
    li.appendChild(row); li.setAttribute('aria-selected', 'false');
    row.onclick = () => { focusTree(li); if (isPart) { if (S.view === '2d') return; select(item.id); } else toggle(li); };
    if (!isPart) { const g = document.createElement('ul'); g.setAttribute('role', 'group'); sub.forEach(a => g.appendChild(mk(a, false, level + 1))); ps.forEach(p => g.appendChild(mk(p, true, level + 1))); li.appendChild(g); }
    return li; };
  const root = mk(rootAsm, false, 1); root.tabIndex = 0; ul.appendChild(root); $('#partCount').textContent = SPEC.parts.length + ' parts'; syncTwisties(); }
function toggle(li, v) { const e = li.getAttribute('aria-expanded'); if (e === null) return; li.setAttribute('aria-expanded', v === undefined ? String(e !== 'true') : String(v)); syncTwisties(); }
function syncTwisties() { document.querySelectorAll('#tree [aria-expanded]').forEach(li => { li.querySelector(':scope>.row>.tw').textContent = li.getAttribute('aria-expanded') === 'true' ? '▾' : '▸'; }); }
function focusTree(li) { document.querySelectorAll('#tree [role=treeitem]').forEach(n => n.tabIndex = -1); li.tabIndex = 0; li.focus({ preventScroll: false }); }
const visibleItems = () => [...document.querySelectorAll('#tree [role=treeitem]')].filter(li => li.offsetParent !== null);
$('#tree').addEventListener('keydown', e => { const li = e.target.closest('[role=treeitem]'); if (!li) return; const vis = visibleItems(), i = vis.indexOf(li); let h = true;
  if (e.key === 'ArrowDown') { if (vis[i + 1]) focusTree(vis[i + 1]); } else if (e.key === 'ArrowUp') { if (vis[i - 1]) focusTree(vis[i - 1]); }
  else if (e.key === 'ArrowRight') { if (li.getAttribute('aria-expanded') === 'false') toggle(li, true); else if (li.getAttribute('aria-expanded') === 'true' && vis[i + 1]) focusTree(vis[i + 1]); }
  else if (e.key === 'ArrowLeft') { if (li.getAttribute('aria-expanded') === 'true') toggle(li, false); else { const p = li.parentElement.closest('[role=treeitem]'); if (p) focusTree(p); } }
  else if (e.key === 'Enter' || e.key === ' ') { const id = li.dataset.id; if (parts.has(id)) { if (S.view !== '2d') { select(id); if (e.key === 'Enter') { const c = centroidScreen(id); openChooser(id, c[0], c[1]); } } } else toggle(li); }
  else h = false; if (h) { e.preventDefault(); e.stopPropagation(); } });
function syncTreeSel() { document.querySelectorAll('#tree [role=treeitem]').forEach(li => li.setAttribute('aria-selected', String(li.dataset.id === S.sel)));
  if (S.sel) { const li = document.querySelector(`#tree [data-id="${S.sel}"]`); let p = li && li.parentElement.closest('[role=treeitem]'); while (p) { if (p.getAttribute('aria-expanded') === 'false') toggle(p, true); p = p.parentElement.closest('[role=treeitem]'); }
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' }); } }
function refreshUI() { renderCrumbs(); renderInspector(); syncTreeSel(); $('#btnBack').disabled = HIST.idx <= 0; $('#btnFwd').disabled = HIST.idx >= HIST.stack.length - 1;
  $('#btnXray').setAttribute('aria-pressed', String(S.xray)); updateTransport(); syncEditTools(); dirty = true; }
const live = $('#live'); function announce(s) { live.textContent = s; }

/* ---------------- overlays ---------------- */
function updateOverlays() { const ov = $('#overlay'), lab = $('#labels'); let svg = '', html = '';
  const leader = (id, text, sub, cls, dx, dy) => { const c = centroidScreen(id); if (c[0] < -50 || c[1] < -50 || c[0] > W + 50 || c[1] > H + 50) return;
    const rEdge = W - 200 - ($('#inspector').hidden ? 0 : 236), lx = Math.max(8, Math.min(rEdge, c[0] + dx)), ly = Math.max(40, Math.min(H - 90, c[1] + dy)), col = cls === 'sel' ? 'sel' : 'muted';
    svg += `<line x1="${c[0]}" y1="${c[1]}" x2="${lx}" y2="${ly}" stroke="var(--${col})" stroke-width="1.2"/><circle cx="${c[0]}" cy="${c[1]}" r="3.2" fill="var(--${col})"/>`;
    html += `<div class="lbl ${cls}" style="left:${lx}px;top:${ly}px"><b>${escH(text)}</b>${sub ? `<span>${escH(sub)}</span>` : ''}</div>`; };
  if (S.view === 'exploded' && S.explode > 0.9) { let k = 0; const cx = W / 2;
    for (const id of asmPartIds(S.exAsm)) { const pt = parts.get(id); if (!pt.explode_label) continue; const c = centroidScreen(id), left = c[0] < cx; leader(id, pt.explode_label, '', S.sel === id ? 'sel' : 'small', left ? -170 : 70, (k++ % 2 ? 50 : -50)); }
    if (S.sel && !parts.get(S.sel).explode_label) leader(S.sel, partLabel(S.sel), '', 'sel', 70, -70); }
  else if (S.sel && (S.view === '3d' || S.view === 'focus') && !tweens.length) leader(S.sel, partLabel(S.sel), parts.get(S.sel).kind || '', 'sel', 80, -80);
  ov.innerHTML = svg; lab.innerHTML = html; placeHandles(); }
function showTip() { const tip = $('#tip'); const pt = S.hov ? byPick[S.hov] : null;
  if (!pt || !mouse || chooserEl.style.display === 'block' || S.view === '2d') { tip.style.display = 'none'; canvas.classList.remove('hot'); return; }
  canvas.classList.add('hot'); tip.innerHTML = `<b>${escH(pt.label)}</b><span>${escH(pt.kind || pt.id)}${(pt.drill_down || []).length ? ' · click to drill down' : ''}</span>`; tip.style.display = 'block';
  const x = Math.min(mouse[0] + 16, W - tip.offsetWidth - 8), y = Math.min(mouse[1] + 18, H - tip.offsetHeight - 70); tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
const gz = $('#gizmo').getContext('2d');
function drawGizmo() { const { r, u } = camBasis(), c = gz, s = 168 / 84; c.setTransform(s, 0, 0, s, 0, 0); c.clearRect(0, 0, 84, 84);
  const cs = getComputedStyle(document.documentElement), ax = [['X', [1, 0, 0], '#e5534b'], ['Y', [0, 1, 0], '#57ab5a'], ['Z', [0, 0, 1], '#539bf5']];
  c.fillStyle = cs.getPropertyValue('--panel'); c.beginPath(); c.arc(42, 42, 38, 0, 7); c.fill(); c.strokeStyle = cs.getPropertyValue('--line2'); c.stroke();
  const f = V.cross(u, r); const items = ax.map(([n, v, col]) => ({ n, col, x: V.dot(v, r), y: -V.dot(v, u), z: V.dot(v, f) })).sort((a, b) => a.z - b.z);
  for (const it of items) { const ex = 42 + it.x * 26, ey = 42 + it.y * 26; c.strokeStyle = it.col; c.lineWidth = 2; c.globalAlpha = it.z > 0.3 ? 0.55 : 1; c.beginPath(); c.moveTo(42, 42); c.lineTo(ex, ey); c.stroke();
    c.fillStyle = it.col; c.beginPath(); c.arc(ex, ey, 7, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '600 9px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(it.n, ex, ey + 0.5); c.globalAlpha = 1; } }

/* ---------------- transport ---------------- */
const fo = $('#fo');
if (!K) $('#transport').hidden = true;
else { const rr = K.rpm_range || [Math.max(1, Math.round(S.rpm / 4)), Math.round(S.rpm * 8)]; Object.assign($('#rpm'), { min: rr[0], max: rr[1], step: Math.max(1, Math.round((rr[1] - rr[0]) / 200)) });
  const rates = [...new Set([1, 0.25, 0.1, 0.05, 0.025, 0.01, S.rate])].sort((a, b) => b - a); $('#rate').innerHTML = rates.map(r => `<option value="${r}">${r}×</option>`).join('');
  if (K.firing) fo.innerHTML = K.firing.order.map(c => `<i data-c="${c}">${c}</i>`).join(''); else fo.hidden = true; }
function updateTransport() { if (!K) return; $('#ang').textContent = `${(S.theta % 360).toFixed(0).padStart(3, '\u2007')}°` + (CYCLE === 720 ? ` · ${S.theta.toFixed(0).padStart(3, '\u2007')}/720` : '');
  if (K.firing) { const cur = K.firing.order.find(c => { const rel = ((S.theta - FIRE[c]) % CYCLE + CYCLE) % CYCLE; return rel < CYCLE / K.firing.order.length; }); fo.querySelectorAll('i').forEach(i => i.classList.toggle('on', +i.dataset.c === cur)); }
  $('#playIc').innerHTML = S.playing ? '<rect x="3.5" y="2.5" width="3" height="11" rx="1"/><rect x="9.5" y="2.5" width="3" height="11" rx="1"/>' : '<path d="M4 2.5v11l9-5.5z"/>';
  $('#btnPlay').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); $('#rpm').value = S.rpm; $('#rpmv').textContent = `${S.rpm} rpm`; $('#rate').value = String(S.rate); }
$('#btnPlay').onclick = () => { S.playing = !S.playing; updateTransport(); dirty = true; };
$('#rpm').oninput = e => { S.rpm = +e.target.value; updateTransport(); };
$('#rate').onchange = e => { S.rate = +e.target.value; };
$('#btnXray').onclick = () => { S.xray = !S.xray; refreshUI(); announce(S.xray ? 'X-ray on' : 'X-ray off'); };
$('#btnTheme').onclick = () => setTheme(S.theme === 'dark' ? 'light' : 'dark');
function setTheme(t) { S.theme = t; document.documentElement.dataset.theme = t; dirty = true; }
$('#btnFit').onclick = () => { if (S.view === '2d') return; camTween(S.view === 'exploded' ? fitCam(unionBox(asmPartIds(S.exAsm).map(i => parts.get(i)))) : S.view === 'focus' ? fitCam(unionBox([parts.get(S.focusPart)]), S.cam.az, S.cam.el, 1.5) : homeCam()); };
$('#btnBack').onclick = back; $('#btnFwd').onclick = forward;
$('#btnHelp').onclick = () => { $('#help').hidden = !$('#help').hidden; };
$('#help').onclick = e => { if (e.target.id === 'help') $('#help').hidden = true; };
function fitSelection() { if (!S.sel) return camTween(homeCam()); camTween(fitCam(unionBox([parts.get(S.sel)]), S.cam.az, S.cam.el, 1.8)); }

/* ---------------- pointer / wheel / keyboard ---------------- */
const ptrs = new Map(); let drag = null, lastClick = 0;
function orbit(dazRad, delRad) { S.cam.az += dazRad; S.cam.el = Math.max(-1.45, Math.min(1.45, S.cam.el + delRad)); dirty = true; }
function pan(dx, dy) { const { r, u } = camBasis(), k = 2 * S.cam.dist * Math.tan(FOV / 2) / H; const d = V.add(V.sc(r, -dx * k), V.sc(u, dy * k)); S.cam.tx += d[0]; S.cam.ty += d[1]; S.cam.tz += d[2]; dirty = true; }
function zoomAt(x, y, k) { const { e, f, r, u } = camBasis(), t = Math.tan(FOV / 2), nx = (x / W) * 2 - 1, ny = 1 - (y / H) * 2;
  const dir = V.norm(V.add(f, V.add(V.sc(r, nx * t * W / H), V.sc(u, ny * t)))), tgt = [S.cam.tx, S.cam.ty, S.cam.tz];
  const P0 = V.add(e, V.sc(dir, V.dot(V.sub(tgt, e), f) / V.dot(dir, f))); k = Math.max(SCENE.r * 0.12 / S.cam.dist, Math.min(SCENE.r * 14 / S.cam.dist, k));
  const nt = V.add(P0, V.sc(V.sub(tgt, P0), k)); S.cam.tx = nt[0]; S.cam.ty = nt[1]; S.cam.tz = nt[2]; S.cam.dist *= k; dirty = true; }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  drag = { x: e.offsetX, y: e.offsetY, moved: 0, btn: e.button, shift: e.shiftKey, pinch: null };
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; drag.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; drag.moved = 99; }
  $('#tip').style.display = 'none'; });
canvas.addEventListener('pointermove', e => { const x = e.offsetX, y = e.offsetY; mouse = [x, y]; if (!drag) { pendingHover = true; return; } ptrs.set(e.pointerId, [x, y]);
  if (ptrs.size === 2 && drag.pinch) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    zoomAt(c[0], c[1], drag.pinch.d / Math.max(1, d)); pan(c[0] - drag.pinch.c[0], c[1] - drag.pinch.c[1]); drag.pinch = { d, c }; return; }
  const dx = x - drag.x, dy = y - drag.y; drag.x = x; drag.y = y; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.moved < 4) return; canvas.classList.add('drag'); if (S.hov) S.hov = 0;
  if (drag.btn === 2 || drag.btn === 1 || drag.shift || e.shiftKey) pan(dx, dy); else orbit(-dx * 0.006, dy * 0.006); });
canvas.addEventListener('pointerup', e => { ptrs.delete(e.pointerId); canvas.classList.remove('drag'); if (!drag) return; const d = drag; if (ptrs.size) return; drag = null;
  if (d.moved < 4 && d.btn === 0) { const now = performance.now(), x = e.offsetX, y = e.offsetY;
    if (now - lastClick < 320) { lastClick = 0; const pt = pickAt(x, y); if (pt) { S.sel = pt.id; closeChooser(); fitSelection(); refreshUI(); } else $('#btnFit').click(); return; }
    lastClick = now; const pt = pickAt(x, y);
    if (pt) { select(pt.id); openChooser(pt.id, x, y); } else { closeChooser(); if (S.sel) { S.sel = null; refreshUI(); } } }
  pendingHover = true; });
canvas.addEventListener('pointerleave', () => { mouse = null; if (S.hov) { S.hov = 0; dirty = true; } showTip(); });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); }, { passive: false });
window.addEventListener('keydown', e => { const tg = e.target, inForm = tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA');
  if (e.key === '?') { $('#help').hidden = !$('#help').hidden; return; }
  if (e.key === 'Escape') { if (!$('#help').hidden) $('#help').hidden = true; else if (chooserFor) closeChooser(); else if (S.view !== '3d') back(); else if (S.sel) { S.sel = null; refreshUI(); } return; }
  if (chooserFor && /^[1-9]$/.test(e.key)) { const ts = drillTargets(chooserFor), t = ts[+e.key - 1]; if (t) choose(t, chooserFor); e.preventDefault(); return; }
  if (e.altKey && e.key === 'ArrowLeft') { back(); e.preventDefault(); return; } if (e.altKey && e.key === 'ArrowRight') { forward(); e.preventDefault(); return; }
  if (editable && !inForm && (e.ctrlKey || e.metaKey) && !e.altKey) {
    const low = e.key.toLowerCase();
    if (low === 'z') { if (e.shiftKey) redoEdit(); else undoEdit(); e.preventDefault(); return; }
    if (low === 'y') { redoEdit(); e.preventDefault(); return; }
  }
  if (inForm || (tg && tg.closest && tg.closest('#tree'))) return;
  if (e.key === 'Backspace') { back(); e.preventDefault(); return; }
  if (e.key === ' ' && !(tg && tg.tagName === 'BUTTON')) { if (K) { S.playing = !S.playing; updateTransport(); } e.preventDefault(); return; }
  if (S.view === '2d') return;
  if (editable && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const low = e.key.toLowerCase();
    if (low === 'g' || low === 'r' || low === 's') { chooseEditTool(low === 'g' ? 'move' : low === 'r' ? 'rotate' : 'scale'); e.preventDefault(); return; }
  }
  const st = 15 * DEG; let h = true;
  if (e.key === 'ArrowLeft') e.shiftKey ? pan(-40, 0) : orbit(st, 0); else if (e.key === 'ArrowRight') e.shiftKey ? pan(40, 0) : orbit(-st, 0);
  else if (e.key === 'ArrowUp') e.shiftKey ? pan(0, -40) : orbit(0, st); else if (e.key === 'ArrowDown') e.shiftKey ? pan(0, 40) : orbit(0, -st);
  else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 0.85); else if (e.key === '-' || e.key === '_') zoomAt(W / 2, H / 2, 1 / 0.85);
  else if (e.key === 'Home') $('#btnFit').click(); else if (e.key === 'f' || e.key === 'F') fitSelection();
  else if (e.key === 'x' || e.key === 'X') $('#btnXray').click(); else if (e.key === 't' || e.key === 'T') $('#btnTheme').click();
  else if (e.key === 'Enter' && S.sel && !(tg && tg.tagName === 'BUTTON')) { const c = centroidScreen(S.sel); openChooser(S.sel, c[0], c[1]); }
  else h = false; if (h) e.preventDefault(); });
new ResizeObserver(() => { dirty = true; }).observe($('#stage'));

/* ---------------- part editing (off until the host enables it) ---------------- */
function specById(id) { for (const p of SPEC.parts) if (p.id === id) return p; return null; }
function refreshLocals(pt) { if (!pt) return; for (const pc of pt.pieces) if (pc.geom) pc.local = primLocal(pc.geom); }
function syncPieceMats(pt, sp) { for (const pc of pt.pieces) pc.mat = (pc.geom && pc.geom.material) || sp.material || '__reserve'; }
function awayFromZero(v) { if (!Number.isFinite(v) || Math.abs(v) < 1e-4) return v < 0 ? -1e-4 : 1e-4; return v; }
function formatEditNum(v) { if (!Number.isFinite(+v)) return '0'; return String(Math.round(+v * 1000) / 1000); }
function ensureTransform(g) {
  if (!g.transform || typeof g.transform !== 'object' || Array.isArray(g.transform)) g.transform = {};
  const t = g.transform;
  if (!Array.isArray(t.translate) || t.translate.length !== 3) t.translate = [0, 0, 0];
  if (!Array.isArray(t.rotate_deg) || t.rotate_deg.length !== 3) t.rotate_deg = [0, 0, 0];
  if (!Array.isArray(t.scale) || t.scale.length !== 3) t.scale = [1, 1, 1];
  return t;
}
function partEditSnap(id) { const sp = specById(id); return { id, label: sp.label, kind: sp.kind, description: sp.description, material: sp.material, transforms: sp.geometry.map(g => g.transform ? JSON.parse(JSON.stringify(g.transform)) : null) }; }
function pushEdit() { if (!S.sel) return; EDIT_UNDO.push(partEditSnap(S.sel)); if (EDIT_UNDO.length > 80) EDIT_UNDO.shift(); EDIT_REDO.length = 0; }
function publishEdit() { if (editable) console.log('DE3D-EDIT'); }
function syncTreePart(pt) {
  const li = document.querySelector(`#tree [data-id="${pt.id}"]`); if (!li) return;
  const row = li.querySelector(':scope > .row'); if (!row) return;
  const spans = [...row.querySelectorAll(':scope > span')].filter(s => !s.classList.contains('tw') && !s.classList.contains('sw') && !s.classList.contains('cnt'));
  if (spans[0]) spans[0].textContent = pt.label;
  const sw = row.querySelector(':scope > .sw'), mat = pt.pieces[0] && MAT[pt.pieces[0].mat];
  if (sw && mat) sw.style.background = `rgb(${srgb(mat.c).map(v => Math.round(v * 255)).join(',')})`;
}
function applyPartSnap(snap) {
  const sp = specById(snap.id), pt = parts.get(snap.id); if (!sp || !pt) return;
  sp.label = snap.label; pt.label = snap.label;
  if (snap.kind) sp.kind = snap.kind; else delete sp.kind; pt.kind = sp.kind;
  if (snap.description) sp.description = snap.description; else delete sp.description; pt.description = sp.description;
  sp.material = snap.material; pt.material = snap.material;
  sp.geometry.forEach((g, i) => { const saved = snap.transforms[i]; if (saved == null) delete g.transform; else g.transform = JSON.parse(JSON.stringify(saved)); });
  syncPieceMats(pt, sp); refreshLocals(pt); S.sel = snap.id; syncTreePart(pt); dirty = true; refreshUI();
}
function undoEdit() { if (!editable || !EDIT_UNDO.length) return false; const snap = EDIT_UNDO.pop(); EDIT_REDO.push(partEditSnap(snap.id)); applyPartSnap(snap); publishEdit(); return true; }
function redoEdit() { if (!editable || !EDIT_REDO.length) return false; const snap = EDIT_REDO.pop(); EDIT_UNDO.push(partEditSnap(snap.id)); applyPartSnap(snap); publishEdit(); return true; }
function syncEditTools() {
  for (const [name, id] of [['move', 'btnEditMove'], ['rotate', 'btnEditRotate'], ['scale', 'btnEditScale']]) {
    const btn = document.getElementById(id); if (btn) btn.setAttribute('aria-pressed', String(name === editMode));
  }
  const undo = document.getElementById('btnEditUndo'), redo = document.getElementById('btnEditRedo');
  if (undo) undo.disabled = !EDIT_UNDO.length; if (redo) redo.disabled = !EDIT_REDO.length;
}
function syncHint() {
  const hint = $('#hint'); if (!hint) return;
  hint.textContent = editable ? `Drag a part axis to ${editMode === 'rotate' ? 'rotate' : editMode === 'scale' ? 'scale' : 'move'} · G R S switch tools · Ctrl+Z undoes the edit` : baseHint;
}
function chooseEditTool(name) {
  if (!editable) return editMode;
  if (name === 'move' || name === 'rotate' || name === 'scale') editMode = name;
  syncEditTools(); syncHint(); placeHandles(); return editMode;
}
function ensureEditChrome() {
  if (!document.getElementById('editTools')) {
    const wrap = document.createElement('span'); wrap.id = 'editTools'; wrap.className = 'edit-tools';
    wrap.innerHTML = `<span class="vsep"></span><button class="btn" id="btnEditMove" type="button" title="Move (G)">Move</button><button class="btn" id="btnEditRotate" type="button" title="Rotate (R)">Rotate</button><button class="btn" id="btnEditScale" type="button" title="Scale (S)">Scale</button><button class="btn" id="btnEditUndo" type="button" title="Undo edit (Ctrl+Z)">Undo</button><button class="btn" id="btnEditRedo" type="button" title="Redo edit (Ctrl+Y)">Redo</button>`;
    const actions = document.querySelector('.actions'), help = document.getElementById('btnHelp');
    actions.insertBefore(wrap, help);
    $('#btnEditMove').onclick = () => chooseEditTool('move'); $('#btnEditRotate').onclick = () => chooseEditTool('rotate');
    $('#btnEditScale').onclick = () => chooseEditTool('scale'); $('#btnEditUndo').onclick = () => undoEdit(); $('#btnEditRedo').onclick = () => redoEdit();
  }
  if (!document.getElementById('edit-help')) {
    const table = document.querySelector('#help table');
    if (table) { const body = document.createElement('tbody'); body.id = 'edit-help'; body.innerHTML = '<tr><td>Move, rotate, scale</td><td><kbd>G</kbd> <kbd>R</kbd> <kbd>S</kbd> · drag the part axes</td></tr><tr><td>Undo / redo edit</td><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> · <kbd>Ctrl</kbd>+<kbd>Y</kbd></td></tr>'; table.appendChild(body); }
  }
  syncEditTools();
}
function applyEditable(on) {
  editable = !!on;
  if (editable) ensureEditChrome();
  else {
    const tools = document.getElementById('editTools'); if (tools) tools.remove();
    const help = document.getElementById('edit-help'); if (help) help.remove();
    const layer = document.getElementById('edithandles'); if (layer) layer.remove();
    editDrag = null;
  }
  syncHint(); refreshUI();
}
function setPart(patch) {
  if (!editable || !S.sel || !patch || typeof patch !== 'object') return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  if ('label' in patch && !String(patch.label).trim()) return false;
  if ('material' in patch && !(String(patch.material) in SPEC.materials)) return false;
  const next = {};
  if ('label' in patch && String(patch.label) !== sp.label) next.label = String(patch.label);
  if ('kind' in patch && String(patch.kind).trim() !== (sp.kind || '')) next.kind = String(patch.kind).trim();
  if ('description' in patch && String(patch.description).trim() !== (sp.description || '')) next.description = String(patch.description).trim();
  if ('material' in patch && String(patch.material) !== sp.material) next.material = String(patch.material);
  if (!Object.keys(next).length) return false;
  pushEdit();
  if ('label' in next) { sp.label = next.label; pt.label = next.label; }
  if ('kind' in next) { if (next.kind) sp.kind = next.kind; else delete sp.kind; pt.kind = sp.kind; }
  if ('description' in next) { if (next.description) sp.description = next.description; else delete sp.description; pt.description = sp.description; }
  if ('material' in next) { sp.material = next.material; pt.material = next.material; syncPieceMats(pt, sp); }
  syncTreePart(pt); dirty = true; refreshUI(); publishEdit(); return true;
}
function commitEditNumber(key, axis, raw) {
  if (!editable || !S.sel || axis < 0 || axis > 2) return false;
  const value = Number(raw); if (!Number.isFinite(value)) return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  const field = key === 'tr' ? 'translate' : key === 'ro' ? 'rotate_deg' : key === 'sc' ? 'scale' : '';
  if (!field) return false;
  const cur = ((sp.geometry[0] && sp.geometry[0].transform) || {})[field] || (field === 'scale' ? [1, 1, 1] : [0, 0, 0]);
  const next = field === 'scale' ? awayFromZero(value) : value, delta = next - (cur[axis] || 0);
  if (Math.abs(delta) < 1e-9) return false;
  pushEdit();
  for (const g of sp.geometry) { const t = ensureTransform(g); if (field === 'scale') t.scale[axis] = awayFromZero((t.scale[axis] || 1) + delta); else t[field][axis] += delta; }
  refreshLocals(pt); dirty = true; publishEdit(); syncEditNumbers(); syncEditTools(); return true;
}
function nudgePart(axis, amount) {
  if (!editable || !S.sel || S.view === '2d') return false;
  const ax = axis | 0, delta = +amount;
  if (ax < 0 || ax > 2 || !Number.isFinite(delta) || delta === 0) return false;
  if (editMode === 'scale' && Math.abs(delta - 1) < 1e-12) return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  pushEdit();
  for (const g of sp.geometry) {
    const t = ensureTransform(g);
    if (editMode === 'move') t.translate[ax] += delta;
    else if (editMode === 'rotate') t.rotate_deg[ax] += delta;
    else t.scale[ax] = awayFromZero(t.scale[ax] * delta);
  }
  refreshLocals(pt); dirty = true; refreshUI(); publishEdit(); return true;
}
function syncEditNumbers() {
  if (!editable || !S.sel) return;
  const sp = specById(S.sel); if (!sp || !sp.geometry[0]) return;
  const t = sp.geometry[0].transform || {};
  const groups = { tr: t.translate || [0, 0, 0], ro: t.rotate_deg || [0, 0, 0], sc: t.scale || [1, 1, 1] };
  for (const key of Object.keys(groups)) for (let a = 0; a < 3; a++) {
    const input = document.getElementById('ed-' + key + a);
    if (input && document.activeElement !== input) input.value = formatEditNum(groups[key][a]);
  }
}
function stagePoint(e) { const r = $('#stage').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function axisFrame(pt, axis) {
  pose(); const m = partModel(pt), origin = M.xf(m, [0, 0, 0]);
  const raw = [m[axis * 4], m[axis * 4 + 1], m[axis * 4 + 2]], len = Math.hypot(raw[0], raw[1], raw[2]);
  if (len < 1e-8) return null;
  const dir = [raw[0] / len, raw[1] / len, raw[2] / len], o = project(origin), unit = project(V.add(origin, dir));
  const sx = unit[0] - o[0], sy = unit[1] - o[1], px = Math.hypot(sx, sy);
  if (px < 1e-3) return null;
  return { sx: sx / px, sy: sy / px, pxPerUnit: px };
}
function onEditMove(e) {
  if (!editDrag || e.pointerId !== editDrag.pointer) return;
  const p = stagePoint(e), dx = p[0] - editDrag.x, dy = p[1] - editDrag.y;
  if (!editDrag.pushed) {
    if (Math.abs(dx) + Math.abs(dy) < 3) return;
    pushEdit();
    editDrag.starts = specById(editDrag.id).geometry.map(g => JSON.parse(JSON.stringify(ensureTransform(g))));
    editDrag.pushed = true;
  }
  const along = dx * editDrag.frame.sx + dy * editDrag.frame.sy, sp = specById(editDrag.id);
  sp.geometry.forEach((g, i) => {
    const t = g.transform, s0 = editDrag.starts[i];
    if (editMode === 'move') t.translate[editDrag.axis] = s0.translate[editDrag.axis] + along / editDrag.frame.pxPerUnit;
    else if (editMode === 'rotate') t.rotate_deg[editDrag.axis] = s0.rotate_deg[editDrag.axis] + along * 0.45;
    else t.scale[editDrag.axis] = awayFromZero(s0.scale[editDrag.axis] * Math.exp(along / 140));
  });
  refreshLocals(parts.get(editDrag.id)); dirty = true;
}
function onEditUp(e) {
  if (!editDrag || (e && e.pointerId !== editDrag.pointer)) return;
  const pushed = editDrag.pushed; editDrag = null;
  const layer = document.getElementById('edithandles'); if (layer) layer.classList.remove('dragging');
  window.removeEventListener('pointermove', onEditMove); window.removeEventListener('pointerup', onEditUp); window.removeEventListener('pointercancel', onEditUp);
  if (pushed) { publishEdit(); syncEditNumbers(); syncEditTools(); }
}
function onEditDown(e) {
  if (!editable || !S.sel || e.button !== 0 || S.view === '2d') return;
  const axis = +e.currentTarget.getAttribute('data-axis'), pt = parts.get(S.sel), frame = axisFrame(pt, axis);
  if (!frame) return;
  e.preventDefault(); e.stopPropagation();
  const p = stagePoint(e);
  editDrag = { axis, pointer: e.pointerId, x: p[0], y: p[1], frame, id: S.sel, pushed: false, starts: null };
  const layer = document.getElementById('edithandles'); if (layer) layer.classList.add('dragging');
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* A synthetic pointer has no capture. */ }
  window.addEventListener('pointermove', onEditMove); window.addEventListener('pointerup', onEditUp); window.addEventListener('pointercancel', onEditUp);
}
function ensureEditLayer() {
  let el = document.getElementById('edithandles'); if (el) return el;
  el = E('svg', { id: 'edithandles', class: 'overlay edit-handles' });
  const colors = ['#e5534b', '#57ab5a', '#539bf5'];
  for (let a = 0; a < 3; a++) {
    const hit = E('line', { class: 'eh-hit', 'data-axis': String(a), stroke: 'transparent', 'stroke-width': '16' }, el);
    E('line', { class: 'eh-shaft', 'data-axis': String(a), stroke: colors[a], 'stroke-width': '2.5', 'stroke-linecap': 'round' }, el);
    const knob = E('circle', { class: 'eh-knob', 'data-axis': String(a), r: '7', fill: colors[a], stroke: '#fff', 'stroke-width': '1.2' }, el);
    hit.addEventListener('pointerdown', onEditDown); knob.addEventListener('pointerdown', onEditDown);
  }
  const stage = $('#stage'), insp = $('#inspector');
  if (insp && insp.parentNode === stage) stage.insertBefore(el, insp); else stage.appendChild(el);
  return el;
}
function placeHandles() {
  if (!editable || !S.sel || S.view === '2d' || !parts.has(S.sel)) {
    const layer = document.getElementById('edithandles'); if (layer) layer.style.visibility = 'hidden'; return;
  }
  const layer = ensureEditLayer(); layer.style.visibility = 'visible';
  const pt = parts.get(S.sel); pose(); const m = partModel(pt), origin = M.xf(m, [0, 0, 0]), o = project(origin);
  for (let a = 0; a < 3; a++) {
    const raw = [m[a * 4], m[a * 4 + 1], m[a * 4 + 2]], len = Math.hypot(raw[0], raw[1], raw[2]) || 1;
    const dir = [raw[0] / len, raw[1] / len, raw[2] / len], unit = project(V.add(origin, dir));
    const px = Math.hypot(unit[0] - o[0], unit[1] - o[1]) || 1, tip = project(V.add(origin, V.sc(dir, 86 / px)));
    for (const node of layer.querySelectorAll(`[data-axis="${a}"]`)) {
      if (node.tagName.toLowerCase() === 'circle') { node.setAttribute('cx', tip[0]); node.setAttribute('cy', tip[1]); }
      else { node.setAttribute('x1', o[0]); node.setAttribute('y1', o[1]); node.setAttribute('x2', tip[0]); node.setAttribute('y2', tip[1]); }
    }
  }
  syncEditNumbers();
}

/* ---------------- init ---------------- */
$('#t1').textContent = SPEC.meta.title; $('#t2').textContent = SPEC.meta.subtitle || 'DiagramEngine 3D';
canvas.dataset.renderer = SOFT ? 'software' : 'webgl2';
if (!CMAP_OK) announce('2D views unavailable: counterpart_map does not resolve');
buildTree(); resize(); S.cam = homeCam(); HIST.stack = [snap()]; HIST.idx = 0; refreshUI(); render();
requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });

/* ---------------- test / automation surface ---------------- */
window.DE3D = {
  get firstFrameMs() { return firstFrameMs; }, tris: TRIS, parts: [...parts.keys()], spec: () => JSON.parse(JSON.stringify(SPEC)),
  state: () => JSON.parse(JSON.stringify({ ...S, histIdx: HIST.idx, histLen: HIST.stack.length })),
  centroid: id => centroidScreen(id), project: p => project(p).slice(0, 2), pick: (x, y) => { const t = performance.now(); const p = pickAt(x, y); return { id: p ? p.id : null, ms: performance.now() - t }; },
  renderer: SOFT ? 'software' : 'webgl2',
  colorAt(x, y) {
    render();
    if (SOFT) {
      const fx = Math.min(canvas.width - 1, Math.max(0, Math.floor(x * canvas.width / Math.max(W, 1))));
      const fy = Math.min(canvas.height - 1, Math.max(0, Math.floor(y * canvas.height / Math.max(H, 1))));
      const o = (fy * canvas.width + fx) * 4;
      return [softColor[o], softColor[o + 1], softColor[o + 2], softColor[o + 3]];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(Math.floor(x * DPR), Math.floor(canvas.height - y * DPR - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [px[0], px[1], px[2], px[3]];
  },
  chooser: () => chooserFor ? { part: chooserFor, options: [...chooserEl.querySelectorAll('.opt b')].map(b => b.textContent), kinds: drillTargets(chooserFor).map(t => t.kind) } : null,
  highlighted2D: () => [...sheet.querySelectorAll('[data-node].hi')].map(n => n.dataset.node).sort(),
  counterparts: (id, v) => counterparts(id, v), partsFor, drillTargets: id => drillTargets(id).map(t => t.kind),
  back, forward, setPlaying(v) { S.playing = v; updateTransport(); }, setTheta(t) { S.theta = t; dirty = true; updateTransport(); },
  setTheme, xf: (id, p) => { pose(); return M.xf(partModel(parts.get(id)), p); }, busy: () => tweens.length > 0 || navBusy, worldBox: id => partBox(parts.get(id)),
  slider: (jid, th) => sliderEval(JBY.get(jid), th), fourBar: (jid, th) => fourBarEval(JBY.get(jid), th), joints: () => JOINTS.map(j => ({ id: j.id, type: j.type })),
  firing: () => K && K.firing ? K.firing.order.map(c => { const j = JOINTS.find(x => x.cylinder === c), cr = JBY.get(j.crank); return { c, slot: FIRE[c], tdc: ((((j.axis_deg - j.pin_phase_deg) * dsg(cr) - (cr.phase_deg || 0)) / (cr.ratio ?? 1)) % 360 + 360) % 360 }; }) : [],
  frameTimes: () => ftimes.slice(), renderOnce: () => { const t = performance.now(); render(); if (!SOFT) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; },
  applyState(s) { if (!s || typeof s !== 'object') return; if (s.cam) S.cam = Object.assign(S.cam, s.cam); if ('sel' in s) S.sel = s.sel; if ('theta' in s) S.theta = s.theta; if ('playing' in s) S.playing = !!s.playing; if ('rpm' in s) S.rpm = s.rpm; if ('rate' in s) S.rate = s.rate; if (s.theme) setTheme(s.theme); dirty = true; updateTransport(); refreshUI(); },
  setEditable(on) { applyEditable(!!on); }, editTool(name) { return chooseEditTool(name); },
  nudge(axis, amount) { return nudgePart(axis, amount); }, setPart, undoEdit, redoEdit,
  editState: () => ({ editable, tool: editMode, undo: EDIT_UNDO.length, redo: EDIT_REDO.length })
};
}
const __specEl = document.getElementById('de-scene3d-spec');
const __specRaw = __specEl && __specEl.textContent.trim();
if (__specRaw && __specRaw !== 'null') __scene3dStart(JSON.parse(__specRaw));
else window.__SCENE3D_START = __scene3dStart;
})();
