// Compile the three scene3d fixtures with the kernel Export calls, then open each HTML in real Chromium.
// M2 smoke did not require Python. Kernel compile is the compiler under test. When DIAGRAMENGINE_PYTHON
// is set, also compile through `from diagramengine import Open, Export` and do not skip the browser checks.
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURES, evidenceDir, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep, waitKernel } from './scene3d_validator.mjs';

const OUT = evidenceDir();
const NAMES = ['ls1', 'fourbar', 'single'];
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
let browser;

function pythonExport(fixture, dest) {
  const py = process.env.DIAGRAMENGINE_PYTHON;
  if (!py) return null;
  return spawnSync(py, ['-c', 'from diagramengine import Open, Export\nimport sys\nExport(Open(sys.argv[1]), sys.argv[2])\n', fixture, dest], {
    encoding: 'utf8', timeout: 180000, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
  });
}

async function main() {
  await waitKernel();
  const pages = [];
  for (const name of NAMES) {
    const scene = loadFixture(name);
    const run = kernelRequest('compileScene3D', scene);
    const htmlPath = path.join(OUT, `${name}-smoke.html`);
    const html = run.status === 0 && typeof run.value === 'string' ? run.value : null;
    if (html) writeFileSync(htmlPath, html);
    ok(`${name} kernel compile`, !!html, html ? `${Buffer.byteLength(html, 'utf8')} bytes` : (run.stderr || '').slice(0, 300));
    if (html) pages.push({ name, htmlPath });
    if (process.env.DIAGRAMENGINE_PYTHON) {
      const fixture = path.join(FIXTURES, `${name}.scene3d.json`);
      const dest = path.join(OUT, `${name}-export.html`);
      const exported = pythonExport(fixture, dest);
      const wrote = exported && exported.status === 0 && existsSync(dest) && statSync(dest).size > 0;
      ok(`${name} python Export`, !!wrote, wrote ? `${statSync(dest).size} bytes` : ((exported && (exported.stderr || exported.stdout)) || 'no interpreter result').slice(0, 300));
    }
  }
  if (!pages.length) return report('smoke', results);
  const launched = await launchChromium();
  if (!launched) {
    ok('chromium launch', false, 'UNAVAILABLE');
    return report('smoke', results);
  }
  browser = launched.browser;
  for (const { name, htmlPath } of pages) {
    const p = await launched.context.newPage();
    p.on('console', m => console.log('console:', m.type(), m.text()));
    p.on('pageerror', e => console.log('PAGEERROR', e.message));
    await p.goto(fileURL(htmlPath));
    await p.waitForFunction(() => window.DE3D && DE3D.firstFrameMs, { timeout: 20000 }).catch(() => {});
    await sleep(1500);
    const info = await p.evaluate(() => window.DE3D ? { ff: DE3D.firstFrameMs, tris: DE3D.tris, parts: DE3D.parts.length } : null);
    console.log(info ? JSON.stringify(info) : 'no DE3D');
    ok(`${name} DE3D in Chromium`, !!info && typeof info.ff === 'number' && info.parts > 0, info ? JSON.stringify(info) : 'no DE3D');
    if (info) {
      await p.evaluate(() => { DE3D.setPlaying(false); DE3D.setTheta(30); });
      await sleep(400);
      const theta = await p.evaluate(() => DE3D.state().theta);
      ok(`${name} setTheta(30)`, theta === 30, String(theta));
      const shot = path.join(OUT, `${name}-smoke.png`);
      await p.screenshot({ path: shot });
      ok(`${name} screenshot`, existsSync(shot) && statSync(shot).size > 0, shot);
    }
    await p.close();
  }
  return report('smoke', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('smoke', results);
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
