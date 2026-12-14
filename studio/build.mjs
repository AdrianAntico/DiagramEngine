import {build} from "esbuild";
import {cp, mkdir, readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";

const studioDirectory = fileURLToPath(new URL(".", import.meta.url));
process.chdir(studioDirectory);
await mkdir("dist", {recursive: true});
await build({
  absWorkingDir: studioDirectory,
  entryPoints: ["main.mjs", "cli.mjs", "project.mjs", "runner.mjs", "prepared-authoring-worker.mjs"],
  outdir: "dist", outExtension: {".js": ".mjs"}, platform: "node",
  format: "esm", bundle: true, external: ["electron"],
});
const client = await build({
  absWorkingDir: studioDirectory,
  metafile: true, entryPoints: ["renderer.js"], outfile: "dist/renderer.js", platform: "browser",
  format: "iife", bundle: true, legalComments: "linked", preserveSymlinks: true,
});
await build({
  absWorkingDir: studioDirectory,
  entryPoints: ["diagram-host.js"], outfile: "dist/diagram-host.js",
  platform: "browser", format: "esm", bundle: true,
});
await Promise.all([
  ...["local_study.py","study_cloud.py","study_index.py","study_parts.py","study_vision.py","study_repair.py","study_routes.py"].map(name=>cp(name,"dist/"+name)),
  cp("../tests/fixtures/scene3d/ls1.scene3d.json", "dist/v8.scene3d.json"),
  cp("../examples/overview-detail-publication.py", "dist/publication-views.py"),
  ...["index.html", "paper.html", "scene3d.html", "studio.css", "live-client.cjs", "preload.cjs", "appearance-init.js"].map(async name =>
    writeFile("dist/" + name, (await readFile(name, "utf8")).replace(/\r\n/g, "\n"))),
  ...["runtime.js", "style.css", "kernel.mjs", "scene3d-runtime.js", "scene3d.css", "scene3d-shell.html", "THIRD-PARTY-NOTICES.txt"].map(name => cp("../inst/assets/" + name, "dist/" + name)),
]);
const packages = new Set(Object.keys(client.metafile.inputs).flatMap(path => {
  const parts = path.split("/");
  if (parts[0] !== "node_modules") return [];
  return [parts[1].startsWith("@") ? parts.slice(1, 3).join("/") : parts[1]];
}));
if (!packages.size) throw Error("The bundled editor has no third-party notice entries.");
const notices = [];
for (const name of [...packages].sort()) {
  let license;
  for (const leaf of ["LICENSE", "LICENSE.md", "LICENSE.txt"]) {
    license = await readFile("node_modules/" + name + "/" + leaf, "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (license) break;
  }
  if (!license) throw Error("Missing bundled editor license: " + name);
  notices.push(name + "\n" + license);
}
await writeFile("dist/EDITOR-NOTICES.txt", notices.join("\n\n"));
