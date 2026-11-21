import {readBoundedFile} from "./read-file.mjs";
import {randomUUID} from "node:crypto";
import {basename, extname} from "node:path";

const imageTypes = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"};
const textTypes = [".md", ".txt", ".py", ".r", ".sql", ".json", ".yaml", ".yml", ".dot", ".mmd"];
const max = 8 * 1024 * 1024;
const maxClipboardPixels = 16_000_000;

function referenceBytes(item) {
  return Buffer.byteLength(item.content, item.type === "text/plain" ? "utf8" : "base64");
}

function signature(bytes, type) {
  if (type === "image/png") return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (type === "image/jpeg") return bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
  if (type === "image/webp") return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
}

export function checkReferences(items) {
  if (!Array.isArray(items) || items.length > 20) throw Error("Use up to 20 reference files");
  const ids = new Set();
  let total = 0;
  for (const item of items) {
    if (!item || Object.keys(item).length !== 4 || !["id", "name", "type", "content"].every(name => Object.hasOwn(item, name)) ||
        !/^[0-9a-f-]{36}$/.test(item.id) || ids.has(item.id) ||
        typeof item.name !== "string" || !item.name || item.name.length > 180 || /[\\/:*?"<>|\x00-\x1f]/.test(item.name) ||
        typeof item.content !== "string") throw Error("Invalid reference record");
    ids.add(item.id);
    const ext = extname(item.name).toLowerCase();
    if (item.type === "text/plain" && textTypes.includes(ext)) {
      if (item.content.includes("\0")) throw Error("Reference text contains NUL");
      total += Buffer.byteLength(item.content);
    } else if (imageTypes[ext] === item.type) {
      const bytes = Buffer.from(item.content, "base64");
      if (bytes.toString("base64") !== item.content || !signature(bytes, item.type)) throw Error("Invalid raster image");
      total += bytes.length;
    } else throw Error("Unsupported reference format");
    if (total > max) throw Error("References exceed the combined 8 MiB limit");
  }
  return items;
}

export async function readReference(path, limit = max) {
  const name = basename(path), ext = extname(name).toLowerCase();
  const type = imageTypes[ext] || (textTypes.includes(ext) ? "text/plain" : null);
  if (!type) throw Error("Choose a PNG, JPEG, WebP, or supported text document");
  const bytes = await readBoundedFile(path, limit, "Reference");
  const content = type === "text/plain" ? new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes) : bytes.toString("base64");
  return checkReferences([{id: randomUUID(), name, type, content}])[0];
}

export async function readReferenceFiles(paths, existing) {
  if (paths.length > 20 - existing.length) throw Error("Use up to 20 reference files");
  let remaining = max - existing.reduce((total, item) => total + referenceBytes(item), 0);
  const imported = [];
  for (const path of paths) {
    const reference = await readReference(path, remaining);
    imported.push(reference);
    remaining -= referenceBytes(reference);
  }
  return imported;
}

export async function readClipboardReference(clipboard, preferText = false) {
  const type = "image/png";
  const items = await clipboard.read();
  if (preferText && items.some(item => item.types.includes("text/plain"))) return null;
  const item = items.find(item => item.types.includes(type));
  if (!item) return null;

  const blob = await item.getType(type);
  if (blob.size > max) throw Error("The pasted image exceeds the 8 MiB reference limit.");
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (bytes.length < 33 || !signature(bytes, type) || bytes.readUInt32BE(8) !== 13 ||
      bytes.toString("ascii", 12, 16) !== "IHDR") throw Error("Invalid raster image");
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height) throw Error("Invalid raster image");
  if (width * height > maxClipboardPixels) throw Error("Paste an image of at most 16 million pixels.");

  return checkReferences([{
    id: randomUUID(), name: "Pasted image.png", type, content: bytes.toString("base64"),
  }])[0];
}
