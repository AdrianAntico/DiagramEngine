import {cp, mkdir, rename, stat, writeFile} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

if (process.platform !== "win32" || !process.argv[2]) {
  throw Error("Run on Windows with a new output directory argument.");
}
const require = createRequire(import.meta.url);
const electron = require("electron");
const app = fileURLToPath(new URL("./", import.meta.url));
const output = resolve(process.argv[2]);
const distribution = join(app, "dist");
for (const name of ["main.mjs", "cli.mjs", "index.html", "preload.cjs", "renderer.js",
  "runtime.js", "style.css", "studio.css", "EDITOR-NOTICES.txt", "THIRD-PARTY-NOTICES.txt"]) {
  const info = await stat(join(distribution, name)).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info?.isFile() || !info.size)
    throw Error("Studio build is missing " + name + ". Build Studio before packaging.");
}
await mkdir(output);
await cp(resolve(electron, ".."), output, {recursive: true});
await rename(join(output, "electron.exe"), join(output, "DiagramEngine Studio.exe"));
const resources = join(output, "resources", "app");
await mkdir(resources);
await cp(distribution, join(resources, "dist"), {recursive: true});
await cp(join(app, "..", "LICENSE"), join(resources, "LICENSE"));
await writeFile(join(resources, "package.json"), JSON.stringify({
  name: "diagramengine-studio", version: "0.1.0", main: "dist/main.mjs", type: "module",
}));

await writeFile(join(output, "studio-cli.cmd"), [
  "@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
  '"%~dp0DiagramEngine Studio.exe" "%~dp0resources/app/dist/cli.mjs" %*',
  "exit /b %ERRORLEVEL%", "",
].join("\r\n"));
await cp(join(app, "install-windows.mjs"), join(resources, "install-windows.mjs"));
await writeFile(join(output, "install-studio.cmd"), [
  "@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
  "set ELECTRON_NO_ASAR=1",
  '"%~dp0DiagramEngine Studio.exe" "%~dp0resources/app/install-windows.mjs" %*',
  "exit /b %ERRORLEVEL%", "",
].join("\r\n"));

if (process.argv[3]) {
  const runtime = resolve(process.argv[3]);
  await cp(runtime, join(output, "resources", "runtime"), {recursive: true});
}
