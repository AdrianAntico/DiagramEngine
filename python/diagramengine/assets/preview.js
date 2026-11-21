async ({minimum, nodeLabels, edgeLabels, edges, groups, parents}) => {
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
 const rgb = fill => {
  const color = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(fill);
  return color ? color.slice(1).map(c => Number(c) / 255) : null;
 };
 const weights = [0.2126, 0.7152, 0.0722];
 const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
 const luminance = color => color.reduce((sum, c, i) => sum + weights[i] * linear(c), 0);
 const gradientCache = new Map();
 const gradientStops = id => {
  if (gradientCache.has(id)) return gradientCache.get(id);
  const gradient = document.getElementById(id);
  if (!['linearGradient','radialGradient'].includes(gradient?.localName) ||
      gradient.children.length < 2 || gradient.children.length > 16 ||
      (gradient.hasAttribute('gradientUnits') && gradient.getAttribute('gradientUnits') !== 'objectBoundingBox') ||
      gradient.hasAttribute('gradientTransform') || gradient.hasAttribute('spreadMethod') ||
      gradient.hasAttribute('href') || gradient.hasAttribute('xlink:href') ||
      getComputedStyle(gradient).colorInterpolation.toLowerCase() !== 'srgb') return null;
  const stops = [];
  for (const stop of gradient.children) {
   if (stop.localName !== 'stop' || !/^\d*\.?\d+(?:e[+-]?\d+)?$/i.test(stop.getAttribute('offset') ?? '')) return null;
   const style = getComputedStyle(stop), color = rgb(style.stopColor), offset = Number(stop.getAttribute('offset'));
   if (!color || style.stopOpacity !== '1' || offset < 0 || offset > 1 ||
       (stops.length && offset <= stops.at(-1).offset)) return null;
   stops.push({offset,color});
  }
  const result = {gradient,stops};
  gradientCache.set(id,result);
  return result;
 };
 // The fill is evaluated over the label's measured rectangle. Native SVG
 // uses the rectangle's object-bounding-box coordinates for these gradients.
 const gradientInterval = (gradient, box, glyphs) => {
  const x0 = (glyphs.left-box.x)/box.width, x1 = (glyphs.right-box.x)/box.width;
  const y0 = (glyphs.top-box.y)/box.height, y1 = (glyphs.bottom-box.y)/box.height;
  const corners = [[x0,y0],[x0,y1],[x1,y0],[x1,y1]];
  const fraction = name => {
   const value = gradient.getAttribute(name);
   return value === null || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? NaN : Number(value);
  };
  let samples;
  if (gradient.localName === 'linearGradient') {
   const [ax,ay,bx,by] = ['x1','y1','x2','y2'].map(fraction), dx = bx-ax, dy = by-ay;
   const denominator = dx*dx+dy*dy;
   samples = corners.map(([x,y]) => ((x-ax)*dx+(y-ay)*dy)/denominator);
  } else {
   if (gradient.hasAttribute('fx') || gradient.hasAttribute('fy') || gradient.hasAttribute('fr')) return null;
   const [cx,cy,r] = ['cx','cy','r'].map(fraction);
   if (r <= 0) return null;
   const nx = Math.max(x0,Math.min(x1,cx)), ny = Math.max(y0,Math.min(y1,cy));
   samples = [[nx,ny],...corners].map(([x,y]) => Math.hypot(x-cx,y-cy)/r);
  }
  if (samples.some(value => !Number.isFinite(value))) return null;
  const pad = value => Math.max(0,Math.min(1,value));
  return [pad(Math.min(...samples)),pad(Math.max(...samples))];
 };
 const gradientPaint = (rect, style) => {
  if (!style.fill.startsWith('url(')) return null;
  const paint = /^url\(#([^()]+)\)$/.exec(rect.getAttribute('fill') ?? '');
  return paint && gradientStops(paint[1]);
 };
 const backgroundRange = (rect, style, box, glyphs) => {
  const color = rgb(style.fill);
  if (color) return [luminance(color),luminance(color)];
  const data = gradientPaint(rect, style);
  const range = data && gradientInterval(data.gradient,box,glyphs);
  if (!range) return null;
  const [first,last] = range;
  const stops = [{offset:0,color:data.stops[0].color},...data.stops,
   {offset:1,color:data.stops.at(-1).color}];
  let minimum = Infinity, maximum = -Infinity;
  for (let i=1;i<stops.length;i++) {
   const a=stops[i-1], b=stops[i], span=b.offset-a.offset;
   if (!span || first>b.offset || last<a.offset) continue;
   let left=(Math.max(first,a.offset)-a.offset)/span, right=(Math.min(last,b.offset)-a.offset)/span;
   const at = t => a.color.map((c,j) => c+(b.color[j]-c)*t);
   const light = t => luminance(at(t));
   // sRGB luminance is convex along an interpolation segment. Endpoints
   // bound the maximum. Find a possible interior minimum for mixed colors.
   const slope = t => at(t).reduce((sum,c,j) => sum+weights[j]*(b.color[j]-a.color[j])*
    (c<=0.04045 ? 1/12.92 : (2.4/1.055)*((c+0.055)/1.055)**1.4),0);
   const start=light(left), end=light(right);
   maximum=Math.max(maximum,start,end);
   if (slope(left)<0 && slope(right)>0) {
    for (let step=0;step<20;step++) {
     const middle=(left+right)/2;
     if (slope(middle)<0) left=middle;
     else right=middle;
    }
    minimum=Math.min(minimum,light((left+right)/2));
   } else minimum=Math.min(minimum,start,end);
  }
  return Number.isFinite(minimum) ? [minimum,maximum] : null;
 };
 const plainPaint = (style, backingShadow = false) => style.opacity === '1' && style.fillOpacity === '1' &&
  (style.filter === 'none' || backingShadow) && style.maskImage === 'none' && style.mixBlendMode === 'normal';
 const nativeBackingShadow = rect => {
  // The SVG export's simple drop shadow composites beneath SourceGraphic.
  // Inside the opaque rectangle its presence leaves the fill unchanged.
  if (rect.style.filter) return false;
  const reference = /^url\(#([^()]+-shadow)\)$/.exec(rect.getAttribute('filter') ?? '');
  const filter = reference && document.getElementById(reference[1]);
  const operation = filter?.firstElementChild;
  return filter?.localName === 'filter' && filter.ownerSVGElement === svg &&
   filter.parentElement?.localName === 'defs' && filter.children.length === 1 &&
   operation.localName === 'feDropShadow' && !operation.hasAttribute('in');
 };
 const roundedCorners = (rect, box) => {
  const rx = Math.min(box.width / 2, rect.rx.baseVal.value);
  const ry = Math.min(box.height / 2, rect.hasAttribute('ry') ? rect.ry.baseVal.value : rect.rx.baseVal.value);
  return {rx, ry};
 };
 const paintOrder = new Map([...svg.children].map((element, index) => [element, index]));
 const compositionSpacing = () => {
  const coverage = {total:parents.length, assessed:0, complete:false};
  const result = {coverage, siblingSpacing:{complete:false, rows:null, columns:null},
   groupInsets:[], groupInsetsOmitted:null};
  if (parents.length>1000) return result;
  const ancestry=new Map(parents), frameById=new Map(), children=new Map();
  for (const [owner] of paintOrder) {
   if (!owner.hasAttribute('data-node-id') || getComputedStyle(owner).opacity==='0') continue;
   const id=JSON.parse(owner.getAttribute('data-node-id')), face=owner.firstElementChild;
   if (face?.localName!=='rect') continue;
   const matrix=face.getScreenCTM(), style=getComputedStyle(face);
   if (!matrix || matrix.b!==0 || matrix.c!==0 || style.clipPath!=='none' ||
       style.maskImage!=='none' || style.opacity==='0') continue;
   const box=face.getBBox();
   if (box.width<=0 || box.height<=0) continue;
   const rect={id,...bounds(box,matrix)}, parent=ancestry.get(id);
   frameById.set(id,rect);
   if (!children.has(parent)) children.set(parent,[]);
   children.get(parent).push(rect);
  }
  coverage.assessed=frameById.size;
  coverage.complete=coverage.assessed===coverage.total;
  const axes=[
   {name:'rows',near:'left',far:'right',start:'top',end:'bottom'},
   {name:'columns',near:'top',far:'bottom',start:'left',end:'right'},
  ];
  let checks=0;
  for (const axis of axes) {
   const {near,far,start,end}=axis, samples=[];
   for (const [parent, peers] of children) {
    const ordered=[...peers].sort((a,b)=>a[near]-b[near]);
    for (let i=0;i<ordered.length-1;i++) {
     const a=ordered[i];
     for (let j=i+1;j<ordered.length;j++) {
      if (++checks>50000) return result;
      const b=ordered[j];
      if (b[near]<a[far]) continue;
      const overlap=Math.min(a[end],b[end])-Math.max(a[start],b[start]);
      if (overlap < Math.min(a[end]-a[start],b[end]-b[start])/2) continue;
      samples.push({parent,ids:[a.id,b.id],gapPx:round(b[near]-a[far]),leadingOffsetPx:round(Math.abs(a[start]-b[start]))});
      break;
     }
    }
   }
   samples.sort((a,b)=>a.gapPx-b.gapPx);
   result.siblingSpacing[axis.name]={pairs:samples.length,tightest:samples[0]??null,
    medianGapPx:samples.length ? samples[Math.floor((samples.length-1)/2)].gapPx:null,
    widest:samples[samples.length-1]??null,
    alignedLeadingEdges:samples.filter(entry=>entry.leadingOffsetPx<=1).length};
  }
  result.siblingSpacing.complete=coverage.complete;
  const childCounts=new Map();
  for (const [,parent] of parents) childCounts.set(parent,(childCounts.get(parent)??0)+1);
  for (const id of groups) {
   if (result.groupInsets.length===32) break;
   const frame=frameById.get(id), peers=children.get(id)??[], total=childCounts.get(id)??0;
   if (!total) continue;
   const insets=frame && peers.length===total ? {
    left:round(Math.min(...peers.map(child=>child.left))-frame.left),
    top:round(Math.min(...peers.map(child=>child.top))-frame.top),
    right:round(frame.right-Math.max(...peers.map(child=>child.right))),
    bottom:round(frame.bottom-Math.max(...peers.map(child=>child.bottom))),
   } : null;
   result.groupInsets.push({id,children:total,assessed:peers.length,insetsPx:insets});
  }
  result.groupInsetsOmitted=groups.filter(id=>childCounts.has(id)).length-result.groupInsets.length;
  return result;
 };
 const groupFrames = () => {
  const expected=new Set(groups), ancestry=new Map(parents), frames=[];
  let assessed=0;
  for (const [owner] of paintOrder) {
   if (!owner.hasAttribute('data-node-id')) continue;
   const id=JSON.parse(owner.getAttribute('data-node-id'));
   if (!expected.has(id)) continue;
   if (getComputedStyle(owner).opacity === '0') {assessed++;continue;}
   const rect=owner.firstElementChild;
   if (rect?.localName !== 'rect') continue;
   const style=getComputedStyle(rect);
   if (style.clipPath!=='none'||style.maskImage!=='none') continue;
   const ancestors=new Set();
   for (let parent=ancestry.get(id);parent!==null&&parent!==undefined;parent=ancestry.get(parent)) ancestors.add(parent);
   const box=rect.getBBox(), stroke=style.stroke!=='none'&&parseFloat(style.strokeOpacity)>0?
    parseFloat(style.strokeWidth)/2:0;
   const envelope={x:box.x-stroke,y:box.y-stroke,width:box.width+2*stroke,height:box.height+2*stroke};
   frames.push({id,ancestors,...bounds(envelope,rect.getScreenCTM())});
   assessed++;
  }
  frames.sort((a,b)=>a.left-b.left);
  const overlaps=[];
  let pairs=0,checks=0;
  for (let i=0;i<frames.length;i++) {
   const a=frames[i];
   for (let j=i+1;j<frames.length;j++) {
    const b=frames[j];
    if (b.left>=a.right) break;
    if (++checks>100000) return {total:groups.length,assessed,complete:false,overlapPairs:pairs,overlaps};
    if (a.ancestors.has(b.id)||b.ancestors.has(a.id)) continue;
    const width=Math.min(a.right,b.right)-b.left;
    const height=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
    if (width<=1||height<=1) continue;
    pairs++;
    if (overlaps.length<48) overlaps.push({ids:[a.id,b.id],widthPx:round(width),heightPx:round(height)});
   }
  }
  return {total:groups.length,assessed,complete:assessed===groups.length,overlapPairs:pairs,overlaps};
 };
 const paths = new Map([...svg.querySelectorAll('path[data-edge-id]')]
  .map(path => [path.getAttribute('data-edge-id'), path]));
 const captionPlates = edgeLabels.length<=150 ? [...svg.querySelectorAll('g[data-edge-label-id]')].flatMap(owner=>{
  const plate=owner.firstElementChild;
  if(plate?.localName!=='rect'||getComputedStyle(owner).opacity==='0')return [];
  const {width,height}=plate.getBBox();
  return width>0&&width<=240&&height>0&&height<=4096?
   [{id:JSON.parse(owner.getAttribute('data-edge-label-id')),width,height}]:[];
 }) : [];
 // A later opaque native card or caption plate can hide an otherwise fitted
 // label. Only the center strips of their rounded rectangles qualify. A
 // validated gradient with opaque stops remains opaque throughout that area.
 const opaqueBackings = [];
 for (const [owner, order] of paintOrder) {
  const attribute = owner.hasAttribute('data-node-id') ? 'data-node-id' : 'data-edge-label-id';
  if (!owner.hasAttribute(attribute)) continue;
  const rect = owner.firstElementChild;
  if (rect?.localName !== 'rect') continue;
  const groupStyle = getComputedStyle(owner), style = getComputedStyle(rect);
  if (!plainPaint(groupStyle) || !plainPaint(style) || groupStyle.clipPath !== 'none' ||
      style.clipPath !== 'none' || style.visibility !== 'visible' ||
      (rgb(style.fill) === null && gradientPaint(rect, style) === null)) continue;
  const matrix = rect.getScreenCTM();
  if (matrix.a <= 0 || matrix.d <= 0 || matrix.b !== 0 || matrix.c !== 0) continue;
  const box = rect.getBBox(), corners = roundedCorners(rect, box);
  const kind = attribute === 'data-node-id' ? 'node' : 'edge';
  opaqueBackings.push({kind, id:JSON.parse(owner.getAttribute(attribute)),
   order, ...bounds(box, matrix), rx: corners.rx * matrix.a, ry: corners.ry * matrix.d});
 }
 let coverageChecks = 0, occlusionComplete = true, covered = 0;
 const covers = (card, box) => box.left >= card.left && box.right <= card.right &&
  box.top >= card.top && box.bottom <= card.bottom &&
  ((box.left >= card.left + card.rx && box.right <= card.right - card.rx) ||
   (box.top >= card.top + card.ry && box.bottom <= card.bottom - card.ry));
 const labelCharacters = text => {
  const runs = text.children.length ? [...text.children] : [text];
  const visible = [];
  let total = 0;
  for (const run of runs) {
   const characters = run.textContent;
   total += characters.length;
   coverageChecks += characters.length;
   if (run.getNumberOfChars() !== characters.length || total > 512 || coverageChecks > 100000) {
    occlusionComplete = false;
    return [];
   }
   const matrix = run.getScreenCTM();
   for (let index=0; index<characters.length; index++) {
    if (!/\s/u.test(characters[index])) visible.push(bounds(run.getExtentOfChar(index),matrix));
   }
  }
  return visible;
 };
 const coveringBacking = (owner, box, text, kind) => {
  const order = paintOrder.get(owner);
  if (order === undefined || box.right <= box.left || box.bottom <= box.top) return null;
  let characters;
  for (let index = opaqueBackings.length - 1; index >= 0; index--) {
   const card = opaqueBackings[index];
   if (card.order <= order) return null;
   if (++coverageChecks > 100000) {occlusionComplete = false; return null;}
   if (!meets(box,card)) continue;
   const whole = covers(card,box);
   if (!whole && (kind === 'edge' || card.kind === 'edge')) {
    characters ??= labelCharacters(text);
    coverageChecks += characters.length;
    if (coverageChecks > 100000) {occlusionComplete = false; return null;}
   }
   if (whole || ((kind === 'edge' || card.kind === 'edge') && characters?.some(glyph =>
    glyph.right > glyph.left && glyph.bottom > glyph.top && covers(card,glyph)))) {
    return {kind:card.kind, id:card.id};
   }
  }
  return null;
 };
 const meets = (a, b) => a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
 const segmentCache = new Map();
 const linePoints = path => {
  if (segmentCache.has(path)) return segmentCache.get(path);
  const geometry = path?.getAttribute('d');
  if (!geometry || geometry.length > 16000) return null;
  const commands = /([ML])\s*([-+.0-9eE]+)[, ]+([-+.0-9eE]+)/g;
  if (geometry.replace(commands, '').trim()) return null;
  const coordinates = [...geometry.matchAll(commands)];
  if (coordinates.length < 2 || coordinates.length > 513 || coordinates[0][1] !== 'M' ||
      coordinates.slice(1).some(point => point[1] !== 'L')) return null;
  const matrix = path.getScreenCTM();
  const points = coordinates.map(([, , x, y]) => new DOMPoint(Number(x),Number(y)).matrixTransform(matrix));
  if (points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  segmentCache.set(path,points);
  return points;
 };
 const captionFrame = owner => {
  const plate = owner.firstElementChild;
  return plate?.localName === 'rect' ? bounds(plate.getBBox(),plate.getScreenCTM()) : null;
 };
 const captionGap = (owner, frame) => {
  const points = linePoints(paths.get(owner.getAttribute('data-edge-label-id')));
  if (!frame || !points) return null;
  const x = (frame.left + frame.right) / 2, y = (frame.top + frame.bottom) / 2;
  const radius = Math.hypot(frame.right-frame.left,frame.bottom-frame.top) / 2;
  let nearest = Infinity;
  for (let i=1;i<points.length;i++) {
   const previous=points[i-1], point=points[i];
   const dx = point.x - previous.x, dy = point.y - previous.y, length2 = dx*dx + dy*dy;
   if (!dx || !dy) {
    const gapX = Math.max(0,frame.left-Math.max(previous.x,point.x),Math.min(previous.x,point.x)-frame.right);
    const gapY = Math.max(0,frame.top-Math.max(previous.y,point.y),Math.min(previous.y,point.y)-frame.bottom);
    nearest = Math.min(nearest,Math.hypot(gapX,gapY));
   } else {
    const t = Math.max(0,Math.min(1,((x-previous.x)*dx+(y-previous.y)*dy)/length2));
    // The circumscribed plate radius gives a lower bound for diagonal legs.
    nearest = Math.min(nearest,Math.max(0,Math.hypot(x-previous.x-t*dx,y-previous.y-t*dy)-radius));
   }
  }
  return nearest;
 };
 const stroked = ([,path]) => {
  const s=getComputedStyle(path);
  return s.visibility==='visible' && s.display!=='none' && s.stroke!=='none' &&
   parseFloat(s.opacity)>0 && parseFloat(s.strokeOpacity)>0 && parseFloat(s.strokeWidth)>0;
 };
 const connectorInk = () => {
  const background=rgb(getComputedStyle(svg).backgroundColor), threshold=3;
  const visible=[...paths].filter(stroked), findings=[];
  let assessed=0,lowContrast=0;
  if(background){
   const backdrop=luminance(background);
   for(const [id,path] of visible){
    const style=getComputedStyle(path),stroke=rgb(style.stroke);
    if(!stroke||path.parentElement!==svg||style.filter!=='none'||style.clipPath!=='none'||
       style.maskImage!=='none'||style.mixBlendMode!=='normal')continue;
    const alpha=Number(style.opacity)*Number(style.strokeOpacity);
    const light=luminance(stroke.map((channel,index)=>channel*alpha+background[index]*(1-alpha)));
    const ratio=(Math.max(light,backdrop)+.05)/(Math.min(light,backdrop)+.05);
    assessed++;
    if(ratio>=threshold)continue;
    lowContrast++;
    if(findings.length<64)findings.push({id:JSON.parse(id),contrastRatio:round(ratio)});
   }
  }
  return {visible:visible.length,assessed,minimumContrast:threshold,lowContrast,findings,
   findingsOmitted:lowContrast-findings.length};
 };
 let linkPaths;
 const segmentIntersects = (a, b, box) => {
  if (a.x===b.x && a.y===b.y) return false;
  let start=0, end=1;
  for (const [first,last,low,high] of [[a.x,b.x,box.left,box.right],[a.y,b.y,box.top,box.bottom]]) {
   const change=last-first;
   if (!change) {
    if(first<=low||first>=high) return false;
   } else {
    const t0=(low-first)/change,t1=(high-first)/change;
    start=Math.max(start,Math.min(t0,t1));end=Math.min(end,Math.max(t0,t1));
    if (start>=end) return false;
   }
  }
  return true;
 };
 let captionRouteWork=0, captionRouteSearchComplete=true;
 const interferingRoutes = (owner, frame) => {
  const result = {witnesses: [], omitted: 0};
  if (!frame) {captionRouteSearchComplete=false;return result;}
  const id=owner.getAttribute('data-edge-label-id');
  linkPaths ??= [...paths].filter(stroked);
  for (const [other,path] of linkPaths) {
   if (other===id) continue;
   if (++captionRouteWork>100000) {captionRouteSearchComplete=false;return result;}
   const points=linePoints(path);
   if (!points) {captionRouteSearchComplete=false;continue;}
   for (let i=1;i<points.length;i++) {
    if (++captionRouteWork>100000) {captionRouteSearchComplete=false;return result;}
    if (!segmentIntersects(points[i-1],points[i],frame)) continue;
    // Bound reported identities separately from the geometry search.
    if (result.witnesses.length<12) {
     result.witnesses.push({id:JSON.parse(other),paintedAbove:paintOrder.get(path)>paintOrder.get(owner)});
    } else result.omitted++;
    break;
   }
  }
  return result;
 };
 const backingContrast = (owner, text, style, textBox, matrix) => {
  // One direct backing. The known native compartment group can contain
  // flat text and dividers, each of which must clear the tested glyph box.
  const rect = owner.firstElementChild;
  if (rect?.localName !== 'rect' || !plainPaint(getComputedStyle(owner)) || !plainPaint(style)) return null;
  let layer = text, section = null;
  if (rect.nextElementSibling !== text) {
   const placeholder = rect.nextElementSibling;
   section = text.parentElement;
   if (!owner.hasAttribute('data-node-id') || !text.hasAttribute('data-content-role') ||
       placeholder?.localName !== 'text' || placeholder.textContent.trim() ||
       placeholder.nextElementSibling !== section || section.localName !== 'g' || !clipRect(section) ||
       !plainPaint(getComputedStyle(section))) return null;
   layer = section;
  }
  const backing = getComputedStyle(rect);
  if (!plainPaint(backing, nativeBackingShadow(rect)) || backing.clipPath !== 'none') return null;
  const ink = rgb(style.fill);
  if (!ink) return null;

  const intoBacking = rect.getScreenCTM().inverse();
  const glyphs = bounds(textBox, intoBacking.multiply(matrix));
  const box = rect.getBBox(), stroke = backing.stroke === 'none' ? 0 : parseFloat(backing.strokeWidth) / 2;
  if (glyphs.left < box.x + stroke || glyphs.top < box.y + stroke ||
      glyphs.right > box.x + box.width - stroke || glyphs.bottom > box.y + box.height - stroke) return null;
  // The center strips exclude the rounded corners and the inset stroke.
  const corners = roundedCorners(rect, box);
  const rx = Math.max(stroke, corners.rx), ry = Math.max(stroke, corners.ry);
  if (!(glyphs.left >= box.x + rx && glyphs.right <= box.x + box.width - rx) &&
      !(glyphs.top >= box.y + ry && glyphs.bottom <= box.y + box.height - ry)) return null;
  if (section) {
   for (const sibling of section.children) {
    if (sibling === text) continue;
    if (sibling.localName !== 'line' && !(sibling.localName === 'text' &&
        sibling.hasAttribute('data-content-role'))) return null;
    const paint = getComputedStyle(sibling);
    if (!plainPaint(paint)) return null;
    const siblingBox = sibling.getBBox();
    const stroke = paint.stroke === 'none' ? 0 : parseFloat(paint.strokeWidth) / 2;
    const area = bounds({x:siblingBox.x-stroke,y:siblingBox.y-stroke,
     width:siblingBox.width+2*stroke,height:siblingBox.height+2*stroke},
    intoBacking.multiply(sibling.getScreenCTM()));
    if (meets(area, glyphs)) return null;
   }
  }
  if (layer.nextElementSibling && !owner.hasAttribute('data-node-id')) return null;
  for (let marking = layer.nextElementSibling; marking; marking = marking.nextElementSibling) {
   if (marking.localName === 'text' && !marking.textContent.trim()) continue;
   if (marking.localName !== 'circle') return null;
   const paint = getComputedStyle(marking);
   if (!plainPaint(paint) || paint.stroke !== 'none') return null;
   const area = bounds(marking.getBBox(), intoBacking.multiply(marking.getScreenCTM()));
   if (meets(area, glyphs)) return null;
  }
  const background = backgroundRange(rect,backing,box,glyphs);
  if (!background) return null;
  const foreground = luminance(ink);
  const weakest = Math.min(background[1],Math.max(background[0],foreground));
  const color = '#' + ink.map(value => Math.round(value * 255).toString(16).padStart(2,'0')).join('');
  return {ratio:(Math.max(foreground,weakest)+0.05)/(Math.min(foreground,weakest)+0.05), background, color};
 };
 const findings = [];
 const minimumContrast = 4.5;
 const authoredNodes = new Map(nodeLabels), authoredEdges = new Map(edgeLabels);
 const wordSplits = (original, lines) => {
  const tokens = original.match(/\S+/gu) ?? [];
  const runs = lines.map(line => line.replace(/\s+/gu, ''));
  if (tokens.join('') !== runs.join('')) return null;
  const offsets = new Set();
  let offset = 0;
  for (const run of runs.slice(0, -1)) {
   offset += run.length;
   offsets.add(offset);
  }
  const words = [];
  let start = 0;
  const letter = /[\p{Script=Latin}\p{Mark}\d]/u;
  for (const token of tokens) {
   let index = start;
   let prior = '';
   for (const character of token) {
    if (offsets.has(index) && letter.test(prior) && letter.test(character)) {
     words.push(token.slice(0, 80));
     break;
    }
    index += character.length;
    prior = character;
   }
   if (words.length === 3) break;
   start += token.length;
  }
  return words;
 };
 const typography=new Map(), groupSet=new Set(groups);
 let labels = 0, clipped = 0, small = 0, unassessedClips = 0, contrastAssessed = 0,
  lowContrast = 0, distantCaptions = 0, unassessedCaptionGaps = 0, issueCount = 0, smallest = Infinity,
  splitWords = 0, wordSplitAssessed = 0, captionRouteConflicts = 0;
 for (const text of svg.querySelectorAll('text')) {
  const owner = text.closest('[data-node-id], [data-edge-label-id]');
  const lines = text.children.length ? [...text.children].map(line => line.textContent) : [text.textContent];
  const label = lines.join(' ').trim().replace(/\s+/g, ' ');
  if (!owner || !label || text.closest('[opacity="0"]')) continue;
  const kind = owner.hasAttribute('data-node-id') ? 'node' : 'edge';
  const id = JSON.parse(owner.getAttribute(kind === 'node' ? 'data-node-id' : 'data-edge-label-id'));
  const role = kind === 'edge' ? 'caption' : text.getAttribute('data-content-role') ??
   (owner.querySelector(':scope > text') === text ? 'label' : 'port-label');
  const authored = kind === 'edge' ? authoredEdges.get(id) : role === 'label' ? authoredNodes.get(id) : undefined;
  const broken = authored === undefined ? null : wordSplits(authored, lines);
  const matrix = text.getScreenCTM();
  const style = getComputedStyle(text);
  const sizePx = parseFloat(style.fontSize) * Math.hypot(matrix.c, matrix.d);
  const typeRole=role==='label'&&groupSet.has(id)?'group-label':role;
  const faces=typography.get(typeRole)??{minimum:Infinity,maximum:0,total:0,bold:0};
  faces.minimum=Math.min(faces.minimum,sizePx);
  faces.maximum=Math.max(faces.maximum,sizePx);
  faces.total++;
  if (Number(style.fontWeight)>=600) faces.bold++;
  typography.set(typeRole,faces);
  const textBox = text.getBBox();
  const textBounds = bounds(textBox, matrix);
  const issues = [];
  let clipUnknown = false, clippedHere = false, fittedHeight = null;
  for (let subject = text.closest('[clip-path]'); subject; subject = subject.parentElement?.closest('[clip-path]')) {
   const edge = clipRect(subject);
   if (!edge) {
    clipUnknown = true;
    continue;
   }
   const clipMatrix = subject.getScreenCTM();
   const local = bounds(textBox, clipMatrix.inverse().multiply(matrix));
   const horizontal = Math.max(edge.x - local.left, local.right - edge.x - edge.width);
   const vertical = Math.max(edge.y - local.top, local.bottom - edge.y - edge.height);
   const clipScale = Math.hypot(clipMatrix.a, clipMatrix.b);
   if (Math.max(horizontal, vertical) * clipScale > 0.75) clippedHere = true;
   if (role === 'label' && subject === text && !text.hasAttribute('transform') &&
       owner.firstElementChild?.localName === 'rect' && horizontal <= 0 && vertical * clipScale > 0.75) {
    // A simple native label moves by half the height change, while its
    // available clip grows by the full change. Use paint, not an estimated font.
    fittedHeight = Math.ceil(edge.height + 2 * edge.y + 2 * vertical + 4);
   }
  }
  if (clippedHere) {clipped++; issues.push('clipped-text');}
  if (sizePx < minimum) {small++; issues.push('small-text');}
  if (broken !== null) {
   wordSplitAssessed++;
   if (broken.length) {splitWords++; issues.push('split-word');}
  }
  if (clipUnknown) unassessedClips++;
  const occluder = clippedHere || clipUnknown ? null : coveringBacking(owner, textBounds, text, kind);
  if (occluder) {covered++; issues.push('covered-text');}
  let gap = null, interfering = null;
  if (kind === 'edge') {
   const frame=captionFrame(owner);
   gap = captionGap(owner,frame);
   if (gap === null) unassessedCaptionGaps++;
   else if (gap > Math.max(24, sizePx * 2)) {distantCaptions++; issues.push('distant-caption');}
   interfering=interferingRoutes(owner,frame);
   if (interfering.witnesses.length) {captionRouteConflicts++;issues.push('interfering-connector');}
  }
  const contrast = backingContrast(owner, text, style, textBox, matrix);
  if (contrast !== null) {
   contrastAssessed++;
   if (contrast.ratio < minimumContrast) {lowContrast++; issues.push('low-contrast-text');}
  }
  smallest = Math.min(smallest, sizePx);
  labels++;
  if (!issues.length || ++issueCount > 512) continue;
  findings.push({kind, id, role, text: label.slice(0, 180), sizePx: round(sizePx), issues,
   ...(fittedHeight === null ? {} : {fittedNodeHeight: fittedHeight}),
   ...(contrast === null ? {} : {contrastRatio: round(contrast.ratio), backgroundLuminance: contrast.background,
    foregroundColor: contrast.color}),
   ...(occluder ? {occluder} : {}),
   ...(interfering?.witnesses.length ? {interferingConnectors:interfering.witnesses} : {}),
   ...(interfering?.omitted ? {interferingConnectorsOmitted:interfering.omitted} : {}),
   ...(gap === null ? {} : {captionGapLowerBoundPx: round(gap)}),
   ...(broken?.length ? {splitWords: broken} : {}),
   bounds: Object.fromEntries(Object.entries(textBounds).map(([key, value]) => [key, round(value)]))});
 }
 const artwork = [...svg.children].filter(child =>
  (child.hasAttribute('data-node-id') || child.hasAttribute('data-edge-id') ||
   child.hasAttribute('data-edge-label-id')) && child.getAttribute('opacity') !== '0')
  .flatMap(owner => owner.localName === 'g' && owner.childElementCount
   ? [...owner.children].flatMap(child => {
    const matrix = child.getScreenCTM();
    const paint = bounds(child.getBBox(), matrix);
    const clip = clipRect(child);
    if (!clip) return [paint];
    const limit = bounds(clip, matrix);
    const shown = {left:Math.max(paint.left,limit.left), top:Math.max(paint.top,limit.top),
     right:Math.min(paint.right,limit.right), bottom:Math.min(paint.bottom,limit.bottom)};
    return shown.left <= shown.right && shown.top <= shown.bottom ? [shown] : [];
   }) : [bounds(owner.getBBox(), owner.getScreenCTM())]);
 const extrema = artwork.reduce((box, item) => ({
  left: Math.min(box.left, item.left), top: Math.min(box.top, item.top),
  right: Math.max(box.right, item.right), bottom: Math.max(box.bottom, item.bottom)
 }), {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity});
 const view = svg.viewBox.baseVal;
 return {svg: source, scale: round(scale),
  renderedRoutes: DiagramEngineRuntime.measureRenderedRoutes(edges, svg),
  connectorInk: connectorInk(),
  captionPlates,
  groupFrames: groupFrames(),
  composition: {
   canvasMarginsPx: artwork.length ? {
    left:round(extrema.left), top:round(extrema.top),
    right:round(innerWidth-extrema.right), bottom:round(innerHeight-extrema.bottom),
   } : null,
   typography: Object.fromEntries([...typography].map(([role,face])=>[role,{
    minimumPx:round(face.minimum),maximumPx:round(face.maximum),total:face.total,bold:face.bold,
   }])),
   ...compositionSpacing(),
  },
  viewBox: {x: view.x, y: view.y, width: view.width, height: view.height},
  occupiedFrameRatio: artwork.length ? round(Math.max(0, Math.min(1,
   (extrema.right - extrema.left) * (extrema.bottom - extrema.top) / (innerWidth * innerHeight)))) : 0,
  text: {labels, clipped, small, covered, occlusionSearchComplete: occlusionComplete,
   distantCaptions, unassessedCaptionGaps, captionRouteConflicts, captionRouteSearchComplete,
   smallestPx: labels ? round(smallest) : null, unassessedClips, splitWords, wordSplitAssessed,
   minimumContrast, contrastAssessed, contrastUnassessed: labels - contrastAssessed, lowContrast},
  findings, findingsOmitted: issueCount - findings.length};
}
