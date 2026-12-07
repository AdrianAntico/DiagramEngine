// First-party glTF and STEP import. Parses real sample bytes and generated files.
// The kernel half uses the built inst/assets/kernel.mjs.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importScene3DMesh } from '../js/scene3d/import.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MESHES = path.join(ROOT, 'tests', 'fixtures', 'scene3d', 'meshes');
let failed = 0;

function check(name, pass, detail = '') {
  if (!pass) failed += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

function throws(name, fn, fragment) {
  try {
    fn();
    check(name, false, 'no error');
  } catch (error) {
    const message = String(error && error.message || error);
    check(name, message.includes(fragment), message);
  }
}

function near(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function load(name, format, extra = {}) {
  return importScene3DMesh({
    format,
    bytes: readFileSync(path.join(MESHES, name)),
    src: `tests/fixtures/scene3d/meshes/${name}`,
    scale: 1,
    ...extra,
  });
}

function textImport(text, format = 'step') {
  return importScene3DMesh({ format, bytes: Buffer.from(text), src: 'generated.' + format, scale: 1 });
}

function step(body) {
  return `ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${body}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

const UNIT = "#1=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));\n#2=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#1))REPRESENTATION_CONTEXT('','3D'));";
const TRI = "#4=COORDINATES_LIST('',3,((0.,0.,0.),(1.,0.,0.),(0.,1.,0.)));";

function pad(buffer, byte) {
  const extra = (4 - (buffer.length % 4)) % 4;
  return extra ? Buffer.concat([buffer, Buffer.alloc(extra, byte)]) : buffer;
}

function glb(gltf, bin) {
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20);
  const body = pad(bin, 0);
  const length = 12 + 8 + json.length + 8 + body.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(length, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(json.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(body.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, json, binHeader, body]);
}

function triangleGlb(matrix) {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    materials: [{ name: 'paint' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4, material: 0 }] }],
    nodes: [{ mesh: 0, matrix }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  return glb(gltf, bin);
}

function modePrimitive(mode, count) {
  const pts = [];
  for (let i = 0; i < count; i++) pts.push(i, i % 2, 0);
  const pos = new Float32Array(pts);
  const idx = new Uint16Array(Array.from({ length: count }, (_, i) => i));
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
  const gltf = {
    asset: { version: '2.0' },
    buffers: [{ uri: 'tri.bin', byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  return { json: Buffer.from(JSON.stringify(gltf)), bin };
}

const stepImport = load('cube-mm.step', 'step');
check('cube-mm is 12 triangles in millimetres', stepImport.triangles === 12 && stepImport.source_unit === 'mm' && stepImport.unit_basis === 'declared' && stepImport.unsupported.length === 0);
check('cube-mm bounds are 0..10', near(stepImport.mesh.bounds.min, [0, 0, 0]) && near(stepImport.mesh.bounds.max, [10, 10, 10]));

const strips = load('cube-strips.step', 'step');
check('cube strips and fan are 4 triangles', strips.triangles === 4 && strips.mesh.geometry.positions.length === 24);

const face = load('cube-face.step', 'step');
check('triangulated face is centimetres', face.triangles === 2 && face.source_unit === 'cm' && face.mesh.bounds.min[2] === 0 && face.mesh.bounds.max[2] === 0);

throws('brep-only names MANIFOLD_SOLID_BREP', () => load('brep-only.step', 'step'), 'STEP entity MANIFOLD_SOLID_BREP is not tessellated');

const boxBuffers = { 'Box0.bin': readFileSync(path.join(MESHES, 'Box0.bin')) };
const boxGltf = load('Box.gltf', 'gltf', { buffers: boxBuffers });
const boxGlb = load('Box.glb', 'glb');
check('Box.gltf applies the node matrix', boxGltf.triangles === 12 && near(boxGltf.mesh.geometry.positions.slice(0, 3), [-0.5, 0.5, 0.5]) && near(boxGltf.mesh.geometry.normals.slice(0, 3), [0, 1, 0]));
check('Box.glb matches Box.gltf', boxGlb.triangles === 12 && near(boxGlb.mesh.geometry.positions, boxGltf.mesh.geometry.positions) && near(boxGlb.mesh.bounds.min, [-0.5, -0.5, -0.5]) && boxGlb.unsupported.join() === 'materials');

const translated = importScene3DMesh({
  format: 'glb',
  bytes: triangleGlb([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1]),
  src: 'translated.glb',
  scale: 1,
});
check('a node matrix translates the first vertex', translated.triangles === 1 && near(translated.mesh.geometry.positions.slice(0, 3), [10, 0, 0]) && near(translated.mesh.bounds.min, [10, 0, 0]) && near(translated.mesh.bounds.max, [11, 1, 0]) && translated.unsupported.join() === 'materials');

for (const [mode, name, triangles] of [[5, 'strip', 2], [6, 'fan', 2]]) {
  const primitive = modePrimitive(mode, 4);
  const imported = importScene3DMesh({ format: 'gltf', bytes: primitive.json, buffers: { 'tri.bin': primitive.bin }, src: name + '.gltf', scale: 1 });
  check(`glTF ${name} expands to ${triangles} triangles`, imported.triangles === triangles, `triangles ${imported.triangles}`);
}

throws('Draco without POSITION is refused', () => textImport(JSON.stringify({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ extensions: { KHR_draco_mesh_compression: { bufferView: 0 } } }] }],
  nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
}), 'gltf'), 'KHR_draco_mesh_compression has no raw POSITION');

const pointPositions = Buffer.from(new Float32Array([0, 0, 0]).buffer);
throws('POINTS produce no triangles', () => importScene3DMesh({
  format: 'gltf',
  bytes: Buffer.from(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri: 'points.bin', byteLength: pointPositions.length }],
    bufferViews: [{ buffer: 0, byteLength: pointPositions.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
  })),
  buffers: { 'points.bin': pointPositions },
  src: 'points.gltf',
  scale: 1,
}), 'POINTS primitives are not imported');

throws('a missing buffer URI is named', () => textImport(JSON.stringify({
  asset: { version: '2.0' },
  buffers: [{ uri: 'missing.bin', byteLength: 12 }],
  bufferViews: [{ buffer: 0, byteLength: 12 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'VEC3' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
}), 'gltf'), 'glTF buffer URI "missing.bin" was not provided');

throws('glTF 1.0 is refused', () => textImport(JSON.stringify({ asset: { version: '1.0' } }), 'gltf'), 'is not 2.0');

throws('pnindex must be one index per point', () => textImport(step(`${UNIT}\n${TRI}\n#5=TRIANGULATED_SURFACE_SET('t',#4,1,((0.,0.,1.)),(1),((1,2,3)));`)), 'pnindex has 1 entries and the coordinates list has 3 points');
throws('an empty triangle list is refused', () => textImport(step(`${UNIT}\n${TRI}\n#5=TRIANGULATED_SURFACE_SET('t',#4,3,((0.,0.,1.),(0.,0.,1.),(0.,0.,1.)),(),());`)), 'TRIANGULATED_SURFACE_SET has no triangle list');

const inch = textImport(step("#1=(LENGTH_UNIT()NAMED_UNIT(*)CONVERSION_BASED_UNIT('INCH',#2));\n#2=LENGTH_MEASURE_WITH_UNIT(25.4,#1);\n#3=(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNIT_ASSIGNED_CONTEXT((#1))REPRESENTATION_CONTEXT('','3D'));\n#4=COORDINATES_LIST('',3,((0.,0.,0.),(1.,0.,0.),(0.,1.,0.)));\n#5=TRIANGULATED_SURFACE_SET('t',#4,3,((0.,0.,1.),(0.,0.,1.),(0.,0.,1.)),(),((1,2,3)));"));
check('an inch conversion is declared', inch.source_unit === 'in' && inch.unit_basis === 'declared' && inch.triangles === 1, `${inch.source_unit} ${inch.triangles}`);

throws('a payload over 32 MiB is refused', () => importScene3DMesh({
  format: 'glb', bytes: Buffer.alloc(32 * 1024 * 1024 + 1), src: 'huge.glb', scale: 1,
}), 'mesh payload exceeds 32 MiB');

function kernelImport(format, bytes, buffers, src) {
  const payload = {
    operation: 'importScene3DMesh', format, bytes_base64: bytes.toString('base64'), src, scale: 1,
  };
  if (buffers) {
    payload.buffers_base64 = {};
    for (const [uri, value] of Object.entries(buffers)) payload.buffers_base64[uri] = Buffer.from(value).toString('base64');
  }
  const run = spawnSync(process.execPath, [path.join(ROOT, 'inst', 'assets', 'kernel.mjs')], {
    input: JSON.stringify(payload), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true,
  });
  if (run.status !== 0) throw new Error((run.stderr || 'kernel failed').slice(0, 500));
  return JSON.parse(run.stdout);
}

const kernelStep = kernelImport('step', readFileSync(path.join(MESHES, 'cube-mm.step')), null, 'cube-mm.step');
const kernelBox = kernelImport('glb', readFileSync(path.join(MESHES, 'Box.glb')), null, 'Box.glb');
check('kernel STEP import matches the direct parser', kernelStep.triangles === stepImport.triangles && near(kernelStep.mesh.geometry.positions, stepImport.mesh.geometry.positions));
check('kernel GLB import matches the direct parser', kernelBox.triangles === boxGlb.triangles && near(kernelBox.mesh.geometry.positions, boxGlb.mesh.geometry.positions) && near(kernelBox.mesh.geometry.positions.slice(0, 3), [-0.5, 0.5, 0.5]));

if (failed) {
  console.log(`FAIL scene3d import ${failed}`);
  process.exit(1);
}
console.log('PASS scene3d import');
