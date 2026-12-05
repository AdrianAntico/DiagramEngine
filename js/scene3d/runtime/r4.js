
/* ---------------- 2D views from data (SVG-level primitives, scene XY, Y up) ---------------- */
const NS = 'http://www.w3.org/2000/svg', sheet = $('#sheet');
function E(tag, at, par) { const n = document.createElementNS(NS, tag); for (const k in at) if (at[k] !== undefined) n.setAttribute(k, at[k]); if (par) par.appendChild(n); return n; }
const dP = pts => 'M' + pts.map(p => (+p[0]).toFixed(3) + ',' + (+p[1]).toFixed(3)).join('L') + 'Z';
const VIEWS = new Map((SPEC.views2d || []).map(v => [v.id, v]));
const VIEW_NODES = new Map(); for (const v of VIEWS.values()) { const s = new Set(); const walk = els => els.forEach(e => { if (e.node) s.add(e.node); if (e.type === 'group') walk(e.children); }); walk(v.elements); VIEW_NODES.set(v.id, s); }
const S2 = { followers: [], binds: [], callouts: [], view: null };
function build2D(view) {
  sheet.innerHTML = ''; S2.followers = []; S2.binds = []; S2.callouts = []; S2.view = view.id;
  const [x0, y0, w, h] = view.view_box, base = Math.max(w, h * 1.35), fs = base / 78, sw = base / 760, pad = w * 0.02, head = h * 0.1, foot = (view.title_block && view.title_block.length) ? h * 0.15 : h * 0.06;
  const VB = [x0 - pad, -(y0 + h) - head, w + 2 * pad, h + head + foot]; sheet.setAttribute('viewBox', VB.join(' '));
  const L = VB[0] + pad * 0.6, R = VB[0] + VB[2] - pad * 0.6;
  const defs = E('defs', {}, sheet);
  const pat = (id, rot, gap, k) => { const p = E('pattern', { id, width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${rot})` }, defs); E('line', { x1: 0, y1: 0, x2: 0, y2: gap, style: `stroke:var(--hatch);stroke-width:${sw * k}` }, p); };
  pat('hA', 45, sw * 7, 0.7); pat('hB', -45, sw * 4, 0.7); pat('hC', 45, sw * 12, 0.55);
  const mk = E('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 10, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs); E('path', { d: 'M0,1 L10,5 L0,9 z', style: 'fill:var(--ink)' }, mk);
  E('rect', { x: VB[0] + pad * 0.3, y: VB[1] + pad * 0.3, width: VB[2] - pad * 0.6, height: VB[3] - pad * 0.6, rx: sw * 3, style: `fill:none;stroke:var(--ink2);stroke-width:${sw * 1.2}` }, sheet);
  const tx = (x, y, s, o = {}) => { const t = E('text', { x, y, style: `fill:${o.fill || 'var(--ink)'};font:${o.w || 400} ${o.sz || fs}px ${o.mono ? 'var(--mono)' : 'var(--font)'};letter-spacing:${o.ls || 0}px`, 'text-anchor': o.a || 'start', transform: o.rot ? `rotate(${o.rot} ${x} ${y})` : undefined }, o.par || sheet); t.textContent = s; return t; };
  tx(L + pad * 0.5, VB[1] + head * 0.42, view.title, { w: 700, sz: fs * 1.28, ls: fs * 0.08 }); if (view.subtitle) tx(L + pad * 0.5, VB[1] + head * 0.42 + fs * 1.6, view.subtitle, { fill: 'var(--ink2)', sz: fs * 0.96 });
  const G = E('g', { transform: 'scale(1,-1)' }, sheet);
  const STY = { hatchA: `fill:url(#hA);stroke:var(--ink);stroke-width:${sw * 1.4}`, hatchB: `fill:url(#hB);stroke:var(--ink);stroke-width:${sw}`, hatchC: `fill:url(#hC);stroke:var(--ink);stroke-width:${sw * 1.3}`,
    solid: `fill:var(--ink3);stroke:var(--ink);stroke-width:${sw * 1.3}`, moving: `fill:var(--f-move);stroke:var(--ink);stroke-width:${sw * 1.4}`, outline: `fill:none;stroke:var(--ink);stroke-width:${sw * 1.3}`,
    hidden: `fill:var(--sheet);stroke:var(--ink);stroke-width:${sw * 1.3};stroke-dasharray:${sw * 5} ${sw * 3}`, center: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.8};stroke-dasharray:${sw * 22} ${sw * 4} ${sw * 3} ${sw * 4}`,
    fluid: 'fill:var(--hov);opacity:.14;stroke:none', thin: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.9}`, bold: `fill:none;stroke:var(--ink);stroke-width:${sw * 3};stroke-linecap:round`, fill: `fill:var(--ink2);stroke:var(--ink);stroke-width:${sw}` };
  const lineDef = new Set(['line', 'polyline', 'dimension', 'arcDimension']);
  const draw = (e, par) => { let host = par;
    if (e.follow) { host = E('g', {}, host); S2.followers.push({ g: host, part: e.follow }); }
    if (e.node) { host = E('g', { class: 'node', 'data-node': e.node }, host); }
    const st = STY[e.style || (lineDef.has(e.type) ? 'thin' : 'solid')] + ';stroke-linejoin:round';
    switch (e.type) {
      case 'polygon': E('path', { d: dP(e.points), style: st }, host); break;
      case 'path': E('path', { d: e.subpaths.map(dP).join(''), 'fill-rule': 'evenodd', style: st }, host); break;
      case 'circle': E('circle', { cx: e.center[0], cy: e.center[1], r: e.r, style: st }, host); break;
      case 'line': E('line', { x1: e.from[0], y1: e.from[1], x2: e.to[0], y2: e.to[1], style: st }, host); break;
      case 'polyline': E('path', { d: 'M' + e.points.map(p => p.join(',')).join('L'), style: st + ';fill:none' }, host); break;
      case 'group': e.children.forEach(c => draw(c, host)); break;
      case 'dimension': { E('line', { x1: e.from[0], y1: e.from[1], x2: e.to[0], y2: e.to[1], style: `stroke:var(--ink);stroke-width:${sw * 0.9}`, 'marker-start': 'url(#arr)', 'marker-end': 'url(#arr)' }, host);
        const at = e.text_at || [(e.from[0] + e.to[0]) / 2, (e.from[1] + e.to[1]) / 2]; tx(at[0], -at[1], e.text, { w: 600, a: 'middle', rot: e.text_rotate_deg, par: E('g', { transform: 'scale(1,-1)' }, host) }); break; }
      case 'arcDimension': { const pts = []; for (let k = 0; k <= 40; k++) { const a = (e.from_deg + (e.to_deg - e.from_deg) * k / 40) * DEG; pts.push([e.center[0] + e.radius * Math.sin(a), e.center[1] + e.radius * Math.cos(a)]); }
        E('path', { d: 'M' + pts.map(p => p.join(',')).join('L'), style: `fill:none;stroke:var(--ink);stroke-width:${sw * 0.9}`, 'marker-start': 'url(#arr)', 'marker-end': 'url(#arr)' }, host);
        const mid = (e.from_deg + e.to_deg) / 2 * DEG, at = e.text_at || [e.center[0] + (e.radius + fs * 1.1) * Math.sin(mid), e.center[1] + (e.radius + fs * 1.1) * Math.cos(mid)]; tx(at[0], -at[1], e.text, { w: 600, a: 'middle', par: E('g', { transform: 'scale(1,-1)' }, host) }); break; }
      case 'text': { const t = tx(e.at[0], -e.at[1], e.text, { sz: e.size, a: e.anchor, w: e.weight, rot: e.rotate_deg, par: E('g', { transform: 'scale(1,-1)' }, host), mono: !!e.bind }); if (e.bind) S2.binds.push({ t, fmt: e.text }); break; } } };
  view.elements.forEach(e => draw(e, G));
  for (const c of view.callouts || []) { const a = [c.anchor[0], -c.anchor[1]], l = [c.label[0], -c.label[1]], edge = c.side === 'left' ? L + pad * 0.4 : R - pad * 0.4;
    const g = E('g', { class: 'callout' }, sheet);
    E('path', { d: `M${a[0]},${a[1]} L${l[0]},${l[1]} L${edge},${l[1]}`, style: `fill:none;stroke:var(--ink2);stroke-width:${sw * 0.9}` }, g); E('circle', { cx: a[0], cy: a[1], r: sw * 2.4, style: 'fill:var(--ink2)' }, g);
    const t = tx(edge, l[1] - fs * 0.4, c.text, { w: 600, a: c.side === 'left' ? 'start' : 'end', par: g }); if (c.sub) tx(edge, l[1] + fs * 1.1, c.sub, { fill: 'var(--ink2)', sz: fs * 0.88, a: c.side === 'left' ? 'start' : 'end', par: g });
    S2.callouts.push({ t, nodes: c.nodes || [] }); }
  if (view.title_block && view.title_block.length) { const tbw = Math.min(w * 0.46, VB[2] * 0.5), rows = view.title_block.length, rh = foot * 0.78 / Math.max(rows, 3), bx = R - pad * 0.3 - tbw, by = VB[1] + VB[3] - pad * 0.9 - rh * rows;
    const g = E('g', {}, sheet); E('rect', { x: bx, y: by, width: tbw, height: rh * rows, style: `fill:none;stroke:var(--ink2);stroke-width:${sw}` }, g);
    view.title_block.forEach((line, i) => { if (i) E('line', { x1: bx, y1: by + rh * i, x2: bx + tbw, y2: by + rh * i, style: `stroke:var(--ink2);stroke-width:${sw * 0.8}` }, g); tx(bx + fs * 0.8, by + rh * i + rh * 0.66, line, { w: i ? 400 : 700, sz: i ? fs * 0.9 : fs, fill: i ? 'var(--ink2)' : 'var(--ink)', par: g }); }); }
  if (K && !S2.binds.length) S2.binds.push({ t: tx(L + pad * 0.5, VB[1] + VB[3] - pad * 1.2, '', { fill: 'var(--ink2)', sz: fs * 0.95, mono: true }), fmt: 'θ = {angle}' });
  sheet.querySelectorAll('[data-node]').forEach(n => n.addEventListener('click', ev => { ev.stopPropagation(); on2DNode(n.dataset.node); }));
  update2D(); }
function update2D() { if (!S2.view) return; pose();
  for (const f of S2.followers) { const m = parts.get(f.part).world; f.g.setAttribute('transform', `matrix(${m[0].toFixed(6)},${m[1].toFixed(6)},${m[4].toFixed(6)},${m[5].toFixed(6)},${m[12].toFixed(4)},${m[13].toFixed(4)})`); }
  const ang = `${(S.theta % 360).toFixed(1).padStart(5)}°` + (CYCLE === 720 ? ` · ${S.theta.toFixed(0)}° of 720° cycle` : '');
  for (const b of S2.binds) b.t.textContent = b.fmt.replace('{angle}', ang); }

/* ---------------- CounterpartMap queries (validated at compile time; runtime fails closed too) ---------------- */
const CMAP = (SPEC.counterpart_map && SPEC.counterpart_map.entries) || [];
const CMAP_OK = CMAP.every(e => parts.has(e.part) && VIEW_NODES.has(e.view) && e.nodes.every(n => VIEW_NODES.get(e.view).has(n)));
const counterparts = (part, view) => CMAP_OK ? CMAP.filter(e => e.part === part && (!view || e.view === view)) : [];
const partsFor = (view, node) => CMAP_OK ? [...new Set(CMAP.filter(e => e.view === view && e.nodes.includes(node)).map(e => e.part))] : [];
function drillTargets(id) { const pt = parts.get(id); return (pt.drill_down || []).filter(d => d.kind !== 'section2d' || (VIEWS.has(d.view) && counterparts(id, d.view).length)); }
function targetLabel(d, id) { if (d.label) return d.label; if (d.kind === 'section2d') return '2D: ' + VIEWS.get(d.view).title;
  if (d.kind === 'exploded') return 'Exploded ' + (asmById.get(d.assembly) || { label: d.assembly }).label.toLowerCase(); return 'Focus on ' + partLabel(id).toLowerCase(); }
function targetNote(d, id) { if (d.note) return d.note; if (d.kind === 'section2d') { const n = counterparts(id, d.view).reduce((a, e) => a + e.nodes.length, 0); return `${VIEWS.get(d.view).subtitle || 'Drawing'}; ${n} mapped node${n === 1 ? '' : 's'} highlighted`; }
  if (d.kind === 'exploded') return `${asmPartIds(d.assembly).length} parts pulled apart along their explode vectors`; return 'Frame this part and fade everything else'; }
