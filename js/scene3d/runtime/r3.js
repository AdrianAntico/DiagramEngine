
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
      pt.pieces.push({ mesh: m, local: primLocal(g), mat: matName, glow: g.glow, reserve: 1 });
      pt.pieces.push({ mesh: edge, local: primLocal(g), mat: matName, glow: 0, reserve: 2 }); TRIS += m.tris + edge.tris; }
    else { pt.pieces.push({ mesh: m, local: primLocal(g), mat: matName, glow: g.glow, reserve: 0 }); TRIS += m.tris; } }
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
function resize() { const r = canvas.getBoundingClientRect(); DPR = Math.min(window.devicePixelRatio || 1, 2);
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
function render() {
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
function readId(x, y) { gl.bindFramebuffer(gl.FRAMEBUFFER, idFbo); gl.readPixels(Math.floor(x * DPR), Math.floor(canvas.height - y * DPR - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + px[1] * 256; }
let mouse = null, pendingHover = false;
function readHover() { if (!mouse || S.view === '2d' || drag) return; const id = readId(mouse[0], mouse[1]); if (id !== S.hov) { S.hov = id; dirty = true; } showTip(); }
function pickAt(x, y) { render(); const id = readId(x, y); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return id ? byPick[id] : null; }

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
  $('#stats').textContent = `WebGL2 · own renderer · ${TRIS.toLocaleString()} tris · ${DRAWS} draws` + (busy && med ? ` · ${(1000 / med).toFixed(0)} fps` : ''); }
