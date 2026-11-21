import {spawn, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {lstat, mkdir, open, readFile, realpath, stat, unlink, writeFile} from "node:fs/promises";
import {homedir} from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {preparePython, previewChannel, selectPython, studioEnvironment} from "./start-python.mjs";

const usage = "From a DiagramEngine checkout, run node studio/start-windows.mjs [--check-only | --prepare-only] [--editor-only] on Windows.";
const node = process.execPath;
const [major, minor] = process.versions.node.split(".").map(Number);
const installTimeout = 150_000;

async function ifPresent(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

async function requireFile(path, remedy) {
  if (!(await ifPresent(() => lstat(path)))?.isFile()) throw Error(remedy);
}

async function requireLocalDirectory(path) {
  const info = await ifPresent(() => lstat(path));
  if (info && (!info.isDirectory() || info.isSymbolicLink() ||
      (await realpath(path)).toLowerCase() !== path.toLowerCase())) {
    throw Error("Setup cannot use a linked or redirected directory: " + path +
      ". Use a separate checkout with its own dependencies and build output.");
  }
}

function run(title, args, cwd, timeout, remedy, env = process.env) {
  console.log(title);
  const result = spawnSync(node, args, {cwd, env, stdio: "inherit", windowsHide: true, timeout});
  if (result.status !== 0) {
    const reason = result.error?.code === "ETIMEDOUT" ? "timed out" :
      result.error?.message || "exited with " + (result.status ?? result.signal);
    throw Error(title + " " + reason + ". " + remedy);
  }
}

async function prepareDependencies(name, cwd, npm, sentinel) {
  const fingerprint = createHash("sha256").update(process.arch + ":" + major)
    .update(await readFile(join(cwd, "package.json")))
    .update(await readFile(join(cwd, "package-lock.json"))).digest("hex");
  // npm ci owns this directory. The marker records a completed lockfile install,
  // and the entry point catches missing dependencies after a partial cleanup.
  const marker = join(cwd, "node_modules", ".diagramengine-studio-install");
  const installed = await ifPresent(() => readFile(marker, "utf8"));
  if (installed === fingerprint && (await ifPresent(() => lstat(join(cwd, sentinel))))?.isFile()) {
    console.log("Using locked " + name + " dependencies");
    return;
  }
  const remedy = "Check access to the npm registry and available disk space, and use a writable checkout before rerunning setup.";
  // esbuild resolves its locked platform binary. Install Electron explicitly
  // below so dependency lifecycle scripts do not provision a second runtime.
  run("Installing locked " + name + " dependencies",
    [npm, "ci", "--global=false", "--workspaces=false", "--include=dev", "--include=optional",
      "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline", "--fetch-retries=1", "--fetch-timeout=30000"],
    cwd, installTimeout, remedy);
  await requireFile(join(cwd, sentinel), "The " + name + " install is incomplete. " + remedy);
  await writeFile(marker, fingerprint);
}

async function acquireSetupLock(path) {
  try {
    return await open(path, "wx");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const owner = await ifPresent(() => readFile(path, "utf8"));
    throw Error("Studio setup is already running or was interrupted (PID " + (owner?.trim() || "unknown") +
      "). Wait for that setup to finish. If it has already exited, remove the stale lock at " + path + ".");
  }
}

async function launch(executable, studio, env) {
  await new Promise((onClose, onError) => {
    const child = spawn(executable, [studio], {cwd: studio, env, stdio: "inherit", windowsHide: true});
    child.once("error", onError);
    child.once("close", (code, signal) => {
      if (code === 0) onClose();
      else onError(Error("Diagram Studio exited with " + (code ?? signal) + ". See the Electron output above."));
    });
  });
}

async function main(args) {
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage);
    return;
  }
  const flags = new Set(args);
  if (process.platform !== "win32" || flags.size !== args.length ||
      (flags.has("--check-only") && flags.has("--prepare-only")) ||
      args.some(name => !["--check-only", "--prepare-only", "--editor-only"].includes(name))) throw Error(usage);
  const checkOnly = flags.has("--check-only");
  const prepareOnly = flags.has("--prepare-only");
  if (major < 22 || (major === 22 && minor < 12)) {
    throw Error("Studio setup needs Node.js 22.12.0 or newer with npm. Update Node.js, then rerun setup.");
  }
  const npm = join(dirname(node), "node_modules", "npm", "bin", "npm-cli.js");
  await requireFile(npm, "The selected Node.js installation is missing npm. Use a Windows Node.js installation that includes npm.");
  const studio = await realpath(fileURLToPath(new URL(".", import.meta.url)));
  const root = dirname(studio);
  for (const name of ["runtime.js", "style.css", "THIRD-PARTY-NOTICES.txt"]) {
    await requireFile(join(root, "inst", "assets", name),
      "The checkout is missing the maintained asset " + name + ". Restore inst/assets from the repository before setup.");
  }
  const localData = resolve(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"));
  const cache = join(localData, "Diagram Studio Development",
    createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0, 20));
  const profile = resolve(process.env.DIAGRAMENGINE_STUDIO_PROFILE || join(cache, "Profile"));
  const profileEntry = await ifPresent(() => stat(profile));
  if (profileEntry && !profileEntry.isDirectory())
    throw Error("The development profile is a file: " + profile +
      ". Choose a writable directory for DIAGRAMENGINE_STUDIO_PROFILE.");
  // npm ci replaces node_modules in its working directory. Refuse links so
  // the install and the build cannot write into another checkout.
  for (const path of [join(root, "node_modules"), join(studio, "node_modules"), join(studio, "dist"), cache]) {
    await requireLocalDirectory(path);
  }
  // Refuse an incompatible interpreter or mismatched package before acquiring
  // dependencies. Check-only can report setup requirements without writing files.
  const base = await selectPython(root, {editorOnly: flags.has("--editor-only")});
  const channel = await previewChannel();
  if (checkOnly) {
    console.log("Node.js and npm: " + node);
    console.log(base ? "Python " + (base.managed ? "base interpreter: " : "tools: ") + base.path :
      "Editor-only setup skips Python provisioning.");
    console.log(channel ? "Rendered publication browser: " + channel : "Rendered publication browser: install Chrome or Edge.");
    console.log("Development profile: " + profile);
    console.log("Setup preflight passed. Run without --check-only to install or open Diagram Studio.");
    return;
  }
  await mkdir(cache, {recursive: true});
  const lock = join(cache, "setup.lock");
  const lease = await acquireSetupLock(lock);
  const electronDirectory = join(studio, "node_modules", "electron");
  const executable = join(electronDirectory, "dist", "electron.exe");
  let python;
  try {
    await lease.writeFile(String(process.pid));
    await prepareDependencies("editor", root, npm, "node_modules/esbuild/bin/esbuild");
    await prepareDependencies("Studio", studio, npm, "node_modules/electron/install.js");
    await requireLocalDirectory(electronDirectory);
    await requireLocalDirectory(join(electronDirectory, "dist"));
    // Electron's npm package downloads its pinned executable on demand.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      !/^(ELECTRON_OVERRIDE_DIST_PATH|ELECTRON_INSTALL_(PLATFORM|ARCH)|npm_config_(platform|arch))$/i.test(name)));
    run("Checking the pinned Electron runtime", [join(electronDirectory, "install.js")], studio, installTimeout,
      "Check access to Electron's release download and available disk space, then rerun setup.", env);
    await requireFile(executable, "Electron setup did not install the Windows executable. Rerun setup after checking the download.");
    run("Building Diagram Studio", [join(studio, "build.mjs")], studio, 45_000,
      "Check the build errors above and rerun from a complete DiagramEngine checkout.");
    python = await preparePython(root, localData, base);
  } finally {
    await lease.close();
    await unlink(lock);
  }
  console.log("Development profile: " + profile);
  if (python && !channel)
    console.log("Rendered publication review needs an installed Chrome or Edge browser.");
  if (prepareOnly) console.log("Diagram Studio is ready. Rerun without --prepare-only to open it.");
  else await launch(executable, studio, studioEnvironment(profile, python, channel));
}

main(process.argv.slice(2)).catch(error => {
  console.error("Diagram Studio setup: " + error.message);
  if (error.code === "EACCES" || error.code === "EPERM")
    console.error("Use a checkout and profile writable by your Windows account. Close any tool that is locking the named path and rerun.");
  process.exitCode = 1;
});
