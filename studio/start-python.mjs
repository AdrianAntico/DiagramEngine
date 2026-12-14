import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {basename, dirname, isAbsolute, join, relative, sep} from "node:path";

const extras = "agent,compose,kubernetes,preview,python-project,reconstruction,slides,studio-trace,workflows";
const timeout = 240_000;
const healthTimeout = 30_000;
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

function probe(executable, args, source, limit = 12000) {
  return spawnSync(executable, args, {
    cwd: source, timeout: limit, windowsHide: true, encoding: "utf8", env: isolatedEnv(),
  });
}

function findPython(source) {
  // Skip Windows Store execution aliases. A missing interpreter should
  // return to the terminal without opening Store or starting a download.
  const storeAlias = /[\\/]Microsoft[\\/]WindowsApps[\\/]/i;
  const located = spawnSync("where.exe", ["python.exe", "py.exe", "pymanager.exe"],
    {timeout: 4000, windowsHide: true, encoding: "utf8"});
  const paths = (located.stdout || "").split(/\r?\n/).filter(isAbsolute);
  const launchers = [join(process.env.WINDIR || "C:\\Windows", "py.exe"),
    ...paths.filter(path => basename(path).toLowerCase() === "pymanager.exe" ||
      (basename(path).toLowerCase() === "py.exe" && !storeAlias.test(path)))];
  // The installer manager and the legacy launcher both support this listing
  // command. It does not select a runtime or request an installation.
  const registrations = [...new Set(launchers)].flatMap(launcher =>
    (probe(launcher, ["--list-paths"], source).stdout || "").split(/\r?\n/)
      .map(line => line.match(/^\s*-\S+\s+(?:\*\s+)?(.+)$/)?.[1]));
  const candidates = [...paths.filter(path => basename(path).toLowerCase() === "python.exe"), ...registrations]
    .filter(path => path && isAbsolute(path) && !storeAlias.test(path));
  const snippet = "import ensurepip, sys, venv; assert sys.version_info >= (3, 11); print(sys.executable); print(sys.version.split()[0])";
  for (const executable of new Set(candidates)) {
    const result = probe(executable, ["-I", "-B", "-c", snippet], source);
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
from importlib import import_module
from importlib.metadata import version
from importlib.resources import files
from pathlib import Path
import sys
try:
    import tomllib
except ModuleNotFoundError:
    import tomli as tomllib
from diagramengine import PublishSource
from diagramengine.source_workflow import _read_source
from packaging.requirements import Requirement
checkout = Path(sys.argv[1])
declarations = tomllib.loads((checkout / "pyproject.toml").read_text(encoding="utf-8"))["project"]
for extra in sys.argv[2].split(","):
    for declaration in declarations["optional-dependencies"][extra]:
        requirement = Requirement(declaration)
        if requirement.marker and not requirement.marker.evaluate({"extra": extra}):
            continue
        installed_version = version(requirement.name)
        if not requirement.specifier.contains(installed_version, prereleases=True):
            raise ValueError(f"The Studio tools need {requirement}; found {installed_version}")
for module in ("cv2", "mcp", "numpy", "PIL.Image", "playwright.sync_api", "pptx", "yaml"):
    import_module(module)
root = checkout / "inst" / "assets"
for name in ("runtime.js", "style.css", "schema.json", "kernel.mjs"):
    if files("diagramengine").joinpath("assets", name).read_bytes() != (root / name).read_bytes():
        raise ValueError("The installed DiagramEngine asset differs from this checkout: " + name)
expected = checkout / "python" / "diagramengine"
installed = files("diagramengine")
for source in expected.rglob("*"):
    relative = source.relative_to(expected)
    if "__pycache__" in relative.parts or source.suffix == ".pyc" or not source.is_file():
        continue
    selected = installed.joinpath(*relative.parts)
    if not selected.is_file() or selected.read_bytes() != source.read_bytes():
        raise ValueError("The installed DiagramEngine package differs from this checkout: " + str(relative))
`;

function toolingProblem(executable, root) {
  const result = probe(executable, ["-I", "-B", "-c", toolingProbe, root, extras], root, healthTimeout);
  if (result.status === 0) return null;
  if (result.error?.code === "ETIMEDOUT") return "Python tool verification timed out after " + healthTimeout / 1000 + " seconds";
  return result.stderr?.trim().split(/\r?\n/).at(-1) ||
    result.error?.message || "Python exited with " + (result.status ?? result.signal);
}

export async function selectPython(root, {editorOnly = false} = {}) {
  const override = process.env.DIAGRAMENGINE_PYTHON;
  if (editorOnly) return null;
  if (override) {
    const cause = isAbsolute(override) ? toolingProblem(override, root) : "Use the full interpreter path";
    if (cause) {
      throw Error("The configured DIAGRAMENGINE_PYTHON could not load the Studio tools. " + cause + ". " +
        "Install this checkout with its agent, compose, kubernetes, preview, python-project, reconstruction, slides, studio-trace and workflows extras " +
        "in that environment, unset the override for managed setup, or use --editor-only.");
    }
    return {path: override, managed: false};
  }
  const base = findPython(root);
  return {...base, managed: true, snapshot: await packageSnapshot(root, base)};
}

export async function preparePython(root, localData, base) {
  if (!base) return null;
  if (!base.managed) {
    console.log("Using the configured Python tools: " + base.path);
    return {executable: base.path, managed: false};
  }
  const {fingerprint, files} = base.snapshot;
  // Windows native imports have shorter path limits than ordinary reads.
  // Keep one checkout-bound hash rather than nesting under the profile hash.
  const store = join(localData, "DiagramTools");
  const identity = createHash("sha256").update(root.toLowerCase()).update("\0").update(fingerprint).digest("hex");
  const environment = join(store, identity.slice(0, 20));
  await requireManagedDirectory(store);
  await requireManagedDirectory(environment);
  const executable = join(environment, "Scripts", "python.exe");
  const marker = join(environment, ".diagramengine-studio-tools");
  const installed = await missing(marker, path => readFile(path, "utf8"));
  if (installed === fingerprint && !toolingProblem(executable, root)) {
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
    const cause = toolingProblem(executable, root);
    if (cause)
      throw Error("The prepared Python tools did not load. " + cause + ". Check the installation, or use --editor-only.");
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
