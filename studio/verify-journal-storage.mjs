import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdir, mkdtemp, readFile, stat, writeFile} from "node:fs/promises";
import {basename, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const hash = data => createHash("sha256").update(data).digest("hex");
const mib = bytes => Math.round(bytes / 1048576 * 100) / 100;
const memory = () => {
  global.gc();
  const {heapUsed, rss} = process.memoryUsage();
  return {heapBytes:heapUsed, rssMiB:mib(rss)};
};

async function measure(bundle, input, directory) {
  const {applyRevision, effective, load, projectHistory, projectSnapshot, saveWithHistory, stringifyData} =
    await import(pathToFileURL(bundle));
  const digest = value => hash(stringifyData(value));
  const encodeBytes = value => Buffer.byteLength(stringifyData(value));
  const receipt = {bundle, moduleSHA256:hash(await readFile(bundle)), input, inputSHA256:hash(await readFile(input))};
  const saveAs = async (value, path) => {
    const journal = projectHistory(value);
    await saveWithHistory(path, value, null, journal.entries, journal.cursor);
  };
  const path = join(directory, "migrated.destudio");
  {
    const {value} = await load(input);
    await saveAs(value, path);
    receipt.sourceNative = digest(effective(value));
    receipt.sourceJournal = digest(projectHistory(value));
  }
  receipt.fileBytes = (await stat(path)).size;
  receipt.reopenMs = [];
  receipt.saveMs = [];
  const startMemory = memory();
  // Repeat at the same document and cursor. A new file per save keeps CAS and fsync active.
  for (let repeat = 1; repeat <= 5; repeat++) {
    const start = performance.now();
    const {value} = await load(path);
    const journal = projectHistory(value);
    receipt.reopenMs.push(performance.now() - start);
    const {history, ...active} = value;
    receipt.historyVersion = history.version;
    receipt.encodedJournalBytes = encodeBytes(history);
    receipt.states = journal.entries.length + 1;
    receipt.uniqueBaseObjects = new Set([active.base, ...journal.entries.flatMap(s => [s.previous.base, s.next.base])]).size;
    const beforeSave = performance.now();
    await saveWithHistory(join(directory, "repeat-" + repeat + ".destudio"), active, null, journal.entries, journal.cursor);
    receipt.saveMs.push(performance.now() - beforeSave);
    assert.equal(digest(effective(active)), receipt.sourceNative);
    assert.equal(digest(journal), receipt.sourceJournal);
    if (repeat === 5) {
      let restored = active;
      for (let i = journal.cursor - 1; i >= 0; i--) {
        const step = journal.entries[i];
        restored = applyRevision(restored, step.next, step.previous);
        assert.equal(digest(projectSnapshot(restored)), digest(step.previous));
      }
      for (let i = 0; i < journal.entries.length; i++) {
        const step = journal.entries[i];
        restored = applyRevision(restored, step.previous, step.next);
        assert.equal(digest(projectSnapshot(restored)), digest(step.next));
      }
    }
  }
  receipt.postRelease = memory();
  receipt.warmedStart = startMemory;
  {
    const {value} = await load(path);
    const journal = projectHistory(value);
    const {history, ...active} = value;
    // Match the records Studio actually retains, excluding the disk envelope.
    globalThis.retainedJournal = {active, journal};
  }
  receipt.withOneOpenJournal = memory();
  return receipt;
}

const [first, second, output, ...fixtures] = process.argv.slice(2);
if (first === "--sample") {
  if (!global.gc) throw Error("Sample process requires --expose-gc");
  console.log(JSON.stringify(await measure(second, output, fixtures[0])));
} else {
  if (!fixtures.length || fixtures.length > 3) throw Error("Use BEFORE_MODULE AFTER_MODULE EVIDENCE_DIRECTORY one-to-three saved Studio projects");
  await mkdir(resolve(output), {recursive:true});
  const directory = await mkdtemp(join(resolve(output), "storage-"));
  const results = [];
  for (const [i, fixture] of fixtures.entries()) {
    const pair = {};
    for (const [name, bundle] of [["before",first],["after",second]]) {
      const destination = join(directory, String(i + 1) + "-" + name);
      await mkdir(destination);
      const bytes = execFileSync(process.execPath, ["--expose-gc",fileURLToPath(import.meta.url),"--sample",
        resolve(bundle),resolve(fixture),destination], {windowsHide:true,timeout:90000});
      pair[name] = JSON.parse(bytes);
    }
    assert.equal(pair.after.sourceNative, pair.before.sourceNative);
    assert.equal(pair.after.sourceJournal, pair.before.sourceJournal);
    results.push({fixture:basename(fixture), ...pair});
  }
  await writeFile(join(directory, "receipt.json"), JSON.stringify(results, null, 2) + "\n");
  console.log(directory);
}
