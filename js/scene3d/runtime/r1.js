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
