import {createHash} from "node:crypto";

const steps = 4;
const limit = 8 * 1024 * 1024;
const fields = ["base", "language", "source", "operations"];
const origins = new Set(["diagram", "source", "build", "agent"]);
export const revisionFingerprint = (snapshot, encode) => createHash("sha256").update(encode(snapshot)).digest("hex");

function refuse() { throw Error("Saved diagram history does not match this Studio project."); }

function parts(snapshot, identify) {
  return Object.fromEntries(Object.entries(snapshot).map(([field, value]) => [field, identify(value)]));
}

export function packHistory(entries, cursor, current, encode) {
  if (!entries.length) return null;
  // The editable base graph usually survives many visual and source edits. Keep
  // it on the project and reference its exact content from the journal.
  const ids = new Map();
  const identify = value => {
    if (!ids.has(value)) ids.set(value, revisionFingerprint(value, encode));
    return ids.get(value);
  };
  const activeParts = parts(current, identify);
  const active = revisionFingerprint(activeParts, encode);
  const activeValues = new Set(Object.values(activeParts));
  let start = Math.max(0, Math.min(cursor - 2, entries.length - steps));
  let stop = Math.min(entries.length, start + steps);
  while (start < stop) {
    const snapshots = new Map(), values = new Map();
    const pack = snapshot => {
      const manifest = parts(snapshot, identify);
      const id = revisionFingerprint(manifest, encode);
      if (id !== active && !snapshots.has(id)) {
        snapshots.set(id, manifest);
        for (const [field, digest] of Object.entries(manifest)) {
          if (!activeValues.has(digest)) values.set(digest, snapshot[field]);
        }
      }
      return id;
    };
    const revisions = entries.slice(start, stop).map(({previous, next, origin}) => ({
      previous: pack(previous), next: pack(next), origin,
    }));
    const index = cursor - start;
    const head = index ? revisions[index - 1].next : revisions[0].previous;
    if (head !== active) return null;
    const history = {version: 2, cursor: index, entries: revisions, snapshots: Object.fromEntries(snapshots),
      values: Object.fromEntries(values)};
    if (Buffer.byteLength(encode(history)) <= limit) return history;
    if (start < cursor && cursor - start >= stop - cursor) start++;
    else stop--;
  }
  return null;
}

function expandParts(history, current, encode) {
  if (!history.values || typeof history.values !== "object" || Array.isArray(history.values) ||
      Object.keys(history.values).length > steps * fields.length) refuse();
  const values = new Map();
  const activeParts = parts(current, value => {
    const digest = revisionFingerprint(value, encode);
    values.set(digest, value);
    return digest;
  });
  const unused = new Set(Object.keys(history.values));
  for (const [digest, value] of Object.entries(history.values)) {
    if (values.has(digest) || revisionFingerprint(value, encode) !== digest) refuse();
    values.set(digest, value);
  }
  const active = revisionFingerprint(activeParts, encode), models = new Map([[active, current]]);
  for (const [id, manifest] of Object.entries(history.snapshots)) {
    if (models.has(id) || !manifest || typeof manifest !== "object" || Array.isArray(manifest) ||
        Object.keys(manifest).length !== fields.length || !fields.every(field => Object.hasOwn(manifest, field)) ||
        revisionFingerprint(manifest, encode) !== id) refuse();
    const snapshot = Object.fromEntries(Object.entries(manifest).map(([field, digest]) => {
      if (!values.has(digest)) refuse();
      unused.delete(digest);
      return [field, values.get(digest)];
    }));
    models.set(id, snapshot);
  }
  if (unused.size) refuse();
  return {active, models};
}

export function unpackHistory(history, current, validate, encode) {
  if (![1, 2].includes(history?.version) || !Array.isArray(history.entries) || !history.entries.length ||
      history.entries.length > steps || !Number.isSafeInteger(history.cursor) ||
      history.cursor < 0 || history.cursor > history.entries.length || !history.snapshots ||
      typeof history.snapshots !== "object" || Array.isArray(history.snapshots) ||
      Object.keys(history.snapshots).length > steps ||
      Buffer.byteLength(encode(history)) > limit) refuse();
  let active, models;
  if (history.version === 2) {
    ({active, models} = expandParts(history, current, encode));
  } else {
    // Existing projects recorded whole snapshots with a digest of the native JSON.
    active = revisionFingerprint(current, encode);
    models = new Map([[active, current]]);
    for (const [id, snapshot] of Object.entries(history.snapshots)) {
      if (models.has(id) || revisionFingerprint(snapshot, encode) !== id) refuse();
      models.set(id, snapshot);
    }
  }
  let previous;
  const used = new Set([active]);
  const entries = history.entries.map(entry => {
    if (!entry || !origins.has(entry.origin) || !models.has(entry.previous) || !models.has(entry.next) ||
        (previous && previous !== entry.previous)) refuse();
    previous = entry.next;
    used.add(entry.previous);
    used.add(entry.next);
    return {previous: models.get(entry.previous), next: models.get(entry.next), origin: entry.origin};
  });
  const head = history.cursor ? history.entries[history.cursor - 1].next : history.entries[0].previous;
  if (head !== active || (history.version === 2 && used.size !== models.size)) refuse();
  for (const [id, snapshot] of models) if (id !== active) validate(snapshot);
  return {entries, cursor: history.cursor};
}
