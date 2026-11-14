import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {project, save, load, effective, makeOperations, rebuilt, workspaceFile} from "./dist/project.mjs";

test("Visual changes replay on a fresh source build without replacing source", () => {
  const base = project();
  const after = structuredClone(base.base);
  after.nodes[0].label = "Visual revision";
  after.nodes[0].metadata = {zero: -0, precision: 1.0000000000000002};
  const withVisual = {...base, source: "# handwritten source\\n", operations: makeOperations(base.base, after)};
  const newBase = structuredClone(base.base);
  newBase.nodes[1].label = "Source revision";
  const result = rebuilt(withVisual, newBase);
  assert.equal(result.source, withVisual.source);
  assert.equal(effective(result).nodes[0].label, "Visual revision");
  assert.equal(effective(result).nodes[1].label, "Source revision");
  assert.ok(Object.is(effective(result).nodes[0].metadata.zero, -0));
  newBase.nodes[0].label = "Concurrent revision";
  assert.throws(() => rebuilt(withVisual, newBase), /conflicts with source/);
});

test("Typed identities, project persistence, and stale writer refusal", async () => {
  const folder = await mkdtemp(join(tmpdir(), "diagramengine-studio-test-"));
  try {
    const path = workspaceFile(folder);
    const value = project();
    const first = await save(path, value);
    const after = structuredClone(first.value.base);
    after.nodes[0].label = "External edit";
    after.nodes[0].metadata.zero = -0;
    const next = {...first.value, operations: makeOperations(first.value.base, after)};
    const second = await save(path, next, first.token);
    await assert.rejects(save(path, first.value, first.token), /changed on disk/);
    assert.equal((await load(path)).token, second.token);
    assert.ok(Object.is(effective((await load(path)).value).nodes[0].metadata.zero, -0));
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
});
