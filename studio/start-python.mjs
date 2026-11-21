import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname, isAbsolute, join, relative, sep} from "node:path";

const extras = "agent,compose,preview,python-project,reconstruction,slides";
const timeout = 240_000;
const missing = async (path, read) => {
  try { return await read(path); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
};
const remedy = "Install Python 3.11 or newer, set DIAGRAMENGINE_PYTHON to a prepared interpreter, or rerun with --editor-only.";

function isolatedEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) =>
    !/^PYTHON|^VIRTUAL_ENV$|^PYLAUNCHER_ALLOW_INSTALL$/i.test(name)));
}

function probe(executable, args, source) {
  return spawnSync(executable, args, {
    cwd: source, timeout: 12000, windowsHide: true, encoding: "utf8", env: isolatedEnv(),
  });
}

function findPython(source) {
  // Skip Windows Store execution aliases. A missing interpreter should
  // return to the terminal without opening Store or starting a download.
  const located = spawnSync("where.exe", ["python.exe"], {timeout: 4000, windowsHide: true, encoding: "utf8"});
  const executables = (located.stdout || "").split(/\r?\n/).filter(path =>
    isAbsolute(path) && !/[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(path));
  const candidates = [...executables.map(path => [path, []]),
    [join(process.env.WINDIR || "C:\\Windows", "py.exe"), ["-3"]]];
  const snippet = "import sys; assert sys.version_info >= (3, 11); print(sys.executable); print(sys.version.split()[0])";
  for (const [executable, prefix] of candidates) {
    const result = probe(executable, [...prefix, "-I", "-c", snippet], source);
    if (result.status !== 0) continue;
    const [path, version] = result.stdout.trim().split(/\r?\n/);
    if (isAbsolute(path) && version) return {path, version};
  }
  throw Error("Studio's Python tools could not find a compatible interpreter. " + remedy);
}

async function listPackage(directory) {
  const files = [];
  const entries = await readdir(directory, {withFileTypes: true});
  for (const entry of entries) {
    if (entry.name === "__pycache__" || entry.name.endsWith(".pyc")) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listPackage(path));
    else if (entry.isFile()) files.push(path);
    else throw Error("Studio setup cannot package a linked file at " + path + ".");
  }
  return files;
}

async function packageSnapshot(root, python) {
  const paths = [join(root, "LICENSE"), join(root, "pyproject.toml"),
    ...await listPackage(join(root, "python", "diagramengine"))].sort();
  const fingerprint = createHash("sha256").update(JSON.stringify(["studio-tools-v1", extras, python]));
  const files = new Map();
  for (const path of paths) {
    const name = relative(root, path);
    const bytes = await readFile(path);
    fingerprint.update(name).update("\0").update(String(bytes.length)).update("\0").update(bytes);
    files.set(name, bytes);
  }
  for (const asset of ["runtime.js", "style.css", "schema.json", "kernel.mjs"]) {
    const paired = files.get(join("python", "diagramengine", "assets", asset));
    const editor = await readFile(join(root, "inst", "assets", asset));
    if (!paired?.equals(editor)) throw Error("Python and Studio assets differ (" + asset +
      "). Build the paired DiagramEngine assets before setup.");
  }
  return {fingerprint: fingerprint.digest("hex"), files};
}

async function requireManagedDirectory(path) {
  const entry = await missing(path, lstat);
  if (entry && (!entry.isDirectory() || entry.isSymbolicLink() ||
      (await realpath(path)).toLowerCase() !== path.toLowerCase()))
    throw Error("Studio Python setup cannot use a redirected directory: " + path + ".");
}

function run(title, executable, args, cwd, hint) {
  console.log(title);
  const result = spawnSync(executable, args, {
    cwd, timeout, windowsHide: true, stdio: "inherit", env: isolatedEnv(),
  });
  if (result.status !== 0) {
    const reason = result.error?.code === "ETIMEDOUT" ? "timed out" :
      result.error?.message || "exited with " + (result.signal || result.status);
    throw Error(title + " " + reason + ". " + hint);
  }
}

const toolingProbe = String.raw`
from importlib.resources import files
from importlib.util import find_spec
from pathlib import Path
import sys
from diagramengine import PublishSource
from diagramengine.source_workflow import _read_source
for module in ("mcp", "numpy", "packaging", "PIL", "playwright", "pptx", "yaml"):
    if find_spec(module) is None:
        raise ImportError("The Studio tools need " + module)
root = Path(sys.argv[1]) / "inst" / "assets"
for name in ("runtime.js", "style.css", "schema.json", "kernel.mjs"):
    if files("diagramengine").joinpath("assets", name).read_bytes() != (root / name).read_bytes():
        raise ValueError("The installed DiagramEngine asset differs from this checkout: " + name)
`;

export async function preparePython(root, cache, {editorOnly = false} = {}) {
  const override = process.env.DIAGRAMENGINE_PYTHON;
  if (editorOnly) return null;
  if (override) {
    if (!isAbsolute(override) || probe(override, ["-I", "-c", toolingProbe, root], root).status !== 0)
      throw Error("The configured DIAGRAMENGINE_PYTHON could not load the Studio tools. " +
        "Install this checkout with its agent, compose, preview, python-project, reconstruction and slides extras " +
        "in that environment, unset the override for managed setup, or use --editor-only.");
    console.log("Using the configured Python tools: " + override);
    return {executable: override, managed: false};
  }

  const base = findPython(root);
  const {fingerprint, files} = await packageSnapshot(root, base);
  const store = join(cache, "Python");
  const environment = join(store, fingerprint.slice(0, 24));
  await requireManagedDirectory(store);
  await requireManagedDirectory(environment);
  const executable = join(environment, "Scripts", "python.exe");
  const marker = join(environment, ".diagramengine-studio-tools");
  const installed = await missing(marker, path => readFile(path, "utf8"));
  if (installed === fingerprint && probe(executable, ["-I", "-c", toolingProbe, root], root).status === 0) {
    console.log("Using checkout-matched Python tools: " + executable);
    return {executable, managed: true};
  }
  await mkdir(store, {recursive: true});
  // The editable checkout stays free of the installer's build product.
  const tempRoot = await realpath(tmpdir());
  const stage = await mkdtemp(join(tempRoot, "diagramengine-studio-setup-"));
  try {
    for (const [name, bytes] of files) {
      const target = join(stage, name);
      await mkdir(dirname(target), {recursive: true});
      await writeFile(target, bytes);
    }
    run("Creating checkout-specific Python tools", base.path, ["-I", "-m", "venv", environment], stage,
      remedy);
    run("Installing DiagramEngine and Studio Python dependencies", executable,
      ["-I", "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--prefer-binary",
        "--only-binary=:all:", "--retries", "1", "--timeout", "20", stage + "[" + extras + "]"],
      stage, "Check the Python package index and disk space, rerun setup, or use --editor-only.");
    if (probe(executable, ["-I", "-c", toolingProbe, root], stage).status !== 0)
      throw Error("The prepared Python tools did not load. Check the installation, or use --editor-only.");
    await writeFile(marker, fingerprint);
  } finally {
    const check = await missing(stage, realpath);
    if (check && dirname(check).toLowerCase() === tempRoot.toLowerCase() &&
        check.toLowerCase().startsWith(tempRoot.toLowerCase() + sep + "diagramengine-studio-setup-"))
      await rm(check, {recursive: true, force: true});
  }
  console.log("Python tools: " + executable);
  return {executable, managed: true};
}

export async function previewChannel(env = process.env) {
  if (env.DIAGRAMENGINE_PREVIEW_CHANNEL) return env.DIAGRAMENGINE_PREVIEW_CHANNEL;
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean);
  for (const [channel, file] of [
    ["chrome", join("Google", "Chrome", "Application", "chrome.exe")],
    ["msedge", join("Microsoft", "Edge", "Application", "msedge.exe")],
  ]) {
    for (const root of roots) {
      if ((await missing(join(root, file), lstat))?.isFile()) return channel;
    }
  }
  return null;
}

export function studioEnvironment(profile, python, channel, inherited = process.env) {
  const overrides = {DIAGRAMENGINE_STUDIO_PROFILE: profile};
  if (python) overrides.DIAGRAMENGINE_PYTHON = python.executable;
  if (channel) overrides.DIAGRAMENGINE_PREVIEW_CHANNEL = channel;
  const names = new Set(["ELECTRON_RUN_AS_NODE", ...Object.keys(overrides)]);
  const env = python?.managed ? isolatedEnv(inherited) : inherited;
  return {...Object.fromEntries(Object.entries(env).filter(([name]) => !names.has(name.toUpperCase()))),
    ...overrides};
}
