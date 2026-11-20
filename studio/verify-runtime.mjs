import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {basename, join, resolve} from "node:path";

const run = promisify(execFile);
const [directory, editorAsset] = process.argv.slice(2);
if (!directory) throw Error("Usage: node studio/verify-runtime.mjs RUNTIME_DIRECTORY [STUDIO_EDITOR_ASSET]");
const root = resolve(directory);
const python = join(root, "python", "python.exe");
const r = join(root, "R", "bin", "Rscript.exe");
const env = {...process.env};
for (const key of Object.keys(env)) {
  if (/^(?:PYTHON[A-Z_]*|R_(?:HOME|USER|LIBS.*|ENVIRON.*|PROFILE.*))$/i.test(key)) delete env[key];
}
Object.assign(env, {R_LIBS_SITE: "NULL", R_LIBS_USER: "NULL", DIAGRAMENGINE_PYTHON: python});
const options = {env, windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024};
const pyProbe = String.raw`
import importlib.metadata as md
import json, pathlib, site, sys
import diagramengine, lxml.etree, polars, pptx
root = pathlib.Path(sys.executable).parent.resolve()
assert site.ENABLE_USER_SITE is not True
assert all(pathlib.Path(path).resolve().is_relative_to(root) for path in sys.path)
for module in (diagramengine, lxml.etree, polars, pptx):
    assert pathlib.Path(module.__file__).resolve().is_relative_to(root), module.__name__
packages = sorted((d.metadata["Name"], d.version) for d in md.distributions())
assert len({name.lower() for name, version in packages}) == len(packages)
assert int(polars.Series([1, 2]).sum()) == 3
assert lxml.etree.fromstring(b"<witness/>").tag == "witness"
deck = pptx.Presentation()
deck.slides.add_slide(deck.slide_layouts[0])
print(json.dumps({"version": sys.version.split()[0], "packages": dict(packages)}))
`;
const rProbe = String.raw`
bundled <- normalizePath(.Library, winslash="/")
stopifnot(identical(normalizePath(.libPaths(), winslash="/"), bundled))
invisible(loadNamespace("DiagramEngine"))
stopifnot(all(vapply(setdiff(loadedNamespaces(),"base"), function(name) {
  startsWith(normalizePath(getNamespaceInfo(getNamespace(name), "path"), winslash="/"), paste0(bundled, "/"))
}, logical(1))))
stopifnot(data.table::data.table(x=c(1L,2L))[,sum(x)] == 3L)
packages <- installed.packages(lib.loc=.Library)
cat(jsonlite::toJSON(list(version=as.character(getRversion()),
                          packages=as.list(setNames(packages[,"Version"], packages[,"Package"]))),
                     auto_unbox=TRUE))
`;
async function probe(executable, args) {
  try {
    return await run(executable, args, options);
  } catch (error) {
    const reason = error.stderr?.trim() || ("Process exited with " + (error.code ?? error.signal ?? "an error"));
    throw Error(basename(executable) + " bundled runtime check failed. " + reason);
  }
}
const hasPython = existsSync(python), hasR = existsSync(r);
if (!hasPython && !hasR) throw Error("The runtime folder has no bundled Python or R.");
if (editorAsset) {
  const expected = await readFile(editorAsset);
  for (const [language, available, path] of [
    ["Python", hasPython, join(root, "python", "Lib", "site-packages", "diagramengine", "assets", "runtime.js")],
    ["R", hasR, join(root, "R", "library", "DiagramEngine", "assets", "runtime.js")],
  ]) {
    if (!available) continue;
    const installed = await readFile(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!installed?.equals(expected))
      throw Error(language + " DiagramEngine editor differs from the Studio build. Install the matching DiagramEngine package.");
  }
}

const results = {};
if (hasPython) {
  const result = await probe(python, ["-I", "-c", pyProbe]);
  if (result.stderr) process.stderr.write(result.stderr);
  results.python = JSON.parse(result.stdout);
}
if (hasR) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-runtime-probe-"));
  try {
    const script = join(work, "probe.R");
    await writeFile(script, rProbe);
    const result = await probe(r, ["--vanilla", script]);
    if (result.stderr) process.stderr.write(result.stderr);
    results.r = JSON.parse(result.stdout);
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}
console.log(JSON.stringify(results, null, 2));
