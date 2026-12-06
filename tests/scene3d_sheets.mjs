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
