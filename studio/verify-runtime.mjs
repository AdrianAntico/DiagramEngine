import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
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
import diagramengine, jsonschema, lxml.etree, plotengine, polars, pptx, pyarrow, tableengine, textengine
root = pathlib.Path(sys.executable).parent.resolve()
assert site.ENABLE_USER_SITE is not True
assert all(pathlib.Path(path).resolve().is_relative_to(root) for path in sys.path)
for module in (diagramengine, jsonschema, lxml.etree, plotengine, polars, pptx, pyarrow, tableengine, textengine):
    assert pathlib.Path(module.__file__).resolve().is_relative_to(root), module.__name__
jsonschema.validate({"count": 2}, {"type": "object", "properties": {"count": {"type": "integer"}}})
packages = sorted((d.metadata["Name"], d.version) for d in md.distributions())
assert len({name.lower() for name, version in packages}) == len(packages)
assert int(polars.Series([1, 2]).sum()) == 3
assert pyarrow.array([1, 2]).to_pylist() == [1, 2]
assert lxml.etree.fromstring(b"<witness/>").tag == "witness"
deck = pptx.Presentation()
deck.slides.add_slide(deck.slide_layouts[0])
print(json.dumps({"version": sys.version.split()[0], "packages": dict(packages)}))
`;
const rProbe = String.raw`
bundled <- normalizePath(.Library, winslash="/")
stopifnot(identical(normalizePath(.libPaths(), winslash="/"), bundled))
for (name in c("DiagramEngine","PlotEngine","TableEngine","TextEngine")) loadNamespace(name)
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
if (editorAsset) {
  const expected = await readFile(editorAsset);
  for (const [language, path] of [
    ["Python", join(root, "python", "Lib", "site-packages", "diagramengine", "assets", "runtime.js")],
    ["R", join(root, "R", "library", "DiagramEngine", "assets", "runtime.js")],
  ]) {
    const installed = await readFile(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!installed?.equals(expected))
      throw Error(language + " DiagramEngine editor differs from the Studio build. Install the matching DiagramEngine package.");
  }
}

const pyResult = await probe(python, ["-I", "-c", pyProbe]);
const work = await mkdtemp(join(tmpdir(), "diagramengine-runtime-probe-"));
let rResult;
try {
  const script = join(work, "probe.R");
  await writeFile(script, rProbe);
  rResult = await probe(r, ["--vanilla", script]);
} finally {
  await rm(work, {recursive: true, force: true});
}
if (pyResult.stderr) process.stderr.write(pyResult.stderr);
if (rResult.stderr) process.stderr.write(rResult.stderr);
console.log(JSON.stringify({python: JSON.parse(pyResult.stdout), r: JSON.parse(rResult.stdout)}, null, 2));
