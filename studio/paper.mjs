import {BrowserWindow} from "electron";
import {fileURLToPath} from "node:url";
import {key, stringifyData} from "../js/model.js";
import {layerView} from "../js/desktop-layers.js";

// The print window has no preload, host bridge, remote content or opener.
// Both PDF and the on-screen preview use the reader's actual print layout.
export async function preparePaper(parent, diagram) {
  const book = diagram.format === "DiagramEngineDocument";
  for (const page of book ? diagram.pages : [diagram]) {
    const layers = layerView(page);
    if (page.nodes.some(node => node.ImageParams.src.startsWith("https://") &&
        (!layers || layers.nodes.get(key(node.id)).visible)))
      throw Error("Embed linked images before printing so every visible image appears on the page.");
  }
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
        const value = ${book ? "JSON.parse" : "DiagramEngineRuntime.parseJSON"}(${raw});
        DiagramEngineRuntime.renderPrintSheets(value, document, true);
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

// Measure in the actual physical print layout. The editor viewport, Windows
// display scaling and the size of the hidden preview window are irrelevant.
export function paperLabelSizes(paper) {
  return paper.webContents.executeJavaScript(`(() => {
    const printRule = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
      .find(rule => rule.media?.mediaText === "print");
    printRule.media.appendMedium("screen");
    try {
      return [...document.querySelectorAll("main")].map(sheet => {
        let smallest = null;
        for (const label of sheet.querySelectorAll("svg text")) {
          if (!label.textContent.trim() || !label.getBoundingClientRect().width) continue;
          const transform = label.getScreenCTM();
          const pt = .75 * parseFloat(getComputedStyle(label).fontSize) * Math.hypot(transform.c, transform.d);
          if (Number.isFinite(pt) && pt > 0 && (smallest === null || pt < smallest)) smallest = pt;
        }
        return smallest;
      });
    } finally { printRule.media.deleteMedium("screen"); }
  })()`);
}
