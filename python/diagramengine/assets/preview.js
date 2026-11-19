async (minimum) => {
 const api = document.querySelector('[data-de-mount]').diagramEngine;
 await document.fonts.ready;
 const source = api.Export('svg');
 api.Destroy();
 const xml = new DOMParser().parseFromString(source, 'image/svg+xml');
 const svg = document.importNode(xml.documentElement, true);
 if (svg.localName !== 'svg') throw Error('Native SVG renderer did not return an SVG');
 document.body.replaceChildren(svg);
 document.body.style.margin = '0';
 document.body.style.overflow = 'hidden';
 Object.assign(svg.style, {display: 'block', width: '100vw', height: '100vh', printColorAdjust: 'exact'});
 const imageSources = new Set([...svg.querySelectorAll('image')].map(image => image.href.baseVal));
 await Promise.all([...imageSources].map(async href => {
  const image = new Image();
  image.src = href;
  await image.decode();
 }));
 await document.fonts.ready;

 const svgMatrix = svg.getScreenCTM();
 const scale = Math.hypot(svgMatrix.a, svgMatrix.b);
 const round = value => Number(value.toFixed(3));
 const bounds = (box, matrix) => {
  const corners = [[box.x, box.y], [box.x + box.width, box.y],
   [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
   .map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  return {
   left: Math.min(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)),
   right: Math.max(...corners.map(p => p.x)), bottom: Math.max(...corners.map(p => p.y))
  };
 };
 const clipRect = subject => {
  const reference = /^url\(#([^()]+)\)$/.exec(subject.getAttribute('clip-path'));
  const clip = reference && document.getElementById(reference[1]);
  const rect = clip?.children.length === 1 ? clip.firstElementChild : null;
  return rect?.localName === 'rect' ? rect.getBBox() : null;
 };
 const findings = [];
 let labels = 0, clipped = 0, small = 0, unassessedClips = 0, issueCount = 0, smallest = Infinity;
 for (const text of svg.querySelectorAll('text')) {
  const owner = text.closest('[data-node-id], [data-edge-label-id]');
  const label = (text.children.length ? [...text.children].map(line => line.textContent).join(' ') :
   text.textContent).trim().replace(/\s+/g, ' ');
  if (!owner || !label || text.closest('[opacity="0"]')) continue;
  const matrix = text.getScreenCTM();
  const sizePx = parseFloat(getComputedStyle(text).fontSize) * Math.hypot(matrix.c, matrix.d);
  const textBox = text.getBBox();
  const textBounds = bounds(textBox, matrix);
  const issues = [];
  let clipUnknown = false, clippedHere = false;
  for (let subject = text.closest('[clip-path]'); subject; subject = subject.parentElement?.closest('[clip-path]')) {
   const edge = clipRect(subject);
   if (!edge) {
    clipUnknown = true;
    continue;
   }
   const clipMatrix = subject.getScreenCTM();
   const local = bounds(textBox, clipMatrix.inverse().multiply(matrix));
   const overflow = Math.max(edge.x - local.left, edge.y - local.top,
    local.right - edge.x - edge.width, local.bottom - edge.y - edge.height);
   if (overflow * Math.hypot(clipMatrix.a, clipMatrix.b) > 0.75) clippedHere = true;
  }
  if (clippedHere) {clipped++; issues.push('clipped-text');}
  if (sizePx < minimum) {small++; issues.push('small-text');}
  if (clipUnknown) unassessedClips++;
  smallest = Math.min(smallest, sizePx);
  labels++;
  if (!issues.length || ++issueCount > 512) continue;
  const kind = owner.hasAttribute('data-node-id') ? 'node' : 'edge';
  const id = JSON.parse(owner.getAttribute(kind === 'node' ? 'data-node-id' : 'data-edge-label-id'));
  const role = kind === 'edge' ? 'caption' : text.getAttribute('data-content-role') ??
   (owner.querySelector(':scope > text') === text ? 'label' : 'port-label');
  findings.push({kind, id, role, text: label.slice(0, 180), sizePx: round(sizePx), issues,
   bounds: Object.fromEntries(Object.entries(textBounds).map(([key, value]) => [key, round(value)]))});
 }
 const artwork = [...svg.children].filter(child =>
  (child.hasAttribute('data-node-id') || child.hasAttribute('data-edge-id') ||
   child.hasAttribute('data-edge-label-id')) && child.getAttribute('opacity') !== '0')
  .map(child => bounds(child.getBBox(), child.getScreenCTM()));
 const extrema = artwork.reduce((box, item) => ({
  left: Math.min(box.left, item.left), top: Math.min(box.top, item.top),
  right: Math.max(box.right, item.right), bottom: Math.max(box.bottom, item.bottom)
 }), {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity});
 const view = svg.viewBox.baseVal;
 return {svg: source, scale: round(scale),
  viewBox: {x: view.x, y: view.y, width: view.width, height: view.height},
  occupiedFrameRatio: artwork.length ? round(Math.max(0, Math.min(1,
   (extrema.right - extrema.left) * (extrema.bottom - extrema.top) / (innerWidth * innerHeight)))) : 0,
  text: {labels, clipped, small, smallestPx: labels ? round(smallest) : null, unassessedClips},
  findings, findingsOmitted: issueCount - findings.length};
}
