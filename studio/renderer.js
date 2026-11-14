const byId = id => document.getElementById(id);
const source = byId("source");
const language = byId("language");
const mount = byId("diagram");
let applying = false, dirty = false, file = null, token = null;
let lastSource = "", lastLanguage = "python";
let pending = Promise.resolve();
const status = text => { byId("status").textContent = text; };
const diagnostic = error => status(error.message || String(error));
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
  const text = source.value, lang = language.value, expected = token;
  if (text === lastSource && lang === lastLanguage) return Promise.resolve();
  return queue(async () => {
    await window.studio.source(lang, text, expected);
    lastSource = text;
    lastLanguage = lang;
    dirty = true;
    status("Source saved to recovery");
  });
}
function flushVisual() {
  if (!mount.diagramEngine || applying) return Promise.resolve();
  const raw = nativeJSON(mount.diagramEngine.Save()), expected = token;
  return queue(async () => {
    const changed = await window.studio.visual(raw, expected);
    if (changed) { dirty = true; status("Visual changes saved to recovery"); }
  });
}
async function receive(state) {
  const p = JSON.parse(state.project);
  applying = true;
  try {
    const incoming = JSON.parse(state.diagram);
    if (!mount.diagramEngine) DiagramEngineRuntime.mount(mount, state.diagram);
    else if (mount.diagramEngine.Save().id === incoming.id) {
      const {id, format, version, ...patch} = incoming;
      mount.diagramEngine.Update(patch);
    }
    else mount.diagramEngine.Open(incoming);
    source.value = p.source;
    lastSource = source.value;
    language.value = lastLanguage = p.language;
    file = state.file;
    token = state.token;
    dirty = state.dirty;
    byId("title").textContent = p.title;
    byId("path").textContent = file || "Unsaved project";
    byId("revision").textContent = p.revision.slice(0, 8);
    byId("overrides").textContent = "Visual overrides ? " + p.operations.length;
    byId("operations").textContent = JSON.stringify(p.operations, null, 2);
    byId("override-list").replaceChildren(...p.operations.map((operation, index) => {
      const option = document.createElement("option");
      option.value = index;
      option.textContent = [operation.kind, operation.id, operation.path?.join(".")].filter(Boolean).join(" / ");
      return option;
    }));
    byId("remove-override").disabled = !p.operations.length;
    const recent = await window.studio.recent();
    byId("recent").replaceChildren(new Option("Choose a project", ""), ...recent.map(name => new Option(name, name)));
    status(dirty ? "Unsaved changes ? recovery available" : "Ready");
  } finally { applying = false; }
}
mount.addEventListener("diagramengine:change", () => {
  if (applying) return;
  flushVisual().catch(diagnostic);
});
for (const control of [source, language]) control.addEventListener("input", () => {
  flushSource().catch(diagnostic);
});
for (const button of document.querySelectorAll("button[data-mode]")) button.onclick = () => {
  byId("workspace").dataset.mode = button.dataset.mode;
  for (const item of document.querySelectorAll("button[data-mode]"))
    item.setAttribute("aria-pressed", String(item === button));
};
for (const name of ["new", "open", "save", "export", "build"]) byId(name).onclick = async () => {
  try {
    await flushSource();
    await flushVisual();
    await window.studio[name]();
  } catch (error) { diagnostic(error); }
};
byId("recent").onchange = async event => {
  const name = event.target.value;
  try { if (name) { await flushSource(); await flushVisual(); await window.studio.openRecent(name); } }
  catch (error) { diagnostic(error); }
};
byId("generate").onclick = () => {
  if (source.value.trim() && !confirm("Replace the source editor with code generated from the current diagram?")) return;
  source.value = mount.diagramEngine.Code(language.value);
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
window.studio.onProject(state => receive(state).catch(diagnostic));
window.studio.onConflict(diagnostic);
window.studio.state().then(receive).catch(diagnostic);
