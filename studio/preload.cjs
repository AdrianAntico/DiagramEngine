const {contextBridge, ipcRenderer, webUtils} = require("electron");
const invoke = name => (...args) => ipcRenderer.invoke("studio:" + name, ...args);
const on = name => callback => ipcRenderer.on("studio:" + name, (_event, value) => callback(value));
contextBridge.exposeInMainWorld("studio", {
  traceImage:invoke("traceImage"),
  copyLivePath:invoke("copyLivePath"), onLiveRequest:on("liveRequest"),liveResult:invoke("liveResult"),liveAccess:invoke("liveAccess"),
  projectHistory: invoke("projectHistory"), onHistory: on("history"), printPreview: invoke("printPreview"),
  appearance: invoke("appearance"),
  previewDesign: invoke("previewDesign"), designReview: invoke("designReview"),
  previewLayout: invoke("previewLayout"), cancelLayoutPreview: invoke("cancelLayoutPreview"),
  analyzeDependencies: invoke("analyzeDependencies"),
  references: invoke("references"), referenceContext: invoke("referenceContext"), removeReference: invoke("removeReference"),
  pasteReference: invoke("pasteReference"),
  dropReferences: (expected, files) => {
    if (!Array.isArray(files) || !files.length || files.length > 20) throw Error("Drop up to 20 image files.");
    const paths = files.map(file => webUtils.getPathForFile(file));
    if (paths.some(path => !path)) throw Error("Drop local image files or paste a copied image.");
    return invoke("dropReferences")(expected, paths);
  },
  handoff: invoke("handoff"), adopt: invoke("adopt"),
  reconstructionModels: invoke("reconstructionModels"), reconstructionPreview: invoke("reconstructionPreview"),
  optimizeReconstruction: invoke("optimizeReconstruction"), stopReconstruction: invoke("stopReconstruction"),
  onReconstructionProgress: on("reconstruction-progress"),
  reconstructionRouteEvidence: invoke("reconstructionRouteEvidence"), applyReconstruction: invoke("applyReconstruction"),
  draftEdited: invoke("draftEdited"), confirmDraftDiscard: invoke("confirmDraftDiscard"), releaseDraft: invoke("releaseDraft"),
  reconstructionFrame: invoke("reconstructionFrame"),
  parseOperatorActions: invoke("parseOperatorActions"),
  operatorPropose: invoke("operatorPropose"),
  operatorCancel: invoke("operatorCancel"),
  agentProviders: invoke("agentProviders"), agentModels: invoke("agentModels"),
  runAgent: invoke("runAgent"), inspectAgent: invoke("inspectAgent"), applyAgent: invoke("applyAgent"), onAgentProgress: on("agent-progress"),
  exportAgent: invoke("exportAgent"),
  operatorCheckIntent: invoke("operatorCheckIntent"),
  operatorSelectStrategy: invoke("operatorSelectStrategy"),
  workspacePreferences: invoke("workspacePreferences"), saveWorkspacePreferences: invoke("saveWorkspacePreferences"),
  state: invoke("state"), recent: invoke("recent"), openRecent: invoke("openRecent"),
  onSceneFile:on("scene-file"), showSceneFile:invoke("showSceneFile"), copyScene:invoke("copyScene"),
  sampleScene: invoke("sampleScene"), openScene3D: invoke("openScene3D"), closeScene3D: invoke("closeScene3D"), scene3dBounds: invoke("scene3dBounds"),
  onScene3DAlert: on("scene3d-alert"), onScene3DVisibility: on("scene3d-visibility"),
  new: invoke("new"), newSample: invoke("newSample"), open: invoke("open"), openRepository: invoke("openRepository"),
  refreshManifest: invoke("refreshManifest"), close: invoke("close"), save: invoke("save"), saveAs: invoke("saveAs"), importDiagram: invoke("importDiagram"),
  export: invoke("export"), saveComponent: invoke("saveComponent"), build: invoke("build"), buildReview: invoke("buildReview"), source: invoke("source"), importSource: invoke("importSource"),
  openDiagram: invoke("openDiagram"), viewport: invoke("viewport"), visual: invoke("visual"), removeOverride: invoke("removeOverride"), clearOverrides: invoke("clearOverrides"),
  onCommand: on("command"),
  onProject: on("project"), onProjectProgress: on("project-progress"), onSaved: on("saved"), onConflict: on("conflict"),
});
