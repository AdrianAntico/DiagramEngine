const {contextBridge, ipcRenderer} = require("electron");
const invoke = name => (...args) => ipcRenderer.invoke("studio:" + name, ...args);
const on = name => callback => ipcRenderer.on("studio:" + name, (_event, value) => callback(value));
contextBridge.exposeInMainWorld("studio", {
  projectHistory: invoke("projectHistory"), onHistory: on("history"),
  appearance: invoke("appearance"),
  previewDesign: invoke("previewDesign"), designReview: invoke("designReview"),
  analyzeDependencies: invoke("analyzeDependencies"),
  references: invoke("references"), referenceContext: invoke("referenceContext"), removeReference: invoke("removeReference"),
  pasteReference: invoke("pasteReference"),
  handoff: invoke("handoff"), adopt: invoke("adopt"),
  reconstructionModels: invoke("reconstructionModels"), reconstructionPreview: invoke("reconstructionPreview"),
  applyReconstruction: invoke("applyReconstruction"),
  reconstructionFrame: invoke("reconstructionFrame"),
  parseOperatorActions: invoke("parseOperatorActions"),
  operatorPropose: invoke("operatorPropose"),
  operatorCheckIntent: invoke("operatorCheckIntent"),
  operatorSelectStrategy: invoke("operatorSelectStrategy"),
  workspacePreferences: invoke("workspacePreferences"), saveWorkspacePreferences: invoke("saveWorkspacePreferences"),
  state: invoke("state"), recent: invoke("recent"), openRecent: invoke("openRecent"),
  new: invoke("new"), newSample: invoke("newSample"), open: invoke("open"), openRepository: invoke("openRepository"),
  refreshManifest: invoke("refreshManifest"), close: invoke("close"), save: invoke("save"), saveAs: invoke("saveAs"), importDiagram: invoke("importDiagram"),
  export: invoke("export"), saveComponent: invoke("saveComponent"), build: invoke("build"), buildReview: invoke("buildReview"), source: invoke("source"), importSource: invoke("importSource"),
  openDiagram: invoke("openDiagram"), viewport: invoke("viewport"), visual: invoke("visual"), removeOverride: invoke("removeOverride"), clearOverrides: invoke("clearOverrides"),
  onCommand: on("command"),
  onProject: on("project"), onProjectProgress: on("project-progress"), onSaved: on("saved"), onConflict: on("conflict"),
});
