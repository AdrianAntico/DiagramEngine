// Headless verification of the four-bar scene3d fixture compiled by inst/assets/kernel.mjs.
// Software rendering (SwiftShader): timings are NOT representative of a laptop GPU.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { evidenceDir, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep, waitKernel } from './scene3d_validator.mjs';

const OUT = evidenceDir();
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
let browser;

async function main() {
  await waitKernel();
  const SPEC = loadFixture('fourbar');
  const clone = () => JSON.parse(JSON.stringify(SPEC));
  const htmlPath = path.join(OUT, 'fourbar.html');
  const compiled = () => {
    const run = kernelRequest('compileScene3D', SPEC);
    return { status: run.status, html: typeof run.value === 'string' ? run.value : null, stderr: run.stderr };
  };
  const first = compiled();
  const second = compiled();
  // Two compiles of this fixture are compared to each other; the old byte-identical check against M2 compiled/fourbar.html cannot apply because the generator and field names changed.
  const same = first.status === 0 && second.status === 0 && first.html != null && Buffer.from(first.html, 'utf8').equals(Buffer.from(second.html, 'utf8'));
  ok('compiler accepts fourbar.json; two compiles are byte-identical', same, same ? `${Buffer.byteLength(first.html, 'utf8')} bytes` : (first.stderr || second.stderr || '').slice(0, 400));
  if (first.status === 0 && first.html != null) writeFileSync(htmlPath, first.html);
  { const m = clone(); m.kinematics.joints[0].crank_length = 150; const run = kernelRequest('validateScene3D', m); const r = run.value || { ok: true, errors: [], crash: run.stderr }; const e = (r.errors || []).find(x => x.code === 'E_FOURBAR_GRASHOF'); ok('validator refuses a non-Grashof crank (crank 150) with a fix', !r.ok && e, (e && e.fix) || r.crash); }
  { const m = clone(); m.kinematics.joints[0].coupler = 'couplr'; const run = kernelRequest('validateScene3D', m); const r = run.value || { ok: true, errors: [], crash: run.stderr }; const e = (r.errors || []).find(x => x.code === 'E_JOINT_PART'); ok('validator catches a misspelled joint part with did-you-mean', e && /coupler/.test(e.fix), (e && e.fix) || r.crash || (r.errors || []).map(x => x.code).join(',')); }
  if (!existsSync(htmlPath)) {
    ok('chromium page', false, 'compile produced no HTML');
    return report('fourbar', results);
  }
  const launched = await launchChromium();
  if (!launched) {
    ok('chromium launch', false, 'UNAVAILABLE');
    return report('fourbar', results);
  }
  browser = launched.browser;
  const p = await launched.context.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const ev = (fn, ...a) => a.length ? p.evaluate(fn, a[0]) : p.evaluate(fn);
  const settle = async (min = 200) => { await sleep(min); for (let i = 0; i < 60 && await ev(() => DE3D.busy()); i++) await sleep(100); await sleep(150); };
  await p.goto(fileURL(htmlPath));
  await p.waitForFunction(() => window.DE3D && DE3D.firstFrameMs, { timeout: 30000 });
  const off = await ev(() => { const b = document.querySelector('#gl').getBoundingClientRect(); return [b.left, b.top]; });
  const ff = await ev(() => DE3D.firstFrameMs); ok('first frame ≤ 1500 ms (software GL)', ff <= 1500, `${ff.toFixed(0)} ms`);
  ok('starts in the spec theme (light) with X-ray off', await ev(() => document.documentElement.dataset.theme === 'light' && DE3D.state().xray === false));
  ok('no firing strip for a mechanism without firing order', await ev(() => document.querySelector('#fo').hidden === true));
  const clo = await ev(() => { let ana = 0, pose = 0, rmin = 1e9, rmax = -1e9; for (let t = 0; t < 360; t += 5) { DE3D.setTheta(t); const k = DE3D.fourBar('loop', t);
    ana = Math.max(ana, Math.abs(Math.hypot(k.P[0], k.P[1]) - 60), Math.abs(Math.hypot(k.Q[0] - k.P[0], k.Q[1] - k.P[1]) - 180), Math.abs(Math.hypot(k.Q[0] - 200, k.Q[1]) - 140));
    const P3 = DE3D.xf('crank', [0, 60, 0]), Pc = DE3D.xf('coupler', [0, 0, 0]), Qc = DE3D.xf('coupler', [0, 180, 0]), Qr = DE3D.xf('rocker', [0, 140, 0]), Ar = DE3D.xf('crank', [0, 0, 0]), Br = DE3D.xf('rocker', [0, 0, 0]);
    pose = Math.max(pose, Math.hypot(P3[0] - Pc[0], P3[1] - Pc[1]), Math.hypot(Qc[0] - Qr[0], Qc[1] - Qr[1]), Math.hypot(Ar[0], Ar[1]), Math.hypot(Br[0] - 200, Br[1]), Math.hypot(P3[0] - k.P[0], P3[1] - k.P[1]), Math.hypot(Qr[0] - k.Q[0], Qr[1] - k.Q[1]));
    const a = Math.atan2(k.Q[1], k.Q[0] - 200) * 180 / Math.PI; rmin = Math.min(rmin, a); rmax = Math.max(rmax, a); } return { ana, pose, rmin, rmax }; });
  ok('loop closure (double precision): |AP| = 60, |PQ| = 180, |BQ| = 140 for 72 crank angles within 1e-9 mm', clo.ana < 1e-9, `${clo.ana.toExponential(2)} mm`);
  ok('3D pose: joint pins coincide across links for 72 angles within 1e-4 mm (float32 GPU matrices)', clo.pose < 1e-4, `${clo.pose.toExponential(2)} mm`);
  ok('crank-rocker behaviour: crank turns 360°, rocker oscillates < 180°', clo.rmax - clo.rmin > 10 && clo.rmax - clo.rmin < 180, `rocker swing ${clo.rmin.toFixed(1)}°…${clo.rmax.toFixed(1)}° (${(clo.rmax - clo.rmin).toFixed(1)}°)`);
  await ev(() => { DE3D.setPlaying(false); DE3D.setTheta(60); }); await settle(300);
  await p.screenshot({ path: path.join(OUT, 'fourbar-01-default-light.png') });
  await p.focus('#gl'); const az0 = (await ev(() => DE3D.state())).cam.az; for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowLeft');
  const az1 = (await ev(() => DE3D.state())).cam.az; ok('orbit 90° (keyboard)', Math.abs((az1 - az0) * 180 / Math.PI - 90) <= 0.5, `${((az1 - az0) * 180 / Math.PI).toFixed(6)}°`);
  await p.keyboard.press('Home'); await settle(400);
  const T = await ev(() => { const c = DE3D.centroid('coupler'); for (const [dx, dy] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10], [20, 5]]) { if (DE3D.pick(c[0] + dx, c[1] + dy).id === 'coupler') return [c[0] + dx, c[1] + dy]; } return null; });
  ok('coupler is pickable', !!T);
  const X = off[0] + T[0], Y = off[1] + T[1];
  await p.mouse.move(X - 20, Y - 20); await p.mouse.move(X, Y); await sleep(500);
  ok('hover shows part name', (await ev(() => document.querySelector('#tip').textContent)).includes('Coupler'));
  await p.mouse.click(X, Y); await sleep(400); const s1 = await ev(() => DE3D.state()); const ch = await ev(() => DE3D.chooser());
  ok('click selects coupler; chooser lists the 3 authored targets', s1.sel === 'coupler' && ch && ch.kinds.join() === 'section2d,exploded,focus', ch && ch.options.join(' | '));
  await p.screenshot({ path: path.join(OUT, 'fourbar-02-chooser.png') });
  await p.keyboard.press('1'); await settle(900);
  const hi = await ev(() => DE3D.highlighted2D()); ok('2D schematic highlights exactly the mapped node', JSON.stringify(hi) === '["n_coupler"]', hi.join());
  const fol = await ev(() => { DE3D.setTheta(123); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { const n = document.querySelector('[data-node="n_pin_Q"]'), m = n.parentElement.transform.baseVal.consolidate().matrix;
    const x = m.a * 0 + m.c * 140 + m.e, y = m.b * 0 + m.d * 140 + m.f, k = DE3D.fourBar('loop', 123); r(Math.hypot(x - k.Q[0], y - k.Q[1])); }))); });
  ok('2D pin Q follows the 3D rocker (|Δ| < 1e-3 mm at θ=123°)', fol < 1e-3, `${fol.toExponential(2)} mm`);
  await p.screenshot({ path: path.join(OUT, 'fourbar-03-schematic2d.png') });
  await p.keyboard.press('Backspace'); await settle(700); const s2 = await ev(() => DE3D.state());
  const cd = Math.max(...Object.keys(s1.cam).map(k => Math.abs(s1.cam[k] - s2.cam[k]))); ok('Back restores 3D camera exactly', s2.view === '3d' && cd <= 1e-9, `max Δ = ${cd}`);
  await p.mouse.click(X, Y); await sleep(400); await p.keyboard.press('2'); await settle(1500); const s3 = await ev(() => DE3D.state());
  const base0 = await ev(() => DE3D.worldBox('base'));
  ok('Exploded linkage: explode = 1, links separated along Z, base unchanged', s3.view === 'exploded' && s3.explode === 1 && (await ev(() => DE3D.worldBox('coupler').c[2])) > 60 && base0.mn[2] === (await ev(() => DE3D.worldBox('base').mn[2])));
  await p.mouse.move(5, 5); await sleep(200); await p.screenshot({ path: path.join(OUT, 'fourbar-04-exploded.png') });
  await ev(() => DE3D.back()); await settle(800); ok('Back from exploded: explode = 0', (await ev(() => DE3D.state())).explode === 0);
  await p.mouse.click(X, Y); await sleep(400); await p.keyboard.press('3'); await settle(1000); const s4 = await ev(() => DE3D.state());
  ok('Focus target: only the coupler stays solid', s4.view === 'focus' && s4.keep.join() === 'coupler' && s4.fade === 1);
  await p.keyboard.press('Escape'); await settle(700);
  await p.mouse.click(X, Y); await sleep(300); await p.keyboard.press('1'); await settle(900);
  await ev(() => document.querySelector('[data-node="n_rocker"] path').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await sleep(200);
  await ev(() => document.querySelector('#nodePick button').click()); await settle(900); const s5 = await ev(() => DE3D.state());
  ok('2D node click → View in 3D selects rocker', s5.view === '3d' && s5.sel === 'rocker');
  await ev(() => DE3D.setTheme('dark')); await ev(() => DE3D.setTheta(200)); await settle(300); await p.screenshot({ path: path.join(OUT, 'fourbar-05-dark.png') });
  ok('no page errors', errors.length === 0, errors.join(' | '));
  writeFileSync(path.join(OUT, 'fourbar-verify-results.json'), JSON.stringify({ when: new Date().toString(), renderer: 'Playwright Chromium + SwiftShader (software)', results }, null, 2));
  console.log(`\n${results.filter(r => r.pass).length}/${results.length} checks passed`);
  return report('fourbar', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('fourbar', results);
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
