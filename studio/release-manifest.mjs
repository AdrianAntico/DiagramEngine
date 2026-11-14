import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {readFile, readdir, stat} from "node:fs/promises";
import {join, relative, resolve, sep} from "node:path";

const [folder, sourceOrVerify, inventoryPath] = process.argv.slice(2);
const verify = sourceOrVerify === "--verify";
if (!folder || (!verify && !/^[a-f0-9]{40}$/.test(sourceOrVerify ?? "")) || !inventoryPath)
  throw Error("Usage: node studio/release-manifest.mjs RELEASE_DIRECTORY SOURCE_SHA RUNTIME_VERSIONS_JSON\n" +
    "       node studio/release-manifest.mjs RELEASE_DIRECTORY --verify RELEASE_MANIFEST_JSON");
const root = resolve(folder);
const receipt = JSON.parse((await readFile(inventoryPath, "utf8")).replace(/^\uFEFF/, ""));
const electron = (await readFile(join(root, "version"), "utf8")).trim();
const files = [];
async function inventory(directory) {
  const entries = await readdir(directory, {withFileTypes: true});
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await inventory(path);
    else if (entry.isFile()) {
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(path)) hash.update(chunk);
      files.push({path: relative(root, path).split(sep).join("/"), bytes: (await stat(path)).size,
                  sha256: hash.digest("hex")});
    } else throw Error("Release contains a non-ordinary file: " + relative(root, path));
  }
}
await inventory(root);
if (verify) {
  if (!Array.isArray(receipt.files) || receipt.electron !== electron)
    throw Error("Invalid manifest or mismatched Electron version.");
  const expected = new Map(receipt.files.map(record => [record.path, record]));
  if (expected.size !== receipt.files.length) throw Error("Duplicate file path in the release manifest.");
  for (const current of files) {
    const record = expected.get(current.path);
    if (!record) throw Error("Unexpected release file: " + current.path);
    if (record.bytes !== current.bytes || record.sha256 !== current.sha256)
      throw Error("Release file differs from the manifest: " + current.path);
    expected.delete(current.path);
  }
  if (expected.size) throw Error("Missing release file: " + expected.keys().next().value);
  console.log("Verified " + files.length + " release files.");
} else {
  console.log(JSON.stringify({source: sourceOrVerify, electron, python: receipt.python, r: receipt.r, files}, null, 2));
}
