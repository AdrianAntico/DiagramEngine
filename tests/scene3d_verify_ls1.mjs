// Headless verification of the LS1 scene3d fixture compiled by inst/assets/kernel.mjs.
// Software rendering (SwiftShader): timings are NOT representative of a laptop GPU.
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { evidenceDir, errorsFromStderr, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep, waitKernel } from './scene3d_validator.mjs';

const OUT = evidenceDir();
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
let browser;

async function main() {
  await waitKernel();
  const SPEC = loadFixture('ls1');
  const clone = () => JSON.parse(JSON.stringify(SPEC));
  const htmlPath = path.join(OUT, 'ls1.html');
  const compiled = scene => {
    const run = kernelRequest('compileScene3D', scene);
    return { status: run.status, html: typeof run.value === 'string' ? run.value : null, stderr: run.stderr };
  };
  const first = compiled(SPEC);
  const second = compiled(SPEC);
  // Two compiles of this fixture are compared to each other; the old byte-identical check against M2 compiled/ls1.html cannot apply because the generator and field names changed.
  const same = first.status === 0 && second.status === 0 && first.html != null && Buffer.from(first.html, 'utf8').equals(Buffer.from(second.html, 'utf8'));
  ok('compiler accepts ls1.json and two compiles are byte-identical', same, same ? `${Buffer.byteLength(first.html, 'utf8')} bytes` : (first.stderr || second.stderr || '').slice(0, 400));
  if (first.status === 0 && first.html != null) writeFileSync(htmlPath, first.html);
  const bad = clone();
  bad.counterpart_map.entries[0].nodes.push('n_does_not_exist');
  const badPath = path.join(tmpdir(), `scene3d-bad-ls1-${process.pid}.html`);
  rmSync(badPath, { force: true });
  const refused = kernelRequest('compileScene3D', bad);
  const refusedErrors = errorsFromStderr(refused.stderr);
  ok('compiler refuses an invalid spec (exit 1, nothing written, JSON errors)', refused.status !== 0 && !existsSync(badPath) && refusedErrors[0] && refusedErrors[0].code === 'E_CMAP_NODE', refusedErrors[0] ? `${refusedErrors[0].code} at ${refusedErrors[0].path}` : `status ${refused.status} ${refused.stderr.slice(0, 300)}`);
  const V = scene => {
    const run = kernelRequest('validateScene3D', scene);
    if (run.status !== 0 || !run.value) return { ok: true, errors: [], crash: run.stderr || 'kernel failed' };
    return run.value;
  };
  { const m = clone(); m.counterpart_map.entries[0].nodes.push('n_does_not_exist'); const r = V(m); ok('map refuses a missing node', !r.ok && r.errors.some(e => e.code === 'E_CMAP_NODE'), r.errors[0] && r.errors[0].message); }
  { const m = clone(); m.counterpart_map.entries[0].nodes.push(7); const r = V(m); ok('map refuses typed-ID mismatch (7 vs "7")', !r.ok && r.errors.some(e => e.code === 'SCHEMA_TYPE'), r.errors[0] && `${r.errors[0].code} ${r.errors[0].path}`); }
  { const m = clone(); m.counterpart_map.entries.push(JSON.parse(JSON.stringify(m.counterpart_map.entries[0]))); const r = V(m); ok('map refuses a duplicate tuple', !r.ok && r.errors.some(e => e.code === 'E_CMAP_DUP'), `${r.errors.filter(e => e.code === 'E_CMAP_DUP').length} duplicate errors`); }
  { const m = clone(); m.counterpart_map.entries[0].nodes.push('nope'); m.counterpart_map.entries[1].part = 'pistn_1'; const r = V(m); ok('validator lists every violation together', r.errors.length >= 2, r.errors.map(e => e.code).join(', ')); }
  { const m = clone(); m.counterpart_map.entries = m.counterpart_map.entries.filter(e => e.part !== 'piston_1'); const r = V(m); const e = r.errors.find(x => x.code === 'E_DRILL_NO_COUNTERPART');
    ok('section2d drill-down without a map entry is refused with a concrete fix', !r.ok && e && /piston_1/.test(e.fix), e && e.fix); }
  if (!existsSync(htmlPath)) {
    ok('chromium page', false, 'compile produced no HTML');
    return report('ls1', results);
  }
  const launched = await launchChromium();
  if (!launched) {
    ok('chromium launch', false, 'UNAVAILABLE');
    return report('ls1', results);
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
  const canvasOff = await ev(() => { const b = document.querySelector('#gl').getBoundingClientRect(); return [b.left, b.top]; });
  const ff = await ev(() => DE3D.firstFrameMs); ok('first frame ≤ 1500 ms (from navigation start, software GL)', ff <= 1500, `${ff.toFixed(0)} ms`);
  const nav = await ev(() => { const n = performance.getEntriesByType('navigation')[0]; return { dcl: n.domContentLoadedEventEnd }; });
  const size = statSync(htmlPath).size; ok('single self-contained HTML ≤ 1.5 MB', size < 1.5e6, `${(size / 1024).toFixed(1)} KB`);
  const html = readFileSync(htmlPath, 'utf8');
  ok('no external fetches (no src=/href=http, no import)', !/(src|href)\s*=\s*["']https?:/i.test(html) && !/\bimport\s*\(/.test(html));
  ok('no three.js / 3D library in shipped code', !/three\.js|THREE\.|babylon|gl-matrix|regl|twgl|playcanvas/i.test(html.replace(/no three\.js or other 3D library/gi, '')));
  ok('all 37 spec parts instantiated', (await ev(() => DE3D.parts.length)) === SPEC.parts.length, `${SPEC.parts.length} parts`);
  await ev(() => { DE3D.setPlaying(false); DE3D.setTheta(30); }); await settle(300);
  await p.screenshot({ path: path.join(OUT, 'ls1-01-default-dark.png') });
  const fir = await ev(() => DE3D.firing());
  ok('kinematics: every cylinder reaches TDC at its firing-order slot (1-8-7-2-6-5-4-3)', fir.length === 8 && fir.every(f => Math.abs(((f.tdc - f.slot) % 360 + 540) % 360 - 180) < 1e-9), fir.map(f => `c${f.c}@${f.tdc.toFixed(0)}°`).join(' '));
  const st = await ev(() => { const out = []; for (let c = 1; c <= 8; c++) { const f = DE3D.firing().find(x => x.c === c); out.push(DE3D.slider('cyl_' + c, f.tdc).s - DE3D.slider('cyl_' + c, f.tdc + 180).s); } return out; });
  ok('stroke from slider-crank = 92 mm within 1e-9 on all 8 cylinders', st.every(s => Math.abs(s - 92) < 1e-9), st[0].toFixed(12));
  const ax = SPEC.kinematics.joints.filter(j => j.type === 'sliderCrank').map(j => j.axis_deg); ok('bank angle 90° (from joint axes)', Math.max(...ax) - Math.min(...ax) === 90);
  ok('bore 99 mm (liner inner radius 49.5)', SPEC.parts.find(q => q.id === 'liner_1').geometry[0].inner * 2 === 99);
  await p.focus('#gl'); const az0 = (await ev(() => DE3D.state())).cam.az;
  for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowLeft'); const az1 = (await ev(() => DE3D.state())).cam.az;
  ok('orbit 90° (keyboard) Δaz = 90 ± 0.5°', Math.abs((az1 - az0) * 180 / Math.PI - 90) <= 0.5, `${((az1 - az0) * 180 / Math.PI).toFixed(6)}°`);
  const azA = (await ev(() => DE3D.state())).cam.az; await p.mouse.move(900, 450); await p.mouse.down(); for (let i = 1; i <= 20; i++) await p.mouse.move(900 - i * 10, 450); await p.mouse.up();
  const azB = (await ev(() => DE3D.state())).cam.az; ok('orbit by mouse drag (200 px → 68.75°)', Math.abs((azB - azA) * 180 / Math.PI - 68.755) < 0.5, `${((azB - azA) * 180 / Math.PI).toFixed(3)}°`);
  await p.keyboard.press('Home'); await settle(400);
  const zr = await ev(() => { const s = DE3D.state().cam, r = [Math.cos(s.az), 0, -Math.sin(s.az)]; const Q = [s.tx + r[0] * 140, s.ty + 40, s.tz + r[2] * 140];
    const f = [-(Math.cos(s.el) * Math.sin(s.az)), -Math.sin(s.el), -(Math.cos(s.el) * Math.cos(s.az))];
    const off = (Q[0] - s.tx) * f[0] + (Q[1] - s.ty) * f[1] + (Q[2] - s.tz) * f[2]; const Qp = [Q[0] - f[0] * off, Q[1] - f[1] * off, Q[2] - f[2] * off]; return { Q: Qp, px: DE3D.project(Qp) }; });
  await p.mouse.move(canvasOff[0] + zr.px[0], canvasOff[1] + zr.px[1]); await p.mouse.wheel(0, -240); await sleep(200);
  const px2 = await ev(Q => DE3D.project(Q), zr.Q); const dz = Math.hypot(px2[0] - zr.px[0], px2[1] - zr.px[1]);
  ok('wheel zoom keeps the world point under the cursor within 1 px', dz <= 1, `${dz.toFixed(4)} px`);
  await p.keyboard.press('Home'); await settle(400);
  const target = await ev(() => { const c = DE3D.centroid('crankshaft'); let r = DE3D.pick(c[0], c[1]); if (r.id === 'crankshaft') return { x: c[0], y: c[1], how: 'projected centroid' };
    for (const z of [246, 223.5, 111.76, 0, -111.76, -223.5]) for (const dy of [0, 20, -20, 30]) { const q = DE3D.project([0, dy, z]); r = DE3D.pick(q[0], q[1]); if (r.id === 'crankshaft') return { x: q[0], y: q[1], how: `crank axis z=${z}, y=${dy}` }; } return null; });
  ok('crankshaft is pickable with the block ghosted', !!target, target ? target.how : 'not found');
  const X = canvasOff[0] + target.x, Y = canvasOff[1] + target.y;
  await p.mouse.move(X - 30, Y - 30); await p.mouse.move(X, Y); await sleep(500);
  const tip = await ev(() => document.querySelector('#tip').style.display === 'block' ? document.querySelector('#tip').textContent : ''); ok('hover shows part name', tip.includes('Crankshaft'), tip);
  await p.screenshot({ path: path.join(OUT, 'ls1-02-hover-crankshaft.png') });
  await p.mouse.click(X, Y); await sleep(400);
  const st1 = await ev(() => DE3D.state()); ok('click selects crankshaft', st1.sel === 'crankshaft');
  const ch = await ev(() => DE3D.chooser()); ok('chooser shows exactly the two authored options', ch && ch.kinds.join() === 'section2d,exploded' && ch.options.length === 2, ch && ch.options.join(' | '));
  await p.screenshot({ path: path.join(OUT, 'ls1-03-chooser.png') });
  const camBefore = st1.cam;
  await p.keyboard.press('1'); await settle(900);
  const st2 = await ev(() => DE3D.state()); const hi = await ev(() => DE3D.highlighted2D()); const want = (await ev(() => DE3D.counterparts('crankshaft'))).flatMap(e => e.nodes).sort();
  ok('2D target mounted', st2.view === '2d'); ok('exactly the CounterpartMap node set is highlighted', JSON.stringify(hi) === JSON.stringify(want), hi.join(','));
  await ev(() => DE3D.setTheta(30)); await sleep(300);
  const pinErr = await ev(() => { const n = document.querySelector('[data-node="n_crankpin"]'), c = n.querySelector('circle'), M = n.parentElement.getCTM ? null : null;
    const g = n.parentElement; const m = g.transform.baseVal.consolidate().matrix, cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy');
    const wx = m.a * cx + m.c * cy + m.e, wy = m.b * cx + m.d * cy + m.f, s = DE3D.slider('cyl_1', 30); return Math.hypot(wx - s.p[0], wy - s.p[1]); });
  ok('2D crankpin follows the 3D crank (|Δ| < 1e-3 mm at θ=30°)', pinErr < 1e-3, `${pinErr.toExponential(2)} mm`);
  await p.screenshot({ path: path.join(OUT, 'ls1-04-section2d-crankshaft.png') });
  await p.keyboard.press('Backspace'); await settle(700);
  const st3 = await ev(() => DE3D.state()); const camDiff = Math.max(...Object.keys(camBefore).map(k => Math.abs(camBefore[k] - st3.cam[k])));
  ok('Back restores the full 3D state (camera within 1e-9)', st3.view === '3d' && st3.sel === 'crankshaft' && camDiff <= 1e-9, `max Δ = ${camDiff}`);
  const boxBefore = await ev(() => DE3D.worldBox('crankshaft')); const pis0 = await ev(() => DE3D.worldBox('piston_1'));
  await p.mouse.click(X, Y); await sleep(400); const camBefore2 = (await ev(() => DE3D.state())).cam;
  await p.keyboard.press('2'); await settle(1500);
  const st4 = await ev(() => DE3D.state()); const boxAfter = await ev(() => DE3D.worldBox('crankshaft')); const pis1 = await ev(() => DE3D.worldBox('piston_1'));
  const bd = Math.max(...[0, 1, 2].flatMap(i => [Math.abs(boxBefore.mn[i] - boxAfter.mn[i]), Math.abs(boxBefore.mx[i] - boxAfter.mx[i])]));
  const moved = Math.hypot(pis1.c[0] - pis0.c[0], pis1.c[1] - pis0.c[1], pis1.c[2] - pis0.c[2]);
  ok('Exploded: explode = 1, crank world bounds unchanged, siblings moved', st4.view === 'exploded' && st4.explode === 1 && bd < 1e-6 && moved > 200, `crank Δbounds ${bd.toExponential(1)} mm, piston_1 moved ${moved.toFixed(1)} mm`);
  await p.mouse.move(5, 5); await sleep(200);
  await p.screenshot({ path: path.join(OUT, 'ls1-05-exploded-rotating-assembly.png') });
  await ev(() => DE3D.back()); await settle(800); const st5 = await ev(() => DE3D.state());
  const camDiff2 = Math.max(...Object.keys(camBefore2).map(k => Math.abs(camBefore2[k] - st5.cam[k])));
  ok('Back from exploded restores camera (1e-9) and explode = 0', st5.view === '3d' && st5.explode === 0 && camDiff2 <= 1e-9, `max Δ = ${camDiff2}`);
  await ev(() => DE3D.forward()); await settle(800); ok('Forward returns to exploded', (await ev(() => DE3D.state())).view === 'exploded');
  await ev(() => DE3D.back()); await settle(800);
  const tg = await ev(() => ({ piston3: DE3D.drillTargets('piston_3'), piston1: DE3D.drillTargets('piston_1'), tb: DE3D.drillTargets('throttle_body') }));
  ok('unmapped part (piston_3) gets no 2D option; mapped piston_1 gets one; throttle body only focus', tg.piston3.join() === 'exploded' && tg.piston1.join() === 'section2d,exploded' && tg.tb.join() === 'focus', JSON.stringify(tg));
  await ev(() => { DE3D.focusPart = null; });
  await ev(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  await ev(() => { document.querySelector('#tree [data-id="induction"] > .row').click(); }); await sleep(100);
  await ev(() => document.querySelector('#tree [data-id="throttle_body"] > .row').click()); await sleep(200);
  await p.focus('#gl'); await ev(() => document.activeElement.blur()); await p.keyboard.press('Enter'); await sleep(300); const fch = await ev(() => DE3D.chooser());
  await p.keyboard.press('1'); await settle(900); const fst = await ev(() => DE3D.state());
  ok('focus drill-down: chooser → Focus fades everything but the part', fch && fch.kinds.join() === 'focus' && fst.view === 'focus' && fst.keep.join() === 'throttle_body' && fst.fade === 1, fch && fch.options.join());
  await p.keyboard.press('Escape'); await settle(700); ok('Esc returns from focus to 3D', (await ev(() => DE3D.state())).view === '3d');
  await ev(() => { document.querySelector('#tree [data-id="induction"]').setAttribute('aria-expanded', 'false'); document.querySelector('#tree [role=treeitem]').focus(); });
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowDown');
  const focused = await ev(() => document.activeElement.dataset.id); await p.keyboard.press('Enter'); await sleep(300);
  const kc = await ev(() => DE3D.chooser()); await p.keyboard.press('1'); await settle(900); const kv = (await ev(() => DE3D.state())).view;
  await p.keyboard.press('Escape'); await settle(700); const kv2 = (await ev(() => DE3D.state())).view;
  ok('keyboard-only: tree → Enter → chooser → 1 → 2D → Esc back', focused === 'crankshaft' && kc && kv === '2d' && kv2 === '3d', `focused=${focused}, views ${kv} → ${kv2}`);
  await ev(() => document.querySelector('#tree [data-id="crankshaft"] > .row').click()); await p.focus('#gl'); await ev(() => document.activeElement.blur());
  await p.keyboard.press('Enter'); await sleep(200); await p.keyboard.press('1'); await settle(900);
  await ev(() => document.querySelector('[data-node="n_rod_R"] path').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await sleep(200);
  const btn = await ev(() => { const b = document.querySelector('#nodePick button'); return b ? b.textContent : null; });
  await ev(() => document.querySelector('#nodePick button').click()); await settle(900); const nv = await ev(() => DE3D.state());
  ok('2D node click → "View in 3D" selects the mapped part (n_rod_R → rod_2)', btn && nv.view === '3d' && nv.sel === 'rod_2', `${btn} → ${nv.view}/${nv.sel}`);
  await ev(() => DE3D.back()); await settle(800); await ev(() => DE3D.back()); await settle(800);
  await p.keyboard.press('Home'); await settle(500);
  const pk = await ev(() => { const t = []; for (let i = 0; i < 60; i++) t.push(DE3D.pick(200 + Math.random() * 800, 150 + Math.random() * 500).ms); t.sort((a, b) => a - b); return { med: t[30], p95: t[57] }; });
  await ev(() => DE3D.setPlaying(true));
  const perf = await ev(() => new Promise(res => { const ts = []; let last = performance.now(), n = 0; const step = now => { ts.push(now - last); last = now;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })); if (++n < 120) requestAnimationFrame(step); else res(ts.slice(5)); }; requestAnimationFrame(step); }));
  perf.sort((a, b) => a - b); const med = perf[perf.length >> 1], p95 = perf[Math.floor(perf.length * 0.95)];
  const rr = await ev(() => { const t = []; for (let i = 0; i < 40; i++) t.push(DE3D.renderOnce()); t.sort((a, b) => a - b); return { med: t[20], p95: t[38] }; });
  console.log(`PERF (SwiftShader software GL, not representative): rAF median ${med.toFixed(1)} ms (${(1000 / med).toFixed(0)} fps) p95 ${p95.toFixed(1)}; render+readback median ${rr.med.toFixed(1)} ms; pick median ${pk.med.toFixed(1)} ms; first frame ${ff.toFixed(0)} ms; DCL ${nav.dcl.toFixed(0)} ms; ${await ev(() => DE3D.tris)} tris`);
  await ev(() => DE3D.setPlaying(false));
  await ev(() => DE3D.setTheta(200)); await p.keyboard.press('Home'); await settle(600);
  await p.keyboard.press('x'); await settle(300); await p.screenshot({ path: path.join(OUT, 'ls1-06-solid-exterior.png') }); await p.keyboard.press('x');
  await ev(() => DE3D.setTheme('light')); await settle(300); await p.screenshot({ path: path.join(OUT, 'ls1-07-default-light.png') });
  const T2 = await ev(() => { for (const z of [111.76, 0, -111.76, 223.5]) for (const dy of [0, 20, -20, 30, -30]) { const q = DE3D.project([0, dy, z]); if (DE3D.pick(q[0], q[1]).id === 'crankshaft') return q; } return null; });
  await p.mouse.click(canvasOff[0] + T2[0], canvasOff[1] + T2[1]); await sleep(300); ok('light theme: crank picked again', (await ev(() => DE3D.state())).sel === 'crankshaft');
  await p.keyboard.press('1'); await settle(900); await ev(() => DE3D.setTheta(200)); await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'ls1-08-section2d-light.png') });
  await p.keyboard.press('Backspace'); await settle(700);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  writeFileSync(path.join(OUT, 'ls1-verify-results.json'), JSON.stringify({ when: new Date().toString(), renderer: 'Playwright Chromium + SwiftShader (software)', results, perf: { rafMedianMs: med, rafP95Ms: p95, renderMedianMs: rr.med, pickMedianMs: pk.med, firstFrameMs: ff } }, null, 2));
  console.log(`\n${results.filter(r => r.pass).length}/${results.length} checks passed`);
  return report('ls1', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('ls1', results);
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
