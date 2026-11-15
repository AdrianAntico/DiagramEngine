import {createHash} from "node:crypto";

const steps = 4;
const limit = 8 * 1024 * 1024;
const shape = (snapshot, map) => snapshot.boardPages ?
  {boardPages: snapshot.boardPages.map(page => ({...page, publication: map(page.publication)})), activeBoard: snapshot.activeBoard} :
  {publication: map(snapshot.publication)};
export const boardFingerprint = snapshot => createHash("sha256").update(JSON.stringify(
  shape(snapshot, value => value?.manifest ?? null).boardPages ??
  snapshot.publication?.manifest ?? null)).digest("hex");

function track(snapshot, known) {
  shape(snapshot, publication => {
    publication?.manifest.artifacts.forEach((record, index) => known.set(record.sha256, publication.assets[index]));
    return null;
  });
}

function choose(entries, cursor, board) {
  const head = cursor ? entries[cursor - 1].next : entries[0].previous;
  if (boardFingerprint(head) !== boardFingerprint(board)) return null;
  const current = new Map();
  track(board, current);
  const assets = new Map();
  let length = 0;
  const pack = snapshot => shape(snapshot, publication => {
    publication?.manifest.artifacts.forEach((file, index) => {
      if (current.has(file.sha256) || assets.has(file.sha256)) return;
      const value = publication.assets[index];
      assets.set(file.sha256, value);
      length += value.length;
    });
    return publication?.manifest ?? null;
  });
  const revisions = entries.map(({previous, next}) => ({previous: pack(previous), next: pack(next)}));
  if (length > limit) return null;
  const history = {version: 1, cursor, entries: revisions, assets: Object.fromEntries(assets)};
  return Buffer.byteLength(JSON.stringify(history)) <= limit ? history : null;
}

export function packBoardHistory(entries, cursor, board) {
  let start = Math.max(0, Math.min(cursor - Math.floor(steps / 2), entries.length - steps));
  let stop = Math.min(entries.length, start + steps);
  while (start < stop) {
    const candidate = choose(entries.slice(start, stop), cursor - start, board);
    if (candidate) return candidate;
    if (start < cursor && (cursor - start >= stop - cursor)) start++;
    else stop--;
  }
  return null;
}

export function unpackBoardHistory(history, board, validate) {
  const refuse = () => { throw Error("Saved board history does not match this Studio project."); };
  if (!history || history.version !== 1 || !Number.isSafeInteger(history.cursor) ||
      !Array.isArray(history.entries) || !history.entries.length || history.entries.length > steps ||
      history.cursor < 0 || history.cursor > history.entries.length ||
      !history.assets || typeof history.assets !== "object" || Array.isArray(history.assets) ||
      Buffer.byteLength(JSON.stringify(history)) > limit) refuse();
  const known = new Map();
  track(board, known);
  for (const [id, value] of Object.entries(history.assets)) {
    if (!/^[a-f0-9]{64}$/.test(id) || typeof value !== "string" || known.has(id)) refuse();
    known.set(id, value);
  }
  const loaded = new Map();
  const unpack = snapshot => {
    if (!snapshot || typeof snapshot !== "object" ||
        (snapshot.boardPages ? !Array.isArray(snapshot.boardPages) || snapshot.boardPages.length > 12 :
          !Object.hasOwn(snapshot, "publication"))) refuse();
    const value = shape(snapshot, manifest => {
      if (manifest === null) return null;
      if (!Array.isArray(manifest?.artifacts) || manifest.artifacts.length > 256) refuse();
      const signature = JSON.stringify(manifest);
      if (!loaded.has(signature))
        loaded.set(signature, {manifest, assets: manifest.artifacts.map(file => known.get(file?.sha256))});
      return loaded.get(signature);
    });
    validate(value);
    return value;
  };
  const entries = history.entries.map(item => ({previous: unpack(item?.previous), next: unpack(item?.next)}));
  for (let index = 1; index < entries.length; index++)
    if (boardFingerprint(entries[index - 1].next) !== boardFingerprint(entries[index].previous)) refuse();
  const head = history.cursor ? entries[history.cursor - 1].next : entries[0].previous;
  if (boardFingerprint(head) !== boardFingerprint(board)) refuse();
  return {entries, cursor: history.cursor};
}
