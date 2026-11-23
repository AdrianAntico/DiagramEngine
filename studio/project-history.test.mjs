import test from "node:test";
import assert from "node:assert/strict";
import {packHistory, revisionFingerprint, unpackHistory} from "./project-history.mjs";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {applyRevision, effective, loadRecovery, project, projectHistory, projectSnapshot, saveRecovery,
  stringifyData, updateSource} from "./dist/project.mjs";

const encode = stringifyData;
const fingerprint = value => revisionFingerprint(value, encode);
const initial = {
  base: {nodes: [{id: 1, value: -0}, {id: "1", value: 0}], metadata: {label: "x".repeat(2048)}},
  language: "python", source: "", operations: [],
};
const moved = {...initial, operations: [{x: -0}]};
const rebuilt = {...moved, language: "r", source: "# source", base: {...initial.base, nodes: [{id: "copy"}]}};
const renamed = {...rebuilt, base: structuredClone(rebuilt.base), operations: [{label: "é"}]};
const states = [initial, moved, rebuilt, renamed];
const entries = states.slice(1).map((next, i) => ({previous: states[i], next, origin: ["diagram", "build", "agent"][i]}));

test("durable history restores both sides of every cursor with shared native components", () => {
  for (let cursor = 0; cursor < states.length; cursor++) {
    const current = structuredClone(states[cursor]);
    const packed = packHistory(entries, cursor, current, encode);
    assert.equal(packed.version, 2);
    assert.equal(Object.hasOwn(packed.values, fingerprint(current.base)), false);
    const inspected = [];
    const restored = unpackHistory(structuredClone(packed), current, snapshot => inspected.push(snapshot), encode);
    assert.deepEqual(restored, {entries, cursor});
    assert.equal(inspected.length, states.length - 1);
    assert.equal(restored.entries[0].previous.base, restored.entries[0].next.base);
    assert.equal(restored.entries[1].next.base, restored.entries[2].next.base);
    for (let i = 1; i < entries.length; i++) assert.equal(restored.entries[i - 1].next, restored.entries[i].previous);
    assert.ok(Object.is(restored.entries[0].next.operations[0].x, -0));
    assert.equal(typeof restored.entries[0].next.base.nodes[0].id, "number");
    assert.equal(typeof restored.entries[0].next.base.nodes[1].id, "string");
  }
});

test("v1 whole snapshots reopen and can be repacked independently of object identity", () => {
  const current = structuredClone(rebuilt);
  const previous = structuredClone(moved);
  const priorId = fingerprint(previous), activeId = fingerprint(current);
  const v1 = {version: 1, cursor: 1, entries: [{previous: priorId, next: activeId, origin: "build"}],
    snapshots: {[priorId]: previous}};
  const legacy = unpackHistory(v1, current, () => {}, encode);
  const migrated = packHistory(legacy.entries, legacy.cursor, current, encode);
  assert.deepEqual(unpackHistory(migrated, current, () => {}, encode), legacy);
});

test("changed payloads, substituted manifests, broken ancestry and unused records are refused", () => {
  const current = renamed;
  const fresh = () => structuredClone(packHistory(entries, 3, current, encode));
  const reject = journal => assert.throws(() => unpackHistory(journal, current, () => {}, encode), /does not match/);
  const later = fresh();
  assert.throws(() => unpackHistory(later, {...current, source: "# newer"}, () => {}, encode), /does not match/);
  const changedValue = fresh();
  changedValue.values[fingerprint(initial.base)].nodes[0].value = 0;
  reject(changedValue);
  const missing = fresh();
  delete missing.values[fingerprint(initial.base)];
  reject(missing);
  const changedManifest = fresh();
  Object.values(changedManifest.snapshots)[0].source = fingerprint("# newer");
  reject(changedManifest);
  const stray = fresh();
  stray.values[fingerprint("stray")] = "stray";
  reject(stray);
  const broken = fresh();
  broken.entries[1].previous = broken.entries[0].previous;
  reject(broken);
  const invalidState = fresh();
  assert.throws(() => unpackHistory(invalidState, current, () => {throw Error("invalid native payload");}, encode),
    /invalid native payload/);
});

test("content addressing admits oversized unchanged bases and bounds retained changes", () => {
  const large = {...initial, base: {description: "x".repeat(8 * 1024 * 1024 + 1)}};
  const states = Array.from({length: 7}, (_, i) => ({...large, source: "revision " + i}));
  const edits = states.slice(1).map((next, i) => ({previous: states[i], next, origin: "source"}));
  for (const cursor of [0, 2, 6]) {
    const packed = packHistory(edits, cursor, states[cursor], encode);
    assert.equal(packed.entries.length, 4);
    assert.ok(Buffer.byteLength(encode(packed)) < 4096);
    const restored = unpackHistory(packed, states[cursor], () => {}, encode);
    const start = cursor - restored.cursor;
    assert.deepEqual(restored.entries, edits.slice(start, start + 4));
  }
  const replacement = {...initial, base: {description: "y".repeat(8 * 1024 * 1024 + 1)}};
  assert.equal(packHistory([{previous: replacement, next: moved, origin: "build"}], 1, moved, encode), null);
});

test("atomic recovery preserves the active source and Undo or Redo at either journal cursor", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagramengine-undo-recovery-"));
  try {
    const file = join(directory, "recovery.json");
    const first = project("Recovered authoring");
    const second = updateSource(first, "r", "# saved in recovery");
    const entries = [{previous:projectSnapshot(first), next:projectSnapshot(second), origin:"source"}];
    for (const [cursor, active, replacement] of [[0, first, second], [1, second, first]]) {
      await saveRecovery(file, {file:null, token:null, project:active}, entries, cursor);
      const recovered = (await loadRecovery(file)).project;
      const journal = projectHistory(recovered);
      assert.equal(journal.cursor, cursor);
      assert.deepEqual(journal.entries, entries);
      const step = journal.entries[0];
      const traversed = applyRevision(recovered, cursor ? step.next : step.previous, cursor ? step.previous : step.next);
      assert.equal(traversed.source, replacement.source);
      assert.deepEqual(effective(traversed), effective(replacement));
    }
  } finally {
    await rm(directory, {recursive:true, force:true});
  }
});
