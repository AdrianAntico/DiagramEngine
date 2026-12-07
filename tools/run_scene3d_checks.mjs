// Run the scene3d validator, ls1, fourbar, generic, smoke and mesh-reserve suites. Write
// {checks:[{name, passed, total, exit}]} into the evidence directory.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = process.argv[2] || process.env.SCENE3D_EVIDENCE || mkdtempSync(path.join(tmpdir(), 'scene3d-checks-'));
mkdirSync(evidence, { recursive: true });
const suites = [
  ['validator', 'scene3d_validator.mjs'],
  ['ls1', 'scene3d_verify_ls1.mjs'],
  ['fourbar', 'scene3d_verify_fourbar.mjs'],
  ['generic', 'scene3d_verify_generic.mjs'],
  ['smoke', 'scene3d_smoke.mjs'],
  ['mesh', 'scene3d_mesh_reserve.mjs'],
  ['mesh-loaded', 'scene3d_mesh_loaded.mjs'],
  ['software', 'scene3d_software.mjs'],
  ['edit', 'scene3d_edit.mjs'],
];
const checks = [];
let failed = false;
for (const [name, file] of suites) {
  const script = path.join(ROOT, 'tests', file);
  const run = spawnSync(process.execPath, [script, evidence], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, SCENE3D_EVIDENCE: evidence },
    windowsHide: true,
  });
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  const status = run.status ?? 1;
  if (status !== 0) failed = true;
  const found = [];
  for (const line of String(run.stdout || '').split(/\r?\n/)) {
    const match = /^COUNTS\s+(\S+)=(\d+)\/(\d+)\s*$/.exec(line);
    if (match) found.push({ name: match[1], passed: Number(match[2]), total: Number(match[3]), exit: status });
  }
  if (!found.length) found.push({ name, passed: 0, total: 0, exit: status });
  checks.push(...found);
  console.log(`${status === 0 ? 'PASS' : 'FAIL'}  suite ${name} exit ${status}`);
}
const summary = { checks };
writeFileSync(path.join(evidence, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(path.join(evidence, 'summary.json'));
process.exit(failed ? 1 : 0);
