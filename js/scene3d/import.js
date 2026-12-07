// First-party glTF 2.0 and tessellated STEP mesh import.
// glTF is Y-up and right-handed. Coordinates stay in file units. scale is explicit.
// STEP reads TRIANGULATED_SURFACE_SET, COMPLEX_TRIANGULATED_SURFACE_SET and TRIANGULATED_FACE.
// Exact B-rep, NURBS and CSG are named and not converted. No mesh compression codecs.

const MAX_MESH_BYTES = 32 * 1024 * 1024;

function fail(message) {
  throw new Error(message);
}

function snap(x) {
  if (!Number.isFinite(x)) fail('mesh coordinate is not finite');
  const rounded = Math.round(x);
  if (Math.abs(x - rounded) < 1e-9 * Math.max(1, Math.abs(x))) return 0 + rounded;
  return x;
}

function identity() {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function multiply(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}

function translation(t) {
  const m = identity();
  m[12] = t[0] || 0;
  m[13] = t[1] || 0;
  m[14] = t[2] || 0;
  return m;
}

function scaling(s) {
  const m = identity();
  m[0] = s[0];
  m[5] = s[1];
  m[10] = s[2];
  return m;
}

function rotation(q) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const m = identity();
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  m[0] = 1 - 2 * (yy + zz);
  m[1] = 2 * (xy + wz);
  m[2] = 2 * (xz - wy);
  m[4] = 2 * (xy - wz);
  m[5] = 1 - 2 * (xx + zz);
  m[6] = 2 * (yz + wx);
  m[8] = 2 * (xz + wy);
  m[9] = 2 * (yz - wx);
  m[10] = 1 - 2 * (xx + yy);
  return m;
}

function localMatrix(node) {
  if (node.matrix != null) {
    if (!Array.isArray(node.matrix) || node.matrix.length !== 16 || node.matrix.some(n => typeof n !== 'number' || !Number.isFinite(n))) {
      fail('glTF node matrix must be 16 finite numbers');
    }
    return Float64Array.from(node.matrix);
  }
  const t = node.translation || [0, 0, 0];
  const r = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  if (t.length !== 3 || r.length !== 4 || s.length !== 3) fail('glTF node TRS is malformed');
  return multiply(translation(t), multiply(rotation(r), scaling(s)));
}

function transformPoint(m, x, y, z) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

function inverseTranspose(m) {
  const a = m[0], b = m[4], c = m[8];
  const d = m[1], e = m[5], f = m[9];
  const g = m[2], h = m[6], i = m[10];
  const c00 = e * i - f * h, c01 = f * g - d * i, c02 = d * h - e * g;
  const c10 = c * h - b * i, c11 = a * i - c * g, c12 = b * g - a * h;
  const c20 = b * f - c * e, c21 = c * d - a * f, c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-20) return null;
  const s = 1 / det;
  return [c00 * s, c01 * s, c02 * s, c10 * s, c11 * s, c12 * s, c20 * s, c21 * s, c22 * s];
}

function transformNormal(it, x, y, z) {
  if (!it) return [0, 1, 0];
  const nx = it[0] * x + it[1] * y + it[2] * z;
  const ny = it[3] * x + it[4] * y + it[5] * z;
  const nz = it[6] * x + it[7] * y + it[8] * z;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-12) return [0, 1, 0];
  return [nx / len, ny / len, nz / len];
}

function smoothNormals(pos, idx) {
  const n = pos.length / 3;
  const acc = new Float64Array(pos.length);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
  }
  const out = [];
  for (let v = 0; v < n; v++) {
    const len = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]);
    if (len < 1e-12) out.push(0, 1, 0);
    else out.push(acc[v * 3] / len, acc[v * 3 + 1] / len, acc[v * 3 + 2] / len);
  }
  return out;
}

function keptTriangles(pos, idx) {
  const out = [];
  const n = pos.length / 3;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(c) || a < 0 || b < 0 || c < 0 || a >= n || b >= n || c >= n) {
      fail('mesh index is outside the position list');
    }
    if (a === b || b === c || c === a) continue;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12) continue;
    out.push(a, b, c);
  }
  return out;
}

function normalizeStored(nrm) {
  const out = [];
  for (let v = 0; v < nrm.length; v += 3) out.push(...transformNormal([1, 0, 0, 0, 1, 0, 0, 0, 1], nrm[v], nrm[v + 1], nrm[v + 2]));
  return out;
}

function appendPiece(dst, pos, idx, nrm) {
  const kept = keptTriangles(pos, idx);
  if (!kept.length) return;
  const normals = nrm ? normalizeStored(nrm) : smoothNormals(pos, kept);
  const base = dst.positions.length / 3;
  for (const v of pos) dst.positions.push(v);
  for (const v of normals) dst.normals.push(v);
  for (const id of kept) dst.indices.push(id + base);
}

function finish(dst, meta) {
  if (dst.indices.length < 3) {
    const extra = meta.unsupported.length ? ' (' + [...new Set(meta.unsupported)].sort().join('; ') + ')' : '';
    fail('mesh import produced no triangles' + extra);
  }
  const positions = dst.positions.map(v => snap(v * meta.scale));
  const normals = dst.normals.map(snap);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k += 3) for (let j = 0; j < 3; j++) {
    min[j] = Math.min(min[j], positions[k + j]);
    max[j] = Math.max(max[j], positions[k + j]);
  }
  return {
    mesh: {
      type: 'mesh',
      src: meta.src,
      format: meta.format,
      bounds: { min, max },
      geometry: { positions, indices: dst.indices, normals },
    },
    triangles: dst.indices.length / 3,
    unsupported: [...new Set(meta.unsupported)].sort(),
    source_unit: meta.source_unit,
    unit_basis: meta.unit_basis,
    scale: meta.scale,
  };
}

const COMPONENT = {
  5120: { size: 1, read: (dv, o) => dv.getInt8(o) },
  5121: { size: 1, read: (dv, o) => dv.getUint8(o) },
  5122: { size: 2, read: (dv, o) => dv.getInt16(o, true) },
  5123: { size: 2, read: (dv, o) => dv.getUint16(o, true) },
  5125: { size: 4, read: (dv, o) => dv.getUint32(o, true) },
  5126: { size: 4, read: (dv, o) => dv.getFloat32(o, true) },
};
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function decodeDataUri(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0) fail('glTF data URI has no payload');
  const header = uri.slice(0, comma);
  const data = uri.slice(comma + 1);
  const bytes = header.includes(';base64') ? Buffer.from(data, 'base64') : Buffer.from(decodeURIComponent(data), 'utf8');
  if (bytes.length > MAX_MESH_BYTES) fail('mesh payload exceeds 32 MiB');
  return bytes;
}

function loadBuffers(gltf, bin, provided, budget) {
  const out = [];
  let extra = 0;
  for (const [index, buffer] of (gltf.buffers || []).entries()) {
    let data;
    let owned = true;
    if (typeof buffer.uri === 'string') {
      if (buffer.uri.startsWith('data:')) data = decodeDataUri(buffer.uri);
      else if (provided && Object.prototype.hasOwnProperty.call(provided, buffer.uri)) {
        data = provided[buffer.uri];
        owned = false;
      } else fail(`glTF buffer URI "${buffer.uri}" was not provided`);
    } else if (index === 0 && bin) {
      data = bin;
      owned = false;
    } else fail(`glTF buffer ${index} has no URI and no GLB BIN chunk`);
    if (buffer.byteLength != null && data.length < buffer.byteLength) fail(`glTF buffer ${index} is shorter than byteLength ${buffer.byteLength}`);
    if (owned) extra += data.length;
    if (budget + extra > MAX_MESH_BYTES) fail('mesh payload exceeds 32 MiB');
    out.push(data);
  }
  return out;
}

function readAccessor(gltf, buffers, index, shape) {
  const acc = gltf.accessors && gltf.accessors[index];
  if (!acc) fail(`glTF accessor ${index} is missing`);
  if (acc.sparse) fail(`sparse accessor ${index} is not expanded`);
  if (acc.bufferView == null) fail(`glTF accessor ${index} has no bufferView`);
  const view = gltf.bufferViews && gltf.bufferViews[acc.bufferView];
  if (!view) fail(`glTF bufferView ${acc.bufferView} is missing`);
  if (view.extensions && view.extensions.EXT_meshopt_compression) fail('EXT_meshopt_compression is not decoded');
  const comp = COMPONENT[acc.componentType];
  const width = COMPONENTS[acc.type];
  if (!comp || !width) fail(`glTF accessor ${index} has an unsupported component type`);
  if (shape && acc.type !== shape) fail(`glTF accessor ${index} is ${acc.type}, not ${shape}`);
  const buffer = buffers[view.buffer];
  if (!buffer) fail(`glTF buffer ${view.buffer} is missing`);
  const stride = view.byteStride || comp.size * width;
  const start = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const viewDv = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < width; c++) {
      const offset = start + i * stride + c * comp.size;
      if (offset < 0 || offset + comp.size > buffer.byteLength) fail(`glTF accessor ${index} reads past its buffer`);
      let value = comp.read(viewDv, offset);
      if (acc.normalized) {
        if (acc.componentType === 5120) value = Math.max(value / 127, -1);
        else if (acc.componentType === 5121) value = value / 255;
        else if (acc.componentType === 5122) value = Math.max(value / 32767, -1);
        else if (acc.componentType === 5123) value = value / 65535;
      }
      if (!Number.isFinite(value)) fail(`glTF accessor ${index} contains a non-finite value`);
      out.push(value);
    }
  }
  return out;
}

function expandStrip(idx) {
  const out = [];
  for (let i = 0; i + 2 < idx.length; i++) out.push(...(i % 2 === 0 ? [idx[i], idx[i + 1], idx[i + 2]] : [idx[i + 1], idx[i], idx[i + 2]]));
  return out;
}

function expandFan(idx) {
  const out = [];
  for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}

const LINE_MODES = { 0: 'POINTS', 1: 'LINES', 2: 'LINE_LOOP', 3: 'LINE_STRIP' };

function gltfJson(bytes, bin, buffers, meta, budget) {
  let gltf;
  try {
    gltf = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    fail('glTF JSON is not valid');
  }
  if (!gltf || typeof gltf !== 'object' || Array.isArray(gltf)) fail('glTF JSON is not an object');
  if (!gltf.asset || gltf.asset.version !== '2.0') fail(`glTF asset version ${JSON.stringify(gltf.asset && gltf.asset.version)} is not 2.0`);
  for (const name of gltf.extensionsRequired || []) meta.unsupported.push(`${name} is required and not implemented`);
  if (Array.isArray(gltf.skins) && gltf.skins.length) meta.unsupported.push('skins are not applied; bind-pose triangles are used');
  if (Array.isArray(gltf.animations) && gltf.animations.length) meta.unsupported.push('animations are not applied');
  if (Array.isArray(gltf.materials) && gltf.materials.length) meta.unsupported.push('materials');
  if (Array.isArray(gltf.textures) && gltf.textures.length) meta.unsupported.push('textures');
  if (Array.isArray(gltf.images) && gltf.images.length) meta.unsupported.push('images');
  if (Array.isArray(gltf.cameras) && gltf.cameras.length) meta.unsupported.push('cameras');
  for (const acc of gltf.accessors || []) if (acc && acc.sparse) meta.unsupported.push('sparse accessors are not expanded');
  const loaded = loadBuffers(gltf, bin, buffers, budget);
  const instances = [];
  const nodes = gltf.nodes || [];
  const scenes = gltf.scenes || [];
  if (!nodes.length && (gltf.meshes || []).length) instances.push({ mesh: 0, world: identity() });
  else {
    const roots = scenes.length ? ((scenes[gltf.scene ?? 0] || {}).nodes || []) : nodes.map((_, index) => index);
    if (scenes.length && !scenes[gltf.scene ?? 0]) fail('glTF scene index is missing');
    const walk = (index, parent) => {
      const node = nodes[index];
      if (!node) fail(`glTF node ${index} is missing`);
      const world = multiply(parent, localMatrix(node));
      if (node.mesh != null) instances.push({ mesh: node.mesh, world, skin: node.skin });
      for (const child of node.children || []) walk(child, world);
    };
    for (const root of roots) walk(root, identity());
  }
  const dst = { positions: [], indices: [], normals: [] };
  for (const instance of instances) {
    if (instance.skin != null) meta.unsupported.push('skins are not applied; bind-pose triangles are used');
    const mesh = (gltf.meshes || [])[instance.mesh];
    if (!mesh) fail(`glTF mesh ${instance.mesh} is missing`);
    const it = inverseTranspose(instance.world);
    for (const prim of mesh.primitives || []) {
      const draco = prim.extensions && prim.extensions.KHR_draco_mesh_compression;
      const position = prim.attributes && prim.attributes.POSITION;
      if (draco && position == null) fail('KHR_draco_mesh_compression has no raw POSITION');
      if (draco) meta.unsupported.push('KHR_draco_mesh_compression is not decoded; raw POSITION triangles are used');
      if (Array.isArray(prim.targets) && prim.targets.length) meta.unsupported.push('morph targets are not applied; the base primitive is used');
      const mode = prim.mode == null ? 4 : prim.mode;
      if (Object.prototype.hasOwnProperty.call(LINE_MODES, mode)) {
        meta.unsupported.push(`${LINE_MODES[mode]} primitives are not imported`);
        continue;
      }
      if (mode !== 4 && mode !== 5 && mode !== 6) {
        meta.unsupported.push(`primitive mode ${mode} is not imported`);
        continue;
      }
      if (position == null) fail('glTF primitive has no POSITION');
      const raw = readAccessor(gltf, loaded, position, 'VEC3');
      const sequential = Array.from({ length: raw.length / 3 }, (_, i) => i);
      let idx = prim.indices == null ? sequential : readAccessor(gltf, loaded, prim.indices, 'SCALAR').map(v => {
        if (!Number.isSafeInteger(v)) fail('glTF index is outside the safe integer range');
        return v;
      });
      if (mode === 5) idx = expandStrip(idx);
      if (mode === 6) idx = expandFan(idx);
      const pos = [];
      for (let v = 0; v < raw.length; v += 3) pos.push(...transformPoint(instance.world, raw[v], raw[v + 1], raw[v + 2]));
      let nrm = null;
      if (prim.attributes && prim.attributes.NORMAL != null) {
        const rawN = readAccessor(gltf, loaded, prim.attributes.NORMAL, 'VEC3');
        if (rawN.length !== raw.length) fail('glTF NORMAL count does not match POSITION');
        nrm = [];
        for (let v = 0; v < rawN.length; v += 3) nrm.push(...transformNormal(it, rawN[v], rawN[v + 1], rawN[v + 2]));
      }
      appendPiece(dst, pos, idx, nrm);
    }
  }
  return finish(dst, meta);
}

function parseGlb(bytes) {
  if (bytes.length < 20) fail('GLB header is truncated');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) fail('GLB magic is not glTF');
  if (view.getUint32(4, true) !== 2) fail(`GLB version ${view.getUint32(4, true)} is not 2`);
  if (view.getUint32(8, true) !== bytes.length) fail('GLB length does not match the file');
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > bytes.length) fail('GLB chunk extends past the file');
    const chunk = bytes.slice(offset, offset + length);
    offset += length;
    if (type === 0x4e4f534a) json = chunk;
    else if (type === 0x004e4942) bin = chunk;
  }
  if (!json) fail('GLB has no JSON chunk');
  return { json, bin };
}

let stepAt = 0;
let stepText = '';

function stepSkip() {
  const text = stepText;
  while (stepAt < text.length) {
    const c = text[stepAt];
    if (c === '/' && text[stepAt + 1] === '*') {
      stepAt += 2;
      while (stepAt < text.length && !(text[stepAt] === '*' && text[stepAt + 1] === '/')) stepAt++;
      stepAt += 2;
      continue;
    }
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') { stepAt++; continue; }
    break;
  }
}

function stepName() {
  stepSkip();
  if (!/[A-Za-z]/.test(stepText[stepAt] || '')) fail('expected a STEP name');
  const start = stepAt;
  stepAt++;
  while (/[A-Za-z0-9_]/.test(stepText[stepAt] || '')) stepAt++;
  return stepText.slice(start, stepAt).toUpperCase();
}

function stepString() {
  stepAt++;
  let out = '';
  while (stepAt < stepText.length) {
    if (stepText[stepAt] === "'") {
      if (stepText[stepAt + 1] === "'") { out += "'"; stepAt += 2; continue; }
      stepAt++;
      return out;
    }
    out += stepText[stepAt];
    stepAt++;
  }
  fail('unterminated STEP string');
}

function stepNumber() {
  const start = stepAt;
  if (stepText[stepAt] === '+' || stepText[stepAt] === '-') stepAt++;
  while (stepText[stepAt] >= '0' && stepText[stepAt] <= '9') stepAt++;
  if (stepText[stepAt] === '.') {
    stepAt++;
    while (stepText[stepAt] >= '0' && stepText[stepAt] <= '9') stepAt++;
  }
  if (stepText[stepAt] === 'E' || stepText[stepAt] === 'e') {
    stepAt++;
    if (stepText[stepAt] === '+' || stepText[stepAt] === '-') stepAt++;
    while (stepText[stepAt] >= '0' && stepText[stepAt] <= '9') stepAt++;
  }
  const value = Number(stepText.slice(start, stepAt));
  if (!Number.isFinite(value)) fail('invalid STEP number');
  return value;
}

function stepEnum() {
  stepAt++;
  const start = stepAt;
  while (stepAt < stepText.length && stepText[stepAt] !== '.') stepAt++;
  const name = stepText.slice(start, stepAt).toUpperCase();
  if (stepText[stepAt] !== '.') fail('unterminated STEP enumeration');
  stepAt++;
  if (name === 'T') return true;
  if (name === 'F') return false;
  return { enum: name };
}

function stepList() {
  stepSkip();
  if (stepText[stepAt] !== '(') fail('expected a STEP list');
  stepAt++;
  stepSkip();
  if (stepText[stepAt] === ')') { stepAt++; return []; }
  const items = [];
  for (;;) {
    items.push(stepValue());
    stepSkip();
    if (stepText[stepAt] === ',') { stepAt++; continue; }
    if (stepText[stepAt] === ')') { stepAt++; return items; }
    fail('expected , or ) in a STEP list');
  }
}

function stepValue() {
  stepSkip();
  const c = stepText[stepAt];
  if (c === '$') { stepAt++; return null; }
  if (c === '*') { stepAt++; return { derived: true }; }
  if (c === '#') {
    stepAt++;
    const start = stepAt;
    while (stepText[stepAt] >= '0' && stepText[stepAt] <= '9') stepAt++;
    return { ref: Number(stepText.slice(start, stepAt)) };
  }
  if (c === "'") return stepString();
  if (c === '(') return stepList();
  if (c === '.') return stepEnum();
  if (c === '+' || c === '-' || (c >= '0' && c <= '9')) return stepNumber();
  if (/[A-Za-z]/.test(c || '')) {
    const name = stepName();
    return { typed: name, value: stepList() };
  }
  fail('unexpected STEP token');
}

function stepEntity() {
  stepAt++;
  const start = stepAt;
  while (stepText[stepAt] >= '0' && stepText[stepAt] <= '9') stepAt++;
  const id = Number(stepText.slice(start, stepAt));
  stepSkip();
  if (stepText[stepAt] !== '=') fail(`expected = after #${id}`);
  stepAt++;
  stepSkip();
  const parts = [];
  if (stepText[stepAt] === '(') {
    stepAt++;
    for (;;) {
      stepSkip();
      if (stepText[stepAt] === ')') { stepAt++; break; }
      const name = stepName();
      parts.push({ name, args: stepList() });
    }
  } else {
    const name = stepName();
    parts.push({ name, args: stepList() });
  }
  stepSkip();
  if (stepText[stepAt] !== ';') fail(`expected ; after #${id}`);
  stepAt++;
  return { id, parts };
}

function parseStepEntities(text) {
  if (!text.includes('ISO-10303-21')) fail('STEP file has no ISO-10303-21 header');
  stepText = text;
  stepAt = 0;
  const entities = new Map();
  while (stepAt < stepText.length) {
    stepSkip();
    if (stepAt >= stepText.length) break;
    if (stepText[stepAt] === '#') {
      const entity = stepEntity();
      if (entities.has(entity.id)) fail(`duplicate STEP id #${entity.id}`);
      entities.set(entity.id, entity);
      continue;
    }
    if (stepText[stepAt] === "'") { stepString(); continue; }
    stepAt++;
  }
  return entities;
}

function partArgs(entity, name) {
  const part = entity.parts.find(item => item.name === name);
  return part ? part.args : null;
}

function pointList(value, where) {
  if (!Array.isArray(value)) fail(`${where} has no coordinate list`);
  return value.map((point, index) => {
    if (!Array.isArray(point) || point.length < 3 || point.slice(0, 3).some(item => typeof item !== 'number' || !Number.isFinite(item))) {
      fail(`${where} point ${index} is not XYZ`);
    }
    return [point[0], point[1], point[2]];
  });
}

function coordinatesOf(entities, value) {
  if (value && value.ref) {
    const entity = entities.get(value.ref);
    if (!entity) fail(`STEP coordinates #${value.ref} are missing`);
    const args = partArgs(entity, 'COORDINATES_LIST');
    if (!args) fail(`STEP entity #${value.ref} is not COORDINATES_LIST`);
    if (entity.parts.length === 1) {
      if (Array.isArray(args[1]) && Array.isArray(args[1][0])) return pointList(args[1], 'COORDINATES_LIST');
      if (Array.isArray(args[2])) return pointList(args[2], 'COORDINATES_LIST');
    } else if (Array.isArray(args[0]) && Array.isArray(args[0][0])) return pointList(args[0], 'COORDINATES_LIST');
    else if (typeof args[0] === 'number' && Array.isArray(args[1])) return pointList(args[1], 'COORDINATES_LIST');
    fail('COORDINATES_LIST has no position list');
  }
  if (Array.isArray(value)) return pointList(value, 'coordinates');
  fail('STEP coordinates are not a list or a reference');
}

function normalsOf(value) {
  if (value == null) return [];
  if (value && value.ref) fail(`STEP normal list reference #${value.ref} is not an inline list`);
  if (!Array.isArray(value) || !value.length) return [];
  return pointList(value, 'normals');
}

function integersOf(value, where) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail(`${where} is not a list`);
  return value.map(item => {
    if (typeof item !== 'number' || !Number.isInteger(item)) fail(`${where} entry is not an integer`);
    return item;
  });
}

function trianglesOf(value) {
  if (value == null) return null;
  if (!Array.isArray(value)) fail('triangles are not a list');
  return value.map(tri => {
    if (!Array.isArray(tri) || tri.length !== 3) fail('a STEP triangle is not three integers');
    return tri.map(item => {
      if (typeof item !== 'number' || !Number.isInteger(item) || item < 1) fail(`STEP triangle index ${item} is not a positive integer`);
      return item - 1;
    });
  }).flat();
}

function stripsOf(value, fan) {
  if (!Array.isArray(value) || !value.length) return [];
  const where = fan ? 'triangle fan' : 'triangle strip';
  if (!value.every(item => Array.isArray(item))) fail(`${where}s are not lists of index lists`);
  const out = [];
  for (const strip of value) {
    const ids = integersOf(strip, where).map(item => {
      if (item < 1) fail(`STEP index ${item} is not a positive integer`);
      return item - 1;
    });
    out.push(...(fan ? expandFan(ids) : expandStrip(ids)));
  }
  return out;
}

function normalField(points, normals, pnindex, pnmax) {
  const count = points.length;
  if (pnindex.length === count) {
    const out = [];
    for (const id of pnindex) {
      if (!Number.isInteger(id) || id < 1 || id > normals.length) fail(`normal index ${id} is outside 1..${normals.length}`);
      out.push(...normals[id - 1]);
    }
    return out;
  }
  if (!pnindex.length) {
    if (normals.length === count) return normals.flat();
    if (normals.length === 1) return points.flatMap(() => normals[0]);
    return null;
  }
  fail(`pnindex has ${pnindex.length} entries and the coordinates list has ${count} points; this importer uses one normal index per point`);
}

function addFace(dst, points, normals, pnindex, pnmax, indices) {
  if (!indices || indices.length < 3) return false;
  const pos = points.flat();
  const nrm = normalField(points, normals, pnindex, pnmax);
  const flat = nrm == null ? null : (Array.isArray(nrm[0]) ? nrm.flat() : nrm);
  appendPiece(dst, pos, indices, flat);
  return true;
}

const PREFIX_UNIT = new Map([['KILO', 'km'], ['DECI', 'dm'], ['CENTI', 'cm'], ['MILLI', 'mm'], ['MICRO', 'um']]);

function siLength(entity) {
  const si = entity.parts.find(part => part.name === 'SI_UNIT');
  if (!si || !si.args[1] || si.args[1].enum !== 'METRE') return null;
  const prefix = si.args[0] && si.args[0].enum;
  if (!prefix) return 'm';
  if (!PREFIX_UNIT.has(prefix)) fail(`SI length prefix .${prefix}. is not converted`);
  return PREFIX_UNIT.get(prefix);
}

function conversionLength(entities, entity) {
  const conv = entity.parts.find(part => part.name === 'CONVERSION_BASED_UNIT');
  if (!conv) return null;
  const label = String(conv.args[0] || '').toUpperCase();
  if (!conv.args[1] || !conv.args[1].ref) fail('CONVERSION_BASED_UNIT has no conversion factor');
  const factor = entities.get(conv.args[1].ref);
  if (!factor) fail(`conversion factor #${conv.args[1].ref} is missing`);
  const measure = factor.parts.find(part => part.name.includes('MEASURE_WITH_UNIT')) || factor.parts[0];
  const value = (measure.args || []).find(item => typeof item === 'number');
  if (label === 'INCH' && (Math.abs(value - 25.4) < 1e-6 || Math.abs(value - 0.0254) < 1e-9)) return 'in';
  if (label === 'INCH') fail(`CONVERSION_BASED_UNIT INCH factor ${value} is not 25.4 or 0.0254`);
  return null;
}

function lengthUnit(entities, ref) {
  const entity = entities.get(ref);
  if (!entity) fail(`unit #${ref} is missing`);
  return siLength(entity) || conversionLength(entities, entity);
}

function declaredUnit(entities) {
  const contexts = [];
  for (const entity of entities.values()) {
    const assigned = partArgs(entity, 'GLOBAL_UNIT_ASSIGNED_CONTEXT');
    if (!assigned) continue;
    const found = [];
    for (const unit of (Array.isArray(assigned[0]) ? assigned[0] : [])) {
      if (!unit || !unit.ref) continue;
      const got = lengthUnit(entities, unit.ref);
      if (typeof got === 'string') found.push(got);
    }
    if (found.length > 1) fail('geometric context declares more than one length unit');
    if (found.length === 1) contexts.push(found[0]);
  }
  if (contexts.length) {
    if (new Set(contexts).size !== 1) fail('geometric contexts declare different length units');
    return { source_unit: contexts[0], unit_basis: 'declared' };
  }
  const found = [];
  for (const entity of entities.values()) {
    if (!entity.parts.some(part => part.name === 'LENGTH_UNIT')) continue;
    const got = siLength(entity) || conversionLength(entities, entity);
    if (typeof got === 'string') found.push(got);
  }
  const unique = [...new Set(found)];
  if (unique.length > 1) fail('several length units and no geometric context');
  if (unique.length === 1) return { source_unit: unique[0], unit_basis: 'declared' };
  return { source_unit: null, unit_basis: 'undeclared' };
}

function entityNames(entities) {
  const names = new Set();
  for (const entity of entities.values()) for (const part of entity.parts) names.add(part.name);
  return names;
}

function refuseUntessellated(names) {
  for (const name of ['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP', 'ADVANCED_FACE', 'TESSELLATED_SOLID', 'TESSELLATED_SHELL']) {
    if (names.has(name)) fail(`STEP entity ${name} is not tessellated; this importer reads TRIANGULATED_SURFACE_SET, COMPLEX_TRIANGULATED_SURFACE_SET and TRIANGULATED_FACE`);
  }
  fail('STEP file has no triangulated faces');
}

function surfaceArgs(entity) {
  if (entity.parts.length === 1 && entity.parts[0].name === 'TRIANGULATED_SURFACE_SET') {
    const args = entity.parts[0].args;
    return { coordinates: args[1], pnmax: args[2], normals: args[3], pnindex: args[4], triangles: args[5] };
  }
  const base = partArgs(entity, 'TESSELLATED_SURFACE_SET');
  const tri = partArgs(entity, 'TRIANGULATED_SURFACE_SET');
  if (!base || !tri) return null;
  return { coordinates: base[0], pnmax: base[1], normals: base[2], pnindex: tri[0], triangles: tri[1] };
}

function complexArgs(entity) {
  if (entity.parts.length === 1 && entity.parts[0].name === 'COMPLEX_TRIANGULATED_SURFACE_SET') {
    const args = entity.parts[0].args;
    return { coordinates: args[1], pnmax: args[2], normals: args[3], pnindex: args[4], strips: args[5], fans: args[6] };
  }
  const base = partArgs(entity, 'TESSELLATED_SURFACE_SET');
  const tri = partArgs(entity, 'COMPLEX_TRIANGULATED_SURFACE_SET');
  if (!base || !tri) return null;
  return { coordinates: base[0], pnmax: base[1], normals: base[2], pnindex: tri[0], strips: tri[1], fans: tri[2] };
}

function faceArgs(entity) {
  if (entity.parts.length === 1 && entity.parts[0].name === 'TRIANGULATED_FACE') {
    const args = entity.parts[0].args;
    return { coordinates: args[1], pnmax: args[2], normals: args[3], pnindex: args[5], triangles: args[6] };
  }
  const base = partArgs(entity, 'TESSELLATED_SURFACE_SET');
  const tri = partArgs(entity, 'TRIANGULATED_FACE');
  if (!base || !tri) return null;
  return { coordinates: base[0], pnmax: base[1], normals: base[2], pnindex: tri[1], triangles: tri[2] };
}

function importStep(text, meta) {
  const entities = parseStepEntities(text);
  const names = entityNames(entities);
  const unit = declaredUnit(entities);
  meta.source_unit = unit.source_unit;
  meta.unit_basis = unit.unit_basis;
  if (names.has('MANIFOLD_SOLID_BREP') || names.has('BREP_WITH_VOIDS')) meta.unsupported.push('exact B-rep (MANIFOLD_SOLID_BREP) is not converted');
  if (names.has('B_SPLINE_SURFACE')) meta.unsupported.push('NURBS (B_SPLINE_SURFACE) is not converted');
  if (names.has('B_SPLINE_CURVE')) meta.unsupported.push('NURBS (B_SPLINE_CURVE) is not converted');
  if (names.has('BOOLEAN_RESULT')) meta.unsupported.push('CSG (BOOLEAN_RESULT) is not converted');
  if (names.has('CSG_SOLID')) meta.unsupported.push('CSG (CSG_SOLID) is not converted');
  if (names.has('AXIS2_PLACEMENT_3D')) meta.unsupported.push('STEP placement (AXIS2_PLACEMENT_3D) is not applied');
  const dst = { positions: [], indices: [], normals: [] };
  let sawTessellation = false;
  for (const entity of entities.values()) {
    const surface = surfaceArgs(entity);
    if (surface && entity.parts.some(part => part.name === 'TRIANGULATED_SURFACE_SET')) {
      sawTessellation = true;
      const triangles = trianglesOf(surface.triangles);
      if (!triangles || !triangles.length) fail('TRIANGULATED_SURFACE_SET has no triangle list');
      const points = coordinatesOf(entities, surface.coordinates);
      addFace(dst, points, normalsOf(surface.normals), integersOf(surface.pnindex, 'pnindex'), Number(surface.pnmax) || 0, triangles);
      continue;
    }
    const complex = complexArgs(entity);
    if (complex && entity.parts.some(part => part.name === 'COMPLEX_TRIANGULATED_SURFACE_SET')) {
      sawTessellation = true;
      const strips = Array.isArray(complex.strips) ? complex.strips : [];
      const fans = Array.isArray(complex.fans) ? complex.fans : [];
      if (!strips.length && !fans.length) fail('COMPLEX_TRIANGULATED_SURFACE_SET has no strips or fans');
      const points = coordinatesOf(entities, complex.coordinates);
      const indices = [...stripsOf(strips, false), ...stripsOf(fans, true)];
      addFace(dst, points, normalsOf(complex.normals), integersOf(complex.pnindex, 'pnindex'), Number(complex.pnmax) || 0, indices);
      continue;
    }
    const face = faceArgs(entity);
    if (face && entity.parts.some(part => part.name === 'TRIANGULATED_FACE')) {
      sawTessellation = true;
      const triangles = trianglesOf(face.triangles);
      if (!triangles || !triangles.length) fail('TRIANGULATED_FACE has no triangle list');
      const points = coordinatesOf(entities, face.coordinates);
      addFace(dst, points, normalsOf(face.normals), integersOf(face.pnindex, 'pnindex'), Number(face.pnmax) || 0, triangles);
    }
  }
  if (!sawTessellation) refuseUntessellated(names);
  return finish(dst, meta);
}

function asBytes(value, label) {
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'string') return Buffer.from(value, 'base64');
  fail(`${label} must be bytes`);
}

export function importScene3DMesh(request) {
  if (!request || (request.format !== 'gltf' && request.format !== 'glb' && request.format !== 'step')) {
    fail('importScene3DMesh requires format gltf, glb or step');
  }
  const scale = request.scale == null ? 1 : request.scale;
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale === 0) fail('scale must be a finite non-zero number');
  const bytes = asBytes(request.bytes, 'bytes');
  if (bytes.length > MAX_MESH_BYTES) fail('mesh payload exceeds 32 MiB');
  const buffers = {};
  let extra = 0;
  for (const [uri, value] of Object.entries(request.buffers || {})) {
    buffers[uri] = asBytes(value, `buffer ${uri}`);
    extra += buffers[uri].length;
  }
  if (bytes.length + extra > MAX_MESH_BYTES) fail('mesh payload exceeds 32 MiB');
  const meta = {
    src: typeof request.src === 'string' ? request.src : '',
    format: request.format,
    scale,
    unsupported: [],
    source_unit: request.format === 'step' ? null : 'm',
    unit_basis: request.format === 'step' ? 'undeclared' : 'gltf convention',
  };
  if (request.format === 'step') return importStep(new TextDecoder('utf-8', { fatal: false }).decode(bytes), meta);
  const budget = bytes.length + extra;
  if (request.format === 'glb') {
    const glb = parseGlb(bytes);
    return gltfJson(glb.json, glb.bin, buffers, meta, budget);
  }
  return gltfJson(bytes, null, buffers, meta, budget);
}
