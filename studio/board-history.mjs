import {createHash} from "node:crypto";

const steps = 4;
const limit = 8 * 1024 * 1024;
const shape = (snapshot, map) => snapshot.boardPages ?
  {boardPages: snapshot.boardPages.map(page => ({...page, publication: map(page.publication)})), activeBoard: snapshot.activeBoard} :
  {publication: map(snapshot.publication)};
export const boardFingerprint = snapshot => createHash("sha256").update(JSON.stringify(
  shape(snapshot, value => value?.manifest ?? null).boardPages ??
  snapshot.publication?.manifest ?? null)).digest("hex");

const diagramFingerprint = (snapshot, encode) => createHash("sha256").update(encode(snapshot)).digest("hex");

export function revisionFingerprint(snapshot, encode) {
  const board = boardFingerprint(snapshot);
  return snapshot.diagram ? board + diagramFingerprint(snapshot.diagram, encode) : board;
}

function track(snapshot, known) {
  shape(snapshot, publication => {
    publication?.manifest.artifacts.forEach((record, index) => known.set(record.sha256, publication.assets[index]));
    return null;
  });
}

function choose(entries, cursor, board, encode) {
  const head = cursor ? entries[cursor - 1].next : entries[0].previous;
  if (revisionFingerprint(head, encode) !== revisionFingerprint(board, encode)) return null;
  const current = new Map();
  track(board, current);
  const assets = new Map(), diagrams = new Map(), fingerprints = new WeakMap();
  const currentDiagram = board.diagram ? diagramFingerprint(board.diagram, encode) : null;
  let length = 0;
  const pack = snapshot => {
    const packed = shape(snapshot, publication => {
      publication?.manifest.artifacts.forEach((file, index) => {
        if (current.has(file.sha256) || assets.has(file.sha256)) return;
        const value = publication.assets[index];
        assets.set(file.sha256, value);
        length += value.length;
      });
      return publication?.manifest ?? null;
    });
    if (currentDiagram) {
      if (!fingerprints.has(snapshot.diagram)) {
        const text = encode(snapshot.diagram);
        const id = createHash("sha256").update(text).digest("hex");
        fingerprints.set(snapshot.diagram, id);
        if (id !== currentDiagram && !diagrams.has(id)) {
          diagrams.set(id, snapshot.diagram);
          length += Buffer.byteLength(text);
        }
      }
      packed.diagram = fingerprints.get(snapshot.diagram);
    }
    return packed;
  };
  const revisions = entries.map(({previous, next, origin}) => ({previous: pack(previous), next: pack(next),
    ...(currentDiagram ? {origin} : {})}));
  if (length > limit) return null;
  const history = {version: currentDiagram ? 2 : 1, cursor, entries: revisions, assets: Object.fromEntries(assets)};
  if (currentDiagram) history.diagrams = Object.fromEntries(diagrams);
  return Buffer.byteLength(encode(history)) <= limit ? history : null;
}

export function packBoardHistory(entries, cursor, board, encode = JSON.stringify) {
  let start = Math.max(0, Math.min(cursor - Math.floor(steps / 2), entries.length - steps));
  let stop = Math.min(entries.length, start + steps);
  while (start < stop) {
    const candidate = choose(entries.slice(start, stop), cursor - start, board, encode);
    if (candidate) return candidate;
    if (start < cursor && (cursor - start >= stop - cursor)) start++;
    else stop--;
  }
  return null;
}

export function unpackBoardHistory(history, board, validate, encode = JSON.stringify) {
  const refuse = () => { throw Error(board.diagram ? "Saved project history does not match this Studio project." : "Saved board history does not match this Studio project."); };
  if (!history || history.version !== (board.diagram ? 2 : 1) || !Number.isSafeInteger(history.cursor) ||
      !Array.isArray(history.entries) || !history.entries.length || history.entries.length > steps ||
      history.cursor < 0 || history.cursor > history.entries.length ||
      !history.assets || typeof history.assets !== "object" || Array.isArray(history.assets) ||
      Buffer.byteLength(encode(history)) > limit) refuse();
  const known = new Map();
  track(board, known);
  for (const [id, value] of Object.entries(history.assets)) {
    if (!/^[a-f0-9]{64}$/.test(id) || typeof value !== "string" || known.has(id)) refuse();
    known.set(id, value);
  }
  const models = new Map();
  if (board.diagram) {
    models.set(diagramFingerprint(board.diagram, encode), board.diagram);
    if (!history.diagrams || typeof history.diagrams !== "object" || Array.isArray(history.diagrams)) refuse();
    for (const [id, diagram] of Object.entries(history.diagrams)) {
      if (!diagram || models.has(id) || diagramFingerprint(diagram, encode) !== id) refuse();
      models.set(id, diagram);
    }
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
    if (board.diagram) {
      if (!models.has(snapshot.diagram)) refuse();
      value.diagram = models.get(snapshot.diagram);
    }
    validate(value);
    return value;
  };
  const entries = history.entries.map(item => {
    const revision = {previous: unpack(item?.previous), next: unpack(item?.next)};
    if (board.diagram) {
      if (!["diagram", "source", "build", "board", "agent"].includes(item.origin)) refuse();
      revision.origin = item.origin;
    }
    return revision;
  });
  for (let index = 1; index < entries.length; index++)
    if (revisionFingerprint(entries[index - 1].next, encode) !== revisionFingerprint(entries[index].previous, encode)) refuse();
  const head = history.cursor ? entries[history.cursor - 1].next : entries[0].previous;
  if (revisionFingerprint(head, encode) !== revisionFingerprint(board, encode)) refuse();
  return {entries, cursor: history.cursor};
}
