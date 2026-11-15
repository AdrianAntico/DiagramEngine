import {app, BrowserWindow, dialog, ipcMain, Menu} from "electron";
import {join, basename, dirname, extname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash, randomUUID} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {watch} from "node:fs";
import {readFile, mkdir, rename, unlink} from "node:fs/promises";
import {applyRevision, projectHistory, projectSnapshot, activeBoardId, activePublication, boardPageIndex, boardPages as projectBoardPages, boardSnapshot, changeBoardPages, withBoardSnapshot, withPublication, project, load, saveWithBoardHistory, effective, exportProject, check, updateVisual, updateSource, updateViewport, recoveryTarget, loadRecovery, saveRecovery, parseData, stringifyData, atomicFile} from "./project.mjs";
import {writeHandoff, adoptResult, readText, replaceDiagram} from "./handoff.mjs";
import {exportBoardBook, exportPublicationFolder, nativePublication, readPublication, servePublication} from "./analytical.mjs";
import {alignBoardPanels, arrangeBoardPanel, authoredText, boardPanelGeometry, buildPlotPublication, buildTablePublication, buildTextPublication, exportAuthoredComponent, inspectAuthoredPlot, inspectAuthoredTable, inspectPlotData, isAuthoredComponent, layoutBoard, organizeBoard, readAuthoredSource, readPlotOptions} from "./plot-authoring.mjs";
import {readReference} from "./references.mjs";
import {patchMountedPlotTitle} from "./retained-plot.mjs";
import {patchMountedTableDisplay} from "./retained-table.mjs";
import {applyNativeComponent, duplicateNativeComponent, exportNativeComponent, inspectNativeComponent, isNativeComponent, readComponentSource} from "./native-authoring.mjs";
import {buildProject, requireBuildSource, exportPowerPoint, exportBoardPowerPoint, exportBoardBookPowerPoint, tablePanelColumns, textPanelParagraph, updateBoardPanel, runPlotAuthoring} from "./runner.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
let window, file, current, subscription, timer, ready = false, changed = false, closing = false;
let serial = Promise.resolve();
let analyticalView, analyticalServer;
function enqueue(action) {
  const next = serial.then(action);
  serial = next.catch(() => {});
  return next;
}
let plotInput;
const trusted = new Set();
const trustedBoards = new Set();
const boardIdentity = publication => publication ? JSON.stringify(publication.manifest.artifacts) : null;
const selectionResume = new WeakMap();
const boardHistory = [];
let boardCursor = 0;
const publicationBytes = board => board?.manifest.artifacts.reduce((sum, item) => sum + item.bytes, 0) ?? 0;
function resetBoardHistory() {
  boardHistory.length = 0;
  boardCursor = 0;
}
const profile = process.env.DIAGRAMENGINE_STUDIO_PROFILE;
const background = process.argv.includes("--studio-background");
if (profile) app.setPath("userData", resolve(profile));
// Recovery and recent projects belong to one desktop process per profile.
if (!app.requestSingleInstanceLock({background})) app.exit(0);
app.on("second-instance", (_event, _arguments, _directory, launch) => {
  if (background || launch?.background || !window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.focus();
});
const recoveryPath = () => join(app.getPath("userData"), "recovery.json");
const recentPath = () => join(app.getPath("userData"), "recent.json");
const recent = async () => {
  const paths = await readFile(recentPath(), "utf8").then(JSON.parse).catch(() => []);
  return Array.isArray(paths) ? paths.filter(path => typeof path === "string" && path).slice(0, 8) : [];
};
const guardedBoard = value => value.boardPages
  ? JSON.stringify([activeBoardId(value), activePublication(value)?.manifest.artifacts ?? null])
  : boardIdentity(activePublication(value));
function response() {
  const {boardPages, activeBoard, publication, ...summary} = current.value;
  return {file, token: current.token,
    project: stringifyData({...summary, publication: activePublication(current.value)?.manifest ?? null}),
    diagram: stringifyData(effective(current.value)), dirty: changed,
    boardKey: guardedBoard(current.value), boardPage: activeBoardId(current.value),
    boardPages: boardPageIndex(current.value),
    ...historyStatus()};
}
function emit() { window.webContents.send("studio:project", response()); }
async function checkpoint(value = current.value) {
  await mkdir(dirname(recoveryPath()), {recursive: true});
  if (changed || value !== current.value)
    await saveRecovery(recoveryPath(), {file: file ?? null, token: current.token, project: value});
  else await unlink(recoveryPath()).catch(error => { if (error.code !== "ENOENT") throw error; });
}
async function retainEdit(value) {
  if (value === current.value) return false;
  await checkpoint(value);
  current.value = value;
  changed = true;
  return true;
}
const boardBytes = board => board.boardPages
  ? board.boardPages.reduce((sum, page) => sum + publicationBytes(page.publication), 0)
  : publicationBytes(board.publication);
function historyStatus() {
  return {boardUndo: boardCursor > 0, boardRedo: boardCursor < boardHistory.length};
}

async function retainRevision(value, origin) {
  const previous = projectSnapshot(current.value);
  if (!await retainEdit(value)) return false;
  const next = projectSnapshot(value);
  boardHistory.splice(boardCursor);
  boardHistory.push({previous, next, origin});
  boardCursor++;
  const limit = 64 * 1024 * 1024;
  while (boardHistory.length > 1 && (boardHistory.length > 8 ||
         boardHistory.reduce((sum, entry) => sum + boardBytes(entry.previous), boardBytes(next)) > limit)) {
    boardHistory.shift();
    boardCursor--;
  }
  window.webContents.send("studio:history", historyStatus());
  return true;
}

const retainBoard = publication => retainRevision(withPublication(current.value, publication), "board");
function retainPublication(loaded) {
  const publication = activePublication(current.value);
  if (isDeepStrictEqual(boardSnapshot(loaded.value), boardSnapshot(current.value))) {
    loaded.value = withBoardSnapshot(loaded.value, boardSnapshot(current.value));
  } else {
    if (!isDeepStrictEqual(activePublication(loaded.value)?.manifest, publication?.manifest)) analyticalView?.close();
    resetBoardHistory();
  }
}
function takeBoardJournal(loaded) {
  const history = projectHistory(loaded.value);
  if (history) {
    const {boardJournal, ...value} = loaded.value;
    loaded.value = value;
  }
  return history;
}

function restoreBoardJournal(history) {
  if (!history) return;
  boardHistory.splice(0, boardHistory.length, ...history.entries);
  boardCursor = history.cursor;
}

async function assign(path, loaded, {restore = false, broadcast = true} = {}) {
  const savedHistory = takeBoardJournal(loaded);
  if (broadcast) {
    resetBoardHistory();
    analyticalView?.close();
  }
  retainPublication(loaded);
  if (broadcast) restoreBoardJournal(savedHistory);
  file = path;
  if (plotInput && loaded.value.revision !== current.value.revision) plotInput = undefined;
  current = loaded;
  changed = restore;
  subscription?.close();
  if (file) {
    const latest = [file, ...(await recent()).filter(p => p !== file)].slice(0, 8);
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
          if (changed) window.webContents.send("studio:conflict", "This project changed on disk. Your edits are preserved. Save As to keep both versions.");
          else {
            const savedHistory = takeBoardJournal(disk);
            retainPublication(disk);
            if (!savedHistory && !isDeepStrictEqual(projectSnapshot(disk.value).diagram, projectSnapshot(current.value).diagram))
              resetBoardHistory();
            restoreBoardJournal(savedHistory);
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
  if (broadcast && !window.webContents.isLoadingMainFrame()) emit();
}
async function confirmLeave() {
  if (!changed) return true;
  const answer = await dialog.showMessageBox(window, {
    type: "warning", buttons: ["Keep editing", "Save changes", "Discard unsaved changes"],
    defaultId: 1, cancelId: 0,
    message: "Save changes to this Studio project?", detail: "You can keep editing, save this project, or leave without saving.",
  });
  if (answer.response === 1) return saveProject();
  return answer.response === 2;
}
async function openPath(target) {
  const loaded = await load(target).catch(error => {
    if (error.message !== "Invalid Studio project") throw error;
    throw Error("This file could not be opened as a Studio project. For diagram JSON, choose File, then Import diagram as new project.");
  });
  const sameFile = file && resolve(target).toLowerCase() === resolve(file).toLowerCase();
  if (await confirmLeave()) await assign(target, sameFile ? await load(target) : loaded);
}
async function openProject() {
  const answer = await dialog.showOpenDialog(window, {properties: ["openFile"],
    filters: [{name: "Studio project", extensions: ["json", "destudio"]}]});
  if (!answer.canceled) await openPath(answer.filePaths[0]);
}
async function saveProject(forceDialog = false) {
  let path = file;
  if (!path || forceDialog) {
    const answer = await dialog.showSaveDialog(window, {defaultPath: "studio.json",
      filters: [{name: "Studio project", extensions: ["json", "destudio"]}]});
    if (answer.canceled) return false;
    path = answer.filePath;
  }
  const result = await saveWithBoardHistory(path, current.value, path === file ? current.token : null,
    boardHistory, boardCursor);
  await assign(path, result, {broadcast: false});
  window.webContents.send("studio:saved", {
    file, token: current.token, revision: current.value.revision, recent: await recent(),
    operations: current.value.operations,
  });
  return true;
}
async function exportDialog() {
  const answer = await dialog.showSaveDialog(window, {defaultPath: "diagram.json",
    filters: [{name: "Diagram JSON", extensions: ["json"]}, {name: "Python source", extensions: ["py"]},
      {name: "R source", extensions: ["r"]}, {name: "Mermaid", extensions: ["mmd"]},
      {name: "Graphviz", extensions: ["dot"]}, {name: "draw.io", extensions: ["drawio"]},
      {name: "Editable PowerPoint", extensions: ["pptx"]}]});
  if (!answer.canceled) {
    const ext = extname(answer.filePath).slice(1).toLowerCase();
    if (ext === "pptx") await exportPowerPoint(current.value, answer.filePath);
    else await exportProject(current.value, answer.filePath, ext === "mmd" ? "mermaid" : ext === "py" ? "python" : ext);
    return true;
  }
  return false;
}
async function openNativeDiagram(raw) {
  const base = parseData(raw);
  if (base?.format === "DiagramEngineStudio") throw Error("This file is a Studio project. Choose Open project to open it.");
  const value = replaceDiagram(project(), base);
  if (!await confirmLeave()) return false;
  await assign(null, {value: {...value, title: value.base.title}, token: null}, {restore: true});
  return true;
}
async function importDiagram() {
  const answer = await dialog.showOpenDialog(window, {
    title: "Import a diagram as a new Studio project",
    properties: ["openFile"],
    filters: [{name: "DiagramEngine diagram", extensions: ["json"]}],
  });
  if (answer.canceled) return false;
  return openNativeDiagram(await readText(answer.filePaths[0], 32 * 1024 * 1024));
}
const actions = {
  new: async () => { if (await confirmLeave()) await assign(null, {value: project(), token: null}); },
  open: openProject,
  importDiagram,
  save: () => saveProject(),
  saveAs: () => saveProject(true),
  export: exportDialog,
};
function menus() {
  const command = name => () => window.webContents.send("studio:command", name);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: "File", submenu: [
      {label: "New Project", accelerator: "Ctrl+N", click: command("new")},
      {label: "Open Project", accelerator: "Ctrl+O", click: command("open")},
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
async function commitBoardLayout(publication, next) {
  if (publication === next) return false;
  await retainBoard(next);
  analyticalServer?.replaceLayout(next);
  if (trustedBoards.has(boardIdentity(publication))) trustedBoards.add(boardIdentity(next));
  const viewer = analyticalView;
  if (viewer) {
    try {
      await synchronizeBoardLayout(viewer, next);
    } catch {
      await captureBoardSelection(viewer, publication, next);
      viewer.close();
    }
  }
  return true;
}

async function synchronizeBoardLayout(viewer, publication) {
  const {diagram: {nodes, EditorParams}, components} = parseData(nativePublication(publication).toString("utf8"));
  const patch = stringifyData([{nodes, EditorParams}, components.map(({id, node}) => [id, node])]);
  await viewer.executeJavaScript(
    `(([patch, bindings]) => {
      const root = document.querySelector('[data-de-composition]');
      const board = root.querySelector('.de-composition-board');
      const editor = root.querySelector('[data-de-mount]').diagramEngine;
      const current = editor.Save();
      const updates = [];
      if (board.dataset.placement === "anchored" && current.EditorParams.height === patch.EditorParams.height) {
        const before = new Map(current.nodes.map(node => [node.id, node.NodeParams]));
        const after = new Map(patch.nodes.map(node => [node.id, node.NodeParams]));
        const panels = new Map([...board.querySelectorAll('[data-component]')].map(panel => [panel.dataset.component, panel]));
        const area = board.getBoundingClientRect();
        const canvas = board.querySelector('.de-canvas').getBoundingClientRect();
        for (const [id, anchor] of bindings) {
          const panel = panels.get(id), old = before.get(anchor), next = after.get(anchor);
          if (!panel || !old || !next || old.parent !== null || next.parent !== null) {
            updates.length = 0;
            break;
          }
          if (["x", "y", "width", "height"].every(key => old[key] === next[key])) continue;
          const rect = panel.getBoundingClientRect();
          const zoom = rect.width / old.width;
          const left = rect.left + (next.x - old.x) * zoom, top = rect.top + (next.y - old.y) * zoom;
          const width = next.width * zoom, height = next.height * zoom;
          if (!Number.isFinite(zoom) || Math.abs(rect.height - old.height * zoom) > 1 ||
              width < 180 || height < 100 || left < canvas.left - 1 || left + width > canvas.right + 1 ||
              top < canvas.top - 1 || top + height > canvas.bottom + 1) {
            updates.length = 0;
            break;
          }
          updates.push([panel, {left: (left - area.left) + "px", top: (top - area.top) + "px",
            width: width + "px", height: height + "px"}]);
        }
      }
      editor.Update(patch);
      // Publish the committed boxes now. The reader still handles responsive
      // fallback, zoom changes, and subsequent native anchor measurement.
      for (const [panel, box] of updates) Object.assign(panel.style, box);
    })(${patch})`
  );
}

function request(name, callback) {
  ipcMain.handle("studio:" + name, async (event, ...args) => {
    if (event.senderFrame !== window.webContents.mainFrame || fileURLToPath(event.senderFrame.url) !== join(directory, "index.html")) throw Error("Untrusted Studio sender");
    return enqueue(() => callback(...args));
  });
}

app.whenReady().then(async () => {
  await mkdir(app.getPath("userData"), {recursive: true});
  current = {value: project(), token: null};
  window = new BrowserWindow({show: !background, width: 1440, height: 940, minWidth: 740, minHeight: 540,
    title: "Unified Studio", backgroundColor: "#edf3f8",
    webPreferences: {preload: join(directory, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false}});
  window.webContents.setWindowOpenHandler(() => ({action: "deny"}));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("will-frame-navigate", event => {
    if (event.isMainFrame || !analyticalServer?.ownsURL(event.url))
      event.preventDefault();
  });
  window.webContents.session.on("will-download", event => event.preventDefault());
  window.on("closed", () => analyticalView?.close());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  for (const [name, callback] of Object.entries(actions)) request(name, callback);
  request("state", () => ({...response(), openBoard: process.argv.includes("--studio-board")}));
  request("close", async expected => {
    if (expected !== current.token) throw Error("Project changed before closing. Review the current version first.");
    if (!await confirmLeave()) return false;
    if (changed) await unlink(recoveryPath()).catch(error => { if (error.code !== "ENOENT") throw error; });
    closing = true;
    window.close();
    return true;
  });
  request("references", async expected => {
    if (expected !== current.token) throw Error("Project changed before import");
    const result = await dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [{name: "Reference images and documents", extensions:
        ["png", "jpg", "jpeg", "webp", "md", "txt", "r", "py", "sql", "json", "yaml", "yml", "dot", "mmd"]}],
    });
    if (result.canceled) return;
    if (result.filePaths.length > 20 - current.value.references.length) throw Error("Use up to 20 reference files");
    const imported = [];
    for (const name of result.filePaths) imported.push(await readReference(name));
    await retainEdit(check({...current.value, references: [...current.value.references, ...imported]}));
    emit();
    return imported.length;
  });
  request("handoff", async expected => {
    if (expected !== current.token) throw Error("Project changed before preparing the handoff");
    const selected = await dialog.showOpenDialog(window, {
      title: "Choose where to create the reconstruction handoff", properties: ["openDirectory"],
    });
    if (selected.canceled) return null;
    const folder = join(selected.filePaths[0], "diagramengine-handoff-" + new Date().toISOString().replace(/[:.]/g, "-"));
    return writeHandoff(current.value, folder);
  });
  request("adopt", async expected => {
    if (expected !== current.token) throw Error("Project changed before adoption");
    const replay = current.value.operations.length > 0;
    if (replay) {
      const options = await dialog.showMessageBox(window, {
        type: "question", cancelId: 0, defaultId: 0,
        buttons: ["Cancel", "Replay visual edits"],
        message: "Keep current visual edits on the reconstruction?",
        detail: "Studio will apply compatible edits to the returned diagram. If an edit conflicts, your current project stays open.",
      });
      if (options.response !== 1) return false;
    }
    const diagram = await dialog.showOpenDialog(window, {title: "Choose the reconstructed native diagram",
      properties: ["openFile"], filters: [{name: "Native diagram", extensions: ["json"]}]});
    if (diagram.canceled) return false;
    const options = await dialog.showMessageBox(window, {type: "question", cancelId: 0, defaultId: 1,
      buttons: ["Cancel", "Adopt diagram", "Attach R or Python source"],
      message: "Replace the current diagram with the reconstruction?",
      detail: "Existing source will be replaced. Reference files and context stay with the project."});
    if (options.response === 0) return false;
    let source, language;
    if (options.response === 2) {
      const chosen = await dialog.showOpenDialog(window, {title: "Choose the reconstruction source",
        properties: ["openFile"], filters: [{name: "R or Python", extensions: ["r", "py"]}]});
      if (chosen.canceled) return false;
      source = chosen.filePaths[0];
      language = /[.]r$/i.test(source) ? "r" : "python";
      if (!/[.](r|py)$/i.test(source)) throw Error("Choose R or Python source.");
    }
    const verification = await dialog.showMessageBox(window, {
      type: "question", buttons: ["Cancel", "Check handoff receipt", "Continue without receipt"],
      defaultId: 1, cancelId: 0, message: "Check the original handoff before adopting?",
      detail: "Choose the original request.json to confirm the project has not changed since the handoff.",
    });
    if (verification.response === 0) return false;
    let receipt;
    if (verification.response === 1) {
      const chosen = await dialog.showOpenDialog(window, {
        title: "Choose the original handoff request.json", properties: ["openFile"],
        filters: [{name: "Handoff receipt", extensions: ["json"]}],
      });
      if (chosen.canceled) return false;
      receipt = chosen.filePaths[0];
    }
    await retainRevision(await adoptResult(current.value, diagram.filePaths[0], source, language, receipt, replay), "build");
    emit();
    return true;
  });
  request("importPublication", async expected => {
    if (expected !== current.token) throw Error("Project changed before importing the analytical board");
    const result = await dialog.showOpenDialog(window, {
      title: "Choose a DiagramEngine publication manifest", properties: ["openFile"],
      filters: [{name: "Publication manifest", extensions: ["json"]}],
    });
    if (result.canceled) return;
    const publication = await readPublication(result.filePaths[0]);
    const confirmation = await dialog.showMessageBox(window, {
      type: "warning", buttons: ["Cancel", "Import trusted board"], cancelId: 0, defaultId: 0,
      message: "Import this analytical publication?",
      detail: "The publication contains executable HTML from its author. Only open analytical boards you trust. Studio verifies and stores the listed files with the project.",
    });
    if (confirmation.response !== 1) return;
    await retainBoard(publication);
    analyticalView?.close();
    trustedBoards.add(boardIdentity(publication));
    emit();
  });
  request("textPanelParagraph", async (id, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || guardedBoard(current.value) !== expectedBoard)
      throw Error("The board changed before reading the paragraph.");
    if (!trustedBoards.has(boardIdentity(publication))) return null;
    return textPanelParagraph(publication, id);
  });
  request("boardPanelGeometry", (id, expected, expectedBoard) => {
    if (expected !== current.token || guardedBoard(current.value) !== expectedBoard)
      throw Error("The project or board changed before reading placement.");
    return boardPanelGeometry(activePublication(current.value), id);
  });
  request("boardPanelBounds", async (id, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before reading placement.");
    const geometry = boardPanelGeometry(publication, id);
    if (!geometry || !analyticalView) return null;
    const measurement = await analyticalView.executeJavaScript(
      `(target => {
        const board = document.querySelector(".de-composition-board");
        if (board?.dataset.placement !== "anchored") return null;
        const panels = [...board.querySelectorAll("[data-component]")];
        const panel = panels.find(el => el.dataset.component === target);
        if (!panel) return null;
        const rectangle = element => {
          const {left, top, width, height} = element.getBoundingClientRect();
          return {left, top, width, height};
        };
        return {bounds: rectangle(panel), peers: panels.filter(el => el !== panel).map(rectangle)};
      })((` + JSON.stringify(id) + "))");
    return measurement && {geometry, ...measurement};
  });
  request("placeBoardPanel", async (id, geometry, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || guardedBoard(current.value) !== expectedBoard)
      throw Error("The project or board changed before applying placement.");
    if (isDeepStrictEqual(geometry, boardPanelGeometry(publication, id))) return {unchanged: true};
    const {publication: next} = await arrangeBoardPanel(publication, id, geometry, runPlotAuthoring);
    await commitBoardLayout(publication, next);
    return {state: response()};
  });
  request("alignBoardPanels", async (action, ids, expected, expectedBoard) => {
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before arranging the selected panels.");
    const publication = activePublication(current.value);
    const {publication: next} = await alignBoardPanels(publication, action, ids, runPlotAuthoring);
    return await commitBoardLayout(publication, next) ? {state: response()} : {unchanged: true};
  });
  request("tablePanelColumns", async (id, expected) => {
    if (expected !== current.token) throw Error("Project changed before reading table columns.");
    return tablePanelColumns(activePublication(current.value), id);
  });
  request("updatePublication", async (id, title, height, ownerEdit, expected, expectedBoard) => {
    if (expected !== current.token) throw Error("Project changed before editing the board");
    const publication = activePublication(current.value);
    if (guardedBoard(current.value) !== expectedBoard)
      throw Error("The board changed before applying the edit. Reopen Edit board.");
    const panel = publication?.manifest.components.find(item => item.id === id);
    if (!panel ||
        typeof title !== "string" || title.length > 200 || !title.trim() ||
        !Number.isInteger(height) || height < 100 || height > 1600)
      throw Error("Choose a board panel, a title, and a height from 100 to 1600.");
    const valid = (value, max) => typeof value === "string" && value.trim() &&
      value.length <= max && !/[\r\n]/.test(value);
    if (ownerEdit !== null && (isNativeComponent(publication, id) ||
        (panel.kind !== "table" && isAuthoredComponent(publication, id, panel.kind))))
      throw Error("Use the component's authoring editor.");
    if (ownerEdit !== null) {
      if (!ownerEdit || typeof ownerEdit !== "object" || Array.isArray(ownerEdit))
        throw Error("Choose a supported owner edit.");
      const fields = Object.keys(ownerEdit);
      const text = panel.kind === "text" && fields.length && fields.every(field =>
        (field === "paragraph" && typeof ownerEdit.paragraph === "string" &&
          ownerEdit.paragraph.length <= 10000 && !/[\r\n]/.test(ownerEdit.paragraph)) ||
        (field === "textAlign" && ["left", "center", "right", "justify"].includes(ownerEdit.textAlign)) ||
        (field === "textSize" && Number.isInteger(ownerEdit.textSize) && ownerEdit.textSize >= 8 && ownerEdit.textSize <= 96));
      const table = panel.kind === "table" && valid(ownerEdit.column, 200) && fields.length > 1 &&
        fields.every(field => field === "column" || (field === "header" && valid(ownerEdit.header, 200)) ||
          (field === "digits" && Number.isInteger(ownerEdit.digits) && ownerEdit.digits >= 0 && ownerEdit.digits <= 12) ||
          (field === "width" && Number.isInteger(ownerEdit.width) && ownerEdit.width >= 48 && ownerEdit.width <= 1200) ||
          (field === "align" && ["left", "center", "right"].includes(ownerEdit.align)) ||
          (["percent", "scientific", "grouping"].includes(field) && typeof ownerEdit[field] === "boolean"));
      const plot = panel.kind === "plot" && fields.length && fields.every(field =>
        ["legendVisible", "titleVisible"].includes(field) ? typeof ownerEdit[field] === "boolean" :
          field === "gridTop" ? Number.isInteger(ownerEdit.gridTop) && ownerEdit.gridTop >= 0 && ownerEdit.gridTop <= 240 :
          field === "chartTheme" ? ["studio", "nocturne", "aurora", "editorial", "copper", "ink"].includes(ownerEdit[field]) :
          field === "seriesColor" ? typeof ownerEdit.seriesColor === "string" && /^#[a-f0-9]{6}$/i.test(ownerEdit.seriesColor) :
          ["chartTitle", "xAxisLabel", "yAxisLabel"].includes(field) && valid(ownerEdit[field], 200));
      if (!text && !table && !plot) throw Error("Enter supported settings for the selected panel.");
      if (!trustedBoards.has(boardIdentity(publication))) {
        const confirmation = await dialog.showMessageBox(window, {
          type: "warning", buttons: ["Cancel", "Trust board and apply"], cancelId: 0, defaultId: 0,
          message: "Open this board's native archive for editing?",
          detail: "Studio will read a native archive from the board. Edit only publications you trust.",
        });
        if (confirmation.response !== 1) return {cancelled: true};
        trustedBoards.add(boardIdentity(publication));
      }
    }
    if (ownerEdit === null && title === panel.title && height === panel.height) return {unchanged: true};
    const next = await updateBoardPanel(publication, id, {title, height}, ownerEdit);
    await retainBoard(next);
    if (selectionResume.has(publication)) selectionResume.set(next, selectionResume.get(publication));
    if (trustedBoards.has(boardIdentity(publication))) trustedBoards.add(boardIdentity(next));
    const state = response();
    const viewer = analyticalView;
    if (viewer) {
      try {
        const patch = {title, height};
        if (ownerEdit !== null) patch.source = analyticalServer.replacePanel(next, id);
        const args = JSON.stringify([id, patch]);
        await viewer.executeJavaScript(
          "document.querySelector('[data-de-composition]').diagramComposition.UpdateComponent(..." + args + ")");
        if (ownerEdit !== null) return {refreshing: true, state};
      } catch {
        await captureBoardSelection(viewer, publication, next);
        viewer.close();
        return {reopen: true, state};
      }
    }
    return {reopen: false, state};
  });
  request("exportBoardBookSlides", async () => {
    const pages = projectBoardPages(current.value);
    const answer = await dialog.showSaveDialog(window, {defaultPath: "board-book.pptx",
      filters: [{name: "Editable PowerPoint", extensions: ["pptx"]}]});
    if (answer.canceled) return false;
    await exportBoardBookPowerPoint(pages, answer.filePath);
    return true;
  });
  request("exportBoardBookHTML", async () => {
    const value = current.value;
    const answer = await dialog.showOpenDialog(window, {
      title: "Choose where to export the board pages", properties: ["openDirectory"],
    });
    if (answer.canceled) return null;
    return exportBoardBook(projectBoardPages(value), value.title, join(answer.filePaths[0], "studio-book-" + randomUUID()));
  });
  request("exportBoardHTML", async () => {
    const publication = activePublication(current.value);
    if (!publication) throw Error("Create or import an analytical board first.");
    const answer = await dialog.showOpenDialog(window, {
      title: "Choose where to export the analytical board", properties: ["openDirectory"],
    });
    if (answer.canceled) return null;
    return exportPublicationFolder(publication, join(answer.filePaths[0], "studio-board-" + randomUUID()));
  });
  request("exportPublication", async () => {
    const publication = activePublication(current.value);
    if (!publication) throw Error("Create or import an analytical board first.");
    let representations = null;
    if (!publication.manifest.components.every(panel =>
        isAuthoredComponent(publication, panel.id, panel.kind) || isNativeComponent(publication, panel.id))) {
      const answer = await dialog.showOpenDialog(window, {
        title: "Choose editable slide representations", properties: ["openFile"],
        filters: [{name: "Slide representations", extensions: ["json"]}],
      });
      if (answer.canceled) return false;
      representations = answer.filePaths[0];
    }
    const output = await dialog.showSaveDialog(window, {
      title: "Export editable analytical slides", defaultPath: "analytical.pptx",
      filters: [{name: "PowerPoint", extensions: ["pptx"]}],
    });
    if (output.canceled) return false;
    await exportBoardPowerPoint(publication, output.filePath, representations);
    return true;
  });
  request("importPlotData", async expected => {
    if (expected !== current.token) throw Error("The project changed before importing data.");
    const selected = await dialog.showOpenDialog(window, {
      title: "Choose prepared CSV data", properties: ["openFile"],
      filters: [{name: "UTF-8 CSV", extensions: ["csv"]}],
    });
    if (selected.canceled) return null;
    const {data, ...info} = await inspectPlotData(selected.filePaths[0], runPlotAuthoring);
    plotInput = {data, name: info.name, revision: current.value.revision, id: randomUUID()};
    return {...info, input: plotInput.id};
  });
  request("inspectNativeComponent", (id, expected, board) => {
    if (expected !== current.token || board !== guardedBoard(current.value))
      throw Error("The project or board changed before inspection.");
    return inspectNativeComponent(activePublication(current.value), id);
  });
  request("applyNativeComponent", async (operation, expected, board) => {
    if (expected !== current.token || board !== guardedBoard(current.value))
      throw Error("The project or board changed. Reopen the component inspector.");
    const publication = activePublication(current.value);
    let source;
    if (operation.mode === "create" || operation.mode === "rebuild") {
      const selected = await dialog.showOpenDialog(window, {
        title: "Choose component source", properties: ["openFile"],
        filters: [{name: "R or Python source", extensions: ["R", "py"]}],
      });
      if (selected.canceled) return null;
      source = await readComponentSource(selected.filePaths[0]);
      const choice = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Run this source"], defaultId: 0, cancelId: 0,
        message: "Run " + basename(selected.filePaths[0]) + "?",
        detail: "This program runs with your local permissions. Continue only if you trust its contents. Assign the native result to component.",
      });
      if (choice.response !== 1) return null;
    }
    const next = await applyNativeComponent(publication, operation, source);
    return {...await applyAuthoredComponent(next, operation.mode === "create" ? null : operation.id), inspection: next.inspection};
  });
  request("inspectAuthoredPlot", async (id, expected) => {
    if (expected !== current.token) throw Error("The project changed before inspecting the chart.");
    return inspectAuthoredPlot(activePublication(current.value), id, runPlotAuthoring);
  });
  request("buildPlot", async (recipe, prior, input, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed. Reopen the chart authoring form.");
    if (input !== null && (plotInput?.id !== input || plotInput.revision !== current.value.revision))
      throw Error("Import the prepared data again.");
    const next = await buildPlotPublication(publication, input === null ? null : plotInput, recipe, runPlotAuthoring, prior);
    return applyAuthoredComponent(next, prior);
  });
  request("inspectAuthoredTable", async (id, expected) => {
    if (expected !== current.token) throw Error("The project changed before inspecting the table.");
    return inspectAuthoredTable(activePublication(current.value), id, runPlotAuthoring);
  });
  request("buildTable", async (recipe, prior, input, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed. Reopen the table authoring form.");
    if (input !== null && (plotInput?.id !== input || plotInput.revision !== current.value.revision))
      throw Error("Import the prepared data again.");
    const next = await buildTablePublication(publication, input === null ? null : plotInput, recipe, runPlotAuthoring, prior);
    return applyAuthoredComponent(next, prior);
  });
  request("inspectAuthoredText", (id, expected) => {
    if (expected !== current.token) throw Error("The project changed before inspecting text.");
    return authoredText(activePublication(current.value), id);
  });
  request("buildText", async (recipe, prior, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed. Reopen the text authoring form.");
    const next = await buildTextPublication(publication, recipe, runPlotAuthoring, prior);
    return applyAuthoredComponent(next, prior);
  });
  async function applyAuthoredComponent(next, prior) {
    const publication = activePublication(current.value);
    await retainBoard(next.publication);
    if (!publication || trustedBoards.has(boardIdentity(publication)))
      trustedBoards.add(boardIdentity(next.publication));
    if (analyticalView && prior) {
      try {
        const kept = await patchMountedPlotTitle(analyticalView, next.id, next.titleEdit).catch(() => false);
        if (kept) {
          analyticalServer.replacePanel(next.publication, next.id, {refresh: false});
          return {id: next.id, state: response(), previewTrusted: true};
        }
        const panel = next.publication.manifest.components.find(item => item.id === next.id);
        if (next.tableDisplayEdit) {
          const source = analyticalServer.replacePanel(next.publication, next.id, {refresh: false});
          if (await patchMountedTableDisplay(analyticalView, panel, source).catch(() => false))
            return {id: next.id, state: response(), previewTrusted: true};
        }
        const args = JSON.stringify([next.id, {
          title: panel.title, source: analyticalServer.replacePanel(next.publication, next.id),
        }]);
        await analyticalView.executeJavaScript(
          "document.querySelector('[data-de-composition]').diagramComposition.UpdateComponent(..." + args + ")");
      } catch { analyticalView?.close(); }
    } else analyticalView?.close();
    return {id: next.id, state: response(), previewTrusted: trustedBoards.has(boardIdentity(next.publication))};
  }
  request("inspectPlotOptions", (id, expected) => {
    if (expected !== current.token) throw Error("The project changed before inspecting native options.");
    return readPlotOptions(activePublication(current.value), id, runPlotAuthoring);
  });
  request("readAuthoredSource", (id, language, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before reading the source.");
    return readAuthoredSource(publication, id, language);
  });
  request("exportAuthoredComponent", async (id, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before exporting the component.");
    const panel = publication?.manifest.components.find(item => item.id === id);
    const native = isNativeComponent(publication, id);
    if (!panel || (!native && !isAuthoredComponent(publication, id, panel.kind)))
      throw Error("Choose a component created in Unified Studio.");
    const selected = await dialog.showOpenDialog(window, {
      title: "Choose where to export the editable " + panel.owner + " component", properties: ["openDirectory"],
    });
    if (selected.canceled) return null;
    const folder = join(selected.filePaths[0], "studio-component-" + randomUUID());
    if (native) await exportNativeComponent(publication, id, folder);
    else await exportAuthoredComponent(publication, id, folder, panel.kind !== "plot");
    return folder;
  });
  async function captureBoardSelection(viewer, publication, next) {
    if (!viewer || !publication || !next || next.manifest.component_id !== publication.manifest.component_id)
      return;
    try {
      const key = await viewer.executeJavaScript(
        "document.querySelector('[data-de-composition]').diagramComposition.Inspect().selection");
      if (key === null || (typeof key === "string" && key.length <= 100000)) selectionResume.set(next, key);
    } catch { /* Restore the board's declared initial selection. */ }
  }
  request("organizeBoard", async (id, action, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before organizing the panels.");
    if (action === "remove") {
      const panel = publication?.manifest.components.find(item => item.id === id);
      if (!panel) throw Error("Choose an existing board component.");
      const choice = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Remove panel"], defaultId: 0, cancelId: 0,
        message: "Remove this board panel?", detail: panel.title,
      });
      if (choice.response !== 1) return {cancelled: true};
    }
    const {id: target, publication: next} = action === "duplicate" && isNativeComponent(publication, id)
      ? await duplicateNativeComponent(publication, id) : await organizeBoard(publication, id, action, runPlotAuthoring);
    const viewer = analyticalView;
    await captureBoardSelection(viewer, publication, next);
    await retainBoard(next);
    const trusted = next && trustedBoards.has(boardIdentity(publication));
    if (trusted) trustedBoards.add(boardIdentity(next));
    if (viewer && (action === "earlier" || action === "later")) {
      try {
        const order = JSON.stringify(next.manifest.components.map(panel => panel.id));
        await viewer.executeJavaScript(
          `document.querySelector('[data-de-composition]').diagramComposition.Reorder(${order})`);
        return {state: response(), target};
      } catch { /* Reopen the saved board on browsers without retained DOM moves. */ }
    }
    if (viewer) viewer.close();
    return {state: response(), target, reopen: !!viewer && !!trusted};
  });
  request("layoutBoard", async (scheme, expected, key) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || key !== guardedBoard(current.value))
      throw Error("The project or page changed.");
    const {publication: next} = await layoutBoard(publication, scheme, runPlotAuthoring);
    await commitBoardLayout(publication, next);
    return response();
  });
  request("changeBoardPage", async (action, input, expected, key) => {
    if (expected !== current.token || key !== guardedBoard(current.value))
      throw Error("The project or page changed.");
    const before = current.value;
    const next = changeBoardPages(before, action, input);
    if (next === before) return response();
    if (action === "remove" && activePublication(before)) {
      const choice = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Remove page"], defaultId: 0, cancelId: 0,
        message: "Remove this board page and its panels?",
      });
      if (choice.response !== 1) return null;
    }
    if (action === "select") await retainEdit(next);
    else await retainRevision(next, "board");
    if (activeBoardId(before) !== activeBoardId(next)) {
      await captureBoardSelection(analyticalView, activePublication(before), activePublication(before));
      analyticalView?.close();
      plotInput = undefined;
    }
    return response();
  });
  request("projectHistory", async (direction, expected, expectedBoard) => {
    const publication = activePublication(current.value);
    if (expected !== current.token || expectedBoard !== guardedBoard(current.value))
      throw Error("The project or board changed before applying history.");
    const entry = direction === "undo" ? boardHistory[boardCursor - 1]
      : direction === "redo" ? boardHistory[boardCursor] : null;
    if (!entry) throw Error("No board change is available in that direction.");
    const undo = direction === "undo";
    const value = applyRevision(current.value, undo ? entry.next : entry.previous, undo ? entry.previous : entry.next);
    const next = activePublication(value);
    const boardChanged = !isDeepStrictEqual(publication?.manifest, next?.manifest);
    const viewer = analyticalView;
    if (boardChanged) await captureBoardSelection(viewer, publication, next);
    await retainEdit(value);
    boardCursor += undo ? -1 : 1;
    if (viewer && boardChanged) {
      const comparable = publication && next && isDeepStrictEqual(publication.manifest.components, next.manifest.components);
      const owned = board => board.manifest.artifacts.filter(file =>
        file.path !== board.manifest.entry && file.path !== board.manifest.native);
      try {
        if (!comparable || !isDeepStrictEqual(owned(publication), owned(next))) viewer.close();
        else {
          analyticalServer.replaceLayout(next);
          await synchronizeBoardLayout(viewer, next);
        }
      } catch { viewer.close(); }
    }
    return {state: response(), reopen: !!viewer && next !== null && trustedBoards.has(boardIdentity(next))};
  });
  request("viewPublication", async () => {
    if (analyticalView) return analyticalServer.entry;
    const snapshot = activePublication(current.value);
    if (!snapshot) return null;
    const identity = boardIdentity(snapshot);
    if (!trustedBoards.has(identity)) {
      const confirmation = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Open trusted board"], cancelId: 0, defaultId: 0,
        message: "Open this analytical publication?",
        detail: "The board contains executable HTML from its author. Open only boards you trust.",
      });
      if (confirmation.response !== 1) return;
      trustedBoards.add(identity);
    }
    const publication = await servePublication(snapshot, {embedded: true});
    analyticalServer = publication;
    const viewer = {
      executeJavaScript(script) {
        const frames = window.webContents.mainFrame.frames.filter(frame => frame.url === publication.entry);
        if (analyticalView !== viewer || frames.length !== 1)
          throw Error("The board is no longer mounted.");
        return frames[0].executeJavaScript(script);
      },
      close() {
        if (analyticalView !== viewer) return;
        analyticalView = analyticalServer = undefined;
        publication.close();
        if (!window.isDestroyed()) window.webContents.send("studio:boardClosed", publication.entry);
      },
    };
    analyticalView = viewer;
    return publication.entry;
  });
  request("boardMounted", async entry => {
    if (!analyticalView || analyticalServer.entry !== entry) return;
    const viewer = analyticalView;
    const snapshot = activePublication(current.value);
    const authored = snapshot.manifest.components.every(panel => isNativeComponent(snapshot, panel.id) || isAuthoredComponent(snapshot, panel.id, panel.kind));
    await viewer.executeJavaScript(`(() => {
      const board = document.querySelector("[data-de-composition]");
      if (!board?.diagramComposition) throw Error("The board reader is unavailable.");
      if (board.querySelector(".studio-select-panel")) return;
      const style = document.createElement("style");
      style.textContent = \`
        [data-de-composition] { --studio-panel: #f5f8fb; --studio-ink: #192e41; --studio-border: #c9d6e1; --studio-accent: #127888; }
        .studio-board-layout-note { display:none; gap:8px; align-items:center; flex-wrap:wrap;
          color:var(--studio-ink); padding:8px 10px; font-size:.9rem; }
        [data-de-composition]:has(> .de-composition-board[data-placement=stacked]:not([data-compact])) > .studio-board-layout-note {
          display:flex; }
        .de-composition-board[data-placement=stacked] [data-de-composition-anchor] { visibility:hidden; }
        .de-composition-board[data-placement=stacked]:not([data-compact]) > .de-composition-panels {
          position:relative; z-index:5; margin-block-start:var(--studio-stacked-offset,0px); }
        [data-de-composition][data-studio-appearance=dark] { --studio-panel: #1a2b3d; --studio-ink: #e7f2fa;
          --studio-border: #3c5368; --studio-accent: #67d0d6; }
        html[data-studio-appearance=dark] { background:#131d29; }
        [data-de-composition] .de-composition-panel { border-color:var(--studio-border); }
        [data-de-composition] .studio-panel-header { display:flex; align-items:center; gap:5px;
          padding-right:7px; background:var(--studio-panel); color:var(--studio-ink); }
        .studio-panel-label { flex:1; min-width:0; position:relative; }
        [data-de-composition] .studio-panel-header h2 { color:inherit; background:transparent;
          overflow-wrap:anywhere; font-weight:650; }
        .studio-panel-title { position:absolute; inset:0; background:none; border:0; cursor:pointer; border-radius:5px; }
        .studio-panel-label:hover h2 { text-decoration:underline; text-underline-offset:.16em; }
        .studio-panel-title:focus-visible { outline:2px solid var(--studio-accent); outline-offset:-3px; }
        .studio-select-panel { flex:none; color:inherit; background:transparent; border:1px solid var(--studio-border);
          border-radius:6px; padding:3px 7px; font:inherit; font-size:.78rem; cursor:pointer; }
        .studio-select-panel:hover { border-color:var(--studio-accent); }
        .studio-layout-pick { flex:none; width:15px; height:15px; margin:0 0 0 9px; accent-color:var(--studio-accent); }
        [data-component][data-studio-picked] .studio-panel-header { box-shadow:inset 0 2px var(--studio-accent); }
        [data-de-composition] .de-composition-status { color:var(--studio-ink); }
        .studio-select-panel:focus-visible { outline:2px solid #087f8c; outline-offset:2px; }
        [data-component][data-studio-selected] { outline:2px solid #087f8c; outline-offset:2px; }
        ${authored ? ".de-composition-board:not([data-compact]) .de-reader { max-height:none; }" : ""}
      \`;
      board.append(style);
      const canvas = board.querySelector(".de-canvas");
      const panelRegion = board.querySelector(".de-composition-panels");
      const reader = canvas?.closest("[data-de-mount]");
      if (reader && panelRegion) {
        const note = document.createElement("div"), reset = document.createElement("button");
        note.className = "studio-board-layout-note";
        reset.type = "button";
        reset.className = "studio-select-panel";
        reset.textContent = "Restore board view";
        reset.addEventListener("click", () => {
          const home = reader.querySelector('button[aria-label="Home"]');
          home?.focus({preventScroll:true});
          home?.click();
        });
        note.append("Panels are stacked at this view size.", reset);
        panelRegion.parentElement.before(note);
        const alignStack = () => {
          const offset = canvas.getBoundingClientRect().top - reader.getBoundingClientRect().bottom;
          const value = Math.min(0, Math.round(offset)) + "px";
          if (panelRegion.style.getPropertyValue("--studio-stacked-offset") !== value)
            panelRegion.style.setProperty("--studio-stacked-offset", value);
        };
        const size = new ResizeObserver(alignStack);
        size.observe(reader);
        size.observe(canvas);
        alignStack();
      }
      board.addEventListener("click", event => {
        const panel = event.target.closest("[data-component]");
        if (!panel || !event.target.closest(".studio-panel-title")) return;
        parent.postMessage({type:"studio-select-panel", id:panel.dataset.component}, "*");
      });
      for (const [index, panel] of [...board.querySelectorAll("[data-component]")].entries()) {
        const heading = panel.querySelector("h2");
        const frame = panel.querySelector("iframe");
        const stabilizeFillWidget = () => {
          const doc = frame.contentDocument;
          const widget = doc?.querySelector("#htmlwidget_container > .plotengine[data-vi-renderer]");
          if (widget?.style.width === "100%" && widget.style.height === "100%" &&
              !doc.documentElement.style.overflow &&
              ["visible", "auto"].includes(doc.defaultView.getComputedStyle(doc.documentElement).overflow)) {
            // The filling widget resizes its own viewport. A canvas rounding by a
            // pixel must not add scrollbars and trigger a second native resize.
            doc.documentElement.style.overflow = "hidden";
          }
        };
        frame.addEventListener("load", stabilizeFillWidget);
        stabilizeFillWidget();
        heading.id = "studio-panel-title-" + index;
        const header = document.createElement("header");
        header.className = "studio-panel-header";
        heading.replaceWith(header);
        const pick = document.createElement("input");
        pick.type = "checkbox";
        pick.className = "studio-layout-pick";
        pick.setAttribute("aria-labelledby", heading.id);
        pick.title = "Include in panel arrangement";
        pick.setAttribute("aria-description", "Include in panel arrangement");
        pick.addEventListener("change", () =>
          parent.postMessage({type:"studio-layout-pick", id:panel.dataset.component, picked:pick.checked}, "*"));
        const title = document.createElement("button");
        title.type = "button";
        title.className = "studio-panel-title";
        title.setAttribute("aria-labelledby", heading.id);
        title.setAttribute("aria-pressed", "false");
        title.title = "Select this panel for the toolbar’s Panel settings";
        const label = document.createElement("div");
        label.className = "studio-panel-label";
        label.append(heading, title);
        header.append(pick, label);
        for (const [type, label, hint] of [
          ["studio-edit-panel", "Edit", "Edit the chart, table, or text properties"],
          ["studio-open-placement", "Place", "Move or resize this panel"],
          ["studio-panel-settings", "Settings", "Change the panel title, height, and order"],
        ]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "studio-select-panel";
          button.id = type + "-" + index;
          button.dataset.action = type;
          button.textContent = label;
          button.title = hint;
          button.setAttribute("aria-description", hint);
          button.setAttribute("aria-labelledby", button.id + " " + heading.id);
          button.addEventListener("click", () => parent.postMessage({type, id:panel.dataset.component}, "*"));
          header.append(button);
        }
      }
      addEventListener("message", event => {
        if (event.source !== parent) return;
        if (event.data?.type === "studio-appearance" && ["light", "dark"].includes(event.data.appearance))
          document.documentElement.dataset.studioAppearance = board.dataset.studioAppearance = event.data.appearance;
        if (event.data?.type === "studio-layout-picks" && Array.isArray(event.data.ids)) {
          const ids = new Set(event.data.ids);
          for (const panel of board.querySelectorAll("[data-component]")) {
            const chosen = ids.has(panel.dataset.component);
            panel.toggleAttribute("data-studio-picked", chosen);
            panel.querySelector(".studio-layout-pick").checked = chosen;
          }
          return;
        }
        if (event.data?.type !== "studio-panel-focus") return;
        for (const panel of board.querySelectorAll("[data-component]")) {
          const selected = panel.dataset.component === event.data.id;
          panel.toggleAttribute("data-studio-selected", selected);
          panel.querySelector(".studio-panel-title").setAttribute("aria-pressed", String(selected));
          if (selected && event.data.focus)
            [...panel.querySelectorAll("button[data-action]")].find(button => button.dataset.action === event.data.focus)?.focus();
        }
      });
    })()`);
    if (selectionResume.has(snapshot)) {
      const key = JSON.stringify(selectionResume.get(snapshot));
      try {
        // The composition schedules initial selection before the window load completes.
        await viewer.executeJavaScript(`new Promise((resolve, reject) => requestAnimationFrame(() => {
          try {
            document.querySelector('[data-de-composition]').diagramComposition.Select(${key});
            resolve();
          } catch (error) { reject(error); }
        }))`);
        selectionResume.delete(snapshot);
      } catch {
        window.webContents.send("studio:conflict", "Board opened, but the previous selection could not be restored.");
      }
    }
  });
  request("referenceContext", async (context, expected) => {
    if (expected !== current.token) throw Error("Project changed before the context edit");
    if (typeof context !== "string" || context.length > 100000) throw Error("Invalid reconstruction context");
    return retainEdit(context === current.value.context ? current.value : {...current.value, context});
  });
  request("removeReference", async (id, expected) => {
    if (expected !== current.token) throw Error("Project changed before removing the reference");
    await retainEdit(check({...current.value, references: current.value.references.filter(ref => ref.id !== id)}));
    emit();
  });
  request("recent", recent);
  request("openRecent", async path => {
    if (!(await recent()).includes(path)) throw Error("Project is outside the recent list");
    await openPath(path);
  });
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
      if (await openNativeDiagram(raw)) return true;
      emit();
      return false;
    } catch (error) {
      emit();
      throw error;
    }
  });
  request("viewport", async (viewport, expected) => {
    if (expected !== current.token) throw Error("Project changed before the view was applied.");
    return retainEdit(updateViewport(current.value, viewport));
  });
  request("visual", async (raw, expected) => {
    if (expected !== current.token) throw Error("Project changed before the visual edit was applied.");
    if (typeof raw !== "string" || raw.length > 64 * 1024 * 1024) throw Error("Invalid visual document");
    return retainRevision(updateVisual(current.value, parseData(raw)), "diagram");
  });
  request("build", async () => {
    const start = current.value;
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
    const value = await buildProject(start, cwd, undefined, async () => {
      const answer = await dialog.showMessageBox(window, {
        type: "question", buttons: ["Cancel build", "Keep current view", "Use source view"],
        defaultId: 1, cancelId: 0, message: "Which canvas view should Studio keep?",
        detail: "The source and the visual editor both set pan or zoom. This choice applies only to the view. Compatible diagram edits will still be replayed.",
      });
      return [null, "visual", "source"][answer.response];
    });
    if (!value) return;
    if (file && (await load(file)).token !== current.token) throw Error("Project changed during the build. Save As to keep local changes.");
    await retainRevision(value, "build");
    return response();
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
      if (target) await assign(target.file, {value: recovery.project, token: target.token}, {restore: true});
      else {
        current = {value: recovery.project, token: null};
        changed = true;
        await checkpoint();
        emit();
        if (recovery.file) window.webContents.send("studio:conflict",
          "Recovered a separate copy. The original changed or could not be reopened. Use Save As to keep both versions.");
      }
    } else {
      await checkpoint();
      await tryOpenStartupProject();
    }
  }
  if (startupProblem) window.webContents.send("studio:conflict", startupProblem);
}).catch(error => { closing = true; dialog.showErrorBox("Studio could not start", error.message); app.quit(); });

app.on("window-all-closed", () => app.quit());
