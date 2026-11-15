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
  if (metadata?.version !== 1 || !["r", "python"].includes(metadata.language) || metadata.id !== id ||
      metadata.kind !== panel.kind || !Array.isArray(metadata.operations) || metadata.operations.length > 100)
    throw Error("Invalid source-authoring record.");
  const source = fileIn(publication, sourcePath(id, metadata.language));
  const archive = fileIn(publication, archivePath(id, panel.kind, metadata.language));
  if (metadata.source !== digest(source) || metadata.archive !== digest(archive))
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

function nativeRequest(publication, operation, trustedSource) {
  if (!operation || typeof operation !== "object" || Array.isArray(operation))
    throw Error("Provide a native component operation.");
  const {mode, id, receipt} = operation;
  if (!["create", "edit", "rebuild"].includes(mode)) throw Error("Choose create, edit, or rebuild.");
  const prior = mode === "create" ? null : component(publication, id);
  if (prior && (!receipt || receipt !== prior.receipt))
    throw Error("Stale component receipt. Inspect the current component before making changes.");
  const kind = prior?.panel.kind || operation.kind;
  if (!engines.has(kind)) throw Error("Choose PlotEngine, TableEngine, or TextEngine.");
  if (prior && operation.title !== undefined) throw Error("Rename an existing panel through its board settings.");
  const title = prior?.panel.title ?? (typeof operation.title === "string" ? operation.title.trim() : "");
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
  return {kind, title, language, id: prior?.panel.id, source, request: {mode, kind, language,
    archive: mode === "edit" ? prior.archive : undefined,
    source: mode !== "edit" ? source : undefined,
    options: {operations: retained, operation: mode === "edit" ? operation.change : null}}};
}

async function stageNative(directory, key, {kind, language, source}, prepared) {
  const archive = prepared.archive;
  const record = {version: 1, id: key, kind, language, source: digest(source), archive: digest(archive),
    operations: prepared.result.operations};
  const metadata = stringifyData(record);
  await Promise.all([
    writeFile(join(directory, archivePath(key, kind, language)), archive),
    ...prepared.files.map(async ([part, content]) => {
      const segments = (key + ".html" + part).split("/");
      await mkdir(join(directory, ...segments.slice(0, -1)), {recursive: true});
      await writeFile(join(directory, ...segments), content);
    }),
    writeFile(join(directory, sourcePath(key, language)), source),
    writeFile(join(directory, key + suffix), metadata),
  ]);
  return {receipt: digest(Buffer.from(metadata)), sourceDigest: record.source};
}

export async function applyNativeComponent(publication, operation, trustedSource) {
  const {kind, title, language, id, source, request} = nativeRequest(publication, operation, trustedSource);
  const prepared = await runNativeAuthoring(request);
  let bindings;
  const next = await buildPublication(publication, "native", {kind, title, language}, runPlotAuthoring, id,
    async (directory, key) => { bindings = await stageNative(directory, key, {kind, language, source}, prepared); });
  const {titleEdit, tableDisplayEdit, ...presentation} = prepared.result;
  return {...next, titleEdit, tableDisplayEdit, inspection: {id: next.id, kind, language, title, ...bindings,
    source: source.toString("utf8"), ...presentation}};
}

export async function applyNativeTransaction(publication, operations) {
  if (!Array.isArray(operations) || operations.length < 2 || operations.length > 6 ||
      operations.some(operation => operation?.mode !== "edit") ||
      new Set(operations.map(operation => operation.id)).size !== operations.length)
    throw Error("A transaction needs two to six distinct source-authored components and one edit per component.");
  // Validate every receipt against the same revision before touching owner code.
  const items = operations.map(operation => nativeRequest(publication, operation));
  const settings = items.map(({id, kind, title, language}) => ({id, kind, title, language}));
  const next = await buildPublication(publication, "native-batch", settings, runPlotAuthoring, null,
    async directory => {
      for (const item of items) {
        const prepared = await runNativeAuthoring(item.request);
        await stageNative(directory, item.id, item, prepared);
      }
    });
  return {ids: items.map(item => item.id), publication: next.publication};
}

function nativeHTMLPaths(publication, id) {
  const html = id + ".html";
  return publication.manifest.artifacts.map(item => item.path).filter(path => path === html || path.startsWith(html + "/"));
}

export function duplicateNativeComponent(publication, id) {
  const {panel, source, archive, metadata} = component(publication, id);
  const {language, operations} = metadata;
  const title = panel.title.slice(0, 193) + " (copy)";
  const files = nativeHTMLPaths(publication, id).map(path => [path.slice((id + ".html").length), fileIn(publication, path)]);
  return buildPublication(publication, "native", {kind: panel.kind, language, title}, runPlotAuthoring, null,
    (directory, key) => stageNative(directory, key, {kind: panel.kind, language, source},
      {archive, files, result: {operations}}));
}

export async function exportNativeComponent(publication, id, directory) {
  const prior = component(publication, id);
  const paths = [sourcePath(id, prior.metadata.language), archivePath(id, prior.panel.kind, prior.metadata.language), id + suffix,
    ...nativeHTMLPaths(publication, id)];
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
