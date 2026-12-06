// An unloaded mesh is a reserved volume in the part material. The old path forced
// a solid #d0436a box (MAT.__placeholder) and this suite fails if that returns.
// Samples come from a real Chromium WebGL2 context (SwiftShader in this harness).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { evidenceDir, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep, waitKernel } from './scene3d_validator.mjs';

const OUT = evidenceDir();
const ROSE = [208, 67, 106];
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const chroma = c => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
const rose = c => c[0] > 100 && c[0] > c[1] + 35 && c[0] > c[2] + 20 && c[1] < 160;
const median = xs => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const distRose = c => Math.hypot(c[0] - ROSE[0], c[1] - ROSE[1], c[2] - ROSE[2]);

function isolatedScene() {
  return {
    format: 'DiagramEngineScene3D', version: 1,
    meta: { id: 'mesh_reserve', title: 'Reserved mesh', units: 'mm', theme: 'dark' },
    materials: { alu: { color: '#9aa0a8', metal: 0.5, gloss: 30, spec: 0.3 } },
    assemblies: [{ id: 'root', label: 'Root', parent: null }],
    parts: [{
      id: 'block', label: 'Unloaded mesh', parent: 'root', material: 'alu',
      geometry: [{ type: 'mesh', src: 'parts/missing.glb', format: 'glb', bounds: { min: [-40, -40, -40], max: [40, 40, 40] } }],
    }],
    cameras: { home: { az_deg: 35, el_deg: 20 } },
    floor: { show: false },
  };
}

function stats(samples, id) {
  const hit = samples.filter(s => s.id === id);
  const cols = hit.map(s => s.col);
  return {
    hit: hit.length,
    rose: cols.filter(rose).length,
    luma: median(cols.map(luma)),
    chroma: median(cols.map(chroma)),
    nearest: cols.length ? Math.min(...cols.map(distRose)) : NaN,
    sample: cols[0] || null,
  };
}

async function openCompiled(context, html, name) {
  const htmlPath = path.join(OUT, `${name}.html`);
  writeFileSync(htmlPath, html);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(fileURL(htmlPath));
  await page.waitForFunction(() => window.DE3D && DE3D.firstFrameMs, { timeout: 20000 });
  await page.evaluate(() => { if (DE3D.setPlaying) DE3D.setPlaying(false); });
  await sleep(200);
  return { page, errors };
}

let browser;
async function main() {
  await waitKernel();
  const single = loadFixture('single');
  const validated = kernelRequest('validateScene3D', single);
  const warnings = validated.value && validated.value.warnings || [];
  const meshWarn = warnings.find(w => w.code === 'W_MESH_PLACEHOLDER');
  ok('single fixture stays valid', validated.status === 0 && validated.value && validated.value.ok === true, validated.value ? `warnings ${warnings.length}` : (validated.stderr || '').slice(0, 240));
  ok('mesh warning names a reserved volume', !!meshWarn && /reserved volume/.test(meshWarn.message) && !/placeholder box/.test(meshWarn.message), meshWarn ? meshWarn.message : 'missing W_MESH_PLACEHOLDER');

  const alone = kernelRequest('compileScene3D', isolatedScene());
  const aloneHtml = alone.status === 0 && typeof alone.value === 'string' ? alone.value : '';
  ok('isolated mesh compiles', !!aloneHtml, aloneHtml ? `${Buffer.byteLength(aloneHtml)} bytes` : (alone.stderr || '').slice(0, 300));
  const singleRun = kernelRequest('compileScene3D', single);
  const singleHtml = singleRun.status === 0 && typeof singleRun.value === 'string' ? singleRun.value : '';
  ok('single fixture compiles', !!singleHtml, singleHtml ? `${Buffer.byteLength(singleHtml)} bytes` : (singleRun.stderr || '').slice(0, 300));
  const html = aloneHtml + '\n' + singleHtml;
  ok('compiled view has no #d0436a placeholder', !!html && !html.includes('#d0436a'), html.includes('#d0436a') ? 'old rose material is still embedded' : 'absent');
  ok('compiled view has no __placeholder material', !!html && !html.includes('__placeholder'), html.includes('__placeholder') ? 'forced placeholder material is still embedded' : 'absent');

  if (!aloneHtml || !singleHtml) return report('mesh', results);
  const launched = await launchChromium();
  if (!launched) {
    ok('chromium WebGL2', false, 'UNAVAILABLE');
    return report('mesh', results);
  }
  browser = launched.browser;
  const iso = await openCompiled(launched.context, aloneHtml, 'mesh-isolated');
  ok('isolated page has no errors', iso.errors.length === 0, iso.errors.join(' | '));
  const face = await iso.page.evaluate(() => {
    const c = document.querySelector('#gl');
    const w = c.clientWidth, h = c.clientHeight;
    const samples = [];
    for (let iy = -2; iy <= 2; iy++) for (let ix = -2; ix <= 2; ix++) {
      const x = Math.round(w / 2 + ix * 8), y = Math.round(h / 2 + iy * 8);
      const hit = DE3D.pick(x, y);
      samples.push({ x, y, id: hit && hit.id, col: DE3D.colorAt(x, y) });
    }
    return { w, h, tris: DE3D.tris, samples };
  });
  const faceStats = stats(face.samples, 'block');
  console.log('isolated', JSON.stringify({ w: face.w, h: face.h, tris: face.tris, ...faceStats }));
  ok('isolated mesh is pickable at the fitted center', faceStats.hit >= 20, `${faceStats.hit}/25 hits, canvas ${face.w}x${face.h}`);
  ok('isolated mesh is not the old rose placeholder', faceStats.hit >= 20 && faceStats.rose === 0 && faceStats.nearest > 80, `rose ${faceStats.rose}, nearest #d0436a ${faceStats.nearest.toFixed(0)}, sample ${JSON.stringify(faceStats.sample)}`);
  ok('isolated mesh is a quiet translucent volume', faceStats.hit >= 20 && faceStats.chroma < 42 && faceStats.luma > 42 && faceStats.luma < 120, `luma ${faceStats.luma.toFixed(1)} chroma ${faceStats.chroma.toFixed(1)}`);
  await iso.page.screenshot({ path: path.join(OUT, 'mesh-isolated.png') });
  await iso.page.evaluate(() => DE3D.applyState({ sel: 'block' }));
  const isoText = await iso.page.locator('#inspector').innerText();
  ok('inspector says the mesh file is not loaded', isoText.includes('Mesh file is not loaded') && isoText.includes('reserved bounds'), isoText.replace(/\s+/g, ' ').slice(0, 220));
  await iso.page.close();

  const eng = await openCompiled(launched.context, singleHtml, 'mesh-single');
  ok('single-cylinder page has no errors', eng.errors.length === 0, eng.errors.join(' | '));
  await eng.page.evaluate(() => DE3D.setTheta(30));
  await sleep(150);
  const carb = await eng.page.evaluate(() => {
    const c = DE3D.centroid('carb');
    const samples = [];
    for (let iy = -4; iy <= 4; iy++) for (let ix = -4; ix <= 4; ix++) {
      const x = Math.round(c[0] + ix * 4), y = Math.round(c[1] + iy * 4);
      const hit = DE3D.pick(x, y);
      samples.push({ x, y, id: hit && hit.id, col: DE3D.colorAt(x, y) });
    }
    return { centroid: c, tris: DE3D.tris, samples };
  });
  const carbStats = stats(carb.samples, 'carb');
  console.log('carb', JSON.stringify({ centroid: carb.centroid, tris: carb.tris, ...carbStats }));
  ok('single-cylinder carburettor is still pickable', carbStats.hit >= 4, `${carbStats.hit}/81 samples, centroid ${JSON.stringify(carb.centroid)}`);
  ok('single-cylinder carburettor is not rose', carbStats.hit >= 4 && carbStats.rose === 0 && carbStats.nearest > 70, `rose ${carbStats.rose}, nearest #d0436a ${Number.isFinite(carbStats.nearest) ? carbStats.nearest.toFixed(0) : 'n/a'}, sample ${JSON.stringify(carbStats.sample)}`);
  await eng.page.evaluate(() => DE3D.applyState({ sel: 'carb' }));
  const carbText = await eng.page.locator('#inspector').innerText();
  ok('single-cylinder inspector stays honest', carbText.includes('Mesh file is not loaded'), carbText.replace(/\s+/g, ' ').slice(0, 220));
  await eng.page.screenshot({ path: path.join(OUT, 'mesh-single.png') });
  await eng.page.close();
  return report('mesh', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('mesh', results);
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
