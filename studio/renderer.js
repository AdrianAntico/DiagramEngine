import {attachTableAuthoring} from "./table-editor.js";
import {attachTextAuthoring} from "./text-editor.js";
import {attachPlotAuthoring} from "./plot-editor.js";
import {basicSetup, EditorView} from "codemirror";
import {Compartment, EditorState} from "@codemirror/state";
import {StreamLanguage} from "@codemirror/language";
import {python} from "@codemirror/lang-python";
import {r} from "@codemirror/legacy-modes/mode/r";

const byId = id => document.getElementById(id);
const syntax = new Compartment();
const highlight = name => name === "r" ? StreamLanguage.define(r) : python();
const sourceState = (doc, lang) => EditorState.create({
  doc,
  extensions: [
    basicSetup, syntax.of(highlight(lang)), EditorView.lineWrapping,
    EditorView.contentAttributes.of({"aria-label": "Diagram source", spellcheck: "false"}),
    EditorView.updateListener.of(update => {
      if (update.docChanged && !applying) {
        flushSource().catch(diagnostic);
      }
    }),
  ],
});
const editor = new EditorView({parent: byId("source"), state: sourceState("", "python")});
const sourceText = () => editor.state.doc.toString();
function setSource(text) {
  const insert = editor.state.toText(text);
  if (!insert.eq(editor.state.doc)) editor.dispatch({changes: {from: 0, to: editor.state.doc.length, insert}});
}
const language = byId("language");
const mount = byId("diagram");
document.querySelector(".skip-workspace").addEventListener("click", event => {
  event.preventDefault();
  byId("workspace").focus();
});
let applying = false, importingDiagram = false, file = null, token = null;
let lastSource = "", lastLanguage = "python", lastContext = "";
let sourceEnding = "\n", boardPanels = [], activeDiagram, activeRevision;
let boardAssets = new Set(), boardManifest = null, boardKey = null;
let boardPage = "main", boardPages = [];
const layoutPicks = new Set();
let pending = Promise.resolve();
let recentRequest = 0;
const status = text => {
  byId("workspace-alert").textContent = "";
  byId("status").textContent = text;
};
const diagnostic = error => {
  byId("status").textContent = "";
  const message = error.message || String(error);
  byId("workspace-alert").textContent = message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
};
const leafName = path => path.split(/[\\/]/).at(-1);
function showRecent(paths) {
  const labels = paths.map(path => leafName(path));
  byId("recent").replaceChildren(new Option("Choose a project", ""), ...paths.map((path, index) => {
    const label = labels[index], parent = leafName(path.replace(/[\\/][^\\/]*$/, ""));
    const item = new Option(labels.filter(value => value === label).length > 1 ? label + " · " + parent : label, path);
    item.title = path;
    return item;
  }));
}
function showSaveState(unsaved) {
  const badge = byId("project-save-state");
  const label = unsaved ? "Unsaved changes" : file ? "Saved" : "New project";
  if (badge.textContent !== label) badge.textContent = label;
  badge.toggleAttribute("data-unsaved", unsaved);
  const path = byId("path");
  path.textContent = file ? leafName(file) : "";
  path.title = file || "";
}
const queue = task => {
  const result = pending.then(task);
  pending = result.catch(diagnostic);
  return result;
};
function nativeJSON(value) {
  if (typeof value === "number" && Object.is(value, -0)) return "-0.0";
  if (Array.isArray(value)) return "[" + value.map(nativeJSON).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.entries(value).map(
    ([key, item]) => JSON.stringify(key) + ":" + nativeJSON(item)).join(",") + "}";
  return JSON.stringify(value);
}
function flushSource() {
  const text = sourceText().replaceAll("\n", sourceEnding), lang = language.value, expected = token;
  return queue(async () => {
    if (text === lastSource && lang === lastLanguage) return;
    const changed = await window.studio.source(lang, text, expected);
    lastSource = text;
    lastLanguage = lang;
    if (changed) { showSaveState(true); status("Source saved to recovery"); }
  });
}
function flushVisual() {
  if (!mount.diagramEngine || applying || importingDiagram) return pending;
  const raw = nativeJSON(mount.diagramEngine.Save()), expected = token;
  return queue(async () => {
    const changed = await window.studio.visual(raw, expected);
    if (changed) { showSaveState(true); status("Visual changes saved to recovery"); }
  });
}
function showOverrides(operations) {
  byId("overrides").textContent = "Visual overrides (" + operations.length + ")";
  byId("operations").textContent = JSON.stringify(operations, null, 2);
  byId("override-list").replaceChildren(...operations.map((operation, index) => {
    const option = document.createElement("option");
    option.value = index;
    option.textContent = [operation.kind, operation.id, operation.path?.join(".")].filter(Boolean).join(" / ");
    return option;
  }));
  byId("remove-override").disabled = !operations.length;
}
async function receive(state) {
  const p = JSON.parse(state.project);
  applying = true;
  try {
    const incoming = JSON.parse(state.diagram);
    const sameWorkspace = file === state.file && token === state.token &&
      incoming.id === activeDiagram && p.revision === activeRevision;
    if (!mount.diagramEngine) DiagramEngineRuntime.mount(mount, state.diagram);
    else if (sameWorkspace && mount.diagramEngine.Save().id === incoming.id) {
      const {id, format, version, ...patch} = incoming;
      mount.diagramEngine.Update(patch);
    }
    else mount.diagramEngine.Open(state.diagram);

    const sourceDraft = sameWorkspace &&
      (sourceText().replaceAll("\n", sourceEnding) !== lastSource || language.value !== lastLanguage);
    if (!sourceDraft) {
      sourceEnding = p.source.includes("\r\n") && !p.source.replaceAll("\r\n", "").includes("\n") ? "\r\n" : "\n";
      if (!sameWorkspace) editor.setState(sourceState(p.source, p.language));
      else {
        setSource(p.source);
        if (language.value !== p.language) editor.dispatch({effects: syntax.reconfigure(highlight(p.language))});
      }
      lastSource = sourceText().replaceAll("\n", sourceEnding);
      language.value = lastLanguage = p.language;
    }
    const contextDraft = sameWorkspace && context.value !== lastContext ? context.value : p.context;
    if (file !== state.file || incoming.id !== activeDiagram) byId("handoff-result").hidden = true;
    activeDiagram = incoming.id;
    activeRevision = p.revision;
    setReferences(p.references, contextDraft);
    lastContext = p.context;
    if (boardSettings.open && editingBoard &&
        (editingBoard.token !== state.token || editingBoard.artifacts !== state.boardKey || editingBoard.manifest !== JSON.stringify(p.publication))) {
      boardProblem.textContent = "The board changed. Close this dialog and reopen Edit board to review the current settings.";
      editingBoard.stale = true;
      boardApply.disabled = true;
    }
    if (file !== state.file || boardPage !== state.boardPage) {
      layoutPicks.clear();
      activePanel = undefined;
    }
    boardPanels = p.publication?.components ?? [];
    if (!boardPanels.some(panel => panel.id === activePanel)) activePanel = undefined;
    byId("edit-publication").title = boardPanels.find(panel => panel.id === activePanel)?.title ?? "";
    for (const id of layoutPicks)
      if (!boardPanels.some(panel => panel.id === id)) layoutPicks.delete(id);
    refreshLayoutPicks();
    boardAssets = new Set(p.publication?.artifacts.map(artifact => artifact.path) ?? []);
    boardManifest = p.publication ?? null;
    boardKey = state.boardKey;
    boardPage = state.boardPage;
    boardPages = state.boardPages;
    const pages = byId("board-page-select");
    pages.replaceChildren(...boardPages.map(page => new Option(page.title, page.id)));
    pages.value = boardPage;
    updatePageControls();
    byId("board-empty").hidden = !!p.publication;
    boardFrame.hidden = !p.publication;
    for (const id of ["export-publication", "export-board-html"])
      byId(id).disabled = !p.publication;
    byId("export-board-book").disabled = byId("export-board-book-slides").disabled = !boardPages.some(page => page.components);
    byId("edit-publication").disabled = !boardPanels.length;
    byId("board-align").disabled = boardPanels.length < 2;
    setHistoryControls(state);
    file = state.file;
    token = state.token;
    showSaveState(state.dirty);
    byId("title").textContent = p.title;
    byId("revision").textContent = p.revision.slice(0, 8);
    showOverrides(p.operations);
    status(state.dirty ? "Unsaved changes. Recovery available." : "Ready");
  } finally { applying = false; }
  const request = ++recentRequest;
  const recent = await window.studio.recent();
  if (request === recentRequest) showRecent(recent);
}
mount.addEventListener("diagramengine:change", ({detail}) => {
  if (applying) return;
  if (detail?.reason === "open") {
    const raw = nativeJSON(mount.diagramEngine.Save()), expected = token;
    importingDiagram = true;
    queue(() => window.studio.openDiagram(raw, expected)).catch(diagnostic)
      .finally(() => { importingDiagram = false; });
    return;
  }
  if (importingDiagram) return;
  if (detail?.reason === "viewport" && detail.viewport) {
    const expected = token;
    queue(async () => {
      if (await window.studio.viewport(detail.viewport, expected)) {
        showSaveState(true);
        status("View saved to recovery");
      }
    }).catch(diagnostic);
  } else flushVisual().catch(diagnostic);
});
language.addEventListener("change", () => {
  editor.dispatch({effects: syntax.reconfigure(highlight(language.value))});
  flushSource().catch(diagnostic);
});
const workspacePane = byId("workspace"), divider = byId("workspace-divider");
const paneWidth = {split: 35, reference: 36};
function updateDivider(width) {
  const mode = workspacePane.dataset.mode;
  if (!(mode in paneWidth)) return;
  paneWidth[mode] = Math.min(65, Math.max(25, Math.round(width)));
  workspacePane.style.setProperty("--workspace-left", paneWidth[mode] + "%");
  divider.setAttribute("aria-controls", mode === "split" ? "code-pane" : "reference-pane");
  divider.setAttribute("aria-valuenow", String(paneWidth[mode]));
  divider.setAttribute("aria-valuetext", paneWidth[mode] + " percent requested for the left pane");
}
divider.onkeydown = event => {
  const width = paneWidth[workspacePane.dataset.mode];
  if (event.key === "ArrowLeft") updateDivider(width - 3);
  else if (event.key === "ArrowRight") updateDivider(width + 3);
  else if (event.key === "Home") updateDivider(25);
  else if (event.key === "End") updateDivider(65);
  else return;
  event.preventDefault();
};
let dragPointer, dragFrame, dragX;
divider.onpointerdown = event => {
  if (event.button !== 0 || dragPointer !== undefined) return;
  dragPointer = event.pointerId;
  divider.setPointerCapture(dragPointer);
  divider.setAttribute("data-dragging", "");
};
divider.onpointermove = event => {
  if (event.pointerId !== dragPointer) return;
  dragX = event.clientX;
  if (dragFrame !== undefined) return;
  dragFrame = requestAnimationFrame(() => {
    dragFrame = undefined;
    dividerAt(dragX);
  });
};
function dividerAt(x) {
  const rect = workspacePane.getBoundingClientRect();
  if (rect.width) updateDivider(100 * (x - rect.left) / rect.width);
}
divider.onpointerup = event => {
  if (event.pointerId === dragPointer) dividerAt(event.clientX);
};
divider.onlostpointercapture = () => {
  if (dragFrame !== undefined) cancelAnimationFrame(dragFrame);
  dragFrame = dragPointer = undefined;
  divider.removeAttribute("data-dragging");
};
for (const button of document.querySelectorAll("button[data-mode]")) button.onclick = () => {
  workspacePane.dataset.mode = button.dataset.mode;
  if (button.dataset.mode in paneWidth) updateDivider(paneWidth[button.dataset.mode]);
  byId("view-publication").setAttribute("aria-pressed", "false");
  for (const item of document.querySelectorAll("button[data-mode]"))
    item.setAttribute("aria-pressed", String(item === button));

  if (button.dataset.mode === "split" || button.dataset.mode === "code") editor.requestMeasure();
};
document.querySelector(".tabs").addEventListener("keydown", event => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const controls = [...event.currentTarget.querySelectorAll("button")];
  const index = controls.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1 :
    (index + (event.key === "ArrowRight" ? 1 : controls.length - 1)) % controls.length;
  controls[next].focus();
});
let projectActionPending = false;
async function projectAction(name, recentPath) {
  if (!["new", "open", "close", "save", "saveAs", "export", "build", "openRecent", "importDiagram"].includes(name)) return;
  if (projectActionPending || document.querySelector("dialog[open]")) return;
  projectActionPending = true;
  byId("workspace-alert").textContent = "";
  const building = name === "build";
  const workspace = byId("workspace");
  const buildButton = byId("build");
  if (building) {
    if (workspace.contains(document.activeElement)) buildButton.focus();
    workspace.inert = true;
    buildButton.setAttribute("aria-disabled", "true");
  }
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    if (building) status("Building diagram. The editor will unlock when the build finishes.");
    const args = name === "close" ? [token] : name === "openRecent" ? [recentPath] : [];
    const done = await window.studio[name](...args);
    if (name === "export" && done) status("Diagram exported.");
    if (name === "importDiagram" && done) {
      showDiagram();
      status("Diagram imported into a new project. Choose Save project to keep it.");
    }
    if (building) {
      if (done) await receive(done);
      status(done ? "Build complete. Save to keep the new diagram." : "Build cancelled.");
    }
  } catch (error) { diagnostic(error); }
  finally {
    if (building) {
      workspace.inert = false;
      buildButton.removeAttribute("aria-disabled");
    }
    projectActionPending = false;
  }
}
for (const name of ["new", "open", "save", "saveAs", "build", "importDiagram"])
  byId(name).onclick = () => projectAction(name);
byId("export").onclick = () => {
  if (byId("workspace").dataset.mode === "board") {
    byId("board-exports").togglePopover({source: byId("export")});
  } else void projectAction("export");
};
const shortcuts = byId("shortcuts-dialog");
const showShortcuts = () => {
  if (!document.querySelector("dialog[open]") && !projectActionPending) shortcuts.showModal();
};
byId("shortcuts").onclick = showShortcuts;
window.studio.onCommand(name => {
  if (name === "shortcuts") showShortcuts();
  else void projectAction(name);
});
byId("recent").onchange = event => {
  const path = event.target.value;
  event.target.value = "";
  if (path) {
    byId("project-menu").hidePopover();
    void projectAction("openRecent", path);
  }
};
byId("import-source").onclick = async () => {
  try {
    await flushSource();
    await pending;
    if (await window.studio.importSource(token)) {
      editor.focus();
      status("Source opened. Choose Build diagram when ready to run it.");
    }
  } catch (error) { diagnostic(error); }
};
byId("generate").onclick = () => {
  if (sourceText().trim() && !confirm("Replace the source editor with code generated from the current diagram?")) return;
  setSource(mount.diagramEngine.Code(language.value));
  flushSource().catch(diagnostic);
};
byId("remove-override").onclick = async () => {
  try {
    await pending;
    await window.studio.removeOverride(Number(byId("override-list").value));
  } catch (error) { diagnostic(error); }
};
byId("clear").onclick = () => {
  if (confirm("Discard every visual override and restore the source build?"))
    window.studio.clearOverrides().catch(diagnostic);
};
let references = [];
const referenceList = byId("reference-list");
const context = byId("reference-context");
function updateHandoffAvailability() {
  byId("handoff").disabled = !references.length && !context.value.trim();
}
context.addEventListener("input", updateHandoffAvailability);
function showReference() {
  const ref = references.find(item => item.id === referenceList.value);
  const preview = byId("reference-preview");
  const content = document.createElement(!ref ? "p" : ref.type === "text/plain" ? "pre" : "img");
  if (!ref) content.textContent = "Import an image or source document to compare it with the editable diagram.";
  else if (ref.type === "text/plain") content.textContent = ref.content;
  else {
    content.alt = ref.name;
    content.src = "data:" + ref.type + ";base64," + ref.content;
  }
  preview.replaceChildren(content);
  byId("remove-reference").disabled = !ref;
}
function setReferences(items, description) {
  const selected = referenceList.value;
  references = items;
  if (context.value !== description) context.value = description;
  referenceList.replaceChildren(...items.map(ref => new Option(ref.name, ref.id)));
  if (items.some(ref => ref.id === selected)) referenceList.value = selected;
  showReference();
  updateHandoffAvailability();
}
referenceList.onchange = showReference;
function flushContext() {
  const value = context.value, expected = token;
  return queue(async () => {
    if (lastContext === value) return;
    const changed = await window.studio.referenceContext(value, expected);
    lastContext = value;
    if (changed) {
      showSaveState(true);
      status("Reference context saved to recovery");
    }
  });
}
context.addEventListener("change", () => flushContext().catch(diagnostic));
byId("remove-reference").onclick = () => {
  const id = referenceList.value, expected = token;
  queue(() => window.studio.removeReference(id, expected)).catch(diagnostic);
};
for (const id of ["import-reference", "add-reference"]) byId(id).onclick = async () => {
  try {
    await pending;
    document.querySelector('button[data-mode="reference"]').click();
    const count = await window.studio.references(token);
    if (count) {
      context.focus();
      status(count === 1 ? "Reference imported." : count + " references imported.");
    }
  } catch (error) { diagnostic(error); }
};
for (const task of ["handoff", "adopt"]) byId(task).onclick = async () => {
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    const result = await window.studio[task](token);
    if (task === "handoff" && result) {
      const location = byId("handoff-location");
      location.value = result;
      byId("handoff-result").hidden = false;
      location.focus();
      location.select();
      status("Handoff ready.");
    } else if (result) status("Reconstruction adopted. Save to update the workspace.");
  } catch (error) { diagnostic(error); }
};
byId("import-publication").onclick = async () => {
  try {
    await flushSource();
    await pending;
    await window.studio.importPublication(token);
  } catch (error) { diagnostic(error); }
};
const boardFrame = byId("workspace-board");
let boardEntry, mountedBoard, panelFocus, openingBoard, activePanel;
function boardNotice(message = "", retry = false) {
  byId("board-notice").hidden = !message;
  byId("board-notice-text").textContent = message;
  byId("board-retry").hidden = !retry;
  boardFrame.inert = Boolean(message);
  boardFrame.hidden = !boardManifest;
}
function postBoard(message) {
  if (mountedBoard) boardFrame.contentWindow.postMessage(message, new URL(mountedBoard).origin);
}
function selectBoardPanel(id, focus) {
  activePanel = id;
  byId("edit-publication").title = boardPanels.find(panel => panel.id === id)?.title ?? "";
  postBoard({type: "studio-panel-focus", id, focus});
}
function refreshLayoutPicks() {
  byId("board-align").textContent = layoutPicks.size ? "Arrange panels (" + layoutPicks.size + ")" : "Arrange panels";
  postBoard({type: "studio-layout-picks", ids: [...layoutPicks]});
}
function showBoardMode() {
  byId("workspace").dataset.mode = "board";
  byId("view-publication").setAttribute("aria-pressed", "true");
  for (const button of document.querySelectorAll("button[data-mode]"))
    button.setAttribute("aria-pressed", "false");
}
async function viewBoard() {
  showBoardMode();
  if (!boardManifest) { boardNotice(); return; }
  if (openingBoard) return openingBoard;
  if (!mountedBoard) boardNotice("Opening the board preview…");
  openingBoard = (async () => {
    try {
      const entry = await window.studio.viewPublication();
      if (!entry) {
        boardNotice("The board preview is closed. Open it when you’re ready to trust its contents.", true);
        return;
      }
      const url = new URL(entry);
      if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") throw Error("Invalid board origin.");
      if (boardEntry !== url.href) {
        mountedBoard = undefined;
        boardEntry = url.href;
        boardFrame.src = boardEntry;
      } else if (mountedBoard) boardNotice();
    } catch (error) {
      boardNotice("Studio couldn’t open this board preview.", true);
      throw error;
    }
  })();
  try { await openingBoard; }
  finally { openingBoard = undefined; }
}
boardFrame.addEventListener("load", async () => {
  const entry = boardEntry;
  if (!entry || entry === mountedBoard) return;
  try {
    await window.studio.boardMounted(entry);
    if (boardEntry === entry) {
      mountedBoard = entry;
      boardNotice();
      if (activePanel) selectBoardPanel(activePanel);
      postBoard({type: "studio-appearance", appearance: document.documentElement.dataset.appearance});
      refreshLayoutPicks();
    }
  } catch (error) {
    if (boardEntry !== entry) return;
    boardEntry = undefined;
    boardFrame.removeAttribute("src");
    boardNotice("Studio couldn’t load this board preview.", true);
    diagnostic(error);
  }
});
function showDiagram() {
  const visual = document.querySelector('button[data-mode="visual"]');
  visual.click();
  visual.focus();
}
byId("view-publication").onclick = byId("board-retry").onclick = () => viewBoard().catch(diagnostic);
byId("board-empty-chart").onclick = () => openPlot();
byId("board-empty-table").onclick = () => openTable();
byId("board-empty-text").onclick = () => openText();
window.studio.onBoardClosed(entry => {
  if (entry !== boardEntry) return;
  if (canvasDraft && !canvasDraft.pending) closeCanvasPlacement(false);
  mountedBoard = boardEntry = panelFocus = undefined;
  if (!pageBusy) boardFrame.removeAttribute("src");
  if (byId("workspace").dataset.mode === "board") {
    if (pageBusy) boardNotice("Opening the board page…");
    else showDiagram();
  }
});
window.addEventListener("message", event => {
  if (!mountedBoard || event.source !== boardFrame.contentWindow ||
      event.origin !== new URL(mountedBoard).origin ||
      document.querySelector("dialog[open]") || canvasDraft) return;
  const {id, type, picked} = event.data ?? {};
  if (!["studio-select-panel", "studio-edit-panel", "studio-panel-settings", "studio-open-placement", "studio-layout-pick"].includes(type)) return;
  const panel = boardPanels.find(item => item.id === id);
  if (!panel) return;
  if (type === "studio-layout-pick") {
    if (picked === true) layoutPicks.add(id);
    else layoutPicks.delete(id);
    refreshLayoutPicks();
    return;
  }
  selectBoardPanel(id);
  if (type === "studio-select-panel") return;
  panelFocus = {id, type};
  if (type === "studio-edit-panel") {
    if (boardAssets.has(id + "-native-authoring.json")) {
      void openNative(id);
      return;
    }
    const open = {plot: openPlot, table: openTable, text: openText}[panel.kind];
    if (open && boardAssets.has(id + "-authoring.json")) {
      void open(id);
      return;
    }
  }
  openBoardSettings(id);
  if (type === "studio-open-placement") {
    boardPlacement.open = true;
    geometryInputs.x.focus();
    void beginCanvasPlacement();
  }
});
byId("export-board-book-slides").onclick = async () => {
  try {
    if (await window.studio.exportBoardBookSlides()) status("Editable board book slides exported.");
  } catch (error) { diagnostic(error); }
};
byId("export-board-book").onclick = async () => {
  try {
    const file = await window.studio.exportBoardBookHTML();
    if (file) status("Board pages exported. Open " + file);
  } catch (error) { diagnostic(error); }
};
byId("export-board-html").onclick = async () => {
  try {
    const file = await window.studio.exportBoardHTML();
    if (file) status("Board publication exported. Receipt: " + file);
  } catch (error) { diagnostic(error); }
};
byId("export-publication").onclick = async () => {
  try {
    if (await window.studio.exportPublication()) status("Editable analytical slides exported.");
  } catch (error) { diagnostic(error); }
};
let historyPending = false;
function setHistoryControls({boardUndo, boardRedo}) {
  byId("project-undo").disabled = !boardUndo;
  byId("project-redo").disabled = !boardRedo;
}
window.studio.onHistory(setHistoryControls);
async function restoreHistory(direction) {
  if (historyPending || byId("project-" + direction).disabled) return;
  historyPending = true;
  try {
    const expected = token, board = boardKey;
    const wasBoard = byId("workspace").dataset.mode === "board";
    await pending;
    const result = await window.studio.projectHistory(direction, expected, board);
    await receive(result.state);
    if (result.reopen || wasBoard) await viewBoard();
    status(direction === "undo" ? "Project edit undone." : "Project edit redone.");
  } catch (error) { diagnostic(error); }
  finally { historyPending = false; }
}
for (const direction of ["undo", "redo"])
  byId("project-" + direction).onclick = () => restoreHistory(direction);
mount.addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || !["y", "z"].includes(event.key.toLowerCase()) ||
      event.target.closest("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  event.stopPropagation();
  restoreHistory(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo");
}, true);
mount.addEventListener("click", event => {
  const label = event.target.closest(".de-header button")?.textContent.trim().toLowerCase();
  if (!["undo", "redo"].includes(label)) return;
  event.preventDefault();
  event.stopPropagation();
  restoreHistory(label);
}, true);

const nativeEditor = byId("native-editor");
const nativeSearch = byId("native-search"), nativeField = byId("native-field");
const nativeProblem = byId("native-problem");
const nativeView = byId("native-view"), nativeTarget = byId("native-target");
let nativeComponent, nativeSnapshot, nativeFields = [], nativePending = false;

let collectionValue;
function nativeNumber(value) {
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.value = Object.is(value, -0) ? "-0" : (value ?? "");
  return input;
}

function labeledControl(label, input) {
  const control = document.createElement("label");
  control.append(document.createTextNode(label), input);
  return control;
}

function finiteInput(input) {
  if (!input.value || !Number.isFinite(input.valueAsNumber)) throw Error("Enter a finite number.");
  return Number(input.value);
}

function showNativeCollection(spec, value) {
  const controls = byId("native-collection-controls");
  controls.replaceChildren();
  if (spec.kind === "headerPath") {
    const list = document.createElement("div"), add = document.createElement("button");
    const inputs = [];
    add.type = "button";
    add.textContent = "Add header level";
    function render() {
      list.replaceChildren(...inputs.map((input, index) => {
        const row = document.createElement("div"), remove = document.createElement("button");
        row.className = "native-header-level";
        remove.type = "button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", "Remove header level " + (index + 1));
        remove.onclick = () => { inputs.splice(index, 1); render(); (inputs[index] || add).focus(); };
        row.append(labeledControl(index ? "Level " + (index + 1) : "Outer group", input), remove);
        return row;
      }));
      add.disabled = inputs.length >= spec.max;
    }
    const field = text => Object.assign(document.createElement("input"), {value: text, maxLength: 120});
    inputs.push(...value.map(field));
    add.onclick = () => {
      const input = field("");
      inputs.push(input);
      render();
      input.focus();
    };
    render();
    controls.append(list, add);
    return () => {
      if (inputs.some(input => !input.value.trim())) throw Error("Enter a name for every header level.");
      return inputs.map(input => input.value.trim());
    };
  }
  if (spec.kind === "textRuns") {
    const inputs = spec.labels.map((marks, index) => {
      const input = document.createElement("textarea");
      input.rows = 2;
      input.maxLength = 10000;
      input.value = value[index];
      controls.append(labeledControl("Run " + (index + 1) + (marks ? " (" + marks + ")" : ""), input));
      return input;
    });
    return () => {
      if (inputs.some(input => !input.value)) throw Error("Each styled span needs text.");
      return inputs.map(input => input.value);
    };
  }
  if (spec.kind === "insets") {
    const mode = document.createElement("select"), rows = document.createElement("div");
    rows.className = "native-insets";
    mode.add(new Option("All sides", "1"));
    for (const count of spec.lengths) mode.add(new Option(count + " ordered values", String(count)));
    const edges = {1: ["All sides"], 2: ["Top and bottom", "Right and left"],
      3: ["Top", "Right and left", "Bottom"], 4: ["Top", "Right", "Bottom", "Left"]};
    let inputs;
    function insert(values) {
      const count = Number(mode.value);
      inputs = edges[count].map((_, index) => nativeNumber(values[index] ?? values[0]));
      rows.replaceChildren(...inputs.map((item, index) => labeledControl(edges[count][index], item)));
    }
    mode.value = String(Array.isArray(value) ? value.length : 1);
    mode.onchange = () => insert(inputs.map(item => item.value === "" ? undefined : Number(item.value)));
    insert(Array.isArray(value) ? value : [value]);
    controls.append(labeledControl("Apply padding to", mode), rows);
    return () => inputs.length === 1 ? finiteInput(inputs[0]) : inputs.map(finiteInput);
  }

  const rows = [], list = document.createElement("div"), add = document.createElement("button");
  list.id = "native-font-axis-list";
  add.type = "button";
  add.textContent = "Add font axis";
  function appendAxis(item = {}) {
    if (rows.length >= spec.max) return;
    const tag = document.createElement("input"), amount = nativeNumber(item.value);
    const remove = document.createElement("button"), row = document.createElement("div");
    tag.maxLength = 4;
    tag.value = item.tag ?? "";
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove font axis " + (item.tag || "row"));
    row.className = "native-axis-row";
    row.append(labeledControl("Axis tag", tag), labeledControl("Axis value", amount), remove);
    list.append(row);
    const pair = {tag, amount};
    rows.push(pair);
    add.disabled = rows.length >= spec.max;
    remove.onclick = () => {
      rows.splice(rows.indexOf(pair), 1);
      row.remove();
      add.disabled = false;
      add.focus();
    };
    return tag;
  }
  for (const item of value ?? []) appendAxis(item);
  add.onclick = () => appendAxis()?.focus();
  controls.append(list, add);
  return () => {
    const values = rows.map(({tag, amount}) => ({tag: tag.value.trim(), value: finiteInput(amount)}));
    if (values.some(item => !/^[A-Za-z0-9]{4}$/.test(item.tag)) ||
        new Set(values.map(item => item.tag)).size !== values.length)
      throw Error("Enter distinct four-character font axis tags.");
    return values;
  };
}

function nativeFieldInput() {
  const field = (nativeField.value === "" ? undefined : nativeFields[Number(nativeField.value)]);
  const present = field?.current.present;
  const types = field?.types.filter(type => type !== "NoneType") ?? [];
  const value = present ? field.current.value : undefined;
  byId("native-collection").hidden = !field?.collection;
  byId("native-scalar").hidden = !!field?.collection;
  collectionValue = field?.collection ? showNativeCollection(field.collection, value) : undefined;
  const single = types.length === 1 && !field.choices.length ? types[0] : null;
  const nullable = !field?.collection && field?.types.includes("NoneType");
  const nullableInput = byId("native-null");
  byId("native-null-option").hidden = !nullable;
  nullableInput.checked = Boolean(nullable && present && value === null);
  const input = document.createElement(field?.multiline ? "textarea" :
    field?.choices.length && !types.length || single === "bool" ? "select" : "input");
  input.id = "native-value";
  input.setAttribute("aria-label", "Value");
  if (input instanceof HTMLTextAreaElement) {
    input.rows = 5;
    input.dataset.string = "true";
    input.value = value ?? "";
  } else if (input instanceof HTMLSelectElement) {
    const choices = single === "bool" ? [true, false] : field.choices;
    for (const choice of choices)
      input.add(new Option(choice === true ? "Yes" : choice === false ? "No" : String(choice), JSON.stringify(choice)));
    if (present && value !== null) input.value = JSON.stringify(value);
    else input.selectedIndex = -1;
  } else {
    input.type = ["float", "int"].includes(single) ? "number" : "text";
    if (input.type === "number") input.step = single === "int" ? "1" : "any";
    input.dataset.string = String(single === "str");
    input.value = !present || value === null ? "" : input.dataset.string === "true" ? value :
      Object.is(value, -0) ? "-0" : JSON.stringify(value);
  }
  input.disabled = !field || nullableInput.checked;
  nullableInput.onchange = () => { input.disabled = nullableInput.checked; };
  byId("native-value").replaceWith(input);
  byId("native-apply").disabled = !field;
  byId("native-hint").textContent = field ?
    [field.collection?.kind === "fontAxes" ? "Use axis tags supported by the selected variable font." :
      field.types.join(", "), field.choices.length ? "Values: " + field.choices.join(", ") : "",
      field.hasDefault ? "Default: " + JSON.stringify(field.default) : "",
      present ? "" : "No supplied value.", field.description].filter(Boolean).join(" · ") :
    "No matching fields on this component.";
}

const nativeTargetKey = field => JSON.stringify([field.target, field.path[0]]);
const nativeFieldKey = field => JSON.stringify([field.view, field.target, field.path]);
function nativeTargetName(field) {
  const [shape, ownerName] = Array.isArray(field.identity) ? field.identity : [];
  const role = field.path[0];
  if (role === "SeriesParams" && ownerName) return ownerName + (shape ? " (" + shape + ")" : "");
  if (role === "TitleParams") return "Chart title";
  if (role === "LegendParams") return "Legend";
  if (role === "AxisParams") return [field.target, ownerName, "axis"].filter(Boolean).join(" ");
  if (role === "TypographyParams") return "Document typography";
  return field.target + " (" + role + ")";
}

function scopeChoices(select, choices, label, empty) {
  const prior = select.value;
  select.replaceChildren(new Option(empty, ""), ...[...choices].map(([key, text]) => new Option(text, key)));
  select.value = choices.has(prior) ? prior : "";
  label.hidden = choices.size < 2;
  if (label.hidden) select.value = "";
}

function scopeNativeTargets() {
  const fields = nativeComponent?.fields ?? [];
  const targets = new Map();
  for (const field of fields)
    if (!nativeView.value || nativeView.value === field.view)
      targets.set(nativeTargetKey(field), nativeTargetName(field));
  scopeChoices(nativeTarget, targets, byId("native-target-label"), "All targets");
  byId("native-scope").hidden = byId("native-view-label").hidden && byId("native-target-label").hidden;
  filterNativeFields();
}

function filterNativeFields() {
  const query = nativeSearch.value.toLowerCase().trim().split(/\s+/);
  const previous = nativeField.value === "" ? undefined : nativeFields[Number(nativeField.value)];
  const precedingKey = previous && nativeFieldKey(previous);
  let restore, count = 0;
  const groups = new Map();
  for (const [index, field] of (nativeComponent?.fields ?? []).entries()) {
    if (nativeView.value && nativeView.value !== field.view ||
        nativeTarget.value && nativeTarget.value !== nativeTargetKey(field)) continue;
    const name = field.path.slice(1).join(" → ");
    const group = [field.view, field.target, field.path[0]].filter(Boolean).join(" · ");
    if (!query.every(term => (group + " " + name + " " + nativeTargetName(field)).toLowerCase().includes(term))) continue;
    if (precedingKey && precedingKey === nativeFieldKey(field)) restore = String(index);
    if (!groups.has(group)) {
      const options = document.createElement("optgroup");
      options.label = group;
      groups.set(group, options);
    }
    groups.get(group).append(new Option(name, String(index)));
    count++;
  }
  nativeFields = nativeComponent?.fields ?? [];
  nativeField.replaceChildren(...groups.values());
  if (restore !== undefined) nativeField.value = restore;
  nativeField.disabled = count === 0;
  const filtered = Boolean(nativeSearch.value.trim() || nativeView.value || nativeTarget.value);
  byId("native-clear-filters").hidden = !filtered;
  byId("native-search-count").textContent = filtered
    ? count + " of " + nativeFields.length + " properties"
    : "";
  nativeFieldInput();
}

function nativeOperationLabel(operation) {
  return [operation.view, operation.target, operation.path.join(" → ")].filter(Boolean).join(" · ");
}

function showNativeComponent(info) {
  nativeComponent = info;
  byId("native-heading").textContent = info.title;
  byId("native-source").value = info.source;
  byId("native-overrides").textContent = info.operations.length ?
    info.operations.map(nativeOperationLabel).join(", ") : "No visual overrides.";
  byId("native-resolve").hidden = info.operations.length < 2;
  byId("native-drop-override").replaceChildren(...info.operations.map((operation, index) =>
    new Option(nativeOperationLabel(operation), String(index))));
  const views = new Map(info.fields.filter(field => field.view !== undefined).map(field => [field.view, field.view]));
  scopeChoices(nativeView, views, byId("native-view-label"), "All views");
  scopeNativeTargets();
}

async function openNative(id) {
  await pending;
  nativeComponent = null;
  nativeSnapshot = {token, board: boardKey};
  nativeProblem.textContent = "";
  nativeSearch.value = nativeView.value = nativeTarget.value = "";
  nativeField.replaceChildren();
  byId("native-heading").textContent = id ? "Native component" : "Build native component";
  byId("native-create-fields").hidden = !!id;
  byId("native-edit-fields").hidden = byId("native-apply").hidden = true;
  byId("native-title").value = "";
  byId("native-message").textContent = id ? "Loading component properties…" : "";
  nativeEditor.showModal();
  if (id) {
    try {
      const snapshot = nativeSnapshot;
      const info = await window.studio.inspectNativeComponent(id, snapshot.token, snapshot.board);
      if (!nativeEditor.open || nativeSnapshot !== snapshot) return;
      showNativeComponent(info);
      byId("native-edit-fields").hidden = byId("native-apply").hidden = false;
      nativeSearch.focus();
    } catch (error) { nativeProblem.textContent = error.message; }
    finally { byId("native-message").textContent = ""; }
  }
}

async function changeNative(operation) {
  if (nativePending) return;
  nativePending = true;
  nativeProblem.textContent = "";
  byId("native-edit-fields").disabled = byId("native-create-fields").disabled = true;
  nativeEditor.setAttribute("aria-busy", "true");
  byId("native-apply").disabled = true;
  byId("native-message").textContent = operation.mode === "edit" ? "Applying change…" : "Building component…";
  try {
    const result = await window.studio.applyNativeComponent(operation, nativeSnapshot.token, nativeSnapshot.board);
    if (!result) {
      byId("native-message").textContent = "";
      return;
    }
    await receive(result.state);
    if (result.previewTrusted && !mountedBoard) await viewBoard();
    nativeSnapshot = {token, board: boardKey};
    byId("native-create-fields").hidden = true;
    byId("native-edit-fields").hidden = byId("native-apply").hidden = false;
    showNativeComponent(result.inspection);
    if (operation.mode === "create") nativeSearch.focus();
    byId("native-message").textContent = "Component updated. Save project to keep the change.";
    status("Native component updated.");
  } catch (error) {
    byId("native-message").textContent = "";
    nativeProblem.textContent = error.message;
  } finally {
    nativePending = false;
    byId("native-edit-fields").disabled = byId("native-create-fields").disabled = false;
    nativeEditor.removeAttribute("aria-busy");
    byId("native-apply").disabled = nativeField.value === "";
  }
}

nativeEditor.addEventListener("cancel", event => { if (nativePending) event.preventDefault(); });
nativeEditor.querySelector("form").addEventListener("submit", event => { if (nativePending) event.preventDefault(); });
byId("native-clear-filters").onclick = () => {
  nativeSearch.value = nativeView.value = nativeTarget.value = "";
  scopeNativeTargets();
  nativeSearch.focus();
};
nativeSearch.oninput = nativeTarget.onchange = filterNativeFields;
nativeView.onchange = scopeNativeTargets;
nativeField.onchange = nativeFieldInput;
byId("native-author").onclick = () => openNative();
byId("native-build").onclick = () => {
  const title = byId("native-title").value.trim();
  if (title) changeNative({mode: "create", kind: byId("native-kind").value, title});
  else nativeProblem.textContent = "Enter a panel title.";
};
byId("native-apply").onclick = () => {
  const field = (nativeField.value === "" ? undefined : nativeFields[Number(nativeField.value)]), input = byId("native-value");
  if (!field) return;
  try {
    const value = collectionValue ? collectionValue() : byId("native-null").checked ? null :
      input.dataset.string === "true" ? input.value : input.type === "number" ? finiteInput(input) : JSON.parse(input.value);
    if (field.current.present && nativeJSON(value) === nativeJSON(field.current.value)) {
      nativeProblem.textContent = "";
      byId("native-message").textContent = "This property already has that value.";
      return;
    }
    changeNative({mode: "edit", id: nativeComponent.id, receipt: nativeComponent.receipt,
      change: {target: field.target, path: field.path, value, ...(field.view === undefined ? {} : {view: field.view})}});
  } catch (error) {
    nativeProblem.textContent = collectionValue ? error.message :
      'Enter a value of the indicated type. Put quotes around text when multiple types are supported.';
  }
};
for (const [id, resolution] of [["native-rebuild", "replay"], ["native-replace", "source"]]) {
  byId(id).onclick = () => changeNative({mode: "rebuild", id: nativeComponent.id, receipt: nativeComponent.receipt, resolution});
}
byId("native-rebuild-without").onclick = () => changeNative({
  mode: "rebuild", id: nativeComponent.id, receipt: nativeComponent.receipt,
  discard: [Number(byId("native-drop-override").value)],
});
byId("native-export").onclick = async () => {
  try {
    const path = await window.studio.exportAuthoredComponent(nativeComponent.id, nativeSnapshot.token, nativeSnapshot.board);
    if (path) status("Exported native component to " + path);
  } catch (error) { nativeProblem.textContent = error.message; }
};

const boardSettings = byId("board-settings"), boardPanel = byId("board-panel");
const boardTitle = byId("board-panel-title"), boardHeight = byId("board-panel-height");
const boardProblem = byId("board-problem"), boardApply = byId("board-apply");
const boardCancel = byId("board-cancel");
let boardPanelRequest = 0, boardEditPending = false, editingBoard;
let columnSettings = new Map(), savedParagraph;
const tableColumn = byId("board-column");
const tableHeader = byId("board-header");
const tableDigits = byId("board-digits");
const tableWidth = byId("board-column-width");
const tableAlign = byId("board-column-align");
const tableNumberFormat = byId("board-number-format");
const tableNumberFields = [...tableNumberFormat.querySelectorAll("[data-table-format]")];
tableColumn.onchange = () => {
  const settings = columnSettings.get(tableColumn.value);
  tableHeader.value = "";
  tableDigits.value = "";
  tableWidth.value = "";
  tableAlign.value = "";
  tableHeader.placeholder = settings?.label ?? "Keep current";
  tableDigits.placeholder = settings?.digits == null ? "Keep current" : String(settings.digits);
  tableWidth.placeholder = settings?.width == null ? "Keep current" : String(settings.width);
  tableAlign.options[0].textContent = settings?.align ? "Keep " + settings.align : "Keep current";
  const panel = boardPanels.find(item => item.id === boardPanel.value);
  const linked = settings && panel?.key_column != null &&
    [settings.name, settings.label].includes(panel.key_column);
  tableHeader.disabled = !settings || linked;
  tableDigits.disabled = !settings?.numeric || linked;
  tableWidth.disabled = tableAlign.disabled = !settings;
  tableNumberFormat.hidden = !settings?.numeric || linked;
  tableNumberFormat.open = false;
  for (const select of tableNumberFields) {
    select.value = "";
    const previous = settings?.[select.dataset.tableFormat];
    select.options[0].textContent = previous == null ? "Keep current" : previous ? "Keep on" : "Keep off";
    select.disabled = tableNumberFormat.hidden;
  }
  byId("board-column-hint").textContent = linked
    ? "This column links selections. You can change its width and alignment."
    : settings && !settings.numeric ? "Decimal places apply to numeric columns." : "";
};
const boardSource = byId("board-source"), boardSourceLanguage = byId("board-source-language");
const boardSourceCode = byId("board-source-code"), boardSourceStatus = byId("board-source-status");
let boardSourceRequest = 0;
async function refreshBoardSource() {
  const request = ++boardSourceRequest;
  const snapshot = editingBoard;
  if (!boardSource.open || !snapshot || snapshot.stale) return;
  boardSourceCode.value = "";
  boardSourceStatus.textContent = "Reading source…";
  try {
    const source = await window.studio.readAuthoredSource(
      boardPanel.value, boardSourceLanguage.value, snapshot.token, snapshot.artifacts);
    if (request !== boardSourceRequest || !boardSettings.open || snapshot.stale) return;
    boardSourceCode.value = source;
    boardSourceStatus.textContent = "";
  } catch (error) {
    if (request === boardSourceRequest && boardSettings.open) boardSourceStatus.textContent = error.message;
  }
}
boardSource.ontoggle = boardSourceLanguage.onchange = refreshBoardSource;
byId("board-component-export").onclick = async () => {
  if (boardEditPending || !editingBoard || editingBoard.stale) return;
  const snapshot = editingBoard;
  try {
    const result = await window.studio.exportAuthoredComponent(boardPanel.value, snapshot.token, snapshot.artifacts);
    if (result && editingBoard === snapshot && boardSettings.open) boardSourceStatus.textContent = "Exported to " + result;
  } catch (error) { boardSourceStatus.textContent = error.message; }
};
byId("board-open-native").onclick = () => {
  const id = boardPanel.value;
  boardSettings.close();
  return openNative(id);
};
boardPanel.onchange = async () => {
  if (editingBoard?.stale) return;
  const request = ++boardPanelRequest;
  const panel = boardPanels.find(item => item.id === boardPanel.value);
  if (!panel) return;
  const authored = boardAssets.has(panel.id + "-authoring.json");
  const sourceAuthored = boardAssets.has(panel.id + "-native-authoring.json");
  byId("board-open-native").hidden = !sourceAuthored;
  boardSourceRequest++;
  boardSourceCode.value = boardSourceStatus.textContent = "";
  boardSource.hidden = !authored || !boardAssets.has(panel.id + ".py");
  boardSource.open = false;
  const index = boardPanels.indexOf(panel);
  byId("board-earlier").disabled = index <= 0;
  byId("board-later").disabled = index >= boardPanels.length - 1;
  byId("board-remove").hidden = !authored && !sourceAuthored;
  byId("board-duplicate").hidden = !authored && !sourceAuthored;
  byId("board-open-plot").hidden = !authored || panel.kind !== "plot";
  byId("board-open-table").hidden = !authored || panel.kind !== "table";
  byId("board-open-text").hidden = !authored || panel.kind !== "text";
  boardPlacement.open = false;
  boardPlacement.hidden = false;
  boardPlace.disabled = true;
  boardTitle.value = panel.title;
  boardHeight.value = panel.height;
  const hasArchive = !sourceAuthored && boardAssets.has(panel.source?.replace(/\.html$/, ".json"));
  const hasTextArchive = panel.kind === "text" && hasArchive && !authored;
  const hasTableArchive = panel.kind === "table" && hasArchive;
  const hasRPlot = !sourceAuthored && boardAssets.has(panel.source?.replace(/[.]html$/, ".rds")) &&
    boardAssets.has(panel.source + "/manifest.json") && boardAssets.has(panel.source + "/index.html");
  byId("board-chart-fields").hidden = panel.kind !== "plot" || authored || !(hasArchive || hasRPlot);
  for (const field of ["chart-theme", "chart-title", "chart-title-visibility", "chart-grid-top", "x-axis-label", "y-axis-label", "series-color", "legend"]) {
    byId("board-" + field).value = "";
  }
  for (const field of ["column", "header", "digits", "column-width", "column-align"]) {
    byId("board-" + field + "-field").hidden = !hasTableArchive;
    byId("board-" + field).value = "";
  }
  byId("board-text-fields").hidden = !hasTextArchive;
  byId("board-paragraph-hint").hidden = panel.kind !== "text" || hasTextArchive || authored;
  savedParagraph = undefined;
  const paragraphField = byId("board-paragraph"), textSize = byId("board-text-size");
  for (const field of [paragraphField, byId("board-text-align"), textSize]) field.value = "";
  textSize.placeholder = "Keep current";
  byId("board-text-align").options[0].textContent = "Keep current";
  boardProblem.textContent = "";
  columnSettings.clear();
  tableColumn.replaceChildren(new Option(hasTableArchive ? "Loading columns..." : "Choose a column", ""));
  tableColumn.disabled = true;
  tableColumn.onchange();
  if (hasTextArchive) {
    try {
      const info = await window.studio.textPanelParagraph(panel.id, editingBoard.token, editingBoard.artifacts);
      if (request !== boardPanelRequest || !boardSettings.open || editingBoard.stale || !info) return;
      if (!/[\r\n]/.test(info.text) && info.text.length <= paragraphField.maxLength) {
        if (!paragraphField.value) paragraphField.value = info.text;
        savedParagraph = info.text;
      }
      if (info.size != null) textSize.placeholder = String(info.size);
      const textAlign = byId("board-text-align");
      textAlign.options[0].textContent = info.align ? "Keep " + info.align : "Keep current";
    } catch (error) {
      if (request === boardPanelRequest && boardSettings.open && !editingBoard.stale)
        boardProblem.textContent = error.message;
    }
    return;
  }
  if (!hasTableArchive) return;
  try {
    const columns = await window.studio.tablePanelColumns(panel.id, token);
    if (request !== boardPanelRequest || !boardSettings.open || editingBoard.stale) return;
    columnSettings = new Map(columns.map(item => [item.name, item]));
    tableColumn.replaceChildren(new Option("Choose a column", ""), ...columns.map(({name, label}) =>
      new Option(name === label ? name : label + " (" + name + ")", name)));
    tableColumn.disabled = false;
  } catch (error) {
    if (request !== boardPanelRequest || !boardSettings.open || editingBoard.stale) return;
    tableColumn.replaceChildren(new Option("Columns unavailable", ""));
    boardProblem.textContent = error.message;
  }
};
const boardPlacement = byId("board-placement"), boardPlace = byId("board-place");
const geometryInputs = Object.fromEntries(["x", "y", "width", "height"].map(key => [key, byId("board-place-" + key)]));
boardPlacement.ontoggle = async () => {
  if (!boardPlacement.open || !editingBoard || editingBoard.stale) return;
  const position = boardPanel.value, snapshot = editingBoard;
  boardPlace.disabled = true;
  for (const input of Object.values(geometryInputs)) input.value = "";
  try {
    const g = await window.studio.boardPanelGeometry(position, snapshot.token, snapshot.artifacts);
    if (!boardPlacement.open || position !== boardPanel.value || snapshot !== editingBoard || snapshot.stale) return;
    for (const [key, input] of Object.entries(geometryInputs)) input.value = g ? g[key] : "";
    if (g) boardPlace.disabled = false;
    else boardProblem.textContent = "Use DiagramEngine to move a panel placed inside a group.";
  } catch (error) { boardProblem.textContent = error.message; }
};
boardPlace.onclick = async () => {
  if (boardEditPending || editingBoard.stale) return;
  const inputs = Object.values(geometryInputs);
  if (inputs.some(input => !input.value || !input.checkValidity())) {
    boardProblem.textContent = "Enter a valid position and dimension for each field.";
    return;
  }
  boardEditPending = true;
  const snapshot = editingBoard;
  const geometry = Object.fromEntries(Object.entries(geometryInputs).map(([key, input]) => [key, input.valueAsNumber]));
  const locked = [boardPlace, boardApply, boardCancel, byId("board-inputs"), ...inputs];
  for (const control of locked) control.disabled = true;
  byId("board-order").inert = true;
  boardProblem.textContent = "";
  byId("board-progress").textContent = "Applying panel placementâ€¦";
  try {
    await pending;
    const result = await window.studio.placeBoardPanel(boardPanel.value, geometry, snapshot.token, snapshot.artifacts);
    boardSettings.close();
    if (result.state) await receive(result.state);
    status(result.unchanged ? "Panel placement is unchanged." : "Panel placed. Save to keep the layout.");
  } catch (error) { boardProblem.textContent = error.message; }
  finally {
    for (const control of locked) control.disabled = false;
    byId("board-order").inert = false;
    boardApply.disabled = boardPlace.disabled = snapshot.stale;
    boardEditPending = false;
    byId("board-progress").textContent = "";
  }
};

const canvasPlacement = byId("canvas-placement"), placementOutline = byId("canvas-placement-preview");
const placementButtons = ["move", "resize", "apply", "cancel"].map(action => byId("canvas-" + action));
let canvasDraft;

function closeCanvasPlacement(restoreFocus = true) {
  canvasDraft = null;
  canvasPlacement.hidden = true;
  for (const button of placementButtons) button.disabled = false;
  if (restoreFocus && panelFocus && mountedBoard) {
    const {id, type} = panelFocus;
    panelFocus = undefined;
    selectBoardPanel(id, type);
  } else if (restoreFocus) byId("edit-publication").focus();
}

function drawCanvasPlacement(draft) {
  if (canvasDraft !== draft) return;
  const {geometry: initial, bounds, scale, geometryDraft: g} = draft;
  const x = bounds.left + (g.x - initial.x) * scale.x;
  const y = bounds.top + (g.y - initial.y) * scale.y;
  Object.assign(placementOutline.style, {left: x + "px", top: y + "px",
    width: g.width * scale.x + "px", height: g.height * scale.y + "px"});
  const move = byId("canvas-move"), resize = byId("canvas-resize");
  const tools = canvasPlacement.querySelector(".canvas-placement-tools");
  const grip = (button, left, top) => {
    const width = button.offsetWidth, height = button.offsetHeight;
    const x = Math.max(2, Math.min(left, canvasPlacement.clientWidth - width - 2));
    if (x + width > tools.offsetLeft && top < tools.offsetTop + tools.offsetHeight)
      top = tools.offsetTop + tools.offsetHeight + 6;
    const y = Math.max(2, Math.min(top, canvasPlacement.clientHeight - height - 2));
    Object.assign(button.style, {left: x + "px", top: y + "px"});
  };
  grip(move, x + 6, y + 6);
  grip(resize, x + g.width * scale.x - resize.offsetWidth - 6,
    y + g.height * scale.y - resize.offsetHeight - 6);
  move.setAttribute("aria-label", "Move panel, X " + Math.round(g.x) + ", Y " + Math.round(g.y));
  resize.setAttribute("aria-label", "Resize panel, width " + Math.round(g.width) + ", height " + Math.round(g.height));
  for (const [axis, side] of [["x", "left"], ["y", "top"]]) {
    const line = byId("canvas-guide-" + axis);
    line.hidden = draft.guide?.[axis] === undefined;
    if (!line.hidden) line.style[side] = draft.guide[axis] + "px";
  }
}

function adjustCanvasPlacement(draft, initial, action, dx, dy, fine, pointer = false) {
  const bounded = (value, delta, min, max) => delta === 0 ? value :
    Math.min(max, Math.max(min, fine ? value + Math.round(delta) : Math.round((value + delta) / 8) * 8));
  const next = {...initial};
  if (action === "move") {
    next.x = bounded(initial.x, dx, 0, 12000);
    next.y = bounded(initial.y, dy, 0, 12000);
  } else {
    next.width = bounded(initial.width, dx, 120, 4000);
    next.height = bounded(initial.height, dy, 100, 1600);
  }
  draft.guide = {};
  if (pointer && !fine) {
    const align = (axis, origin, size, scale, delta, min, max) => {
      if (!delta) return;
      const moving = action === "move";
      const field = moving ? axis : size;
      const start = origin + (initial[axis] - draft.geometry[axis]) * scale;
      const end = start + initial[size] * scale;
      const active = moving ? [start + delta * scale, end + delta * scale] : [end + delta * scale];
      let nearest = 7;
      for (const edge of draft.edges[axis]) for (const position of active) {
        const distance = Math.abs(edge - position);
        const corrected = initial[field] + delta + (edge - position) / scale;
        if (distance < nearest && corrected >= min && corrected <= max) {
          nearest = distance;
          next[field] = corrected;
          draft.guide[axis] = edge;
        }
      }
    };
    align("x", draft.bounds.left, "width", draft.scale.x, dx,
      action === "move" ? 0 : 120, action === "move" ? 12000 : 4000);
    align("y", draft.bounds.top, "height", draft.scale.y, dy,
      action === "move" ? 0 : 100, action === "move" ? 12000 : 1600);
  }
  draft.geometryDraft = next;
  if (!draft.scheduled) {
    draft.scheduled = requestAnimationFrame(() => {
      draft.scheduled = 0;
      drawCanvasPlacement(draft);
    });
  }
}

async function beginCanvasPlacement() {
  const snapshot = editingBoard;
  const id = boardPanel.value;
  if (!snapshot || snapshot.stale || boardEditPending) return;
  try {
    const measured = await window.studio.boardPanelBounds(id, snapshot.token, snapshot.artifacts);
    if (snapshot !== editingBoard || snapshot.stale || !boardSettings.open || id !== boardPanel.value) return;
    if (!measured || measured.bounds.width <= 0 || measured.bounds.height <= 0) {
      boardProblem.textContent = "Canvas placement needs the visible wide board and a top-level panel. Numeric placement is available here.";
      return;
    }
    const {bounds, geometry, peers} = measured;
    const edges = {
      x: peers.flatMap(peer => [peer.left, peer.left + peer.width]),
      y: peers.flatMap(peer => [peer.top, peer.top + peer.height]),
    };
    const frame = boardFrame.getBoundingClientRect();
    const scale = {x: bounds.width / geometry.width, y: bounds.height / geometry.height};
    if (!Object.values(scale).every(value => Number.isFinite(value) && value > 0)) return;
    canvasDraft = {id, snapshot, geometry, bounds, scale, edges, geometryDraft: {...geometry}};
    Object.assign(canvasPlacement.style, {left: frame.left + "px", top: frame.top + "px",
      width: frame.width + "px", height: frame.height + "px"});
    canvasPlacement.hidden = false;
    boardSettings.close();
    drawCanvasPlacement(canvasDraft);
    byId("canvas-move").focus();
  } catch (error) { boardProblem.textContent = error.message; }
}
byId("board-place-canvas").onclick = beginCanvasPlacement;

for (const action of ["move", "resize"]) {
  const handle = byId("canvas-" + action);
  let gesture;
  handle.onpointerdown = event => {
    if (!canvasDraft || !event.isPrimary || event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    gesture = {draft: canvasDraft, origin: canvasDraft.geometryDraft, x: event.clientX, y: event.clientY};
  };
  handle.onpointermove = event => {
    if (!gesture || gesture.draft !== canvasDraft) return;
    const {draft, origin, x, y} = gesture;
    adjustCanvasPlacement(draft, origin, action,
      (event.clientX - x) / draft.scale.x, (event.clientY - y) / draft.scale.y, event.shiftKey, true);
  };
  handle.onpointerup = handle.onlostpointercapture = () => { gesture = null; };
  handle.onpointercancel = () => {
    if (gesture?.draft === canvasDraft) adjustCanvasPlacement(canvasDraft, gesture.origin, action, 0, 0, false);
    gesture = null;
  };
  handle.onkeydown = event => {
    if (!canvasDraft) return;
    const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : 8;
    adjustCanvasPlacement(canvasDraft, canvasDraft.geometryDraft, action, direction[0] * step, direction[1] * step, event.shiftKey);
  };
}

byId("canvas-apply").onclick = async () => {
  const draft = canvasDraft;
  if (!draft || draft.pending) return;
  draft.pending = true;
  for (const button of placementButtons) button.disabled = true;
  status("Applying panel placement…");
  try {
    await pending;
    const result = await window.studio.placeBoardPanel(draft.id, draft.geometryDraft, draft.snapshot.token, draft.snapshot.artifacts);
    if (result.state) await receive(result.state);
    status(result.unchanged ? "Panel placement is unchanged." : "Panel placed. Save to keep the layout.");
  } catch (error) { diagnostic(error); }
  finally { closeCanvasPlacement(); }
};
byId("canvas-cancel").onclick = () => closeCanvasPlacement();
canvasPlacement.onkeydown = event => {
  if (event.key === "Escape" && !canvasDraft?.pending) { event.preventDefault(); closeCanvasPlacement(); }
};
window.addEventListener("resize", () => {
  if (canvasDraft && !canvasDraft.pending) closeCanvasPlacement();
});
canvasPlacement.addEventListener("wheel", event => event.preventDefault(), {passive: false});

for (const action of ["earlier", "later", "duplicate", "remove"]) {
  byId("board-" + action).onclick = async () => {
    if (boardEditPending || !editingBoard || editingBoard.stale) return;
    boardEditPending = true;
    const snapshot = editingBoard;
    const id = boardPanel.value;
    const groups = [byId("board-inputs"), byId("board-order"), boardPlacement, byId("board-actions-footer")];
    for (const group of groups) group.inert = true;
    byId("board-progress").textContent = "Organizing panel…";
    boardProblem.textContent = "";
    try {
      await pending;
      const outcome = await window.studio.organizeBoard(id, action, snapshot.token, snapshot.artifacts);
      if (outcome.cancelled) return;
      boardSettings.close();
      await receive(outcome.state);
      if (outcome.reopen) await viewBoard();
      const message = {remove: "Panel removed. Use Board actions to undo.",
        duplicate: "Panel duplicated.", earlier: "Panel reading order changed.", later: "Panel reading order changed."};
      status(message[action]);
    } catch (error) { boardProblem.textContent = error.message; }
    finally {
      boardEditPending = false;
      for (const group of groups) group.inert = false;
      byId("board-progress").textContent = "";
    }
  };
}
function openBoardSettings(id) {
  boardPanel.replaceChildren(...boardPanels.map(panel => new Option(panel.title + " (" + panel.owner + ")", panel.id)));
  if (id !== undefined) boardPanel.value = id;
  selectBoardPanel(boardPanel.value);
  editingBoard = {token, manifest: JSON.stringify(boardManifest),
    artifacts: boardKey, stale: false};
  boardApply.disabled = false;
  byId("board-order").open = false;
  boardSettings.showModal();
  void boardPanel.onchange();
  boardPanel.focus();
}
const arrangeDialog = byId("board-align-dialog"), arrangeForm = byId("board-align-form");
const arrangePicks = byId("board-align-picks"), arrangeAction = byId("board-align-action");
const arrangeProblem = byId("board-align-problem"), arrangeApply = byId("board-align-apply");
let arranging, arrangingBusy = false;
const chosenPanels = () => [...arrangePicks.querySelectorAll("input:checked")].map(input => input.value);
function refreshArrangeAction() {
  const required = ["horizontal", "vertical"].includes(arrangeAction.value) ? 3 : 2;
  arrangeApply.disabled = chosenPanels().length < required;
  arrangeProblem.hidden = true;
}
byId("board-align").onclick = () => {
  arranging = {expected: token, key: boardKey};
  arrangePicks.replaceChildren(...boardPanels.map(({id, title}) => {
    const label = document.createElement("label"), input = document.createElement("input");
    input.type = "checkbox";
    input.value = id;
    input.checked = layoutPicks.has(id);
    label.append(input, document.createTextNode(title));
    return label;
  }));
  refreshArrangeAction();
  arrangeDialog.showModal();
  arrangePicks.querySelector("input")?.focus();
};
arrangeForm.onchange = refreshArrangeAction;
byId("board-align-cancel").onclick = () => arrangeDialog.close();
arrangeDialog.addEventListener("cancel", event => { if (arrangingBusy) event.preventDefault(); });
arrangeForm.onsubmit = async event => {
  event.preventDefault();
  if (arrangingBusy || arrangeApply.disabled || !arranging) return;
  arrangingBusy = arrangeForm.inert = true;
  const ids = chosenPanels(), action = arrangeAction.value;
  try {
    await pending;
    const {expected, key} = arranging;
    const result = await window.studio.alignBoardPanels(action, ids, expected, key);
    arrangeDialog.close();
    if (result.state) {
      await receive(result.state);
      await viewBoard();
    }
    layoutPicks.clear();
    ids.forEach(id => layoutPicks.add(id));
    refreshLayoutPicks();
    status(result.unchanged ? "The selected panels already match." : "Panels arranged. Save to keep the layout.");
    byId("board-align").focus();
  } catch (error) {
    arrangeProblem.textContent = error.message;
    arrangeProblem.hidden = false;
  } finally {
    arrangingBusy = arrangeForm.inert = false;
  }
};
const pageDialog = byId("board-page-dialog"), pageForm = byId("board-page-form");
const pageName = byId("board-page-name"), pageProblem = byId("board-page-problem");
let pageAction, pageEditSnapshot, pageBusy = false;
function editPage(action) {
  const index = boardPages.findIndex(page => page.id === boardPage);
  pageAction = action;
  pageEditSnapshot = {expected: token, key: boardKey};
  pageName.value = action === "add" ? "Board " + (boardPages.length + 1) : boardPages[index].title;
  byId("board-page-title").textContent = action === "add" ? "Add board page" : "Page settings";
  byId("board-page-order").hidden = action === "add";
  byId("board-page-layout").hidden = action === "add" || !boardPanels.length ||
    !boardPanels.every(panel => boardAssets.has(panel.id + "-authoring.json"));
  pageForm.querySelector('[data-page-action="earlier"]').disabled = index === 0;
  pageForm.querySelector('[data-page-action="later"]').disabled = index === boardPages.length - 1;
  pageForm.querySelector('[data-page-action="remove"]').disabled = boardPages.length === 1;
  pageProblem.textContent = "";
  pageDialog.showModal();
  pageName.focus();
  pageName.select();
}
function updatePageControls() {
  const index = boardPages.findIndex(page => page.id === boardPage);
  byId("board-page-prev").disabled = pageBusy || index <= 0;
  byId("board-page-next").disabled = pageBusy || index < 0 || index >= boardPages.length - 1;
  byId("board-page-select").disabled = pageBusy || boardPages.length < 2;
  byId("board-page-position").textContent = index < 0 ? "" : (index + 1) + " of " + boardPages.length;
}
function stepPage(direction) {
  const index = boardPages.findIndex(page => page.id === boardPage);
  const target = index < 0 ? undefined : boardPages[index + direction];
  if (target) void changePage("select", target.id);
}
async function changePage(action, value) {
  if (pageBusy) return;
  pageBusy = true;
  updatePageControls();
  pageForm.inert = true;
  try {
    const {expected, key} = pageDialog.open ? pageEditSnapshot : {expected: token, key: boardKey};
    await pending;
    const state = action === "layout"
      ? await window.studio.layoutBoard(value, expected, key)
      : await window.studio.changeBoardPage(action, value, expected, key);
    if (state) {
      pageDialog.close();
      await receive(state);
      await viewBoard();
      if (action === "layout") status("Page layout applied. Save to keep it.");
      if (action !== "select") byId("board-page-settings").focus();
    }
  } catch (error) {
    if (pageDialog.open) pageProblem.textContent = error.message;
    else diagnostic(error);
  } finally {
    pageBusy = false;
    pageForm.inert = false;
    byId("board-page-select").value = boardPage;
    updatePageControls();
    if (action === "select") byId("board-page-select").focus();
  }
}
byId("board-page-prev").onclick = () => stepPage(-1);
byId("board-page-next").onclick = () => stepPage(1);
byId("board-new-page").onclick = () => editPage("add");
byId("board-page-settings").onclick = () => editPage("rename");
byId("board-page-select").onchange = event => void changePage("select", event.target.value);
byId("board-page-cancel").onclick = () => pageDialog.close();
pageDialog.addEventListener("cancel", event => { if (pageBusy) event.preventDefault(); });
pageForm.onsubmit = event => { event.preventDefault(); void changePage(pageAction, pageName.value); };
for (const button of pageForm.querySelectorAll("[data-page-action]"))
  button.onclick = () => void changePage(button.dataset.pageAction,
    button.dataset.pageAction === "layout" ? byId("board-layout-choice").value : undefined);
byId("edit-publication").onclick = () => openBoardSettings(activePanel);
boardCancel.onclick = () => boardSettings.close();
boardSettings.addEventListener("cancel", event => {
  if (boardEditPending) event.preventDefault();
});
byId("board-edit-form").onsubmit = async event => {
  event.preventDefault();
  if (boardEditPending || editingBoard.stale) return;
  boardEditPending = true;
  const inputs = byId("board-inputs");
  boardPlacement.inert = byId("board-order").inert = true;
  inputs.disabled = boardApply.disabled = boardCancel.disabled = true;
  boardProblem.textContent = "";
  const snapshot = editingBoard;
  try {
    await pending;
    if (snapshot.stale || snapshot !== editingBoard || !boardSettings.open) return;
    const paragraph = byId("board-paragraph").value, alignment = byId("board-text-align").value;
    const size = byId("board-text-size");
    const textEdit = {};
    if (paragraph !== (savedParagraph ?? "")) textEdit.paragraph = paragraph;
    if (alignment) textEdit.textAlign = alignment;
    if (size.value) textEdit.textSize = size.valueAsNumber;
    const column = byId("board-column").value, header = byId("board-header").value;
    const digits = byId("board-digits");
    const formats = Object.fromEntries(tableNumberFields.filter(field => !field.disabled && field.value)
      .map(field => [field.dataset.tableFormat, field.value === "true"]));
    const tableEdit = header || digits.value || tableWidth.value || tableAlign.value || Object.keys(formats).length
      ? {column, ...formats} : null;
    if (header) tableEdit.header = header;
    if (digits.value) tableEdit.digits = digits.valueAsNumber;
    if (tableWidth.value) tableEdit.width = tableWidth.valueAsNumber;
    if (tableAlign.value) tableEdit.align = tableAlign.value;
    const legend = byId("board-legend").value;
    const chartEdit = Object.fromEntries(Object.entries({
      chartTheme: byId("board-chart-theme").value,
      seriesColor: byId("board-series-color").value,
      chartTitle: byId("board-chart-title").value,
      xAxisLabel: byId("board-x-axis-label").value,
      yAxisLabel: byId("board-y-axis-label").value,
    }).filter(([, value]) => value));
    const titleVisibility = byId("board-chart-title-visibility").value;
    const gridTop = byId("board-chart-grid-top");
    if (titleVisibility) chartEdit.titleVisible = titleVisibility === "show";
    if (gridTop.value !== "") chartEdit.gridTop = gridTop.valueAsNumber;
    if (legend) chartEdit.legendVisible = legend === "show";
    const ownerEdit = Object.keys(chartEdit).length ? chartEdit :
      Object.keys(textEdit).length ? textEdit : tableEdit;
    const args = [boardPanel.value, boardTitle.value, boardHeight.valueAsNumber, ownerEdit, snapshot.token, snapshot.artifacts];
    boardApply.setAttribute("aria-busy", "true");
    byId("board-progress").textContent = "Applying panel settings…";
    const result = await window.studio.updatePublication(...args);
    if (result.cancelled) return;
    boardSettings.close();
    if (result.state) await receive(result.state);
    if (result.unchanged) { status("Panel settings are unchanged."); return; }
    if (result.reopen) status("Panel settings applied. Open View board to review them, then save.");
    else if (result.refreshing) status("Panel settings applied. The viewer is reloading the edited panel. Save to keep the change.");
    else status("Panel settings applied. Save to update the project.");
  } catch (error) { boardProblem.textContent = error.message; }
  finally {
    boardEditPending = false;
    boardApply.removeAttribute("aria-busy");
    byId("board-progress").textContent = "";
    boardPlacement.inert = byId("board-order").inert = false;
    inputs.disabled = boardCancel.disabled = false;
    boardApply.disabled = snapshot.stale;
  }
};
const authoring = {
  workspace: () => ({token, board: boardKey}),
  receive, viewBoard,
  flush: async () => { await flushSource(); await flushVisual(); await flushContext(); },
  announce: status,
};
const openPlot = attachPlotAuthoring(authoring);
const openText = attachTextAuthoring(authoring);
const openTable = attachTableAuthoring(authoring);
byId("board-open-plot").onclick = () => {
  const id = boardPanel.value;
  boardSettings.close();
  openPlot(id);
};
byId("board-open-text").onclick = () => {
  const id = boardPanel.value;
  boardSettings.close();
  openText(id);
};
byId("board-open-table").onclick = () => {
  const id = boardPanel.value;
  boardSettings.close();
  openTable(id);
};
const theme = byId("theme");
function appearance(dark) {
  document.documentElement.dataset.appearance = dark ? "dark" : "light";
  postBoard({type: "studio-appearance", appearance: document.documentElement.dataset.appearance});
  theme.textContent = dark ? "Light appearance" : "Dark appearance";
  theme.setAttribute("aria-pressed", String(dark));
}
appearance(localStorage.getItem("studio-appearance") === "dark");
theme.onclick = () => {
  const dark = theme.getAttribute("aria-pressed") !== "true";
  appearance(dark);
  localStorage.setItem("studio-appearance", dark ? "dark" : "light");
};
window.studio.onSaved(saved => {
  const previous = file;
  file = saved.file;
  token = saved.token;
  activeRevision = saved.revision;
  showSaveState(false);
  if (previous !== file) byId("handoff-result").hidden = true;
  byId("revision").textContent = saved.revision.slice(0, 8);
  showOverrides(saved.operations);
  recentRequest++;
  showRecent(saved.recent);
  status("Ready");
});
window.studio.onProject(state => receive(state).catch(diagnostic));
window.studio.onConflict(diagnostic);
for (const id of ["native-editor", "plot-settings", "table-settings", "text-settings", "board-settings"])
  byId(id).addEventListener("close", () => {
    if (!panelFocus || canvasDraft || document.querySelector("dialog[open]")) return;
    const {id, type} = panelFocus;
    panelFocus = undefined;
    selectBoardPanel(id, type);
  });
window.studio.state().then(async state => {
  await receive(state);
  if (state.openBoard) await viewBoard();
}).catch(diagnostic);
