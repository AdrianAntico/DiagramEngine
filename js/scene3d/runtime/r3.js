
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
