const {contextBridge, ipcRenderer} = require("electron");
const invoke = name => (...args) => ipcRenderer.invoke("studio:" + name, ...args);
const on = name => callback => ipcRenderer.on("studio:" + name, (_event, value) => callback(value));
contextBridge.exposeInMainWorld("studio", {
  importPlotData: invoke("importPlotData"), inspectAuthoredPlot: invoke("inspectAuthoredPlot"), buildPlot: invoke("buildPlot"), inspectPlotOptions: invoke("inspectPlotOptions"), exportAuthoredComponent: invoke("exportAuthoredComponent"), readAuthoredSource: invoke("readAuthoredSource"),
  inspectAuthoredTable: invoke("inspectAuthoredTable"), buildTable: invoke("buildTable"),
  inspectAuthoredText: invoke("inspectAuthoredText"), buildText: invoke("buildText"),
  inspectNativeComponent: invoke("inspectNativeComponent"), applyNativeComponent: invoke("applyNativeComponent"),
  projectHistory: invoke("projectHistory"), onHistory: on("history"), changeBoardPage: invoke("changeBoardPage"), layoutBoard: invoke("layoutBoard"), alignBoardPanels: invoke("alignBoardPanels"), organizeBoard: invoke("organizeBoard"), boardPanelGeometry: invoke("boardPanelGeometry"), boardPanelBounds: invoke("boardPanelBounds"), placeBoardPanel: invoke("placeBoardPanel"),
  references: invoke("references"), referenceContext: invoke("referenceContext"), removeReference: invoke("removeReference"),
  textPanelParagraph: invoke("textPanelParagraph"), tablePanelColumns: invoke("tablePanelColumns"),
  updatePublication: invoke("updatePublication"), importPublication: invoke("importPublication"), viewPublication: invoke("viewPublication"), boardMounted: invoke("boardMounted"), onBoardClosed: on("boardClosed"), exportPublication: invoke("exportPublication"), exportBoardHTML: invoke("exportBoardHTML"), exportBoardBookHTML: invoke("exportBoardBookHTML"), exportBoardBookSlides: invoke("exportBoardBookSlides"),
  handoff: invoke("handoff"), adopt: invoke("adopt"),
  state: invoke("state"), recent: invoke("recent"), openRecent: invoke("openRecent"),
  new: invoke("new"), open: invoke("open"), close: invoke("close"), save: invoke("save"), saveAs: invoke("saveAs"), importDiagram: invoke("importDiagram"),
  export: invoke("export"), build: invoke("build"), source: invoke("source"), importSource: invoke("importSource"),
  openDiagram: invoke("openDiagram"), viewport: invoke("viewport"), visual: invoke("visual"), removeOverride: invoke("removeOverride"), clearOverrides: invoke("clearOverrides"),
  onCommand: on("command"),
  onProject: on("project"), onSaved: on("saved"), onConflict: on("conflict"),
});
