
/* ---------------- history + breadcrumbs ---------------- */
const HIST = { stack: [], idx: -1 };
const KEYS = ['view', 'cam', 'sel', 'explode', 'exAsm', 'fade', 'keep', 'focusPart', 'xray', 'theta', 'rpm', 'rate', 'playing', 'view2d', 'focus2d'];
const snap = () => JSON.parse(JSON.stringify(Object.fromEntries(KEYS.map(k => [k, S[k]]))));
let navBusy = false;
// Editing is off until the host calls setEditable. HIST stays view navigation.
let editable = false, editMode = 'move', editDrag = null;
const EDIT_UNDO = [], EDIT_REDO = [], baseHint = ($('#hint') && $('#hint').textContent) || '';
function saveLive() { if (HIST.idx >= 0 && !navBusy) HIST.stack[HIST.idx] = snap(); }
function navigate(fn) { saveLive(); HIST.stack.length = HIST.idx + 1; HIST.stack.push(null); HIST.idx++; navBusy = true; closeChooser();
  fn(() => { navBusy = false; HIST.stack[HIST.idx] = snap(); refreshUI(); }); refreshUI(); }
function restore(s) { closeChooser(); navBusy = true; const from = { explode: S.explode, fade: S.fade };
  Object.assign(S, { sel: s.sel, xray: s.xray, rpm: s.rpm, rate: s.rate, playing: s.playing, theta: s.theta, focus2d: s.focus2d, view2d: s.view2d, focusPart: s.focusPart });
  if (s.view === '2d') { Object.assign(S, { cam: { ...s.cam }, explode: s.explode, fade: s.fade, exAsm: s.exAsm, keep: s.keep.slice(), view: '2d' }); show2D();
    requestAnimationFrame(() => requestAnimationFrame(() => { navBusy = false; refreshUI(); announce(crumbsOf().map(c => c.label).join(' › ')); })); return; }
  hide2D(); S.view = s.view; const keepUnion = [...new Set([...S.keep, ...s.keep])], exTarget = s.exAsm;
  if (s.exAsm) S.exAsm = s.exAsm; S.keep = from.fade > 0 && s.fade > 0 ? s.keep.slice() : (s.fade > 0 ? s.keep.slice() : S.keep);
  tween(520, k => { const t = ease(k); S.explode = from.explode + (s.explode - from.explode) * t; S.fade = from.fade + (s.fade - from.fade) * t; },
    () => { S.explode = s.explode; S.fade = s.fade; S.exAsm = exTarget; S.keep = s.keep.slice(); });
  camTween(s.cam, 560, () => { S.cam = { ...s.cam }; navBusy = false; refreshUI(); }); refreshUI(); announce(crumbsOf().map(c => c.label).join(' › ')); }
function back() { if (HIST.idx <= 0) return; saveLive(); HIST.idx--; restore(HIST.stack[HIST.idx]); }
function forward() { if (HIST.idx >= HIST.stack.length - 1) return; saveLive(); HIST.idx++; restore(HIST.stack[HIST.idx]); }
const rootAsm = SPEC.assemblies.find(a => a.parent === null);
function crumbsOf() { const c = [{ label: rootAsm.label, act: () => goHome() }]; const focus = S.view === '2d' ? (S.focus2d || S.sel) : S.sel;
  if (focus && parts.get(focus)) { for (const a of pathOf(focus).slice(1)) c.push({ label: a.label, act: () => goAssembly(a.id) }); c.push({ label: partLabel(focus), act: () => goPart(focus) }); }
  if (S.view === '2d') c.push({ label: VIEWS.get(S.view2d).title + ' (2D)' }); else if (S.view === 'exploded') c.push({ label: 'Exploded (3D)' }); else if (S.view === 'focus') c.push({ label: 'Focus (3D)' });
  return c; }
function renderCrumbs() { const nav = $('#crumbs'); nav.innerHTML = ''; const cs = crumbsOf();
  cs.forEach((c, i) => { if (i) { const s = document.createElement('span'); s.className = 'sepc'; s.textContent = '›'; nav.appendChild(s); }
    const b = document.createElement('button'); b.textContent = c.label; if (i === cs.length - 1) b.setAttribute('aria-current', 'page'); else b.onclick = c.act; nav.appendChild(b); }); }
function resetTo(done, cam, sel) { S.sel = sel; S.focus2d = null; hide2D(); S.view = '3d'; S.focusPart = null; const f = { e: S.explode, d: S.fade };
  tween(500, k => { const t = ease(k); S.explode = f.e * (1 - t); S.fade = f.d * (1 - t); }, () => { S.explode = 0; S.fade = 0; S.exAsm = null; S.keep = []; }); camTween(cam, undefined, done); }
function goHome() { navigate(done => resetTo(done, homeCam(), null)); }
function goAssembly(aid) { navigate(done => resetTo(done, fitCam(unionBox(asmPartIds(aid).map(i => parts.get(i)))), null)); }
function goPart(id) { for (let i = HIST.idx - 1; i >= 0; i--) { const h = HIST.stack[i]; if (h && h.view === '3d' && h.sel === id) { saveLive(); HIST.idx = i; restore(h); return; } }
  navigate(done => resetTo(done, fitCam(unionBox([parts.get(id)]), S.cam.az, S.cam.el, 1.6), id)); }

/* ---------------- drill-down targets ---------------- */
function go2D(id, viewId) { const v = VIEWS.get(viewId); navigate(done => { S.focus2d = id; S.sel = id; S.view2d = viewId; announce(`Opening ${v.title} with ${partLabel(id)} highlighted`);
  const cam = v.camera ? camFrom(v.camera) : camFrom('home'); if (!v.camera) { cam.az = 0; cam.el = 0; }
  camTween(cam, REDUCED ? 0 : 650, () => { S.view = '2d'; show2D();
    // done() is what callers treat as "the sheet is ready to capture". The
    // opacity is already final, but a hidden host embeds the picture from the
    // frame that has been presented. Waiting two frames lets that picture
    // include the sheet instead of the 3D view from the frame before it.
    requestAnimationFrame(() => requestAnimationFrame(done)); }); }); }
function explodedCam(d) { const e0 = S.explode, a0 = S.exAsm; S.explode = 1; S.exAsm = d.assembly; EXSET = exSet();
  const cam = d.camera ? camFrom(d.camera, asmPartIds(d.assembly).map(i => parts.get(i))) : fitCam(unionBox(asmPartIds(d.assembly).map(i => parts.get(i))), S.cam.az + 0.12, Math.max(0.2, S.cam.el), 0.95);
  S.explode = e0; S.exAsm = a0; EXSET = exSet(); return cam; }
function goExploded(id, d) { navigate(done => { hide2D(); const cam = explodedCam(d); S.view = 'exploded'; S.sel = id; S.focusPart = null; const f0 = S.fade;
  if (S.exAsm !== d.assembly) S.explode = 0; S.exAsm = d.assembly; S.keep = asmPartIds(d.assembly); const e0 = S.explode; announce(`Exploded ${partLabel(d.assembly)}`);
  tween(600, k => { S.fade = f0 + (1 - f0) * ease(k); });
  camTween(cam, 700, () => tween(900, k => { S.explode = e0 + (1 - e0) * k; }, () => { S.explode = 1; S.fade = 1; done(); })); }); }
function goFocus(id, d) { navigate(done => { hide2D(); S.view = 'focus'; S.sel = id; S.focusPart = id; S.keep = [id]; S.explode = 0; S.exAsm = null; const f0 = S.fade; announce(`Focus on ${partLabel(id)}`);
  const cam = d.camera ? camFrom(d.camera) : fitCam(unionBox([parts.get(id)]), S.cam.az, S.cam.el, 1.5);
  tween(600, k => { S.fade = f0 + (1 - f0) * ease(k); }, () => { S.fade = 1; }); camTween(cam, 700, done); }); }
function choose(d, id) { closeChooser(); if (d.kind === 'section2d') go2D(id, d.view); else if (d.kind === 'exploded') { if (S.view === 'exploded' && S.exAsm === d.assembly && S.explode >= 1) { S.sel = id; refreshUI(); } else goExploded(id, d); } else goFocus(id, d); }

/* ---------------- 2D page ---------------- */
const page2d = $('#page2d');
function show2D() { if (S2.view !== S.view2d) build2D(VIEWS.get(S.view2d)); page2d.hidden = false; update2D(); apply2DHighlight();
  // Opacity is applied now, with no transition. A deferred fade stays on the
  // first keyframe, which is still transparent, when no later frame is painted.
  page2d.style.transition = 'none'; page2d.style.opacity = '1'; page2d.classList.add('show'); dirty = true;
  $('#hint').style.display = 'none'; $('#inspector').hidden = true; $('#tip').style.display = 'none'; }
function hide2D() { page2d.classList.remove('show'); page2d.style.transition = 'none'; page2d.style.opacity = '0'; dirty = true;
  setTimeout(() => { if (S.view !== '2d') { page2d.hidden = true; page2d.style.opacity = ''; page2d.style.transition = ''; } }, 300); $('#hint').style.display = ''; }
function apply2DHighlight() { const v = VIEWS.get(S.view2d), ents = counterparts(S.focus2d, v.id), hi = new Set(ents.flatMap(e => e.nodes));
  sheet.querySelectorAll('[data-node]').forEach(n => n.classList.toggle('hi', hi.has(n.dataset.node))); sheet.classList.toggle('focus', hi.size > 0);
  for (const c of S2.callouts) c.t.style.fill = c.nodes.some(n => hi.has(n)) ? 'var(--sel)' : '';
  $('#mapcard').innerHTML = `<h2>${v.title}</h2><div class="meta">View <code>${v.id}</code>${v.subtitle ? ' · ' + v.subtitle : ''}</div>
   <div style="font-weight:600;margin-top:6px">Highlighted: ${partLabel(S.focus2d)}</div>
   <div class="meta">3D part <code>${S.focus2d}</code> → ${hi.size} node${hi.size === 1 ? '' : 's'} via counterpart_map</div>
   <ul>${ents.flatMap(e => e.nodes.map(n => `<li><code>${n}</code><span class="ok">✓ in view</span></li>`)).join('')}</ul>
   <p>Highlights come only from the explicit counterpart_map. Equal ids mean nothing; parts without an entry get no 2D option.</p>
   <div class="meta">Map: ${CMAP_OK ? `<span class="ok">✓ ${CMAP.length} entries resolve</span>` : '<span class="bad">✗ invalid, 2D links disabled</span>'}</div>
   <p>Click any shape to see which 3D part it maps to.</p><div id="nodePick"></div>
   <div style="display:flex;gap:6px;margin-top:10px"><button class="btn primary" id="btnTo3d">Back to 3D</button></div>`;
  $('#btnTo3d').onclick = back; }
function on2DNode(nid) { const ps = partsFor(S.view2d, nid), box = $('#nodePick'); if (!box) return;
  if (!ps.length) { box.innerHTML = `<p>Node <code>${nid}</code> has no 3D counterpart, so "View in 3D" is not offered.</p>`; return; }
  S.focus2d = ps[0]; apply2DHighlight(); const b2 = $('#nodePick');
  b2.innerHTML = `<p>Node <code>${nid}</code> ↔ ${ps.map(p => `<code>${p}</code>`).join(', ')}</p>` + ps.map(p => `<button class="btn" data-p="${p}" style="margin:2px 4px 0 0">View ${partLabel(p)} in 3D</button>`).join('');
  b2.querySelectorAll('button').forEach(b => b.onclick = () => { const id = b.dataset.p; navigate(done => resetTo(done, fitCam(unionBox([parts.get(id)]), (SPEC.cameras.home.az_deg ?? 35) * DEG, (SPEC.cameras.home.el_deg ?? 20) * DEG, 2.2), id)); });
  renderCrumbs(); }

/* ---------------- chooser ---------------- */
const chooserEl = $('#chooser'); let chooserFor = null;
const ICONS = { section2d: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 22h20M7 22V12l7-6 7 6v10"/><circle cx="14" cy="17" r="3"/><path d="M14 6v14" stroke-dasharray="2 1.5"/></svg>',
  exploded: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="10" y="11" width="8" height="6" rx="1"/><path d="M14 3v5M14 20v5M3 14h5M20 14h5"/><path d="m12 5 2-2 2 2M12 23l2 2 2-2M5 12l-2 2 2 2M23 12l2 2-2 2"/></svg>',
  focus: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="14" cy="14" r="5"/><path d="M4 9V4h5M24 9V4h-5M4 19v5h5M24 19v5h-5"/></svg>' };
function openChooser(id, x, y) { chooserFor = id; const pt = parts.get(id), ts = drillTargets(id);
  let h = `<h3>${pt.label}</h3><div class="sub">${pt.kind || ''}${pt.kind ? ' · ' : ''}<code style="font:11px var(--mono)">${id}</code></div>`;
  if (!ts.length) h += `<div class="none">No drill-down targets are declared for this part.</div>`;
  ts.forEach((d, i) => { h += `<button class="opt" data-i="${i}"><span class="ic">${ICONS[d.kind]}</span><span><b>${targetLabel(d, id)}</b><small>${targetNote(d, id)}</small></span><span class="k">${i + 1}</span></button>`; });
  h += `<div class="foot"><span>${ts.length ? 'Enter or 1–' + ts.length : ''}</span><span>Esc to close</span></div>`;
  chooserEl.innerHTML = h; chooserEl.style.display = 'block';
  const sw = $('#stage').clientWidth, sh = $('#stage').clientHeight, cw = chooserEl.offsetWidth, ch = chooserEl.offsetHeight;
  let px_ = x + 22, py = y - 30; if (px_ + cw > sw - 300 && x - cw - 22 > 8) px_ = x - cw - 22; px_ = Math.max(8, Math.min(sw - cw - 8, px_)); py = Math.max(8, Math.min(sh - ch - 80, py));
  chooserEl.style.left = px_ + 'px'; chooserEl.style.top = py + 'px';
  chooserEl.querySelectorAll('.opt').forEach(b => b.onclick = () => choose(ts[+b.dataset.i], id));
  const f = chooserEl.querySelector('.opt'); if (f) f.focus({ preventScroll: true });
  announce(`${pt.label}: ${ts.length} drill-down option${ts.length === 1 ? '' : 's'}: ${ts.map(d => targetLabel(d, id)).join(', ')}`); }
function closeChooser() { chooserEl.style.display = 'none'; chooserFor = null; }

/* ---------------- selection, inspector, tree ---------------- */
function select(id) { S.sel = id; dirty = true; refreshUI(); if (id) announce(`Selected ${partLabel(id)}`); }
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderInspector() { const el = $('#inspector'); if (!S.sel || S.view === '2d') { el.hidden = true; placeHandles(); return; } const id = S.sel, pt = parts.get(id);
  const cps = counterparts(id), nn = cps.reduce((a, e) => a + e.nodes.length, 0), rows = pt.specs || [], path = pathOf(id).map(a => a.label).join(' › '), j = DRIVER.get(id), ts = drillTargets(id);
  const meshNote = pt.geometry.some(g => g.type === 'mesh' && !(g.geometry && g.geometry.positions && g.geometry.indices)) ? '<div class="meta">Mesh file is not loaded. The drawing shows the reserved bounds in the part material.</div>' : '';
  const facts = `${rows.length ? `<table>${rows.map(r => `<tr><td>${escH(r.name)}</td><td>${escH(r.value)}${r.unit ? ' ' + escH(r.unit) : ''}</td></tr>`).join('')}</table>` : ''}
   ${j ? `<div class="meta">Driven by joint <code>${j.id}</code> (${j.type})</div>` : ''}
   <div class="meta">2D counterpart: ${nn ? `${nn} node${nn > 1 ? 's' : ''} in ${[...new Set(cps.map(e => e.view))].map(v => `<code>${v}</code>`).join(', ')}` : 'none'}</div>
   ${meshNote}
   <div class="acts">${ts.length ? '<button class="btn primary" id="btnDrill">Drill down…</button>' : ''}<button class="btn" id="btnFitSel">Fit</button></div>`;
  el.hidden = false;
  if (!editable) el.innerHTML = `<h2>${escH(pt.label)}</h2><div class="meta">${escH(pt.kind || '')}${pt.kind ? ' · ' : ''}<code>${id}</code></div><div class="meta">${escH(path)}</div>
   ${pt.description ? `<p>${escH(pt.description)}</p>` : ''}
   ${facts}`;
  else {
    const sp = specById(id), mats = Object.keys(SPEC.materials), t = (sp.geometry[0] && sp.geometry[0].transform) || {};
    const tr = t.translate || [0, 0, 0], ro = t.rotate_deg || [0, 0, 0], sc = t.scale || [1, 1, 1];
    const nums = (key, arr) => [0, 1, 2].map(a => `<input id="ed-${key}${a}" data-k="${key}" data-a="${a}" inputmode="decimal" value="${escH(formatEditNum(arr[a]))}" aria-label="${key} ${'XYZ'[a]}">`).join('');
    el.innerHTML = `<h2>Edit part</h2><div class="meta"><code>${id}</code> · ${escH(path)}</div>
      <label class="fld"><span>Label</span><input id="ed-label" value="${escH(sp.label || '')}"></label>
      <label class="fld"><span>Kind</span><input id="ed-kind" value="${escH(sp.kind || '')}"></label>
      <label class="fld"><span>Description</span><textarea id="ed-desc">${escH(sp.description || '')}</textarea></label>
      <label class="fld"><span>Material</span><select id="ed-mat">${mats.map(m => `<option value="${escH(m)}"${m === sp.material ? ' selected' : ''}>${escH(m)}</option>`).join('')}</select></label>
      <div class="edit-grid"><b>Move</b>${nums('tr', tr)}</div>
      <div class="edit-grid"><b>Rotate</b>${nums('ro', ro)}</div>
      <div class="edit-grid"><b>Scale</b>${nums('sc', sc)}</div>
      <div class="meta">Part axes. Move adds the same translation to every primitive. Rotation is about each primitive's own origin.</div>
      ${facts}`;
    $('#ed-label').onchange = () => setPart({ label: $('#ed-label').value });
    $('#ed-kind').onchange = () => setPart({ kind: $('#ed-kind').value });
    $('#ed-desc').onchange = () => setPart({ description: $('#ed-desc').value });
    $('#ed-mat').onchange = () => setPart({ material: $('#ed-mat').value });
    el.querySelectorAll('.edit-grid input').forEach(input => { input.onchange = () => commitEditNumber(input.dataset.k, +input.dataset.a, input.value); });
  }
  if (ts.length) $('#btnDrill').onclick = () => { const c = centroidScreen(id); openChooser(id, c[0], c[1]); }; $('#btnFitSel').onclick = fitSelection; placeHandles(); }
function centroidScreen(id) { const b = partBox(parts.get(id)); const p = project(b.c); return [p[0], p[1]]; }
function buildTree() { const ul = $('#tree'); ul.innerHTML = ''; const kids = pid => SPEC.assemblies.filter(a => a.parent === pid);
  const mk = (item, isPart, level) => { const li = document.createElement('li'); li.setAttribute('role', 'treeitem'); li.tabIndex = -1; li.dataset.id = item.id; li.setAttribute('aria-level', level);
    const row = document.createElement('div'); row.className = 'row'; const sub = isPart ? [] : kids(item.id), ps = isPart ? [] : SPEC.parts.filter(p => p.parent === item.id);
    if (!isPart) li.setAttribute('aria-expanded', item.parent === null || item.expanded ? 'true' : 'false');
    const sw = isPart ? `<span class="sw" style="background:rgb(${srgb(MAT[parts.get(item.id).pieces[0].mat].c).map(v => Math.round(v * 255)).join(',')})"></span>` : '';
    row.innerHTML = `<span class="tw">${isPart ? '' : '▾'}</span>${sw}<span>${escH(item.label)}</span>${isPart ? '' : `<span class="cnt">${asmPartIds(item.id).length}</span>`}`;
    li.appendChild(row); li.setAttribute('aria-selected', 'false');
    row.onclick = () => { focusTree(li); if (isPart) { if (S.view === '2d') return; select(item.id); } else toggle(li); };
    if (!isPart) { const g = document.createElement('ul'); g.setAttribute('role', 'group'); sub.forEach(a => g.appendChild(mk(a, false, level + 1))); ps.forEach(p => g.appendChild(mk(p, true, level + 1))); li.appendChild(g); }
    return li; };
  const root = mk(rootAsm, false, 1); root.tabIndex = 0; ul.appendChild(root); $('#partCount').textContent = SPEC.parts.length + ' parts'; syncTwisties(); }
function toggle(li, v) { const e = li.getAttribute('aria-expanded'); if (e === null) return; li.setAttribute('aria-expanded', v === undefined ? String(e !== 'true') : String(v)); syncTwisties(); }
function syncTwisties() { document.querySelectorAll('#tree [aria-expanded]').forEach(li => { li.querySelector(':scope>.row>.tw').textContent = li.getAttribute('aria-expanded') === 'true' ? '▾' : '▸'; }); }
function focusTree(li) { document.querySelectorAll('#tree [role=treeitem]').forEach(n => n.tabIndex = -1); li.tabIndex = 0; li.focus({ preventScroll: false }); }
const visibleItems = () => [...document.querySelectorAll('#tree [role=treeitem]')].filter(li => li.offsetParent !== null);
$('#tree').addEventListener('keydown', e => { const li = e.target.closest('[role=treeitem]'); if (!li) return; const vis = visibleItems(), i = vis.indexOf(li); let h = true;
  if (e.key === 'ArrowDown') { if (vis[i + 1]) focusTree(vis[i + 1]); } else if (e.key === 'ArrowUp') { if (vis[i - 1]) focusTree(vis[i - 1]); }
  else if (e.key === 'ArrowRight') { if (li.getAttribute('aria-expanded') === 'false') toggle(li, true); else if (li.getAttribute('aria-expanded') === 'true' && vis[i + 1]) focusTree(vis[i + 1]); }
  else if (e.key === 'ArrowLeft') { if (li.getAttribute('aria-expanded') === 'true') toggle(li, false); else { const p = li.parentElement.closest('[role=treeitem]'); if (p) focusTree(p); } }
  else if (e.key === 'Enter' || e.key === ' ') { const id = li.dataset.id; if (parts.has(id)) { if (S.view !== '2d') { select(id); if (e.key === 'Enter') { const c = centroidScreen(id); openChooser(id, c[0], c[1]); } } } else toggle(li); }
  else h = false; if (h) { e.preventDefault(); e.stopPropagation(); } });
function syncTreeSel() { document.querySelectorAll('#tree [role=treeitem]').forEach(li => li.setAttribute('aria-selected', String(li.dataset.id === S.sel)));
  if (S.sel) { const li = document.querySelector(`#tree [data-id="${S.sel}"]`); let p = li && li.parentElement.closest('[role=treeitem]'); while (p) { if (p.getAttribute('aria-expanded') === 'false') toggle(p, true); p = p.parentElement.closest('[role=treeitem]'); }
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' }); } }
function refreshUI() { renderCrumbs(); renderInspector(); syncTreeSel(); $('#btnBack').disabled = HIST.idx <= 0; $('#btnFwd').disabled = HIST.idx >= HIST.stack.length - 1;
  $('#btnXray').setAttribute('aria-pressed', String(S.xray)); updateTransport(); syncEditTools(); dirty = true; }
const live = $('#live'); function announce(s) { live.textContent = s; }

/* ---------------- overlays ---------------- */
function updateOverlays() { const ov = $('#overlay'), lab = $('#labels'); let svg = '', html = '';
  const leader = (id, text, sub, cls, dx, dy) => { const c = centroidScreen(id); if (c[0] < -50 || c[1] < -50 || c[0] > W + 50 || c[1] > H + 50) return;
    const rEdge = W - 200 - ($('#inspector').hidden ? 0 : 236), lx = Math.max(8, Math.min(rEdge, c[0] + dx)), ly = Math.max(40, Math.min(H - 90, c[1] + dy)), col = cls === 'sel' ? 'sel' : 'muted';
    svg += `<line x1="${c[0]}" y1="${c[1]}" x2="${lx}" y2="${ly}" stroke="var(--${col})" stroke-width="1.2"/><circle cx="${c[0]}" cy="${c[1]}" r="3.2" fill="var(--${col})"/>`;
    html += `<div class="lbl ${cls}" style="left:${lx}px;top:${ly}px"><b>${escH(text)}</b>${sub ? `<span>${escH(sub)}</span>` : ''}</div>`; };
  if (S.view === 'exploded' && S.explode > 0.9) { let k = 0; const cx = W / 2;
    for (const id of asmPartIds(S.exAsm)) { const pt = parts.get(id); if (!pt.explode_label) continue; const c = centroidScreen(id), left = c[0] < cx; leader(id, pt.explode_label, '', S.sel === id ? 'sel' : 'small', left ? -170 : 70, (k++ % 2 ? 50 : -50)); }
    if (S.sel && !parts.get(S.sel).explode_label) leader(S.sel, partLabel(S.sel), '', 'sel', 70, -70); }
  else if (S.sel && (S.view === '3d' || S.view === 'focus') && !tweens.length) leader(S.sel, partLabel(S.sel), parts.get(S.sel).kind || '', 'sel', 80, -80);
  ov.innerHTML = svg; lab.innerHTML = html; placeHandles(); }
function showTip() { const tip = $('#tip'); const pt = S.hov ? byPick[S.hov] : null;
  if (!pt || !mouse || chooserEl.style.display === 'block' || S.view === '2d') { tip.style.display = 'none'; canvas.classList.remove('hot'); return; }
  canvas.classList.add('hot'); tip.innerHTML = `<b>${escH(pt.label)}</b><span>${escH(pt.kind || pt.id)}${(pt.drill_down || []).length ? ' · click to drill down' : ''}</span>`; tip.style.display = 'block';
  const x = Math.min(mouse[0] + 16, W - tip.offsetWidth - 8), y = Math.min(mouse[1] + 18, H - tip.offsetHeight - 70); tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
const gz = $('#gizmo').getContext('2d');
function drawGizmo() { const { r, u } = camBasis(), c = gz, s = 168 / 84; c.setTransform(s, 0, 0, s, 0, 0); c.clearRect(0, 0, 84, 84);
  const cs = getComputedStyle(document.documentElement), ax = [['X', [1, 0, 0], '#e5534b'], ['Y', [0, 1, 0], '#57ab5a'], ['Z', [0, 0, 1], '#539bf5']];
  c.fillStyle = cs.getPropertyValue('--panel'); c.beginPath(); c.arc(42, 42, 38, 0, 7); c.fill(); c.strokeStyle = cs.getPropertyValue('--line2'); c.stroke();
  const f = V.cross(u, r); const items = ax.map(([n, v, col]) => ({ n, col, x: V.dot(v, r), y: -V.dot(v, u), z: V.dot(v, f) })).sort((a, b) => a.z - b.z);
  for (const it of items) { const ex = 42 + it.x * 26, ey = 42 + it.y * 26; c.strokeStyle = it.col; c.lineWidth = 2; c.globalAlpha = it.z > 0.3 ? 0.55 : 1; c.beginPath(); c.moveTo(42, 42); c.lineTo(ex, ey); c.stroke();
    c.fillStyle = it.col; c.beginPath(); c.arc(ex, ey, 7, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '600 9px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(it.n, ex, ey + 0.5); c.globalAlpha = 1; } }

/* ---------------- transport ---------------- */
const fo = $('#fo');
if (!K) $('#transport').hidden = true;
else { const rr = K.rpm_range || [Math.max(1, Math.round(S.rpm / 4)), Math.round(S.rpm * 8)]; Object.assign($('#rpm'), { min: rr[0], max: rr[1], step: Math.max(1, Math.round((rr[1] - rr[0]) / 200)) });
  const rates = [...new Set([1, 0.25, 0.1, 0.05, 0.025, 0.01, S.rate])].sort((a, b) => b - a); $('#rate').innerHTML = rates.map(r => `<option value="${r}">${r}×</option>`).join('');
  if (K.firing) fo.innerHTML = K.firing.order.map(c => `<i data-c="${c}">${c}</i>`).join(''); else fo.hidden = true; }
function updateTransport() { if (!K) return; $('#ang').textContent = `${(S.theta % 360).toFixed(0).padStart(3, '\u2007')}°` + (CYCLE === 720 ? ` · ${S.theta.toFixed(0).padStart(3, '\u2007')}/720` : '');
  if (K.firing) { const cur = K.firing.order.find(c => { const rel = ((S.theta - FIRE[c]) % CYCLE + CYCLE) % CYCLE; return rel < CYCLE / K.firing.order.length; }); fo.querySelectorAll('i').forEach(i => i.classList.toggle('on', +i.dataset.c === cur)); }
  $('#playIc').innerHTML = S.playing ? '<rect x="3.5" y="2.5" width="3" height="11" rx="1"/><rect x="9.5" y="2.5" width="3" height="11" rx="1"/>' : '<path d="M4 2.5v11l9-5.5z"/>';
  $('#btnPlay').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); $('#rpm').value = S.rpm; $('#rpmv').textContent = `${S.rpm} rpm`; $('#rate').value = String(S.rate); }
$('#btnPlay').onclick = () => { S.playing = !S.playing; updateTransport(); dirty = true; };
$('#rpm').oninput = e => { S.rpm = +e.target.value; updateTransport(); };
$('#rate').onchange = e => { S.rate = +e.target.value; };
$('#btnXray').onclick = () => { S.xray = !S.xray; refreshUI(); announce(S.xray ? 'X-ray on' : 'X-ray off'); };
$('#btnTheme').onclick = () => setTheme(S.theme === 'dark' ? 'light' : 'dark');
function setTheme(t) { S.theme = t; document.documentElement.dataset.theme = t; dirty = true; }
$('#btnFit').onclick = () => { if (S.view === '2d') return; camTween(S.view === 'exploded' ? fitCam(unionBox(asmPartIds(S.exAsm).map(i => parts.get(i)))) : S.view === 'focus' ? fitCam(unionBox([parts.get(S.focusPart)]), S.cam.az, S.cam.el, 1.5) : homeCam()); };
$('#btnBack').onclick = back; $('#btnFwd').onclick = forward;
$('#btnHelp').onclick = () => { $('#help').hidden = !$('#help').hidden; };
$('#help').onclick = e => { if (e.target.id === 'help') $('#help').hidden = true; };
function fitSelection() { if (!S.sel) return camTween(homeCam()); camTween(fitCam(unionBox([parts.get(S.sel)]), S.cam.az, S.cam.el, 1.8)); }

/* ---------------- pointer / wheel / keyboard ---------------- */
const ptrs = new Map(); let drag = null, lastClick = 0;
function orbit(dazRad, delRad) { S.cam.az += dazRad; S.cam.el = Math.max(-1.45, Math.min(1.45, S.cam.el + delRad)); dirty = true; }
function pan(dx, dy) { const { r, u } = camBasis(), k = 2 * S.cam.dist * Math.tan(FOV / 2) / H; const d = V.add(V.sc(r, -dx * k), V.sc(u, dy * k)); S.cam.tx += d[0]; S.cam.ty += d[1]; S.cam.tz += d[2]; dirty = true; }
function zoomAt(x, y, k) { const { e, f, r, u } = camBasis(), t = Math.tan(FOV / 2), nx = (x / W) * 2 - 1, ny = 1 - (y / H) * 2;
  const dir = V.norm(V.add(f, V.add(V.sc(r, nx * t * W / H), V.sc(u, ny * t)))), tgt = [S.cam.tx, S.cam.ty, S.cam.tz];
  const P0 = V.add(e, V.sc(dir, V.dot(V.sub(tgt, e), f) / V.dot(dir, f))); k = Math.max(SCENE.r * 0.12 / S.cam.dist, Math.min(SCENE.r * 14 / S.cam.dist, k));
  const nt = V.add(P0, V.sc(V.sub(tgt, P0), k)); S.cam.tx = nt[0]; S.cam.ty = nt[1]; S.cam.tz = nt[2]; S.cam.dist *= k; dirty = true; }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  drag = { x: e.offsetX, y: e.offsetY, moved: 0, btn: e.button, shift: e.shiftKey, pinch: null };
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; drag.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; drag.moved = 99; }
  $('#tip').style.display = 'none'; });
canvas.addEventListener('pointermove', e => { const x = e.offsetX, y = e.offsetY; mouse = [x, y]; if (!drag) { pendingHover = true; return; } ptrs.set(e.pointerId, [x, y]);
  if (ptrs.size === 2 && drag.pinch) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    zoomAt(c[0], c[1], drag.pinch.d / Math.max(1, d)); pan(c[0] - drag.pinch.c[0], c[1] - drag.pinch.c[1]); drag.pinch = { d, c }; return; }
  const dx = x - drag.x, dy = y - drag.y; drag.x = x; drag.y = y; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.moved < 4) return; canvas.classList.add('drag'); if (S.hov) S.hov = 0;
  if (drag.btn === 2 || drag.btn === 1 || drag.shift || e.shiftKey) pan(dx, dy); else orbit(-dx * 0.006, dy * 0.006); });
canvas.addEventListener('pointerup', e => { ptrs.delete(e.pointerId); canvas.classList.remove('drag'); if (!drag) return; const d = drag; if (ptrs.size) return; drag = null;
  if (d.moved < 4 && d.btn === 0) { const now = performance.now(), x = e.offsetX, y = e.offsetY;
    if (now - lastClick < 320) { lastClick = 0; const pt = pickAt(x, y); if (pt) { S.sel = pt.id; closeChooser(); fitSelection(); refreshUI(); } else $('#btnFit').click(); return; }
    lastClick = now; const pt = pickAt(x, y);
    if (pt) { select(pt.id); openChooser(pt.id, x, y); } else { closeChooser(); if (S.sel) { S.sel = null; refreshUI(); } } }
  pendingHover = true; });
canvas.addEventListener('pointerleave', () => { mouse = null; if (S.hov) { S.hov = 0; dirty = true; } showTip(); });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); }, { passive: false });
window.addEventListener('keydown', e => { const tg = e.target, inForm = tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA');
  if (e.key === '?') { $('#help').hidden = !$('#help').hidden; return; }
  if (e.key === 'Escape') { if (!$('#help').hidden) $('#help').hidden = true; else if (chooserFor) closeChooser(); else if (S.view !== '3d') back(); else if (S.sel) { S.sel = null; refreshUI(); } return; }
  if (chooserFor && /^[1-9]$/.test(e.key)) { const ts = drillTargets(chooserFor), t = ts[+e.key - 1]; if (t) choose(t, chooserFor); e.preventDefault(); return; }
  if (e.altKey && e.key === 'ArrowLeft') { back(); e.preventDefault(); return; } if (e.altKey && e.key === 'ArrowRight') { forward(); e.preventDefault(); return; }
  if (editable && !inForm && (e.ctrlKey || e.metaKey) && !e.altKey) {
    const low = e.key.toLowerCase();
    if (low === 'z') { if (e.shiftKey) redoEdit(); else undoEdit(); e.preventDefault(); return; }
    if (low === 'y') { redoEdit(); e.preventDefault(); return; }
  }
  if (inForm || (tg && tg.closest && tg.closest('#tree'))) return;
  if (e.key === 'Backspace') { back(); e.preventDefault(); return; }
  if (e.key === ' ' && !(tg && tg.tagName === 'BUTTON')) { if (K) { S.playing = !S.playing; updateTransport(); } e.preventDefault(); return; }
  if (S.view === '2d') return;
  if (editable && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const low = e.key.toLowerCase();
    if (low === 'g' || low === 'r' || low === 's') { chooseEditTool(low === 'g' ? 'move' : low === 'r' ? 'rotate' : 'scale'); e.preventDefault(); return; }
  }
  const st = 15 * DEG; let h = true;
  if (e.key === 'ArrowLeft') e.shiftKey ? pan(-40, 0) : orbit(st, 0); else if (e.key === 'ArrowRight') e.shiftKey ? pan(40, 0) : orbit(-st, 0);
  else if (e.key === 'ArrowUp') e.shiftKey ? pan(0, -40) : orbit(0, st); else if (e.key === 'ArrowDown') e.shiftKey ? pan(0, 40) : orbit(0, -st);
  else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 0.85); else if (e.key === '-' || e.key === '_') zoomAt(W / 2, H / 2, 1 / 0.85);
  else if (e.key === 'Home') $('#btnFit').click(); else if (e.key === 'f' || e.key === 'F') fitSelection();
  else if (e.key === 'x' || e.key === 'X') $('#btnXray').click(); else if (e.key === 't' || e.key === 'T') $('#btnTheme').click();
  else if (e.key === 'Enter' && S.sel && !(tg && tg.tagName === 'BUTTON')) { const c = centroidScreen(S.sel); openChooser(S.sel, c[0], c[1]); }
  else h = false; if (h) e.preventDefault(); });
new ResizeObserver(() => { dirty = true; }).observe($('#stage'));

/* ---------------- part editing (off until the host enables it) ---------------- */
function specById(id) { for (const p of SPEC.parts) if (p.id === id) return p; return null; }
function refreshLocals(pt) { if (!pt) return; for (const pc of pt.pieces) if (pc.geom) pc.local = primLocal(pc.geom); }
function syncPieceMats(pt, sp) { for (const pc of pt.pieces) pc.mat = (pc.geom && pc.geom.material) || sp.material || '__reserve'; }
function awayFromZero(v) { if (!Number.isFinite(v) || Math.abs(v) < 1e-4) return v < 0 ? -1e-4 : 1e-4; return v; }
function formatEditNum(v) { if (!Number.isFinite(+v)) return '0'; return String(Math.round(+v * 1000) / 1000); }
function ensureTransform(g) {
  if (!g.transform || typeof g.transform !== 'object' || Array.isArray(g.transform)) g.transform = {};
  const t = g.transform;
  if (!Array.isArray(t.translate) || t.translate.length !== 3) t.translate = [0, 0, 0];
  if (!Array.isArray(t.rotate_deg) || t.rotate_deg.length !== 3) t.rotate_deg = [0, 0, 0];
  if (!Array.isArray(t.scale) || t.scale.length !== 3) t.scale = [1, 1, 1];
  return t;
}
function partEditSnap(id) { const sp = specById(id); return { id, label: sp.label, kind: sp.kind, description: sp.description, material: sp.material, transforms: sp.geometry.map(g => g.transform ? JSON.parse(JSON.stringify(g.transform)) : null) }; }
function pushEdit() { if (!S.sel) return; EDIT_UNDO.push(partEditSnap(S.sel)); if (EDIT_UNDO.length > 80) EDIT_UNDO.shift(); EDIT_REDO.length = 0; }
function publishEdit() { if (editable) console.log('DE3D-EDIT'); }
function syncTreePart(pt) {
  const li = document.querySelector(`#tree [data-id="${pt.id}"]`); if (!li) return;
  const row = li.querySelector(':scope > .row'); if (!row) return;
  const spans = [...row.querySelectorAll(':scope > span')].filter(s => !s.classList.contains('tw') && !s.classList.contains('sw') && !s.classList.contains('cnt'));
  if (spans[0]) spans[0].textContent = pt.label;
  const sw = row.querySelector(':scope > .sw'), mat = pt.pieces[0] && MAT[pt.pieces[0].mat];
  if (sw && mat) sw.style.background = `rgb(${srgb(mat.c).map(v => Math.round(v * 255)).join(',')})`;
}
function applyPartSnap(snap) {
  const sp = specById(snap.id), pt = parts.get(snap.id); if (!sp || !pt) return;
  sp.label = snap.label; pt.label = snap.label;
  if (snap.kind) sp.kind = snap.kind; else delete sp.kind; pt.kind = sp.kind;
  if (snap.description) sp.description = snap.description; else delete sp.description; pt.description = sp.description;
  sp.material = snap.material; pt.material = snap.material;
  sp.geometry.forEach((g, i) => { const saved = snap.transforms[i]; if (saved == null) delete g.transform; else g.transform = JSON.parse(JSON.stringify(saved)); });
  syncPieceMats(pt, sp); refreshLocals(pt); S.sel = snap.id; syncTreePart(pt); dirty = true; refreshUI();
}
function undoEdit() { if (!editable || !EDIT_UNDO.length) return false; const snap = EDIT_UNDO.pop(); EDIT_REDO.push(partEditSnap(snap.id)); applyPartSnap(snap); publishEdit(); return true; }
function redoEdit() { if (!editable || !EDIT_REDO.length) return false; const snap = EDIT_REDO.pop(); EDIT_UNDO.push(partEditSnap(snap.id)); applyPartSnap(snap); publishEdit(); return true; }
function syncEditTools() {
  for (const [name, id] of [['move', 'btnEditMove'], ['rotate', 'btnEditRotate'], ['scale', 'btnEditScale']]) {
    const btn = document.getElementById(id); if (btn) btn.setAttribute('aria-pressed', String(name === editMode));
  }
  const undo = document.getElementById('btnEditUndo'), redo = document.getElementById('btnEditRedo');
  if (undo) undo.disabled = !EDIT_UNDO.length; if (redo) redo.disabled = !EDIT_REDO.length;
}
function syncHint() {
  const hint = $('#hint'); if (!hint) return;
  hint.textContent = editable ? `Drag a part axis to ${editMode === 'rotate' ? 'rotate' : editMode === 'scale' ? 'scale' : 'move'} · G R S switch tools · Ctrl+Z undoes the edit` : baseHint;
}
function chooseEditTool(name) {
  if (!editable) return editMode;
  if (name === 'move' || name === 'rotate' || name === 'scale') editMode = name;
  syncEditTools(); syncHint(); placeHandles(); return editMode;
}
function ensureEditChrome() {
  if (!document.getElementById('editTools')) {
    const wrap = document.createElement('span'); wrap.id = 'editTools'; wrap.className = 'edit-tools';
    wrap.innerHTML = `<span class="vsep"></span><button class="btn" id="btnEditMove" type="button" title="Move (G)">Move</button><button class="btn" id="btnEditRotate" type="button" title="Rotate (R)">Rotate</button><button class="btn" id="btnEditScale" type="button" title="Scale (S)">Scale</button><button class="btn" id="btnEditUndo" type="button" title="Undo edit (Ctrl+Z)">Undo</button><button class="btn" id="btnEditRedo" type="button" title="Redo edit (Ctrl+Y)">Redo</button>`;
    const actions = document.querySelector('.actions'), help = document.getElementById('btnHelp');
    actions.insertBefore(wrap, help);
    $('#btnEditMove').onclick = () => chooseEditTool('move'); $('#btnEditRotate').onclick = () => chooseEditTool('rotate');
    $('#btnEditScale').onclick = () => chooseEditTool('scale'); $('#btnEditUndo').onclick = () => undoEdit(); $('#btnEditRedo').onclick = () => redoEdit();
  }
  if (!document.getElementById('edit-help')) {
    const table = document.querySelector('#help table');
    if (table) { const body = document.createElement('tbody'); body.id = 'edit-help'; body.innerHTML = '<tr><td>Move, rotate, scale</td><td><kbd>G</kbd> <kbd>R</kbd> <kbd>S</kbd> · drag the part axes</td></tr><tr><td>Undo / redo edit</td><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> · <kbd>Ctrl</kbd>+<kbd>Y</kbd></td></tr>'; table.appendChild(body); }
  }
  syncEditTools();
}
function applyEditable(on) {
  editable = !!on;
  if (editable) ensureEditChrome();
  else {
    const tools = document.getElementById('editTools'); if (tools) tools.remove();
    const help = document.getElementById('edit-help'); if (help) help.remove();
    const layer = document.getElementById('edithandles'); if (layer) layer.remove();
    editDrag = null;
  }
  syncHint(); refreshUI();
}
function setPart(patch) {
  if (!editable || !S.sel || !patch || typeof patch !== 'object') return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  if ('label' in patch && !String(patch.label).trim()) return false;
  if ('material' in patch && !(String(patch.material) in SPEC.materials)) return false;
  const next = {};
  if ('label' in patch && String(patch.label) !== sp.label) next.label = String(patch.label);
  if ('kind' in patch && String(patch.kind).trim() !== (sp.kind || '')) next.kind = String(patch.kind).trim();
  if ('description' in patch && String(patch.description).trim() !== (sp.description || '')) next.description = String(patch.description).trim();
  if ('material' in patch && String(patch.material) !== sp.material) next.material = String(patch.material);
  if (!Object.keys(next).length) return false;
  pushEdit();
  if ('label' in next) { sp.label = next.label; pt.label = next.label; }
  if ('kind' in next) { if (next.kind) sp.kind = next.kind; else delete sp.kind; pt.kind = sp.kind; }
  if ('description' in next) { if (next.description) sp.description = next.description; else delete sp.description; pt.description = sp.description; }
  if ('material' in next) { sp.material = next.material; pt.material = next.material; syncPieceMats(pt, sp); }
  syncTreePart(pt); dirty = true; refreshUI(); publishEdit(); return true;
}
function commitEditNumber(key, axis, raw) {
  if (!editable || !S.sel || axis < 0 || axis > 2) return false;
  const value = Number(raw); if (!Number.isFinite(value)) return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  const field = key === 'tr' ? 'translate' : key === 'ro' ? 'rotate_deg' : key === 'sc' ? 'scale' : '';
  if (!field) return false;
  const cur = ((sp.geometry[0] && sp.geometry[0].transform) || {})[field] || (field === 'scale' ? [1, 1, 1] : [0, 0, 0]);
  const next = field === 'scale' ? awayFromZero(value) : value, delta = next - (cur[axis] || 0);
  if (Math.abs(delta) < 1e-9) return false;
  pushEdit();
  for (const g of sp.geometry) { const t = ensureTransform(g); if (field === 'scale') t.scale[axis] = awayFromZero((t.scale[axis] || 1) + delta); else t[field][axis] += delta; }
  refreshLocals(pt); dirty = true; publishEdit(); syncEditNumbers(); syncEditTools(); return true;
}
function nudgePart(axis, amount) {
  if (!editable || !S.sel || S.view === '2d') return false;
  const ax = axis | 0, delta = +amount;
  if (ax < 0 || ax > 2 || !Number.isFinite(delta) || delta === 0) return false;
  if (editMode === 'scale' && Math.abs(delta - 1) < 1e-12) return false;
  const sp = specById(S.sel), pt = parts.get(S.sel); if (!sp || !pt) return false;
  pushEdit();
  for (const g of sp.geometry) {
    const t = ensureTransform(g);
    if (editMode === 'move') t.translate[ax] += delta;
    else if (editMode === 'rotate') t.rotate_deg[ax] += delta;
    else t.scale[ax] = awayFromZero(t.scale[ax] * delta);
  }
  refreshLocals(pt); dirty = true; refreshUI(); publishEdit(); return true;
}
function syncEditNumbers() {
  if (!editable || !S.sel) return;
  const sp = specById(S.sel); if (!sp || !sp.geometry[0]) return;
  const t = sp.geometry[0].transform || {};
  const groups = { tr: t.translate || [0, 0, 0], ro: t.rotate_deg || [0, 0, 0], sc: t.scale || [1, 1, 1] };
  for (const key of Object.keys(groups)) for (let a = 0; a < 3; a++) {
    const input = document.getElementById('ed-' + key + a);
    if (input && document.activeElement !== input) input.value = formatEditNum(groups[key][a]);
  }
}
function stagePoint(e) { const r = $('#stage').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function axisFrame(pt, axis) {
  pose(); const m = partModel(pt), origin = M.xf(m, [0, 0, 0]);
  const raw = [m[axis * 4], m[axis * 4 + 1], m[axis * 4 + 2]], len = Math.hypot(raw[0], raw[1], raw[2]);
  if (len < 1e-8) return null;
  const dir = [raw[0] / len, raw[1] / len, raw[2] / len], o = project(origin), unit = project(V.add(origin, dir));
  const sx = unit[0] - o[0], sy = unit[1] - o[1], px = Math.hypot(sx, sy);
  if (px < 1e-3) return null;
  return { sx: sx / px, sy: sy / px, pxPerUnit: px };
}
function onEditMove(e) {
  if (!editDrag || e.pointerId !== editDrag.pointer) return;
  const p = stagePoint(e), dx = p[0] - editDrag.x, dy = p[1] - editDrag.y;
  if (!editDrag.pushed) {
    if (Math.abs(dx) + Math.abs(dy) < 3) return;
    pushEdit();
    editDrag.starts = specById(editDrag.id).geometry.map(g => JSON.parse(JSON.stringify(ensureTransform(g))));
    editDrag.pushed = true;
  }
  const along = dx * editDrag.frame.sx + dy * editDrag.frame.sy, sp = specById(editDrag.id);
  sp.geometry.forEach((g, i) => {
    const t = g.transform, s0 = editDrag.starts[i];
    if (editMode === 'move') t.translate[editDrag.axis] = s0.translate[editDrag.axis] + along / editDrag.frame.pxPerUnit;
    else if (editMode === 'rotate') t.rotate_deg[editDrag.axis] = s0.rotate_deg[editDrag.axis] + along * 0.45;
    else t.scale[editDrag.axis] = awayFromZero(s0.scale[editDrag.axis] * Math.exp(along / 140));
  });
  refreshLocals(parts.get(editDrag.id)); dirty = true;
}
function onEditUp(e) {
  if (!editDrag || (e && e.pointerId !== editDrag.pointer)) return;
  const pushed = editDrag.pushed; editDrag = null;
  const layer = document.getElementById('edithandles'); if (layer) layer.classList.remove('dragging');
  window.removeEventListener('pointermove', onEditMove); window.removeEventListener('pointerup', onEditUp); window.removeEventListener('pointercancel', onEditUp);
  if (pushed) { publishEdit(); syncEditNumbers(); syncEditTools(); }
}
function onEditDown(e) {
  if (!editable || !S.sel || e.button !== 0 || S.view === '2d') return;
  const axis = +e.currentTarget.getAttribute('data-axis'), pt = parts.get(S.sel), frame = axisFrame(pt, axis);
  if (!frame) return;
  e.preventDefault(); e.stopPropagation();
  const p = stagePoint(e);
  editDrag = { axis, pointer: e.pointerId, x: p[0], y: p[1], frame, id: S.sel, pushed: false, starts: null };
  const layer = document.getElementById('edithandles'); if (layer) layer.classList.add('dragging');
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* A synthetic pointer has no capture. */ }
  window.addEventListener('pointermove', onEditMove); window.addEventListener('pointerup', onEditUp); window.addEventListener('pointercancel', onEditUp);
}
function ensureEditLayer() {
  let el = document.getElementById('edithandles'); if (el) return el;
  el = E('svg', { id: 'edithandles', class: 'overlay edit-handles' });
  const colors = ['#e5534b', '#57ab5a', '#539bf5'];
  for (let a = 0; a < 3; a++) {
    const hit = E('line', { class: 'eh-hit', 'data-axis': String(a), stroke: 'transparent', 'stroke-width': '16' }, el);
    E('line', { class: 'eh-shaft', 'data-axis': String(a), stroke: colors[a], 'stroke-width': '2.5', 'stroke-linecap': 'round' }, el);
    const knob = E('circle', { class: 'eh-knob', 'data-axis': String(a), r: '7', fill: colors[a], stroke: '#fff', 'stroke-width': '1.2' }, el);
    hit.addEventListener('pointerdown', onEditDown); knob.addEventListener('pointerdown', onEditDown);
  }
  const stage = $('#stage'), insp = $('#inspector');
  if (insp && insp.parentNode === stage) stage.insertBefore(el, insp); else stage.appendChild(el);
  return el;
}
function placeHandles() {
  if (!editable || !S.sel || S.view === '2d' || !parts.has(S.sel)) {
    const layer = document.getElementById('edithandles'); if (layer) layer.style.visibility = 'hidden'; return;
  }
  const layer = ensureEditLayer(); layer.style.visibility = 'visible';
  const pt = parts.get(S.sel); pose(); const m = partModel(pt), origin = M.xf(m, [0, 0, 0]), o = project(origin);
  for (let a = 0; a < 3; a++) {
    const raw = [m[a * 4], m[a * 4 + 1], m[a * 4 + 2]], len = Math.hypot(raw[0], raw[1], raw[2]) || 1;
    const dir = [raw[0] / len, raw[1] / len, raw[2] / len], unit = project(V.add(origin, dir));
    const px = Math.hypot(unit[0] - o[0], unit[1] - o[1]) || 1, tip = project(V.add(origin, V.sc(dir, 86 / px)));
    for (const node of layer.querySelectorAll(`[data-axis="${a}"]`)) {
      if (node.tagName.toLowerCase() === 'circle') { node.setAttribute('cx', tip[0]); node.setAttribute('cy', tip[1]); }
      else { node.setAttribute('x1', o[0]); node.setAttribute('y1', o[1]); node.setAttribute('x2', tip[0]); node.setAttribute('y2', tip[1]); }
    }
  }
  syncEditNumbers();
}

/* ---------------- init ---------------- */
$('#t1').textContent = SPEC.meta.title; $('#t2').textContent = SPEC.meta.subtitle || 'DiagramEngine 3D';
canvas.dataset.renderer = SOFT ? 'software' : 'webgl2';
if (!CMAP_OK) announce('2D views unavailable: counterpart_map does not resolve');
buildTree(); resize(); S.cam = homeCam(); HIST.stack = [snap()]; HIST.idx = 0; refreshUI(); render();
requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });

/* ---------------- test / automation surface ---------------- */
window.DE3D = {
  get firstFrameMs() { return firstFrameMs; }, tris: TRIS, parts: [...parts.keys()], spec: () => JSON.parse(JSON.stringify(SPEC)),
  state: () => JSON.parse(JSON.stringify({ ...S, histIdx: HIST.idx, histLen: HIST.stack.length })),
  centroid: id => centroidScreen(id), project: p => project(p).slice(0, 2), pick: (x, y) => { const t = performance.now(); const p = pickAt(x, y); return { id: p ? p.id : null, ms: performance.now() - t }; },
  renderer: SOFT ? 'software' : 'webgl2',
  colorAt(x, y) {
    render();
    if (SOFT) {
      const fx = Math.min(canvas.width - 1, Math.max(0, Math.floor(x * canvas.width / Math.max(W, 1))));
      const fy = Math.min(canvas.height - 1, Math.max(0, Math.floor(y * canvas.height / Math.max(H, 1))));
      const o = (fy * canvas.width + fx) * 4;
      return [softColor[o], softColor[o + 1], softColor[o + 2], softColor[o + 3]];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(Math.floor(x * DPR), Math.floor(canvas.height - y * DPR - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [px[0], px[1], px[2], px[3]];
  },
  chooser: () => chooserFor ? { part: chooserFor, options: [...chooserEl.querySelectorAll('.opt b')].map(b => b.textContent), kinds: drillTargets(chooserFor).map(t => t.kind) } : null,
  highlighted2D: () => [...sheet.querySelectorAll('[data-node].hi')].map(n => n.dataset.node).sort(),
  counterparts: (id, v) => counterparts(id, v), partsFor, drillTargets: id => drillTargets(id).map(t => t.kind),
  back, forward, setPlaying(v) { S.playing = v; updateTransport(); }, setTheta(t) { S.theta = t; dirty = true; updateTransport(); },
  setTheme, xf: (id, p) => { pose(); return M.xf(partModel(parts.get(id)), p); }, busy: () => tweens.length > 0 || navBusy, worldBox: id => partBox(parts.get(id)),
  slider: (jid, th) => sliderEval(JBY.get(jid), th), fourBar: (jid, th) => fourBarEval(JBY.get(jid), th), joints: () => JOINTS.map(j => ({ id: j.id, type: j.type })),
  firing: () => K && K.firing ? K.firing.order.map(c => { const j = JOINTS.find(x => x.cylinder === c), cr = JBY.get(j.crank); return { c, slot: FIRE[c], tdc: ((((j.axis_deg - j.pin_phase_deg) * dsg(cr) - (cr.phase_deg || 0)) / (cr.ratio ?? 1)) % 360 + 360) % 360 }; }) : [],
  frameTimes: () => ftimes.slice(), renderOnce: () => { const t = performance.now(); render(); if (!SOFT) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; },
  applyState(s) { if (!s || typeof s !== 'object') return; if (s.cam) S.cam = Object.assign(S.cam, s.cam); if ('sel' in s) S.sel = s.sel; if ('theta' in s) S.theta = s.theta; if ('playing' in s) S.playing = !!s.playing; if ('rpm' in s) S.rpm = s.rpm; if ('rate' in s) S.rate = s.rate; if (s.theme) setTheme(s.theme); dirty = true; updateTransport(); refreshUI(); },
  setEditable(on) { applyEditable(!!on); }, editTool(name) { return chooseEditTool(name); },
  nudge(axis, amount) { return nudgePart(axis, amount); }, setPart, undoEdit, redoEdit,
  editState: () => ({ editable, tool: editMode, undo: EDIT_UNDO.length, redo: EDIT_REDO.length })
};
}
const __specEl = document.getElementById('de-scene3d-spec');
const __specRaw = __specEl && __specEl.textContent.trim();
if (__specRaw && __specRaw !== 'null') __scene3dStart(JSON.parse(__specRaw));
else window.__SCENE3D_START = __scene3dStart;
})();
