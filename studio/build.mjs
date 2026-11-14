import {build} from "esbuild";
import {cp, mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
await mkdir("dist", {recursive: true});
await build({
  entryPoints: ["main.mjs", "cli.mjs", "project.mjs"],
  outdir: "dist", outExtension: {".js": ".mjs"}, platform: "node",
  format: "esm", bundle: true, external: ["electron"],
});
await Promise.all([
  ...["index.html", "renderer.js", "studio.css", "preload.cjs"].map(name => cp(name, "dist/" + name)),
  ...["runtime.js", "style.css", "THIRD-PARTY-NOTICES.txt"].map(name => cp("../inst/assets/" + name, "dist/" + name)),
]);
