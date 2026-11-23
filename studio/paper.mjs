import {BrowserWindow} from "electron";
import {fileURLToPath} from "node:url";
import {key, stringifyData} from "../js/model.js";
import {layerView} from "../js/desktop-layers.js";

// The print window has no preload, host bridge, remote content or opener.
// Both PDF and the on-screen preview use the reader's actual print layout.
export async function preparePaper(parent, diagram) {
  const layers = layerView(diagram);
  if (diagram.nodes.some(node => node.ImageParams.src.startsWith("https://") &&
      (!layers || layers.nodes.get(key(node.id)).visible)))
    throw Error("Embed linked images before printing so every visible image appears on the page.");
  const paper = new BrowserWindow({parent, show:false, width:1000, height:760,
    webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false}});
  paper.removeMenu();
  paper.webContents.setWindowOpenHandler(() => ({action:"deny"}));
  paper.webContents.on("will-navigate", event => event.preventDefault());
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error("The print preview took too long to prepare.")), 30000);
    });
    const render = async () => {
      await paper.loadFile(fileURLToPath(new URL("./paper.html", import.meta.url)));
      const raw = JSON.stringify(stringifyData(diagram));
      await paper.webContents.executeJavaScript(`(async () => {
        DiagramEngineRuntime.renderPrintSheets(DiagramEngineRuntime.parseJSON(${raw}), document, true);
        await document.fonts.ready;
        const images = new Set([...document.querySelectorAll("svg image")].map(item => item.href.baseVal));
        await Promise.all([...images].map(src => { const image = new Image(); image.src = src; return image.decode(); }));
      })()`);
    };
    await Promise.race([render(), deadline]);
    return paper;
  } catch (error) {
    if (!paper.isDestroyed()) paper.destroy();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
