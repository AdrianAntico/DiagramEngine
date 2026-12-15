import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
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
const aw = join(root, "R", "library", "AWGenAI");
const hasPython = existsSync(python), hasR = existsSync(r), hasAW = existsSync(aw);
if (!hasPython && !hasR) throw Error("The runtime folder has no bundled Python or R.");
if (hasAW && !hasR) throw Error("The optional AWGenAI package requires its bundled R executable.");
const env = {...process.env};
for (const key of Object.keys(env)) {
  if (/^(?:PYTHON[A-Z_]*|R_(?:HOME|USER|LIBS.*|ENVIRON.*|PROFILE.*)|AWGENAI_LOCAL_BASE_URL|DIAGRAMENGINE_AW_.*|DIAGRAMENGINE_VERIFY_AW)$/i.test(key)) delete env[key];
}
Object.assign(env, {R_LIBS_SITE: "NULL", R_LIBS_USER: "NULL", DIAGRAMENGINE_PYTHON: python});
if (hasAW) {
  // The installed provider refuses the sentinel during argument validation.
  // It has no generation operation and uses an isolated loopback address.
  const direct = join(root, "R", "bin", "x64", "Rscript.exe");
  Object.assign(env, {DIAGRAMENGINE_VERIFY_AW: existsSync(direct) ? direct : r,
    AWGENAI_LOCAL_BASE_URL: "http://127.0.0.1:1"});
}
const options = {env, windowsHide: true, timeout: 30000, maxBuffer: 1024 * 1024};
const gitObject = value => typeof value === "string" && /^(?!0{40})[0-9a-f]{40}$/.test(value);

async function awSourceReceipt() {
  const manifest = JSON.parse(await readFile(join(aw, "provider-source.json"), "utf8"));
  const sources = manifest?.blobs;
  const cli = "tools/aw-genai/aw-genai.R";
  if (manifest?.repository !== "AdrianAntico/AnalyticsWorkstation" ||
      !gitObject(manifest.revision) || !gitObject(manifest.tree) ||
      !sources || typeof sources !== "object" || Array.isArray(sources) ||
      !["R/diagram_ai_service.R", "R/genai_service.R", cli].every(name => Object.hasOwn(sources, name)) ||
      !Object.values(sources).every(gitObject)) {
    throw Error("AWGenAI is missing a valid Analytics Workstation source revision, tree, and blob inventory.");
  }
  const bytes = await readFile(join(aw, "exec", "aw-genai.R"));
  const blob = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  if (blob !== sources[cli]) throw Error("The installed AWGenAI CLI differs from the declared Git source blob.");
  return {repository:manifest.repository, revision:manifest.revision, tree:manifest.tree, cliBlob:blob};
}

const pyProbe = String.raw`
import importlib.metadata as md
import json, os, pathlib, site, sys
import diagramengine, lxml.etree, polars, pptx, packaging.requirements
root = pathlib.Path(sys.executable).parent.resolve()
assert site.ENABLE_USER_SITE is not True
assert all(pathlib.Path(path).resolve().is_relative_to(root) for path in sys.path)
assert packaging.requirements.Requirement("polars>=1.0").name == "polars"
for module in (diagramengine, lxml.etree, polars, pptx, packaging.requirements):
    assert pathlib.Path(module.__file__).resolve().is_relative_to(root), module.__name__
packages = sorted((d.metadata["Name"], d.version) for d in md.distributions())
assert len({name.lower() for name, version in packages}) == len(packages)
assert int(polars.Series([1, 2]).sum()) == 3
assert lxml.etree.fromstring(b"<witness/>").tag == "witness"
deck = pptx.Presentation()
deck.slides.add_slide(deck.slide_layouts[0])
result = {"version": sys.version.split()[0], "packages": dict(packages)}
if provider_r := os.environ.get("DIAGRAMENGINE_VERIFY_AW"):
    from diagramengine import host_inference
    assert pathlib.Path(host_inference.__file__).resolve().is_relative_to(root)
    assert pathlib.Path(host_inference._provider_executable()).resolve() == pathlib.Path(provider_r).resolve()
    reply = host_inference.request_aw({"operation": "runtime-probe"}, timeout=8)
    assert reply.get("ok") is False and reply.get("code") == "INVALID_REQUEST", reply
    result["awGenAIBridge"] = reply["code"]
print(json.dumps(result))
`;
const rProbe = String.raw`
bundled <- normalizePath(.Library, winslash="/")
stopifnot(identical(normalizePath(.libPaths(), winslash="/"), bundled))
invisible(loadNamespace("DiagramEngine"))
if (!requireNamespace("zip", quietly=TRUE)) {
  stop("The bundled R runtime requires zip for native PowerPoint export.")
}
deck <- tempfile(fileext=".pptx")
diagram <- DiagramEngine::Diagram(list(DiagramEngine::Node("runtime-probe", "Native export probe")))
DiagramEngine::Export(diagram, deck)
stopifnot("ppt/slides/slide1.xml" %in% zip::zip_list(deck)$filename)
unlink(deck)
if (nzchar(Sys.getenv("DIAGRAMENGINE_VERIFY_AW"))) {
  invisible(loadNamespace("AWGenAI"))
  cli <- system.file("exec", "aw-genai.R", package = "AWGenAI")
  expected <- file.path(bundled, "AWGenAI", "exec", "aw-genai.R")
  stopifnot(nzchar(cli), identical(normalizePath(cli, winslash="/"),
    normalizePath(expected, winslash="/", mustWork=TRUE)))
  reply <- jsonlite::fromJSON(AWGenAI::RequestJSON('{"operation":"runtime-probe"}',
    local_base_url=Sys.getenv("AWGENAI_LOCAL_BASE_URL")))
  stopifnot(identical(reply$ok, FALSE), identical(reply$code, "INVALID_REQUEST"))
}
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
const awSource = hasAW ? await awSourceReceipt() : null;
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
  const result = await probe(python, ["-I", "-B", "-c", pyProbe]);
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
if (awSource) results.awGenAI = {...awSource, version:results.r.packages.AWGenAI,
  offlineRefusal:"INVALID_REQUEST", checkedThroughPython:hasPython};
console.log(JSON.stringify(results, null, 2));
