import {WebContentsView} from "electron";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {canonicalSpecJSON} from "./scene3d-open.mjs";

// Electron 45 parents a WebContentsView on the main window content view.
// Studio's CSP forbids iframes, so the 3D runtime is a separate webContents.
const htmlPath = fileURLToPath(new URL("./scene3d.html", import.meta.url));

function kernelPath() {
  const candidates = [
    "../../inst/assets/kernel.mjs",
    "../inst/assets/kernel.mjs",
    "./kernel.mjs",
  ];
  for (const relative of candidates) {
    const path = fileURLToPath(new URL(relative, import.meta.url));
    if (existsSync(path)) return path;
  }
  throw Error("DiagramEngine kernel was not found.");
}

function kernelFailure(message) {
  return {ok: false, errors: [{severity: "error", path: "", code: "E_KERNEL",
    message: message || "Scene validation failed.", fix: "Correct the scene file and save it again."}], warnings: []};
}

export function validateScene3D(scene) {
  const previous = process.env.ELECTRON_RUN_AS_NODE;
  const env = {...process.env, ELECTRON_RUN_AS_NODE: "1"};
  process.env.ELECTRON_RUN_AS_NODE = "1";
  let child;
  try {
    child = spawn(process.execPath, [kernelPath()], {
      env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    });
  } finally {
    if (previous === undefined) delete process.env.ELECTRON_RUN_AS_NODE;
    else process.env.ELECTRON_RUN_AS_NODE = previous;
  }
  const stdout = [];
  const stderr = [];
  child.stdout.on("data", chunk => stdout.push(chunk));
  child.stderr.on("data", chunk => stderr.push(chunk));
  const closed = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", code => resolve(code));
  });
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify({operation: "validateScene3D", scene}));
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      child.kill();
      reject(Error("Scene validation took too long."));
    }, 60000);
  });
  return Promise.race([closed, timeout]).then(code => {
    clearTimeout(timer);
    if (code !== 0) return kernelFailure(Buffer.concat(stderr).toString("utf8").trim());
    try { return JSON.parse(Buffer.concat(stdout).toString("utf8")); }
    catch { return kernelFailure("The scene validator returned an unreadable result."); }
  }, error => {
    clearTimeout(timer);
    return kernelFailure(error.message);
  });
}

function harden(contents) {
  contents.setWindowOpenHandler(() => ({action: "deny"}));
  contents.on("will-navigate", event => event.preventDefault());
  contents.on("will-frame-navigate", event => event.preventDefault());
  contents.on("will-attach-webview", event => event.preventDefault());
  contents.session.setPermissionCheckHandler(() => false);
  contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
}

function startSource(spec) {
  const theme = spec?.meta?.theme === "light" ? "light" : "dark";
  return `document.documentElement.dataset.theme=${JSON.stringify(theme)};window.__SCENE3D_START(${canonicalSpecJSON(spec)})`;
}

export function createScene3DView(parent, onEdit = () => {}, onDetached = () => {}) {
  let view;
  let chain = Promise.resolve();
  let pendingSpec = null;
  let editing = false;
  let pageReady = false;
  let started = false;
  let bounds = null;
  let viewShown = false;
  let resumedPainting = false;
  let subscribed = false;
  // While the host stays hidden, throttling alone keeps the last embedded
  // picture. A frame subscription is the capture path that asks for new
  // frames, so a later capture shows the sheet instead of that picture.
  // A visible window already composites, and the subscription copies every
  // frame, so it is only held for a hidden host.
  function endSubscription() {
    if (!subscribed) return;
    subscribed = false;
    if (view && !view.webContents.isDestroyed()) {
      try { view.webContents.endFrameSubscription(); } catch { /* The subscription already ended. */ }
    }
  }
  if (!parent.isDestroyed()) parent.on("show", endSubscription);
  const enqueue = action => {
    const run = chain.then(action, action);
    chain = run.catch(() => {});
    return run;
  };
  function sized() {
    return !!bounds && bounds.width >= 8 && bounds.height >= 8;
  }
  function ensure() {
    if (view && !view.webContents.isDestroyed()) return view;
    // A recreated native child has no bounds until its own first layout.
    // Reusing the previous child's rectangle starts the camera at 1px wide.
    bounds = null;
    view = new WebContentsView({webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      nodeIntegrationInSubFrames: false, webviewTag: false, navigateOnDragDrop: false,
      partition: "diagramengine-scene3d",
    }});
    const child = view;
    child.webContents.once("destroyed", () => {
      if (view !== child) return;
      view = undefined;
      viewShown = subscribed = pageReady = started = resumedPainting = false;
      pendingSpec = null;
      if (!parent.isDestroyed() && !parent.webContents?.isDestroyed()) onDetached();
    });
    harden(view.webContents);
    view.webContents.on("console-message", (details, _level, message) => {
      const text = typeof message === "string" ? message.trim() : "";
      const extra = details && typeof details.message === "string" ? details.message.trim() : "";
      if (text === "DE3D-EDIT" || extra === "DE3D-EDIT") onEdit();
    });
    view.setBackgroundColor("#0c1016");
    view.setVisible(false);
    parent.contentView.addChildView(view);
    pageReady = false;
    started = false;
    viewShown = false;
    resumedPainting = false;
    subscribed = false;
    return view;
  }
  // A hidden host composites a child only in the hidden-but-painting state.
  // setBackgroundThrottling(false) enters that state when the widget is
  // already hidden and has a document. Calling it before then only sets
  // disable_hidden_, which swallows the hide and leaves the last picture
  // in the capture. The true/false pair forces the transition once this
  // document is loaded and the view has real bounds.
  function resumePainting() {
    if (resumedPainting || !viewShown || !view || view.webContents.isDestroyed() || !pageReady || !sized()) return;
    resumedPainting = true;
    view.webContents.setBackgroundThrottling(true);
    view.webContents.setBackgroundThrottling(false);
    if (!parent.isDestroyed() && !parent.isVisible() && !subscribed) {
      subscribed = true;
      view.webContents.beginFrameSubscription(() => {});
    }
  }
  // The runtime fits the camera from the canvas size. Start only after the
  // view has real bounds, or the first fit uses a degenerate aspect and the
  // model stays a speck when the pane later receives its layout size.
  async function begin() {
    if (!view || view.webContents.isDestroyed() || !pendingSpec || started || !pageReady || !sized()) return;
    started = true;
    await view.webContents.executeJavaScript(startSource(pendingSpec));
    if (editing) await view.webContents.executeJavaScript("document.getElementById('autosave-tip').hidden=false;window.DE3D&&window.DE3D.setEditable(true)");
  }
  async function show(spec, nextEditing = false) {
    editing = !!nextEditing;
    const page = ensure();
    pendingSpec = spec;
    started = false;
    pageReady = false;
    resumedPainting = false;
    await page.webContents.loadFile(htmlPath);
    pageReady = true;
    resumePainting();
    await begin();
  }
  async function readState() {
    if (!view || view.webContents.isDestroyed()) return null;
    try { return await view.webContents.executeJavaScript("window.DE3D ? window.DE3D.state() : null"); }
    catch { return null; }
  }
  return {
    validate: validateScene3D,
    readSpec() {
      if (!view || view.webContents.isDestroyed()) return Promise.resolve(null);
      return view.webContents.executeJavaScript("window.DE3D ? window.DE3D.spec() : null").catch(() => null);
    },
    show: (spec, nextEditing = false) => enqueue(() => show(spec, nextEditing)),
    reload(spec) {
      return enqueue(async () => {
        const previous = await readState();
        await show(spec, editing);
        if (!previous || !view || view.webContents.isDestroyed()) return;
        try {
          await view.webContents.executeJavaScript(`window.DE3D&&window.DE3D.applyState(${canonicalSpecJSON(previous)})`);
        } catch { /* A removed part can reject selection; camera was already applied. */ }
      });
    },
    // CSS pixels from #visual-pane match DIP. Non-positive sizes are ignored.
    setBounds(next) {
      if (!view || view.webContents.isDestroyed()) return;
      const x = Math.round(Number(next?.x));
      const y = Math.round(Number(next?.y));
      const width = Math.round(Number(next?.width));
      const height = Math.round(Number(next?.height));
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
        view.setVisible(false);
        viewShown = false;
        resumedPainting = false;
        endSubscription();
        return;
      }
      bounds = {x, y, width, height};
      view.setBounds(bounds);
      view.setVisible(true);
      viewShown = true;
      resumePainting();
      void enqueue(() => begin());
    },
    close() {
      if (!view) return;
      const page = view;
      endSubscription();
      view = undefined;
      viewShown = false;
      resumedPainting = false;
      if (!parent.isDestroyed()) parent.contentView.removeChildView(page);
      if (!page.webContents.isDestroyed()) page.webContents.close({waitForBeforeUnload: false});
    },
  };
}
