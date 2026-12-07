// Generates scene3d.schema.json (JSON Schema 2020-12). Kept as code so descriptions and enums stay in one place.
import fs from 'node:fs';
const num = (d, extra = {}) => ({ type: 'number', description: d, ...extra });
const int = (d, extra = {}) => ({ type: 'integer', description: d, ...extra });
const str = (d, extra = {}) => ({ type: 'string', description: d, ...extra });
const bool = d => ({ type: 'boolean', description: d });
const vec = (n, d) => ({ type: 'array', items: { type: 'number' }, minItems: n, maxItems: n, description: d });
const pts = (d, min = 3) => ({ type: 'array', items: vec(2, '[x, y]'), minItems: min, description: d });
const id = d => ({ type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_\\-]*$', description: d || 'Stable identifier: letter first, then letters, digits, _ or -.' });
const obj = (props, required = [], d) => ({ type: 'object', description: d, properties: props, required, additionalProperties: false });
const prim = (type, props, required, d) => obj({ type: { const: type }, ...props, ...primCommon }, ['type', ...required], d);
const primCommon = {
  material: id('Material id; overrides the part material for this primitive.'),
  transform: { $ref: '#/$defs/transform' },
  glow: { enum: ['power'], description: '"power": glows while the slider-crank joint driving this part is on its power stroke (needs kinematics.firing).' },
  segments: int('Tessellation segments around round edges (default 40).', { minimum: 6, maximum: 256 })
};
const el = (type, props, required, d) => obj({ type: { const: type }, ...props, ...elCommon }, ['type', ...required], d);
const elCommon = {
  node: id('2D node id (unique within the view). Only nodes are addressable by the counterpart_map.'),
  follow: id('Part id. The element moves with that part\'s planar (XY) motion, so 2D and 3D stay in sync.'),
  style: { enum: ['hatchA', 'hatchB', 'hatchC', 'solid', 'moving', 'outline', 'hidden', 'center', 'fluid', 'thin', 'bold', 'fill'], description: 'Drawing style. hatchA/B/C = section hatches (e.g. aluminum, iron, composite); solid = cut solid; moving = moving part fill; outline = no fill; hidden = dashed; center = dash-dot centre line; fluid = translucent fill; thin/bold = line weights; fill = ink fill.' }
};
const elements = { type: 'array', items: { $ref: '#/$defs/element2d' } };
const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://diagramengine.dev/schema/scene3d/v1.json',
  title: 'DiagramEngine scene3d spec v1',
  description: 'Declarative interactive 3D drill-down diagram. Coordinates: right-handed, Y up, Z toward the default front camera. Planar mechanisms move in the XY plane (rotation about Z). Angles in degrees. Mechanism angle convention: measured from +Y toward +X (clockwise seen from +Z).',
  type: 'object', additionalProperties: false,
  required: ['format', 'version', 'meta', 'materials', 'assemblies', 'parts', 'cameras'],
  properties: {
    $schema: str('Optional path to this schema (ignored).'),
    format: { const: 'DiagramEngineScene3D' }, version: { const: 1 },
    meta: obj({ id: id('Scene id.'), title: str('Title shown in the header.'), subtitle: str('Small line under the title.'),
      units: { enum: ['mm', 'cm', 'm', 'in'], description: 'Length unit for every coordinate.' },
      theme: { enum: ['dark', 'light'], description: 'Initial theme (reader can toggle).' },
      description: str('Longer description (accessibility, agent notes).'), xray: bool('Start with ghostable parts see-through (default true).') }, ['id', 'title', 'units']),
    materials: { type: 'object', minProperties: 1, description: 'Material table keyed by material id.', propertyNames: { pattern: '^[A-Za-z][A-Za-z0-9_\\-]*$' },
      additionalProperties: obj({ color: str('sRGB hex color #rrggbb.', { pattern: '^#[0-9a-fA-F]{6}$' }), metal: num('Metalness 0..1.', { minimum: 0, maximum: 1 }),
        gloss: num('Specular exponent (8 = matte, 80 = polished).', { minimum: 1, maximum: 256 }), spec: num('Specular strength 0..1.', { minimum: 0, maximum: 1 }) }, ['color']) },
    assemblies: { type: 'array', minItems: 1, description: 'Assembly tree. Exactly one root (parent null). Parts hang off assemblies.',
      items: obj({ id: id(), label: str('Reader-facing name.'), parent: { anyOf: [id(), { type: 'null' }], description: 'Parent assembly id or null for the root.' }, expanded: bool('Expanded in the part tree on load.') }, ['id', 'label', 'parent']) },
    parts: { type: 'array', minItems: 1, items: { $ref: '#/$defs/part' } },
    kinematics: obj({ rpm: num('Default driver speed (rev/min).', { minimum: 0, maximum: 100000 }), rate: num('Playback rate multiplier (e.g. 0.025 = slow motion).', { exclusiveMinimum: 0, maximum: 10 }),
      cycle_deg: { enum: [360, 720], description: '360 for one revolution, 720 for a four-stroke cycle.' }, playing: bool('Start playing (default true; reduced-motion users start paused).'),
      rpm_range: vec(2, '[min, max] for the RPM slider.'),
      joints: { type: 'array', items: { $ref: '#/$defs/joint' } },
      firing: obj({ order: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 1, description: 'Cylinder numbers in firing order. Must be a permutation of the sliderCrank joints\' cylinder numbers, and each cylinder\'s mechanical TDC must match its slot (k * cycle_deg / n).' },
        glow: bool('Glow primitives marked glow:"power" during the power stroke.') }, ['order'], 'Four-stroke firing order (requires cycle_deg 720).') }, ['joints'], 'Kinematics declared as data. Global input angle θ runs 0..cycle_deg.'),
    cameras: { type: 'object', description: 'Named cameras. "home" is required.', required: ['home'], propertyNames: { pattern: '^[A-Za-z][A-Za-z0-9_\\-]*$' }, additionalProperties: { $ref: '#/$defs/camera' } },
    views2d: { type: 'array', items: { $ref: '#/$defs/view2d' }, description: '2D views (sections, schematics) as SVG-level primitives in scene XY coordinates (Y up).' },
    counterpart_map: obj({ version: { const: 1 }, entries: { type: 'array', items: obj({ part: id('3D part id.'), view: id('views2d id.'), nodes: { type: 'array', items: id(), minItems: 1, description: '2D node ids in that view.' },
      role: { enum: ['section', 'outline', 'schematic', 'symbol', 'label', 'projection', 'detail'] }, note: str('Free text.') }, ['part', 'view', 'nodes']) } }, ['version', 'entries'],
      'The only authority linking 3D parts to 2D nodes. Equal ids mean nothing.'),
    floor: obj({ y: num('Floor height (default: just under the lowest part).'), grid: num('Grid spacing (default: auto).', { exclusiveMinimum: 0 }), show: bool('Show floor and shadow.') }, [])
  },
  $defs: {
    vec3: vec(3, '[x, y, z]'),
    transform: obj({ translate: vec(3, 'Translation [x, y, z].'), rotate_deg: vec(3, 'Rotation [rx, ry, rz] in degrees, applied X then Y then Z (M = T·Rz·Ry·Rx·S).'), scale: vec(3, 'Scale [sx, sy, sz].') }, [], 'Local transform of a primitive inside its part.'),
    part: obj({ id: id('Stable part id.'), label: str('Reader-facing name.'), kind: str('Short type, e.g. "piston (hypereutectic)".'), parent: id('Owning assembly id.'),
      material: id('Default material id.'), ghost: bool('Structure that goes see-through in X-ray mode.'), description: str('One or two sentences for the inspector.'),
      specs: { type: 'array', items: obj({ name: str('Field name.'), value: { type: ['number', 'string'] }, unit: str('Unit, may be empty.'), source: str('Provenance.') }, ['name', 'value']) },
      geometry: { type: 'array', minItems: 1, items: { $ref: '#/$defs/primitive' } },
      explode: vec(3, 'Offset at explode = 1 when an exploded view of an assembly containing this part is open.'),
      explode_label: str('Leader label shown in exploded views (use once per group, e.g. "Pistons ×8").'),
      drill_down: { type: 'array', items: { $ref: '#/$defs/drill' }, description: 'Chooser options, in order. Empty or absent = no drill-down.' } },
      ['id', 'label', 'parent', 'material', 'geometry']),
    drill: { oneOf: [
      obj({ kind: { const: 'section2d' }, view: id('views2d id. Needs a counterpart_map entry (part, view).'), label: str('Chooser label.'), note: str('Chooser hint.') }, ['kind', 'view']),
      obj({ kind: { const: 'exploded' }, assembly: id('Assembly to explode (its parts move by their explode vectors; others fade).'), camera: id('Camera id; default fits the exploded assembly.'), label: str(), note: str() }, ['kind', 'assembly']),
      obj({ kind: { const: 'focus' }, camera: id('Camera id; default fits the part from the current angle.'), label: str(), note: str() }, ['kind'])
    ] },
    primitive: { oneOf: [
      prim('box', { min: vec(3, 'Min corner.'), max: vec(3, 'Max corner.') }, ['min', 'max'], 'Axis-aligned box.'),
      prim('cylinder', { radius: num('Radius.', { exclusiveMinimum: 0 }), z0: num('Start along local Z.'), z1: num('End along local Z (> z0).'), center: vec(2, '[cx, cy] offset of the axis.'), caps: bool('Closed ends (default true).') }, ['radius', 'z0', 'z1'], 'Cylinder along local Z.'),
      prim('tube', { inner: num('Inner radius.', { exclusiveMinimum: 0 }), outer: num('Outer radius (> inner).', { exclusiveMinimum: 0 }), z0: num(), z1: num() }, ['inner', 'outer', 'z0', 'z1'], 'Hollow cylinder along local Z.'),
      prim('roundedBox', { size: vec(3, '[sx, sy, sz].'), radius: num('Corner radius of the XY profile (< min(sx, sy)/2).', { minimum: 0 }), center: vec(3, 'Center.') }, ['size', 'radius'], 'Box with rounded XY corners, extruded along Z.'),
      prim('torus', { major: num('Ring radius.', { exclusiveMinimum: 0 }), minor: num('Tube radius (< major).', { exclusiveMinimum: 0 }), z: num('Plane offset along Z.') }, ['major', 'minor'], 'Torus around local Z.'),
      prim('extrude', { profile: pts('Simple polygon in local XY (either winding).'), z0: num(), z1: num(), smooth_deg: num('Smooth normals across corners flatter than this.', { minimum: 0, maximum: 90 }) }, ['profile', 'z0', 'z1'], 'Polygon extruded along local Z.'),
      prim('hullExtrude', { circles: { type: 'array', items: vec(3, '[cx, cy, r]'), minItems: 1 }, z0: num(), z1: num() }, ['circles', 'z0', 'z1'], 'Convex hull of circles extruded along Z: links, rods, cranks.'),
      prim('lathe', { profile: pts('[r, z] points; r ≥ 0.', 2) }, ['profile'], 'Profile revolved around local Z.'),
      prim('crankThrow', { pin_angle_deg: num('Pin angle (from +Y toward +X).'), throw: num('Crank radius (stroke / 2).', { exclusiveMinimum: 0 }), pin_radius: num('', { exclusiveMinimum: 0 }), pin_length: num('', { exclusiveMinimum: 0 }),
        web_thickness: num('', { exclusiveMinimum: 0 }), web_radius: num('Web radius around pin and main.', { exclusiveMinimum: 0 }), counterweight_radius: num('', { exclusiveMinimum: 0 }), counterweight_span_deg: num('', { exclusiveMinimum: 0, maximum: 180 }), z: num('Center of the pin along Z.') },
        ['pin_angle_deg', 'throw', 'pin_radius', 'pin_length', 'web_thickness', 'web_radius', 'counterweight_radius', 'z'], 'One crank throw: crankpin plus two webs with counterweights.'),
      prim('mesh', { src: str('Path or URL recorded for the mesh. Compile does not read it.'), format: { enum: ['gltf', 'glb', 'step'] }, bounds: obj({ min: vec(3), max: vec(3) }, ['min', 'max'], 'Axis-aligned bounds. A loaded mesh uses the positions; an unloaded mesh draws this volume.'),
        geometry: obj({ positions: { type: 'array', items: { type: 'number' }, minItems: 9, description: 'Flat XYZ positions of a loaded mesh.' },
          indices: { type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 3, description: 'Triangle list. Three indices per triangle.' },
          normals: { type: 'array', items: { type: 'number' }, description: 'Flat XYZ normals, one per position. Omitted normals are computed when the mesh is drawn.' } }, ['positions', 'indices'], 'Loaded triangles. Absent means the mesh file is not loaded.') }, ['src', 'format', 'bounds'], 'Mesh. Without geometry, the view draws a reserved volume of these bounds in the part material. With geometry, the view draws the stored triangles.')
    ] },
    joint: { oneOf: [
      obj({ type: { const: 'revolute' }, id: id(), parts: { type: 'array', items: id(), minItems: 1 }, origin: vec(2, 'Pivot [x, y] in the XY plane.'), ratio: num('Turns per input turn (default 1).'), phase_deg: num('Offset (default 0).'), direction: { enum: ['cw', 'ccw'], description: 'Seen from +Z (default cw).' } }, ['type', 'id', 'parts'], 'Parts rotate about Z through origin.'),
      obj({ type: { const: 'sliderCrank' }, id: id(), crank: id('Revolute joint id that drives this crank.'), rod: id('Rod part id. Local frame: origin at big end, +Y toward small end.'), piston: id('Piston part id. Local frame: origin at wrist pin, +Y toward the crown.'),
        throw: num('Crank radius.', { exclusiveMinimum: 0 }), rod_length: num('Center-to-center (> throw).', { exclusiveMinimum: 0 }), pin_phase_deg: num('Crankpin angle at θ = 0.'), axis_deg: num('Cylinder axis angle.'), z: num('Plane offset along Z.'), cylinder: int('Cylinder number used by firing.order.', { minimum: 1 }) },
        ['type', 'id', 'crank', 'rod', 'piston', 'throw', 'rod_length', 'pin_phase_deg', 'axis_deg'], 'Exact slider-crank. Piston travel s(θ) = r·cos g + √(L² − r²·sin² g), g = pin angle − axis angle.'),
      obj({ type: { const: 'fourBar' }, id: id(), ground: { type: 'array', items: vec(2), minItems: 2, maxItems: 2, description: '[[ax, ay], [bx, by]] ground pivots A (crank) and B (rocker).' },
        crank_length: num('', { exclusiveMinimum: 0 }), coupler_length: num('', { exclusiveMinimum: 0 }), rocker_length: num('', { exclusiveMinimum: 0 }),
        crank: id('Crank part id (origin at A, +Y toward P).'), coupler: id('Coupler part id (origin at P, +Y toward Q).'), rocker: id('Rocker part id (origin at B, +Y toward Q).'),
        phase_deg: num('Crank angle at θ = 0.'), direction: { enum: ['cw', 'ccw'] }, branch: { enum: [1, -1], description: 'Assembly mode (which circle intersection).' }, z: num() },
        ['type', 'id', 'ground', 'crank_length', 'coupler_length', 'rocker_length', 'crank', 'coupler', 'rocker'], 'Planar four-bar linkage driven by θ.')
    ] },
    camera: obj({ az_deg: num('Azimuth: 0 = looking from +Z (front), 90 = from +X.'), el_deg: num('Elevation above the XY-Z ground plane.', { minimum: -89, maximum: 89 }),
      fit: { anyOf: [{ const: 'all' }, obj({ assembly: id() }, ['assembly']), obj({ parts: { type: 'array', items: id(), minItems: 1 } }, ['parts'])], description: 'What to frame (default "all").' },
      zoom: num('Multiplier on the fitted distance (< 1 = closer).', { exclusiveMinimum: 0 }), target: { $ref: '#/$defs/vec3' }, distance: num('Explicit distance (overrides fit).', { exclusiveMinimum: 0 }) }, []),
    view2d: obj({ id: id(), title: str('Sheet title, e.g. "SECTION A–A".'), subtitle: str(), camera: id('3D camera to align to before crossfading (usually a front view).'),
      view_box: { type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description: '[xMin, yMin, width, height] in scene units, Y up.' },
      elements, callouts: { type: 'array', items: obj({ text: str(), sub: str(), anchor: vec(2, 'Point on the drawing.'), label: vec(2, 'Elbow point where the text sits.'), side: { enum: ['left', 'right'] }, nodes: { type: 'array', items: id() } }, ['text', 'anchor', 'label', 'side']) },
      title_block: { type: 'array', items: str(), maxItems: 4, description: 'Up to 4 lines in the title block.' } }, ['id', 'title', 'view_box', 'elements']),
    element2d: { oneOf: [
      el('polygon', { points: pts('Polygon points.') }, ['points']),
      el('path', { subpaths: { type: 'array', items: pts('Closed subpath.'), minItems: 1, description: 'Closed subpaths filled even-odd (holes allowed).' } }, ['subpaths']),
      el('circle', { center: vec(2), r: num('', { exclusiveMinimum: 0 }) }, ['center', 'r']),
      el('line', { from: vec(2), to: vec(2) }, ['from', 'to']),
      el('polyline', { points: pts('', 2) }, ['points']),
      el('group', { children: { type: 'array', items: { $ref: '#/$defs/element2d' } } }, ['children'], 'Group; give it node/follow to address or move its children together.'),
      el('dimension', { from: vec(2), to: vec(2), text: str(), text_at: vec(2), text_rotate_deg: num() }, ['from', 'to', 'text']),
      el('arcDimension', { center: vec(2), radius: num('', { exclusiveMinimum: 0 }), from_deg: num('Angle from +Y toward +X.'), to_deg: num(), text: str(), text_at: vec(2) }, ['center', 'radius', 'from_deg', 'to_deg', 'text']),
      el('text', { at: vec(2), text: str(), size: num('', { exclusiveMinimum: 0 }), anchor: { enum: ['start', 'middle', 'end'] }, weight: { enum: [400, 500, 600, 700] }, rotate_deg: num(), bind: { enum: ['angle'], description: 'Live readout of the input angle.' } }, ['at', 'text'])
    ] }
  }
};
const json = JSON.stringify(schema, null, 2) + '\n';
fs.writeFileSync(new URL('../../scene3d.schema.json', import.meta.url), json);
fs.writeFileSync(new URL('./schema-data.js', import.meta.url), 'export const SCHEMA = ' + JSON.stringify(schema) + ';\n');
console.log('schema written');
