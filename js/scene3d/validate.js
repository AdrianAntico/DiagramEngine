// DiagramEngine scene3d validator: JSON Schema (2020-12 subset, zero deps) + semantic rules.
// Every finding: { severity, path (JSON Pointer), code, message, fix }.
import { SCHEMA } from './schema-data.js';
const esc = s => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
const J = (...seg) => '/' + seg.map(esc).join('/');
function lev(a, b) { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export function nearest(x, cands, max = 3) { let best = null, bd = 1e9; for (const c of cands) { const d = lev(String(x).toLowerCase(), String(c).toLowerCase()); if (d < bd) { bd = d; best = c; } } return bd <= Math.max(max, Math.floor(String(x).length / 3)) ? best : null; }
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const resolve = s => s && s.$ref ? resolve(s.$ref.split('/').slice(1).reduce((o, k) => o[k], SCHEMA)) : s;

/* ---------- schema pass ---------- */
function vSchema(s, v, path, out) { s = resolve(s); if (!s || s === true) return;
  const push = (code, message, fix) => out.push({ severity: 'error', path, code, message, fix });
  if (s.const !== undefined && v !== s.const) return push('SCHEMA_CONST', `must be ${JSON.stringify(s.const)}, got ${JSON.stringify(v)}`, `set ${path || '/'} to ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.includes(v)) { const n = nearest(v, s.enum.map(String)); return push('SCHEMA_ENUM', `${JSON.stringify(v)} is not one of ${s.enum.map(e => JSON.stringify(e)).join(', ')}`, `use ${n ? JSON.stringify(s.enum.find(e => String(e) === n)) : 'one of the allowed values'}`); }
  if (s.anyOf) { const ok = s.anyOf.some(b => { const t = []; vSchema(b, v, path, t); return !t.length; }); if (!ok) push('SCHEMA_VARIANT', `value matches none of the allowed forms${s.description ? ' (' + s.description + ')' : ''}`, 'see the schema description for allowed forms'); return; }
  if (s.oneOf) { const br = s.oneOf.map(resolve); const key = ['type', 'kind'].find(k => br.every(b => b.properties && b.properties[k] && b.properties[k].const !== undefined));
    if (key && v && typeof v === 'object' && !Array.isArray(v)) { const allowed = br.map(b => b.properties[key].const), hit = br.find(b => b.properties[key].const === v[key]);
      if (!hit) { const n = nearest(v[key], allowed); return out.push({ severity: 'error', path: path + '/' + key, code: 'SCHEMA_VARIANT', message: `${key} ${JSON.stringify(v[key])} is not one of ${allowed.map(a => JSON.stringify(a)).join(', ')}`, fix: n ? `set ${key} to "${n}"` : `set ${key} to one of ${allowed.join(', ')}` }); }
      return vSchema(hit, v, path, out); }
    const ok = br.filter(b => { const t = []; vSchema(b, v, path, t); return !t.length; }); if (ok.length !== 1) push('SCHEMA_VARIANT', 'value matches none of the allowed forms', 'see schema'); return; }
  if (s.type) { const ts = [].concat(s.type), t = typeOf(v); if (!ts.includes(t) && !(t === 'integer' && ts.includes('number'))) return push('SCHEMA_TYPE', `expected ${ts.join(' or ')}, got ${t}`, `make ${path || '/'} a ${ts.join(' or ')}`); }
  if (typeof v === 'number') { if (s.minimum !== undefined && v < s.minimum) push('SCHEMA_RANGE', `${v} < minimum ${s.minimum}`, `use a value ≥ ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) push('SCHEMA_RANGE', `${v} > maximum ${s.maximum}`, `use a value ≤ ${s.maximum}`);
    if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) push('SCHEMA_RANGE', `${v} must be > ${s.exclusiveMinimum}`, `use a value > ${s.exclusiveMinimum}`);
    if (!Number.isFinite(v)) push('SCHEMA_RANGE', 'number must be finite', 'use a finite number'); }
  if (typeof v === 'string' && s.pattern && !new RegExp(s.pattern).test(v)) push('SCHEMA_PATTERN', `${JSON.stringify(v)} does not match ${s.pattern}`, s.pattern.includes('A-Za-z][A-Za-z0-9_') ? 'ids start with a letter and use only letters, digits, _ and -' : 'fix the format');
  if (Array.isArray(v)) { if (s.minItems !== undefined && v.length < s.minItems) push('SCHEMA_LENGTH', `needs at least ${s.minItems} item(s), has ${v.length}`, `add ${s.minItems - v.length} item(s)`);
    if (s.maxItems !== undefined && v.length > s.maxItems) push('SCHEMA_LENGTH', `allows at most ${s.maxItems} item(s), has ${v.length}`, `remove ${v.length - s.maxItems} item(s)`);
    if (s.items) v.forEach((x, i) => vSchema(s.items, x, path + '/' + i, out)); }
  if (v && typeof v === 'object' && !Array.isArray(v)) { const props = s.properties || {};
    for (const r of s.required || []) if (!(r in v)) push('SCHEMA_REQUIRED', `missing required field "${r}"`, `add "${r}"${props[r] && resolve(props[r]).description ? ' (' + resolve(props[r]).description + ')' : ''}`);
    if (s.minProperties !== undefined && Object.keys(v).length < s.minProperties) push('SCHEMA_LENGTH', `needs at least ${s.minProperties} entr${s.minProperties > 1 ? 'ies' : 'y'}`, 'add entries');
    for (const [k, x] of Object.entries(v)) { const p = path + '/' + esc(k);
      if (s.propertyNames) vSchema(s.propertyNames, k, p, out);
      if (props[k]) vSchema(props[k], x, p, out);
      else if (s.additionalProperties === false) { const n = nearest(k, Object.keys(props)); out.push({ severity: 'error', path: p, code: 'SCHEMA_UNKNOWN_FIELD', message: `unknown field "${k}"`, fix: n ? `rename "${k}" to "${n}"` : `remove "${k}" (allowed: ${Object.keys(props).join(', ')})` }); }
      else if (s.additionalProperties && typeof s.additionalProperties === 'object') vSchema(s.additionalProperties, x, p, out); } } }

/* ---------- geometry helpers ---------- */
const area2 = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function selfIntersects(P) { const n = P.length, X = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (X(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return [i, j]; } return null; }
export const UNIT_M = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 };
// crank angle at theta: ratio*theta + phase_deg; pin direction psi = pin_phase_deg + dirSign*crankAngle; TDC when psi == axis_deg
export function sliderTDC(j, dirSign, crankPhase = 0, ratio = 1) { const v = ((j.axis_deg - j.pin_phase_deg) * dirSign - crankPhase) / ratio, m = 360 / Math.abs(ratio); return ((v % m) + m) % m; }

/* ---------- semantic pass ---------- */
function semantic(S, out) {
  const E = (path, code, message, fix) => out.push({ severity: 'error', path, code, message, fix });
  const Wn = (path, code, message, fix) => out.push({ severity: 'warning', path, code, message, fix });
  const arr = x => Array.isArray(x) ? x : [];
  const asm = arr(S.assemblies), parts = arr(S.parts), mats = S.materials && typeof S.materials === 'object' ? S.materials : {};
  const asmIds = new Map(), partIds = new Map();
  asm.forEach((a, i) => { if (!a || !a.id) return; if (asmIds.has(a.id)) E(J('assemblies', i, 'id'), 'E_DUP_ID', `assembly id "${a.id}" is used twice (also at /assemblies/${asmIds.get(a.id)})`, `rename one of them, e.g. "${a.id}_2"`); else asmIds.set(a.id, i); });
  parts.forEach((p, i) => { if (!p || !p.id) return; if (partIds.has(p.id)) E(J('parts', i, 'id'), 'E_DUP_ID', `part id "${p.id}" is used twice (also at /parts/${partIds.get(p.id)})`, `rename one of them, e.g. "${p.id}_2"`);
    else if (asmIds.has(p.id)) E(J('parts', i, 'id'), 'E_DUP_ID', `part id "${p.id}" collides with an assembly id`, `rename the part, e.g. "${p.id}_part"`); else partIds.set(p.id, i); });
  const roots = asm.filter(a => a && a.parent === null); if (roots.length !== 1) E('/assemblies', 'E_ROOT', `need exactly one root assembly (parent null), found ${roots.length}`, roots.length ? `give all but "${roots[0].id}" a parent` : 'set parent: null on the top assembly');
  asm.forEach((a, i) => { if (!a || a.parent == null) return; if (!asmIds.has(a.parent)) { const n = nearest(a.parent, [...asmIds.keys()]); E(J('assemblies', i, 'parent'), 'E_PARENT_REF', `assembly "${a.id}" has unknown parent "${a.parent}"`, n ? `set parent to "${n}"` : `use one of: ${[...asmIds.keys()].join(', ')}`); }
    const seen = new Set([a.id]); let cur = a.parent; while (cur != null && asmIds.has(cur)) { if (seen.has(cur)) { E(J('assemblies', i, 'parent'), 'E_CYCLE', `assembly "${a.id}" is part of a parent cycle`, 'break the cycle by pointing one parent up the tree'); break; } seen.add(cur); cur = asm[asmIds.get(cur)].parent; } });
  const matRef = (m, path) => { if (m !== undefined && !(m in mats)) { const n = nearest(m, Object.keys(mats)); E(path, 'E_MATERIAL_REF', `unknown material "${m}"`, n ? `use "${n}"` : `add materials.${m} = {"color": "#888888"} or use one of: ${Object.keys(mats).join(', ')}`); } };
  // bounds estimate for unit sanity
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const grow = (pts, t) => { for (const p of pts) { const q = [0, 1, 2].map(k => p[k] * ((t && t.scale) ? t.scale[k] : 1) + ((t && t.translate) ? t.translate[k] : 0)); const r = Math.hypot(q[0], q[1], q[2]); if (Number.isFinite(r)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } } };
  parts.forEach((p, i) => { if (!p) return; const pp = J('parts', i);
    if (p.parent !== undefined && !asmIds.has(p.parent)) { const n = nearest(p.parent, [...asmIds.keys()]); E(pp + '/parent', 'E_PART_PARENT', `part "${p.id}" has unknown parent assembly "${p.parent}"`, n ? `set parent to "${n}"` : `use one of: ${[...asmIds.keys()].join(', ')}`); }
    matRef(p.material, pp + '/material');
    arr(p.geometry).forEach((g, k) => { if (!g) return; const gp = `${pp}/geometry/${k}`; matRef(g.material, gp + '/material'); const t = g.transform;
      const z = (a, b) => { if (typeof a === 'number' && typeof b === 'number' && !(b > a)) E(gp, 'E_GEOM_RANGE', `${g.type}: z1 (${b}) must be greater than z0 (${a})`, `swap them: "z0": ${b}, "z1": ${a}`); };
      if (g.type === 'box') { if (g.min && g.max && [0, 1, 2].some(k2 => !(g.max[k2] > g.min[k2]))) E(gp, 'E_GEOM_RANGE', 'box: every max component must exceed min', 'make max > min on each axis'); grow([g.min || [0, 0, 0], g.max || [0, 0, 0]], t); }
      if (g.type === 'cylinder') { z(g.z0, g.z1); grow([[g.radius, g.radius, g.z0], [-g.radius, -g.radius, g.z1]], t); }
      if (g.type === 'tube') { z(g.z0, g.z1); if (g.inner >= g.outer) E(gp, 'E_GEOM_RANGE', `tube: inner radius ${g.inner} must be < outer ${g.outer}`, `set inner < ${g.outer}`); grow([[g.outer, g.outer, g.z0], [-g.outer, -g.outer, g.z1]], t); }
      if (g.type === 'torus' && g.minor >= g.major) E(gp, 'E_GEOM_RANGE', `torus: minor ${g.minor} must be < major ${g.major}`, `set minor < ${g.major}`);
      if (g.type === 'roundedBox' && g.size && g.radius > Math.min(g.size[0], g.size[1]) / 2) E(gp, 'E_GEOM_RANGE', `roundedBox: radius ${g.radius} exceeds half the smaller side (${Math.min(g.size[0], g.size[1]) / 2})`, `set radius ≤ ${Math.min(g.size[0], g.size[1]) / 2}`);
      if (g.type === 'extrude' && Array.isArray(g.profile)) { z(g.z0, g.z1); if (Math.abs(area2(g.profile)) < 1e-9) E(gp + '/profile', 'E_GEOM_PROFILE', 'extrude: profile has zero area', 'use at least 3 non-collinear points'); const si = selfIntersects(g.profile); if (si) E(gp + '/profile', 'E_GEOM_PROFILE', `extrude: profile self-intersects (edges ${si[0]} and ${si[1]})`, 'reorder the points so edges do not cross'); grow(g.profile.map(q => [q[0], q[1], g.z0]).concat(g.profile.map(q => [q[0], q[1], g.z1])), t); }
      if (g.type === 'hullExtrude') { z(g.z0, g.z1); grow(arr(g.circles).flatMap(c => [[c[0] + c[2], c[1] + c[2], g.z0], [c[0] - c[2], c[1] - c[2], g.z1]]), t); }
      if (g.type === 'lathe' && arr(g.profile).some(q => q[0] < 0)) E(gp + '/profile', 'E_GEOM_PROFILE', 'lathe: radius (first coordinate) must be ≥ 0', 'use [r, z] with r ≥ 0');
      if (g.type === 'crankThrow') { if (g.counterweight_radius <= g.web_radius) Wn(gp, 'W_GEOM_COUNTERWEIGHT', 'crankThrow: counterweight radius ≤ web radius, so no counterweight is visible', 'set counterweight_radius > web_radius'); grow([[g.throw + g.web_radius, g.throw + g.web_radius, g.z - g.pin_length], [-g.counterweight_radius, -g.counterweight_radius, g.z + g.pin_length]], t); }
      if (g.type === 'mesh') {
        const geo = g.geometry;
        if (geo) {
          const pos = geo.positions, ind = geo.indices, nrm = geo.normals;
          if (!Array.isArray(pos) || pos.length < 9 || pos.length % 3) E(gp + '/geometry/positions', 'E_MESH_GEOMETRY', 'mesh positions must be a flat XYZ list', 'store at least one triangle as x,y,z values');
          else {
            const count = pos.length / 3;
            if (!Array.isArray(ind) || ind.length < 3 || ind.length % 3) E(gp + '/geometry/indices', 'E_MESH_INDEX', 'mesh indices must be a triangle list', 'store three indices per triangle');
            else if (ind.some(ix => !Number.isInteger(ix) || ix < 0 || ix >= count)) E(gp + '/geometry/indices', 'E_MESH_INDEX', `mesh index is outside 0..${count - 1}`, 'use one index per corner of the stored positions');
            if (nrm != null && (!Array.isArray(nrm) || nrm.length !== pos.length)) E(gp + '/geometry/normals', 'E_MESH_GEOMETRY', 'mesh normals must be one XYZ vector per position', 'omit normals or match the position list');
            const pts = [];
            for (let n = 0; n + 2 < pos.length; n += 3) pts.push([pos[n], pos[n + 1], pos[n + 2]]);
            grow(pts, t);
            const b = g.bounds;
            if (b && b.min && b.max && pts.some(p => [0, 1, 2].some(k => p[k] < b.min[k] - 1e-6 || p[k] > b.max[k] + 1e-6))) Wn(gp + '/bounds', 'W_MESH_BOUNDS', 'mesh positions extend outside bounds', 'set bounds to the positions, or import the mesh again');
          }
        } else { Wn(gp, 'W_MESH_PLACEHOLDER', `mesh "${g.src}" is not imported; a reserved volume of its bounds is drawn in the part material`, 'import the file with ImportScene3DMesh, or replace the mesh with primitives'); grow([g.bounds && g.bounds.min || [0, 0, 0], g.bounds && g.bounds.max || [0, 0, 0]], t); }
      } }); });
  const U = S.meta && UNIT_M[S.meta.units]; const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (U && Number.isFinite(ext)) { const m = ext * U; if (m > 100) Wn('/meta/units', 'W_UNITS', `scene spans ${ext.toFixed(0)} ${S.meta.units} = ${m.toFixed(0)} m; unusually large`, `check meta.units (values look like ${Object.entries(UNIT_M).filter(([, f]) => ext * f >= 0.01 && ext * f <= 20).map(([k]) => k).join(' or ') || 'a smaller unit'})`);
    if (m < 0.001) Wn('/meta/units', 'W_UNITS', `scene spans ${ext.toPrecision(3)} ${S.meta.units} = ${(m * 1000).toPrecision(3)} mm; unusually small`, 'check meta.units'); }
  // kinematics
  const K = S.kinematics || null, joints = arr(K && K.joints), jointIds = new Map(), driven = new Map();
  const partRef = (pid, path, role) => { if (pid === undefined) return; if (!partIds.has(pid)) { const n = nearest(pid, [...partIds.keys()]); E(path, 'E_JOINT_PART', `${role} part "${pid}" does not exist`, n ? `use "${n}"` : 'reference an existing part id'); return; }
    if (driven.has(pid)) E(path, 'E_PART_MULTI_JOINT', `part "${pid}" is already driven by joint "${driven.get(pid)}"`, 'each part may be driven by one joint; split it into two parts'); };
  joints.forEach((j, i) => { if (!j) return; const jp = J('kinematics', 'joints', i); if (j.id && jointIds.has(j.id)) E(jp + '/id', 'E_DUP_JOINT', `joint id "${j.id}" is used twice`, `rename to "${j.id}_2"`); jointIds.set(j.id, j);
    if (j.type === 'revolute') arr(j.parts).forEach((p, k) => { partRef(p, `${jp}/parts/${k}`, 'revolute'); driven.set(p, j.id); });
    if (j.type === 'sliderCrank') { for (const r of ['rod', 'piston']) { partRef(j[r], `${jp}/${r}`, r); driven.set(j[r], j.id); }
      if (j.rod_length <= j.throw) E(jp + '/rod_length', 'E_SLIDER_GEOMETRY', `rod_length ${j.rod_length} must exceed throw ${j.throw} or the mechanism locks`, `set rod_length > ${j.throw} (typical: 3 to 4 × throw = ${(j.throw * 3.4).toFixed(1)})`); }
    if (j.type === 'fourBar') { for (const r of ['crank', 'coupler', 'rocker']) { partRef(j[r], `${jp}/${r}`, r); driven.set(j[r], j.id); }
      if (Array.isArray(j.ground) && j.ground.length === 2) { const g = Math.hypot(j.ground[1][0] - j.ground[0][0], j.ground[1][1] - j.ground[0][1]), L = [j.crank_length, j.coupler_length, j.rocker_length, g], s = Math.min(...L), l = Math.max(...L), pq = L.reduce((a, b) => a + b) - s - l;
        if (!(s + l <= pq + 1e-9) || s !== j.crank_length) E(jp, 'E_FOURBAR_GRASHOF', `crank cannot turn fully: links crank ${j.crank_length}, coupler ${j.coupler_length}, rocker ${j.rocker_length}, ground ${g.toFixed(3)} (Grashof needs shortest + longest ≤ sum of the other two, with the crank shortest)`, `shorten crank_length below ${Math.min(j.coupler_length, j.rocker_length, g).toFixed(1)} and keep crank + longest ≤ sum of the other two`); } } });
  joints.forEach((j, i) => { if (j && j.type === 'sliderCrank') { const c = jointIds.get(j.crank); if (!c || c.type !== 'revolute') { const n = nearest(j.crank, [...jointIds.values()].filter(x => x.type === 'revolute').map(x => x.id)); E(J('kinematics', 'joints', i, 'crank'), 'E_JOINT_REF', `sliderCrank "${j.id}" needs a revolute crank joint, "${j.crank}" ${c ? 'is a ' + c.type : 'does not exist'}`, n ? `set crank to "${n}"` : 'add a revolute joint for the crankshaft and reference it'); } } });
  if (K && K.firing) { const F = K.firing, fp = '/kinematics/firing', cyl = joints.filter(j => j && j.type === 'sliderCrank' && j.cylinder != null), nums = cyl.map(j => j.cylinder);
    if (K.cycle_deg !== 720) E('/kinematics/cycle_deg', 'E_FIRING_CYCLE', 'a firing order needs a four-stroke cycle', 'set kinematics.cycle_deg to 720');
    const dupC = nums.filter((n, i) => nums.indexOf(n) !== i); if (dupC.length) E('/kinematics/joints', 'E_CYLINDER_DUP', `cylinder number(s) ${[...new Set(dupC)].join(', ')} used by more than one sliderCrank`, 'give every sliderCrank a unique cylinder number');
    const order = arr(F.order); if (order.length !== cyl.length) E(fp + '/order', 'E_FIRING_COUNT', `firing order lists ${order.length} cylinders but ${cyl.length} sliderCrank joints declare a cylinder number`, `list each of ${[...nums].sort((a, b) => a - b).join(', ')} exactly once`);
    const miss = nums.filter(n => !order.includes(n)), extra = order.filter(n => !nums.includes(n)), rep = order.filter((n, i) => order.indexOf(n) !== i);
    if (miss.length || extra.length || rep.length) E(fp + '/order', 'E_FIRING_PERM', `firing order is not a permutation of the cylinders${miss.length ? '; missing ' + miss.join(', ') : ''}${extra.length ? '; unknown ' + extra.join(', ') : ''}${rep.length ? '; repeated ' + [...new Set(rep)].join(', ') : ''}`, `use each of ${[...nums].sort((a, b) => a - b).join(', ')} exactly once`);
    else if (K.cycle_deg === 720 && order.length) { const slot = 720 / order.length;
      const tdc = j => { const c = jointIds.get(j.crank) || {}; return sliderTDC(j, c.direction === 'ccw' ? -1 : 1, c.phase_deg || 0, c.ratio ?? 1); };
      const fitsSlot = (j, k) => Math.abs(((tdc(j) - (k * slot) % 360) % 360 + 540) % 360 - 180) <= 0.01;
      const swapWith = k => { const jk = cyl.find(x => x.cylinder === order[k]); for (let m = 0; m < order.length; m++) { if (m === k) continue; const jm = cyl.find(x => x.cylinder === order[m]); if (jk && jm && !fitsSlot(jk, k) && !fitsSlot(jm, m) && fitsSlot(jk, m) && fitsSlot(jm, k)) return m; } return -1; };
      order.forEach((n, k) => { const j = cyl.find(x => x.cylinder === n), want = (k * slot) % 360, got = tdc(j); const d = Math.abs(((got - want) % 360 + 540) % 360 - 180);
        if (d > 0.01) { const same = cyl.filter(x => Math.abs(((tdc(x) - want) % 360 + 540) % 360 - 180) <= 0.01).map(x => x.cylinder);
          const ji = joints.indexOf(j), cj = jointIds.get(j.crank) || {}, sgn = cj.direction === 'ccw' ? -1 : 1, needPhase = ((j.axis_deg - sgn * (want * (cj.ratio ?? 1) + (cj.phase_deg || 0))) % 360 + 360) % 360;
          const sw = swapWith(k); E(J('kinematics', 'firing', 'order', k), 'E_FIRING_PHASE', `cylinder ${n} sits in firing slot ${k + 1} (TDC expected at ${want}° mod 360) but its crank geometry reaches TDC at ${got.toFixed(2)}°`, `${sw >= 0 ? `swap /kinematics/firing/order/${k} and /kinematics/firing/order/${sw} (cylinders ${n} and ${order[sw]}): both slots then match; otherwise ` : ''}${same.length ? `put a cylinder that reaches TDC at ${want}° in this slot (candidates: ${same.join(', ')}), or ` : ''}set /kinematics/joints/${ji}/pin_phase_deg to ${needPhase.toFixed(2)} (and move that crankpin in the crank part's geometry to match)`); } }); } }
  // cameras
  const cams = S.cameras && typeof S.cameras === 'object' ? S.cameras : {};
  for (const [cid, c] of Object.entries(cams)) { if (c && c.fit && typeof c.fit === 'object') { if (c.fit.assembly && !asmIds.has(c.fit.assembly)) E(J('cameras', cid, 'fit', 'assembly'), 'E_CAMERA_FIT', `camera "${cid}" fits unknown assembly "${c.fit.assembly}"`, `use one of: ${[...asmIds.keys()].join(', ')}`);
    arr(c.fit.parts).forEach((p, k) => { if (!partIds.has(p)) { const n = nearest(p, [...partIds.keys()]); E(J('cameras', cid, 'fit', 'parts', k), 'E_CAMERA_FIT', `camera "${cid}" fits unknown part "${p}"`, n ? `use "${n}"` : 'reference an existing part'); } }); } }
  const camRef = (c, path) => { if (c !== undefined && !(c in cams)) { const n = nearest(c, Object.keys(cams)); E(path, 'E_CAMERA_REF', `unknown camera "${c}"`, n ? `use "${n}"` : `add cameras.${c} or use one of: ${Object.keys(cams).join(', ')}`); } };
  // 2D views and nodes
  const views = new Map(), viewNodes = new Map();
  arr(S.views2d).forEach((v, i) => { if (!v) return; const vp = J('views2d', i); if (views.has(v.id)) E(vp + '/id', 'E_DUP_VIEW', `view id "${v.id}" is used twice`, `rename to "${v.id}_2"`); views.set(v.id, v); camRef(v.camera, vp + '/camera');
    const nodes = new Map(); const walk = (els, p) => arr(els).forEach((e, k) => { if (!e) return; const ep = `${p}/${k}`;
      if (e.node) { if (nodes.has(e.node)) E(ep + '/node', 'E_DUP_NODE', `node id "${e.node}" is used twice in view "${v.id}" (also ${nodes.get(e.node)})`, `rename to "${e.node}_2"`); else nodes.set(e.node, ep); }
      if (e.follow !== undefined && !partIds.has(e.follow)) { const n = nearest(e.follow, [...partIds.keys()]); E(ep + '/follow', 'E_FOLLOW_REF', `element follows unknown part "${e.follow}"`, n ? `set follow to "${n}"` : 'reference an existing part or remove follow'); }
      if (e.type === 'group') walk(e.children, ep + '/children'); });
    walk(v.elements, vp + '/elements'); viewNodes.set(v.id, nodes);
    arr(v.callouts).forEach((c, k) => arr(c && c.nodes).forEach((n, m) => { if (!nodes.has(n)) { const nn = nearest(n, [...nodes.keys()]); E(`${vp}/callouts/${k}/nodes/${m}`, 'E_CALLOUT_NODE', `callout references unknown node "${n}"`, nn ? `use "${nn}"` : 'reference a node id from this view'); } })); });
  // counterpart map
  const cm = S.counterpart_map, entries = arr(cm && cm.entries), tuples = new Set(), mapped = new Map();
  entries.forEach((e, i) => { if (!e) return; const ep = J('counterpart_map', 'entries', i);
    if (!partIds.has(e.part)) { const n = nearest(e.part, [...partIds.keys()]); E(ep + '/part', 'E_CMAP_PART', `counterpart entry refers to unknown 3D part "${e.part}"`, n ? `set part to "${n}"` : 'use an existing part id or delete this entry'); }
    if (!views.has(e.view)) { const n = nearest(e.view, [...views.keys()]); E(ep + '/view', 'E_CMAP_VIEW', `counterpart entry refers to unknown view "${e.view}"`, n ? `set view to "${n}"` : `use one of: ${[...views.keys()].join(', ') || '(no views2d defined)'}`); }
    else arr(e.nodes).forEach((n, k) => { const ns = viewNodes.get(e.view); if (!ns.has(n)) { const nn = nearest(n, [...ns.keys()]); E(`${ep}/nodes/${k}`, 'E_CMAP_NODE', `node "${n}" does not exist in view "${e.view}"`, nn ? `use "${nn}"` : `add an element with "node": "${n}" to views2d "${e.view}" or remove it from this entry`); }
      const key = JSON.stringify([e.part, e.view, n]); if (tuples.has(key)) E(`${ep}/nodes/${k}`, 'E_CMAP_DUP', `duplicate tuple (${e.part}, ${e.view}, ${n})`, 'delete the duplicate'); tuples.add(key);
      if (!mapped.has(e.view)) mapped.set(e.view, new Set()); mapped.get(e.view).add(n); }); });
  // drill-downs
  const asmParts = aid => { const kids = new Set([aid]); let grew = true; while (grew) { grew = false; for (const a of asm) if (a && kids.has(a.parent) && !kids.has(a.id)) { kids.add(a.id); grew = true; } } return parts.filter(p => p && kids.has(p.parent)); };
  parts.forEach((p, i) => arr(p && p.drill_down).forEach((d, k) => { if (!d) return; const dp = J('parts', i, 'drill_down', k);
    if (d.kind === 'section2d') { if (!views.has(d.view)) { const n = nearest(d.view, [...views.keys()]); E(dp + '/view', 'E_DRILL_VIEW', `part "${p.id}" drills into unknown view "${d.view}"`, n ? `set view to "${n}"` : `define views2d "${d.view}" or remove /parts/${i}/drill_down/${k}`); }
      else if (!entries.some(e => e && e.part === p.id && e.view === d.view)) { const free = [...viewNodes.get(d.view).keys()].filter(n => !(mapped.get(d.view) || new Set()).has(n));
        // only propose a node that plausibly depicts this part (shares a word with the part id); never guess blindly
        const toks = t => String(t).toLowerCase().split(/[_\-\s]+/).filter(w => w.length > 2 && !/^\d+$/.test(w)), pt = new Set(toks(p.id).concat(toks(p.label || '')));
        const plaus = free.filter(n => toks(n).some(w => pt.has(w)));
        const msg = `part ${p.id} has no counterpart in view ${d.view}, so its 2D option would be empty`;
        if (plaus.length) E(dp, 'E_DRILL_NO_COUNTERPART', msg, `add {"part": "${p.id}", "view": "${d.view}", "nodes": ${JSON.stringify(plaus.slice(0, 3))}} to /counterpart_map/entries (unmapped nodes in ${d.view} that look like ${p.id}: ${plaus.join(', ')}), or remove /parts/${i}/drill_down/${k}`);
        else E(dp, 'E_DRILL_NO_COUNTERPART', msg, `remove /parts/${i}/drill_down/${k} (no unmapped element in ${d.view} looks like ${p.id}, so it is probably not drawn there); if it is drawn, give that element a "node" id and add {"part": "${p.id}", "view": "${d.view}", "nodes": ["<that node id>"]} to /counterpart_map/entries`); } }
    if (d.kind === 'exploded') { if (!asmIds.has(d.assembly)) { const n = nearest(d.assembly, [...asmIds.keys()]); E(dp + '/assembly', 'E_DRILL_ASSEMBLY', `exploded view refers to unknown assembly "${d.assembly}"`, n ? `set assembly to "${n}"` : `use one of: ${[...asmIds.keys()].join(', ')}`); }
      else if (!asmParts(d.assembly).some(q => Array.isArray(q.explode))) E(dp, 'E_EXPLODE_EMPTY', `assembly "${d.assembly}" has no part with an "explode" vector, so the exploded view would not move anything`, `add "explode": [dx, dy, dz] to the parts of "${d.assembly}" that should move`); }
    if (d.kind === 'focus' || d.kind === 'exploded') camRef(d.camera, dp + '/camera'); })); }

export function validate(spec) { const out = []; vSchema(SCHEMA, spec, '', out); try { semantic(spec || {}, out); } catch (e) { out.push({ severity: 'error', path: '', code: 'E_INTERNAL', message: 'semantic check crashed: ' + e.message, fix: 'fix the schema errors above first' }); }
  const errors = out.filter(x => x.severity === 'error'), warnings = out.filter(x => x.severity === 'warning');
  return { ok: errors.length === 0, errors, warnings }; }
