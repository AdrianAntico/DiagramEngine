// Scene3d part editing. The record stays DiagramEngineScene3D. Editing is off
// until setEditable(true). A nudge writes primitive transforms, not posed world.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { evidenceDir, fileURL, FIXTURES, kernelRequest, launchChromium, loadFixture, report, sleep } from './scene3d_validator.mjs';

const FIXTURE_HASH = '8d7b6a0d6933e60c8c97b02a6b8cc85d83f0ada83200887548cfba7c39d7e4a8';
const OUT = evidenceDir();
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

function component(part, field, axis) {
  return part.geometry.map(g => {
    const t = g.transform || {};
    const arr = t[field] || (field === 'scale' ? [1, 1, 1] : [0, 0, 0]);
    return arr[axis] || 0;
  });
}

async function openScene(launched, htmlPath) {
  const page = await launched.context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(fileURL(htmlPath));
  await page.waitForFunction(() => window.DE3D && DE3D.firstFrameMs != null && DE3D.editState, { timeout: 20000 });
  await page.evaluate(() => { if (DE3D.setPlaying) DE3D.setPlaying(false); });
  await sleep(200);
  return { page, errors };
}

let browsers = [];
async function main() {
  const fixturePath = path.join(FIXTURES, 'fourbar.scene3d.json');
  const fixtureHash = createHash('sha256').update(readFileSync(fixturePath)).digest('hex');
  ok('fourbar fixture hash', fixtureHash === FIXTURE_HASH, fixtureHash);
  const scene = loadFixture('fourbar');
  const compiled = kernelRequest('compileScene3D', scene);
  const html = compiled.status === 0 && typeof compiled.value === 'string' ? compiled.value : '';
  ok('fourbar compiles', !!html, html ? `${Buffer.byteLength(html)} bytes` : (compiled.stderr || '').slice(0, 300));
  if (!html) return report('edit', results);
  const htmlPath = path.join(OUT, 'edit-fourbar.html');
  writeFileSync(htmlPath, html);

  const launch = await launchChromium();
  if (!launch) {
    ok('chromium for editing', false, 'UNAVAILABLE');
    return report('edit', results);
  }
  browsers.push(launch.browser);
  const opened = await openScene(launch, htmlPath);
  const edited = await opened.page.evaluate(() => {
    const part = id => DE3D.spec().parts.find(p => p.id === id);
    const comp = (id, field, axis) => part(id).geometry.map(g => {
      const t = g.transform || {};
      const arr = t[field] || (field === 'scale' ? [1, 1, 1] : [0, 0, 0]);
      return arr[axis] || 0;
    });
    const body = JSON.stringify(DE3D.spec());
    const locked = {
      editable: DE3D.editState().editable,
      button: !!document.getElementById('btnEditMove'),
      nudge: DE3D.nudge(0, 5),
      same: JSON.stringify(DE3D.spec()) === body,
    };
    DE3D.setEditable(true);
    const enabled = { editable: DE3D.editState().editable, tool: DE3D.editState().tool, button: !!document.getElementById('btnEditMove') };
    const idle = DE3D.nudge(0, 5);
    const id = DE3D.parts.slice().sort((a, b) => part(b).geometry.length - part(a).geometry.length)[0];
    DE3D.applyState({ sel: id });
    DE3D.editTool('move');
    const beforeMove = comp(id, 'translate', 0);
    const moved = DE3D.nudge(0, 12);
    const afterMove = comp(id, 'translate', 0);
    const editedSpec = DE3D.spec();
    const undone = DE3D.undoEdit();
    const afterUndo = comp(id, 'translate', 0);
    const redone = DE3D.redoEdit();
    const afterRedo = comp(id, 'translate', 0);
    DE3D.undoEdit();
    DE3D.editTool('rotate');
    const beforeRot = comp(id, 'rotate_deg', 2);
    const rotated = DE3D.nudge(2, 25);
    const afterRot = comp(id, 'rotate_deg', 2);
    DE3D.undoEdit();
    DE3D.editTool('scale');
    const beforeScale = comp(id, 'scale', 0);
    const scaled = DE3D.nudge(0, 2);
    const afterScale = comp(id, 'scale', 0);
    DE3D.undoEdit();
    DE3D.editTool('move');
    DE3D.applyState({ sel: 'base' });
    const baseMat = part('base').material;
    const otherMat = Object.keys(DE3D.spec().materials).find(name => name !== baseMat);
    const label = part('base').label;
    const renamed = DE3D.setPart({ label: 'Ground link', material: otherMat });
    const afterProp = part('base');
    const refused = DE3D.setPart({ material: 'not-a-material' });
    const stillMat = part('base').material;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    const afterKey = part('base');
    const input = document.getElementById('ed-tr0');
    const beforeNumber = comp('base', 'translate', 0);
    const shown = input ? Number(input.value) : null;
    if (input) { input.value = String(shown + 6); input.dispatchEvent(new Event('change', { bubbles: true })); }
    const afterNumber = comp('base', 'translate', 0);
    DE3D.undoEdit();
    let shafts = [...document.querySelectorAll('#edithandles .eh-shaft')].map(node => {
      const x1 = +node.getAttribute('x1'), y1 = +node.getAttribute('y1'), x2 = +node.getAttribute('x2'), y2 = +node.getAttribute('y2');
      return { axis: +node.getAttribute('data-axis'), len: Math.hypot(x2 - x1, y2 - y1), x1, y1, x2, y2 };
    }).sort((a, b) => b.len - a.len);
    const best = shafts[0];
    const beforeDrag = best ? comp('base', 'translate', best.axis) : [];
    if (best && best.len > 8) {
      const stage = document.getElementById('stage').getBoundingClientRect();
      const dx = best.x2 - best.x1, dy = best.y2 - best.y1, len = best.len || 1;
      const start = { x: stage.left + best.x2, y: stage.top + best.y2 };
      const end = { x: start.x + dx / len * 48, y: start.y + dy / len * 48 };
      const knob = document.querySelector(`#edithandles .eh-knob[data-axis="${best.axis}"]`);
      const down = new PointerEvent('pointerdown', { clientX: start.x, clientY: start.y, pointerId: 1, bubbles: true, button: 0, pointerType: 'mouse' });
      knob.dispatchEvent(down);
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: end.x, clientY: end.y, pointerId: 1, bubbles: true, button: 0, pointerType: 'mouse' }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: end.x, clientY: end.y, pointerId: 1, bubbles: true, button: 0, pointerType: 'mouse' }));
    }
    const afterDrag = best ? comp('base', 'translate', best.axis) : [];
    DE3D.applyState({ sel: 'crank' });
    DE3D.setTheta(35);
    DE3D.editTool('move');
    const crankBefore = part('crank');
    const crankSig = JSON.stringify(crankBefore.geometry.map(g => { const copy = Object.assign({}, g); delete copy.transform; return copy; }));
    const crankNudge = DE3D.nudge(1, 4);
    const crankAfter = part('crank');
    const crankSigAfter = JSON.stringify(crankAfter.geometry.map(g => { const copy = Object.assign({}, g); delete copy.transform; return copy; }));
    DE3D.setEditable(false);
    const crankNow = comp('crank', 'translate', 1);
    const lockedAgain = DE3D.nudge(1, 9);
    const crankLocked = comp('crank', 'translate', 1);
    return {
      id, count: part(id).geometry.length, locked, enabled, idle, moved, beforeMove, afterMove, undone, afterUndo, redone, afterRedo,
      rotated, beforeRot, afterRot, scaled, beforeScale, afterScale, renamed, label, otherMat, afterLabel: afterProp.label,
      afterMaterial: afterProp.material, refused, stillMat, afterKeyLabel: afterKey.label, afterKeyMaterial: afterKey.material,
      shown, beforeNumber, afterNumber, beforeDrag, afterDrag, dragAxis: best ? best.axis : null, dragLen: best ? best.len : 0,
      crankNudge, crankSame: crankSig === crankSigAfter, crankWorld: Object.prototype.hasOwnProperty.call(crankAfter, 'world'),
      crankY: crankAfter.geometry.map(g => g.transform.translate[1]), lockedAgain, crankNow, crankLocked, editedSpec,
    };
  });
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  const shifted = (before, after, delta) => same(after, before.map(v => v + delta));
  ok('editing starts off', edited.locked.editable === false && edited.locked.button === false && edited.locked.nudge === false && edited.locked.same === true, JSON.stringify(edited.locked));
  ok('setEditable shows the edit tools', edited.enabled.editable === true && edited.enabled.tool === 'move' && edited.enabled.button === true, JSON.stringify(edited.enabled));
  ok('nudge without a selection does nothing', edited.idle === false, String(edited.idle));
  ok('move adds the same translation to every primitive', edited.count >= 2 && edited.moved === true && shifted(edited.beforeMove, edited.afterMove, 12), `${edited.id} n=${edited.count} ${JSON.stringify(edited.afterMove)}`);
  ok('undo restores the part transform', edited.undone === true && same(edited.afterUndo, edited.beforeMove), JSON.stringify(edited.afterUndo));
  ok('redo writes the translation again', edited.redone === true && shifted(edited.beforeMove, edited.afterRedo, 12), JSON.stringify(edited.afterRedo));
  ok('rotate adds degrees about each primitive origin', edited.rotated === true && shifted(edited.beforeRot, edited.afterRot, 25), JSON.stringify(edited.afterRot));
  ok('scale multiplies each primitive', edited.scaled === true && edited.afterScale.every((v, i) => Math.abs(v - edited.beforeScale[i] * 2) < 1e-6), JSON.stringify(edited.afterScale));
  ok('properties write label and a known material', edited.renamed === true && edited.afterLabel === 'Ground link' && edited.afterMaterial === edited.otherMat, JSON.stringify({ label: edited.afterLabel, material: edited.afterMaterial, other: edited.otherMat }));
  ok('an unknown material is not written', edited.refused === false && edited.stillMat === edited.otherMat, edited.stillMat);
  ok('Ctrl+Z undoes the property edit', edited.afterKeyLabel === edited.label && edited.afterKeyMaterial !== edited.otherMat, JSON.stringify({ label: edited.afterKeyLabel, material: edited.afterKeyMaterial }));
  ok('a number field adds its delta to every primitive', shifted(edited.beforeNumber, edited.afterNumber, 6), `shown ${edited.shown} before ${JSON.stringify(edited.beforeNumber)} after ${JSON.stringify(edited.afterNumber)}`);
  const dragDelta = edited.afterDrag.map((v, i) => v - edited.beforeDrag[i]);
  const dragSame = dragDelta.length > 0 && dragDelta.every(v => Math.abs(v - dragDelta[0]) < 1e-4) && Math.abs(dragDelta[0]) > 1e-3;
  ok('dragging a part axis changes that translation', dragSame, `axis ${edited.dragAxis} len ${edited.dragLen} delta ${JSON.stringify(dragDelta)}`);
  ok('a driven part keeps its geometry and does not store world', edited.crankNudge === true && edited.crankSame === true && edited.crankWorld === false && edited.crankY.every(v => Math.abs(v - 4) < 1e-6), JSON.stringify({ same: edited.crankSame, world: edited.crankWorld, y: edited.crankY }));
  ok('nudge is a no-op when editing is turned off', edited.lockedAgain === false && same(edited.crankLocked, edited.crankNow), JSON.stringify(edited.crankLocked));
  const validated = kernelRequest('validateScene3D', edited.editedSpec);
  ok('edited spec validates', validated.status === 0 && validated.value && validated.value.ok === true, validated.value ? `errors ${validated.value.errors.length}` : (validated.stderr || '').slice(0, 240));
  ok('edit page has no errors', opened.errors.length === 0, opened.errors.join(' | '));
  await opened.page.close();

  const soft = await launchChromium({ webgl: false });
  if (!soft) {
    ok('chromium without WebGL2', false, 'UNAVAILABLE');
    return report('edit', results);
  }
  browsers.push(soft.browser);
  const softOpened = await openScene(soft, htmlPath);
  const softEdit = await softOpened.page.evaluate(() => {
    const probe = document.createElement('canvas');
    DE3D.setEditable(true);
    DE3D.applyState({ sel: 'base' });
    DE3D.editTool('move');
    const before = DE3D.spec().parts.find(p => p.id === 'base').geometry.map(g => (g.transform && g.transform.translate && g.transform.translate[0]) || 0);
    const nudged = DE3D.nudge(0, 8);
    const after = DE3D.spec().parts.find(p => p.id === 'base').geometry.map(g => g.transform.translate[0]);
    const undone = DE3D.undoEdit();
    const restored = DE3D.spec().parts.find(p => p.id === 'base').geometry.map(g => (g.transform && g.transform.translate && g.transform.translate[0]) || 0);
    return { webgl2: !!probe.getContext('webgl2'), renderer: DE3D.renderer, nudged, before, after, undone, restored, fail: !!document.querySelector('#stage .fail') };
  });
  const softShift = softEdit.after.every((v, i) => Math.abs(v - softEdit.before[i] - 8) < 1e-6);
  const softBack = softEdit.restored.every((v, i) => Math.abs(v - softEdit.before[i]) < 1e-6);
  ok('software view edits the same record', softEdit.webgl2 === false && softEdit.renderer === 'software' && softEdit.fail === false && softEdit.nudged === true && softShift && softEdit.undone === true && softBack, JSON.stringify({ renderer: softEdit.renderer, webgl2: softEdit.webgl2, after: softEdit.after }));
  ok('software edit page has no errors', softOpened.errors.length === 0, softOpened.errors.join(' | '));
  await softOpened.page.close();
  const fixtureAfter = createHash('sha256').update(readFileSync(fixturePath)).digest('hex');
  ok('editing does not rewrite the fixture', fixtureAfter === FIXTURE_HASH, fixtureAfter);
  return report('edit', results);
}

let code = 1;
try {
  code = await main();
} catch (error) {
  console.log(`FAIL  harness  — ${error.stack || error.message}`);
  results.push({ name: 'harness', pass: false, detail: error.message });
  code = report('edit', results);
} finally {
  for (const browser of browsers) await browser.close().catch(() => {});
}
process.exit(code);
