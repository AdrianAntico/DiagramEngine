import {localInference, cloudProposal, inspectNativeGoals} from "./assistant-transport.mjs";
import {liveBridge} from "./live-bridge.mjs";
import {resolveInterpreter} from "./runner.mjs";
import {launchStudy} from "./launch-study.mjs";
import {app, shell, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme} from "electron";
import {join, basename, dirname, extname, isAbsolute, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash, randomUUID} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {watch} from "node:fs";
import {readFile, writeFile, mkdir, rename, unlink} from "node:fs/promises";
import {applyRevision, projectHistory, projectSnapshot, project, projectSaveName, fromNativeDiagram, load, saveWithHistory, effective, exportProject, check, updateVisual, updateSource, updateViewport, recoveryTarget, loadRecovery, saveRecovery, parseData, stringifyData, atomicFile, reviewBuild, chooseBuildConflict, sameReconstructionSource} from "./project.mjs";
import {writeHandoff, previewAdoption, readText, replaceDiagram, verifyHandoff} from "./handoff.mjs";
import {readClipboardReference, readReferenceFiles} from "./references.mjs";
import {buildSource, requireBuildSource, exportPowerPoint, PowerPointCanvasLimit, exportAgentPublication, reconstructionModels, reconstructionPreview, optimizeReference, operatorProposal, requestAWInference, inspectAgentRender, reviewLayoutCandidates, compilePreparedAuthoring, operatorCheckIntent, operatorSelectStrategy, restyleDiagram, analyzeDiagramDependencies, isTechnicalSource, readTechnicalSource, repositoryManifests, technicalSourceIdentity, matchesTechnicalSource} from "./runner.mjs";
import {reviewNativeLayout} from "./layout-quality.mjs";
import {preparePaper, paperLabelSizes} from "./paper.mjs";
import {authenticateScene3DHtml, canonicalSpecJSON, rememberRecent} from "./scene3d-open.mjs";
import {createScene3DView} from "./scene3d-view.mjs";
import {composePaperPublication, exportReader, publishNewFile} from "./runner.mjs";
import {requestDiagramProposal} from "./diagram-ai.mjs";
import {runStudioAgent} from "./agent-job.mjs";
import {workspacePreferences} from "./workspace-preferences.mjs";
import {designSettings} from "./design-profiles.mjs";
import {assertLayerEdit,layerView} from "../js/desktop-layers.js";
import {code,key,positions,schema,validate} from "../js/model.js";
import {importInterchange} from "../js/interchange.js";

const directory = dirname(fileURLToPath(import.meta.url));
let window, file, current, subscription, timer, ready = false, changed = false, closing = false;
let sceneView, sceneWatch, sceneTimer, scenePath, sceneSelf = "", sceneSaveDepth = 0;
let serial = Promise.resolve();
let pendingReconstruction = false, pendingOperator = false, stagedReconstruction, stagedFrame, stagedBuild;
let pendingDesign = false, stagedDesign, layoutController, pendingDependencies = false;
let optimizationJob, operatorController, agentWorking, stagedAgent;
function enqueue(action) {
  const next = serial.then(action);
  serial = next.catch(() => {});
  return next;
}
const trusted = new Set();
const historyEntries = [];
let historyCursor = 0;
function resetHistory() {
  historyEntries.length = 0;
  historyCursor = 0;
}
const profile = process.env.DIAGRAMENGINE_STUDIO_PROFILE;
const background = process.argv.includes("--studio-background");
app.setPath("userData", profile ? resolve(profile) : join(app.getPath("appData"), "Diagram Studio Preview 0.3"));
app.setAppUserModelId("AdrianAntico.DiagramStudio.Preview030");
// Recovery and recent projects belong to one desktop process per profile.
if (!app.requestSingleInstanceLock({background})) app.exit(0);
app.on("second-instance", (_event, _arguments, _directory, launch) => {
  if (background || launch?.background || !window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.focus();
});
const recoveryPath = () => join(app.getPath("userData"), "recovery.json");
const recentPath = () => join(app.getPath("userData"), "recent.json");
const layoutPath = () => join(app.getPath("userData"), "workspace.json");
const recent = async () => {
  const paths = await readFile(recentPath(), "utf8").then(JSON.parse).catch(() => []);
  return Array.isArray(paths) ? paths.filter(path => typeof path === "string" && path).slice(0, 8) : [];
};
function response() {
  // The editor gets the effective native document separately. Only the host
  // needs the retained source base and journal to replay or persist revisions.
  const {history, base, ...summary} = current.value;
  return {file, token: current.token, project: stringifyData(summary),
    diagram: stringifyData(effective(current.value)), dirty: changed,
    hasManifestSource: Boolean(technicalSourceIdentity(base)), ...historyStatus()};
}
function emit(opened = false) { window.webContents.send("studio:project", {...response(), opened}); }
function projectProgress(message) { window.webContents.send("studio:project-progress", message); }

function currentReconstruction(snapshot, expected) {
  const value = current.value;
  return current.token === expected && (value === snapshot ||
    (value.revision === snapshot.revision && value.references === snapshot.references &&
      value.context === snapshot.context && isDeepStrictEqual(projectSnapshot(value), projectSnapshot(snapshot))));
}

function reconstructionIsCurrent(stage) {
  return stage.direct ? currentReconstruction(stage.snapshot, stage.expected) :
    stage.snapshot === current.value && stage.expected === current.token;
}

function reconstructionStage({id, expected, snapshot, result, reference, direct, guide, checkReference}) {
  const variants = {};
  for (const mode of ["faithful", "redesign"]) {
    if (!result[mode]) continue;
    const {base, source} = replaceDiagram({...snapshot, operations: []},
      result[mode].diagram, result[mode].source, "python");
    variants[mode] = {base, source};
  }
  if (!variants.faithful) throw Error("No valid faithful reconstruction was generated.");
  const {base} = variants.faithful;
  const evidence = base.metadata.reconstruction;
  const resize = evidence?.rectification?.method === "bounded_photo_resize" ? evidence.rectification : null;
  const frameScale = resize ? [evidence.reference.width / resize.width, evidence.reference.height / resize.height] : [1, 1];
  const nativeScale = evidence?.analysis?.native_units_per_pixel ?? 1;
  const sourceBounds = ([x,y,width,height], scale) =>
    [x*frameScale[0]/scale,y*frameScale[1]/scale,width*frameScale[0]/scale,height*frameScale[1]/scale];
  const routeWitnesses = new Map(), routeChoices = [];
  const ledger = Array.isArray(result.optimization?.ledger) ? result.optimization.ledger : [];
  for (const item of ledger) {
    if (item?.code !== "source_crossing_unresolved" || typeof item.id !== "string") continue;
    const candidates = item.crossing_review?.candidates;
    if (!Array.isArray(candidates)) continue;
    for (const witness of candidates) {
      const {id, connection} = witness;
      routeWitnesses.set(id, witness);
      const {space, width, height, native_units_per_pixel:scale} = witness.frame;
      const trace = space === "source_pixels" || resize && width === resize.width && height === resize.height ?
        {width:resize ? evidence.reference.width : width, height:resize ? evidence.reference.height : height,
          points:witness.path.map(([x,y]) => [x*frameScale[0]/scale,y*frameScale[1]/scale]),
          endpointBounds:Object.values(witness.endpoints).map(({NodeParams,world_position:[x,y]}) =>
            sourceBounds([x,y,NodeParams.width,NodeParams.height],scale))} : null;
      routeChoices.push({findingId:item.id, id, source:connection.source, target:connection.target,
        direction:connection.direction, trace});
    }
  }
  stagedReconstruction = {id, expected, snapshot, variants, direct, referenceId: reference.id, edited: false, routeWitnesses};
  let referenceGuide = null;
  if (guide && (!evidence?.rectification || resize)) {
    const origins = positions(base);
    const regions = base.nodes.filter(node => node.NodeParams.shape !== "group").map(node => {
      const {x, y} = origins.get(key(node.id));
      const {width, height, shape} = node.NodeParams;
      const [left,top,w,h] = sourceBounds([x,y,width,height],nativeScale);
      return {id:node.id,label:node.label,x:left,y:top,width:w,height:h,shape};
    });
    referenceGuide = {referenceId:reference.id, frameScale, sha256:createHash("sha256")
      .update(Buffer.from(reference.content, "base64")).digest("hex"), regions};
  }
  return {id, routeChoices, faithful:stringifyData(base), redesign:variants.redesign ? stringifyData(variants.redesign.base) : null,
    redesignError:result.redesign_error || "", referenceCheck:checkReference ? result.reference_check : null,
    rasterConnections:guide ? base.edges.length : null, referenceGuide, aiStatus:result.optimization?.ai ?? null};
}
async function checkpoint(value = current.value, entries = historyEntries, cursor = historyCursor) {
  await mkdir(dirname(recoveryPath()), {recursive: true});
  if (changed || value !== current.value)
    await saveRecovery(recoveryPath(), {file: file ?? null, token: current.token, project: value}, entries, cursor);
  else await unlink(recoveryPath()).catch(error => { if (error.code !== "ENOENT") throw error; });
}
async function retainEdit(value, entries = historyEntries, cursor = historyCursor) {
  if (value === current.value) return false;
  await checkpoint(value, entries, cursor);
  agentWorking?.abort("stale_revision");
  current.value = value;
  changed = true;
  return true;
}
function historyStatus() {
  return {undo: historyCursor > 0, redo: historyCursor < historyEntries.length};
}

function requireChangedAgentDraft(id) {
  const draft = stagedAgent;
  if (!draft || draft.id !== id || draft.snapshot !== current.value || draft.expected !== current.token || !draft.changed)
    throw Error("The preview changed or is stale. Start a new run.");
  if (draft.source && draft.source !== stagedBuild)
    throw Error("The manifest review was replaced. Start a new run.");
  return draft;
}

async function retainRevision(value, origin) {
  if (value === current.value) return false;
  const entries = historyEntries.slice(Math.max(0, historyCursor - 7), historyCursor);
  entries.push({previous: projectSnapshot(current.value), next: projectSnapshot(value), origin});
  // Write the proposed document and its Undo position together. If the atomic
  // write fails, the active document and the in-memory journal both stay put.
  await retainEdit(value, entries, entries.length);
  historyEntries.splice(0, historyEntries.length, ...entries);
  historyCursor = entries.length;
  window.webContents.send("studio:history", historyStatus());
  return true;
}

function takeJournal(loaded, restore = true) {
  const history = restore ? projectHistory(loaded.value) : null;
  if (Object.hasOwn(loaded.value, "history")) {
    const {history: journal, ...value} = loaded.value;
    loaded.value = value;
  }
  return history;
}

function restoreJournal(history) {
  if (!history) return;
  historyEntries.splice(0, historyEntries.length, ...history.entries);
  historyCursor = history.cursor;
}

async function assign(path, loaded, {restore = false, broadcast = true} = {}) {
  agentWorking?.abort("stale_revision");
  stagedAgent = undefined;
  const savedHistory = takeJournal(loaded, broadcast);
  if (broadcast) {
    stagedReconstruction = undefined;
    resetHistory();
    restoreJournal(savedHistory);
  }
  file = path;
  current = loaded;
  changed = restore;
  subscription?.close();
  if (file) {
    const latest = rememberRecent(await recent(), file);
    await atomicFile(recentPath(), JSON.stringify(latest));
    subscription = watch(dirname(file), {persistent: false}, (_event, name) => {
      if (name && name.toLowerCase() !== basename(file).toLowerCase()) return;
      clearTimeout(timer);
      const watched = file;
      timer = setTimeout(() => enqueue(async () => {
        try {
          if (watched !== file) return;
          const disk = await load(watched);
          if (disk.token === current.token) return;
          if (stagedReconstruction?.edited)
            window.webContents.send("studio:conflict", "This project changed on disk. Your image draft is still open. Apply the draft, then Save As to keep both versions.");
          else if (changed) window.webContents.send("studio:conflict", "This project changed on disk. Your edits are preserved. Save As to keep both versions.");
          else {
            const savedHistory = takeJournal(disk);
            if (!savedHistory && !isDeepStrictEqual(projectSnapshot(disk.value), projectSnapshot(current.value)))
              resetHistory();
            restoreJournal(savedHistory);
            current = disk;
            emit();
          }
        } catch (error) {
          window.webContents.send("studio:conflict", "Workspace refresh: " + error.message);
        }
      }), 150);
    });
  }
  await checkpoint();
  if (broadcast && !window.webContents.isLoadingMainFrame()) emit(true);
}
const draftDiscardMessages = {
  leave: "Leave this project and discard the image draft edits?",
  reference: "Switch references and discard the image draft edits?",
  remove: "Remove this reference and discard the image draft edits?",
  replace: "Replace the image draft and discard its edits?",
  discard: "Discard the image draft and its edits?",
  reset: "Reset this version of the image draft?",
};
async function confirmDraftDiscard(action) {
  const answer = await dialog.showMessageBox(window, {type: "warning",
    buttons: ["Keep editing", action === "reset" ? "Reset draft edits" : "Discard draft edits"],
    defaultId: 0, cancelId: 0, message: draftDiscardMessages[action],
    detail: "Edits in an image draft are kept in this session until you apply the draft to the project.",
  });
  return answer.response === 1;
}
async function confirmLeave() {
  if (stagedReconstruction?.edited && !await confirmDraftDiscard("leave")) return false;
  if (!changed) return true;
  const answer = await dialog.showMessageBox(window, {
    type: "warning", buttons: ["Keep editing", "Save changes", "Discard unsaved changes"],
    defaultId: 1, cancelId: 0,
    message: "Save changes to this Studio project?", detail: "You can keep editing, save this project, or leave without saving.",
  });
  if (answer.response === 1) return saveProject();
  return answer.response === 2;
}
function firstSourceView(diagram, layout) {
  if (layout.reason !== "scope" && !(layout.after?.minimum < 11)) return null;
  const identity = technicalSourceIdentity(diagram);
  if (!identity) return null;
  const world = positions(diagram), origin = world.get(key(identity.root));
  const neighbors = diagram.edges.flatMap(edge => {
    const peer = edge.source === identity.root ? edge.target : edge.target === identity.root ? edge.source : null;
    if (peer === null || peer === identity.root) return [];
    const point = world.get(key(peer));
    return [{node: peer, edge: edge.id, distance: Math.hypot(point.x - origin.x, point.y - origin.y)}];
  });
  neighbors.sort((a, b) => a.distance - b.distance);
  const closest = neighbors[0];
  return closest ? {nodes: [identity.root, closest.node], edges: [closest.edge]} : {nodes: [identity.root], edges: []};
}
const sceneBytes = 64 * 1024 * 1024;
function sceneFinding(result) {
  const error = result?.errors?.[0];
  if (!error) return Error("This 3D scene is not valid.");
  return Error([error.message, error.path, error.code, error.fix].filter(Boolean).join(" — "));
}
function sceneAlert(error, fallback) {
  return {
    path: error?.path ?? "",
    code: error?.code || fallback.code,
    fix: error?.fix || fallback.fix,
    message: error?.message || fallback.message,
  };
}
function stopSceneWatch() {
  clearTimeout(sceneTimer);
  sceneWatch?.close();
  sceneWatch = undefined;
  scenePath = undefined;
}
function sceneFile(state) {
  if (!scenePath || window.webContents.isLoadingMainFrame()) return;
  const editable = extname(scenePath).toLowerCase() === ".json";
  window.webContents.send("studio:scene-file", {name:basename(scenePath), path:scenePath, editable,
    state:editable ? state : "Read-only HTML"});
}
function notifyScene(visible) {
  if (window.webContents.isLoadingMainFrame()) return;
  window.webContents.send("studio:scene3d-visibility", visible);
  if (!visible) window.webContents.send("studio:scene3d-alert", null);
}
async function loadScene3D(target) {
  const extension = extname(target).toLowerCase();
  if (extension !== ".json" && extension !== ".html") return null;
  let text;
  try { text = await readText(target, sceneBytes); }
  catch (error) {
    if (extension === ".html") throw error;
    return null;
  }
  if (extension === ".html") {
    const auth = authenticateScene3DHtml(text);
    if (!auth.ok) throw Error(auth.reason === "hash mismatch" ? "hash mismatch" : "not a DiagramEngine scene3d HTML file");
    return auth.spec;
  }
  let value;
  try { value = JSON.parse(text); }
  catch { return null; }
  if (!value || typeof value !== "object" || Array.isArray(value) || value.format !== "DiagramEngineScene3D") return null;
  return value;
}
async function saveSceneEdit() {
  const target = scenePath;
  if (!target || extname(target).toLowerCase() !== ".json") return;
  const spec = await sceneView.readSpec();
  if (target !== scenePath || !spec || spec.format !== "DiagramEngineScene3D") return;
  const result = await sceneView.validate(spec);
  if (!result.ok) {
    sceneFile("Edit not saved");
    window.webContents.send("studio:scene3d-alert", sceneAlert(result.errors?.[0], {
      code: "E_SCENE", message: "This 3D edit is not valid.",
      fix: "Undo the edit or correct the part fields.",
    }));
    return;
  }
  const text = canonicalSpecJSON(spec);
  if (target !== scenePath) return;
  if (text === sceneSelf) return sceneFile("Saved automatically");
  const previous = sceneSelf;
  sceneSelf = text;
  sceneSaveDepth++;
  try { await atomicFile(target, text); }
  catch (error) { sceneSelf = previous; throw error; }
  finally { setTimeout(() => { sceneSaveDepth = Math.max(0, sceneSaveDepth - 1); }, 600); }
  sceneFile("Saved automatically");
  if (!window.webContents.isLoadingMainFrame()) window.webContents.send("studio:scene3d-alert", null);
}
async function presentScene(target, spec) {
  await sceneView.show(spec, extname(target).toLowerCase() === ".json");
  watchScene(target);
  notifyScene(true);
  sceneFile("Edits save automatically");
  window.webContents.send("studio:scene3d-alert", null);
  await atomicFile(recentPath(), JSON.stringify(rememberRecent(await recent(), target)));
}
function watchScene(target) {
  stopSceneWatch();
  scenePath = target;
  sceneSelf = "";
  sceneWatch = watch(dirname(target), {persistent: false}, (_event, name) => {
    if (name && name.toLowerCase() !== basename(target).toLowerCase()) return;
    clearTimeout(sceneTimer);
    const watched = target;
    sceneTimer = setTimeout(() => enqueue(async () => {
      if (watched !== scenePath) return;
      let raw = "";
      try { raw = await readText(watched, sceneBytes); }
      catch { raw = ""; }
      if (sceneSelf && raw === sceneSelf) return;
      if (sceneSaveDepth > 0) return;
      try {
        const spec = await loadScene3D(watched);
        if (!spec) {
          window.webContents.send("studio:scene3d-alert", sceneAlert(null, {
            code: "E_SCENE_FORMAT", message: "not a DiagramEngine scene3d file",
            fix: "Keep the file as a DiagramEngineScene3D version 1 document.",
          }));
          return;
        }
        const result = await sceneView.validate(spec);
        if (!result.ok) {
          window.webContents.send("studio:scene3d-alert", sceneAlert(result.errors[0], {
            code: "E_SCENE", message: "This 3D scene is not valid.",
            fix: "Correct the scene file and save it again.",
          }));
          return;
        }
        await sceneView.reload(spec);
        window.webContents.send("studio:scene3d-alert", null);
      } catch (error) {
        const hash = error.message === "hash mismatch";
        window.webContents.send("studio:scene3d-alert", sceneAlert(null, {
          code: hash ? "E_SCENE_HASH" : "E_SCENE_READ",
          message: error.message,
          fix: hash ? "Recompile the scene so the embedded hash matches the spec." : "Restore a valid DiagramEngine scene3d file.",
        }));
      }
    }), 150);
  });
}
async function openScene3DDocument(target, spec) {
  const result = await sceneView.validate(spec);
  if (!result.ok) throw sceneFinding(result);
  await presentScene(target, spec);
  return "scene3d";
}
async function openPath(target) {
  const scene = await loadScene3D(target);
  if (scene) return openScene3DDocument(target, scene);
  const manifest = isTechnicalSource(target);
  const extension = extname(target).toLowerCase();
  if (diagramFormats.has(extension)) return await importDiagramPath(target) ? "diagram" : false;
  if (!manifest && [".mod", ".work", ".toml", ".yaml", ".yml"].includes(extension))
    throw Error("Choose a supported manifest or a YAML file under .github/workflows.");
  projectProgress("Opening " + basename(target) + " ...");
  // A JSON project keeps its format even when its basename looks like a lockfile.
  let loaded = !manifest || extension === ".json"
    ? await load(target, {allowNative: true, manifestFallback: manifest}).catch(error => {
      if (error.message !== "Invalid Studio project") throw error;
      throw Error("Choose a Studio project, a native DiagramEngine diagram, or a supported manifest.");
    }) : null;
  let source;
  if (loaded === null) {
    projectProgress("Reading and composing " + basename(target) + " ...");
    const {diagram, ...layout} = await readTechnicalSource(target);
    source = {manifest: basename(target), ...layout, focus: firstSourceView(diagram, layout)};
    loaded = {value: fromNativeDiagram(diagram), token: null};
  }
  const sameFile = file && resolve(target).toLowerCase() === resolve(file).toLowerCase();
  if (!await confirmLeave()) return false;
  if (loaded.token === null) {
    await assign(null, loaded, {restore: true});
    return source || "diagram";
  }
  await assign(target, sameFile ? await load(target) : loaded);
  return true;
}
const manifestFilters = [
  {name: "Technical manifests and workflows", extensions: ["mod", "work", "toml", "json", "yaml", "yml"]},
];
const diagramFormats = new Map([
  [".drawio", "drawio"], [".xml", "drawio"], [".dot", "dot"], [".mmd", "mermaid"],
  [".mermaid", "mermaid"], [".bpmn", "bpmn"],
]);
const diagramExtensions = [...diagramFormats.keys()].map(extension => extension.slice(1));
const diagramFilters = [
  {name: "draw.io diagrams", extensions: ["drawio", "xml"]},
  {name: "Graphviz DOT", extensions: ["dot"]},
  {name: "Mermaid flowcharts", extensions: ["mmd", "mermaid"]},
  {name: "BPMN diagrams", extensions: ["bpmn"]},
];
async function openProject() {
  const answer = await dialog.showOpenDialog(window, {
    title: "Open a Studio project, native diagram, or manifest", properties: ["openFile"],
    filters: [
      {name: "Projects, diagrams, and manifests",
        extensions: ["json", "destudio", "mod", "work", "toml", "yaml", "yml", ...diagramExtensions]},
      ...diagramFilters, ...manifestFilters,
    ],
  });
  return answer.canceled ? false : openPath(answer.filePaths[0]);
}
async function openRepository() {
  const answer = await dialog.showOpenDialog(window, {
    title: "Choose a local repository folder", properties: ["openDirectory"],
  });
  if (answer.canceled) return false;
  const files = await repositoryManifests(answer.filePaths[0]);
  if (!files.length)
    throw Error("Choose a repository with a supported manifest or YAML workflows in .github/workflows.");
  if (files.length === 1) return openPath(files[0]);
  if (files.length > 6) {
    const choice = await dialog.showOpenDialog(window, {
      title: "Choose a manifest or workflow from this repository",
      defaultPath: dirname(files.at(-1)), properties: ["openFile"], filters: manifestFilters,
    });
    if (choice.canceled) return false;
    if (!files.includes(choice.filePaths[0])) throw Error("Choose one of this repository's supported files.");
    return openPath(choice.filePaths[0]);
  }
  const choice = await dialog.showMessageBox(window, {
    type: "question", buttons: ["Cancel", ...files.map(path => basename(path))],
    message: "Which manifest should Studio diagram?",
    detail: "The diagram will show the declarations in the selected manifest.",
    defaultId: 1, cancelId: 0,
  });
  return choice.response > 0 ? openPath(files[choice.response - 1]) : false;
}
async function saveProject(forceDialog = false) {
  let path = file;
  if (!path || forceDialog) {
    const answer = await dialog.showSaveDialog(window, {defaultPath: projectSaveName(current.value, path),
      filters: [{name: "Studio project", extensions: ["destudio", "json"]}]});
    if (answer.canceled) return false;
    path = answer.filePath;
  }
  const stage = stagedReconstruction;
  const retainDraft = stage && reconstructionIsCurrent(stage);
  const result = await saveWithHistory(path, current.value, path === file ? current.token : null,
    historyEntries, historyCursor);
  await assign(path, result, {broadcast: false});
  // Saving the current diagram changes its disk token even when the staged inputs match.
  if (retainDraft && stage === stagedReconstruction) {
    stage.snapshot = current.value;
    stage.expected = current.token;
  }
  window.webContents.send("studio:saved", {
    file, token: current.token, revision: current.value.revision, recent: await recent(),
    operations: current.value.operations,
  });
  return true;
}
async function exportRendered(path,ext,codeMode) {
  const expected = effective(current.value);
  const {rendered,diagram} = await window.webContents.executeJavaScript(`(async () => {
    await document.fonts.ready;
    const component = document.getElementById("diagram")?.diagramEngine;
    if (!component) throw Error("Open a diagram before exporting SVG");
    const diagram = component.Save();
    const ext=${JSON.stringify(ext)};
    const rendered = ext==="png" ? new Uint8Array(await (await DiagramEngineRuntime.desktopPublicationPng(diagram)).arrayBuffer())
      : ext==="svg" ? DiagramEngineRuntime.desktopPublicationSvg(diagram)
      : await component.Export(ext==="py"?"python":ext, "${codeMode==="complete"?"complete":"concise"}");
    return {diagram,rendered};
  })()`);
  if (!isDeepStrictEqual(diagram,expected)) throw Error("The diagram changed during export. Try again.");
  if (ext==="png") {
    const bytes = Buffer.from(rendered);
    if (bytes.readUInt32BE(0)!==0x89504e47) throw Error("Could not encode PNG. Try SVG.");
    return atomicFile(path,bytes);
  }
  if (ext!=="svg") return atomicFile(path,rendered);
  if (typeof rendered !== "string" || !rendered.startsWith("<svg ") || rendered.length > 64 * 1024 * 1024)
    throw Error("Studio could not prepare a valid SVG export.");
  await atomicFile(path, rendered + "\n");
}
async function exportDialog(format,codeMode) {
  const formats = [{name:"SVG graphic", extensions:["svg"]}, {name:"PNG image",extensions:["png"]},
      {name: "Diagram JSON", extensions: ["json"]},
      {name: "PDF document", extensions: ["pdf"]}, {name: "Interactive HTML reader", extensions: ["html"]}, {name: "Python source", extensions: ["py"]},
      {name: "R source", extensions: ["r"]}, {name: "Mermaid", extensions: ["mmd"]},
      {name: "Graphviz", extensions: ["dot"]}, {name: "draw.io", extensions: ["drawio"]},
      {name: "Editable PowerPoint", extensions: ["pptx"]},{name:"BPMN",extensions:["bpmn"]}];
  const preferred = format==="python"?"py":format==="mermaid"?"mmd":format;
  const filters = preferred ? formats.filter(f=>f.extensions.includes(preferred)) : formats;
  if(!filters.length) throw Error("Choose a supported export format.");
  const answer = await dialog.showSaveDialog(window, {title:"Export diagram",defaultPath:"diagram."+filters[0].extensions[0],filters});
  if (!answer.canceled) {
    const ext = extname(answer.filePath).slice(1).toLowerCase();
    if (ext === "pptx") {
      const source = effective(current.value);
      let view = "single";
      if (source.nodes.length) {
        const section = publicationSection(source);
        view = await window.webContents.executeJavaScript(
          `window.chooseSlideLayout(${JSON.stringify(section ?? null)})`);
        if (!view) return false;
      }
      let objective = "balanced";
      if (view === "source-delivery") {
        const {response} = await dialog.showMessageBox(window, {
          title:"Diagram Studio · PowerPoint", type: "question", buttons: ["Balanced", "Briefing", "Relationship tracing", "Dependency flow", "Cancel"],
          defaultId: 0, cancelId: 4, message: "What matters most in the slides?",
          detail: "Briefing favors opening-page readability. Relationship tracing shortens navigation to editable details. Dependency flow explains declared direction between stages.",
        });
        objective = ["balanced", "briefing", "trace", "flow", null][response];
        if (!objective) return false;
      }
      projectProgress(view === "source-delivery"
        ? "Reviewing rendered pages and preparing editable PowerPoint ..."
        : "Preparing editable PowerPoint ...");
      const value = current.value;
      let review;
      try {
        review = await exportPowerPoint(value, answer.filePath, undefined, view, objective);
      } catch (error) {
        if (!(error instanceof PowerPointCanvasLimit)) throw error;
        const {response} = await dialog.showMessageBox(window, {
          type: "warning", buttons: ["Cancel", "Export linked slides"], defaultId: 1, cancelId: 0,
          message: "One PowerPoint slide cannot fit this diagram",
          detail: error.message + " Linked slides keep the shapes and connections editable and include the native diagram and HTML reader.",
        });
        if (response !== 1) return false;
        if (current.value !== value) throw Error("The project changed during export. Try again.");
        projectProgress("Preparing linked editable PowerPoint slides ...");
        review = await exportPowerPoint(value, answer.filePath, undefined, "multiscale");
      }
      if (review?.findings?.length) {
        const reminders = review.findings.slice(0, 4).map(item => item.message).join("\n");
        await dialog.showMessageBox(window, {
          type: "warning", buttons: ["OK"],
          message: "Check this publication before sharing",
          detail: reminders + "\n\nThe exported decision report is " + basename(review.reviewPath) + ".",
        });
      }
      if (review?.belowMinimum?.length) {
        const {belowMinimum} = review;
        const smallest = belowMinimum.reduce((first, next) => next.fitted < first.fitted ? next : first);
        const pages = belowMinimum.length === 1 ? "1 linked slide has" : belowMinimum.length + " linked slides have";
        return {warning: `${pages} text below the ${smallest.minimum} px design target (estimated minimum ${smallest.fitted.toFixed(1)} px). Check readability before sharing.`};
      }
    }
    else {
      projectProgress("Exporting " + basename(answer.filePath) + " ...");
      if (["svg","png","bpmn"].includes(ext) || (["r","py"].includes(ext) && codeMode)) await exportRendered(answer.filePath,ext,codeMode);
      else if (ext === "pdf") return exportPaper(effective(current.value), answer.filePath);
      else if (ext === "html") await exportReader(effective(current.value), answer.filePath);
      else await exportProject(current.value, answer.filePath, ext === "mmd" ? "mermaid" : ext === "py" ? "python" : ext);
    }
    return true;
  }
  return false;
}

async function exportPaper(diagram, path) {
  let paper = await preparePaper(window, diagram);
  try {
    let sizes = await paperLabelSizes(paper);
    const small = pt => pt !== null && pt < 8;
    if (small(sizes[0])) {
      const layers = layerView(diagram);
      const hidden = layers && [...layers.nodes.values(), ...layers.edges.values()].some(item => !item.visible);
      const buttons = ["Cancel", "Keep one page"];
      if (!hidden) buttons.push("Create linked pages");
      const {response} = await dialog.showMessageBox(window, {type:"question", buttons, defaultId:1, cancelId:0,
        message:"Some print labels will be smaller than 8 pt",
        detail:`The smallest label measures ${sizes[0].toFixed(1)} pt on the fitted A4 page. ` +
          (hidden ? "Show all layers to include an exact original in a linked publication." :
          "Linked pages add navigable detail views and preserve the original drawing in an appendix.")});
      if (response === 0) return false;
      if (response === 2 && !hidden) {
        paper.destroy();
        projectProgress("Preparing linked PDF pages ...");
        const book = await composePaperPublication(diagram);
        paper = await preparePaper(window, book);
        sizes = await paperLabelSizes(paper);
      }
    }
    const pdf = await paper.webContents.printToPDF({preferCSSPageSize:true, printBackground:true, generateTaggedPDF:true});
    await publishNewFile(path, staged => writeFile(staged, pdf, {flag:"wx"}));
    const affected = sizes.flatMap((size, i) => small(size) ? [i + 1] : []);
    return affected.length ? {warning:"PDF saved. Text below 8 pt on " + (affected.length === 1 ? "page " : "pages ") + affected.join(", ") + "."} : true;
  } finally {
    if (!paper.isDestroyed()) paper.destroy();
  }
}

// Menu eligibility only. The native publication builder owns the resulting pages.
function publicationSection({nodes, edges}) {
  const roots = nodes.filter(node => node.NodeParams.parent === null);
  if (roots.every(node => node.NodeParams.shape === "group")) {
    if (roots.length === 1) {
      const [outer] = roots;
      const children = nodes.filter(node=>node.NodeParams.parent===outer.id);
      if (children.length >= 2 && children.length <= 8 && children.filter(node=>node.NodeParams.shape==="group").length >= 2 &&
          edges.every(edge=>edge.source!==outer.id && edge.target!==outer.id)) return "group";
    }
    return roots.length >= 2 && roots.length <= 8 ? "group" : null;
  }
  if (roots.length !== nodes.length || roots.some(node => node.NodeParams.shape === "group")) return null;

  const neighbors = new Map(nodes.map(({id}) => [id, []]));
  for (const {source, target} of edges) {
    neighbors.get(source).push(target);
    neighbors.get(target).push(source);
  }
  const seen = new Set();
  let components = 0;
  for (const {id} of nodes) {
    if (seen.has(id)) continue;
    if (++components > 8) return null;
    const pending = [id];
    seen.add(id);
    for (const member of pending) {
      for (const peer of neighbors.get(member)) {
        if (seen.has(peer)) continue;
        seen.add(peer);
        pending.push(peer);
      }
    }
  }
  if (components >= 2) return "workflow";
  return nodes.length >= 9 && nodes.length <= 75 && edges.length <= 300 ? "section" : null;
}
async function openNativeDiagram(base) {
  if (base?.format === "DiagramEngineStudio") throw Error("This file is a Studio project. Choose Open project to open it.");
  const value = fromNativeDiagram(base);
  if (!await confirmLeave()) return false;
  await assign(null, {value, token: null}, {restore: true});
  return true;
}
async function importDiagramPath(path) {
  const format = diagramFormats.get(extname(path).toLowerCase());
  projectProgress("Reading " + basename(path) + " ...");
  const raw = await readText(path, format ? 10_000_000 : 32 * 1024 * 1024);
  if (!format) return openNativeDiagram(parseData(raw));
  let diagram;
  try {
    diagram = await importInterchange(raw, format);
  } catch (error) {
    if (!error.message.startsWith("DIAGRAMENGINE: External diagram changed; native companion is stale.")) throw error;
    const {response} = await dialog.showMessageBox(window, {
      type:"warning", buttons:["Cancel", "Import edited copy"], defaultId:0, cancelId:0,
      message:"Open the edited diagram as a new project?",
      detail:"The external file changed after DiagramEngine exported it. Import the supported shapes and connections, or open the original project to keep its native identities and metadata.",
    });
    if (response !== 1) return false;
    diagram = await importInterchange(raw, format, false);
  }
  return openNativeDiagram(diagram);
}
async function importDiagram() {
  const answer = await dialog.showOpenDialog(window, {
    title: "Import a diagram as a new Studio project",
    properties: ["openFile"],
    filters: [
      {name: "Supported diagrams", extensions: ["json", ...diagramExtensions]},
      {name: "DiagramEngine diagram", extensions: ["json"]}, ...diagramFilters,
    ],
  });
  if (answer.canceled) return false;
  return importDiagramPath(answer.filePaths[0]);
}
async function newProject(template) {
  if (!await confirmLeave()) return false;
  await assign(null, {value: project(template === "approval" ? "Approval workflow" : undefined, template), token: null});
  return true;
}
const actions = {
  new: () => newProject(null),
  newSample: () => newProject("approval"),
  open: openProject,
  openRepository,
  importDiagram,
  save: () => saveProject(),
  saveAs: () => saveProject(true),
  export: exportDialog,
};
function menus() {
  const command = name => () => window.webContents.send("studio:command", name);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: "File", submenu: [
      {label: "New Blank Project", accelerator: "Ctrl+N", click: command("new")},
      {label: "New from Sample", click: command("newSample")},
      {label: "Open Project", accelerator: "Ctrl+O", click: command("open")},
      {label: "Open 3D Scene…", click: command("openScene3D")},
      {label: "Open Repository…", click: command("openRepository")},
      {label: "Save Project", accelerator: "Ctrl+S", click: command("save")},
      {label: "Save Project As…", accelerator: "Ctrl+Shift+S", click: command("saveAs")},
      {type: "separator"},
      {label: "Import Diagram as New Project…", click: command("importDiagram")},
      {label: "Export Diagram…", click: command("export")},
    ]},
    {role: "editMenu"}, {role: "viewMenu"},
    {label: "Help", submenu: [{label: "Keyboard shortcuts", accelerator: "F1", click: command("shortcuts")}]},
  ]));
}
function request(name, callback, ordered = true) {
  ipcMain.handle("studio:" + name, async (event, ...args) => {
    if (event.senderFrame !== window.webContents.mainFrame || fileURLToPath(event.senderFrame.url) !== join(directory, "index.html")) throw Error("Untrusted Studio sender");
    return ordered ? enqueue(() => callback(...args)) : callback(...args);
  });
}

function reviewValue(value) {
  if (value === undefined) return "Absent";
  const text = stringifyData(value);
  return text.length > 4000 ? text.slice(0, 4000) + "\n… value preview shortened" : text;
}

function reviewOperation({before, after, ...description}) {
  return {...description, before: reviewValue(before), after: reviewValue(after)};
}

function buildReviewResponse(draft) {
  const {id, start, base, result, kind} = draft;
  const currentDiagram = effective(start), nextDiagram = result.diagram ?? base;
  const diagrams = [currentDiagram, nextDiagram];
  const previews = diagrams.every(diagram =>
    diagram.nodes.length <= 350 && diagram.edges.length <= 700) ? diagrams.map(diagram => stringifyData(diagram)) : [];
  const canPreview = previews.length && previews.every(raw => Buffer.byteLength(raw) <= 4 * 1024 * 1024);
  let describeChange = reviewOperation;
  let changes = result.changes;
  let layoutChanges = [];
  let manifestChanges = null;
  if (kind === "manifest") {
    const prior = new Map(start.base.edges.map(edge => [key(edge.id), edge]));
    const incoming = new Map(base.edges.map(edge => [key(edge.id), edge]));
    manifestChanges = {added: 0, revised: 0, removed: 0};
    for (const [id, edge] of incoming) {
      const previous = prior.get(id);
      if (!previous) manifestChanges.added++;
      else if (edge.label !== previous.label || edge.source !== previous.source || edge.target !== previous.target)
        manifestChanges.revised++;
    }
    for (const id of prior.keys()) if (!incoming.has(id)) manifestChanges.removed++;
    const nodes = new Map(diagrams.flatMap(diagram => diagram.nodes.map(node => [key(node.id), node.label])));
    const edges = new Map(diagrams.flatMap(diagram => diagram.edges.map(edge => [key(edge.id), edge])));
    const display = value => value?.replace(/\s+/g, " ").trim().slice(0, 140);
    describeChange = operation => {
      const edge = operation.kind === "edges" && edges.get(key(operation.id));
      const name = edge ? [nodes.get(key(edge.source)), nodes.get(key(edge.target))].filter(Boolean).join(" → ") :
        operation.kind === "nodes" ? nodes.get(key(operation.id)) : null;
      return {...reviewOperation(operation), objectLabel: display(name) || null};
    };
    const precedence = change => {
      if (!["nodes", "edges"].includes(change.kind)) return 3;
      const field = change.path?.[0];
      if (!field || ["label", "source", "target"].includes(field)) return 0;
      if (field === "metadata" || field === "NodeContentParams") return 1;
      return 2;
    };
    if (changes) {
      const layoutField = change => {
        const [record, field] = change.path ?? [];
        return record === "LayoutParams" || record === "ViewportParams" ||
          record === "NodeParams" && ["x", "y", "width", "height"].includes(field) ||
          record === "EdgeParams" && ["waypoints", "label_offset_x", "label_offset_y"].includes(field);
      };
      layoutChanges = changes.filter(layoutField);
      changes = changes.filter(change => !layoutField(change))
        .sort((left, right) => precedence(left) - precedence(right));
    }
  }
  let conflict = null;
  if (result.conflict) {
    const {operation, incoming, metadataKey} = result.conflict;
    if (operation.field === "shape") {
      const alternatives = [operation.before, operation.after, incoming];
      const fields = operation.paths.map((path, index) => ({
        index, name: path.at(-1), visible: index === 0 ||
          alternatives.some(values => !isDeepStrictEqual(values[index], alternatives[0][index])),
      })).filter(field => field.visible);
      const describe = values => Object.fromEntries(fields.map(({index, name}) => [name, values[index]]));
      conflict = {...result.conflict, operation: describeChange({
        ...operation, before: describe(operation.before), after: describe(operation.after),
      }), incoming: reviewValue(describe(incoming))};
    } else if (metadataKey === undefined) {
      conflict = {...result.conflict, operation: describeChange(operation), incoming: reviewValue(incoming)};
    } else {
      const read = value => Object.hasOwn(value, metadataKey) ? value[metadataKey] : undefined;
      conflict = {...result.conflict, operation: describeChange({
        ...operation, before: read(operation.before), after: read(operation.after),
      }), incoming: reviewValue(read(incoming)), present: Object.hasOwn(incoming, metadataKey)};
    }
  }
  return {review: stringifyData({id, kind: kind || "build", conflict, manifestChanges, ready: !!result.proposal,
    changes: changes?.slice(0, 200).map(describeChange) ?? null, changeCount: changes?.length ?? null,
    layoutChanges: layoutChanges.slice(0, 200).map(describeChange), layoutChangeCount: layoutChanges.length,
    current: canPreview ? previews[0] : null, next: canPreview ? previews[1] : null})};
}

async function verifyReviewRevision(start, expected, path, step) {
  if (current.value !== start || current.token !== expected || file !== path ||
      (file && (await load(file)).token !== expected))
    throw Error("Project changed during the " + step + ". Start a new review before applying the result.");
}

function designPreservation(document, layers, selection) {
  if (!selection || [selection.nodes, selection.edges].some(ids => !Array.isArray(ids) ||
      ids.length > document.nodes.length + document.edges.length ||
      ids.some(id => typeof id !== "string" && !Number.isSafeInteger(id))))
    throw Error("Invalid design selection.");
  return Object.fromEntries(["nodes", "edges"].map(kind => {
    const selected = new Set(selection[kind].map(key));
    return [kind, document[kind].filter(item => selected.has(key(item.id)) ||
      layers?.[kind].get(key(item.id)).editable === false).map(({id}) => id)];
  }));
}

function diagramPreview(value, layers) {
  const visible = (items, flags) => flags ? items.filter(item => flags.get(key(item.id)).visible) : items;
  const nodes = visible(value.nodes, layers?.nodes), edges = visible(value.edges, layers?.edges);
  if (nodes.length > 350 || edges.length > 700) return null;
  const raw = stringifyData({...value, nodes, edges});
  return Buffer.byteLength(raw) > 4 * 1024 * 1024 ? null : raw;
}

function designPreviews(before, after, layers) {
  const raw = [before, after].map(value => diagramPreview(value, layers));
  return raw.every(Boolean) ? raw : [];
}

app.whenReady().then(async () => {
  await mkdir(app.getPath("userData"), {recursive: true});
  current = {value: project(undefined, null), token: null};
  window = new BrowserWindow({show: !background, width: 1440, height: 940,
    title: "Diagram Studio", backgroundColor: "#edf3f8",
    webPreferences: {preload: join(directory, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false}});
  let stopLive, liveReply;
  let studyJob;
  request("traceImage",async options=>{
    if(!stopLive||studyJob)throw Error("Connect one shared image before tracing.");
    const current=stopLive;
    const job=new AbortController();
    studyJob=job;
    try{
      const location=await dialog.showOpenDialog(window,{title:"Save reconstruction evidence in a new subfolder",properties:["openDirectory","createDirectory"]});
      if(location.canceled||current!==stopLive)return null;
      const output=join(location.filePaths[0],"Studio-"+randomUUID());
      await launchStudy(resolveInterpreter("python"),directory,app.getPath("userData"),output,options,job.signal);
      return output;
    }finally{studyJob=null;}
  },false);
  request("copyLivePath",()=>{if(stopLive)clipboard.writeText(join(app.getPath("userData"),"live-session.json"));});
  request("liveResult",(id,result)=>liveReply?.(id,result),false);
  request("liveAccess",async enabled=>{
    if(stopLive){studyJob?.abort();await stopLive();stopLive=null;}
    if(!enabled)return;
    const folder=app.getPath("userData");
    const generation=randomUUID();
    stopLive=await liveBridge(folder,request=>new Promise((resolve,reject)=>{
      const id=randomUUID();
      const timer=setTimeout(()=>{liveReply=null;reject(Error("Timed out"));},9000);
      liveReply=(received,result)=>{
        if(received!==id)return;
        clearTimeout(timer);liveReply=null;resolve(result);
      };
      window.webContents.send("studio:liveRequest",{request,id,generation,expires:Date.now()+8000});
    }));
    return {sessionFile:join(folder,"live-session.json"),generation};
  });
  window.once("closed",()=>{studyJob?.abort();void stopLive?.();});
  window.webContents.setWindowOpenHandler(() => ({action: "deny"}));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("will-frame-navigate", event => event.preventDefault());
  window.webContents.session.on("will-download", event => event.preventDefault());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  sceneView = createScene3DView(window, () => {
    const target = scenePath;
    sceneFile("Saving…");
    enqueue(async () => {
      if (target !== scenePath) return;
      try { await saveSceneEdit(); }
      catch (error) {
        sceneFile("Edit not saved");
        window.webContents.send("studio:scene3d-alert", {message:error.message, fix:"Save a scene copy to a writable folder."});
      }
    });
  }, () => {
    stopSceneWatch();
    notifyScene(false);
    window.webContents.send("studio:scene3d-alert", {message:"The 3D view closed unexpectedly.",fix:"Reopen the last saved scene from File → Recent."});
  });
  window.on("resize", () => {
    if (!scenePath || window.webContents.isLoadingMainFrame()) return;
    window.webContents.send("studio:scene3d-visibility", true);
  });
  for (const [name, callback] of Object.entries(actions)) request(name, callback);
  let printWindow;
  request("printPreview", async raw => {
    const diagram = validate(parseData(raw));
    const preview = await preparePaper(window, diagram);
    if (printWindow && !printWindow.isDestroyed()) printWindow.destroy();
    printWindow = preview;
    if (!background) preview.show();
    return true;
  });
  request("appearance", value => {
    if (value !== "dark" && value !== "light") throw Error("Choose dark or light workspace appearance");
    nativeTheme.themeSource = value;
    window.setBackgroundColor(value === "dark" ? "#111b28" : "#edf3f8");
    return nativeTheme.themeSource;
  });
  request("state", response);
  request("analyzeDependencies", async (selection, expected, revision) => {
    const start = current.value, path = file;
    if (expected !== current.token || revision !== start.revision)
      throw Error("The project changed. Reopen dependency analysis.");
    if (pendingDependencies) throw Error("A dependency analysis is already running.");
    const diagram = effective(start);
    const identities = (values, limit) => Array.isArray(values) && values.length <= limit &&
      values.every(id => typeof id === "string" || Number.isSafeInteger(id));
    if (!identities(selection?.edges, diagram.edges.length) ||
        !(selection.targets === null || identities(selection.targets, diagram.nodes.length)) ||
        !["source", "target"].includes(selection.prerequisite_end))
      throw Error("Choose declared connector and target identities.");
    pendingDependencies = true;
    try {
      const result = await analyzeDiagramDependencies(diagram, selection);
      await verifyReviewRevision(start, expected, path, "dependency analysis");
      return {result, preview: diagramPreview(diagram, layerView(diagram))};
    } finally { pendingDependencies = false; }
  }, false);
  request("previewDesign", async (profile, options, selection, token) => {
    if (token !== current.token) throw Error("The project changed. Reopen Visual design.");
    if (pendingDesign) throw Error("A visual design preview is already running.");
    const design = designSettings(profile, options);
    const start = current.value, expected = current.token, path = file;
    const before = effective(start), layers = layerView(before);
    if (!before.EditorParams.editable) throw Error("This diagram is read-only.");
    const preserve = designPreservation(before, layers, selection);
    pendingDesign = true;
    stagedDesign = null;
    try {
      const after = validate(await restyleDiagram(before, {design, ...preserve}));
      await verifyReviewRevision(start, expected, path, "design preview");
      assertLayerEdit(before, after);
      const proposal = updateVisual(start, after);
      const id = proposal === start ? null : randomUUID();
      if (id) stagedDesign = {id, start, expected, path, proposal};
      const [currentDiagram, proposedDiagram] = designPreviews(before, after, layers);
      return {id, before: currentDiagram, after: proposedDiagram,
        protected: preserve.nodes.length + preserve.edges.length};
    } finally { pendingDesign = false; }
  }, false);
  request("previewLayout", async (selection, alternate, token) => {
    if (token!==current.token) throw Error("The project changed. Reopen Visual design.");
    if (pendingDesign || pendingOperator) throw Error("Finish the active preview first.");
    const start=current.value, expected=current.token, path=file, before=effective(start);
    if (typeof alternate!=="boolean") throw Error("Choose whether an alternate direction may be compared.");
    const protectedSelection=designPreservation(before,null,selection);
    const selectedEdges=new Set(protectedSelection.edges.map(key));
    const preserve=[...protectedSelection.nodes,...before.edges.filter(edge=>selectedEdges.has(key(edge.id)))
      .flatMap(edge=>[edge.source,edge.target])];
    const controller=new AbortController();
    layoutController=controller;
    pendingDesign=true;
    stagedDesign=null;
    try {
      const {document:after,...report}=await reviewNativeLayout(before,reviewLayoutCandidates,{
        preserve,allowDirectionChange:alternate,signal:controller.signal,
      });
      await verifyReviewRevision(start,expected,path,"layout preview");
      controller.signal.throwIfAborted();
      const id=after ? randomUUID() : null;
      if (id) {
        assertLayerEdit(before,after);
        stagedDesign={id,start,expected,path,proposal:updateVisual(start,after)};
      }
      return {id,...report};
    } finally { pendingDesign=false; layoutController=undefined; }
  }, false);
  request("cancelLayoutPreview",()=>{ layoutController?.abort(Error("Layout preview canceled.")); },false);
  request("designReview", async (id, choice) => {
    const draft = stagedDesign;
    if (!draft || draft.id !== id) throw Error("This design preview has expired. Preview again.");
    if (choice === "cancel") {
      stagedDesign = null;
      return null;
    }
    if (choice !== "apply") throw Error("Choose Apply design or Cancel.");
    await verifyReviewRevision(draft.start, draft.expected, draft.path, "design preview");
    if (stagedDesign !== draft) throw Error("The design preview changed. Preview again.");
    await retainRevision(draft.proposal, "diagram");
    stagedDesign = null;
    return response();
  });
  request("saveComponent", async raw => {
    if (typeof raw !== "string" || raw.length > schema.limits.native_json_units) throw Error("Invalid component payload.");
    const diagram = validate(parseData(raw));
    const filename = diagram.title.replace(/[^\p{L}\p{N}. _()-]/gu, "-").replace(/^[. ]+|[. ]+$/g, "").slice(0, 90) || "component";
    const target = await dialog.showSaveDialog(window, {title:"Save reusable component", defaultPath:filename + ".diagram.json",
      filters:[{name:"Native diagram component", extensions:["json"]}]});
    if (target.canceled || !target.filePath) return false;
    await atomicFile(target.filePath, stringifyData(diagram,2));
    return true;
  });
  request("workspacePreferences", async () => workspacePreferences(
    await readFile(layoutPath(), "utf8").then(JSON.parse).catch(() => null)));
  request("saveWorkspacePreferences", async value => {
    await atomicFile(layoutPath(), JSON.stringify(workspacePreferences(value)));
  });
  request("close", async expected => {
    if (expected !== current.token) throw Error("Project changed before closing. Review the current version first.");
    if (!await confirmLeave()) return false;
    if (optimizationJob) {
      const {controller, promise} = optimizationJob;
      controller.abort();
      await promise.catch(() => {});
    }
    if (changed) await unlink(recoveryPath()).catch(error => { if (error.code !== "ENOENT") throw error; });
    closing = true;
    window.close();
    return true;
  });
  request("draftEdited", (id, edited) => {
    if (typeof edited !== "boolean") throw Error("Invalid image draft state.");
    if (stagedReconstruction?.id === id) stagedReconstruction.edited = edited;
  });
  request("confirmDraftDiscard", (id, action) => {
    if (!["reference", "discard", "replace", "reset"].includes(action)) throw Error("Unknown image draft action.");
    return stagedReconstruction?.id === id && confirmDraftDiscard(action);
  });
  request("releaseDraft", id => {
    if (stagedReconstruction?.id === id) stagedReconstruction = undefined;
  });
  request("references", async expected => {
    if (expected !== current.token) throw Error("Project changed before import");
    const result = await dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [{name: "Reference images and documents", extensions:
        ["png", "jpg", "jpeg", "webp", "md", "txt", "r", "py", "sql", "json", "yaml", "yml", "dot", "mmd"]}],
    });
    if (result.canceled) return;
    return (await importReferenceFiles(result.filePaths)).length;
  });
  async function importReferenceFiles(paths) {
    const imported = await readReferenceFiles(paths, current.value.references);
    await updateReferences([...current.value.references, ...imported]);
    return imported.map(({id,name})=>({id,name}));
  }
  async function updateReferences(references) {
    const stage = stagedReconstruction;
    const stagedReference = stage?.snapshot.references.find(item => item.id === stage.referenceId);
    const retainDraft = stagedReference && references.includes(stagedReference) && reconstructionIsCurrent(stage);
    await retainEdit(check({...current.value, references}));
    // A different reference file does not change this draft's recorded input.
    if (retainDraft && stage === stagedReconstruction) stage.snapshot = current.value;
    emit();
  }
  request("dropReferences", async (expected, paths) => {
    if (expected !== current.token) throw Error("Project changed before importing the dropped image.");
    if (!Array.isArray(paths) || !paths.length || paths.length > 20 || paths.some(path =>
        typeof path !== "string" || path.length > 32767 || !isAbsolute(path) || !/\.(?:png|jpe?g|webp)$/i.test(path)))
      throw Error("Drop up to 20 PNG, JPEG or WebP files.");
    return importReferenceFiles(paths);
  });
  request("pasteReference", async (expected, preferText = false) => {
    if (expected !== current.token) throw Error("Project changed before pasting the reference");
    if (typeof preferText !== "boolean") throw Error("Invalid clipboard reference preference");
    const reference = await readClipboardReference(clipboard, preferText);
    if (expected !== current.token) throw Error("Project changed while reading the clipboard");
    if (!reference) return null;
    await updateReferences([...current.value.references, reference]);
    return {id: reference.id, name: reference.name};
  });
  request("handoff", async (expected, mode) => {
    if (expected !== current.token) throw Error("Project changed before preparing the handoff");
    const selected = await dialog.showOpenDialog(window, {
      title: "Choose where to create the reconstruction handoff", properties: ["openDirectory"],
    });
    if (selected.canceled) return null;
    const folder = join(selected.filePaths[0], "diagramengine-handoff-" + new Date().toISOString().replace(/[:.]/g, "-"));
    if (expected !== current.token) throw Error("Project changed while choosing the handoff folder");
    return writeHandoff(current.value, folder, mode);
  });
  request("reconstructionModels", reconstructionModels, false);
  const inferAssistant=(payload,options)=>!process.env.AWGENAI_LOCAL_BASE_URL&&(payload.provider??"ollama")==="ollama"
    ?localInference(payload,options):requestAWInference(payload,options);
  request("agentProviders", async () => {
    if(!process.env.AWGENAI_LM_STUDIO_BASE_URL)return [{id:"ollama",label:"Ollama",available:true}];
    const result = await requestAWInference({operation:"providers"});
    if (!result?.ok || !Array.isArray(result.providers)) throw Error("Installed provider discovery is unavailable.");
    const labels = {ollama:"Ollama",lm_studio:"LM Studio"};
    return result.providers.filter(entry=>Object.hasOwn(labels,entry?.id) && entry.local===true)
      .map(entry=>({id:entry.id,label:labels[entry.id],available:entry.available===true}));
  }, false);
  request("agentModels", async provider => {
    if (!["ollama","lm_studio"].includes(provider)) throw Error("Choose a configured local provider.");
    const result = await inferAssistant({operation:"models",provider});
    if (!result?.ok || result.local!==true || result.provider!==provider || !Array.isArray(result.models))
      throw Error("The selected local provider is unavailable.");
    return result.models.filter(entry=>typeof entry?.id==="string" && entry.id.length<=120)
      .slice(0,250).map(({id,vision})=>({id,vision:vision===true}));
  }, false);
  request("runAgent", async (expected, payload) => {
    if (expected !== current.token) throw Error("The project changed before starting the agent.");
    if (pendingReconstruction || pendingOperator || pendingDesign) throw Error("Finish the active Studio operation first.");
    if (!payload || typeof payload!=="object" || Array.isArray(payload))
      throw Error("Provide an agent task and edit scope.");
    const {request:instruction,provider,model,criticModel=null,selection,whole,vision,refineOnly,sourceRevision=null} = payload;
    const snapshot = current.value, controller = new AbortController();
    const prepared=sourceRevision===null ? null : stagedBuild;
    if (sourceRevision!==null && (!prepared || prepared.id!==sourceRevision || prepared.kind!=="manifest" ||
        !prepared.result.proposal || !whole || !refineOnly))
      throw Error("Choose the prepared manifest update in Whole diagram layout review.");
    stagedAgent = undefined;
    pendingOperator = true;
    operatorController = agentWorking = controller;
    try {
      if (prepared) await verifyReviewRevision(prepared.start,prepared.expected,prepared.path,"manifest agent review");
      const verifyVision=async (id,{signal})=>{
        const available=await inferAssistant({operation:"models",provider},{signal});
        if (!available.ok || available.provider!==provider || available.local!==true ||
            !available.models?.some(entry=>entry.id===id && entry.vision===true))
          throw Error("Choose a verified local vision model to inspect rendered images.");
      };
      const publishProgress=progress=>{
        if (current.value!==snapshot || current.token!==expected || window.isDestroyed()) controller.abort("stale_revision");
        else window.webContents.send("studio:agent-progress",progress);
      };
      const result = await runStudioAgent({document:effective(snapshot),request:instruction,provider,model,criticModel,selection,
        whole,vision,refineOnly,preparedDocument:prepared ? effective(prepared.result.proposal) : null,
        infer:inferAssistant,capture:inspectAgentRender,verifyVision,compilePrepared:compilePreparedAuthoring,
        reviewLayout:(value,options)=>reviewNativeLayout(value,reviewLayoutCandidates,options),signal:controller.signal,
        onProgress:publishProgress,onDraft:({image})=>publishProgress({phase:"draft",image})});
      if (current.value!==snapshot || current.token!==expected) throw Error("The project changed during the run.");
      const id = randomUUID();
      stagedAgent = {id,snapshot,expected,document:result.document,changed:result.changed,publication:result.publication,
        source:prepared};
      return {id,changed:result.changed,before:result.before,after:result.after,receipt:result.receipt,
        changedRecords:result.changes.length,motionChanged:result.motionChanged,publicationReady:Boolean(result.publication)};
    } catch (error) {
      if (controller.signal.reason==="stale_revision") throw Error("The project changed during the run. Your current edits remain open.");
      if (controller.signal.aborted) throw Error("Agent run canceled.");
      if (error.sourceReview && current.value===snapshot && current.token===expected)
        return {sourceReview:error.sourceReview};
      throw error;
    } finally {
      operatorController = agentWorking = undefined;
      pendingOperator = false;
    }
  }, false);
  request("inspectAgent", (id, expected) => {
    if (expected !== current.token) throw Error("The preview changed or is stale. Start a new run.");
    const {document} = requireChangedAgentDraft(id);
    return stringifyData({...document, EditorParams: {...document.EditorParams, editable: false}});
  });
  request("applyAgent", async id => {
    const draft = requireChangedAgentDraft(id);
    if (draft.source)
      await verifyReviewRevision(draft.source.start,draft.source.expected,draft.source.path,"manifest agent apply");
    const document = validate(draft.document);
    assertLayerEdit(effective(current.value),document);
    const next = updateVisual(draft.source?.result.proposal??current.value,document);
    await retainRevision(next,draft.source?"build":"diagram");
    if (draft.source) stagedBuild=undefined;
    if (draft.publication) stagedAgent={...draft,snapshot:current.value,changed:false};
    else stagedAgent=undefined;
    emit();
    return true;
  });
  request("exportAgent", async id => {
    const draft=stagedAgent;
    if (!draft?.publication || draft.id!==id || draft.snapshot!==current.value || draft.expected!==current.token)
      throw Error("Prepare a publication for the current revision first.");
    const selected=await dialog.showSaveDialog(window,{title:"Export prepared slides",defaultPath:"diagram-publication.pptx",
      filters:[{name:"Editable PowerPoint",extensions:["pptx"]}]});
    if (selected.canceled || !selected.filePath) return false;
    await exportAgentPublication(draft.publication,selected.filePath);
    return true;
  });
  request("parseOperatorActions", value => {
    if (typeof value !== "string" || value.length > 65536) throw Error("Use at most 65,536 JSON text code units.");
    const payload = parseData(value);
    if (!payload || typeof payload !== "object") throw Error("Paste a JSON action or array of actions.");
    return Array.isArray(payload) ? payload : [payload];
  }, false);
  request("operatorPropose", async payload => {
    if (pendingOperator || pendingReconstruction) throw Error("A local interpretation is already running.");
    pendingOperator = true;
    const controller = new AbortController();
    operatorController = controller;
    try {
      if ((payload?.provider ?? "ollama")==="ollama" &&
          payload?.profile === "advanced")
        return await operatorProposal(payload, controller.signal);
      const infer=payload.provider==="cloud"?cloudProposal(payload.cloud,async(url,model,prompt)=>{
        const answer=await dialog.showMessageBox(window,{type:"warning",buttons:["Cancel","Send one request"],
          defaultId:0,cancelId:0,message:"Send a paid text request to "+url+"?",
          detail:"Model: "+model+"\nYour request, selected records and edit instructions will leave this device. Provider charges may apply. No images.\n\n"+prompt});
        return answer.response===1;
      }):inferAssistant;
      return await requestDiagramProposal(infer, payload, {signal:controller.signal});
    } finally {
      operatorController = undefined;
      pendingOperator = false;
    }
  }, false);
  request("operatorCancel", () => {
    if (!operatorController) return false;
    operatorController.abort();
    return true;
  }, false);
  request("operatorCheckIntent", async payload=>{
    const report=await operatorCheckIntent(payload);
    if(report.status!=="unavailable"||report.diagnostics?.[0]?.code!=="owner_unavailable")return report;
    return inspectNativeGoals(payload);
  }, false);
  request("operatorSelectStrategy", operatorSelectStrategy, false);
  request("reconstructionFrame", async (expected, referenceId) => {
    if (expected !== current.token) throw Error("The project changed before checking the frame.");
    if (pendingReconstruction || pendingOperator) throw Error("A local interpretation is already running.");
    const snapshot = current.value;
    const reference = snapshot.references.find(ref => ref.id === referenceId && ref.type.startsWith("image/"));
    if (!reference) throw Error("Select a PNG, JPEG or WebP reference in Compare.");
    pendingReconstruction = true;
    stagedFrame = undefined;
    try {
      const report = await reconstructionPreview({provider:"frame",reference});
      if (current.value !== snapshot || current.token !== expected)
        throw Error("The project changed while checking the frame.");
      const id = randomUUID();
      stagedFrame = {id,expected,snapshot,referenceId,report};
      return {id,report};
    } finally { pendingReconstruction = false; }
  }, false);
  request("optimizeReconstruction", async (expected, referenceId, id, normalizeLighting = false, ai = null) => {
    if (expected !== current.token) throw Error("The project changed before conversion.");
    if (pendingReconstruction || pendingOperator) throw Error("A local interpretation is already running.");
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || typeof normalizeLighting !== "boolean")
      throw Error("Invalid image conversion request.");
    if (ai !== null && (!ai || typeof ai !== "object" || Object.keys(ai).length !== 2 ||
        typeof ai.model !== "string" || !/^[a-zA-Z0-9_./:-]{1,160}$/.test(ai.model) || typeof ai.critique !== "boolean"))
      throw Error("Choose an installed local vision model.");
    const snapshot = current.value;
    const reference = snapshot.references.find(ref => ref.id === referenceId && ref.type.startsWith("image/"));
    if (!reference) throw Error("Select a PNG, JPEG or WebP reference in Compare.");
    const controller = new AbortController();
    pendingReconstruction = true;
    const promise = optimizeReference({reference, normalizeLighting, ai, signal:controller.signal,
      onProgress:({phase, message, faithful}) => {
        if (window.isDestroyed() || !currentReconstruction(snapshot, expected)) {
          controller.abort();
          return;
        }
        if (typeof phase !== "string" || typeof message !== "string")
          throw Error("Invalid native conversion progress.");
        const draft = faithful ? validate(faithful.diagram) : null;
        window.webContents.send("studio:reconstruction-progress", {id, phase, message:message.slice(0, 500),
          faithful:draft ? stringifyData(draft) : null, rasterConnections:draft?.edges.length});
      }});
    optimizationJob = {id, controller, promise};
    try {
      const result = await promise;
      if (!currentReconstruction(snapshot, expected))
        throw Error("The project changed during image conversion.");
      if (!result) return null;
      const stage = reconstructionStage({id, expected, snapshot:current.value, result, reference, direct:true, guide:true});
      return {...stage, stopped:controller.signal.aborted,
        interrupted:result.interrupted === true};
    } finally {
      optimizationJob = undefined;
      pendingReconstruction = false;
    }
  }, false);
  request("stopReconstruction", async id => {
    if (optimizationJob?.id !== id) return false;
    optimizationJob.controller.abort();
    return true;
  }, false);
  request("reconstructionPreview", async (expected, referenceId, provider, confirmed, checkReference = false,
                                           normalizeLighting = false) => {
    if (expected !== current.token) throw Error("The project changed before reconstruction.");
    if (pendingReconstruction || pendingOperator) throw Error("A local interpretation is already running.");
    if (!["raster", "proposal"].includes(provider))
      throw Error("Choose the offline reader or import a structured proposal.");
    if (typeof checkReference !== "boolean" || (checkReference && provider !== "proposal"))
      throw Error("Check against reference is available for imported proposals.");
    if (typeof normalizeLighting !== "boolean" || (normalizeLighting && provider !== "raster"))
      throw Error("Photo lighting normalization requires the offline reader.");
    const snapshot = current.value;
    const reference = snapshot.references.find(ref => ref.id === referenceId && ref.type.startsWith("image/"));
    if (!reference) throw Error("Select a PNG, JPEG or WebP reference in Compare.");
    const framed = confirmed !== null && confirmed !== undefined;
    const frame = framed ? stagedFrame : undefined;
    if (framed && (provider !== "raster" || !frame || frame.id !== confirmed.id || frame.referenceId !== referenceId ||
        frame.expected !== expected || frame.snapshot !== snapshot))
      throw Error("The board frame is stale. Check the selected image again.");
    const frameSize = confirmed?.size;
    if (frame && (!Array.isArray(frameSize) || frameSize.length !== 2 ||
        [...frameSize].some(n=>!Number.isSafeInteger(n)||n<40||n>4000) || frameSize[0]*frameSize[1]>4_000_000))
      throw Error("Use 40 to 4,000 pixels per side and at most four million pixels in total.");
    const corners = confirmed?.corners;
    if (frame && corners === undefined && frame.report.status !== "proposed")
      throw Error("Enter all four source-pixel corners for this image.");
    if (frame && corners !== undefined) {
      const limits = [frame.report.reference.width, frame.report.reference.height];
      if (!Array.isArray(corners) || corners.length !== 4 || [...corners].some(point =>
        !Array.isArray(point) || point.length !== 2 || [...point].some((n, axis) =>
          !Number.isFinite(n) || n < 0 || n > limits[axis])))
        throw Error("Use four source-pixel corners within the selected image.");
    }
    pendingReconstruction = true;
    try {
      let proposal;
      if (provider === "proposal") {
        const choice = await dialog.showOpenDialog(window, {title: "Choose a structured reconstruction proposal",
          properties: ["openFile"], filters: [{name: "Reconstruction proposal", extensions: ["json"]}]});
        if (choice.canceled) return null;
        proposal = choice.filePaths[0];
      }
      if (current.value !== snapshot || current.token !== expected) throw Error("The project changed before reconstruction.");
      const result = await reconstructionPreview({provider, reference, proposal,
        frame:corners === undefined ? frame?.report : undefined, frameSize, checkReference, normalizeLighting,
        rectification:corners === undefined ? undefined : {corners, width:frameSize[0], height:frameSize[1]}});
      if (current.value !== snapshot || current.token !== expected)
        throw Error("The project changed while reconstructing. Generate a fresh preview.");
      if (stagedReconstruction?.edited && !await confirmDraftDiscard("replace")) return null;
      if (current.value !== snapshot || current.token !== expected)
        throw Error("The project changed while reconstructing. Generate a fresh preview.");
      return {...reconstructionStage({id:randomUUID(), expected, snapshot, result, reference, direct:false,
        guide:provider === "raster" && !framed, checkReference}),
        rasterConnections:provider === "raster" ? result.faithful.diagram.edges.length : null};
    } finally {
      pendingReconstruction = false;
    }
  }, false);
  request("reconstructionRouteEvidence", (id, routeId) => {
    const stage = stagedReconstruction;
    if (!stage || stage.id !== id || pendingReconstruction || !reconstructionIsCurrent(stage))
      throw Error("The reconstruction preview is stale. Generate a fresh preview.");
    const witness = stage.routeWitnesses.get(routeId);
    if (!witness) throw Error("This measured route is unavailable.");
    return witness;
  });
  request("applyReconstruction", async (id, mode, edited = null) => {
    if (pendingReconstruction) throw Error("Wait for the conversion or stop it before applying the draft.");
    const stage = stagedReconstruction;
    function requireCurrent() {
      if (!stage || stagedReconstruction !== stage || stage.id !== id || !reconstructionIsCurrent(stage))
        throw Error("The reconstruction preview is stale. Generate a fresh preview.");
    }
    requireCurrent();
    const variant = ["faithful", "redesign"].includes(mode) && stage.variants[mode];
    if (!variant) throw Error("This reconstruction version is unavailable.");
    let {base, source} = variant;
    if (edited !== null) {
      if (typeof edited !== "string" || Buffer.byteLength(edited) > 32 * 1024 * 1024)
        throw Error("The edited preview exceeds the native diagram limit.");
      const draft = validate(parseData(edited));
      if (!sameReconstructionSource(draft, base, stage.direct))
        throw Error("The edited preview must keep the selected reconstruction identity and evidence.");
      // Reviewing the draft can move its camera without authoring a new viewport.
      const revised = validate({...draft, ViewportParams:base.ViewportParams});
      if (!isDeepStrictEqual(revised, base)) {
        base = revised;
        source = code(base, "python");
      }
    }
    const replacement = replaceDiagram({...current.value, operations: []}, base, source, "python");
    if (!stage.direct) {
      const confirmation = await dialog.showMessageBox(window, {type: "question", cancelId: 0, defaultId: 0,
        buttons: ["Cancel", "Apply reconstruction"], message: "Replace the diagram with this reconstruction?",
        detail: "This replaces the diagram, source and visual overrides. References are kept. Use Undo to restore the prior project state."});
      if (confirmation.response !== 1) return false;
    }
    requireCurrent();
    await retainRevision(replacement, "build");
    stagedReconstruction = undefined;
    emit();
    return true;
  });
  request("adopt", async expected => {
    if (expected !== current.token) throw Error("Project changed before adoption");
    const snapshot = current.value;
    const diagram = await dialog.showOpenDialog(window, {title: "Choose the reconstructed native diagram",
      properties: ["openFile"], filters: [{name: "Native diagram", extensions: ["json"]}]});
    if (diagram.canceled) return false;
    const path = diagram.filePaths[0];
    const {replacement, hasVisualEdits, replay, replayIssue} = await previewAdoption(snapshot, path);
    const buttons = ["Cancel", "Adopt diagram"];
    const replayId = replay ? buttons.push("Adopt and replay edits") - 1 : -1;
    const attachmentsId = buttons.push("Choose source or receipt…") - 1;
    const editDetail = hasVisualEdits && !replay
      ? replayIssue ? `Replay is unavailable. ${replayIssue}` : "This result has a different diagram identity."
      : "";
    let source, receipt;
    while (true) {
      const {response} = await dialog.showMessageBox(window, {
        type: "question", buttons, cancelId: 0, defaultId: 1,
        message: `Adopt ${basename(path)}?`,
        detail: [
          "Adopt diagram replaces the diagram, source and canvas edits. References and context stay. Use Undo to restore the previous diagram and source.",
          editDetail, source && `Attach source file ${source.name}.`, receipt && `Verified handoff receipt ${receipt}.`,
        ].filter(Boolean).join("\n\n"),
      });
      if (response !== attachmentsId) {
        if (response !== 1 && !(replay && response === replayId)) return false;
        if (expected !== current.token || snapshot !== current.value) throw Error("Project changed during adoption");
        const next = response === 1 ? replacement : replay;
        await retainRevision(source ? {...next, source: source.text, language: source.language} : next, "build");
        emit();
        return true;
      }
      const selected = await dialog.showOpenDialog(window, {
        title: "Choose optional R or Python source and original handoff receipt",
        defaultPath: dirname(path), properties: ["openFile", "multiSelections"],
        filters: [{name: "Source or request.json", extensions: ["r", "py", "json"]}],
      });
      if (selected.canceled) continue;
      const receipts = selected.filePaths.filter(item => extname(item).toLowerCase() === ".json");
      const sources = selected.filePaths.filter(item => /[.](r|py)$/i.test(item));
      if (receipts.length > 1 || sources.length > 1 || receipts.length + sources.length !== selected.filePaths.length)
        throw Error("Choose up to one R or Python source file and one original handoff receipt.");
      if (receipts.length) {
        await verifyHandoff(snapshot, receipts[0]);
        receipt = basename(receipts[0]);
      }
      if (sources.length) {
        const file = sources[0];
        source = {name: basename(file), text: await readText(file, 1000000), language: /[.]r$/i.test(file) ? "r" : "python"};
      }
    }
  });
  request("projectHistory", async (direction, expected) => {
    if (expected !== current.token) throw Error("The project changed before applying history.");
    const undo = direction === "undo";
    const entry = undo ? historyEntries[historyCursor - 1] : direction === "redo" ? historyEntries[historyCursor] : null;
    if (!entry) throw Error("No project edit is available in that direction.");
    const cursor = historyCursor + (undo ? -1 : 1);
    await retainEdit(applyRevision(current.value, undo ? entry.next : entry.previous, undo ? entry.previous : entry.next),
      historyEntries, cursor);
    historyCursor = cursor;
    return response();
  });
  request("referenceContext", async (context, expected) => {
    if (expected !== current.token) throw Error("Project changed before the context edit");
    if (typeof context !== "string" || context.length > 100000) throw Error("Invalid reconstruction context");
    return retainEdit(context === current.value.context ? current.value : {...current.value, context});
  });
  request("removeReference", async (id, expected) => {
    if (expected !== current.token) throw Error("Project changed before removing the reference");
    const stage = stagedReconstruction;
    const removesDraftReference = stage?.referenceId === id;
    if (removesDraftReference && stage.edited && !await confirmDraftDiscard("remove")) return false;
    await updateReferences(current.value.references.filter(ref => ref.id !== id));
    if (removesDraftReference && stagedReconstruction === stage) stagedReconstruction = undefined;
    return true;
  });
  request("recent", recent);
  request("openRecent", async path => {
    if (!(await recent()).includes(path)) throw Error("Project is outside the recent list");
    return openPath(path);
  });
  request("showSceneFile", () => {
    if (scenePath) shell.showItemInFolder(scenePath);
  });
  request("copyScene", async () => {
    const source = scenePath;
    if (!source || extname(source).toLowerCase() !== ".json") throw Error("Open an editable scene first.");
    const answer = await dialog.showSaveDialog(window, {
      title:"Save a copy of the 3D scene", defaultPath:"Scene copy.scene3d.json",
      filters:[{name:"Editable 3D scene",extensions:["json"]}],
    });
    if (answer.canceled || !answer.filePath) return false;
    const target = answer.filePath;
    if (!/\.json$/i.test(target) || resolve(target).toLowerCase() === resolve(source).toLowerCase())
      throw Error("Choose a different file ending in .scene3d.json.");
    const spec = await sceneView.readSpec();
    const result = await sceneView.validate(spec);
    if (!result.ok) throw sceneFinding(result);
    await atomicFile(target, canonicalSpecJSON(spec));
    return basename(target);
  });
  request("sampleScene", async () => {
    const folder = join(app.getPath("userData"), "Examples");
    await mkdir(folder, {recursive:true});
    const target = join(folder, "V8-" + randomUUID() + ".scene3d.json");
    await writeFile(target, await readFile(join(directory,"v8.scene3d.json")), {flag:"wx"});
    return openPath(target);
  });
  request("openScene3D", async () => {
    const answer = await dialog.showOpenDialog(window, {
      title: "Open a 3D scene", properties: ["openFile"],
      filters: [{name: "3D scenes", extensions: ["json", "html"]}],
    });
    if (answer.canceled || !answer.filePaths[0]) return false;
    return openPath(answer.filePaths[0]);
  });
  request("closeScene3D", () => {
    stopSceneWatch();
    sceneView.close();
    notifyScene(false);
    return true;
  });
  request("scene3dBounds", bounds => sceneView.setBounds(bounds), false);
  request("importSource", async expected => {
    if (expected !== current.token) throw Error("Project changed before importing source.");
    const result = await dialog.showOpenDialog(window, {
      title: "Choose R or Python source", properties: ["openFile"],
      filters: [{name: "R or Python source", extensions: ["r", "py"]}],
    });
    if (result.canceled) return false;
    const path = result.filePaths[0], extension = extname(path).toLowerCase();
    if (![".r", ".py"].includes(extension)) throw Error("Choose an .R or .py file.");
    const source = await readText(path, 1000000);
    const language = extension === ".r" ? "r" : "python";
    const next = updateSource(current.value, language, source);
    if (next === current.value) return false;
    if (current.value.source) {
      const answer = await dialog.showMessageBox(window, {
        type: "question", buttons: ["Cancel", "Replace source"], cancelId: 0, defaultId: 0,
        message: "Replace the current source?",
        detail: "The diagram and its visual edits stay in place. Import opens the file for editing. Build diagram runs it separately.",
      });
      if (answer.response !== 1) return false;
    }
    await retainRevision(next, "source");
    emit();
    return true;
  });
  request("source", async (language, source, expected) => {
    if (expected !== current.token) throw Error("Project changed before the source edit was applied.");
    return retainRevision(updateSource(current.value, language, source), "source");
  });
  request("openDiagram", async (raw, expected) => {
    if (expected !== current.token) throw Error("Project changed before opening the diagram.");
    try {
      if (typeof raw !== "string" || raw.length > 64 * 1024 * 1024) throw Error("Invalid native diagram.");
      if (await openNativeDiagram(parseData(raw))) return true;
      emit();
      return false;
    } catch (error) {
      emit();
      throw error;
    }
  });
  request("viewport", async (viewport, expected, starterRevision) => {
    if (expected !== current.token) throw Error("Project changed before the view was applied.");
    if (starterRevision) {
      if (!file && !changed && current.value.revision === starterRevision) {
        const proposed = updateViewport(current.value, viewport);
        current.value = {...current.value, base: {...current.value.base,
          ViewportParams: effective(proposed).ViewportParams}};
      }
      return false;
    }
    return retainEdit(updateViewport(current.value, viewport));
  });
  request("visual", async (raw, expected) => {
    if (expected !== current.token) throw Error("Project changed before the visual edit was applied.");
    if (typeof raw !== "string" || raw.length > 64 * 1024 * 1024) throw Error("Invalid visual document");
    return retainRevision(updateVisual(current.value, parseData(raw)), "diagram");
  });
  request("build", async (preview = false) => {
    if (typeof preview !== "boolean") throw Error("Invalid build request.");
    stagedBuild = null;
    const start = current.value, expected = current.token, path = file;
    requireBuildSource(start);
    const cwd = file ? dirname(file) : app.getPath("documents");
    const digest = createHash("sha256").update(cwd + "\n" + start.language + "\n" + start.source).digest("hex");
    if (!trusted.has(digest)) {
      const result = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Run source"], cancelId: 0, defaultId: 0,
        message: "Run this project's code?", detail: "R and Python source run with your operating-system permissions. Run only code you trust.",
      });
      if (result.response !== 1) return;
      trusted.add(digest);
    }
    const base = await buildSource(start, cwd);
    await verifyReviewRevision(start, expected, path, "build");
    const result = reviewBuild(start, base, [], null, preview);
    if (preview || result.conflict) {
      stagedBuild = {id: randomUUID(), start, expected, path, base, result, decisions: [], viewport: null};
      return buildReviewResponse(stagedBuild);
    }
    await retainRevision(result.proposal, "build");
    return response();
  });
  request("refreshManifest", async () => {
    const start = current.value, expected = current.token, path = file;
    const identity = !start.source.trim() && technicalSourceIdentity(start.base);
    if (!identity) throw Error("Open a supported manifest before reviewing a refresh.");
    const choice = await dialog.showOpenDialog(window, {
      title: "Choose the updated manifest for " + identity.name, properties: ["openFile"],
      filters: manifestFilters,
    });
    if (choice.canceled) return false;
    if (await matchesTechnicalSource(choice.filePaths[0], identity)) {
      await verifyReviewRevision(start, expected, path, "manifest refresh");
      return "unchanged";
    }
    projectProgress("Reading the new manifest and comparing it with your edits ...");
    const {diagram} = await readTechnicalSource(choice.filePaths[0],
      {previous: ["kubernetes", "github-actions"].includes(identity.kind) ? start.base : null});
    const incoming = technicalSourceIdentity(diagram);
    if (incoming?.kind !== identity.kind || incoming.name !== identity.name)
      throw Error("The selected manifest describes a different project. Choose an updated file for " + identity.name + ".");
    await verifyReviewRevision(start, expected, path, "manifest refresh");
    if ((identity.sha256 && identity.sha256 === incoming.sha256) || isDeepStrictEqual(diagram, start.base))
      return "unchanged";
    const result = reviewBuild(start, diagram);
    stagedBuild = {id: randomUUID(), start, expected, path, base: diagram, result, decisions: [], viewport: null,
      kind: "manifest"};
    return buildReviewResponse(stagedBuild);
  });
  request("buildReview", async (id, choice) => {
    const draft = stagedBuild;
    if (!draft || draft.id !== id) throw Error("This build review has expired. Start a new review.");
    if (choice === "cancel") {
      stagedBuild = null;
      return null;
    }
    await verifyReviewRevision(draft.start, draft.expected, draft.path, "build");
    if (choice === "apply") {
      if (!draft.result.proposal) throw Error("Resolve the source conflict before applying.");
      await retainRevision(draft.result.proposal, "build");
      stagedBuild = null;
      return response();
    }
    const options = chooseBuildConflict(draft.result.conflict, choice, draft.decisions, draft.viewport);
    const result = reviewBuild(draft.start, draft.base, options.decisions, options.viewport);
    stagedBuild = {...draft, ...options, result, id: randomUUID()};
    return buildReviewResponse(stagedBuild);
  });
  request("removeOverride", async index => {
    if (!Number.isInteger(index) || index < 0 || index >= current.value.operations.length) throw Error("Unknown override");
    const operations = current.value.operations.filter((_operation, i) => i !== index);
    await retainRevision(check({...current.value, operations}), "diagram");
    emit();
  });
  request("clearOverrides", async () => {
    if (!current.value.operations.length) return;
    await retainRevision({...current.value, operations: []}, "diagram");
    emit();
  });
  menus();
  window.on("close", event => {
    if (closing || !ready || window.webContents.isCrashed()) return;
    event.preventDefault();
    window.webContents.send("studio:command", "close");
  });
  let recovery;
  let recoveryProblem;
  try {
    recovery = await loadRecovery(recoveryPath());
  } catch (error) {
    if (error.code !== "ENOENT") {
      const preserved = join(app.getPath("userData"), "recovery-invalid-" + randomUUID() + ".json");
      await rename(recoveryPath(), preserved);
      recoveryProblem = "Studio preserved the unreadable recovery file at " + preserved;
    }
  }
  const candidate = process.argv.find(arg => arg.startsWith("--studio-project="))?.slice(17);
  const openStartupProject = async () => {
    if (!candidate) return;
    const path = resolve(candidate);
    await assign(path, await load(path));
  };
  let startupProblem;
  const tryOpenStartupProject = async () => {
    try { await openStartupProject(); }
    catch (error) { startupProblem = "Could not open the requested project. " + error.message; }
  };
  if (!recovery) await tryOpenStartupProject();
  await window.loadFile(join(directory, "index.html"));
  ready = true;
  if (recoveryProblem) dialog.showErrorBox("Recovery could not be opened", recoveryProblem);
  if (recovery) {
    const answer = await dialog.showMessageBox(window, {
      type: "question", buttons: ["Quit and keep recovery", "Restore", "Discard recovery"],
      defaultId: 1, cancelId: 0, message: "Restore unsaved Studio edits?",
    });
    if (answer.response === 0) {
      closing = true;
      app.quit();
      return;
    }
    if (answer.response === 1) {
      const target = await recoveryTarget(recovery);
      await assign(target?.file ?? null, {value: recovery.project, token: target?.token ?? null}, {restore: true});
      if (!target && recovery.file) window.webContents.send("studio:conflict",
          "Recovered a separate copy. The original changed or could not be reopened. Use Save As to keep both versions.");
    } else {
      await checkpoint();
      await tryOpenStartupProject();
    }
  }
  if (startupProblem) window.webContents.send("studio:conflict", startupProblem);
}).catch(error => { closing = true; dialog.showErrorBox("Studio could not start", error.message); app.quit(); });

app.on("window-all-closed", () => {
  operatorController?.abort();
  optimizationJob?.controller.abort();
  app.quit();
});
