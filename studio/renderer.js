import {basicSetup, EditorView} from "codemirror";
import {Compartment, EditorState} from "@codemirror/state";
import {StreamLanguage, defaultHighlightStyle, HighlightStyle, syntaxHighlighting} from "@codemirror/language";
import {python} from "@codemirror/lang-python";
import {r} from "@codemirror/legacy-modes/mode/r";
import {bindSourceReview} from "./source-review.js";
import {bindDesignReview} from "./design-review.js";
import {bindDependencyReview} from "./dependency-review.js";
import {bindWorkspace} from "./workspace-layout.js";
import {bindCommands} from "./commands.js";
import {editingContext, proposeEdits, previewExactRequest, verifyPreviewIntent} from "./operator-assist.mjs";
import {extractDiagramGoal} from "./operator-goals.mjs";
import {reviewedReconstructionMetadata} from "../js/reconstruction-review.js";
import {collectReconstructionFindings, findingGroups} from "./reconstruction-findings.js";
import {prepareReviewedRoute} from "./reconstruction-route.js";
import {prepareReviewedOutline, reviewedOutlineRegions} from "./reconstruction-outline.js";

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
  () => !mount.diagramEngine || projectActionPending || historyPending);
document.querySelector(".skip-workspace").addEventListener("click", event => {
  event.preventDefault();
  byId("workspace").focus();
});
import {liveEditor} from "./live-editor.js";
let live=null,liveGeneration;
const liveDialog=byId('live-dialog');
function pauseLive(){live?.pause();}
function notice(message){
  byId('live-state').textContent=message;
  byId('live-toggle').textContent=live?.status().paused?'Resume agent':'Pause agent';
}
async function disconnectLive(){
  pauseLive();
  traceSource=null;
  live=null;
  byId('live-controls').hidden=true;
  await window.studio.liveAccess(false);
  byId('live-start').hidden=false;
}
function selectedImage(){
  return references.find(ref=>ref.id===referenceList.value&&['image/png','image/jpeg','image/webp'].includes(ref.type));
}
let offeredImage;
let traceSource;
const traceDialog=byId('trace-dialog'),traceMode=byId('trace-mode');
function traceSettings(){
  const mode=traceMode.value;
  byId('trace-hint').textContent={
    vision:'Local LLaVA checks extra components, text and line candidates. Experimental. Up to 2048 px. Review all edits.',
    standard:'Trace color boundaries offline. No model, API key or GPU required.',
    ollama:'Local LLaVA and Qwen 2.5 Coder 14B suggest region names and extra detail.',
    cloud:'The provider receives the full file and a planning prompt. Do not send confidential images.'
  }[mode];
  byId('trace-labels-row').hidden=['standard','vision'].includes(mode);
  byId('trace-parts-row').hidden=mode!=='standard';
  byId('trace-cloud').hidden=byId('trace-cloud').disabled=mode!=='cloud';
  byId('trace-consent').checked=false;
  byId('trace-key').value='';
}
traceMode.onchange=traceSettings;
byId('trace-cloud').oninput=e=>{
  if(e.target!==byId('trace-consent'))byId('trace-consent').checked=false;
};
byId('trace-open').onclick=()=>{
  traceDialog.querySelector('form').reset();
  traceSettings();
  byId('trace-name').textContent=traceSource.name;
  traceDialog.returnValue='';
  traceDialog.showModal();
};
traceDialog.onclose=async()=>{
  const mode=traceMode.value, key=byId('trace-key').value;
  byId('trace-key').value='';
  if(traceDialog.returnValue!=='run'||!live)return;
  const target=live;
  byId('trace-open').disabled=true;
  try{
    const bytes=Uint8Array.from(atob(traceSource.content),c=>c.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
    if(target!==live)return;
    const cloud=mode==='cloud'?{endpoint:byId('trace-url').value,model:byId('trace-model').value,
      estimated_usd:byId('trace-cost').valueAsNumber,consent:byId('trace-consent').checked,key}:null;
    notice('Tracing · keep the canvas idle');
    const folder=await window.studio.traceImage({mode,digest,cloud,parts:mode==='standard'&&byId('trace-parts').checked,labelsOnly:['ollama','cloud'].includes(mode)&&byId('trace-labels').checked});
    if(target===live){
      notice(folder?'Drawing ready · save project':'Tracing cancelled');
      if(folder)status('Path index and renders saved in '+folder);
    }
  }catch(error){if(target===live){notice('Stopped · inspect canvas');diagnostic(error);}}
  finally{byId('trace-open').disabled=false;}
};
byId('live-start').onclick=()=>{
  offeredImage=selectedImage();
  byId('live-share').disabled=!offeredImage;
  byId('live-share').checked=false;
  byId('live-image').textContent=offeredImage?.name||'Use File → Import reference before connecting to share an image.';
  liveDialog.returnValue='';
  liveDialog.showModal();
};
byId('live-end').onclick=()=>disconnectLive().catch(diagnostic);
byId('live-path').onclick=()=>window.studio.copyLivePath().then(()=>status('Session path copied.')).catch(diagnostic);
byId('live-toggle').onclick=()=>live.status().paused?live.resume():live.pause();
liveDialog.onclose=async()=>{
  if(liveDialog.returnValue!=='start'||live)return;
  byId('live-start').hidden=true;
  try{
    const {sessionFile,generation}=await window.studio.liveAccess(true);
    liveGeneration=generation;
    const shared=byId('live-share').checked?offeredImage:null;
    traceSource=shared;
    byId('trace-open').hidden=!shared;
    offeredImage=null;
    live=liveEditor({reference:()=>{
      const current=selectedImage();
      return shared&&shared.id===current?.id&&shared.content===current.content?current:null;
    },getApi:()=>mount.diagramEngine,notice,fit:()=>mount.diagramEngine.Fit(),
      settle:()=>visualCommit,blocked:()=>applying||projectActionPending||historyPending||importingDiagram||scene3dVisible||inDraft()||operatorPending||
      document.querySelector('dialog[open]')||mount.diagramEngine._layoutRunning()||
      document.activeElement?.matches('textarea,input,[contenteditable=true]')});
    byId('live-controls').hidden=false;
    byId('live-path').title=sessionFile;
    notice('Agent connected');
  }catch(error){byId('live-start').hidden=false;diagnostic(error);}
};
window.studio.onLiveRequest(async({id,request,expires,generation})=>{
  let result;
  try{
    if(!live||generation!==liveGeneration)throw Error('Disconnected.');
    result=await live.run(request,expires);
  }catch(error){result={error:error.message};}
  await window.studio.liveResult(id,result);
});

let applying = false, importingDiagram = false, file = null, token = null;
let lastSource = "", lastLanguage = "python", lastContext = "";
let sourceEnding = "\n", activeDiagram, activeRevision;
let reconstructionDraft, reconstructionJob, boardFrame, reconstructionBusy = false;
let pending = Promise.resolve(), visualCommit=Promise.resolve(), recentRequest = 0;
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
let scene3dVisible = false, scene3dFrame = 0;
function reportScene3DBounds() {
  if (!scene3dVisible) return;
  cancelAnimationFrame(scene3dFrame);
  scene3dFrame = requestAnimationFrame(() => {
    if (!scene3dVisible) return;
    const rect = byId("visual-pane").getBoundingClientRect();
    window.studio.scene3dBounds({
      x: Math.round(rect.x), y: Math.round(rect.y),
      width: Math.round(rect.width), height: Math.round(rect.height),
    }).catch(() => {});
  });
}
new ResizeObserver(() => reportScene3DBounds()).observe(byId("visual-pane"));
window.addEventListener("resize", reportScene3DBounds);
window.studio.onScene3DVisibility(visible => {
  if (visible && live) pauseLive();
  scene3dVisible = Boolean(visible);
  byId("powerpoint").hidden = scene3dVisible;
  byId("closeScene3D").hidden = !scene3dVisible;
  byId("scene-file").hidden = !scene3dVisible;
  if (scene3dVisible) reportScene3DBounds();
});
window.studio.onSceneFile(({name,path,editable,state})=>{
  byId("scene-name").textContent=name;
  byId("scene-name").title=path;
  byId("scene-state").textContent=state;
  byId("copyScene").hidden=!editable;
});
byId("showSceneFile").onclick=()=>window.studio.showSceneFile().catch(diagnostic);
async function copyScene() {
  if (byId("copyScene").hidden) return status("This HTML scene is read-only. Open its source JSON to edit.");
  try {
    const copy=await window.studio.copyScene();
    if(copy) status("Saved "+copy+". Edits continue in the original scene.");
  } catch(error) { diagnostic(error); }
}
byId("copyScene").onclick=copyScene;
window.studio.onScene3DAlert(detail => {
  if (!detail) {
    byId("workspace-alert").textContent = "";
    return;
  }
  byId("status").textContent = "";
  byId("workspace-alert").textContent = [detail.message, detail.path, detail.code, detail.fix].filter(Boolean).join(" — ");
});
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
  byId("save").toggleAttribute("data-unsaved", unsaved);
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
let hasManifestSource = false;
function manifestRefreshAvailability() {
  byId("refreshManifest").hidden = !hasManifestSource || Boolean(sourceText().trim());
}
function acknowledgeProjectEdit(changed, message) {
  if (!changed) return;
  invalidateAgentDraft();
  showSaveState(true);
  if (message) status(message);
}
function flushSource() {
  const text = sourceText().replaceAll("\n", sourceEnding), lang = language.value, expected = token;
  manifestRefreshAvailability();
  return queue(async () => {
    if (text === lastSource && lang === lastLanguage) return;
    const changed = await window.studio.source(lang, text, expected);
    lastSource = text;
    lastLanguage = lang;
    acknowledgeProjectEdit(changed, "Source saved to recovery");
  });
}
function flushVisual() {
  if (!mount.diagramEngine || applying || importingDiagram) return pending;
  const nativeDiagram = mount.diagramEngine.Save();
  byId("title").textContent = nativeDiagram.title || "Untitled diagram";
  const raw = nativeJSON(nativeDiagram), expected = token;
  return queue(async () => {
    const changed = await window.studio.visual(raw, expected);
    acknowledgeProjectEdit(changed, "Visual changes saved to recovery");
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
  if (live && (state.opened || JSON.parse(state.diagram).id!==activeDiagram)) await disconnectLive();
  const p = JSON.parse(state.project);
  applying = true;
  try {
    const incoming = JSON.parse(state.diagram);
    if(state.opened||incoming.id!==activeDiagram){
      byId("assistant-history").replaceChildren();
      byId("assistant-followup").hidden=true;

      byId("assistant-continue").checked=false;
      byId("assistant-key").value="";
      operatorRequest.value="";
      resetOperatorRequest();
    }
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
    hasManifestSource = state.hasManifestSource;
    manifestRefreshAvailability();
    const contextDraft = sameWorkspace && context.value !== lastContext ? context.value : p.context;
    const draft = reconstructionDraft;
    const retainsReference = draft && p.references.some(ref => ref.id === draft.referenceId);
    if (!sameWorkspace) {
      if (reconstructionJob) stopConversion(true);
      // Keep authored work if another view changes the project. Apply still requires the
      // original staged revision. Opening a different project has its own leave check.
      if (draft && (state.opened || !retainsReference || !hasAuthoredDraftEdits(draft)))
        discardReconstruction(false);
      clearBoardFrame();
      referenceFeedback();
    }
    if (reconstructionDraft && !retainsReference) discardReconstruction(false);
    if (file !== state.file || incoming.id !== activeDiagram) byId("handoff-result").hidden = true;
    activeDiagram = incoming.id;
    activeRevision = p.revision;
    setReferences(p.references, contextDraft);
    const preview = previewDiagram.diagramEngine;
    showReconstructionNotes(preview ? preview.Save() : incoming, preview, state.token);
    lastContext = p.context;
    setHistoryControls(state);
    file = state.file;
    token = state.token;
    showSaveState(state.dirty);
    byId("title").textContent = incoming.title || p.title;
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
    const expected = token, initial = fittingStarter;
    const starterRevision = initial && initial.revision === activeRevision &&
      (!initial.viewport || sameCamera(initial.viewport, detail.viewport)) ? initial.revision : undefined;
    fittingStarter = undefined;
    queue(async () => {
      acknowledgeProjectEdit(await window.studio.viewport(detail.viewport, expected, starterRevision));
    }).catch(diagnostic);
  } else {
    if (!previewDiagram.diagramEngine && byId("workspace").dataset.mode === "reference") refreshReconstructionNotes();
    visualCommit=flushVisual();
    visualCommit.catch(diagnostic);
  }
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
let agentSource;
window.studio.onProjectProgress(message => { if (projectActionPending) status(message); });
const sourceReview = bindSourceReview({nativeJSON, receive, status, diagnostic, prepareAgent:id=>{
  agentSource={id,revision:activeRevision};
  byId("agent-source-note").hidden=false;
  byId("agent-task").value="polish";
  byId("agent-whole").checked=true;
  byId("assistant").click();
  operatorRequest.value="Inspect this source update and improve the layout while retaining its declared relationships.";
  resetOperatorRequest();
}});
const designReview = bindDesignReview({mount, receive, status, diagnostic, prepare: async () => {
  await flushSource();
  await flushVisual();
  await flushContext();
  return token;
}});
const openDependencyReview = bindDependencyReview({
  mount,
  prepare: async () => {
    await pending;
    return [token, activeRevision];
  },
});
byId("dependencies").onclick = () => {
  if (!projectActionPending && !historyPending && !importingDiagram && !document.querySelector("dialog[open]"))
    openDependencyReview();
};
byId("visual-design").onclick = () => {
  if (!projectActionPending && !historyPending && !document.querySelector("dialog[open]")) designReview();
};
let fittingStarter;
const sameCamera = (a, b) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;
async function fitOpenedCanvas(starter = false, focus = null) {
  const diagram = mount.diagramEngine;
  if (!diagram) return;
  const revision = activeRevision;
  const initial = starter ? {revision, viewport:null} : null;
  if (initial) fittingStarter = initial;
  try {
    for (let frame = 0; frame < 8; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (revision !== activeRevision) return;
      const surface = mount.querySelector(".react-flow");
      if (!diagram.flow?.viewportInitialized || !surface?.clientWidth || !surface.clientHeight) continue;
      const before = diagram.flow.getViewport();
      const didFit = focus ? await diagram.Fit(focus.nodes, focus.edges, true) : await diagram.Fit();
      if (!didFit) continue;
      if (initial) {
        const after = diagram.flow.getViewport();
        if (!sameCamera(before, after)) initial.viewport = after;
      }
      await pending;
      return true;
    }
  } finally {
    if (initial && fittingStarter === initial && !initial.viewport) fittingStarter = undefined;
  }
}
const slideChoice=byId("slide-choice");
window.chooseSlideLayout=section=>new Promise(resolve=>{
  const overview=slideChoice.querySelector('[value="overview"]');
  overview.hidden=!section;
  overview.querySelector("span").textContent="Add one detail level for each "+section+".";
  slideChoice.returnValue="";
  slideChoice.addEventListener("close",()=>resolve(slideChoice.returnValue),{once:true});
  slideChoice.showModal();
});
async function projectAction(name, recentPath) {
  if(name==="close" && slideChoice.open) { slideChoice.close(""); return; }
  if (scene3dVisible && ["save","saveAs","export"].includes(name)) return copyScene();
  if (!["new", "newSample", "open", "close", "save", "saveAs", "export", "build", "review-build",
    "openRecent", "openRepository", "refreshManifest", "importDiagram"].includes(name)) return;
  if (projectActionPending || historyPending || document.querySelector("dialog[open]")) return;
  if (["new", "newSample", "open", "close", "openRecent", "openRepository", "importDiagram"].includes(name) &&
      previewDiagram.diagramEngine?._layoutRunning()) {
    diagnostic(Error("Wait for the draft layout to finish or cancel it first."));
    return;
  }
  const outputBlocked = outputUnavailable();
  if (outputBlocked && outputActions.includes(name)) {
    status(outputBlocked);
    const apply = byId("apply-reconstruction");
    if (inDraft() && !apply.disabled) apply.focus({preventScroll:true});
    return;
  }
  projectActionPending = true;
  byId("workspace-alert").textContent = "";
  const building = name === "build" || name === "review-build";
  const opening = ["open", "openRecent", "openRepository", "importDiagram"].includes(name);
  const refreshing = name === "refreshManifest";
  const exporting = name === "export";
  const lockWorkspace = building || opening || exporting || refreshing;
  const workspace = byId("workspace");
  const actionButton = opening ? byId("open") : byId(name);
  const controls = lockWorkspace ? [actionButton, byId("project-undo"), byId("project-redo")] : [];
  if (lockWorkspace) {
    if (workspace.contains(document.activeElement)) actionButton.focus({preventScroll:true});
    workspace.inert = true;
    workspace.setAttribute("aria-busy", "true");
    for (const control of controls) control.setAttribute("aria-disabled", "true");
  }
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    if (building) status("Building diagram. The editor will unlock when the build finishes.");
    if (opening) status(name === "openRepository" ? "Choose a local repository folder." :
      "Choose a project, diagram or technical manifest to open.");
    if (refreshing) status("Choose the updated manifest.");
    if (exporting) status("Choose where to export the diagram.");
    const args = exporting && recentPath?.type ? [recentPath.type,recentPath.codeMode] : building ? [name === "review-build"] : name === "close" ? [token] : name === "openRecent" ? [recentPath] : [];
    const done = await window.studio[building ? "build" : name](...args);
    if (opening && done === "scene3d") {
      status("3D scene open. The current diagram stays loaded.");
      const request = ++recentRequest;
      const paths = await window.studio.recent();
      if (request === recentRequest) showRecent(paths);
    }
    if (exporting) {
      status(done ? "Diagram exported." : "Export cancelled.");
      if (done?.warning) byId("workspace-alert").textContent = done.warning;
    }
    if (opening && !done) status("Open cancelled.");
    if ((name === "new" || name === "newSample") && done) {
      showDiagram();
      if (name === "newSample") await fitOpenedCanvas(true);
    }
    if ((name === "importDiagram" && done) || (opening && (done === "diagram" || done?.manifest))) {
      showDiagram();
      if (done?.manifest) {
        const focused = (done.focus || done.reason !== "scope") && await fitOpenedCanvas(false, done.focus) && done.focus;
        const description = "Opened " + done.manifest + (done.layout === "composed" ?
          " with a visually checked layout." : " as an editable diagram.");
        const hint = focused ? " Showing a source object and its nearby connections. Use Fit to see the whole diagram." :
          (done.reason === "scope" || done.after?.small > 0) ?
          " For dense diagrams, Export diagram offers a reviewed multi-page publication." :
          done.reason === "review-unavailable" ? " Layout review was unavailable. Use Arrange to adjust the imported layout." : "";
        status(description + " Choose Save project to keep it." + hint);
      } else status("Diagram imported into a new project. Choose Save project to keep it.");
    }
    if (building) {
      if (done?.review) {
        sourceReview(done.review);
        status("Review the source build before applying it.");
      } else {
        if (done) await receive(done);
        status(done ? "Build complete. Save to keep the new diagram." : "Build cancelled.");
      }
    }
    if (refreshing) {
      if (done?.review) sourceReview(done.review);
      status(done === "unchanged" ? "The selected manifest matches your current source." :
        done ? "Review the manifest update before applying it." : "Manifest refresh cancelled.");
    }
  } catch (error) { diagnostic(error); }
  finally {
    if (lockWorkspace) {
      workspace.inert = false;
      workspace.removeAttribute("aria-busy");
      for (const control of controls) control.removeAttribute("aria-disabled");
    }
    projectActionPending = false;
  }
}
for (const name of ["new", "newSample", "open", "save", "saveAs", "build", "review-build", "importDiagram",
  "openRepository", "refreshManifest"])
  byId(name).onclick = () => projectAction(name);
byId("powerpoint").onclick = () => projectAction("export",{type:"pptx"});
byId("export").onclick = () => projectAction("export");
const shortcuts = byId("shortcuts-dialog");
const showShortcuts = () => {
  if (!document.querySelector("dialog[open]") && !projectActionPending) shortcuts.showModal();
};
byId("shortcuts").onclick = showShortcuts;
async function openScene3D(sample=false) {
  if (projectActionPending || historyPending || document.querySelector("dialog[open]")) return;
  try {
    byId("workspace-alert").textContent = "";
    const done = await (sample ? window.studio.sampleScene() : window.studio.openScene3D());
    if (done === "scene3d") {
      status("3D scene open. The current diagram stays loaded.");
      const request = ++recentRequest;
      const paths = await window.studio.recent();
      if (request === recentRequest) showRecent(paths);
    } else if (!done) status("Open cancelled.");
  } catch (error) { diagnostic(error); }
}
async function closeScene3D() {
  try {
    await window.studio.closeScene3D();
    status("3D view closed.");
  } catch (error) { diagnostic(error); }
}
byId("openScene3D").onclick = () => { void openScene3D(); };
byId("closeScene3D").onclick = () => { void closeScene3D(); };
window.studio.onCommand(name => {
  if (name === "shortcuts") showShortcuts();
  else if (name === "openScene3D") void openScene3D();
  else if (name === "closeScene3D") void closeScene3D();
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
const referencePreview = byId("reference-preview");
const referenceActualSize = byId("reference-actual-size");
const rasterGuide = byId("raster-connection-guide");
const rasterSource = byId("raster-connection-source");
const rasterTarget = byId("raster-connection-target");
const reviewRasterConnection = byId("review-raster-connection");
const rasterStatus = byId("raster-connection-status");

function setReferenceActualSize(actual) {
  referenceActualSize.setAttribute("aria-pressed", String(actual));
  referencePreview.toggleAttribute("data-actual-size", actual);
  if (actual) {
    referencePreview.setAttribute("role", "region");
    referencePreview.setAttribute("aria-label", "Scrollable reference image");
    referencePreview.tabIndex = 0;
  } else {
    referencePreview.removeAttribute("role");
    referencePreview.removeAttribute("aria-label");
    referencePreview.removeAttribute("tabindex");
  }
  referencePreview.scrollTo(0, 0);
}
referenceActualSize.onclick = () => setReferenceActualSize(!referencePreview.hasAttribute("data-actual-size"));

function showReference() {
  const ref = references.find(item => item.id === referenceList.value);
  const content = document.createElement(!ref ? "p" : ref.type === "text/plain" ? "pre" : "img");
  referencePreview.toggleAttribute("data-empty", !ref);
  if (!ref) content.textContent = "Drop an image here to turn it into an editable diagram.";
  else if (ref.type === "text/plain") content.textContent = ref.content;
  else {
    content.alt = ref.name;
    content.src = "data:" + ref.type + ";base64," + ref.content;
  }
  if (boardFrame && boardFrame.referenceId !== ref?.id) clearBoardFrame();
  referenceActualSize.hidden = content.tagName !== "IMG";
  if (referenceActualSize.hidden || referencePreview.dataset.referenceId !== ref?.id) setReferenceActualSize(false);
  referencePreview.dataset.referenceId = ref?.id ?? "";
  byId("reference-files").hidden = !ref;
  byId("select-reference-file").hidden = references.length < 2;
  const guide = reconstructionDraft?.referenceGuide;
  const guideOpen = rasterGuide.open && !rasterGuide.hidden && guide?.referenceId === ref?.id &&
    !(boardFrame && boardFrameTools.open);
  referencePreview.replaceChildren(guideOpen && content.tagName === "IMG" ? overlayRasterEndpoints(content, guide)
    : boardFrame ? overlayBoardFrame(content,boardFrame) : content);
  byId("remove-reference").disabled = !ref;
  updateReconstructionControls();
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
referenceList.onchange = async () => {
  const selected = referenceList.value, previous = referencePreview.dataset.referenceId;
  if (selected === previous) return;
  if (!await permitDraftAbandonment("reference")) {
    referenceList.value = previous;
    return;
  }
  referenceFeedback();
  clearBoardFrame();
  if (reconstructionDraft) discardReconstruction();
  showReference();
};
function flushContext() {
  const value = context.value, expected = token;
  return queue(async () => {
    if (lastContext === value) return;
    const changed = await window.studio.referenceContext(value, expected);
    lastContext = value;
    acknowledgeProjectEdit(changed, "Reference context saved to recovery");
  });
}
context.addEventListener("change", () => flushContext().catch(diagnostic));
const operatorPanel = byId("operator-panel");
const operatorText = byId("operator-plan");
const operatorPreview = byId("operator-preview");
const operatorApply = byId("operator-apply");
const operatorReview = byId("operator-review");
const operatorStatus = byId("operator-status");
const operatorRequest = byId("operator-request");
const operatorModel = byId("operator-model");
const operatorPropose = byId("operator-propose");
const operatorCancel = byId("operator-cancel");
const operatorAdvanced = byId("operator-advanced");
const operatorStrategy = byId("operator-strategy");
const operatorGoalStatus = byId("operator-goal-status");
const agentProvider = byId("agent-provider");
const agentRun = byId("agent-run");
const agentVision = byId("agent-vision");
const agentCritic = byId("agent-critic");
const agentExport = byId("agent-export");
const agentInspect = byId("agent-inspect");
const agentRequestReview = byId("agent-request-review");
const agentDraftDialog = byId("agent-draft-dialog");
const agentDraftView = byId("agent-draft-view");
let agentPublication;
let agentRunning = false;
let operatorContext, operatorDraft, operatorGoal, operatorPending = false;
function focusAssistantAction() {
  (operatorPanel.open && !agentRun.disabled ? agentRun : byId("assistant")).focus();
}
function clearOperatorPreview(message = "", keepRequestReview = false) {
  operatorDraft = undefined;
  if (!keepRequestReview) {
    agentRequestReview.hidden = true;
    byId("agent-unresolved-requirements").replaceChildren();
    byId("agent-verified-links").replaceChildren();
  }
  agentInspect.hidden = true;
  if (agentDraftDialog.open) agentDraftDialog.close();
  operatorApply.disabled = true;
  operatorPreview.hidden = true;
  operatorPreview.replaceChildren();
  agentExport.hidden=true;
  agentPublication=undefined;
  byId("agent-comparison").hidden = true;
  for (const name of ["agent-before","agent-after"]) {
    const image=byId(name);
    image.hidden=true;
    image.removeAttribute("src");
  }
  operatorStatus.textContent = message;
}
function invalidateAgentDraft(message = "The project changed. Run Assistant again to review a new draft.") {
  if (!operatorDraft?.agentId && agentRequestReview.hidden) return;
  const wasInspecting = agentDraftDialog.open || document.activeElement === agentInspect ||
    agentRequestReview.contains(document.activeElement);
  clearOperatorPreview(message);
  if (wasInspecting) focusAssistantAction();
}
function showAgentRequestReview({components,groups,verified,unresolved}) {
  const listItem = text => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  };
  byId("agent-request-review-summary").textContent =
    `The last request identified ${components} components and ${groups} groups. Your diagram is unchanged.`;
  byId("agent-unresolved-count").textContent =
    `${unresolved.length} ${unresolved.length === 1 ? "requirement needs" : "requirements need"} clarification`;
  byId("agent-unresolved-review").open = true;
  const reviewOrder=[...unresolved].sort((a,b)=>Number(Boolean(b.explanation))-Number(Boolean(a.explanation)));
  byId("agent-unresolved-requirements").replaceChildren(...reviewOrder.map(({text,explanation,suggestion}) => {
    const item = listItem(text);
    if (explanation) {
      const detail=document.createElement("p");
      detail.textContent=explanation;
      item.append(detail);
    }
    if (suggestion) {
      const confirm=document.createElement("button");
      confirm.type="button";
      confirm.textContent="Use "+suggestion.labels.join(", ");
      const start=operatorRequest.value.indexOf(text);
      confirm.disabled=start<0 || start!==operatorRequest.value.lastIndexOf(text) ||
        operatorRequest.value.length-text.length+suggestion.replacement.length>operatorRequest.maxLength;
      confirm.onclick=()=>{
        const current=operatorRequest.value;
        if (current.indexOf(text)!==start || current.lastIndexOf(text)!==start) return;
        operatorRequest.setRangeText(suggestion.replacement,start,start+text.length,"select");
        operatorRequest.dispatchEvent(new Event("input",{bubbles:true}));
        clearOperatorPreview("Updated the named components in your request. Run Assistant to check the revised diagram.");
        operatorRequest.focus();
      };
      item.append(confirm," ");
    }
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit this requirement";
    edit.setAttribute("aria-label", "Edit requirement " + text);
    edit.onclick = () => {
      const start = operatorRequest.value.indexOf(text);
      operatorRequest.focus();
      if (start >= 0 && start === operatorRequest.value.lastIndexOf(text))
        operatorRequest.setSelectionRange(start,start+text.length);
    };
    item.append(" ",edit);
    return item;
  }));
  byId("agent-verified-count").textContent =
    `${verified.length} ${verified.length === 1 ? "connection" : "connections"} stated explicitly`;
  byId("agent-verified-link-review").hidden = !verified.length;
  byId("agent-verified-link-review").open = false;
  byId("agent-verified-links").replaceChildren(...verified.map(({source,target,direction}) => {
    if (direction === "directed") return listItem(`${source} → ${target}`);
    return listItem(`${source} and ${target} (${direction === "bidirectional" ? "both ways" : "undirected"})`);
  }));
  agentRequestReview.hidden = false;
  operatorStatus.textContent = "";
  const heading = byId("agent-request-review-title");
  heading.focus({preventScroll:true});
  heading.scrollIntoView({block:"start"});
}
byId("agent-request-review-edit").onclick = () => operatorRequest.focus();
agentDraftDialog.addEventListener("close", () => {
  if (agentDraftDialog.open) return;
  agentDraftView.diagramEngine?.Destroy();
  if (!agentInspect.hidden && !agentInspect.disabled) agentInspect.focus();
});
agentDraftDialog.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.isComposing || !(event.ctrlKey || event.metaKey) ||
      event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
  const explorer = agentDraftView.querySelector("details.de-reader-content");
  if (!explorer) return;
  event.preventDefault();
  event.stopPropagation();
  explorer.open = true;
  // The native explorer mounts its search after the details toggle.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (agentDraftDialog.open && explorer.isConnected)
      explorer.querySelector('input[type="search"]')?.focus();
  }));
});
agentInspect.onclick = async () => {
  const draft = operatorDraft;
  if ((!draft?.agentId && !draft?.document) || operatorPending || agentInspect.disabled || document.querySelector("dialog[open]")) return;
  agentInspect.disabled = true;
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    if (draft !== operatorDraft) return;
    let raw;
    try {
      if(draft.document){
        const current=mount.diagramEngine.Operator({operation:"inspect"}).context;
        if(Object.keys(current).some(k=>current[k]!==draft.expected[k])){
          clearOperatorPreview("The diagram changed. Preview your request again.");
          return;
        }
        raw=draft.document;
      }else raw=await window.studio.inspectAgent(draft.agentId,token);
    }
    catch (error) {
      const message = operatorMessage(error);
      if (draft === operatorDraft && /^(The preview changed or is stale|The manifest review was replaced)\./.test(message)) {
        invalidateAgentDraft(message);
        focusAssistantAction();
        return;
      }
      throw error;
    }
    if (draft !== operatorDraft || operatorPending || document.querySelector("dialog[open]")) return;
    agentDraftView.diagramEngine?.Destroy();
    agentDraftDialog.showModal();
    const reader = DiagramEngineRuntime.mount(agentDraftView, raw, {mode: "reader", desktopWorkspace: true});
    byId("agent-draft-heading").focus();
    for (let frame = 0; frame < 12; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (!agentDraftDialog.open || agentDraftView.diagramEngine !== reader) break;
      const surface = agentDraftView.querySelector(".react-flow");
      if (reader.flow?.viewportInitialized && surface?.clientWidth && surface.clientHeight && await reader.Fit()) break;
    }
  } catch (error) {
    if (agentDraftDialog.open) agentDraftDialog.close();
    if (draft === operatorDraft) operatorStatus.textContent = operatorMessage(error);
  } finally {
    agentInspect.disabled = false;
    if (!agentDraftDialog.open && !agentInspect.hidden && draft === operatorDraft) agentInspect.focus();
  }
};
function operatorMessage(error) {
  return (error.message || String(error)).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");
}
operatorPanel.addEventListener("toggle", () => {
  if (operatorPanel.open) {
    operatorContext = mount.diagramEngine?.Operator({operation: "inspect"}).context;
    return;
  }
  if (operatorPending) void window.studio.operatorCancel().catch(diagnostic);
  cloudKey.value="";
  operatorContext = undefined;
  operatorGoal = undefined;
  operatorGoalStatus.textContent = "";
  operatorStrategy.textContent = "";
  showOperatorReceipt(null);
  clearOperatorPreview();
});
operatorText.addEventListener("input", () => {
  clearOperatorPreview();
  if (operatorGoal) operatorGoalStatus.textContent = "Preview the revised actions against the same declared requirements.";
});
function showOperatorPreview({context, result}, validation = null, run = null) {
  for (const change of result.changes) {
    const row = document.createElement("li");
    const info=change.after??{};
    const title=document.createElement("span");
    title.textContent=[change.change, change.kind, info.label||JSON.stringify(change.id)].join(" ");
    row.append(title);
    const details=document.createElement("details"),summary=document.createElement("summary");
    summary.textContent="Exact changes";
    details.append(summary);
    for (const field of ["before", "after"]) {
      if (!Object.hasOwn(change, field)) continue;
      const code = document.createElement("code");
      code.textContent = field + " " + nativeJSON(change[field]);
      details.append(code);
    }
    row.append(details);
    operatorPreview.append(row);
  }
  const count = result.changes.length;
  if (!count) { operatorStatus.textContent = "This plan makes no changes."; return; }
  operatorPreview.hidden = false;
  operatorDraft = {expected: context, preview_id: result.preview_id, validation, run, document:result.document};
  agentInspect.hidden=!result.document;
  if(result.document)byId("assistant-local").open=false;
  operatorApply.disabled = false;
  operatorStatus.textContent = `Review ${count} changed ${count === 1 ? "record" : "records"} before applying.`;
}

const route=byId("assistant-route");
const cloudKey=byId("assistant-key");
const chosenModel=()=>route.value==="cloud"?byId("assistant-model").value.trim():
  route.value==="local"?operatorModel.value:"";
const chosenProvider=()=>route.value==="cloud"?"cloud":route.value==="local"?agentProvider.value:"ollama";
function rememberEdit(request){
  const row=document.createElement("p");
  row.textContent="Applied: "+request;
  const history=byId("assistant-history");
  history.append(row);
  while(history.children.length>6)history.firstChild.remove();
  history.scrollTop=history.scrollHeight;
  byId("assistant-followup").hidden=false;
  byId("assistant-continue").checked=false;
  operatorRequest.value="";
}
function refreshOperatorPropose() {
  operatorPropose.disabled = operatorPending || !operatorRequest.value.trim() || operatorRequest.value.length>2000;
  agentRun.hidden=route.value==="cloud";
  for(const field of [route,operatorRequest,operatorModel,byId("assistant-model"),byId("assistant-key"),byId("assistant-endpoint")]){
    field.disabled=operatorPending||(field===operatorModel&&field.options.length<2);
  }
  byId("assistant-forget").disabled=operatorPending;
  byId("assistant-continue").disabled=operatorPending||route.value!=="local";
  byId("assistant-whole-label").hidden=agentRun.hidden;
  byId("agent-task-options").hidden=agentRun.hidden;
  agentRun.disabled = operatorPending || byId("assistant-continue").checked || agentRun.hidden || !operatorRequest.value.trim();
  agentCritic.disabled = operatorPending;
  agentVision.disabled = route.value!=="local" || operatorPending || (!agentCritic.value && operatorModel.selectedOptions[0]?.dataset.vision!=="true");
  operatorCancel.hidden = !operatorPending;
}
operatorCancel.onclick = () => {
  operatorStatus.textContent = "Canceling the request…";
  void window.studio.operatorCancel().catch(diagnostic);
};
function resetOperatorRequest(event) {
  operatorGoal = undefined;
  operatorGoalStatus.textContent = "";
  operatorStrategy.textContent = "";
  showOperatorReceipt(null);
  clearOperatorPreview("", event?.target === operatorRequest);
  refreshOperatorPropose();
}
operatorRequest.addEventListener("input", resetOperatorRequest);
operatorModel.addEventListener("change", resetOperatorRequest);
byId("assistant-forget").onclick=()=>{
  byId("assistant-history").replaceChildren();
  byId("assistant-continue").checked=false;
  byId("assistant-followup").hidden=true;
  resetOperatorRequest();
  operatorRequest.focus();
};
byId("assistant-continue").onchange=resetOperatorRequest;
agentCritic.addEventListener("change", resetOperatorRequest);
operatorAdvanced.addEventListener("change", resetOperatorRequest);
byId("assistant").onclick = () => {
  document.querySelector('button[data-mode="split"]').click();
  operatorPanel.open = true;
  byId("operator-local").open = true;
  operatorRequest.focus();
};
route.onchange=()=>{
  cloudKey.value="";
  byId("assistant-continue").checked=false;
  byId("assistant-local").hidden=route.value!=="local";
  byId("assistant-local").open=route.value==="local";
  byId("assistant-cloud").hidden=route.value!=="cloud";
  byId("assistant-help").textContent=route.value==="native"?
    'Try Add a rectangle labeled "Review" with ID review at root x=100, y=100.':
    "Try: Sketch an approval process with a second review for declined requests.";
  resetOperatorRequest();
  if(route.value==="local"&&!operatorModel.value)byId("operator-models").click();
};
for(const id of ["assistant-model","assistant-endpoint","assistant-key"])byId(id).oninput=resetOperatorRequest;
byId("operator-models").onclick = async () => {
  const button = byId("operator-models");
  button.disabled = true;
  try {
    const provider = agentProvider.value;
    const providers = await window.studio.agentProviders();
    if (providers.length)
      agentProvider.replaceChildren(...providers.map(entry=>new Option(entry.label,entry.id)));
    if (providers.some(entry=>entry.id===provider)) agentProvider.value=provider;
    const models = await window.studio.agentModels(agentProvider.value);
    const selectedOperator=operatorModel.value, selectedCritic=agentCritic.value;
    operatorModel.replaceChildren(new Option("No model", ""), ...models.map(({id,vision}) => {
      const option = new Option(id,id);
      option.dataset.vision = String(vision);
      return option;
    }));
    const vision=models.filter(entry=>entry.vision);
    agentCritic.replaceChildren(new Option("Use the operator model",""),...vision.map(({id})=>new Option(id,id)));
    if (models.some(({id})=>id===selectedOperator)) operatorModel.value=selectedOperator;
    if (vision.some(({id})=>id===selectedCritic)) agentCritic.value=selectedCritic;
    byId("agent-critic-option").hidden=!vision.length;
    operatorModel.disabled = !models.length;
    operatorStatus.textContent = models.length ? "Choose an installed local model." : "No installed local models were found.";
  } catch (error) {
    operatorModel.replaceChildren();
    agentCritic.replaceChildren();
    resetOperatorRequest();
    operatorStatus.textContent = operatorMessage(error);
  }
  finally { button.disabled = false; refreshOperatorPropose(); }
};
agentProvider.addEventListener("change",() => {
  operatorModel.replaceChildren();
  operatorModel.disabled = true;
  agentCritic.replaceChildren(new Option("Use the operator model",""));
  byId("agent-critic-option").hidden=true;
  resetOperatorRequest();
  byId("operator-models").click();
});
byId("agent-source-clear").onclick=()=>{
  agentSource=undefined;
  byId("agent-source-note").hidden=true;
  clearOperatorPreview();
};
window.studio.onAgentProgress(({phase,message,image}) => {
  if (!agentRunning || !operatorPanel.open) return;
  if (typeof message==="string") operatorStatus.textContent=message;
  if (phase==="draft" && typeof image==="string" && image.startsWith("iVBORw0KGgo") && image.length<=700000) {
    const preview=byId("agent-after");
    preview.src="data:image/png;base64,"+image;
    preview.hidden=false;
    const comparison=byId("agent-comparison");
    comparison.hidden=false;
    comparison.open=true;
  }
});
agentRun.onclick = async () => {
  if (operatorPending) return;
  if (agentSource && agentSource.revision!==activeRevision) {
    byId("agent-source-clear").click();
    operatorStatus.textContent="The project changed. Review the updated manifest again.";
    return;
  }
  const payload={request:operatorRequest.value,model:chosenModel(),provider:chosenProvider(),
    whole:byId("agent-whole").checked,vision:agentVision.checked && !agentVision.disabled,
    refineOnly:byId("agent-task").value==="polish",sourceRevision:agentSource?.id??null};
  payload.criticModel=payload.vision ? (agentCritic.value || null) : null;
  clearOperatorPreview("Preparing the agent task…");
  showOperatorReceipt(null);
  operatorPending = agentRunning = operatorReview.disabled = true;
  refreshOperatorPropose();
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    const inspected=mount.diagramEngine.Inspect();
    const result=await window.studio.runAgent(token,{...payload,selection:inspected.selection});
    if (operatorRequest.value!==payload.request || chosenModel()!==payload.model || chosenProvider()!==payload.provider || !operatorPanel.open) {
      clearOperatorPreview();
      return;
    }
    if (result.sourceReview) {
      showAgentRequestReview(result.sourceReview);
      return;
    }
    showOperatorReceipt(result.receipt);
    for (const name of ["before","after"]) {
      const image=byId("agent-"+name);
      if (result[name]) {
        image.src="data:image/png;base64,"+result[name];
        image.hidden=false;
      }
    }
    const comparison=byId("agent-comparison");
    comparison.hidden=!(result.before||result.after);
    comparison.open=true;
    if (result.publicationReady) {
      agentPublication=result.id;
      agentExport.hidden=false;
    }
    if (result.changed) {
      operatorDraft = {agentId:result.id};
      agentInspect.hidden = false;
      operatorApply.disabled=false;
      operatorStatus.textContent=["provider_refused","followup_unavailable"].includes(result.receipt.reason)
        ? "Follow-up inference stopped. Review the last validated draft before applying."
        : result.motionChanged ? "Review the draft and its native Motion changes before applying."
        : result.receipt.warnings?.[0] ?? "Agent draft ready. Inspect it before applying.";
    } else {
      const last=result.receipt.trace.at(-1);
      const layoutStatus={
        coverage_limit:"For this diagram, choose Linked slides with progressively more detail when exporting to editable PowerPoint.",
        motion_protected:"Animated objects keep their authored geometry.",
        incomplete_measurement:"Route or text coverage was incomplete. The current layout is retained.",
        no_safe_improvement:"No measured layout improved readability without a routing or text regression.",
      }[result.receipt.reason];
      operatorStatus.textContent=result.publicationReady ? "The publication draft is ready for review." :
        layoutStatus ??
        (
        last?.code ? last.message :
        "The agent found no applicable change to keep.");
    }
  } catch (error) { clearOperatorPreview(operatorMessage(error)); }
  finally {
    operatorPending = agentRunning = operatorReview.disabled = false;
    refreshOperatorPropose();
  }
};
agentExport.onclick=async () => {
  if (!agentPublication) return;
  agentExport.disabled=true;
  try {
    await flushSource();
    await flushVisual();
    if (await window.studio.exportAgent(agentPublication)) operatorStatus.textContent="Published editable PowerPoint slides.";
  } catch(error) { operatorStatus.textContent=operatorMessage(error); }
  finally { agentExport.disabled=false; }
};
const strategyNames = {
  cloud:"Cloud text preview", deterministic:"Native execution", local:"Local interpretation", reasoning:"Local interpretation with goal checks",
  advanced:"Advanced local interpretation", clarify:"Clarification needed",
};
function showOperatorReceipt(data) {
  const receipt = byId("operator-receipt");
  receipt.hidden = !data;
  byId("operator-receipt-data").textContent = data ? JSON.stringify(data,null,2) : "";
}
async function prepareOperatorRequest() {
  if (operatorPending) return;
  const request = operatorRequest.value, model = chosenModel(), provider = chosenProvider();
  const cloud=provider==="cloud"?{key:cloudKey.value,endpoint:byId("assistant-endpoint").value.trim()}:null;
  cloudKey.value="";
  const mode=route.value;
  const previous=mode==="local"&&byId("assistant-continue").checked?Array.from(byId("assistant-history").children,row=>row.textContent.slice(9)):"";
  const advanced = route.value==="local" && operatorAdvanced.checked && provider==="ollama";
  const draftText = operatorText.value;
  const stillRequested = () => operatorPanel.open && request === operatorRequest.value &&
    mode===route.value && model === chosenModel() && provider===chosenProvider() && (mode!=="local"||!!previous===byId("assistant-continue").checked) &&
    advanced === (route.value==="local" && operatorAdvanced.checked && provider==="ollama") && draftText === operatorText.value;
  const attempts = byId("operator-attempts");
  const attemptsPanel = byId("operator-attempts-panel");
  const started = performance.now();
  let decision, run;
  attempts.replaceChildren();
  attemptsPanel.hidden = true;
  operatorGoalStatus.textContent = "";
  operatorStrategy.textContent = "";
  operatorGoal = undefined;
  showOperatorReceipt(null);
  clearOperatorPreview();
  operatorPending = operatorReview.disabled = true;
  refreshOperatorPropose();
  try {
    const api = mount.diagramEngine, intake = editingContext(api,{allowEmpty:true});
    const intention = extractDiagramGoal(request,intake.context.records);
    if(!intention?.actions && cloud && !model)throw Error("Enter the model ID for your HTTPS endpoint.");
    decision = intention?.actions ? {strategy:"deterministic",reason:"complete_typed_actions"} :
      !intake.context.records.length && api.Inspect().document.nodes.length ? {strategy:"clarify",reason:"missing_selection",
        clarification:"Select the existing objects this request may use, or specify exact new root nodes."} :
      cloud ? {strategy:"cloud",option_id:model,reason:"single_confirmed_request"} :
      model ? await window.studio.operatorSelectStrategy({model,advanced,require_reasoning:!!intention}) :
        {strategy:"clarify",reason:"local_model_missing",clarification:"Choose Local model or Cloud model for free-form instructions."};
    if (!stillRequested()) return;
    operatorStrategy.textContent = strategyNames[decision.strategy];
    run = {schema:"studio_execution_v1",strategy:decision.strategy,reason:decision.reason,model:decision.option_id ?? null,
      requirements:intention?.goal.requirements.length ?? 0, considered:decision.considered ?? [],
      selected_records:intake.context.records.length,native:"unreached",goal:"unverified",
      observed:"unverified",model_calls:0,corrections:0,elapsed_ms:0,input_tokens:null,output_tokens:null};
    if (decision.strategy === "clarify") {
      operatorStatus.textContent = decision.clarification || "Choose a compatible local model or make the request more explicit.";
      return;
    }
    if (decision.strategy !== "deterministic" && (!model || decision.option_id !== model ||
        !["cloud","local","reasoning","advanced"].includes(decision.strategy)))
      throw Error("The strategy did not select the configured local model.");
    operatorGoalStatus.textContent = intention
      ? `Checking ${run.requirements} explicit requirements against the native preview.`
      : "Review the resulting changes. This request has no compiled goal checks.";
    const evaluate = payload => window.studio.operatorCheckIntent(payload);
    const result = decision.strategy === "deterministic" ? await previewExactRequest(api,intake,intention,evaluate) :
      await proposeEdits(api, intake, {request, model,maxAttempts:cloud?1:2,
      intention, guide:{enabled:!intention,goals:intention?2:1},
      evaluate,
      propose: payload => window.studio.operatorPropose({...payload,provider,cloud,previous,
        ...(decision.strategy==="advanced" && {profile:"advanced"})}),
      onAttempt: attempt => {
        run.model_calls = attempt;
        run.corrections = attempt - 1;
        operatorStatus.textContent = cloud?"Waiting for cloud preview...":attempt === 1 ? "Preparing local preview..." : "Checking one corrected proposal...";
      }});
    if (!stillRequested()) return;
    operatorGoal = intention ? {intention,scope:intake.scope,run} : undefined;
    operatorContext = intake.expected;
    for (const {response, feedback, intent} of result.attempts) {
      const row = document.createElement("li"), data = document.createElement("pre");
      const {raw, communication, reasoning, metrics, correction, receipt} = response;
      data.textContent = JSON.stringify({reply: (raw ?? "").slice(0,8000), correction, communication, reasoning, intent, metrics, receipt, feedback}, null, 2);
      row.append(data);
      attempts.append(row);
    }
    for (const [field, metric] of [["input_tokens","prompt_eval_count"],["output_tokens","eval_count"]]) {
      const values = result.attempts.map(({response})=>response.metrics?.[metric] ?? response.receipt?.usage?.[field]);
      if (values.length&&values.every(Number.isFinite)) run[field] = values.reduce((sum,value)=>sum+value,0);
    }
    attemptsPanel.hidden = !result.attempts.length;
    if (result.status === "previewed") {
      run.native = "accepted";
      if (result.validation) run.goal = "satisfied";
      operatorText.value = "[\n"+result.actions.map(action=>"  "+nativeJSON(action)).join(",\n")+"\n]";
      if (result.validation) operatorGoalStatus.textContent = "The staged native diagram satisfies the declared requirements.";
      showOperatorPreview(result.preview,result.validation,run);
      return;
    }
    if (intention) operatorGoalStatus.textContent = "No preview was approved by the goal checks.";
    operatorStatus.textContent = result.question || result.feedback.message;
    run.failure_code = result.feedback?.code ?? "clarification_requested";
    const last = result.attempts.at(-1);
    run.native = result.native ?? last?.native ?? "unreached";
    const report = result.intentReport ?? last?.intent;
    if (report?.status === "contradicted") run.goal = "contradicted";
    const first = report?.diagnostics?.[0];
    if (first?.predicate) {
      run.failed_predicate = first.predicate;
      operatorStatus.textContent = `${first.predicate}. ${operatorStatus.textContent}`;
    }
  } catch (error) {
    if (!stillRequested()) return;
    operatorStatus.textContent = operatorMessage(error);
    if (error.referenceStatus) {
      operatorStrategy.textContent = strategyNames.clarify;
      run = {schema:"studio_execution_v1",strategy:"clarify",reason:error.referenceStatus,
        native:"unreached",goal:"unverified",observed:"unverified",model_calls:0,corrections:0};
    } else if (run) {
      run.failure_code = error.operator?.code ?? "preview_unavailable";
      if (error.operator) run.native = "refused";
    }
  } finally {
    if (run && operatorPanel.open && request === operatorRequest.value &&
        model === chosenModel() && advanced === operatorAdvanced.checked) {
      run.elapsed_ms = Math.round(performance.now()-started);
      showOperatorReceipt(run);
    }
    operatorPending = operatorReview.disabled = false;
    refreshOperatorPropose();
  }
}
operatorPropose.onclick = prepareOperatorRequest;
byId("operator-copy").onclick = async () => {
  try {
    const api = mount.diagramEngine;
    const {result: contract, context} = api.Operator({operation: "discover"});
    const {result: selected} = api.Operator({operation: "inspect_selection"});
    const {result: document} = api.Operator({operation: "inspect"});
    const hasSelection = selected.matches.length > 0;
    const brief = {
      instructions: "Return a JSON action object or an array of actions using the listed fields. Keep identity types exactly. If a target is ambiguous, ask for clarification.",
      document, selected: selected.matches,
      actions: contract.actions,
      types: {...contract.types, style: hasSelection
        ? Object.fromEntries([...new Set(selected.matches.map(record => record.kind))].map(kind => [kind, contract.types.style[kind]]))
        : contract.types.style},
    };
    await navigator.clipboard.writeText(JSON.stringify(brief, null, 2));
    operatorContext = context;
    operatorGoal = undefined;
    operatorGoalStatus.textContent = "";
    clearOperatorPreview("Editing context copied. Paste the proposed actions to preview them.");
  } catch (error) { clearOperatorPreview(operatorMessage(error)); }
};
operatorReview.onclick = async () => {
  if (operatorPending) return;
  operatorPending = operatorReview.disabled = true;
  refreshOperatorPropose();
  clearOperatorPreview();
  const expected = operatorContext, text = operatorText.value, goal = operatorGoal;
  try {
    if (!expected) throw Error("Open a diagram and copy its editing context.");
    const actions = await window.studio.parseOperatorActions(text);
    if (!operatorPanel.open || operatorContext !== expected || operatorText.value !== text || operatorGoal !== goal) return;
    const api = mount.diagramEngine;
    const preview = api.Operator({operation:"preview",expected,actions,include_document:true,
      ...(goal&&{scope:goal.scope,checks:goal.intention.goal.requirements})});
    let validation;
    if (goal) {
      const checked = await verifyPreviewIntent(api,preview,actions,goal.intention,payload=>window.studio.operatorCheckIntent(payload));
      if (!operatorPanel.open || operatorText.value !== text || operatorGoal !== goal) return;
      if (checked.report.status !== "satisfied")
        throw Error(checked.report.diagnostics?.[0]?.message || "The staged edits did not satisfy the declared requirements.");
      validation = checked.validation;
      operatorGoalStatus.textContent = "The staged native diagram satisfies the declared requirements.";
    }
    showOperatorPreview(preview,validation,goal?.run);
  } catch (error) { operatorStatus.textContent = operatorMessage(error); }
  finally { operatorPending = operatorReview.disabled = false; refreshOperatorPropose(); }
};
operatorApply.onclick = async () => {
  if (!operatorDraft || operatorPending) return;
  const draft = operatorDraft;
  const appliedRequest=operatorRequest.value;
  operatorPending = operatorReview.disabled = true;
  refreshOperatorPropose();
  operatorApply.disabled = true;
  try {
    if (draft.agentId) {
      await flushSource();
      await flushVisual();
      await flushContext();
      if (draft !== operatorDraft) return;
      const publication=agentPublication;
      await window.studio.applyAgent(draft.agentId);
      rememberEdit(appliedRequest);
      agentSource=undefined;
      byId("agent-source-note").hidden=true;
      clearOperatorPreview("Agent draft applied. Use Undo to restore the prior diagram.");
      if (publication) {
        agentPublication=publication;
        agentExport.hidden=false;
      }
      return;
    }
    const {context,result} = mount.diagramEngine.Operator({operation: "apply",expected:draft.expected,preview_id:draft.preview_id});
    operatorContext = context;
    await pending;
    if(draft.run)rememberEdit(appliedRequest);
    clearOperatorPreview("Edits applied. Use project Undo to restore the prior diagram.");
    if (draft.validation) {
      const output = byId("operator-goal-status");
      try {
        const report = await window.studio.operatorCheckIntent({...draft.validation,observed:result.facts});
        if (draft.run) {
          draft.run.observed = report.status === "satisfied" ? "exact" : report.status === "contradicted" ? "failed" : "unverified";
          showOperatorReceipt(draft.run);
        }
        output.textContent = report.status === "satisfied" ? "Verified the declared requirements after Apply." :
          "The edit was applied. Review the post-Apply check before continuing.";
      } catch {
        output.textContent = "The edit was applied. Post-Apply verification was unavailable.";
      }
    }
  } catch (error) { clearOperatorPreview(operatorMessage(error)); }
  finally { operatorPending = operatorReview.disabled = false; refreshOperatorPropose(); }
};
byId("remove-reference").onclick = () => {
  if (previewDiagram.diagramEngine?._layoutRunning()) {
    diagnostic(Error("Wait for the draft layout to finish or cancel it first."));
    return;
  }
  const id = referenceList.value, expected = token;
  queue(() => window.studio.removeReference(id, expected)).catch(diagnostic);
};
function showCompare() {
  const compare = document.querySelector('button[data-mode="reference"]');
  if (compare.getAttribute("aria-pressed") !== "true") compare.click();
}
mount.addEventListener("diagramengine:export", event=>void projectAction("export",event.detail));
mount.addEventListener("diagramengine:sample-scene", () => { void openScene3D(true); });
mount.addEventListener("diagramengine:open-image-workspace", () => {
  showCompare();
  byId("paste-reference").focus({preventScroll:true});
});
function referenceFeedback(message = "", error = "") {
  byId("conversion-status").textContent = message;
  byId("conversion-error").textContent = error;
}
async function selectImportedReference(id, expected) {
  if (!references.some(ref => ref.id === id)) {
    const state = await window.studio.state();
    if (state.token !== expected || !JSON.parse(state.project).references.some(ref => ref.id === id)) return false;
    if (!references.some(ref => ref.id === id)) await receive(state);
  }
  if (expected !== token || !references.some(ref => ref.id === id)) return false;
  if (hasAuthoredDraftEdits(reconstructionDraft)) return false;
  referenceList.value = id;
  await referenceList.onchange();
  return true;
}
for (const id of ["import-reference", "add-reference"]) byId(id).onclick = async () => {
  try {
    await pending;
    const existing = new Set(references.map(ref => ref.id));
    const expected = token;
    const count = await window.studio.references(expected);
    if (count) {
      showCompare();
      let added = references.filter(ref => !existing.has(ref.id));
      if (!added.length) {
        const state = await window.studio.state();
        if (state.token !== expected) return;
        added = JSON.parse(state.project).references.filter(ref => !existing.has(ref.id));
      }
      const primary = added.find(ref => ref.type.startsWith("image/")) ?? added[0];
      if (primary && await selectImportedReference(primary.id, expected)) {
        const next = byId("convert-image").disabled ? byId("reference-files").querySelector("summary") :
          byId("convert-image");
        next.focus({preventScroll:true});
      }
      referenceFeedback(hasAuthoredDraftEdits(reconstructionDraft)
        ? "Reference added to Reference files. Your image draft is still open."
        : count === 1 ? "Reference imported." : count + " references imported.");
    } else status("Image selection cancelled.");
  } catch (error) { diagnostic(error); }
};
let pastingReference = false;
async function pasteReference(shortcut = false) {
  if (pastingReference || reconstructionBusy) return;
  pastingReference = true;
  updateReconstructionControls();
  let imported;
  try {
    await pending;
    const expected = token;
    const added = await window.studio.pasteReference(expected, shortcut);
    if (!added) {
      if (!shortcut) {
        showCompare();
        referenceFeedback("", "Copy an image to the clipboard, then choose Paste image.");
      }
      return false;
    }
    showCompare();
    imported = await selectImportedReference(added.id, expected);
    if (imported) referenceFeedback("Image pasted.");
    else if (hasAuthoredDraftEdits(reconstructionDraft))
      referenceFeedback("Image pasted into Reference files. Your image draft is still open.");
  } catch (error) {
    showCompare();
    referenceFeedback("", operatorMessage(error));
  } finally {
    pastingReference = false;
    updateReconstructionControls();
    if (imported) requestAnimationFrame(() => {
      if (!byId("convert-image").disabled) byId("convert-image").focus();
    });
  }
}
for (const id of ["paste-reference", "paste-reference-menu"])
  byId(id).onclick = () => pasteReference();
document.addEventListener("keydown", event => {
  if (reconstructionBusy || !event.isTrusted || event.defaultPrevented || event.isComposing || event.repeat ||
      !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "v" ||
      event.target.closest("input, textarea, select, [contenteditable], dialog[open]") ||
      document.querySelector("dialog[open]")) return;
  event.preventDefault();
  event.stopPropagation();
  const target = event.target, revision = activeRevision, project = token;
  pasteReference(true).then(pasted => {
    if (pasted === false && target.isConnected && project === token && revision === activeRevision) {
      // The canvas owns DiagramEngine fragments. Replay its shortcut when the clipboard holds no image.
      target.dispatchEvent(new KeyboardEvent("keydown", {key:event.key, code:event.code,
        ctrlKey:event.ctrlKey, metaKey:event.metaKey, bubbles:true, cancelable:true}));
    }
  });
}, true);
const workspace = byId("workspace");
window.addEventListener("dragover", event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  const eligible = !reconstructionBusy && !pastingReference && !document.querySelector("dialog[open]");
  event.dataTransfer.dropEffect = eligible ? "copy" : "none";
  workspace.toggleAttribute("data-reference-drop", eligible);
});
window.addEventListener("dragleave", event => {
  if (!event.relatedTarget) workspace.removeAttribute("data-reference-drop");
});
window.addEventListener("drop", async event => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  workspace.removeAttribute("data-reference-drop");
  if (reconstructionBusy || pastingReference || document.querySelector("dialog[open]")) return;
  const files = [...event.dataTransfer.files];
  if (!files.length) return;
  pastingReference = true;
  updateReconstructionControls();
  let imported = false;
  try {
    await pending;
    const expected = token;
    const added = await window.studio.dropReferences(expected, files);
    showCompare();
    imported = await selectImportedReference(added[0].id, expected);
    if (imported) referenceFeedback(added.length === 1 ? "Image added." : added.length + " images added.");
    else if (hasAuthoredDraftEdits(reconstructionDraft))
      referenceFeedback("Added to Reference files. Your image draft is still open.");
  } catch (error) {
    showCompare();
    referenceFeedback("", operatorMessage(error));
  } finally {
    pastingReference = false;
    updateReconstructionControls();
    if (imported) byId("convert-image").focus();
  }
});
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
const reconstructionMode = byId("reconstruction-mode");
const reconstructionProvider = byId("reconstruction-provider");
const reconstructionModel = byId("reconstruction-model");
const checkProposalReference = byId("check-proposal-reference");
const normalizePhotoLighting = byId("normalize-photo-lighting");
const referenceCheckResult = byId("proposal-reference-result");
const previewPanel = byId("reconstruction-preview-panel");
const previewDiagram = byId("reconstruction-preview-diagram");
const editPreview = byId("edit-reconstruction");
const resetPreview = byId("reset-reconstruction-edits");
const review = byId("reconstruction-review");
const providerHelp = {
  raster: "Reads supported boxes, diamonds and ovals on this computer. Check all recognized labels and connectors.",
  ollama: "Studio checks source evidence before asking local Ollama to compare distinct corrections.",
  proposal: "Open a structured JSON proposal from another interpreter. Studio validates the proposal locally.",
};
const boardFramePanel = byId("board-frame-confirmation");
const boardFrameTools = byId("reconstruction-frame-tools");
const boardFramePicker = byId("board-frame-corner");
const boardFrameCorners = ["tl","tr","br","bl"].map(corner=>["x","y"].map(axis=>byId(`board-frame-${corner}-${axis}`)));
const boardFrameSize = ["width","height"].map(axis=>byId(`board-frame-${axis}`));
const boardFrameStatus = byId("board-frame-status");

function enteredCorners() {
  return boardFrameCorners.map(row=>{
    const point = row.map(input=>input.valueAsNumber);
    return point.every((value,axis)=>Number.isFinite(value) && value >= 0 && value <= Number(row[axis].max))
      ? point : null;
  });
}

function sameSuggestedCorners(corners, report) {
  return report.status === "proposed" && corners.every((point, index)=>
    point?.every((value,axis)=>value === report.candidate.corners[index][axis]));
}

function drawBoardFrame(canvas, frame) {
  const {width,height} = frame.report.reference;
  const drawing = canvas.getContext("2d");
  drawing.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
  drawing.clearRect(0,0,width,height);
  const line = canvas.width/width;
  const corners = enteredCorners();
  const complete = corners.every(Boolean);
  canvas.setAttribute("aria-label", sameSuggestedCorners(corners,frame.report) ? "Suggested four-corner board outline"
    : complete ? "Reviewed four-corner board outline" : "Manually placed board corners");
  if (complete) {
    drawing.beginPath();
    for (const [index,[x,y]] of corners.entries()) {
      if (index === 0) drawing.moveTo(x,y);
      else drawing.lineTo(x,y);
    }
    drawing.closePath();
    drawing.lineWidth = 6/line;
    drawing.strokeStyle = "#10242e";
    drawing.stroke();
    drawing.lineWidth = 3/line;
    drawing.strokeStyle = "#43f5dc";
    drawing.stroke();
  }
  for (const [index,point] of corners.entries()) {
    if (!point) continue;
    drawing.beginPath();
    drawing.arc(...point,5/line,0,2*Math.PI);
    drawing.fillStyle = index === boardFramePicker.selectedIndex ? "#ffffff" : "#43f5dc";
    drawing.fill();
    drawing.lineWidth = 2/line;
    drawing.strokeStyle = "#10242e";
    drawing.stroke();
  }
}

function overlayBoardFrame(image,frame) {
  const wrapper = document.createElement("div"), canvas = document.createElement("canvas");
  wrapper.className = "reference-frame";
  const {width,height} = frame.report.reference;
  const scale = Math.min(1,1100/Math.max(width,height));
  canvas.width = Math.max(1,Math.round(width*scale));
  canvas.height = Math.max(1,Math.round(height*scale));
  canvas.setAttribute("role","img");
  wrapper.append(image,canvas);
  drawBoardFrame(canvas,frame);
  image.addEventListener("click", event=>{
    if (boardFrame !== frame || !boardFrameTools.open || reconstructionBusy || !image.naturalWidth) return;
    // object-fit:contain centers the encoded image inside this element.
    // The CSS disables EXIF orientation to match the backend's source pixels.
    const point = referenceImagePoint(image, event, width, height);
    if (!point) {
      boardFrameStatus.textContent = "Click inside the displayed image to place this corner.";
      return;
    }
    const index = boardFramePicker.selectedIndex;
    for (const [axis,value] of point.entries()) boardFrameCorners[index][axis].value = value.toFixed(3);
    boardFrameStatus.textContent = boardFramePicker.value + " corner placed.";
    boardFramePicker.selectedIndex = (index+1) % boardFrameCorners.length;
    drawBoardFrame(canvas,frame);
    updateReconstructionControls();
  });
  return wrapper;
}

function referenceImagePoint(image, event, width, height) {
  const bounds = image.getBoundingClientRect();
  const scale = Math.min(bounds.width / width, bounds.height / height);
  if (!(scale > 0)) return null;
  const x = (event.clientX - bounds.left - (bounds.width - width * scale) / 2) / scale;
  const y = (event.clientY - bounds.top - (bounds.height - height * scale) / 2) / scale;
  return x >= 0 && y >= 0 && x <= width && y <= height ? [x, y] : null;
}

function pickRegion(select, guide) {
  return select.value === "" ? null : guide.regions[Number(select.value)];
}

function redrawRasterGuide() {
  const guide = reconstructionDraft?.referenceGuide;
  const source = guide && pickRegion(rasterSource, guide), target = guide && pickRegion(rasterTarget, guide);
  reviewRasterConnection.disabled = reconstructionBusy || !source || !target || source.id === target.id;
  const caption = source && target && source.id === target.id ? "Choose two different regions."
    : !source ? "Choose the source region." : !target ? "Choose the target region." : "Open the native connection editor to confirm.";
  if (rasterStatus.textContent !== caption) rasterStatus.textContent = caption;
  const overlay = referencePreview.querySelector("canvas[data-raster-endpoints]");
  if (!overlay || !guide) return;
  const context = overlay.getContext("2d");
  context.clearRect(0, 0, overlay.width, overlay.height);
  const {naturalWidth: width, naturalHeight: height} = overlay.previousElementSibling;
  if (!width || !height) return;
  const sx = overlay.width / width, sy = overlay.height / height;
  for (const [region, label, color] of [[source, "Source", "#095583"], [target, "Target", "#9b4514"]]) {
    if (!region) continue;
    const {x, y, width, height} = region;
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.strokeRect(x * sx, y * sy, width * sx, height * sy);
    context.font = "bold 15px system-ui";
    context.textBaseline = "top";
    const left = Math.min(x * sx, overlay.width - 58), top = Math.min(y * sy, overlay.height - 22);
    context.fillStyle = color;
    context.fillRect(left, top, 58, 22);
    context.fillStyle = "#fff";
    context.fillText(label, left + 4, top + 2);
  }
}

function overlayRasterEndpoints(image, guide) {
  const wrapper = document.createElement("div"), canvas = document.createElement("canvas");
  wrapper.className = "reference-frame";
  canvas.dataset.rasterEndpoints = "";
  canvas.setAttribute("aria-hidden", "true");
  image.dataset.pickEndpoint = "";
  wrapper.append(image, canvas);
  const size = () => {
    const {naturalWidth: width, naturalHeight: height} = image;
    if (!width || !height) return;
    const scale = Math.min(1, 1100 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    redrawRasterGuide();
  };
  image.addEventListener("load", size, {once: true});
  if (image.complete) queueMicrotask(size);
  image.onclick = event => {
    if (reconstructionBusy || reconstructionDraft?.referenceGuide !== guide || !rasterGuide.open) return;
    const point = referenceImagePoint(image, event, image.naturalWidth, image.naturalHeight);
    if (!point) return;
    const [x, y] = point;
    const hits = guide.regions.flatMap((region, i) => {
      const dx = 2 * (x - region.x) / region.width - 1, dy = 2 * (y - region.y) / region.height - 1;
      const inside = region.shape === "ellipse" ? dx * dx + dy * dy <= 1
        : region.shape === "diamond" ? Math.abs(dx) + Math.abs(dy) <= 1
        : Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
      return inside ? [i] : [];
    });
    if (hits.length !== 1) {
      rasterStatus.textContent = hits.length ? "More than one region is here. Choose from the lists."
        : "No measured region at this point.";
      return;
    }
    if (rasterSource.value !== "" && rasterTarget.value === "") rasterTarget.value = String(hits[0]);
    else {
      rasterSource.value = String(hits[0]);
      rasterTarget.value = "";
    }
    redrawRasterGuide();
  };
  return wrapper;
}

function showRasterGuide(guide) {
  rasterGuide.hidden = !guide || guide.regions.length < 2;
  rasterGuide.title = guide ? "Reference SHA-256 " + guide.sha256 : "";
  const regions = guide?.regions ?? [];
  for (const [select, prompt] of [[rasterSource, "Choose source"], [rasterTarget, "Choose target"]]) {
    select.replaceChildren(new Option(prompt, ""), ...regions.map((region, i) =>
      new Option((region.label || "Region") + " · " + region.x + ", " + region.y, String(i))));
  }
  if (rasterGuide.hidden) rasterGuide.open = false;
  redrawRasterGuide();
}

rasterGuide.ontoggle = showReference;
rasterSource.onchange = rasterTarget.onchange = redrawRasterGuide;
reviewRasterConnection.onclick = () => {
  const draft = reconstructionDraft, preview = previewDiagram.diagramEngine;
  const guide = draft?.referenceGuide;
  if (!guide || guide.referenceId !== referenceList.value || !preview || reconstructionBusy) return;
  const source = pickRegion(rasterSource, guide), target = pickRegion(rasterTarget, guide);
  if (!source || !target || source.id === target.id) return;
  try {
    if (preview._layoutRunning()) throw Error("Wait for the draft layout to finish or cancel it first.");
    const {nodes} = preview.Save();
    if (!nodes.some(node => node.id === source.id) || !nodes.some(node => node.id === target.id))
      throw Error("A selected region is absent from the current preview.");
    draft.editing = true;
    preview.Mode("author");
    updateReconstructionEditControls();
    if (review.open) refreshReconstructionNotes();
    // Open the native dialog after the initiating keyboard or pointer event.
    requestAnimationFrame(() => {
      if (reconstructionDraft !== draft || previewDiagram.diagramEngine !== preview || reconstructionBusy) return;
      try {
        preview.Select([source.id, target.id], []);
        const add = previewDiagram.querySelector('button[aria-label="Add connection"]');
        if (!add || add.disabled) throw Error("Connection editing is disabled in the current preview.");
        add.click();
      } catch (error) { diagnostic(error); }
    });
  } catch (error) { diagnostic(error); }
};

function refreshBoardFrameOutline() {
  const canvas = referencePreview.querySelector(".reference-frame canvas:not([data-raster-endpoints])");
  if (boardFrame && canvas) drawBoardFrame(canvas,boardFrame);
  updateReconstructionControls();
}

boardFramePanel.addEventListener("input", refreshBoardFrameOutline);
boardFrameTools.addEventListener("toggle", () => {
  if (boardFrame && rasterGuide.open) showReference();
  else updateReconstructionControls();
});

function clearBoardFrame() {
  boardFrame = undefined;
  boardFramePanel.hidden = true;
  boardFrameStatus.textContent = "";
}
function updateReconstructionControls() {
  const compatible = references.some(ref => ref.id === referenceList.value && ref.type.startsWith("image/"));
  reconstructionMode.disabled = reconstructionBusy || reconstructionProvider.value === "ollama";
  byId("reconstruction-ai-critique").disabled = reconstructionBusy;
  reconstructionProvider.disabled = reconstructionBusy;
  referenceList.disabled = reconstructionBusy;
  byId("remove-reference").disabled = reconstructionBusy || !referenceList.value;
  byId("add-reference").disabled = byId("import-reference").disabled = reconstructionBusy || pastingReference;
  const stop = byId("stop-conversion");
  stop.hidden = !reconstructionJob || reconstructionJob.abandoned || reconstructionJob.finishing;
  stop.disabled = Boolean(reconstructionJob?.stopping);
  stop.textContent = reconstructionJob?.stopping ? "Stopping…" :
    reconstructionDraft?.direct ? "Stop and edit draft" : "Cancel conversion";
  const convert = byId("convert-image");
  byId("reference-advanced").hidden = !compatible;
  convert.hidden = !compatible || Boolean(reconstructionJob) || Boolean(reconstructionDraft?.direct && !previewPanel.hidden);
  convert.disabled = convert.hidden || reconstructionBusy || pastingReference;
  byId("paste-reference").disabled = byId("paste-reference-menu").disabled = reconstructionBusy || pastingReference;
  byId("generate-reconstruction").disabled = reconstructionBusy || !compatible ||
    (reconstructionProvider.value === "ollama" && !reconstructionModel.value);
  const raster = reconstructionProvider.value === "raster";
  const proposal = reconstructionProvider.value === "proposal";
  byId("photo-lighting-control").hidden = !raster;
  normalizePhotoLighting.disabled = reconstructionBusy || !compatible || !raster;
  byId("proposal-reference-control").hidden = !proposal;
  checkProposalReference.disabled = reconstructionBusy || !compatible || !proposal;
  byId("reconstruction-frame-tools").hidden = !raster;
  byId("suggest-board-frame").disabled = reconstructionBusy || !compatible || !raster;
  boardFramePanel.disabled = reconstructionBusy;
  const size = boardFrameSize.map(input=>input.valueAsNumber);
  byId("confirm-board-frame").disabled = reconstructionBusy || !boardFrame || !raster
    || enteredCorners().some(point=>point === null) || boardFrameSize.some(input=>!input.validity.valid)
    || size[0]*size[1] > 4_000_000;
  byId("reference-preview").querySelector(".reference-frame img")?.toggleAttribute(
    "data-place-corner", Boolean(boardFrame && boardFrameTools.open && raster && !reconstructionBusy));
  updateReconstructionEditControls();
}
function updateReconstructionEditControls() {
  const draft = reconstructionDraft;
  const preview = previewDiagram.diagramEngine;
  const changed = Boolean(preview && draft?.edits.has(draft.mode));
  editPreview.hidden = Boolean(draft?.direct);
  editPreview.disabled = reconstructionBusy || !preview;
  byId("open-reconstruction-review").disabled = Boolean(draft?.inProgress);
  refreshWorkspaceActions();
  editPreview.textContent = draft?.editing ? "Finish editing" : "Edit preview";
  resetPreview.hidden = !changed;
  resetPreview.disabled = reconstructionBusy;
  byId("apply-reconstruction").textContent = draft?.direct ? "Use this diagram" : "Apply preview";
  byId("apply-reconstruction").disabled = reconstructionBusy || !draft?.[draft.mode];
  byId("discard-reconstruction").disabled = reconstructionBusy;
  const summary = byId("reconstruction-edit-status");
  const needsConnectionReview = draft?.rasterConnections === 0;
  let message = "";
  if (needsConnectionReview && !draft.inProgress)
    message = "No connections were recovered. Add the links you can confirm in the source.";
  else if (changed) message = "Your edits are in this draft.";
  summary.toggleAttribute("data-connection-review", needsConnectionReview);
  if (summary.textContent !== message) summary.textContent = message;
  redrawRasterGuide();
}
function hasAuthoredDraftEdits(draft) { return Boolean(draft?.edits.size); }
function authoredDraftContent({ViewportParams, ...document}) { return nativeJSON(document); }
function reportDraftEdits(draft) {
  const edited = hasAuthoredDraftEdits(draft);
  if (draft.inProgress || draft.reportedEdits === edited) return;
  draft.reportedEdits = edited;
  window.studio.draftEdited(draft.id, edited).catch(diagnostic);
}
async function permitDraftAbandonment(action, onlyCurrentVersion = false) {
  const draft = reconstructionDraft;
  if (!draft) return true;
  const preview = previewDiagram.diagramEngine;
  if (preview?._layoutRunning()) {
    diagnostic(Error("Wait for the draft layout to finish or cancel it first."));
    return false;
  }
  const edited = onlyCurrentVersion ? draft.edits.has(draft.mode) : hasAuthoredDraftEdits(draft);
  if (!edited) return true;
  try {
    const allowed = await window.studio.confirmDraftDiscard(draft.id, action);
    return Boolean(allowed && draft === reconstructionDraft);
  } catch (error) {
    diagnostic(error);
    return false;
  }
}
function retainReconstructionPreview(checkLayout = true) {
  const draft = reconstructionDraft;
  const preview = previewDiagram.diagramEngine;
  if (!draft?.mode || !preview) return;
  if (checkLayout && preview._layoutRunning()) throw Error("Wait for the draft layout to finish or cancel it first.");
  const snapshot = preview.Save(), baseline = draft.baselines.get(draft.mode);
  if (authoredDraftContent(snapshot) === baseline) draft.edits.delete(draft.mode);
  else draft.edits.set(draft.mode, snapshot);
  reportDraftEdits(draft);
}
const referenceFinding = {
  invalid_bounds: "Bounds could not be compared",
  bounds_outside_image: "Bounds are outside the reference",
  ambiguous_region: "More than one image region fits these bounds",
  no_region_match: "No supported image region matches these bounds",
  shape_differs_from_observed_oval: "Outline differs from the observed oval",
  invalid_or_duplicate_identity: "Image region could not be linked to a unique ID",
  region_claimed_multiple_times: "Multiple nodes match the same image region",
  label_differs_from_local_ocr: "Label differs from local text recognition",
  observed_region_unmatched: "Observed region has no matching proposal node",
  invalid_connection: "Connection could not be compared",
  endpoint_evidence_unresolved: "Endpoint evidence is unresolved",
  no_supported_stroke_observed: "No supported stroke was observed between these endpoints",
  stroke_direction_unresolved: "Stroke direction is unresolved",
  relationship_match_ambiguous: "More than one stroke matches the proposed connection",
  relationship_differs_from_observation: "Connection differs from the observed arrow",
  stroke_claimed_multiple_times: "Multiple proposal connections match the same arrow",
  observed_arrow_unmatched: "Observed arrow has no matching proposal connection",
};

function showProposalReferenceCheck(result) {
  referenceCheckResult.hidden = !result;
  referenceCheckResult.open = !!result;
  const issues = byId("proposal-reference-issues");
  const summary = byId("proposal-reference-status");
  issues.replaceChildren();
  if (!result) {
    referenceCheckResult.removeAttribute("title");
    summary.textContent = "";
    return;
  }
  referenceCheckResult.title = "Reference SHA-256 " + result.sha256;
  if (result.status === "abstained") {
    summary.textContent = "Reference check abstained. " + result.detail;
    return;
  }
  const {region_matches: regions, connection_matches: connections, issue_count: count} = result;
  summary.textContent = `Matched ${regions} image ${regions === 1 ? "region" : "regions"} and ` +
    `${connections} ${connections === 1 ? "connection" : "connections"}. ` +
    `${count} ${count === 1 ? "finding" : "findings"} to review. ` +
    (count > result.issues.length ? `Showing the first ${result.issues.length}. ` : "") +
    "This check covers supported outlines and arrows.";
  issues.replaceChildren(...result.issues.map(({subject, code, section, id}) => {
    const item = document.createElement("li");
    item.textContent = (referenceFinding[code] ?? "Observation needs review") + " (" + subject + ").";
    if (section) {
      const locate = document.createElement("button");
      locate.type = "button";
      locate.textContent = "Locate";
      locate.setAttribute("aria-label", "Locate " + subject);
      locate.onclick = async () => {
        const preview = previewDiagram.diagramEngine;
        const nodes = section === "nodes" ? [id] : [], edges = section === "connections" ? [id] : [];
        const records = preview?.Save()[nodes.length ? "nodes" : "edges"];
        if (!records?.some(record => record.id === id)) {
          status("That object is absent from the current preview.");
          return;
        }
        try {
          preview.Select(nodes, edges);
          await preview.Fit(nodes, edges, true);
        } catch (error) { diagnostic(error); }
      };
      item.append(" ", locate);
    }
    return item;
  }));
}

function discardReconstruction(refresh = true) {
  showProposalReferenceCheck(null);
  const draft = reconstructionDraft;
  reconstructionDraft = undefined;
  if (draft && !draft.inProgress) window.studio.releaseDraft(draft.id).catch(diagnostic);
  showRasterGuide(null);
  previewDiagram.diagramEngine?.Destroy();
  previewPanel.hidden = true;
  byId("reconstruction-review-actions").hidden = true;
  updateReconstructionControls();
  if (refresh && mount.diagramEngine) showReconstructionNotes(mount.diagramEngine.Save());
}
async function showReconstructionPreview() {
  const draft = reconstructionDraft;
  const mode = draft.direct ? "faithful" : reconstructionMode.value;
  const raw = draft.edits.get(mode) ?? draft[mode];
  previewDiagram.diagramEngine?.Destroy();
  draft.mode = mode;
  if (!raw) {
    previewPanel.hidden = true;
    updateReconstructionEditControls();
    showReconstructionNotes(mount.diagramEngine.Save());
    diagnostic(Error(reconstructionDraft.redesignError || "Professional Redesign is unavailable for this proposal."));
    return;
  }
  previewPanel.hidden = false;
  byId("reconstruction-preview-title").textContent = draft.inProgress ? "Current reconstruction" :
    draft.direct ? "Editable reconstruction" : reconstructionMode.selectedOptions[0].textContent + " preview";
  const preview = DiagramEngineRuntime.mount(previewDiagram, raw, {
    mode:draft.editing ? "author" : "reader", desktopWorkspace:true,
  });
  if (!draft.baselines.has(mode))
    draft.baselines.set(mode, authoredDraftContent(JSON.parse(draft[mode])));
  showReconstructionNotes(preview.Save(), preview);
  updateReconstructionEditControls();
  // A newly mounted reader can render before its own camera is initialized.
  // Fit through that camera after its surface has a measured viewport.
  let fitted = false;
  for (let frame = 0; frame < 12 && !fitted; frame++) {
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if (reconstructionDraft !== draft || previewDiagram.diagramEngine !== preview) return;
    const surface = previewDiagram.querySelector(".react-flow");
    if (preview.flow?.viewportInitialized && surface?.clientWidth && surface.clientHeight)
      fitted = await preview.Fit();
  }
  if (reconstructionDraft === draft && previewDiagram.diagramEngine === preview) {
    if (draft.inProgress) return;
    updateReconstructionEditControls();
    const message = fitted ? "Preview ready. Review or edit it before applying." :
      "Preview ready. Use Fit if the whole diagram is outside the view.";
    if (draft.direct) {
      const progressMessage = draft.stopped ? "Conversion stopped. The best available draft is ready to edit." :
        draft.interrupted ? "Conversion ended early. The best available draft is ready to edit." :
          "Draft ready to edit.";
      referenceFeedback(progressMessage);
      if (byId("workspace").dataset.mode === "reference") byId("reconstruction-preview-title").focus();
    } else status(message);
  }
}
editPreview.onclick = async () => {
  const preview = previewDiagram.diagramEngine;
  if (!preview || reconstructionBusy) return;
  try {
    if (preview._layoutRunning()) throw Error("Wait for the draft layout to finish or cancel it first.");
    reconstructionDraft.editing = !reconstructionDraft.editing;
    preview.Mode(reconstructionDraft.editing ? "author" : "reader");
    updateReconstructionEditControls();
    if (review.open) refreshReconstructionNotes();
  } catch (error) { diagnostic(error); }
};
resetPreview.onclick = async () => {
  if (reconstructionBusy || !reconstructionDraft) return;
  const draft = reconstructionDraft, mode = draft.mode;
  if (!await permitDraftAbandonment("reset", true) || draft.mode !== mode) return;
  draft.edits.delete(mode);
  reportDraftEdits(draft);
  showReconstructionPreview().catch(diagnostic);
};
previewDiagram.addEventListener("diagramengine:change", event => {
  if (!reconstructionDraft || event.target !== previewDiagram ||
      ["viewport", "open", "refine reconstruction"].includes(event.detail?.reason)) return;
  try { retainReconstructionPreview(false); }
  catch (error) { diagnostic(error); return; }
  updateReconstructionEditControls();
  refreshReconstructionNotes();
});
reconstructionProvider.onchange = () => {
  clearBoardFrame();
  if (reconstructionProvider.value === "ollama") reconstructionMode.value = "faithful";
  showReference();
  byId("reconstruction-models").hidden = reconstructionProvider.value !== "ollama";
  byId("reconstruction-provider-help").textContent = providerHelp[reconstructionProvider.value];
  updateReconstructionControls();
};
reconstructionModel.onchange = updateReconstructionControls;
reconstructionMode.addEventListener("change", () => {
  if (!reconstructionDraft || reconstructionDraft.direct) return;
  try { retainReconstructionPreview(); }
  catch (error) { reconstructionMode.value = reconstructionDraft.mode; diagnostic(error); return; }
  showReconstructionPreview().catch(diagnostic);
});
byId("reconstruction-list-models").onclick = async () => {
  const button = byId("reconstruction-list-models");
  button.disabled = true;
  try {
    const models = await window.studio.reconstructionModels(true);
    reconstructionModel.replaceChildren(new Option("Choose a vision model", ""),
      ...models.map(name => new Option(name, name)));
    reconstructionModel.disabled = !models.length;
    status(models.length ? "Choose an installed vision model." : "No local Ollama models were found.");
  } catch (error) { diagnostic(error); }
  finally { button.disabled = false; updateReconstructionControls(); }
};
byId("suggest-board-frame").onclick = async () => {
  if (reconstructionBusy) return;
  const referenceId = referenceList.value;
  reconstructionBusy = true;
  clearBoardFrame();
  showReference();
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    boardFrameStatus.textContent = "Checking the selected image for a board outline?";
    const {id,report} = await window.studio.reconstructionFrame(token,referenceId);
    if (referenceList.value !== referenceId || reconstructionProvider.value !== "raster") return;
    boardFrame = {id,referenceId,report};
    const limits = [report.reference.width,report.reference.height];
    for (const [index,row] of boardFrameCorners.entries()) {
      for (const [axis,input] of row.entries()) {
        input.max = limits[axis];
        input.value = report.candidate?.corners[index][axis] ?? "";
      }
    }
    for (const [axis,input] of boardFrameSize.entries())
      input.value = report.candidate?.[axis === 0 ? "width" : "height"] ?? "";
    boardFramePicker.selectedIndex = 0;
    boardFramePanel.hidden = false;
    boardFrameStatus.textContent = report.status === "proposed"
      ? "Review the proposed outline and confirm the working dimensions."
      : "No board frame was proposed (" + report.reason.replaceAll("_"," ") +
        "). Place four corners and enter the working dimensions.";
    status("Board frame ready for review.");
    showReference();
  } catch (error) {
    boardFrameStatus.textContent = operatorMessage(error);
  } finally { reconstructionBusy = false; updateReconstructionControls(); }
};
async function presentConversionDraft(draft) {
  reconstructionDraft = draft;
  showProposalReferenceCheck(draft.referenceCheck);
  showRasterGuide(draft.referenceGuide);
  byId("reconstruction-review-actions").hidden = false;
  await showReconstructionPreview();
}

async function restorePreviousDraft(job) {
  if (!job.started) return;
  discardReconstruction();
  if (job.previous) await presentConversionDraft(job.previous);
}

const draftPointers = new Set();
previewDiagram.addEventListener("pointerdown", event => draftPointers.add(event.pointerId), true);
for (const name of ["pointerup", "pointercancel"])
  window.addEventListener(name, event => draftPointers.delete(event.pointerId), true);
window.addEventListener("blur", () => draftPointers.clear());

function refreshDirectDraft(job, update) {
  const draft = reconstructionDraft;
  if (draft.faithful === update.faithful) return true;
  const preview = previewDiagram.diagramEngine, active = document.activeElement;
  // A drag, a pending layout, or text that hasn't been committed to the
  // document belongs to the user. The next worker event carries the best
  // complete candidate, so a busy editor can skip intermediate events.
  if (!preview || job.refinementConflict || draftPointers.size || preview._layoutRunning() ||
      previewDiagram.querySelector("dialog[open]") ||
      (previewDiagram.contains(active) && active.matches("input, textarea, [contenteditable]"))) return false;
  try {
    const change = preview._refreshReconstruction(draft.faithful, update.faithful);
    if (change.status === "editing") return false;
  } catch {
    job.refinementConflict = true;
    return false;
  }
  draft.faithful = update.faithful;
  draft.baselines.set("faithful", authoredDraftContent(JSON.parse(update.faithful)));
  draft.rasterConnections = preview.Save().edges.length;
  retainReconstructionPreview(false);
  showReconstructionNotes(preview.Save(), preview);
  updateReconstructionEditControls();
  return true;
}

function finishDirectDraft(job, result) {
  const draft = reconstructionDraft, preview = previewDiagram.diagramEngine;
  const adopted = refreshDirectDraft(job, result);
  Object.assign(draft, result, {
    inProgress:false, referenceGuide:adopted ? result.referenceGuide : null,
    routeChoices:adopted ? result.routeChoices : [],
    rasterConnections:preview.Save().edges.length,
  });
  draft.baselines.set("faithful", authoredDraftContent(JSON.parse(result.faithful)));
  retainReconstructionPreview(false);
  showRasterGuide(draft.referenceGuide);
  showReconstructionNotes(preview.Save(), preview);
  byId("reconstruction-preview-title").textContent = "Editable reconstruction";
  const message = !adopted ? "Kept the draft you were editing. Later automatic changes were skipped." :
    result.stopped ? "Conversion stopped. The best available draft is ready to edit." :
    result.interrupted ? "Conversion ended early. The best available draft is ready to edit." :
    result.aiStatus?.fallback ? "Local AI advice was unavailable for part of the review. The editable draft is ready." :
    result.aiStatus?.strategy === "hybrid" && result.aiStatus.calls === 0 ?
      "Draft ready to edit. This review used source evidence." :
    "Draft ready to edit.";
  referenceFeedback(message);
  updateReconstructionEditControls();
  // Do not move keyboard focus away from a user editing the same canvas.
  if (!previewDiagram.contains(document.activeElement) && byId("workspace").dataset.mode === "reference")
    byId("reconstruction-preview-title").focus();
}

async function convertReference(ai = null) {
  if (reconstructionBusy || pastingReference) return;
  if (!await permitDraftAbandonment("replace")) return;
  const job = {id:crypto.randomUUID(), referenceId:referenceList.value, previous:reconstructionDraft};
  reconstructionJob = job;
  reconstructionBusy = true;
  updateReconstructionControls();
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    if (job.stopping) {
      if (!job.abandoned) referenceFeedback("Conversion canceled.");
      return;
    }
    retainReconstructionPreview();
    if (job.previous) {
      previewDiagram.diagramEngine?.Destroy();
      reconstructionDraft = undefined;
      previewPanel.hidden = true;
      byId("reconstruction-review-actions").hidden = true;
    }
    job.started = true;
    delete byId("conversion-status").dataset.phase;
    const reference = references.find(item => item.id === job.referenceId);
    const image = referencePreview.querySelector("img");
    const automaticPhoto = ["image/jpeg","image/webp"].includes(reference?.type) && image &&
      (Math.max(image.naturalWidth,image.naturalHeight) > 4000 ||
        image.naturalWidth * image.naturalHeight > 4_000_000);
    const preparePhoto = normalizePhotoLighting.checked || Boolean(automaticPhoto);
    referenceFeedback(automaticPhoto ? "Preparing the high-resolution photo…" : "Reading the image on this computer…");
    const result = await window.studio.optimizeReconstruction(token, job.referenceId, job.id, preparePhoto, ai);
    job.finishing = true;
    updateReconstructionControls();
    if (job.abandoned) return;
    if (!result) {
      await restorePreviousDraft(job);
      referenceFeedback("Conversion canceled.");
      return;
    }
    if (reconstructionDraft?.inProgress && previewDiagram.diagramEngine) finishDirectDraft(job, result);
    else await presentConversionDraft({...result, referenceId:job.referenceId, edits:new Map(), baselines:new Map(),
      editing:true, direct:true});
  } catch (error) {
    if (job.abandoned) return;
    job.finishing = true;
    await restorePreviousDraft(job);
    status("");
    referenceFeedback("", operatorMessage(error).trim().replace(/[.!?]$/, "") + ". Your reference and current diagram are still open.");
  } finally {
    reconstructionJob = undefined;
    reconstructionBusy = false;
    updateReconstructionControls();
  }
}

function stopConversion(abandoned = false) {
  const job = reconstructionJob;
  if (!job) return;
  job.abandoned ||= abandoned;
  if (job.stopping || job.finishing) return;
  job.stopping = true;
  updateReconstructionControls();
  if (!job.abandoned) referenceFeedback("Stopping conversion…");
  window.studio.stopReconstruction(job.id).catch(error => {
    if (!job.abandoned) diagnostic(error);
  });
}

window.studio.onReconstructionProgress(update => {
  const job = reconstructionJob;
  if (!job || job.abandoned || job.finishing || job.id !== update.id) return;
  if (!job.stopping) referenceFeedback(update.message);
  const status = byId("conversion-status");
  status.dataset.phase = update.phase;
  if (!update.faithful || reconstructionDraft?.faithful === update.faithful) return;
  if (reconstructionDraft?.inProgress) {
    if (!job.stopping) refreshDirectDraft(job, update);
    return;
  }
  reconstructionDraft = {...update, referenceId:job.referenceId, edits:new Map(), baselines:new Map(),
    direct:true, inProgress:true, editing:true};
  byId("reconstruction-review-actions").hidden = false;
  updateReconstructionControls();
  showReconstructionPreview().catch(error => {
    if (!job.abandoned) diagnostic(error);
  });
});

async function generateReconstruction(confirmed = null) {
  if (reconstructionBusy || pastingReference) return;
  const referenceId = referenceList.value, provider = reconstructionProvider.value, model = reconstructionModel.value;
  if (provider === "ollama") {
    if (!model) return;
    return convertReference({model, critique:byId("reconstruction-ai-critique").checked});
  }
  const checkReference = provider === "proposal" && checkProposalReference.checked;
  const normalizeLighting = provider === "raster" && normalizePhotoLighting.checked;
  reconstructionBusy = true;
  updateReconstructionControls();
  try {
    await flushSource();
    await flushVisual();
    await flushContext();
    referenceFeedback();
    status("Interpreting the selected reference…");
    const result = await window.studio.reconstructionPreview(token, referenceId, provider, confirmed,
                                                               checkReference, normalizeLighting);
    if (!result) { status("Reconstruction canceled."); return; }
    if (referenceList.value !== referenceId || reconstructionProvider.value !== provider)
      throw Error("The selected reference or interpreter changed. Generate a fresh preview.");
    reconstructionDraft = {...result, referenceId, edits:new Map(), baselines:new Map(), editing:false};
    showProposalReferenceCheck(result.referenceCheck);
    showRasterGuide(result.referenceGuide);
    byId("reconstruction-review-actions").hidden = false;
    if (confirmed) {
      byId("reference-advanced").open = true;
      byId("reconstruction-tools").open = true;
    }
    await showReconstructionPreview();
  } catch (error) { diagnostic(error); }
  finally { reconstructionBusy = false; updateReconstructionControls(); }
}
byId("convert-image").onclick = () => convertReference();
byId("stop-conversion").onclick = () => stopConversion();
byId("generate-reconstruction").onclick = () => generateReconstruction();
byId("confirm-board-frame").onclick = () => {
  if (!boardFrame) return;
  const size = boardFrameSize.map(input=>input.valueAsNumber);
  const corners = enteredCorners();
  const manual = sameSuggestedCorners(corners,boardFrame.report) ? {} : {corners};
  generateReconstruction({id:boardFrame.id,size,...manual});
};
byId("discard-reconstruction").onclick = async () => {
  if (reconstructionBusy || !await permitDraftAbandonment("discard")) return;
  discardReconstruction();
  referenceFeedback("Preview discarded.");
  byId("convert-image").focus();
};
byId("apply-reconstruction").onclick = async () => {
  if (!reconstructionDraft || reconstructionBusy) return;
  const draft = reconstructionDraft, mode = draft.mode;
  const preview = previewDiagram.diagramEngine;
  reconstructionBusy = true;
  byId("apply-reconstruction").disabled = true;
  updateReconstructionControls();
  try {
    retainReconstructionPreview();
    const edited = draft.edits.has(mode) ? nativeJSON(draft.edits.get(mode)) : null;
    if (draft.editing) preview.Mode("reader");
    await flushSource();
    await flushVisual();
    await flushContext();
    if (await window.studio.applyReconstruction(draft.id, mode, edited)) {
      discardReconstruction();
      referenceFeedback();
      status("Reconstruction applied. Save the project to keep it.");
      if (draft.direct) showDiagram();
    }
  } catch (error) { diagnostic(error); }
  finally {
    reconstructionBusy = false;
    if (draft.editing && previewDiagram.diagramEngine === preview) preview.Mode("author");
    updateReconstructionControls();
  }
};
const reviewFilter = byId("reconstruction-review-filter");
const reviewSummary = byId("reconstruction-review-summary");
const reviewRange = byId("reconstruction-notes-range");
const reviewNext = byId("reconstruction-notes-next");
const reviewPrevious = byId("reconstruction-notes-previous");
const reviewDeferred = byId("reconstruction-show-deferred");
const openReview = byId("open-reconstruction-review");
const deferredFindings = new Set();
let reviewSession, selectedFinding, reviewIndex = 0, visibleFindings = [];
const correctionDialog = byId("reconstruction-label-dialog");
const correctionLabel = byId("reconstruction-label-value");
const correctionProblem = byId("reconstruction-label-problem");
let pendingLabelCorrection;

function inspectReconstructionNote(entry) {
  const {preview, diagramId, kind, id, note} = entry;
  const api = preview || mount.diagramEngine;
  if (preview && (previewDiagram.diagramEngine !== preview || !reconstructionDraft?.editing || reconstructionBusy))
    throw Error("Open the draft for editing first.");
  const state = api.Inspect();
  const current = state.document[kind].find(item => item.id === id);
  if (state.document.id !== diagramId || current?.metadata?.reconstructionUncertainty !== note)
    throw Error("This review note changed. Reopen it and try again.");
  if (state.mode !== "author" || !state.document.EditorParams.editable)
    throw Error("The reconstruction is read-only.");
  return {api, state, current};
}

function applyReconstructionNote(entry, label, expected) {
  const {api, state, current} = inspectReconstructionNote(entry);
  if (expected && (expected.api !== api || expected.token !== token ||
      expected.project !== activeRevision || expected.label !== current.label))
    throw Error("The diagram changed while the label was open. Cancel and reopen the review note.");
  const type = entry.kind === "nodes" ? "node" : "edge";
  if (entry.preview) {
    const metadata = reviewedReconstructionMetadata(current, entry.note, label === undefined ? "accepted" : "label");
    api.Update({target:entry.id, kind:type, metadata, ...(label === undefined ? {} : {label})}, state.revision);
  } else api._resolveReconstructionNote(type, entry.id, entry.diagramId, entry.note, label);
  refreshReconstructionNotes();
}

function focusReconstructionNote(action) {
  const preferred = byId("reconstruction-notes").querySelector(`[data-reconstruction-action="${action}"]`);
  const fallback = byId("reconstruction-notes").querySelector("button[data-reconstruction-action]");
  (preferred || fallback || (visibleFindings.length ? reviewRange : review.querySelector("summary"))).focus();
}

function openReconstructionCorrection(entry, button) {
  try {
    const {api, current} = inspectReconstructionNote(entry);
    pendingLabelCorrection = {entry, button, api, token, project:activeRevision, label:current.label};
    byId("reconstruction-label-evidence").textContent = entry.note;
    correctionLabel.value = current.label;
    correctionProblem.textContent = "";
    correctionDialog.showModal();
    correctionLabel.focus();
    correctionLabel.select();
  } catch (error) { diagnostic(error); }
}

function openReconstructionConnectionReview(entry, button) {
  try {
    const {api} = inspectReconstructionNote(entry);
    api._reviewConnection(entry.id,entry.diagramId,entry.note,saved => {
      if ((entry.preview ? previewDiagram : mount).diagramEngine !== api) return;
      if (!saved && button.isConnected) button.focus();
      else {
        refreshReconstructionNotes();
        focusReconstructionNote("connection");
      }
    });
  } catch (error) { diagnostic(error); }
}

function canReviewMeasuredRoutes(draft, preview) {
  return Boolean(draft?.editing && draft.mode === "faithful" && !draft.inProgress &&
    preview && previewDiagram.diagramEngine === preview);
}

function addReviewedOutline(findingId, preview) {
  const draft = reconstructionDraft;
  if (reconstructionBusy || !canReviewMeasuredRoutes(draft, preview)) return;
  const {revision, mode, document} = preview.Inspect();
  if (mode !== "author" || !document.EditorParams.editable || draft.referenceGuide?.referenceId !== referenceList.value) return;
  try {
    const patch = prepareReviewedOutline(document, findingId, draft.referenceGuide.sha256);
    preview.Update(patch, revision);
    preview.Select([patch.nodes.at(-1).id], []);
    refreshReconstructionNotes();
    focusReconstructionNote("correct");
    referenceFeedback("Added the measured outline. You can edit its label or undo this change.");
  } catch (error) { diagnostic(error); }
}

async function addReviewedRoute(choice, preview, button) {
  const draft = reconstructionDraft;
  if (reconstructionBusy || !canReviewMeasuredRoutes(draft, preview)) return;
  const {revision, mode, document} = preview.Inspect();
  if (mode !== "author" || !document.EditorParams.editable) return;
  button.disabled = true;
  try {
    const witness = await window.studio.reconstructionRouteEvidence(draft.id, choice.id);
    if (draft !== reconstructionDraft || reconstructionBusy || !canReviewMeasuredRoutes(draft, preview) ||
        preview.Inspect().revision !== revision)
      throw Error("The draft changed. Review the measured route again.");
    preview.Update(prepareReviewedRoute(document, witness), revision);
    preview.Select([], [choice.id]);
    refreshReconstructionNotes();
    focusReconstructionNote("confirm-route");
    referenceFeedback("Added the measured route to the draft. Undo removes it.");
  } catch (error) { diagnostic(error); }
  finally { if (button.isConnected) button.disabled = false; }
}

function saveReconstructionCorrection() {
  const pending = pendingLabelCorrection;
  if (!pending) return;
  try {
    applyReconstructionNote(pending.entry, correctionLabel.value, pending);
    closeReconstructionCorrection(true);
  } catch (error) { correctionProblem.textContent = error.message; }
}
byId("save-reconstruction-label").onclick = saveReconstructionCorrection;
correctionDialog.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
    event.preventDefault();
    saveReconstructionCorrection();
  }
});
function closeReconstructionCorrection(saved = false) {
  const pending = pendingLabelCorrection;
  pendingLabelCorrection = undefined;
  correctionDialog.close();
  if (!pending) return;
  const {button} = pending;
  if (!saved && button.isConnected) button.focus();
  else focusReconstructionNote("correct");
}
byId("cancel-reconstruction-label").onclick = () => closeReconstructionCorrection();
correctionDialog.addEventListener("cancel", event => {
  event.preventDefault();
  closeReconstructionCorrection();
});
function reviewElement(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function reviewButton(text, action, click, name = text) {
  const button = reviewElement("button", text);
  button.type = "button";
  button.dataset.reconstructionAction = action;
  button.setAttribute("aria-label", name);
  button.onclick = click;
  return button;
}

function sourceReviewCanvas(source, [x, y, width, height], maxWidth, maxHeight, padding, label) {
  if (x < 0 || y < 0 || x + width > source.naturalWidth || y + height > source.naturalHeight) return;
  const left = Math.max(0, Math.floor(x - padding)), right = Math.min(source.naturalWidth, Math.ceil(x + width + padding));
  const top = Math.max(0, Math.floor(y - padding)), bottom = Math.min(source.naturalHeight, Math.ceil(y + height + padding));
  const scale = Math.min(1, maxWidth / (right - left), maxHeight / (bottom - top));
  const canvas = reviewElement("canvas");
  canvas.width = Math.max(1, Math.round((right - left) * scale));
  canvas.height = Math.max(1, Math.round((bottom - top) * scale));
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(source, left, top, right - left, bottom - top, 0, 0, canvas.width, canvas.height);
  return {canvas, context, toCanvas:([px,py]) =>
    [(px-left)*canvas.width/(right-left), (py-top)*canvas.height/(bottom-top)]};
}

function appendSourceContext(card, finding, preview) {
  const guide = preview && reconstructionDraft?.referenceGuide;
  if (guide?.referenceId !== referenceList.value) return;
  const region = finding.kind === "nodes" && guide.regions.find(item => item.id === finding.object?.id);
  const bounds = finding.sourceBounds
    ? finding.sourceBounds.map((value,index) => value * guide.frameScale[index%2])
    : (region ? [region.x, region.y, region.width, region.height] : null);
  const source = referencePreview.querySelector("img");
  if (!bounds || !source?.complete || !source.naturalWidth) return;
  const rendered = sourceReviewCanvas(source, bounds, 320, 140, 12, "Area of the original image for this finding");
  if (!rendered) return;
  const figure = reviewElement("figure", null, "reconstruction-source-area");
  figure.append(reviewElement("figcaption", "In the original"), rendered.canvas);
  card.append(figure);
}

function measuredTrace(route, relation) {
  const guide = reconstructionDraft?.referenceGuide, trace = route.trace;
  const source = referencePreview.querySelector("img");
  if (!trace || guide?.referenceId !== referenceList.value || !source?.complete ||
      trace.width !== source.naturalWidth || trace.height !== source.naturalHeight) return;
  const corners = [...trace.points];
  for (const [x,y,width,height] of trace.endpointBounds) corners.push([x,y],[x+width,y+height]);
  const xs = corners.map(([x]) => x), ys = corners.map(([,y]) => y);
  const left = Math.max(0,Math.min(...xs)), top = Math.max(0,Math.min(...ys));
  const width = Math.min(trace.width,Math.max(...xs))-left, height = Math.min(trace.height,Math.max(...ys))-top;
  const rendered = sourceReviewCanvas(source, [left,top,width,height], 450, 230, 28,
    "Possible route " + relation + " traced over the original image");
  if (!rendered) return;
  const {canvas, context, toCanvas} = rendered;
  context.beginPath();
  context.moveTo(...toCanvas(trace.points[0]));
  for (const point of trace.points.slice(1)) context.lineTo(...toCanvas(point));
  context.setLineDash([4, 3]);
  context.strokeStyle = "#fff";
  context.lineWidth = 4;
  context.stroke();
  context.strokeStyle = "#1660b4";
  context.lineWidth = 2;
  context.stroke();
  const disclosure = reviewElement("details");
  const figure = reviewElement("figure", null, "reconstruction-source-area");
  figure.append(canvas);
  disclosure.append(reviewElement("summary", "Trace " + relation + " in the original"), figure);
  return disclosure;
}

async function locateReconstructionFinding(finding, diagramId, preview) {
  const api = preview || mount.diagramEngine;
  if (!api || (preview && previewDiagram.diagramEngine !== preview) || api.Inspect().document.id !== diagramId)
    throw Error("Open the current reconstruction review again.");
  if (!finding.object) return null;
  showCompare();
  const id = finding.object.id, isNode = finding.kind === "nodes";
  const nodes = isNode ? [id] : [], edges = isNode ? [] : [id];
  api.Select(nodes, edges);
  if (!api.Inspect().selection[finding.kind].includes(id))
    throw Error("Show and unlock this object's layer to focus it.");
  await api.Fit(nodes, edges, true);
  return api;
}

function reviewFindingCard(finding, diagram, preview) {
  const {kind, object, note, observations} = finding;
  const label = object?.label || (object && String(object.id));
  const card = reviewElement("li");
  const title = label || observations[0] || findingGroups[finding.group];
  card.append(reviewElement("h3", title));
  if (note) card.append(reviewElement("p", note));
  if (!note && observations.length && object) card.append(reviewElement("p", observations[0] + "."));
  const additional = observations.slice(note ? 0 : 1);
  if (additional.length) {
    const evidence = reviewElement("details");
    evidence.append(reviewElement("summary", "Comparison observations"));
    const list = reviewElement("ul");
    list.append(...additional.map(text => reviewElement("li", text)));
    evidence.append(list);
    card.append(evidence);
  }
  appendSourceContext(card, finding, preview);
  const actions = reviewElement("div", null, "reconstruction-finding-actions");
  const traces = [];
  if (canReviewMeasuredRoutes(reconstructionDraft, preview)) {
    if (finding.outlineId && reconstructionDraft.referenceGuide?.referenceId === referenceList.value) {
      actions.append(reviewButton("Add measured outline", "confirm-outline",
        () => addReviewedOutline(finding.outlineId, preview)));
    }
    for (const route of finding.routeChoices ?? []) {
      const relation = route.direction === "bidirectional"
        ? "both ways between " + route.sourceLabel + " and " + route.targetLabel
        : "from " + route.sourceLabel + " to " + route.targetLabel;
      const trace = measuredTrace(route, relation);
      if (trace) traces.push(trace);
      const button = reviewButton("Add route " + relation, "confirm-route",
        () => addReviewedRoute(route, preview, button));
      actions.append(button);
    }
  }
  const locate = () => locateReconstructionFinding(finding, diagram.id, preview);
  if (object) {
    const focus = reviewButton("Focus in diagram", "focus", () => locate().catch(diagnostic), "Focus in diagram for " + label);
    focus.title = (kind === "nodes" ? "Shape" : "Connection") + " ID " + JSON.stringify(object.id);
    actions.append(focus);
    if (!preview || reconstructionDraft?.editing) {
      if (note) {
        const entry = {preview, diagramId:diagram.id, kind, id:object.id, note};
        const connection = kind === "edges" && object.metadata.reconstructionReviewScope !== "caption";
        const correct = reviewButton(connection ? "Edit connection" : "Edit label", connection ? "connection" : "correct", () =>
          (connection ? openReconstructionConnectionReview : openReconstructionCorrection)(entry, correct),
          (connection ? "Review connection for " : "Correct label for ") + label);
        const resolve = reviewButton("Looks right", "resolve", () => {
          try {
            applyReconstructionNote(entry);
            focusReconstructionNote("resolve");
          } catch (error) { diagnostic(error); }
        }, "Resolve note for " + label);
        actions.prepend(correct, resolve);
      } else {
        actions.prepend(reviewButton(finding.group === "labels" ? "Edit label" : "Edit in diagram", "edit", async () => {
          try {
            const api = await locate();
            if (!api || api.Inspect().mode !== "author") return;
            const canvas = preview ? previewDiagram : mount;
            const selector = finding.group === "labels" ? 'button[aria-label="Edit label"]' :
              'button[data-dock-tab="properties"]';
            const edit = canvas.querySelector(selector + ":not([disabled])");
            if (!edit) {
              api._canvas?.focus({preventScroll:true});
              return;
            }
            if (edit.getAttribute("aria-expanded") !== "true" && edit.getAttribute("aria-selected") !== "true") edit.click();
            if (finding.group !== "labels")
              canvas.querySelector(".de-inspector")?.querySelector("button, input, select, textarea")?.focus();
          } catch (error) { diagnostic(error); }
        }));
      }
    }
  }
  const defer = reviewButton("Review later", "defer", () => {
    deferredFindings.add(finding.key);
    const next = refreshReconstructionNotes()?.finding;
    if (next?.object) locateReconstructionFinding(next, diagram.id, preview).catch(diagnostic);
    if (visibleFindings.length) focusReconstructionNote("defer");
    else reviewDeferred.focus();
  });
  actions.append(defer);
  card.append(actions, ...traces);
  return card;
}

function showReconstructionNotes(diagram, preview = null, projectSession = token) {
  const guide = preview && reconstructionDraft?.mode === "faithful" && reconstructionDraft.referenceGuide;
  if (guide) {
    const previous = guide.regions.filter(region => region.reviewedOutline);
    const current = reviewedOutlineRegions(diagram, guide);
    if (previous.length !== current.length || current.some((region, i) =>
        region.id !== previous[i].id || region.label !== previous[i].label)) {
      guide.regions = [...guide.regions.filter(region => !region.reviewedOutline), ...current];
      showRasterGuide(guide);
    }
  }
  const scope = preview ? reconstructionDraft?.id ?? preview : projectSession;
  if (reviewSession?.scope !== scope || reviewSession?.id !== diagram.id || reviewSession?.preview !== Boolean(preview)) {
    reviewSession = {scope, id:diagram.id, preview:Boolean(preview)};
    selectedFinding = undefined;
    reviewIndex = 0;
    deferredFindings.clear();
    reviewFilter.value = "all";
  }
  const choices = preview && reconstructionDraft?.mode === "faithful" ? reconstructionDraft.routeChoices : undefined;
  const {findings, report, observationCount} = collectReconstructionFindings(diagram, choices);
  const waiting = findings.filter(finding => deferredFindings.has(finding.key)).length;
  const remaining = findings.filter(finding => !deferredFindings.has(finding.key));
  const filter = reviewFilter.value;
  const activeCounts = new Map();
  for (const item of remaining) activeCounts.set(item.group, (activeCounts.get(item.group) ?? 0) + 1);
  const options = [new Option(`All findings (${remaining.length})`, "all")];
  const breakdown = [];
  const singular = {relationships:"connection", objects:"shape or group", labels:"label", appearance:"appearance detail"};
  for (const [group, name] of Object.entries(findingGroups)) {
    const count = activeCounts.get(group);
    if (!count) continue;
    options.push(new Option(`${name} (${count})`, group));
    const singular = {relationships:"connection", objects:"shape or group", labels:"label", appearance:"appearance detail"};
    breakdown.push(`${count} ${count === 1 ? singular[group] : group === "appearance" ? "appearance details" : name.toLowerCase()}`);
  }
  const breakdownLabel = byId("reconstruction-review-breakdown");
  breakdownLabel.hidden = !breakdown.length;
  breakdownLabel.textContent = breakdown.join(" \u00b7 ");
  if (!reviewFilter.options.length || Array.from(reviewFilter.options).some((option, index) =>
      options[index]?.text !== option.text || options[index]?.value !== option.value) ||
      options.length !== reviewFilter.options.length) reviewFilter.replaceChildren(...options);
  reviewFilter.value = remaining.some(item => item.group === filter) ? filter : "all";
  visibleFindings = remaining.filter(item => reviewFilter.value === "all" || reviewFilter.value === item.group);
  const selectedIndex = visibleFindings.findIndex(item => item.key === selectedFinding);
  reviewIndex = selectedIndex < 0 ? Math.max(0, Math.min(reviewIndex, visibleFindings.length - 1)) : selectedIndex;
  const finding = visibleFindings[reviewIndex];
  if (review.open) selectedFinding = finding?.key;

  const summary = findings.length ? `${remaining.length} to review${waiting ? ` \u00b7 ${waiting} deferred` : ""}` : "No open findings";
  reviewSummary.textContent = summary;
  const comparisons = byId("conversion-findings");
  comparisons.hidden = !report;
  if (report) {
    const comparison = Number.isSafeInteger(report.evaluated) && Number.isSafeInteger(report.accepted) ?
      `Compared ${report.evaluated} candidate edits and kept ${report.accepted}.` : "";
    const retained = Number.isSafeInteger(report.issue_count) && report.issue_count > observationCount ?
      ` The project stores ${observationCount} of ${report.issue_count} initial observations.` : "";
    const codes = new Set(Array.isArray(report.ledger) ? report.ledger.map(item => item?.code) : []);
    const coverage = codes.has("feedback_unavailable") ? " The image comparison was unavailable." :
      codes.has("feedback_coverage_limit") ? " The image comparison covered some regions." : "";
    byId("conversion-summary").textContent = `Recorded at conversion. ${comparison}${retained}${coverage}`;
  }
  review.hidden = !findings.length && !report && !review.open;
  if (openReview) {
    openReview.hidden = !preview || !findings.length;
    openReview.textContent = `Review findings (${remaining.length})`;
    openReview.setAttribute("aria-expanded", String(review.open));
  }
  if (review.open) {
    const list = byId("reconstruction-notes");
    const hadFocus = list.contains(document.activeElement) && document.activeElement.dataset.reconstructionAction;
    reviewFilter.hidden = !remaining.length;
    reviewFilter.labels[0].hidden = reviewFilter.hidden;
    reviewPrevious.disabled = reviewIndex <= 0;
    reviewNext.disabled = reviewIndex >= visibleFindings.length - 1;
    byId("reconstruction-note-pages").hidden = visibleFindings.length < 2;
    reviewDeferred.hidden = waiting === 0;
    reviewDeferred.textContent = `Return ${waiting} deferred ${waiting === 1 ? "finding" : "findings"} to review`;
    reviewRange.textContent = finding ?
      `${reviewIndex + 1} of ${visibleFindings.length} \u00b7 ${findingGroups[finding.group]}` :
      waiting ? "All remaining findings are deferred." : "No open findings.";
    list.replaceChildren(...(finding ? [reviewFindingCard(finding, diagram, preview)] : []));
    if (hadFocus) focusReconstructionNote(hadFocus);
  }
  return {finding, diagramId:diagram.id, preview};
}

function refreshReconstructionNotes() {
  const preview = previewDiagram.diagramEngine;
  const api = preview || mount.diagramEngine;
  if (api) return showReconstructionNotes(api.Save(), preview);
}

function focusSelectedReview() {
  const state = refreshReconstructionNotes();
  if (state?.finding?.object) locateReconstructionFinding(state.finding, state.diagramId, state.preview).catch(diagnostic);
}

for (const [button, delta] of [[reviewPrevious, -1], [reviewNext, 1]]) {
  button.addEventListener("click", () => {
    selectedFinding = undefined;
    reviewIndex += delta;
    focusSelectedReview();
    if (button.disabled) reviewRange.focus();
  });
}
reviewFilter.addEventListener("change", () => {
  selectedFinding = undefined;
  reviewIndex = 0;
  focusSelectedReview();
});
reviewDeferred.addEventListener("click", () => {
  deferredFindings.clear();
  focusSelectedReview();
  (reviewFilter.hidden ? reviewRange : reviewFilter).focus();
});
if (openReview) openReview.addEventListener("click", () => {
  showCompare();
  review.open = true;
  focusSelectedReview();
  (reviewFilter.hidden ? review.querySelector("summary") : reviewFilter).focus();
});
review.addEventListener("toggle", () => {
  openReview?.setAttribute("aria-expanded", String(review.open));
  if (review.open) refreshReconstructionNotes();
});

function showDiagram() {
  const visual = document.querySelector('button[data-mode="visual"]');
  visual.click();
  visual.focus();
}
let historyPending = false;
let projectHistoryAvailability = {undo:false, redo:false};
const inDraft = () => Boolean(reconstructionDraft) && !previewPanel.hidden && workspace.dataset.mode === "reference";
const outputActions = ["save", "saveAs", "export"];
function outputUnavailable() {
  if (reconstructionJob) return "Finish or stop image conversion before saving or exporting.";
  return inDraft() ? "Apply the draft before saving or exporting it." : "";
}
function refreshWorkspaceActions() {
  const reason = outputUnavailable();
  for (const action of [...outputActions,"powerpoint"]) {
    const button = byId(action);
    button.disabled = Boolean(reason);
    if (reason) button.title = reason;
    else if (action === "save") button.title = "Save Studio project (Ctrl+S)";
    else button.removeAttribute("title");
  }
  const draft = inDraft();
  byId("project-save-state").hidden = byId("path").hidden = draft;
  byId("draft-save-state").hidden = !draft;
  const allowed = draft
    ? (reconstructionDraft.editing && (!reconstructionBusy || reconstructionDraft.inProgress)
      ? previewDiagram.diagramEngine?.Inspect().history : null)
    : projectHistoryAvailability;
  for (const direction of ["undo", "redo"]) {
    const button = byId("project-" + direction);
    const label = button.textContent + (draft ? " draft edit" : " project edit");
    button.disabled = !allowed?.[direction];
    button.setAttribute("aria-label", label);
    button.title = label;
  }
}
function setHistoryControls({undo, redo}) {
  projectHistoryAvailability = {undo, redo};
  refreshWorkspaceActions();
}
window.studio.onHistory(setHistoryControls);
async function restoreHistory(direction) {
  if (historyPending || projectActionPending || byId("project-" + direction).disabled) return;
  if (inDraft()) {
    try {
      const draft = previewDiagram.diagramEngine;
      if (direction === "undo") draft?.Undo();
      else draft?.Redo();
    } catch (error) { diagnostic(error); }
    return;
  }
  historyPending = true;
  try {
    const expected = token;
    await pending;
    const result = await window.studio.projectHistory(direction, expected);
    invalidateAgentDraft();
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
  invalidateAgentDraft();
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
document.addEventListener("diagramengine:print-preview", event => {
  const editor = event.target.diagramEngine;
  if (!editor) return;
  event.preventDefault();
  window.studio.printPreview(nativeJSON(editor.Save())).catch(diagnostic);
});
window.studio.onProject(state => {
  invalidateAgentDraft();
  invalidateCommands();
  receive(state).catch(diagnostic);
});
window.studio.onConflict(diagnostic);
Promise.all([window.studio.workspacePreferences(), window.studio.state()]).then(async ([initial, state]) => {
  const fresh = !state.file && !state.dirty;
  const preferences = fresh && !initial.dock ? {...initial, dock:"closed"} : initial;
  bindWorkspace({workspace: byId("workspace"), diagram: mount, buttons: document.querySelectorAll("button[data-mode]"),
    editor, initial: preferences, onModeChange: () => { refreshWorkspaceActions(); reportScene3DBounds(); },
    persist: value => window.studio.saveWorkspacePreferences(value).catch(diagnostic)});
  await receive(state);
  if (fresh && !projectActionPending && mount.diagramEngine.Save().nodes.length) await fitOpenedCanvas(true);
  byId("live-start").disabled=false;
}).catch(diagnostic);
