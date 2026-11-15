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
let sourceEnding = "\n", activeDiagram, activeRevision;
let pending = Promise.resolve(), recentRequest = 0;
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
    const item = new Option(labels.filter(value => value === label).length > 1 ? label + " Ã‚Â· " + parent : label, path);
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
byId("export").onclick = () => projectAction("export");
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
function showDiagram() {
  const visual = document.querySelector('button[data-mode="visual"]');
  visual.click();
  visual.focus();
}
let historyPending = false;
function setHistoryControls({undo, redo}) {
  byId("project-undo").disabled = !undo;
  byId("project-redo").disabled = !redo;
}
window.studio.onHistory(setHistoryControls);
async function restoreHistory(direction) {
  if (historyPending || byId("project-" + direction).disabled) return;
  historyPending = true;
  try {
    const expected = token;
    await pending;
    const result = await window.studio.projectHistory(direction, expected);
    await receive(result);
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
const theme = byId("theme");
function appearance(dark) {
  document.documentElement.dataset.appearance = dark ? "dark" : "light";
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
window.studio.state().then(receive).catch(diagnostic);
