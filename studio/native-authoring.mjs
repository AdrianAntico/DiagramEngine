import {createHash} from "node:crypto";
import {mkdir, rm, writeFile} from "node:fs/promises";
import {extname, join} from "node:path";
import {buildPublication, fileIn, isSourceAuthored} from "./plot-authoring.mjs";
import {runNativeAuthoring, runPlotAuthoring} from "./runner.mjs";
import {readBoundedFile} from "./read-file.mjs";
import {parseData, stringifyData} from "./project.mjs";

const suffix = "-native-authoring.json";
const engines = new Set(["plot", "table", "text"]);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sourcePath = (id, language) => id + (language === "r" ? ".R" : ".py");

const archivePath = (id, kind, language) => id + (kind === "plot" && language === "r" ? ".rds" : ".json");

export function isNativeComponent(publication, id) {
  const kind = publication?.manifest.components.find(panel => panel.id === id)?.kind;
  return engines.has(kind) && isSourceAuthored(publication, id, kind);
}

function component(publication, id) {
  if (!isNativeComponent(publication, id)) throw Error("Choose a source-authored component.");
  const panel = publication.manifest.components.find(item => item.id === id);
  const bytes = fileIn(publication, id + suffix);
  const metadata = parseData(bytes.toString("utf8"));
  const source = fileIn(publication, sourcePath(id, metadata.language));
  const archive = fileIn(publication, archivePath(id, panel.kind, metadata.language));
  if (metadata.version !== 1 || !["r", "python"].includes(metadata.language) || metadata.id !== id || metadata.kind !== panel.kind ||
      metadata.source !== digest(source) || metadata.archive !== digest(archive) ||
      !Array.isArray(metadata.operations) || metadata.operations.length > 100)
    throw Error("The source-authoring record does not match the retained component.");
  return {panel, source, archive, metadata, receipt: digest(bytes)};
}

export async function readComponentSource(path) {
  const source = await readBoundedFile(path, 1000000, "Program source");
  if (!source.length || source.includes(0)) throw Error("Supply a nonempty UTF-8 R or Python source file.");
  new TextDecoder("utf-8", {fatal: true}).decode(source);
  const language = {".py": "python", ".r": "r"}[extname(path).toLowerCase()];
  if (!language) throw Error("Choose an .R or .py source file.");
  return {language, bytes: source};
}

export async function inspectNativeComponent(publication, id) {
  const prior = component(publication, id);
  const {result} = await runNativeAuthoring({kind: prior.panel.kind, mode: "inspect", language: prior.metadata.language, archive: prior.archive});
  return {id, kind: prior.panel.kind, language: prior.metadata.language, title: prior.panel.title, receipt: prior.receipt,
    source: prior.source.toString("utf8"), sourceDigest: prior.metadata.source,
    operations: prior.metadata.operations, ...result};
}

export async function applyNativeComponent(publication, operation, trustedSource) {
  const {mode, id, receipt} = operation;
  if (!["create", "edit", "rebuild"].includes(mode)) throw Error("Choose create, edit, or rebuild.");
  const prior = mode === "create" ? null : component(publication, id);
  if (prior && (!receipt || receipt !== prior.receipt))
    throw Error("Stale component receipt. Inspect the current component before making changes.");
  const kind = prior?.panel.kind || operation.kind;
  if (!engines.has(kind)) throw Error("Choose PlotEngine, TableEngine, or TextEngine.");
  const title = String(operation.title ?? prior?.panel.title ?? "").trim();
  if (!title || title.length > 200) throw Error("Enter a panel title of at most 200 characters.");
  if (mode !== "edit" && !Buffer.isBuffer(trustedSource?.bytes)) throw Error("Building requires explicitly trusted source bytes.");
  const language = mode === "edit" ? prior.metadata.language : trustedSource.language;
  if (!["r", "python"].includes(language)) throw Error("Choose an .R or .py source file.");
  const source = mode === "edit" ? prior.source : trustedSource.bytes;
  const operations = prior?.metadata.operations ?? [];
  const resolution = operation.resolution ?? "replay";
  if (!["replay", "source"].includes(resolution) || (mode !== "rebuild" && operation.resolution !== undefined))
    throw Error("Choose replay or keep the new source when rebuilding.");
  const discard = operation.discard ?? [];
  if (!Array.isArray(discard) || (operation.discard !== undefined && (mode !== "rebuild" || resolution !== "replay")) ||
      discard.length > operations.length || new Set(discard).size !== discard.length ||
      discard.some(index => !Number.isSafeInteger(index) || index < 0 || index >= operations.length))
    throw Error("Discard only explicitly selected visual overrides from the current receipt.");
  const retained = resolution === "source" ? [] : operations.filter((_, index) => !discard.includes(index));
  const prepared = await runNativeAuthoring({mode, kind, language,
    archive: mode === "edit" ? prior.archive : undefined,
    source: mode !== "edit" ? source : undefined,
    options: {operations: retained, operation: mode === "edit" ? operation.change : null}});
  let record;
  const next = await buildPublication(publication, "native", {kind, title, language}, runPlotAuthoring, prior?.panel.id, async (directory, key) => {
    const archive = prepared.archive;
    record = {version: 1, id: key, kind, language, source: digest(source), archive: digest(archive),
      operations: prepared.result.operations};
    await Promise.all([
      writeFile(join(directory, archivePath(key, kind, language)), archive),
      ...prepared.files.map(async ([part, content]) => {
        const segments = (key + ".html" + part).split("/");
        await mkdir(join(directory, ...segments.slice(0, -1)), {recursive: true});
        await writeFile(join(directory, ...segments), content);
      }),
      writeFile(join(directory, sourcePath(key, language)), source),
      writeFile(join(directory, key + suffix), stringifyData(record)),
    ]);
  });
  return {...next, inspection: {id: next.id, kind, language, title, receipt: digest(Buffer.from(stringifyData(record))),
    source: source.toString("utf8"), sourceDigest: record.source, ...prepared.result}};
}

export async function exportNativeComponent(publication, id, directory) {
  const prior = component(publication, id);
  const html = id + ".html";
  const paths = [sourcePath(id, prior.metadata.language), archivePath(id, prior.panel.kind, prior.metadata.language), id + suffix,
    ...publication.manifest.artifacts.map(item => item.path).filter(path => path === html || path.startsWith(html + "/"))];
  const files = paths.map(path => [path, fileIn(publication, path)]);
  await mkdir(directory);
  try {
    for (const [name, bytes] of files) {
      const parts = name.split("/");
      await mkdir(join(directory, ...parts.slice(0, -1)), {recursive: true});
      await writeFile(join(directory, ...parts), bytes, {flag: "wx"});
    }
  } catch (error) {
    await rm(directory, {recursive: true, force: true});
    throw error;
  }
}
