import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {promisify} from "node:util";
import {copyFile, mkdtemp, open, readFile, writeFile, rm, lstat, link, unlink, opendir} from "node:fs/promises";
import {setTimeout as delay} from "node:timers/promises";
import {join, basename, dirname, isAbsolute} from "node:path";
import {constants, existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {Worker} from "node:worker_threads";
import {readBoundedFile} from "./read-file.mjs";
import {effective, rebuilt, parseData, stringifyData, ViewportConflict} from "./project.mjs";
import {layersOf} from "../js/desktop-layers.js";

const run = promisify(execFile);
const python = String.raw`import os, runpy, sys
from diagramengine import Save
source, output = sys.argv[1:3]
sys.argv = [source]
sys.path.insert(0, os.getcwd())
namespace = runpy.run_path(source, run_name="__main__")
if "diagram" not in namespace:
    raise ValueError("Assign the result to diagram")
Save(namespace["diagram"], output)
`;
const r = String.raw`args <- commandArgs(trailingOnly=TRUE)
workspace <- new.env()
sys.source(args[[1]], envir=workspace, keep.source=TRUE)
if(!exists("diagram",envir=workspace,inherits=FALSE)) stop("Assign the result to diagram")
DiagramEngine::Save(workspace$diagram,args[[2]])
`;

function bundledInterpreter(language) {
  const resources = process.resourcesPath || (process.env.ELECTRON_RUN_AS_NODE ? join(dirname(process.execPath), "resources") : null);
  if (!resources) return null;
  const path = language === "python"
    ? join(resources, "runtime", "python", "python.exe")
    : join(resources, "runtime", "R", "bin", "Rscript.exe");
  return existsSync(path) ? path : null;
}

export function resolveInterpreter(language) {
  const override = language === "python" ? process.env.DIAGRAMENGINE_PYTHON : process.env.DIAGRAMENGINE_RSCRIPT;
  return override || bundledInterpreter(language) || (language === "python" ? "python" : "Rscript");
}

function runInterpreter(language, args, options, executable = resolveInterpreter(language)) {
  if (executable !== bundledInterpreter(language)) return run(executable, args, options);
  const env = {...process.env, ...options.env};
  const python = bundledInterpreter("python");
  // Use the bundled catalogs instead of user or site libraries and profiles.
  for (const name of Object.keys(env)) {
    if (/^(?:PYTHON[A-Z_]*|R_(?:HOME|USER|LIBS.*|ENVIRON.*|PROFILE.*))$/i.test(name)) delete env[name];
  }
  env.R_LIBS_SITE = "NULL";
  env.R_LIBS_USER = "NULL";
  if (python) env.DIAGRAMENGINE_PYTHON = python;
  env.PYTHONNOUSERSITE = "1";
  if (process.versions.electron || process.env.ELECTRON_RUN_AS_NODE === "1")
    env.DIAGRAMENGINE_STUDIO_NODE = process.execPath;
  const isolated = language === "python" ? ["-B", ...(args[0] === "-I" ? args : ["-I", ...args])] :
    args[0] === "--vanilla" ? args : ["--vanilla", ...args];
  return run(executable, isolated, {...options, env});
}

export function requireBuildSource(value) {
  if (!value.source.trim()) throw Error("Write source and assign the result to diagram before building.");
}

const sourceNames = new Map([["go.mod", "go"], ["go.work", "go-workspace"], ["pyproject.toml", "python"],
  ["package-lock.json", "npm"], ["npm-shrinkwrap.json", "npm"],
  ["kubernetes.yaml", "kubernetes"], ["kubernetes.yml", "kubernetes"], ["kubernetes.json", "kubernetes"],
  ["kubernetes-manifests.yaml", "kubernetes"], ["kubernetes-manifests.yml", "kubernetes"],
  ["github-actions.yml", "github-actions"], ["github-actions.yaml", "github-actions"]]);

function technicalSourceKind(path) {
  const parent = dirname(path);
  if (/\.ya?ml$/i.test(basename(path)) && basename(parent).toLowerCase() === "workflows" &&
      basename(dirname(parent)).toLowerCase() === ".github") return "github-actions";
  return sourceNames.get(basename(path).toLowerCase());
}

export const isTechnicalSource = path => technicalSourceKind(path) !== undefined;

const localPath = path => isAbsolute(path) && !/^[/\\]{2}/.test(path);

async function existingPath(path) {
  return lstat(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
}

export async function repositoryManifests(folder) {
  if (!localPath(folder) || !(await lstat(folder)).isDirectory())
    throw Error("Choose a regular local repository directory.");
  const matches = await Promise.all([...sourceNames.keys()].map(async name => {
    const path = join(folder, name);
    const file = await existingPath(path);
    return file?.isFile() ? path : null;
  }));
  const github = join(folder, ".github"), workflows = join(github, "workflows");
  const workflowMatches = [];
  if ((await existingPath(github))?.isDirectory() && (await existingPath(workflows))?.isDirectory()) {
    for await (const file of await opendir(workflows)) {
      if (!file.isFile() || !/\.ya?ml$/i.test(file.name)) continue;
      if (workflowMatches.length >= 128)
        throw Error("This repository lists more than 128 workflows. Open one workflow by file instead.");
      workflowMatches.push(join(workflows, file.name));
    }
  }
  return [...matches.filter(Boolean), ...workflowMatches.sort()];
}

export async function matchesTechnicalSource(path, {kind, sha256}) {
  if (!/^[a-f0-9]{64}$/.test(sha256) || !localPath(path) || technicalSourceKind(path) !== kind)
    return false;
  const file = await lstat(path);
  if (!file.isFile() || file.size > 16 * 1024 * 1024) return false;
  const bytes = await readBoundedFile(path, 16 * 1024 * 1024, "Manifest");
  return createHash("sha256").update(bytes).digest("hex") === sha256;
}

export function technicalSourceIdentity({metadata, nodes}) {
  const find = role => nodes?.find(node => node.metadata?.role === role);
  if (metadata?.go_source?.input === "go.mod") {
    const root = find("source_module"), name = root?.metadata.module;
    if (name) return {name, root: root.id, kind: "go", sha256: metadata.go_source.source_sha256?.["go.mod"]};
  }
  if (metadata?.source?.format === "python-project-toml") {
    const root = find("project"), name = root?.metadata.normalized_name;
    if (name) return {name, root: root.id, kind: "python", sha256: metadata.source.sha256};
  }
  if (metadata?.npm_lock_source?.package_paths?.length === 1) {
    const root = find("selected"), name = root?.metadata.package_name;
    if (name) return {name, root: root.id, kind: "npm", sha256: metadata.npm_lock_source.sha256};
  }
  if (metadata?.source?.format === "kubernetes-manifest") {
    const root = find("entry") ?? find("service") ?? find("workload");
    if (root) return {name: "the Kubernetes declarations", root: root.id, kind: "kubernetes", sha256: metadata.source.sha256};
  }
  if (metadata?.source?.format === "github-actions-workflow") {
    const root = find("job"), name = metadata.source.file;
    if (root && name) return {name, root: root.id, kind: "github-actions", sha256: metadata.source.sha256};
  }
  return null;
}

export async function readTechnicalSource(path, {compose = true, previous = null} = {}) {
  if (!isTechnicalSource(path) || !localPath(path) || !(await lstat(path)).isFile())
    throw Error("Choose a local Go, Python, npm, Kubernetes, or GitHub Actions file with a supported filename.");
  const work = await mkdtemp(join(tmpdir(), "diagramengine-source-open-"));
  const decode = async (name, title) => {
    const bytes = await readBoundedFile(join(work, name), 32 * 1024 * 1024, title);
    return parseData(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
  };
  try {
    try {
      const args = ["-m", "diagramengine._source_open", path, work, compose ? "compose" : "read"];
      if (previous !== null) {
        const prior = join(work, "previous.diagram.json");
        await writeFile(prior, stringifyData(previous));
        args.push(prior);
      }
      await runInterpreter("python", args,
        {cwd: work, timeout: compose ? 23000 : 15000, maxBuffer: 1024 * 1024, windowsHide: true});
    } catch (error) {
      const reason = error.stderr?.trim().split(/\r?\n/).at(-1);
      if (error.code === "ENOENT" || /No module named ['"]?diagramengine|Python was not found/i.test(reason ?? ""))
        throw Error("Opening a manifest needs the matching DiagramEngine Python tools. Start Studio from the Windows launcher.");
      if (error.killed && compose) {
        // The worker writes the parsed graph before starting optional review.
        const diagram = await decode("source.diagram.json", "Editable source diagram").catch(() => null);
        if (diagram) return {diagram, layout: "retained", reason: "review-unavailable"};
      }
      if (error.killed) throw Error("The manifest could not be read within the time limit. Choose a smaller source.");
      throw Error(reason?.replace(/^\w*Error: (?:DIAGRAMENGINE: )?/, "") || error.message);
    }
    const review = compose ? await decode("layout.json", "First layout review") : {};
    const diagram = await decode(review.layout === "composed" ? "composed.diagram.json" : "source.diagram.json",
      "Editable source diagram");
    return {diagram, ...review};
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

async function runDiagramTool(module, args, options) {
  try {
    return await runInterpreter("python", ["-m", module, ...args],
      {maxBuffer: 1024 * 1024, windowsHide: true, ...options});
  } catch (error) {
    throw Error(error.code === "ENOENT"
      ? "Install a Python environment with this version of DiagramEngine or set DIAGRAMENGINE_PYTHON."
      : (error.stderr || error.message).slice(-2400));
  }
}

export async function reconstructionModels(visionOnly = false) {
  const args = visionOnly === true ? ["models", "--vision"] : ["models"];
  return parseData((await runDiagramTool("diagramengine.vision", args, {timeout: 10000})).stdout);
}

async function operatorTool(module, payload, args = [], signal, {limit = 256 * 1024, responseLimit = 1024 * 1024, timeout = 85000} = {}) {
  const data = stringifyData(payload);
  if (Buffer.byteLength(data) > limit) throw Error("The local request exceeds the permitted size.");
  const work = await mkdtemp(join(tmpdir(), "diagramengine-operator-"));
  const cancellation = join(work, "cancel");
  let cancellationWrite;
  const cancel = () => { cancellationWrite ??= writeFile(cancellation, "").catch(() => {}); };
  try {
    const input = join(work, "request.json"), output = join(work, "proposal.json");
    await writeFile(input, data, {flag: "wx"});
    if (signal?.aborted) throw Error("Local inference was canceled.");
    signal?.addEventListener("abort", cancel, {once: true});
    await runDiagramTool(module, [input, output, ...args, ...(signal ? ["--cancel-file", cancellation] : [])],
      {timeout, cwd: work});
    if (signal?.aborted) throw Error("Local inference was canceled.");
    const result = await readBoundedFile(output, responseLimit, "Local operator response");
    return parseData(new TextDecoder("utf-8", {fatal: true}).decode(result));
  } finally {
    signal?.removeEventListener("abort", cancel);
    await cancellationWrite;
    await rm(work, {recursive: true, force: true});
  }
}
export const operatorProposal = (payload, signal) => operatorTool("diagramengine.operator_inference", payload, [], signal);
export const requestAWInference = (request, {signal} = {}) => operatorTool("diagramengine.host_inference", request, [], signal,
  {limit: 4 * 1024 * 1024});
export const inspectAgentRender = (request, {signal} = {}) => operatorTool("diagramengine.studio_agent_visual",
  request, [], signal, {limit: 2 * 1024 * 1024, timeout: 26000});
export const reviewLayoutCandidates = (request, {signal} = {}) => operatorTool("diagramengine.studio_layout_review",
  request, [], signal, {limit: 5 * 1024 * 1024, responseLimit: 3 * 1024 * 1024, timeout: 42000});

export function compilePreparedAuthoring(document, topology, {signal} = {}) {
  const deadline=AbortSignal.timeout(12000);
  const stop=signal ? AbortSignal.any([signal,deadline]) : deadline;
  stop.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("./prepared-authoring-worker.mjs",import.meta.url),
      {workerData:{document,topology}});
    let settled=false;
    const finish=(error,result)=>{
      if (settled) return;
      settled=true;
      stop.removeEventListener("abort",cancel);
      void worker.terminate();
      if (error) reject(error);
      else resolve(result);
    };
    const cancel=()=>finish(deadline.aborted ? Error("Prepared topology exceeded the compilation budget.") :
      (stop.reason ?? Error("Prepared topology was canceled.")));
    stop.addEventListener("abort",cancel,{once:true});
    worker.once("message",({result,error})=>finish(error ? Error(error) : null,result));
    worker.once("error",error=>finish(error));
    worker.once("exit",()=>finish(Error("Prepared topology could not be compiled.")));
  });
}
export const operatorCheckIntent = payload => operatorTool("diagramengine.operator_intent", payload);
export const operatorSelectStrategy = payload => operatorTool("diagramengine.operator_intent", payload, ["--select-strategy"]);

const designDriver = String.raw`import json
import sys
from diagramengine import (
    DesignParams, DesignSpacingParams, EdgeStyleParams, NodeStyleParams,
    Restyle, Save, ThemeParams, TypographyParams,
)

with open(sys.argv[2], encoding="utf-8") as request_file:
    request = json.load(request_file)
constructors = {
    "theme": ThemeParams, "node_style": NodeStyleParams, "group_style": NodeStyleParams,
    "note_style": NodeStyleParams, "technical_style": NodeStyleParams, "edge_style": EdgeStyleParams,
    "typography": TypographyParams, "spacing": DesignSpacingParams,
}
design = DesignParams(**{key: constructors[key](**value) for key, value in request["design"].items()})
styled = Restyle(sys.argv[1], design,
                 preserve_nodes=request["nodes"], preserve_edges=request["edges"])
Save(styled, sys.argv[3])
`;

export async function restyleDiagram(document, request) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-design-"));
  try {
    const source = join(work, "diagram.json"), settings = join(work, "design.json");
    const output = join(work, "styled.json");
    await writeFile(source, stringifyData(document), {flag: "wx"});
    await writeFile(settings, stringifyData(request), {flag: "wx"});
    try {
      await runInterpreter("python", ["-c", designDriver, source, settings, output],
        {cwd: work, timeout: 60000, maxBuffer: 1048576, windowsHide: true});
    } catch (error) {
      throw Error(error.code === "ENOENT"
        ? "Visual design needs a Python environment with DiagramEngine installed. Set DIAGRAMENGINE_PYTHON to its interpreter."
        : (error.stderr || error.message).slice(-2400));
    }
    const bytes = await readBoundedFile(output, 64 * 1024 * 1024, "Design proposal");
    return parseData(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

const dependencyDriver = String.raw`import json
import sys
from diagramengine import AnalyzeDependencies

with open(sys.argv[2], encoding="utf-8") as request_file:
    request = json.load(request_file)
result = AnalyzeDependencies(sys.argv[1], request["edges"], request["targets"],
                             prerequisite_end=request["prerequisite_end"], node=sys.argv[3], timeout=25)
print(json.dumps(result, ensure_ascii=True, allow_nan=False))
`;

export async function analyzeDiagramDependencies(document, request) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-dependencies-"));
  try {
    const source = join(work, "diagram.json"), settings = join(work, "selection.json");
    await writeFile(source, stringifyData(document), {flag: "wx"});
    await writeFile(settings, stringifyData(request), {flag: "wx"});
    const embedded = Boolean(process.versions.electron);
    try {
      const {stdout} = await runInterpreter("python",
        ["-c", dependencyDriver, source, settings, embedded ? process.execPath : "node"],
        {cwd: work, timeout: 30000, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
          ...(embedded && {env: {...process.env, ELECTRON_RUN_AS_NODE: "1"}})});
      return parseData(stdout);
    } catch (error) {
      if (error.code === "ENOENT" || error.stderr?.includes("No module named 'diagramengine'"))
        throw Error("Dependency analysis needs the installed DiagramEngine Python package.");
      throw Error(error.stderr?.trim().split(/\r?\n/).at(-1) || error.message);
    }
  } finally { await rm(work, {recursive: true, force: true}); }
}

const reconstructionRecordLimit = 8 * 1024 * 1024;

function readReconstructionProgress(path, onProgress) {
  let offset = 0, partial = [], partialSize = 0;
  const decoder = new TextDecoder("utf-8", {fatal:true});
  return async () => {
    const file = await open(path, "r").catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!file) return;
    try {
      const {size} = await file.stat();
      if (size < offset || size > reconstructionRecordLimit * 8)
        throw Error("Reconstruction progress exceeded its limit.");
      const chunk = Buffer.allocUnsafe(Math.min(size - offset, 64 * 1024));
      while (offset < size) {
        const {bytesRead} = await file.read(chunk, 0, Math.min(chunk.length, size - offset), offset);
        if (!bytesRead) break;
        offset += bytesRead;
        const data = chunk.subarray(0, bytesRead);
        let start = 0;
        for (let end; (end = data.indexOf(10, start)) !== -1; start = end + 1) {
          const piece = data.subarray(start, end);
          const length = partialSize + piece.length;
          if (length > reconstructionRecordLimit) throw Error("Reconstruction progress record is too large.");
          if (length) {
            const line = partialSize ? Buffer.concat([...partial, piece], length) : piece;
            onProgress(parseData(decoder.decode(line)));
          }
          partial = [];
          partialSize = 0;
        }
        if (start < bytesRead) {
          partialSize += bytesRead - start;
          if (partialSize > reconstructionRecordLimit) throw Error("Reconstruction progress record is too large.");
          partial.push(Buffer.from(data.subarray(start)));
        }
      }
    } finally {
      await file.close();
    }
  };
}

export async function optimizeReference({reference, normalizeLighting, signal, onProgress, ai = null}) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-optimize-"));
  const controller = new AbortController();
  let finished, best;
  function preserveBest(error) {
    if (best) return {faithful:best.faithful, interrupted:true};
    if (signal.aborted) return null;
    throw error;
  }
  try {
    const input = join(work, "input" + reference.name.slice(reference.name.lastIndexOf(".")));
    const output = join(work, "result.json");
    const progress = join(work, "progress.ndjson");
    const cancel = join(work, "cancel");
    await writeFile(input, Buffer.from(reference.content, "base64"), {flag:"wx"});
    const args = ["optimize", input, output, "--progress", progress, "--cancel-file", cancel,
      "--max-trials", "6", "--max-seconds", ai ? "60" : "24"];
    const runningElectron = Boolean(process.versions.electron);
    if (runningElectron) args.push("--node", process.execPath);
    if (normalizeLighting) args.push("--normalize-lighting");
    if (ai) {
      args.push("--ai-model=" + ai.model, "--ai-strategy", "hybrid");
      if (ai.critique) args.push("--ai-critique");
    }
    let running = true, cancellation;
    const poll = readReconstructionProgress(progress, event => {
      onProgress(event);
      if (event.faithful) best = event;
    });
    finished = runDiagramTool("diagramengine.vision", args, {timeout:ai ? 78000 : 42000, cwd:work, signal:controller.signal,
      ...(runningElectron && {env:{...process.env, ELECTRON_RUN_AS_NODE:"1"}})})
      .then(() => null, error => error).finally(() => { running = false; });
    while (running) {
      if (signal.aborted && cancellation === undefined) {
        await writeFile(cancel, "", {flag:"wx"});
        cancellation = performance.now();
      }
      if (cancellation !== undefined && performance.now() - cancellation > 4500) controller.abort();
      await poll();
      if (running) await delay(160);
    }
    await poll();
    const problem = await finished;
    if (problem) throw problem;
    return parseData(new TextDecoder("utf-8", {fatal:true}).decode(
      await readBoundedFile(output, reconstructionRecordLimit, "Reconstruction result")));
  } catch (error) {
    return preserveBest(error);
  } finally {
    controller.abort();
    await finished;
    await rm(work, {recursive:true, force:true, maxRetries:3, retryDelay:100});
  }
}

export async function reconstructionPreview({provider, reference, proposal, frame, frameSize, rectification,
                                             checkReference, normalizeLighting}) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-reconstruct-"));
  try {
    const input = join(work, "input" + (proposal ? ".json" : "." + reference.name.split(".").at(-1).toLowerCase()));
    const output = join(work, "preview.json");
    const bytes = proposal
      ? await readBoundedFile(proposal, 1024 * 1024, "Reconstruction proposal")
      : Buffer.from(reference.content, "base64");
    await writeFile(input, bytes, {flag: "wx"});
    const runningElectron = Boolean(process.versions.electron);
    const args = provider === "frame" ? ["frame",input,output] : ["preview", input, output, "--provider", provider];
    let referenceHash;
    if (checkReference) {
      const raster = Buffer.from(reference.content, "base64");
      const referencePath = join(work, "reference" + reference.name.slice(reference.name.lastIndexOf(".")));
      referenceHash = createHash("sha256").update(raster).digest("hex");
      await writeFile(referencePath, raster, {flag: "wx"});
      args.push("--review-image", referencePath);
    }
    if (normalizeLighting) args.push("--normalize-lighting");
    if (runningElectron && provider !== "frame") args.push("--node", process.execPath);
    if (frame) {
      const report = join(work,"board-frame.json");
      await writeFile(report,stringifyData(frame),{flag:"wx"});
      args.push("--confirm-frame",report,"--frame-size",...frameSize.map(String));
    }
    if (rectification) {
      const points = join(work,"board-rectification.json");
      await writeFile(points,stringifyData(rectification),{flag:"wx"});
      args.push("--rectification",points);
    }
    await runDiagramTool("diagramengine.vision", args, {timeout: 130000, cwd: work,
      ...(runningElectron && {env: {...process.env, ELECTRON_RUN_AS_NODE: "1"}})});
    const result = parseData(new TextDecoder("utf-8", {fatal: true}).decode(
      await readBoundedFile(output, 8 * 1024 * 1024, "Reconstruction preview")));
    if (checkReference && result.reference_check?.sha256 !== referenceHash)
      result.reference_check = {status: "abstained", sha256: referenceHash,
        detail: "The reference check did not return evidence for the selected image."};
    return result;
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function buildSource(value, directory, interpreter) {
  requireBuildSource(value);
  const work = await mkdtemp(join(tmpdir(), "diagramengine-studio-"));
  const py = value.language === "python";
  const source = join(work, py ? "source.py" : "source.R");
  const driver = join(work, py ? "build.py" : "build.R");
  const output = join(work, "diagram.json");
  try {
    await writeFile(source, value.source);
    await writeFile(driver, py ? python : r);
    try {
      await runInterpreter(value.language, [driver, source, output],
        {cwd: directory, timeout: 60000, maxBuffer: 1048576, windowsHide: true}, interpreter);
    } catch (error) {
      throw Error(error.code === "ENOENT"
        ? "No " + (py ? "Python" : "R") + " interpreter was found. Set " + (py ? "DIAGRAMENGINE_PYTHON" : "DIAGRAMENGINE_RSCRIPT") + " to an interpreter with DiagramEngine installed."
        : (error.stderr || error.message).slice(-5000));
    }
    const bytes = await readBoundedFile(output, 64 * 1024 * 1024, "Build output");
    return parseData(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function buildProject(value, directory, interpreter, chooseViewport) {
  const base = await buildSource(value, directory, interpreter);
  try {
    return rebuilt(value, base);
  } catch (error) {
    if (!(error instanceof ViewportConflict) || !chooseViewport) throw error;
    const choice = await chooseViewport();
    return choice === null ? null : rebuilt(value, base, choice);
  }
}

function occupiedPowerPointPath(path) {
  return Error("PowerPoint output already exists: " + basename(path) + ". Choose a new name.");
}

async function requireNewPowerPointPaths(paths) {
  for (const path of paths) {
    const exists = await lstat(path).then(() => true, error => {
      if (error.code !== "ENOENT") throw error;
      return false;
    });
    if (exists) throw occupiedPowerPointPath(path);
  }
}

export async function publishPowerPoint(output, companionSuffixes, render) {
  if (!/[.]pptx$/i.test(output)) throw Error("Choose a .pptx output file.");
  // Publish the deck last so a successful publish always points to all companions.
  const suffixes = [...companionSuffixes, ".pptx"];
  const paths = suffixes.map(suffix => output.replace(/[.]pptx$/i, suffix));
  await requireNewPowerPointPaths(paths);
  const work = await mkdtemp(join(dirname(output), ".diagramengine-export-"));
  try {
    await render(work, join(work, "export.pptx"));
    const staged = await Promise.all(suffixes.map(async (suffix, index) => {
      const input = join(work, "export" + suffix);
      const file = await lstat(input).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (!file?.isFile() || !file.size)
        throw Error("PowerPoint export did not produce " + basename(paths[index]) + ".");
      return {input, path: paths[index]};
    }));
    const published = [];
    try {
      for (const {input, path} of staged) {
        try {
          await link(input, path);
        } catch (error) {
          if (error.code === "EEXIST") throw occupiedPowerPointPath(path);
          throw error;
        }
        published.push(path);
      }
    } catch (error) {
      const remaining = [];
      for (const path of published.reverse()) {
        try { await unlink(path); }
        catch (cleanup) { if (cleanup.code !== "ENOENT") remaining.push(basename(path)); }
      }
      if (remaining.length)
        throw Error(error.message + " Studio could not remove these companions: " + remaining.join(", ") + ".", {cause: error});
      throw error;
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function publishNewFile(output, render) {
  const work = await mkdtemp(join(dirname(output), ".diagramengine-export-"));
  try {
    const staged = join(work, "output");
    await render(staged, work);
    await link(staged, output).catch(error => {
      if (error.code === "EEXIST") throw Error(basename(output) + " already exists. Choose a new export name.");
      throw error;
    });
  } finally {
    await rm(work, {recursive:true, force:true});
  }
}

export async function exportReader(document, output, interpreter) {
  if (layersOf(document).some(layer => !layer.visible))
    throw Error("Show all layers before exporting the interactive reader. It includes the native diagram.");
  await publishNewFile(output, async (staged, work) => {
    const input = join(work, "diagram.json");
    await writeFile(input, stringifyData(document), {flag:"wx"});
    await runInterpreter("python", ["-c",
      "from diagramengine import Export; import sys; Export(sys.argv[1], sys.argv[2], format='html', mode='reader')",
      input, staged], {timeout:60000, windowsHide:true, maxBuffer:1048576}, interpreter);
  });
}

export async function composePaperPublication(diagram) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-paper-"));
  try {
    const source = join(work, "source.json"), output = join(work, "pages.json");
    await writeFile(source, stringifyData(diagram), {flag:"wx"});
    const program = "from diagramengine import ComposePublication, Save; import sys; " +
      "Save(ComposePublication(sys.argv[1], node=sys.argv[3]), sys.argv[2])";
    const options = {windowsHide:true, timeout:150000, maxBuffer:1048576};
    if (process.versions.electron) options.env = {...process.env, ELECTRON_RUN_AS_NODE:"1"};
    await runInterpreter("python", ["-c", program, source, output, process.execPath], options);
    const raw = await readBoundedFile(output, 64 * 1024 * 1024, "Linked publication");
    return parseData(raw.toString("utf8"));
  } finally {
    await rm(work, {recursive:true, force:true});
  }
}

export async function exportAgentPublication(document, output) {
  await publishPowerPoint(output, [".diagram.json",".slides.json",".html"], async (work, staged) => {
    const input=join(work,"publication.json");
    await writeFile(input,stringifyData(document),{flag:"wx"});
    const program="from pathlib import Path; from diagramengine import Export, Open; import sys; " +
      "document=Open(sys.argv[1]); output=Path(sys.argv[2]); Export(document, output, format='pptx'); " +
      "Export(document, output.with_suffix('.html'), mode='reader')";
    await runInterpreter("python",["-c",program,input,staged],
      {timeout:60000,windowsHide:true,maxBuffer:1024*1024,cwd:work});
  });
}

const multiscalePowerPoint = `import json
import os
from pathlib import Path
import sys
from diagramengine import ComposePublication, Export

source, output, node, view, objective = sys.argv[1:]
if view == "source-delivery":
    from diagramengine import SelectSourcePublication, SourceDeliveryParams
    result = SelectSourcePublication(source, SourceDeliveryParams=SourceDeliveryParams(objective=objective),
        node=node, channel=os.environ.get("DIAGRAMENGINE_PREVIEW_CHANNEL", "chrome"))
    publication = result["publication"]
    review = json.dumps(result["review"], ensure_ascii=True, allow_nan=False)
    Path(output).with_suffix(".review.json").write_text(review + "\\n", encoding="utf-8")
elif view == "source-hierarchy":
    from diagramengine import ComposeSourcePublication, DecomposeSource, Open
    diagram = Open(source)
    publication = ComposeSourcePublication(diagram, DecomposeSource(diagram, node=node), node=node)
else:
    publication = ComposePublication(source, node=node)
Export(publication, output, format="pptx")
Export(publication, Path(output).with_suffix(".html"), mode="reader")
if view == "multiscale":
    index = publication["pages"][0]["metadata"]["publicationIndex"]
    print(json.dumps(index.get("belowMinimum", []), allow_nan=False))
`;

export class PowerPointCanvasLimit extends Error {
  constructor() {
    super("PowerPoint limits one slide to 56 inches including caption bounds.");
  }
}

export async function exportPowerPoint(value, output, interpreter, view = "single", objective = "balanced") {
  if (!["single", "overview", "multiscale", "source-hierarchy", "source-delivery"].includes(view))
    throw Error("Choose a single diagram, overview/detail, multi-scale, source hierarchy or quality-reviewed publication.");
  const qualityReview = view === "source-delivery";
  if (!["balanced", "briefing", "trace", "flow"].includes(objective) || (!qualityReview && objective !== "balanced"))
    throw Error("Choose a publication objective for quality-reviewed export.");
  const multiscale = view === "multiscale" || view === "source-hierarchy" || qualityReview;
  const companions = [".diagram.json", ".slides.json"];
  if (view !== "single") companions.push(".html");
  if (qualityReview) companions.push(".review.json");
  let findings, belowMinimum;
  await publishPowerPoint(output, companions, async (work, staged) => {
    const input = join(work, "diagram.json");
    await writeFile(input, stringifyData(effective(value)));
    const single = "from diagramengine import Export; import sys; Export(sys.argv[1], sys.argv[2], format='pptx')";
    const arguments_ = view === "overview"
      ? [fileURLToPath(new URL("./publication-views.py", import.meta.url)), input, staged]
      : ["-c", multiscale ? multiscalePowerPoint : single, input, staged];
    if (multiscale) arguments_.push(process.execPath, view, objective);
    const options = {timeout: qualityReview ? 240000 : multiscale ? 180000 : 60000,
      windowsHide: true, maxBuffer: 1048576};
    // The packaged Electron executable can run the native compiler with its embedded Node.
    if (multiscale && process.versions.electron) options.env = {...process.env, ELECTRON_RUN_AS_NODE: "1"};
    try {
      const result = await runInterpreter("python", arguments_, options, interpreter);
      if (view === "multiscale") {
        belowMinimum = JSON.parse(result.stdout);
        if (!Array.isArray(belowMinimum) || belowMinimum.some(item =>
          !Number.isFinite(item?.fitted) || !Number.isFinite(item?.minimum) || item.fitted >= item.minimum))
          throw Error("The publication did not report its fitted text sizes.");
      }
    } catch (error) {
      const diagnostic = (error.stderr || error.message).slice(-4000);
      if (view === "single" &&
          /(?:^|\n)ValueError: DIAGRAMENGINE: PowerPoint canvas exceeds 56 inches including captions(?=;)/.test(diagnostic)) {
        throw new PowerPointCanvasLimit();
      }
      if (/No module named ['"]pptx/.test(diagnostic)) throw Error("Multi-slide export needs python-pptx. Use the standalone Preview or install diagramengine[slides] in your selected Python.");
      if (error.code==="ENOENT" || /No module named ['"]diagramengine/.test(diagnostic)) throw Error("PowerPoint requires DiagramEngine for Python. Use the standalone Preview or set DIAGRAMENGINE_PYTHON to a Python with diagramengine[slides].");
      throw Error("DiagramEngine PowerPoint export failed. " + diagnostic);
    }
    if (qualityReview) {
      const review = JSON.parse(await readFile(join(work, "export.review.json"), "utf8"));
      if (review.objective !== objective || !["reviewed", "needs-review"].includes(review.selectionStatus) ||
          !Array.isArray(review.findings))
        throw Error("The installed DiagramEngine did not report its publication review status.");
      findings = review.findings;
    }
  });
  if (qualityReview) return {findings, reviewPath: output.replace(/[.]pptx$/i, ".review.json")};
  if (belowMinimum?.length) return {belowMinimum};
}
