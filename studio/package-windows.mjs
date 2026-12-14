import {cp, lstat, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from "node:fs/promises";
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from "node:path";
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
const appFiles = ["v8.scene3d.json", "main.mjs", "cli.mjs", "runner.mjs", "project.mjs", "live-client.cjs", "prepared-authoring-worker.mjs", "index.html", "preload.cjs",
  "renderer.js", "diagram-host.js", "runtime.js", "style.css", "studio.css", "paper.html", "scene3d.html", "kernel.mjs", "scene3d-runtime.js", "scene3d.css", "scene3d-shell.html", "appearance-init.js", "publication-views.py", "EDITOR-NOTICES.txt", "THIRD-PARTY-NOTICES.txt"];
appFiles.push("local_study.py","study_cloud.py","study_index.py","study_parts.py","study_vision.py","study_repair.py","study_routes.py");
for (const name of appFiles) {
  const info = await stat(join(distribution, name)).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info?.isFile() || !info.size)
    throw Error("Studio build is missing " + name + ". Build Studio before packaging.");
}
const runtime = process.argv[3] ? resolve(process.argv[3]) : null;
const option = process.argv[4];
if (option !== undefined && option !== "--python-only") throw Error("Expected --python-only.");
if (option && !runtime) throw Error("--python-only requires a runtime directory.");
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
const staging = await mkdtemp(join(dirname(output), ".diagramengine-portable-"));
const portable = join(staging, "app");
try {
  await mkdir(portable);
  await cp(resolve(electron, ".."), portable, {recursive: true});
  await rm(join(portable,"resources","default_app.asar"), {force:true});
  await rename(join(portable, "electron.exe"), join(portable, "DiagramEngine Studio.exe"));
  const resources = join(portable, "resources", "app");
  await mkdir(resources);
  const packagedDist = join(resources, "dist");
  await mkdir(packagedDist);
  for (const name of appFiles) await cp(join(distribution, name), join(packagedDist, name));
  await cp(join(app, "..", "LICENSE"), join(resources, "LICENSE"));
  await cp(join(app, "..", "NOTICE"), join(resources, "NOTICE"));
  const studioPackage = JSON.parse(await readFile(join(app, "package.json"), "utf8"));
  await writeFile(join(resources, "package.json"), JSON.stringify({
    name: "diagramengine-studio", version: studioPackage.version, main: "dist/main.mjs", type: "module",
  }));

  await writeFile(join(portable, "studio-agent.cmd"), [
    "@echo off", "setlocal", "set ELECTRON_RUN_AS_NODE=1",
    '"%~dp0DiagramEngine Studio.exe" "%~dp0resources/app/dist/live-client.cjs" %*',
    "exit /b %ERRORLEVEL%", "",
  ].join("\r\n"));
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

  if (runtime) {
    const bundled = join(portable, "resources", "runtime");
    const omitted = /^(?:plotengine|tableengine|textengine)(?:$|[.-])/i;
    await mkdir(bundled);
    for (const language of option === "--python-only" ? ["python"] : ["python", "R"]) {
      const source = join(runtime, language);
      const info = await lstat(source).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (info) {
        if (!info.isDirectory()) throw Error("Runtime entry must be a directory: " + language);
        await cp(source, join(bundled, language), {recursive: true,
          filter: path => !omitted.test(basename(path)) &&
            !(language==="python" && (basename(path)==="__pycache__" ||
              path===join(source,"Lib","site-packages","bin")))});
      }
    }
    execFileSync(process.execPath, [join(app, "verify-runtime.mjs"), bundled, join(distribution, "runtime.js")],
      {stdio: "inherit", windowsHide: true, timeout: 75000});
  }
  await requireNewDirectory(output);
  await rename(portable, output);
} finally {
  await rm(staging, {recursive: true, force: true});
}
