// Software rasterizer when WebGL2 is absent. Chromium is launched with
// --disable-3d-apis, which makes getContext('webgl2') return null. No mock context.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { evidenceDir, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep } from './scene3d_validator.mjs';

const OUT = evidenceDir();
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

async function openScene(launched, htmlPath) {
  const page = await launched.context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(fileURL(htmlPath));
  await page.waitForFunction(() => window.DE3D && DE3D.firstFrameMs != null, { timeout: 20000 });
  await page.evaluate(() => { if (DE3D.setPlaying) DE3D.setPlaying(false); });
  await sleep(250);
  return { page, errors };
}

let browsers = [];
async function main() {
  const scene = loadFixture('fourbar');
  const compiled = kernelRequest('compileScene3D', scene);
  const html = compiled.status === 0 && typeof compiled.value === 'string' ? compiled.value : '';
  ok('fourbar compiles', !!html, html ? `${Buffer.byteLength(html)} bytes` : (compiled.stderr || '').slice(0, 300));
  if (!html) return report('software', results);
  const htmlPath = path.join(OUT, 'software-fourbar.html');
  writeFileSync(htmlPath, html);

  const glLaunch = await launchChromium();
  if (!glLaunch) {
    ok('chromium WebGL2 reference', false, 'UNAVAILABLE');
    return report('software', results);
  }
  browsers.push(glLaunch.browser);
  const glPage = await openScene(glLaunch, htmlPath);
  const glInfo = await glPage.page.evaluate(() => {
    const probe = document.createElement('canvas');
    return { webgl2: !!probe.getContext('webgl2'), renderer: DE3D.renderer, tris: DE3D.tris };
  });
  ok('reference browser has WebGL2', glInfo.webgl2 === true && glInfo.renderer === 'webgl2', JSON.stringify(glInfo));
  ok('reference page has no errors', glPage.errors.length === 0, glPage.errors.join(' | '));
  await glPage.page.close();

  const softLaunch = await launchChromium({ webgl: false });
  if (!softLaunch) {
    ok('chromium without WebGL2', false, 'UNAVAILABLE');
    return report('software', results);
  }
  browsers.push(softLaunch.browser);
  const softPage = await openScene(softLaunch, htmlPath);
  const face = await softPage.page.evaluate(() => {
    const probe = document.createElement('canvas');
    const canvas = document.querySelector('#gl');
    const w = canvas.clientWidth, h = canvas.clientHeight;
    // The linkage is an open loop. A fixed box at the viewport center lands in the gap
    // between the coupler and the ground bar, so picks follow each part's projected centroid.
    const offsets = [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10], [20, 5], [-20, 5]];
    const picks = {};
    for (const id of ['base', 'crank', 'coupler', 'rocker']) {
      const c = DE3D.centroid(id);
      let hit = null;
      for (const [dx, dy] of offsets) {
        const p = DE3D.pick(Math.round(c[0] + dx), Math.round(c[1] + dy));
        if (p && p.id === id) { hit = [Math.round(c[0] + dx), Math.round(c[1] + dy)]; break; }
      }
      picks[id] = hit;
    }
    const cornerPick = DE3D.pick(4, 4);
    const corner = DE3D.colorAt(4, 4);
    const mid = DE3D.colorAt(Math.round(w / 2), Math.round(h / 2));
    const span = Math.abs(corner[0] - mid[0]) + Math.abs(corner[1] - mid[1]) + Math.abs(corner[2] - mid[2]);
    return {
      webgl2: !!probe.getContext('webgl2'),
      renderer: DE3D.renderer,
      stats: document.querySelector('#stats').textContent,
      fail: !!document.querySelector('#stage .fail'),
      tris: DE3D.tris,
      first: DE3D.firstFrameMs,
      w, h, picks, cornerPick: cornerPick && cornerPick.id, span, corner, mid,
    };
  });
  console.log('software', JSON.stringify(face));
  ok('disabled 3D APIs have no WebGL2', face.webgl2 === false, `probe ${face.webgl2}`);
  ok('viewer uses the software rasterizer', face.renderer === 'software' && face.stats.startsWith('Software') && !face.fail, face.stats);
  ok('software page has no errors', softPage.errors.length === 0, softPage.errors.join(' | '));
  ok('software draws the same triangle count', face.tris === glInfo.tris && face.tris > 0, `software ${face.tris} webgl2 ${glInfo.tris}`);
  ok('software first frame is finite', Number.isFinite(face.first) && face.first >= 0 && face.first < 8000, `${face.first} ms`);
  const missed = ['base', 'crank', 'coupler', 'rocker'].filter(id => !face.picks[id]);
  ok('software parts are pickable at their projected centroids', missed.length === 0, missed.length ? `missed ${missed.join(',')}` : JSON.stringify(face.picks));
  ok('software corner is not a part', face.cornerPick == null, String(face.cornerPick));
  ok('picked pixel differs from the background', face.span >= 12, `span ${face.span} corner ${face.corner} mid ${face.mid}`);
  await softPage.page.screenshot({ path: path.join(OUT, 'software-fourbar.png') });
  await softPage.page.close();
  return report('software', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('software', results);
} finally {
  for (const browser of browsers) await browser.close().catch(() => {});
}
process.exit(code);
