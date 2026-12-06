// Schema property names must be named by the shared Code() emitter.
// $schema is named so it is refused instead of dropped. Run with: node tests/scene3d_code.mjs
import {readFileSync} from 'node:fs';
import {scene3dCodeKeys} from '../js/scene3d/code.js';

const schema = JSON.parse(readFileSync(new URL('../scene3d.schema.json', import.meta.url), 'utf8'));
const found = new Set();
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.properties && typeof node.properties === 'object' && !Array.isArray(node.properties)) {
    for (const key of Object.keys(node.properties)) found.add(key);
  }
  for (const value of Object.values(node)) walk(value);
}
walk(schema);
const known = scene3dCodeKeys();
const missing = [...found].filter(key => !known.has(key)).sort();
if (missing.length) {
  console.error('schema fields Code() does not name: ' + missing.join(', '));
  process.exit(1);
}
console.log('PASS scene3d Code schema fields ' + found.size);
