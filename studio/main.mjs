import {app, BrowserWindow, dialog, ipcMain, Menu} from "electron";
import {join, dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {watch} from "node:fs";
import {readFile, mkdir, unlink} from "node:fs/promises";
import {project, load, save, effective, exportProject, check, makeOperations, parseData, stringifyData, atomicFile} from "./project.mjs";
import {writeHandoff, adoptResult} from "./handoff.mjs";
import {readReference} from "./references.mjs";
import {buildProject, exportPowerPoint} from "./runner.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
let window, file, current, subscription, timer, changed = false, closing = false;
let serial = Promise.resolve();
function enqueue(action) {
  const next = serial.then(action);
  serial = next.catch(() => {});
  return next;
}
const trusted = new Set();
const profile = process.env.DIAGRAMENGINE_STUDIO_PROFILE;
if (profile) app.setPath("userData", resolve(profile));
const recoveryPath = () => join(app.getPath("userData"), "recovery.json");
const recentPath = () => join(app.getPath("userData"), "recent.json");
const recent = async () => readFile(recentPath(), "utf8").then(JSON.parse).catch(() => []);
const response = () => ({file, token: current.token, project: stringifyData(current.value), diagram: stringifyData(effective(current.value)), dirty: changed});
function emit() { window.webContents.send("studio:project", response()); }
function validated(raw) {
  if (typeof raw !== "string" || raw.length > 64 * 1024 * 1024) throw Error("Invalid or oversized Studio request");
  return check(parseData(raw));
}
async function checkpoint() {
  await mkdir(dirname(recoveryPath()), {recursive: true});
  if (changed) await atomicFile(recoveryPath(), stringifyData({file: file ?? null, token: current.token, project: current.value}));
  else await unlink(recoveryPath()).catch(error => { if (error.code !== "ENOENT") throw error; });
}
async function assign(path, loaded) {
  file = path;
  current = loaded;
  changed = false;
  subscription?.close();
  if (file) {
    const latest = [file, ...(await recent()).filter(p => p !== file)].slice(0, 8);
    await atomicFile(recentPath(), JSON.stringify(latest));
    subscription = watch(dirname(file), {persistent: false}, () => {
      clearTimeout(timer);
      const watched = file;
      timer = setTimeout(() => enqueue(async () => {
        try {
          if (watched !== file) return;
          const disk = await load(watched);
          if (disk.token === current.token) return;
          if (changed) window.webContents.send("studio:conflict", "This project changed on disk. Your edits are preserved. Save As to keep both versions.");
          else { current = disk; emit(); }
        } catch (error) {
          window.webContents.send("studio:conflict", "Workspace refresh: " + error.message);
        }
      }), 150);
    });
  }
  await checkpoint();
  if (!window.webContents.isLoadingMainFrame()) emit();
}
async function confirmDiscard() {
  if (!changed) return true;
  const answer = await dialog.showMessageBox(window, {
    type: "warning", buttons: ["Keep editing", "Discard unsaved changes"], cancelId: 0,
    message: "Unsaved Studio changes", detail: "Save before opening a different project to keep your edits.",
  });
  return answer.response === 1;
}
async function openProject() {
  if (!await confirmDiscard()) return;
  const answer = await dialog.showOpenDialog(window, {properties: ["openFile"],
    filters: [{name: "Studio project", extensions: ["json", "destudio"]}]});
  if (!answer.canceled) await assign(answer.filePaths[0], await load(answer.filePaths[0]));
}
async function saveProject(forceDialog = false) {
  let path = file;
  if (!path || forceDialog) {
    const answer = await dialog.showSaveDialog(window, {defaultPath: "studio.json",
      filters: [{name: "Studio project", extensions: ["json", "destudio"]}]});
    if (answer.canceled) return;
    path = answer.filePath;
  }
  const result = await save(path, current.value, path === file ? current.token : null);
  await assign(path, result);
}
async function exportDialog() {
  const answer = await dialog.showSaveDialog(window, {defaultPath: "diagram.json",
    filters: [{name: "Diagram JSON", extensions: ["json"]}, {name: "Mermaid", extensions: ["mmd"]},
      {name: "Graphviz", extensions: ["dot"]}, {name: "draw.io", extensions: ["drawio"]},
      {name: "Editable PowerPoint", extensions: ["pptx"]}]});
  if (!answer.canceled) {
    const ext = answer.filePath.split(".").at(-1);
    if (ext === "pptx") await exportPowerPoint(current.value, answer.filePath);
    else await exportProject(current.value, answer.filePath, ext === "mmd" ? "mermaid" : ext);
  }
}
const report = action => async () => {
  try { await enqueue(action); }
  catch (error) { window.webContents.send("studio:conflict", error.message); }
};
const actions = {
  new: async () => { if (await confirmDiscard()) await assign(null, {value: project(), token: null}); },
  open: openProject,
  save: () => saveProject(),
  saveAs: () => saveProject(true),
  export: exportDialog,
};
function menus() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: "File", submenu: [
      {label: "New Project", accelerator: "Ctrl+N", click: report(actions.new)},
      {label: "Open Project", accelerator: "Ctrl+O", click: report(actions.open)},
      {label: "Save", accelerator: "Ctrl+S", click: report(actions.save)},
      {label: "Save As", accelerator: "Ctrl+Shift+S", click: report(actions.saveAs)},
      {label: "Export Diagram", click: report(actions.export)},
    ]},
    {role: "editMenu"}, {role: "viewMenu"},
  ]));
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
  window = new BrowserWindow({width: 1440, height: 940, minWidth: 740, minHeight: 540,
    title: "DiagramEngine Studio", backgroundColor: "#edf3f8",
    webPreferences: {preload: join(directory, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false}});
  window.webContents.setWindowOpenHandler(() => ({action: "deny"}));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  for (const [name, callback] of Object.entries(actions)) request(name, callback);
  request("state", response);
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
    current.value = check({...current.value, references: [...current.value.references, ...imported]});
    changed = true;
    await checkpoint();
    emit();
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
    if (current.value.operations.length) throw Error("Use a separate workspace or remove visual overrides before replacing the diagram.");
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
    current.value = await adoptResult(current.value, diagram.filePaths[0], source, language);
    changed = true;
    await checkpoint();
    emit();
    return true;
  });
  request("referenceContext", async (context, expected) => {
    if (expected !== current.token) throw Error("Project changed before the context edit");
    if (context === current.value.context) return false;
    current.value = check({...current.value, context});
    changed = true;
    await checkpoint();
    return true;
  });
  request("removeReference", async (id, expected) => {
    if (expected !== current.token) throw Error("Project changed before removing the reference");
    current.value = check({...current.value, references: current.value.references.filter(ref => ref.id !== id)});
    changed = true;
    await checkpoint();
    emit();
  });
  request("recent", recent);
  request("openRecent", async path => {
    if (!(await recent()).includes(path)) throw Error("Project is outside the recent list");
    if (await confirmDiscard()) await assign(path, await load(path));
  });
  request("source", async (language, source, expected) => {
    if (expected !== current.token) throw Error("Project changed before the source edit was applied.");
    current.value = validated(stringifyData({...current.value, language, source}));
    changed = true;
    await checkpoint();
  });
  request("visual", async (raw, expected) => {
    if (expected !== current.token) throw Error("Project changed before the visual edit was applied.");
    if (typeof raw !== "string" || raw.length > 64 * 1024 * 1024) throw Error("Invalid visual document");
    const after = parseData(raw);
    if (stringifyData(effective(current.value)) === stringifyData(after)) return false;
    current.value = check({...current.value, operations: makeOperations(current.value.base, after)});
    changed = true;
    await checkpoint();
    return true;
  });
  request("build", async () => {
    const start = current.value;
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
    const value = await buildProject(start, cwd, start.language === "python" ? process.env.DIAGRAMENGINE_PYTHON : process.env.DIAGRAMENGINE_RSCRIPT);
    if (file && (await load(file)).token !== current.token) throw Error("Project changed during the build. Save As to keep local changes.");
    current.value = value;
    changed = true;
    await checkpoint();
    emit();
  });
  request("removeOverride", async index => {
    if (!Number.isInteger(index) || index < 0 || index >= current.value.operations.length) throw Error("Unknown override");
    const operations = current.value.operations.filter((_operation, i) => i !== index);
    current.value = check({...current.value, operations});
    changed = true;
    await checkpoint();
    emit();
  });
  request("clearOverrides", async () => {
    current.value = {...current.value, operations: []};
    changed = true;
    await checkpoint();
    emit();
  });
  menus();
  window.on("close", event => {
    if (!changed || closing) return;
    event.preventDefault();
    void report(async () => {
      if (await confirmDiscard()) { await unlink(recoveryPath()).catch(() => {}); closing = true; window.close(); }
    })();
  });
  const recovery = await readFile(recoveryPath(), "utf8").then(parseData).catch(() => null);
  const candidate = process.argv.find(arg => arg.startsWith("--studio-project="))?.slice(17);
  if (candidate && !recovery) {
    const path = resolve(candidate);
    current = await load(path);
    await assign(path, current);
  }
  await window.loadFile(join(directory, "index.html"));
  if (recovery) {
    const answer = await dialog.showMessageBox(window, {type: "question", buttons: ["Discard", "Restore"],
      cancelId: 0, message: "Restore unsaved Studio edits?"});
    if (answer.response === 1) {
      current = {value: check(recovery.project), token: null};
      changed = true;
      await checkpoint();
      emit();
    } else await checkpoint();
  }
}).catch(error => { dialog.showErrorBox("Studio could not start", error.message); app.quit(); });

app.on("window-all-closed", () => app.quit());
