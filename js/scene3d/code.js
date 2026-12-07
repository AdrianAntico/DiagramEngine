// One emitter for scene3d Code(). R and Python both call kernel operation
// codeScene3D with the host's canonical JSON text, so number lexemes are not
// parsed and printed a second time.
//
// Unavoidable syntax, applied here and nowhere else:
//   prelude:        from diagramengine import *    | library(DiagramEngine)
//   binding:        scene =                        | scene <-
//   arguments:      name=value                     | name = value
//   booleans/null:  True False None                | TRUE FALSE NULL
//   number vector:  [1, 2]                         | c(1, 2)
//   sequence:       [a, b]                         | list(a, b)
//   named table:    {"id": value}                  | list(id = value)
//   string escapes: JSON escapes; non-ASCII is \uXXXX or \UXXXXXXXX in both
// Constructor names, argument names, and argument order are the same. Concise
// omits an argument only when the constructor would record the same JSON.
// A field that would be dropped or rewritten is an error, not a silent skip.

const R_RESERVED = new Set(['if', 'else', 'repeat', 'while', 'function', 'for', 'in', 'next', 'break', 'TRUE', 'FALSE', 'NULL', 'Inf', 'NaN', 'NA', 'NA_integer_', 'NA_real_', 'NA_complex_', 'NA_character_']);

class Num {
  constructor(raw) { this.raw = raw; }
}

function refuse(path) {
  throw Error('Code cannot express scene3d field "' + (path || '/') + '"');
}

function pointer(path, key) {
  return path + '/' + String(key).replaceAll('~', '~0').replaceAll('/', '~1');
}

function parseExact(text) {
  if (typeof text !== 'string') refuse('/');
  let i = 0;
  const n = text.length;
  function bad() { throw Error('Code cannot express scene3d document: invalid JSON'); }
  function skip() {
    while (i < n) {
      const c = text[i];
      if (c !== ' ' && c !== '\n' && c !== '\r' && c !== '\t') break;
      i++;
    }
  }
  function parseValue() {
    skip();
    if (i >= n) bad();
    const c = text[i];
    if (c === '{') return parseObject();
    if (c === '[') return parseArray();
    if (c === '"') return parseString();
    if (c === 't') { literal('true'); return true; }
    if (c === 'f') { literal('false'); return false; }
    if (c === 'n') { literal('null'); return null; }
    if (c === '-' || (c >= '0' && c <= '9')) return parseNumber();
    bad();
  }
  function literal(word) {
    if (text.slice(i, i + word.length) !== word) bad();
    i += word.length;
  }
  function parseNumber() {
    const start = i;
    if (text[i] === '-') i++;
    if (text[i] === '0') i++;
    else if (text[i] >= '1' && text[i] <= '9') while (text[i] >= '0' && text[i] <= '9') i++;
    else bad();
    if (text[i] === '.') {
      i++;
      if (!(text[i] >= '0' && text[i] <= '9')) bad();
      while (text[i] >= '0' && text[i] <= '9') i++;
    }
    if (text[i] === 'e' || text[i] === 'E') {
      i++;
      if (text[i] === '+' || text[i] === '-') i++;
      if (!(text[i] >= '0' && text[i] <= '9')) bad();
      while (text[i] >= '0' && text[i] <= '9') i++;
    }
    return new Num(text.slice(start, i));
  }
  function parseString() {
    if (text[i] !== '"') bad();
    i++;
    let out = '';
    while (i < n) {
      const c = text[i++];
      if (c === '"') return out;
      if (c === '\\') {
        const e = text[i++];
        if (e === '"' || e === '\\' || e === '/') out += e;
        else if (e === 'b') out += '\b';
        else if (e === 'f') out += '\f';
        else if (e === 'n') out += '\n';
        else if (e === 'r') out += '\r';
        else if (e === 't') out += '\t';
        else if (e === 'u') {
          const hex = text.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) bad();
          i += 4;
          const code = Number.parseInt(hex, 16);
          if (code >= 0xD800 && code <= 0xDBFF) {
            if (text.slice(i, i + 2) !== '\\u') bad();
            const lowHex = text.slice(i + 2, i + 6);
            if (!/^[0-9a-fA-F]{4}$/.test(lowHex)) bad();
            const low = Number.parseInt(lowHex, 16);
            if (low < 0xDC00 || low > 0xDFFF) bad();
            i += 6;
            out += String.fromCodePoint(0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00));
          } else if (code >= 0xDC00 && code <= 0xDFFF) bad();
          else out += String.fromCharCode(code);
        } else bad();
      } else if (c < ' ') bad();
      else out += c;
    }
    bad();
  }
  function parseArray() {
    i++;
    const arr = [];
    skip();
    if (text[i] === ']') { i++; return arr; }
    while (true) {
      arr.push(parseValue());
      skip();
      if (text[i] === ',') { i++; continue; }
      if (text[i] === ']') { i++; return arr; }
      bad();
    }
  }
  function parseObject() {
    i++;
    const obj = Object.create(null);
    skip();
    if (text[i] === '}') { i++; return obj; }
    while (true) {
      skip();
      if (text[i] !== '"') bad();
      const key = parseString();
      if (Object.hasOwn(obj, key)) bad();
      skip();
      if (text[i] !== ':') bad();
      i++;
      obj[key] = parseValue();
      skip();
      if (text[i] === ',') { i++; continue; }
      if (text[i] === '}') { i++; return obj; }
      bad();
    }
  }
  const value = parseValue();
  skip();
  if (i !== n) bad();
  return value;
}

function quote(value) {
  let out = '';
  for (const ch of JSON.stringify(value)) {
    const cp = ch.codePointAt(0);
    if (cp < 128) out += ch;
    else if (cp <= 0xffff) out += '\\u' + cp.toString(16).padStart(4, '0');
    else out += '\\U' + cp.toString(16).padStart(8, '0');
  }
  return out;
}

function rName(key) {
  if (/^[A-Za-z.][A-Za-z0-9._]*$/.test(key) && !R_RESERVED.has(key)) return key;
  return quote(key);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Num);
}

function call(name, args) {
  const flat = name + '(' + args.join(', ') + ')';
  if (flat.length <= 110 && args.every(arg => !arg.includes('\n'))) return flat;
  return name + '(\n' + args.map(arg => '  ' + arg.split('\n').join('\n  ')).join(',\n') + '\n)';
}

function sequence(items, language) {
  const open = language === 'python' ? '[' : 'list(';
  const close = language === 'python' ? ']' : ')';
  if (!items.length) return open + close;
  const flat = open + items.join(', ') + close;
  if (flat.length <= 110 && items.every(item => !item.includes('\n'))) return flat;
  return open + '\n' + items.map(item => '  ' + item.split('\n').join('\n  ')).join(',\n') + '\n' + close;
}

function named(entries, language) {
  if (!entries.length) return language === 'python' ? '{}' : 'structure(list(), names=character())';
  const items = entries.map(([key, value]) => language === 'python'
    ? quote(key) + ': ' + value
    : rName(key) + ' = ' + value);
  const open = language === 'python' ? '{' : 'list(';
  const close = language === 'python' ? '}' : ')';
  const flat = open + items.join(', ') + close;
  if (flat.length <= 110 && items.every(item => !item.includes('\n'))) return flat;
  return open + '\n' + items.map(item => '  ' + item.split('\n').join('\n  ')).join(',\n') + '\n' + close;
}

function keyword(name, value, language) {
  return name + (language === 'python' ? '=' : ' = ') + value;
}

function literal(value, path, language) {
  if (value instanceof Num) return value.raw;
  if (typeof value === 'string') return quote(value);
  if (typeof value === 'boolean') return language === 'python' ? (value ? 'True' : 'False') : (value ? 'TRUE' : 'FALSE');
  refuse(path);
}

function numbers(value, path, language) {
  if (!Array.isArray(value) || value.some(item => !(item instanceof Num))) refuse(path);
  const items = value.map(item => item.raw);
  return language === 'python' ? '[' + items.join(', ') + ']' : 'c(' + items.join(', ') + ')';
}

function points(value, path, language) {
  if (!Array.isArray(value)) refuse(path);
  return sequence(value.map((point, index) => numbers(point, pointer(path, index), language)), language);
}

function paths(value, path, language) {
  if (!Array.isArray(value)) refuse(path);
  return sequence(value.map((pathItem, index) => points(pathItem, pointer(path, index), language)), language);
}

function strings(value, path, language) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) refuse(path);
  const items = value.map(item => quote(item));
  if (!items.length) return language === 'python' ? '[]' : 'list()';
  return language === 'python' ? '[' + items.join(', ') + ']' : 'c(' + items.join(', ') + ')';
}

const PAINT = [
  {key: 'material', kind: 'str'},
  {key: 'transform', kind: 'transform'},
  {key: 'glow', kind: 'str'},
  {key: 'segments', kind: 'num'},
];

function geometry(type, name, fields) {
  return {name, consume: {type}, fields: [...fields, ...PAINT]};
}

const GEOMETRY = {
  box: geometry('box', 'Scene3DBox', [
    {key: 'min', kind: 'vec', required: true},
    {key: 'max', kind: 'vec', required: true},
  ]),
  cylinder: geometry('cylinder', 'Scene3DCylinder', [
    {key: 'radius', kind: 'num', required: true},
    {key: 'z0', kind: 'num', required: true},
    {key: 'z1', kind: 'num', required: true},
    {key: 'center', kind: 'vec'},
    {key: 'caps', kind: 'bool'},
  ]),
  tube: geometry('tube', 'Scene3DTube', [
    {key: 'inner', kind: 'num', required: true},
    {key: 'outer', kind: 'num', required: true},
    {key: 'z0', kind: 'num', required: true},
    {key: 'z1', kind: 'num', required: true},
  ]),
  roundedBox: geometry('roundedBox', 'Scene3DRoundedBox', [
    {key: 'size', kind: 'vec', required: true},
    {key: 'radius', kind: 'num', required: true},
    {key: 'center', kind: 'vec'},
  ]),
  torus: geometry('torus', 'Scene3DTorus', [
    {key: 'major', kind: 'num', required: true},
    {key: 'minor', kind: 'num', required: true},
    {key: 'z', kind: 'num'},
  ]),
  extrude: geometry('extrude', 'Scene3DExtrude', [
    {key: 'profile', kind: 'pts', required: true},
    {key: 'z0', kind: 'num', required: true},
    {key: 'z1', kind: 'num', required: true},
    {key: 'smooth_deg', kind: 'num'},
  ]),
  hullExtrude: geometry('hullExtrude', 'Scene3DHullExtrude', [
    {key: 'circles', kind: 'pts', required: true},
    {key: 'z0', kind: 'num', required: true},
    {key: 'z1', kind: 'num', required: true},
  ]),
  lathe: geometry('lathe', 'Scene3DLathe', [
    {key: 'profile', kind: 'pts', required: true},
  ]),
  crankThrow: geometry('crankThrow', 'Scene3DCrankThrow', [
    {key: 'pin_angle_deg', kind: 'num', required: true},
    {key: 'throw', kind: 'num', required: true},
    {key: 'pin_radius', kind: 'num', required: true},
    {key: 'pin_length', kind: 'num', required: true},
    {key: 'web_thickness', kind: 'num', required: true},
    {key: 'web_radius', kind: 'num', required: true},
    {key: 'counterweight_radius', kind: 'num', required: true},
    {key: 'z', kind: 'num', required: true},
    {key: 'counterweight_span_deg', kind: 'num'},
  ]),
  mesh: geometry('mesh', 'Scene3DMesh', [
    {key: 'src', kind: 'str', required: true},
    {key: 'format', kind: 'str', required: true},
    {key: 'bounds', kind: 'bounds', required: true},
    {key: 'geometry', kind: 'meshGeometry'},
  ]),
};

const MESH_GEOMETRY = {
  name: 'Scene3DMeshGeometry',
  fields: [
    {key: 'positions', kind: 'vec', required: true},
    {key: 'indices', kind: 'vec', required: true},
    {key: 'normals', kind: 'vec'},
  ],
};

const JOINTS = {
  revolute: {name: 'Scene3DRevolute', consume: {type: 'revolute'}, fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'parts', kind: 'strs', required: true},
    {key: 'origin', kind: 'vec'},
    {key: 'ratio', kind: 'num'},
    {key: 'phase_deg', kind: 'num'},
    {key: 'direction', kind: 'str'},
  ]},
  sliderCrank: {name: 'Scene3DSliderCrank', consume: {type: 'sliderCrank'}, fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'crank', kind: 'str', required: true},
    {key: 'rod', kind: 'str', required: true},
    {key: 'piston', kind: 'str', required: true},
    {key: 'throw', kind: 'num', required: true},
    {key: 'rod_length', kind: 'num', required: true},
    {key: 'pin_phase_deg', kind: 'num', required: true},
    {key: 'axis_deg', kind: 'num', required: true},
    {key: 'z', kind: 'num'},
    {key: 'cylinder', kind: 'num'},
  ]},
  fourBar: {name: 'Scene3DFourBar', consume: {type: 'fourBar'}, fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'ground', kind: 'pts', required: true},
    {key: 'crank_length', kind: 'num', required: true},
    {key: 'coupler_length', kind: 'num', required: true},
    {key: 'rocker_length', kind: 'num', required: true},
    {key: 'crank', kind: 'str', required: true},
    {key: 'coupler', kind: 'str', required: true},
    {key: 'rocker', kind: 'str', required: true},
    {key: 'phase_deg', kind: 'num'},
    {key: 'direction', kind: 'str'},
    {key: 'branch', kind: 'num'},
    {key: 'z', kind: 'num'},
  ]},
};

const DRILLS = {
  section2d: {name: 'Scene3DDrillSection', consume: {kind: 'section2d'}, fields: [
    {key: 'view', kind: 'str', required: true},
    {key: 'label', kind: 'str'},
    {key: 'note', kind: 'str'},
  ]},
  exploded: {name: 'Scene3DDrillExploded', consume: {kind: 'exploded'}, fields: [
    {key: 'assembly', kind: 'str', required: true},
    {key: 'camera', kind: 'str'},
    {key: 'label', kind: 'str'},
    {key: 'note', kind: 'str'},
  ]},
  focus: {name: 'Scene3DDrillFocus', consume: {kind: 'focus'}, fields: [
    {key: 'camera', kind: 'str'},
    {key: 'label', kind: 'str'},
    {key: 'note', kind: 'str'},
  ]},
};

const ELEMENT_TAIL = [
  {key: 'node', kind: 'str'},
  {key: 'follow', kind: 'str'},
  {key: 'style', kind: 'str'},
];

function element(type, name, fields) {
  return {name, consume: {type}, fields: [...fields, ...ELEMENT_TAIL]};
}

const ELEMENTS = {
  polygon: element('polygon', 'Scene3DPolygon', [{key: 'points', kind: 'pts', required: true}]),
  path: element('path', 'Scene3DPath', [{key: 'subpaths', kind: 'paths', required: true}]),
  circle: element('circle', 'Scene3DCircle', [
    {key: 'center', kind: 'vec', required: true},
    {key: 'r', kind: 'num', required: true},
  ]),
  line: element('line', 'Scene3DLine', [
    {key: 'from', arg: 'from_', kind: 'vec', required: true},
    {key: 'to', kind: 'vec', required: true},
  ]),
  polyline: element('polyline', 'Scene3DPolyline', [{key: 'points', kind: 'pts', required: true}]),
  group: element('group', 'Scene3DGroup', [{key: 'children', kind: 'elements', required: true}]),
  dimension: element('dimension', 'Scene3DDimension', [
    {key: 'from', arg: 'from_', kind: 'vec', required: true},
    {key: 'to', kind: 'vec', required: true},
    {key: 'text', kind: 'str', required: true},
    {key: 'text_at', kind: 'vec'},
    {key: 'text_rotate_deg', kind: 'num'},
  ]),
  arcDimension: element('arcDimension', 'Scene3DArcDimension', [
    {key: 'center', kind: 'vec', required: true},
    {key: 'radius', kind: 'num', required: true},
    {key: 'from_deg', kind: 'num', required: true},
    {key: 'to_deg', kind: 'num', required: true},
    {key: 'text', kind: 'str', required: true},
    {key: 'text_at', kind: 'vec'},
  ]),
  text: element('text', 'Scene3DText', [
    {key: 'at', kind: 'vec', required: true},
    {key: 'text', kind: 'str', required: true},
    {key: 'size', kind: 'num'},
    {key: 'anchor', kind: 'str'},
    {key: 'weight', kind: 'num'},
    {key: 'rotate_deg', kind: 'num'},
    {key: 'bind', kind: 'str'},
  ]),
};

const TRANSFORM = {name: 'Scene3DTransformParams', fields: [
  {key: 'translate', kind: 'vec'},
  {key: 'rotate_deg', kind: 'vec'},
  {key: 'scale', kind: 'vec'},
]};

const SPECS = {
  meta: {name: 'Scene3DMetaParams', fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'title', kind: 'str', required: true},
    {key: 'units', kind: 'str', required: true, omit: value => value === 'mm'},
    {key: 'subtitle', kind: 'str'},
    {key: 'theme', kind: 'str'},
    {key: 'description', kind: 'str'},
    {key: 'xray', kind: 'bool'},
  ]},
  material: {name: 'Scene3DMaterialParams', fields: [
    {key: 'color', kind: 'str', required: true},
    {key: 'metal', kind: 'num'},
    {key: 'gloss', kind: 'num'},
    {key: 'spec', kind: 'num'},
  ]},
  assembly: {name: 'Scene3DAssembly', fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'label', kind: 'str', required: true},
    {key: 'parent', kind: 'str', required: true, keepsNull: true},
    {key: 'expanded', kind: 'bool'},
  ]},
  floor: {name: 'Scene3DFloor', fields: [
    {key: 'y', kind: 'num'},
    {key: 'grid', kind: 'num'},
    {key: 'show', kind: 'bool'},
  ]},
  spec: {name: 'Scene3DSpec', fields: [
    {key: 'name', kind: 'str', required: true},
    {key: 'value', kind: 'scalar', required: true},
    {key: 'unit', kind: 'str'},
    {key: 'source', kind: 'str'},
  ]},
  firing: {name: 'Scene3DFiring', fields: [
    {key: 'order', kind: 'vec', required: true},
    {key: 'glow', kind: 'bool'},
  ]},
  fitAssembly: {name: 'Scene3DFitAssembly', fields: [
    {key: 'assembly', kind: 'str', required: true},
  ]},
  fitParts: {name: 'Scene3DFitParts', fields: [
    {key: 'parts', kind: 'strs', required: true},
  ]},
  camera: {name: 'Scene3DCamera', fields: [
    {key: 'az_deg', kind: 'num'},
    {key: 'el_deg', kind: 'num'},
    {key: 'fit', kind: 'fit'},
    {key: 'zoom', kind: 'num'},
    {key: 'target', kind: 'vec'},
    {key: 'distance', kind: 'num'},
  ]},
  callout: {name: 'Scene3DCallout', fields: [
    {key: 'text', kind: 'str', required: true},
    {key: 'anchor', kind: 'vec', required: true},
    {key: 'label', kind: 'vec', required: true},
    {key: 'side', kind: 'str'},
    {key: 'nodes', kind: 'strs'},
    {key: 'sub', kind: 'str'},
  ]},
  view: {name: 'Scene3DView2D', fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'title', kind: 'str', required: true},
    {key: 'view_box', kind: 'vec', required: true},
    {key: 'elements', kind: 'elements', required: true},
    {key: 'subtitle', kind: 'str'},
    {key: 'camera', kind: 'str'},
    {key: 'callouts', kind: 'callouts'},
    {key: 'title_block', kind: 'strs'},
  ]},
  counterpart: {name: 'Scene3DCounterpart', fields: [
    {key: 'part', kind: 'str', required: true},
    {key: 'view', kind: 'str', required: true},
    {key: 'nodes', kind: 'strs', required: true},
    {key: 'role', kind: 'str'},
    {key: 'note', kind: 'str'},
  ]},
  kinematics: {name: 'Scene3DKinematics', fields: [
    {key: 'joints', kind: 'joints', required: true},
    {key: 'rpm', kind: 'num'},
    {key: 'rate', kind: 'num'},
    {key: 'cycle_deg', kind: 'num'},
    {key: 'playing', kind: 'bool'},
    {key: 'rpm_range', kind: 'vec'},
    {key: 'firing', kind: 'firing'},
  ]},
  part: {name: 'Scene3DPart', fields: [
    {key: 'id', kind: 'str', required: true},
    {key: 'label', kind: 'str', required: true},
    {key: 'parent', kind: 'str', required: true},
    {key: 'material', kind: 'str', required: true},
    {key: 'geometry', kind: 'geometries', required: true},
    {key: 'kind', kind: 'str'},
    {key: 'description', kind: 'str'},
    {key: 'specs', kind: 'specs'},
    {key: 'explode', kind: 'vec'},
    {key: 'explode_label', kind: 'str'},
    {key: 'drill_down', kind: 'drills'},
    {key: 'ghost', kind: 'bool'},
  ]},
};

function emitDispatch(table, value, path, language, mode, marker) {
  if (!isObject(value) || typeof value[marker] !== 'string' || !table[value[marker]]) refuse(pointer(path, marker));
  const spec = table[value[marker]];
  return call(spec.name, emitArgs(spec, value, path, language, mode));
}

function emitSpec(spec, value, path, language, mode) {
  if (!isObject(value)) refuse(path);
  return call(spec.name, emitArgs(spec, value, path, language, mode));
}

function emitMany(value, path, language, mode, one) {
  if (!Array.isArray(value)) refuse(path);
  return sequence(value.map((item, index) => one(item, pointer(path, index), language, mode)), language);
}

function emitFit(value, path, language, mode) {
  if (typeof value === 'string') {
    if (value !== 'all') refuse(path);
    return quote(value);
  }
  if (!isObject(value)) refuse(path);
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === 'assembly') return emitSpec(SPECS.fitAssembly, value, path, language, mode);
  if (keys.length === 1 && keys[0] === 'parts') return emitSpec(SPECS.fitParts, value, path, language, mode);
  refuse(path);
}

function emitBounds(value, path, language) {
  if (!isObject(value)) refuse(path);
  for (const key of Object.keys(value)) if (key !== 'min' && key !== 'max') refuse(pointer(path, key));
  if (!Object.hasOwn(value, 'min') || !Object.hasOwn(value, 'max')) refuse(path);
  return [
    keyword('bounds_min', numbers(value.min, pointer(path, 'min'), language), language),
    keyword('bounds_max', numbers(value.max, pointer(path, 'max'), language), language),
  ];
}

function render(field, value, path, language, mode) {
  if (field.kind === 'str') return typeof value === 'string' ? quote(value) : refuse(path);
  if (field.kind === 'num') return value instanceof Num ? value.raw : refuse(path);
  if (field.kind === 'bool') return typeof value === 'boolean' ? literal(value, path, language) : refuse(path);
  if (field.kind === 'scalar') {
    if (value instanceof Num || typeof value === 'string') return literal(value, path, language);
    refuse(path);
  }
  if (field.kind === 'vec') return numbers(value, path, language);
  if (field.kind === 'pts') return points(value, path, language);
  if (field.kind === 'paths') return paths(value, path, language);
  if (field.kind === 'strs') return strings(value, path, language);
  if (field.kind === 'transform') return emitSpec(TRANSFORM, value, path, language, mode);
  if (field.kind === 'fit') return emitFit(value, path, language, mode);
  if (field.kind === 'bounds') return emitBounds(value, path, language);
  if (field.kind === 'meshGeometry') return emitSpec(MESH_GEOMETRY, value, path, language, mode);
  if (field.kind === 'geometries') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitDispatch(GEOMETRY, item, itemPath, itemLanguage, itemMode, 'type'));
  if (field.kind === 'joints') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitDispatch(JOINTS, item, itemPath, itemLanguage, itemMode, 'type'));
  if (field.kind === 'drills') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitDispatch(DRILLS, item, itemPath, itemLanguage, itemMode, 'kind'));
  if (field.kind === 'elements') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitDispatch(ELEMENTS, item, itemPath, itemLanguage, itemMode, 'type'));
  if (field.kind === 'specs') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitSpec(SPECS.spec, item, itemPath, itemLanguage, itemMode));
  if (field.kind === 'callouts') return emitMany(value, path, language, mode, (item, itemPath, itemLanguage, itemMode) => emitSpec(SPECS.callout, item, itemPath, itemLanguage, itemMode));
  if (field.kind === 'firing') return emitSpec(SPECS.firing, value, path, language, mode);
  refuse(path);
}

function emitArgs(spec, obj, path, language, mode) {
  const allowed = new Set([...(spec.consume ? Object.keys(spec.consume) : []), ...spec.fields.map(field => field.key)]);
  for (const key of Object.keys(obj)) if (!allowed.has(key)) refuse(pointer(path, key));
  if (spec.consume) {
    for (const [key, expected] of Object.entries(spec.consume)) {
      if (obj[key] !== expected) refuse(pointer(path, key));
    }
  }
  const args = [];
  const none = language === 'python' ? 'None' : 'NULL';
  for (const field of spec.fields) {
    const here = pointer(path, field.key);
    const present = Object.hasOwn(obj, field.key);
    if (!present) {
      if (field.required) refuse(here);
      if (mode === 'complete') args.push(keyword(field.arg || field.key, none, language));
      continue;
    }
    const value = obj[field.key];
    if (value === null) {
      if (!field.keepsNull) refuse(here);
      if (mode === 'complete') args.push(keyword(field.arg || field.key, none, language));
      continue;
    }
    if (mode === 'concise' && field.omit && field.omit(value)) continue;
    const rendered = render(field, value, here, language, mode);
    if (Array.isArray(rendered)) args.push(...rendered);
    else args.push(keyword(field.arg || field.key, rendered, language));
  }
  return args;
}

function emitNamed(value, path, language, mode, spec) {
  if (!isObject(value)) refuse(path);
  return named(Object.keys(value).map(key => [key, emitSpec(spec, value[key], pointer(path, key), language, mode)]), language);
}

function assertToken(value, path, expected) {
  if (!(value instanceof Num) || value.raw !== expected) refuse(path);
}

export function scene3dCodeKeys() {
  const keys = new Set(['$schema', 'format', 'version', 'type', 'kind', 'bounds', 'min', 'max', 'from']);
  for (const spec of [TRANSFORM, MESH_GEOMETRY, ...Object.values(SPECS), ...Object.values(GEOMETRY), ...Object.values(JOINTS), ...Object.values(DRILLS), ...Object.values(ELEMENTS)]) {
    if (spec.consume) for (const key of Object.keys(spec.consume)) keys.add(key);
    for (const field of spec.fields) keys.add(field.key);
  }
  for (const key of ['meta', 'materials', 'assemblies', 'parts', 'cameras', 'kinematics', 'views2d', 'counterpart_map', 'floor', 'entries']) keys.add(key);
  return keys;
}

export function codeScene3D(sceneJson, language, mode) {
  if (language !== 'r' && language !== 'python') throw Error('Code language is r or python');
  if (mode !== 'concise' && mode !== 'complete') throw Error('Code mode is concise or complete');
  const scene = parseExact(sceneJson);
  if (!isObject(scene)) refuse('/');
  const rootFields = ['format', 'version', 'meta', 'materials', 'assemblies', 'parts', 'cameras', 'kinematics', 'views2d', 'counterpart_map', 'floor'];
  for (const key of Object.keys(scene)) if (!rootFields.includes(key)) refuse(pointer('', key));
  if (scene.format !== 'DiagramEngineScene3D') refuse('/format');
  assertToken(scene.version, '/version', '1');
  for (const key of ['meta', 'materials', 'assemblies', 'parts', 'cameras']) if (!Object.hasOwn(scene, key)) refuse(pointer('', key));
  const args = [
    keyword('meta', emitSpec(SPECS.meta, scene.meta, '/meta', language, mode), language),
    keyword('materials', emitNamed(scene.materials, '/materials', language, mode, SPECS.material), language),
    keyword('assemblies', emitMany(scene.assemblies, '/assemblies', language, mode, (item, path, itemLanguage, itemMode) => emitSpec(SPECS.assembly, item, path, itemLanguage, itemMode)), language),
    keyword('parts', emitMany(scene.parts, '/parts', language, mode, (item, path, itemLanguage, itemMode) => emitSpec(SPECS.part, item, path, itemLanguage, itemMode)), language),
    keyword('cameras', emitNamed(scene.cameras, '/cameras', language, mode, SPECS.camera), language),
  ];
  const none = language === 'python' ? 'None' : 'NULL';
  const optional = [
    ['kinematics', value => emitSpec(SPECS.kinematics, value, '/kinematics', language, mode)],
    ['views2d', value => emitMany(value, '/views2d', language, mode, (item, path, itemLanguage, itemMode) => emitSpec(SPECS.view, item, path, itemLanguage, itemMode))],
    ['counterpart_map', value => {
      if (!isObject(value)) refuse('/counterpart_map');
      for (const key of Object.keys(value)) if (key !== 'version' && key !== 'entries') refuse(pointer('/counterpart_map', key));
      if (!Object.hasOwn(value, 'version') || !Object.hasOwn(value, 'entries')) refuse('/counterpart_map/version');
      assertToken(value.version, '/counterpart_map/version', '1');
      return call('Scene3DCounterpartMap', [keyword('entries', emitMany(value.entries, '/counterpart_map/entries', language, mode, (item, path, itemLanguage, itemMode) => emitSpec(SPECS.counterpart, item, path, itemLanguage, itemMode)), language)]);
    }],
    ['floor', value => emitSpec(SPECS.floor, value, '/floor', language, mode)],
  ];
  for (const [key, emit] of optional) {
    if (!Object.hasOwn(scene, key)) {
      if (mode === 'complete') args.push(keyword(key, none, language));
      continue;
    }
    if (scene[key] === null) refuse(pointer('', key));
    args.push(keyword(key, emit(scene[key]), language));
  }
  const prelude = language === 'python' ? 'from diagramengine import *' : 'library(DiagramEngine)';
  const binding = language === 'python' ? 'scene = ' : 'scene <- ';
  return prelude + '\n\n' + binding + call('Scene3D', args) + '\n';
}
