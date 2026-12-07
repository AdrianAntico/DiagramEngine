// A loaded mesh draws its stored triangles. The unloaded reserve floor stays in
// scene3d_mesh_reserve.mjs. Samples come from a real Chromium WebGL2 context.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importScene3DMesh } from '../js/scene3d/import.js';
import { evidenceDir, fileURL, kernelRequest, launchChromium, report, sleep } from './scene3d_validator.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = evidenceDir();
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

function loadedScene(mesh) {
  return {
    format: 'DiagramEngineScene3D', version: 1,
    meta: { id: 'mesh_loaded', title: 'Loaded mesh', units: 'mm', theme: 'dark' },
    materials: { steel: { color: '#9da3ab', metal: 0.4, gloss: 40, spec: 0.4 } },
    assemblies: [{ id: 'root', label: 'Root', parent: null }],
    parts: [{
      id: 'block', label: 'Loaded cube', parent: 'root', material: 'steel',
      geometry: [mesh],
    }],
    cameras: { home: { az_deg: 35, el_deg: 20 } },
    floor: { show: false },
  };
}

let browser;
async function main() {
  const file = path.join(ROOT, 'tests', 'fixtures', 'scene3d', 'meshes', 'cube-mm.step');
  const imported = importScene3DMesh({
    format: 'step', bytes: readFileSync(file), scale: 1,
    src: 'tests/fixtures/scene3d/meshes/cube-mm.step',
  });
  ok('cube-mm imports 12 triangles', imported.triangles === 12 && imported.mesh.geometry.indices.length === 36, `triangles ${imported.triangles}`);
  const scene = loadedScene(imported.mesh);
  const validated = kernelRequest('validateScene3D', scene);
  const warnings = validated.value && validated.value.warnings || [];
  ok('loaded mesh validates', validated.status === 0 && validated.value && validated.value.ok === true, validated.value ? `warnings ${warnings.length}` : (validated.stderr || '').slice(0, 240));
  ok('loaded mesh does not warn that it is reserved', !warnings.some(item => item.code === 'W_MESH_PLACEHOLDER'), warnings.map(item => item.code).join(',') || 'none');
  const compiled = kernelRequest('compileScene3D', scene);
  const html = compiled.status === 0 && typeof compiled.value === 'string' ? compiled.value : '';
  ok('loaded mesh compiles', !!html, html ? `${Buffer.byteLength(html)} bytes` : (compiled.stderr || '').slice(0, 300));
  if (!html) return report('mesh-loaded', results);
  const launched = await launchChromium();
  if (!launched) {
    ok('chromium WebGL2', false, 'UNAVAILABLE');
    return report('mesh-loaded', results);
  }
  browser = launched.browser;
  const htmlPath = path.join(OUT, 'mesh-loaded.html');
  writeFileSync(htmlPath, html);
  const page = await launched.context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(fileURL(htmlPath));
  await page.waitForFunction(() => window.DE3D && DE3D.firstFrameMs, { timeout: 20000 });
  await page.evaluate(() => { if (DE3D.setPlaying) DE3D.setPlaying(false); });
  await sleep(200);
  ok('loaded page has no errors', errors.length === 0, errors.join(' | '));
  const face = await page.evaluate(() => {
    const canvas = document.querySelector('#gl');
    const w = canvas.clientWidth, h = canvas.clientHeight;
    let hits = 0;
    for (let iy = -2; iy <= 2; iy++) for (let ix = -2; ix <= 2; ix++) {
      const hit = DE3D.pick(Math.round(w / 2 + ix * 8), Math.round(h / 2 + iy * 8));
      if (hit && hit.id === 'block') hits += 1;
    }
    return { w, h, tris: DE3D.tris, hits };
  });
  console.log('loaded', JSON.stringify(face));
  ok('loaded mesh triangle count is the imported count', face.tris === imported.triangles, `DE3D.tris ${face.tris}`);
  ok('loaded mesh is pickable', face.hits >= 20, `${face.hits}/25 hits, canvas ${face.w}x${face.h}`);
  await page.evaluate(() => DE3D.applyState({ sel: 'block' }));
  const text = await page.locator('#inspector').innerText();
  ok('inspector does not say the mesh file is unloaded', !text.includes('not loaded') && !text.includes('reserved bounds'), text.replace(/\s+/g, ' ').slice(0, 220));
  await page.screenshot({ path: path.join(OUT, 'mesh-loaded.png') });
  await page.close();
  return report('mesh-loaded', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('mesh-loaded', results);
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
