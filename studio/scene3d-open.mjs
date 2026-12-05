import {createHash} from "node:crypto";

// Recent paths use the same strict equality as assign(), not a resolved path.
export function rememberRecent(paths, file) {
  return [file, ...paths.filter(p => p !== file)].slice(0, 8);
}

// Must match js/scene3d/compile.js. Studio hashes these exact UTF-8 bytes.
export function canonicalSpecJSON(spec) {
  return JSON.stringify(spec).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function plainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function scene3dRecord(value) {
  return plainObject(value) && value.format === "DiagramEngineScene3D" && value.version === 1;
}

function decodeAttribute(value) {
  return value.replace(/&(?:amp|lt|gt|quot|#39|#x27);/gi, token => {
    const name = token.slice(1, -1).toLowerCase();
    return {amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", "#x27": "'"}[name] ?? token;
  });
}

function attribute(source, name) {
  const match = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s\"'=<>`]+))", "i").exec(source);
  if (!match) return null;
  return decodeAttribute(match[1] ?? match[2] ?? match[3]);
}

function metaContent(html, name) {
  const tags = /<meta\b([^>]*?)\/?>/gi;
  let match;
  while ((match = tags.exec(html))) {
    if (attribute(match[1], "name")?.toLowerCase() === name) return attribute(match[1], "content");
  }
  return null;
}

function specScriptBody(html) {
  const tags = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = tags.exec(html))) {
    const id = attribute(match[1], "id");
    const type = attribute(match[1], "type");
    if (id === "de-scene3d-spec" && type?.toLowerCase() === "application/json") return match[2];
  }
  return null;
}

const notScene = {ok: false, reason: "not a DiagramEngine scene3d HTML file"};

// Reads tags only. The caller's HTML is never evaluated or loaded.
export function authenticateScene3DHtml(html) {
  if (typeof html !== "string") return notScene;
  const generator = metaContent(html, "generator");
  if (!generator || !generator.includes("DiagramEngine") || !generator.includes("scene3d")) return notScene;
  const body = specScriptBody(html);
  const sha = metaContent(html, "de-scene3d-sha256");
  if (body === null || sha === null) return notScene;
  const digest = createHash("sha256").update(body).digest("hex");
  if (sha !== digest) return {ok: false, reason: "hash mismatch"};
  let spec;
  try { spec = JSON.parse(body); }
  catch { return notScene; }
  if (!scene3dRecord(spec)) return notScene;
  return {ok: true, spec};
}
