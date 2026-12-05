import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {validate} from './validate.js';

export const SCENE3D_GENERATOR = 'DiagramEngine 8.0.0 scene3d 1';

// Canonical spec bytes are JSON.stringify of the parsed record, with HTML-sensitive
// characters escaped. Studio hashes these exact bytes. The embedded script contains them.
export function canonicalSpecJSON(spec) {
  return JSON.stringify(spec).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function compileScene3D(spec) {
  const res = validate(spec);
  if (!res.ok) return {ok: false, errors: res.errors, warnings: res.warnings};
  const dir = dirname(fileURLToPath(import.meta.url));
  const read = name => readFileSync(join(dir, name), 'utf8');
  const js = read('scene3d-runtime.js');
  if (/\b(three|babylon|gl-matrix|regl|twgl)\b/i.test(js)) throw new Error('runtime references a third-party 3D library token');
  const json = canonicalSpecJSON(spec);
  const sha = createHash('sha256').update(json).digest('hex');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const html = read('scene3d-shell.html')
    .replace('/*THEME*/', () => spec.meta.theme || 'dark')
    .replace('/*TITLE*/', () => esc(spec.meta.title + ' · DiagramEngine 3D'))
    .replace('/*GENERATOR*/', () => esc(SCENE3D_GENERATOR))
    .replace('/*SHA*/', () => sha)
    .replace('/*CSS*/', () => read('scene3d.css'))
    .replace('/*SPEC*/', () => json)
    .replace('/*JS*/', () => js);
  return {ok: true, html, warnings: res.warnings, sha256: sha};
}
