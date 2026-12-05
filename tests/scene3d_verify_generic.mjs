// Spec-agnostic acceptance run. Compiles ls1, fourbar and single, then for EVERY part opens
// EVERY declared drill-down through the UI (tree → Enter → chooser key) and checks the result + exact Back.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { evidenceDir, fileURL, kernelRequest, launchChromium, loadFixture, report, sleep, waitKernel } from './scene3d_validator.mjs';

const OUT = evidenceDir();
let browser;

async function runOne(context, name) {
  const results = [];
  const ok = (label, pass, detail = '') => { results.push({ name: label, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`); };
  const scene = loadFixture(name);
  const run = kernelRequest('compileScene3D', scene);
  const htmlPath = path.join(OUT, `generic-${name}.html`);
  if (run.status !== 0 || typeof run.value !== 'string') {
    ok(`${name} compile`, false, (run.stderr || '').slice(0, 400));
    console.log(`COUNTS generic-${name}=0/1`);
    return 1;
  }
  writeFileSync(htmlPath, run.value);
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const ev = (fn, arg) => arg === undefined ? p.evaluate(fn) : p.evaluate(fn, arg);
  const settle = async (min = 150) => { await sleep(min); for (let i = 0; i < 80 && await ev(() => DE3D.busy()); i++) await sleep(100); await sleep(120); };
  const shot = path.join(OUT, `generic-${name}`);
  await p.goto(fileURL(htmlPath));
  await p.waitForFunction(() => window.DE3D && DE3D.firstFrameMs, { timeout: 20000 });
  const ff = await ev(() => DE3D.firstFrameMs);
  ok('first frame ≤ 1500 ms', ff <= 1500, `${ff.toFixed(0)} ms`);
  await ev(() => DE3D.setPlaying(false));
  const spec = await ev(() => DE3D.spec());
  ok('every spec part instantiated', (await ev(() => DE3D.parts.length)) === spec.parts.length);
  await p.screenshot({ path: `${shot}-3d.png` });
  let opened = 0, total = 0;
  for (const part of spec.parts) {
    const kinds = await ev(id => DE3D.drillTargets(id), part.id);
    for (let k = 0; k < kinds.length; k++) {
      total++;
      await ev(id => { const li = document.querySelector(`#tree [data-id="${id}"]`); let a = li.parentElement.closest('[role=treeitem]'); while (a) { a.setAttribute('aria-expanded', 'true'); a = a.parentElement.closest('[role=treeitem]'); } li.querySelector(':scope > .row').click(); }, part.id);
      await sleep(80);
      const before = await ev(() => DE3D.state());
      await ev(() => document.activeElement && document.activeElement.blur());
      await p.keyboard.press('Enter');
      await sleep(150);
      const ch = await ev(() => DE3D.chooser());
      await p.keyboard.press(String(k + 1));
      await settle(300);
      const st = await ev(() => DE3D.state());
      const want = { section2d: '2d', exploded: 'exploded', focus: 'focus' }[kinds[k]];
      let extra = true, why = '';
      if (kinds[k] === 'section2d') {
        const hi = await ev(() => DE3D.highlighted2D());
        const exp = (await ev(({ id, view }) => DE3D.counterparts(id, view), { id: part.id, view: st.view2d })).flatMap(e => e.nodes).sort();
        extra = JSON.stringify(hi) === JSON.stringify(exp);
        why = hi.join(',');
      }
      if (kinds[k] === 'section2d' && !existsSync(`${shot}-2d.png`)) await p.screenshot({ path: `${shot}-2d.png` });
      if (kinds[k] === 'exploded' && !existsSync(`${shot}-exploded.png`)) { await p.mouse.move(5, 5); await sleep(150); await p.screenshot({ path: `${shot}-exploded.png` }); }
      await ev(() => DE3D.back());
      await settle(300);
      const back = await ev(() => DE3D.state());
      const cd = Math.max(...Object.keys(before.cam).map(q => Math.abs(before.cam[q] - back.cam[q])));
      const pass = ch && ch.kinds[k] === kinds[k] && st.view === want && extra && back.view === before.view && cd <= 1e-9;
      if (pass) opened++;
      ok(`${part.id}: ${kinds[k]} opens, ${kinds[k] === 'section2d' ? 'highlights exactly the mapped nodes, ' : ''}Back restores camera`, pass, `${st.view}${why ? ' [' + why + ']' : ''}, back Δcam ${cd}`);
      await p.keyboard.press('Escape');
    }
  }
  console.log(`drill-downs: ${opened}/${total} opened and restored`);
  ok('no page errors', errors.length === 0, errors.join(' | '));
  console.log(`${results.filter(r => r.pass).length}/${results.length} checks passed`);
  await p.close();
  return report(`generic-${name}`, results);
}

async function main() {
  await waitKernel();
  const launched = await launchChromium();
  if (!launched) {
    for (const name of ['ls1', 'fourbar', 'single']) {
      console.log('FAIL  chromium launch  — UNAVAILABLE');
      console.log(`COUNTS generic-${name}=0/1`);
    }
    return 1;
  }
  browser = launched.browser;
  let code = 0;
  for (const name of ['ls1', 'fourbar', 'single']) {
    try {
      const status = await runOne(launched.context, name);
      if (status) code = 1;
    } catch (error) {
      console.log(`FAIL  harness  — ${name}: ${error.stack || error.message}`);
      console.log(`COUNTS generic-${name}=0/1`);
      code = 1;
    }
  }
  return code;
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  console.log('COUNTS generic=0/1');
  code = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
}
process.exit(code);
