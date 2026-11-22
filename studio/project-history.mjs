import {createHash} from "node:crypto";

const steps = 4;
const limit = 8 * 1024 * 1024;
const origins = new Set(["diagram", "source", "build", "agent"]);
export const revisionFingerprint = (snapshot, encode) => createHash("sha256").update(encode(snapshot)).digest("hex");

export function packHistory(entries, cursor, current, encode) {
  // Adjacent history steps share snapshots. Reuse their hashes during this save.
  const fingerprints = new Map();
  const fingerprint = snapshot => {
    if (!fingerprints.has(snapshot)) fingerprints.set(snapshot, revisionFingerprint(snapshot, encode));
    return fingerprints.get(snapshot);
  };
  const active = fingerprint(current);
  let start = Math.max(0, Math.min(cursor - 2, entries.length - steps));
  let stop = Math.min(entries.length, start + steps);
  while (start < stop) {
    const snapshots = new Map();
    const pack = snapshot => {
      const id = fingerprint(snapshot);
      if (id !== active) snapshots.set(id, snapshot);
      return id;
    };
    const revisions = entries.slice(start, stop).map(({previous, next, origin}) => ({
      previous: pack(previous), next: pack(next), origin,
    }));
    const index = cursor - start;
    const head = index ? revisions[index - 1].next : revisions[0].previous;
    if (head !== active) return null;
    const history = {version: 1, cursor: index, entries: revisions, snapshots: Object.fromEntries(snapshots)};
    if (Buffer.byteLength(encode(history)) <= limit) return history;
    if (start < cursor && cursor - start >= stop - cursor) start++;
    else stop--;
  }
  return null;
}

export function unpackHistory(history, current, validate, encode) {
  const refuse = () => { throw Error("Saved diagram history does not match this Studio project."); };
  if (history?.version !== 1 || !Array.isArray(history.entries) || !history.entries.length ||
      history.entries.length > steps || !Number.isSafeInteger(history.cursor) ||
      history.cursor < 0 || history.cursor > history.entries.length || !history.snapshots ||
      typeof history.snapshots !== "object" || Array.isArray(history.snapshots) ||
      Object.keys(history.snapshots).length > steps ||
      Buffer.byteLength(encode(history)) > limit) refuse();
  const active = revisionFingerprint(current, encode);
  const models = new Map([[active, current]]);
  for (const [id, snapshot] of Object.entries(history.snapshots)) {
    if (models.has(id) || revisionFingerprint(snapshot, encode) !== id) refuse();
    validate(snapshot);
    models.set(id, snapshot);
  }
  let previous;
  const entries = history.entries.map(entry => {
    if (!entry || !origins.has(entry.origin) || !models.has(entry.previous) || !models.has(entry.next) ||
        (previous && previous !== entry.previous)) refuse();
    previous = entry.next;
    return {previous: models.get(entry.previous), next: models.get(entry.next), origin: entry.origin};
  });
  const head = history.cursor ? history.entries[history.cursor - 1].next : history.entries[0].previous;
  if (head !== active) refuse();
  return {entries, cursor: history.cursor};
}
