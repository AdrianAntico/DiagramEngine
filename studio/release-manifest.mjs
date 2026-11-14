import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {readFile, readdir, stat} from "node:fs/promises";
import {join, relative, resolve, sep} from "node:path";

const [folder, source, inventoryPath] = process.argv.slice(2);
if (!folder || !/^[a-f0-9]{40}$/.test(source ?? "") || !inventoryPath)
  throw Error("Usage: node studio/release-manifest.mjs RELEASE_DIRECTORY SOURCE_SHA RUNTIME_VERSIONS_JSON");
const root = resolve(folder);
const runtime = JSON.parse((await readFile(inventoryPath, "utf8")).replace(/^\uFEFF/, ""));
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
console.log(JSON.stringify({source, electron, ...runtime, files}, null, 2));
