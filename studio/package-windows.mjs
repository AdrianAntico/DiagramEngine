import {cp, lstat, mkdir, mkdtemp, rename, rm, stat, writeFile} from "node:fs/promises";
import {dirname, isAbsolute, join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";

if (process.platform !== "win32" || !process.argv[2]) {
  throw Error("Run on Windows with a new output directory argument.");
}
const require = createRequire(import.meta.url);
const electron = require("electron");
const app = fileURLToPath(new URL("./", import.meta.url));
const output = resolve(process.argv[2]);
const distribution = join(app, "dist");
const appFiles = ["main.mjs", "cli.mjs", "runner.mjs", "project.mjs", "index.html", "preload.cjs",
  "renderer.js", "runtime.js", "style.css", "studio.css", "EDITOR-NOTICES.txt", "THIRD-PARTY-NOTICES.txt"];
for (const name of appFiles) {
  const info = await stat(join(distribution, name)).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info?.isFile() || !info.size)
    throw Error("Studio build is missing " + name + ". Build Studio before packaging.");
}
const runtime = process.argv[3] ? resolve(process.argv[3]) : null;
if (runtime) {
  if (!(await stat(runtime)).isDirectory()) throw Error("Choose a runtime directory.");
  const inside = relative(runtime, output);
  if (!inside || (!isAbsolute(inside) && inside !== ".." && !inside.startsWith(".." + sep)))
    throw Error("Choose an output directory outside the bundled runtime.");
}
async function requireNewDirectory(path) {
  await lstat(path).then(
    () => { throw Error("Portable output already exists. Choose a new directory."); },
    error => { if (error.code !== "ENOENT") throw error; },
  );
}
await requireNewDirectory(output);
if (runtime) {
  // Probe before copying the runtime or publishing an installable folder.
  execFileSync(process.execPath, [join(app, "verify-runtime.mjs"), runtime, join(distribution, "runtime.js")],
    {stdio: "inherit", windowsHide: true, timeout: 75000});
}
const staging = await mkdtemp(join(dirname(output), ".diagramengine-portable-"));
const portable = join(staging, "app");
try {
  await mkdir(portable);
  await cp(resolve(electron, ".."), portable, {recursive: true});
  await rename(join(portable, "electron.exe"), join(portable, "DiagramEngine Studio.exe"));
  const resources = join(portable, "resources", "app");
  await mkdir(resources);
  const packagedDist = join(resources, "dist");
  await mkdir(packagedDist);
  for (const name of appFiles) await cp(join(distribution, name), join(packagedDist, name));
  await cp(join(app, "..", "LICENSE"), join(resources, "LICENSE"));
  await writeFile(join(resources, "package.json"), JSON.stringify({
    name: "diagramengine-studio", version: "0.1.0", main: "dist/main.mjs", type: "module",
  }));

  await writeFile(join(portable, "studio-cli.cmd"), [
    "@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
    '"%~dp0DiagramEngine Studio.exe" "%~dp0resources/app/dist/cli.mjs" %*',
    "exit /b %ERRORLEVEL%", "",
  ].join("\r\n"));
  await cp(join(app, "install-windows.mjs"), join(resources, "install-windows.mjs"));
  await writeFile(join(portable, "install-studio.cmd"), [
    "@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
    "set ELECTRON_NO_ASAR=1",
    '"%~dp0DiagramEngine Studio.exe" "%~dp0resources/app/install-windows.mjs" %*',
    "exit /b %ERRORLEVEL%", "",
  ].join("\r\n"));

  if (runtime) await cp(runtime, join(portable, "resources", "runtime"), {recursive: true});
  await requireNewDirectory(output);
  await rename(portable, output);
} finally {
  await rm(staging, {recursive: true, force: true});
}
