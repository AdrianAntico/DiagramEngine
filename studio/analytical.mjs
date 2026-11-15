import {createHash, randomBytes} from "node:crypto";
import {createServer} from "node:http";
import {isDeepStrictEqual} from "node:util";
import {mkdir, realpath, rm, writeFile} from "node:fs/promises";
import {readBoundedFile} from "./read-file.mjs";
import {basename, dirname, extname, join, resolve} from "node:path";

const limit = 32 * 1024 * 1024;
const relativeFile = /^(?:[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*\/)*[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*$/;
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2"};
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const ensure = (ok, message) => { if (!ok) throw Error(message); };

const parseReceipt = bytes => JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));

export function checkPublication(value) {
  const {manifest, assets} = value ?? {};
  ensure(manifest?.contract === "DiagramEnginePublication" && manifest.version === 1 &&
    manifest.mode === "reader" && manifest.browser_policy === "trusted-separate-origin" &&
    manifest.entry === "composition-reader.html" && manifest.native === "composition-native.json" &&
    Array.isArray(manifest.components) &&
    Array.isArray(manifest.artifacts) && manifest.artifacts.length <= 256 &&
    Array.isArray(assets) && assets.length === manifest.artifacts.length, "Invalid analytical publication");
  const names = new Set(), paths = new Map();
  let native;
  let total = 0;
  for (const [index, item] of manifest.artifacts.entries()) {
    ensure(typeof item?.path === "string" && relativeFile.test(item.path) &&
      !names.has(item.path.toLowerCase()) && Number.isSafeInteger(item.bytes) && item.bytes >= 0 &&
      /^[a-f0-9]{64}$/.test(item.sha256), "Invalid analytical artifact entry");
    names.add(item.path.toLowerCase());
    paths.set(item.path, item);
    total += item.bytes;
    ensure(total <= limit, "Analytical publication exceeds 32 MiB");
    const asset = assets[index];
    ensure(typeof asset === "string" && asset.length === 4 * Math.ceil(item.bytes / 3),
      "Analytical artifact is missing or has a different size: " + item.path);
    const bytes = Buffer.from(asset, "base64");
    ensure(bytes.length === item.bytes && hash(bytes) === item.sha256, "Analytical artifact differs: " + item.path);
    if (item.path === manifest.native) native = bytes;
  }
  ensure(paths.has(manifest.entry) && paths.has(manifest.native), "Missing analytical publication files");
  for (const component of manifest.components) {
    const source = component?.source;
    ensure(typeof source === "string" && relativeFile.test(source) && source.endsWith(".html"),
      "Invalid analytical panel source");
    const standalone = paths.has(source), directory = paths.has(source + "/index.html");
    ensure(standalone || directory, "Missing analytical panel artifact: " + source);
    ensure(!(standalone && directory), "Ambiguous analytical panel artifact: " + source);
    if (directory) {
      const prefix = source + "/";
      const receipt = paths.get(prefix + "manifest.json");
      if (receipt) {
        const index = manifest.artifacts.indexOf(receipt);
        let owner;
        try { owner = JSON.parse(Buffer.from(assets[index], "base64").toString("utf8")); }
        catch { throw Error("Unreadable analytical panel manifest: " + receipt.path); }
        if (owner?.contract === "plotengine.export") {
          ensure(owner.version === "1.0.0" && owner.index === "index.html" &&
            Array.isArray(owner.files) && owner.files.length <= manifest.artifacts.length,
            "Unsupported or incomplete PlotEngine receipt: " + receipt.path);
          for (const file of owner.files) {
            ensure(typeof file?.path === "string" && relativeFile.test(file.path),
              "Invalid PlotEngine receipt entry: " + receipt.path);
            const staged = paths.get(prefix + file.path);
            ensure(staged, "Missing analytical panel dependency: " + prefix + file.path);
            ensure(staged.bytes === file.bytes && staged.sha256 === file.sha256,
              "Analytical panel dependency differs from the PlotEngine receipt: " + staged.path);
          }
        }
      }
    }
  }
  let composition;
  try { composition = parseReceipt(native); }
  catch { throw Error("Unreadable native analytical composition."); }
  ensure(composition?.format === "DiagramEngineComposition" && composition.version === 1 &&
    composition.diagram?.id === manifest.component_id && Array.isArray(composition.components) &&
    manifest.components.length > 0, "Native composition does not match the publication.");
  const panels = manifest.components.map(({evidence_ids, ...panel}) => {
    ensure(Array.isArray(evidence_ids) && evidence_ids.every(id => typeof id === "string"),
      "Invalid analytical evidence references: " + panel.id);
    return panel;
  });
  ensure(isDeepStrictEqual(panels, composition.components),
    "Published panel settings differ from the native composition.");
  return value;
}

export function nativePublication(value) {
  const {manifest, assets} = value;
  return Buffer.from(assets[manifest.artifacts.findIndex(item => item.path === manifest.native)], "base64");
}

export async function readPublication(file, directory = dirname(resolve(file)), retained = null) {
  const manifest = parseReceipt(await readBoundedFile(file, 1024 * 1024, "Publication manifest"));
  const root = await realpath(directory);
  ensure(Array.isArray(manifest?.artifacts) && manifest.artifacts.length <= 256, "Invalid analytical artifact list");
  let remaining = limit;
  const assets = [];
  const prior = new Map(retained?.manifest.artifacts.map((entry, i) =>
    [entry.path, {entry, asset: retained.assets[i]}]));
  for (const item of manifest.artifacts) {
    ensure(typeof item?.path === "string" && relativeFile.test(item.path) &&
      Number.isSafeInteger(item.bytes) && item.bytes >= 0 && item.bytes <= remaining, "Invalid analytical artifact");
    const previous = prior.get(item.path);
    if (previous?.entry.bytes === item.bytes && previous.entry.sha256 === item.sha256) {
      assets.push(previous.asset);
      remaining -= item.bytes;
      continue;
    }
    const path = join(root, ...item.path.split("/"));
    ensure(await realpath(path) === path, "Analytical artifacts must be ordinary files inside the publication directory");
    const bytes = await readBoundedFile(path, item.bytes, "Analytical artifact");
    ensure(bytes.length === item.bytes, "Analytical artifact differs in size: " + item.path);
    assets.push(bytes.toString("base64"));
    remaining -= item.bytes;
  }
  return checkPublication({manifest, assets});
}

export async function exportPublicationFolder(publication, output) {
  const {manifest, assets} = checkPublication(publication);
  const receipt = "studio-board.json";
  ensure(!manifest.artifacts.some(item => item.path.split("/")[0].toLowerCase() === receipt),
    "The board contains a reserved export path.");
  await mkdir(output);
  try {
    for (const [index, item] of manifest.artifacts.entries()) {
      const path = join(output, ...item.path.split("/"));
      if (dirname(path) !== output) await mkdir(dirname(path), {recursive: true});
      await writeFile(path, Buffer.from(assets[index], "base64"), {flag: "wx"});
    }
    // Write the receipt last so consumers can distinguish a complete publication.
    await writeFile(join(output, receipt), JSON.stringify(manifest, null, 2) + "\n", {flag: "wx"});
    return join(output, receipt);
  } catch (error) {
    await rm(output, {recursive: true, force: true});
    throw error;
  }
}

export async function exportBoardBook(pages, title, output) {
  ensure(pages.some(page => page.publication), "Add content to a board page before exporting.");
  const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  await mkdir(output);
  try {
    const links = [];
    const receipts = [];
    for (const [index, {id, title: label, publication}] of pages.entries()) {
      if (!publication) {
        links.push(`<li>${escape(label)} <small>Empty page</small></li>`);
        receipts.push({id, title: label, receipt: null});
        continue;
      }
      const folder = "page-" + (index + 1);
      const receipt = await exportPublicationFolder(publication, join(output, folder));
      links.push(`<li><a href="${folder}/composition-reader.html" target="board-page">${escape(label)}</a></li>`);
      receipts.push({id, title: label, receipt: folder + "/" + basename(receipt)});
    }
    const initial = receipts.find(page => page.receipt).receipt.split("/")[0] + "/composition-reader.html";
    const index = join(output, "index.html");
    await writeFile(index, `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><style>
body{margin:0;display:grid;grid-template-rows:auto minmax(0,1fr);min-height:100dvh;
background:#f4f8fb;color:#183442;font:16px system-ui}
header{padding:14px 20px;border-bottom:1px solid #b4c8dc;background:#fff}
h1{margin:0;font-size:1.3rem}ul{margin:9px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:12px;list-style:none}
a{color:#075e65}a:focus-visible{outline:2px solid #087f8c;outline-offset:3px}
small{color:#506a78}iframe{display:block;width:100%;height:100%;min-height:65dvh;border:0}
</style><header><h1>${escape(title)}</h1><nav aria-label="Board pages"><ul>${links.join("")}</ul></nav></header>
<iframe name="board-page" title="Analytical board page" src="${initial}"></iframe></html>`,
      {flag:"wx"});
    await writeFile(join(output, "studio-book.json"), JSON.stringify({title, pages: receipts}, null, 2) + "\n",
      {flag:"wx"});
    return index;
  } catch (error) {
    await rm(output, {recursive:true, force:true});
    throw error;
  }
}

export async function servePublication(value, {embedded = false} = {}) {
  const {manifest, assets} = checkPublication(value);
  const prefix = "/" + randomBytes(24).toString("hex");
  let files = new Map(manifest.artifacts.map(({path, sha256}, index) =>
    [prefix + "/" + path, {sha256, contents: Buffer.from(assets[index], "base64")}]));
  const aliasRoot = "studio-refresh-" + randomBytes(12).toString("hex");
  const aliases = new Map();
  let refreshSequence = 0;
  function replacePanel(next, id, {refresh = true} = {}) {
    checkPublication(next);
    const panel = next.manifest.components.find(item => item.id === id);
    ensure(panel && next.manifest.component_id === manifest.component_id, "Unknown board panel.");
    const target = prefix + "/" + panel.source;
    const nextFiles = new Map(next.manifest.artifacts.map(({path, sha256}, index) => {
      const name = prefix + "/" + path;
      const previous = files.get(name);
      return [name, previous?.sha256 === sha256 ? previous : {
        sha256, contents: Buffer.from(next.assets[index], "base64"),
      }];
    }));
    let source = panel.source;
    if (refresh) {
      const slash = source.lastIndexOf("/") + 1;
      source = source.slice(0, slash) + aliasRoot + "-" + (++refreshSequence) + "-" + source.slice(slash);
      const alias = prefix + "/" + source;
      const copies = [...nextFiles].filter(([path]) => path === target || path.startsWith(target + "/"))
        .map(([path, contents]) => [alias + path.slice(target.length), contents]);
      ensure(copies.length, "Board panel has no replacement artifact.");
      aliases.set(id, copies);
    }
    for (const resources of aliases.values()) {
      for (const [path, contents] of resources) nextFiles.set(path, contents);
    }
    files = nextFiles;
    return source;
  }
  function replaceLayout(next) {
    ensure(next.manifest.component_id === manifest.component_id, "Placement changed the board.");
    for (const name of [manifest.entry, manifest.native]) {
      const index = next.manifest.artifacts.findIndex(item => item.path === name);
      const item = next.manifest.artifacts[index];
      ensure(item, "Missing updated board artifact.");
      files.set(prefix + "/" + name, {sha256: item.sha256, contents: Buffer.from(next.assets[index], "base64")});
    }
  }
  const server = createServer((request, response) => {
    const path = request.url;
    if (request.headers.host !== new URL(origin).host || !["GET", "HEAD"].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    if (!path.endsWith("/") && !files.has(path) && files.has(path + "/index.html")) {
      response.writeHead(308, {Location: path + "/"}).end();
      return;
    }
    const name = path.endsWith("/") ? path + "index.html" : path;
    const bytes = files.get(name)?.contents;
    if (!bytes) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {"Content-Type": types[extname(name)] || "application/octet-stream",
      "Content-Length": bytes.length, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'self' data: blob:; connect-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'${embedded ? " file:" : ""}; base-uri 'none'; object-src 'none'; form-action 'none'`});
    response.end(request.method === "HEAD" ? undefined : bytes);
  });
  await new Promise((ready, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", ready);
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  return {origin, entry: origin + prefix + "/" + manifest.entry,
    ownsURL: url => url.startsWith(origin + prefix + "/"), replacePanel, replaceLayout, close: () => {server.close(); server.closeAllConnections();}};
}
