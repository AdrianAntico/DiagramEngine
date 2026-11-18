import {basicSetup, EditorView} from "codemirror";
import {Compartment, EditorState} from "@codemirror/state";
import {StreamLanguage, defaultHighlightStyle, HighlightStyle, syntaxHighlighting} from "@codemirror/language";
import {python} from "@codemirror/lang-python";
import {r} from "@codemirror/legacy-modes/mode/r";
import {bindWorkspace} from "./workspace-layout.js";
import {bindCommands} from "./commands.js";

const byId = id => document.getElementById(id);
const syntax = new Compartment();
const appearanceStyle = new Compartment();
let nightMode = document.documentElement.dataset.appearance === "dark";
const nightColors = {"#404740":"#a7c2d9", "#708":"#d5a8ff", "#219":"#b4baff", "#164":"#96dbb6", "#a11":"#ffbc9d", "#e40":"#ffca8a", "#00f":"#91c9ff", "#30a":"#c4afff", "#085":"#85ddc7", "#167":"#8cd9e4", "#256":"#9fcde3", "#00c":"#a8c5ff", "#940":"#e4cd92", "#f00":"#ffa3a3"};
const nightEditor = [EditorView.theme({
  "&": {backgroundColor:"#101b2b",color:"#e2ecf5"},
  ".cm-content": {caretColor:"#67dfd9"}, ".cm-cursor": {borderLeftColor:"#67dfd9"},
  ".cm-gutters": {backgroundColor:"#152233",color:"#9fb2c8",borderColor:"#36495e"},
  ".cm-activeLine, .cm-activeLineGutter": {backgroundColor:"#24374d"},
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {backgroundColor:"#345271"},
  ".cm-selectionMatch": {backgroundColor:"#29435c"},
  ".cm-panels, .cm-tooltip": {backgroundColor:"#182637",color:"#e2ecf5",borderColor:"#36495e"},
  ".cm-textfield": {backgroundColor:"#111b28",color:"#e2ecf5"},
  ".cm-button": {backgroundImage:"none",backgroundColor:"#24374d",color:"#e2ecf5"},
}, {dark:true}), syntaxHighlighting(HighlightStyle.define(defaultHighlightStyle.specs.map(spec=>
  spec.color ? {...spec,color:nightColors[spec.color]||"#e2ecf5"} : spec)))];
const highlight = name => name === "r" ? StreamLanguage.define(r) : python();
const sourceState = (doc, lang) => EditorState.create({
  doc,
  extensions: [
    basicSetup, syntax.of(highlight(lang)), appearanceStyle.of(nightMode ? nightEditor : []), EditorView.lineWrapping,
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
const invalidateCommands = bindCommands(byId("commands-dialog"), byId("commands"), mount,
  () => projectActionPending || historyPending);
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
    const sameWorkspace = !state.opened && file === state.file && token === state.token &&
      incoming.id === activeDiagram && p.revision === activeRevision;
    if (!mount.diagramEngine) DiagramEngineRuntime.mount(mount, state.diagram, {desktopWorkspace: true});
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
    if (byId("reconstruction-review").open) showReconstructionNotes(incoming);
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
  if (!["new", "newSample", "open", "close", "save", "saveAs", "export", "build", "openRecent", "importDiagram"].includes(name)) return;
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
    if ((name === "new" || name === "newSample") && done) showDiagram();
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
for (const name of ["new", "newSample", "open", "save", "saveAs", "build", "importDiagram"])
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
    const result = task === "handoff"
      ? await window.studio.handoff(token, byId("reconstruction-mode").value)
      : await window.studio.adopt(token);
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
const reconstructionNotesPerPage = 25;
let reconstructionReviewId, reconstructionNotesPage = 0;
function showReconstructionNotes(diagram) {
  const list = byId("reconstruction-notes");
  list.replaceChildren();
  if (reconstructionReviewId !== diagram.id) {
    reconstructionReviewId = diagram.id;
    reconstructionNotesPage = 0;
  }
  const notes = [];
  for (const kind of ["nodes", "edges"]) {
    for (const object of diagram[kind]) {
      const note = object.metadata?.reconstructionUncertainty;
      if (typeof note !== "string" || !note.trim() || note.length > 600) continue;
      notes.push({kind, object, note});
    }
  }
  const lastPage = Math.max(0, Math.ceil(notes.length / reconstructionNotesPerPage) - 1);
  reconstructionNotesPage = Math.min(reconstructionNotesPage, lastPage);
  const start = reconstructionNotesPage * reconstructionNotesPerPage;
  const end = Math.min(start + reconstructionNotesPerPage, notes.length);
  byId("reconstruction-note-pages").hidden = lastPage === 0;
  byId("reconstruction-notes-range").textContent = lastPage ? `Notes ${start + 1}–${end} of ${notes.length}` : "";
  byId("reconstruction-notes-previous").disabled = reconstructionNotesPage === 0;
  byId("reconstruction-notes-next").disabled = reconstructionNotesPage === lastPage;
  for (const {kind, object, note} of notes.slice(start, end)) {
    const item = document.createElement("li"), text = document.createElement("p");
    const open = document.createElement("button"), resolve = document.createElement("button");
    const type = kind === "nodes" ? "Node" : "Connection";
    const label = object.label || String(object.id);
    open.textContent = type + ": " + label;
    open.title = type + " ID: " + JSON.stringify(object.id);
    text.textContent = note;
    open.onclick = async () => {
      try {
        const api = mount.diagramEngine;
        if (api.Save().id !== diagram.id) throw Error("Open the current reconstruction review again.");
        const node = kind === "nodes";
        api.Select(node ? [object.id] : [], node ? [] : [object.id]);
        if (!api.Inspect().selection[kind].includes(object.id))
          throw Error("Show and unlock this object's layer to focus it.");
        showDiagram();
        await api.Fit(node ? [object.id] : [], node ? [] : [object.id]);
      } catch (error) { diagnostic(error); }
    };
    resolve.textContent = "Resolve note";
    resolve.setAttribute("aria-label", "Resolve note for " + label);
    resolve.onclick = () => {
      try {
        const api = mount.diagramEngine;
        api._resolveReconstructionNote(kind === "nodes" ? "node" : "edge", object.id, diagram.id, note);
        showReconstructionNotes(api.Save());
        byId("reconstruction-review").querySelector("summary").focus();
      } catch (error) { diagnostic(error); }
    };
    item.append(open, text, resolve);
    list.append(item);
  }
  if (!notes.length) {
    const item = document.createElement("li");
    item.textContent = "No uncertainty notes in the current diagram.";
    list.append(item);
  }
}
for (const [id, delta] of [["reconstruction-notes-previous", -1], ["reconstruction-notes-next", 1]]) {
  byId(id).addEventListener("click", event => {
    reconstructionNotesPage += delta;
    showReconstructionNotes(mount.diagramEngine.Save());
    if (event.currentTarget.disabled) byId("reconstruction-notes-range").focus();
  });
}
byId("reconstruction-review").addEventListener("toggle", event => {
  if (event.currentTarget.open && mount.diagramEngine) showReconstructionNotes(mount.diagramEngine.Save());
});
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
  nightMode = dark;
  document.documentElement.dataset.appearance = dark ? "dark" : "light";
  theme.title = (dark ? "Switch to day mode" : "Switch to night mode") + "; diagram styling and exports stay unchanged";
  theme.setAttribute("aria-pressed", String(dark));
  editor.dispatch({effects:appearanceStyle.reconfigure(dark ? nightEditor : [])});
  window.studio.appearance(dark ? "dark" : "light").catch(diagnostic);
}
appearance(nightMode);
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
mount.addEventListener("diagramengine:save-component", ({detail}) => {
  detail.respond(window.studio.saveComponent(detail.raw));
});
window.studio.onProject(state => {
  invalidateCommands();
  receive(state).catch(diagnostic);
});
window.studio.onConflict(diagnostic);
Promise.all([window.studio.workspacePreferences(), window.studio.state()]).then(([initial, state]) => {
  bindWorkspace({workspace: byId("workspace"), diagram: mount, buttons: document.querySelectorAll("button[data-mode]"),
    editor, initial, persist: value => window.studio.saveWorkspacePreferences(value).catch(diagnostic)});
  return receive(state);
}).catch(diagnostic);
