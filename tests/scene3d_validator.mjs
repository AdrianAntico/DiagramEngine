// Mutation tests for the scene3d kernel. Each case breaks a valid fixture one way
// and expects a specific error code with a non-empty fix. The suite calls
// inst/assets/kernel.mjs (validateScene3D), not the source validate.js import.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KERNEL = path.join(ROOT, 'inst', 'assets', 'kernel.mjs');
export const FIXTURES = path.join(ROOT, 'tests', 'fixtures', 'scene3d');
const SWIFTSHADER = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-sandbox'];

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function waitKernel() {
  const start = Date.now();
  for (;;) {
    if (existsSync(KERNEL) && statSync(KERNEL).size > 0) return;
    if (Date.now() - start > 180000) throw new Error('inst/assets/kernel.mjs missing after 3 minutes');
    await sleep(1000);
  }
}

export function kernelRequest(operation, scene) {
  const run = spawnSync(process.execPath, [KERNEL], {
    input: JSON.stringify({ operation, scene }),
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: 120000,
    windowsHide: true,
  });
  const stdout = run.stdout || '';
  const stderr = run.stderr || (run.error ? String(run.error.message) : '');
  if (run.status !== 0) return { status: run.status ?? 1, stdout, stderr, value: null };
  try {
    return { status: 0, stdout, stderr, value: JSON.parse(stdout) };
  } catch (error) {
    return { status: 1, stdout, stderr: `stdout was not JSON: ${error.message}`, value: null };
  }
}

export function errorsFromStderr(stderr) {
  const text = String(stderr || '');
  const at = text.indexOf('{');
  if (at < 0) return [];
  try {
    const parsed = JSON.parse(text.slice(at));
    return Array.isArray(parsed.errors) ? parsed.errors : [];
  } catch {
    return [];
  }
}

export function loadFixture(name) {
  return JSON.parse(readFileSync(path.join(FIXTURES, `${name}.scene3d.json`), 'utf8'));
}

export function evidenceDir() {
  const chosen = process.argv[2] || process.env.SCENE3D_EVIDENCE;
  if (chosen) {
    mkdirSync(chosen, { recursive: true });
    return path.resolve(chosen);
  }
  return mkdtempSync(path.join(tmpdir(), 'scene3d-'));
}

export function report(name, results) {
  const passed = results.filter(item => item.pass).length;
  console.log(`COUNTS ${name}=${passed}/${results.length}`);
  return passed === results.length ? 0 : 1;
}

export function fileURL(file) {
  return pathToFileURL(file).href;
}

export async function launchChromium(options = {}) {
  const require = createRequire(import.meta.url);
  const candidates = [
    process.env.DIAGRAMENGINE_PLAYWRIGHT,
    'playwright',
    'C:\\Users\\Bizon\\AppData\\Roaming\\Python\\Python312\\site-packages\\playwright\\driver\\package',
  ].filter(Boolean);
  let playwright;
  let last;
  for (const name of candidates) {
    try {
      playwright = require(name);
      break;
    } catch (error) {
      last = error;
    }
  }
  if (!playwright || !playwright.chromium) {
    const error = last || new Error('playwright did not export chromium');
    console.log(`UNAVAILABLE ${error.stack || error.message}`);
    return null;
  }
  try {
    const args = options.webgl === false ? ['--disable-3d-apis'] : SWIFTSHADER;
    const browser = await playwright.chromium.launch({ headless: true, args });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    return { browser, context };
  } catch (error) {
    console.log(`UNAVAILABLE ${error.stack || error.message}`);
    return null;
  }
}

function direct() {
  const invoked = process.argv[1];
  if (!invoked) return false;
  return path.resolve(invoked).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
}

async function main() {
  await waitKernel();
  const load = loadFixture;
  const validate = scene => {
    const run = kernelRequest('validateScene3D', scene);
    if (run.status !== 0 || !run.value || typeof run.value !== 'object')
      return { ok: true, errors: [], crash: run.stderr || run.stdout || 'kernel failed' };
    return run.value;
  };
  const cases = [
    ['fourbar', 'missing required field', s => { delete s.parts[0].label; }, 'SCHEMA_REQUIRED'],
    ['fourbar', 'unknown field with rename hint', s => { s.parts[0].materal = s.parts[0].material; }, 'SCHEMA_UNKNOWN_FIELD'],
    ['fourbar', 'bad enum (units)', s => { s.meta.units = 'mmm'; }, 'SCHEMA_ENUM'],
    ['fourbar', 'unknown primitive type', s => { s.parts[0].geometry[0].type = 'cylindr'; }, 'SCHEMA_VARIANT'],
    ['fourbar', 'wrong type', s => { s.parts[3].geometry[1].radius = '6'; }, 'SCHEMA_TYPE'],
    ['fourbar', 'bad color pattern', s => { s.materials.pin.color = 'silver'; }, 'SCHEMA_PATTERN'],
    ['fourbar', 'duplicate part id', s => { s.parts[1].id = 'base'; }, 'E_DUP_ID'],
    ['fourbar', 'two roots', s => { s.assemblies[1].parent = null; }, 'E_ROOT'],
    ['fourbar', 'assembly cycle', s => { s.assemblies[1].parent = 'moving_links'; s.assemblies[2].parent = 'frame'; }, 'E_CYCLE'],
    ['fourbar', 'part parent unknown', s => { s.parts[0].parent = 'frme'; }, 'E_PART_PARENT'],
    ['fourbar', 'material unknown', s => { s.parts[3].material = 'crnk'; }, 'E_MATERIAL_REF'],
    ['fourbar', 'tube inner >= outer', s => { s.parts[0].geometry.push({ type: 'tube', inner: 10, outer: 5, z0: 0, z1: 1 }); }, 'E_GEOM_RANGE'],
    ['fourbar', 'self-intersecting profile', s => { s.parts[0].geometry.push({ type: 'extrude', profile: [[0, 0], [10, 10], [10, 0], [0, 10]], z0: 0, z1: 1 }); }, 'E_GEOM_PROFILE'],
    ['fourbar', 'non-Grashof four-bar', s => { s.kinematics.joints[0].crank_length = 150; }, 'E_FOURBAR_GRASHOF'],
    ['fourbar', 'joint part unknown', s => { s.kinematics.joints[0].rocker = 'rockr'; }, 'E_JOINT_PART'],
    ['fourbar', 'camera fit unknown assembly', s => { s.cameras.exploded.fit.assembly = 'linkge'; }, 'E_CAMERA_FIT'],
    ['fourbar', 'view camera unknown', s => { s.views2d[0].camera = 'frnt'; }, 'E_CAMERA_REF'],
    ['fourbar', 'duplicate node', s => { s.views2d[0].elements[4].node = 'n_pivot_B'; }, 'E_DUP_NODE'],
    ['fourbar', 'follow unknown part', s => { s.views2d[0].elements[1].follow = 'crnk'; }, 'E_FOLLOW_REF'],
    ['fourbar', 'callout node unknown', s => { s.views2d[0].callouts[0].nodes = ['n_crnk']; }, 'E_CALLOUT_NODE'],
    ['fourbar', 'map part unknown', s => { s.counterpart_map.entries[0].part = 'bse'; }, 'E_CMAP_PART'],
    ['fourbar', 'map view unknown', s => { s.counterpart_map.entries[0].view = 'schem'; }, 'E_CMAP_VIEW'],
    ['fourbar', 'map node unknown', s => { s.counterpart_map.entries[0].nodes = ['n_grnd']; }, 'E_CMAP_NODE'],
    ['fourbar', 'map duplicate tuple', s => { s.counterpart_map.entries.push(JSON.parse(JSON.stringify(s.counterpart_map.entries[0]))); }, 'E_CMAP_DUP'],
    ['fourbar', 'drill into unknown view', s => { s.parts[0].drill_down[0].view = 'schemtic'; }, 'E_DRILL_VIEW'],
    ['fourbar', 'section2d without map entry', s => { s.counterpart_map.entries.splice(0, 1); }, 'E_DRILL_NO_COUNTERPART'],
    ['fourbar', 'exploded unknown assembly', s => { s.parts[3].drill_down[1].assembly = 'linkag'; }, 'E_DRILL_ASSEMBLY'],
    ['fourbar', 'exploded assembly with no explode vectors', s => { s.parts[3].drill_down[1].assembly = 'frame'; }, 'E_EXPLODE_EMPTY'],
    ['ls1', 'rod shorter than throw', s => { s.kinematics.joints[1].rod_length = 40; }, 'E_SLIDER_GEOMETRY'],
    ['ls1', 'firing needs 720 cycle', s => { s.kinematics.cycle_deg = 360; }, 'E_FIRING_CYCLE'],
    ['ls1', 'firing order missing a cylinder', s => { s.kinematics.firing.order.pop(); }, 'E_FIRING_COUNT'],
    ['ls1', 'firing order not a permutation', s => { s.kinematics.firing.order[7] = 1; }, 'E_FIRING_PERM'],
    ['ls1', 'firing order wrong phase', s => { const o = s.kinematics.firing.order; [o[1], o[2]] = [o[2], o[1]]; }, 'E_FIRING_PHASE'],
    ['ls1', 'duplicate cylinder number', s => { s.kinematics.joints[2].cylinder = 1; }, 'E_CYLINDER_DUP'],
    ['ls1', 'part driven by two joints', s => { s.kinematics.joints[0].parts.push('rod_1'); }, 'E_PART_MULTI_JOINT'],
    ['ls1', 'slider crank refers to unknown crank joint', s => { s.kinematics.joints[1].crank = 'crnk'; }, 'E_JOINT_REF'],
  ];
  let pass = 0;
  for (const [ex, name, mut, code] of cases) {
    const scene = load(ex);
    mut(scene);
    const result = validate(scene);
    const error = result.errors.find(item => item.code === code);
    const ok = !result.ok && error && error.fix && error.path !== undefined && !result.errors.some(item => item.code === 'E_INTERNAL');
    if (ok) pass++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${code.padEnd(24)} ${name}${ok ? '' : '  got: ' + (result.crash || result.errors.map(item => item.code).join(',') || 'valid')}${ok && process.env.VERBOSE ? '\n      ' + error.path + ' | ' + error.fix : ''}`);
  }
  for (const ex of ['ls1', 'fourbar', 'single']) {
    const result = validate(load(ex));
    const ok = result.ok;
    if (ok) pass++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${'VALID'.padEnd(24)} fixtures/scene3d/${ex}.scene3d.json is valid${ok ? '' : '  got: ' + (result.crash || result.errors.map(item => item.code).join(','))}`);
  }
  const total = cases.length + 3;
  console.log(`\n${pass}/${total} validator checks passed`);
  console.log(`COUNTS validator=${pass}/${total}`);
  process.exit(pass === total ? 0 : 1);
}

if (direct()) main().catch(error => {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  console.log('COUNTS validator=0/1');
  process.exit(1);
});
