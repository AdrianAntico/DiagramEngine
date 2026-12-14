// Default to source Electron. Optionally exercise a packaged Studio with --hardware.
const hardware=process.argv.includes("--hardware");
const packaged=process.env.STUDIO_CHECK_DIR;
// The 3D page is a WebContentsView, so pixels and DE3D come from that webContents, not the main window.
// SwiftShader flags are harness-only. A missing browser or WebGL2 context is UNAVAILABLE and is not a pass.
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {existsSync, mkdirSync, readFileSync, writeFileSync} = require("node:fs");
const {mkdtemp, writeFile} = require("node:fs/promises");
const {tmpdir} = require("node:os");
const {join, resolve} = require("node:path");

const SWIFTSHADER = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-gpu-sandbox"];
const ROOT = resolve(__dirname, "..");
const KERNEL = packaged ? join(packaged,"resources/app/dist/kernel.mjs") : join(ROOT, "inst", "assets", "kernel.mjs");
const FIXTURES = join(ROOT, "tests", "fixtures", "scene3d");
const evidenceRoot = resolve(process.argv[2] || join(tmpdir(), "scene3d-studio-evidence"));

function loadPlaywright() {
  const candidates = [
    process.env.DIAGRAMENGINE_PLAYWRIGHT,
    "playwright",
    "C:\\Users\\Bizon\\AppData\\Roaming\\Python\\Python312\\site-packages\\playwright\\driver\\package",
  ].filter(Boolean);
  let last;
  for (const name of candidates) {
    try { return require(name); }
    catch (error) { last = error; }
  }
  const error = last || new Error("playwright was not found");
  console.log("UNAVAILABLE " + (error.stack || error.message));
  return null;
}

function electronExecutable() {
  const exe = packaged ? join(packaged,"DiagramEngine Studio.exe") : join(__dirname, "node_modules", "electron", "dist", process.platform === "win32" ? "electron.exe" : "electron");
  if (!existsSync(exe)) {
    console.log("UNAVAILABLE source Electron is not installed at " + exe);
    return null;
  }
  return exe;
}

function compileScene(scene) {
  const run = spawnSync(process.execPath, [KERNEL], {
    input: JSON.stringify({operation: "compileScene3D", scene}),
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    timeout: 120000,
    windowsHide: true,
  });
  if (run.status !== 0) throw new Error((run.stderr || run.error && run.error.message || "compile failed").slice(0, 800));
  const html = JSON.parse(run.stdout);
  if (typeof html !== "string" || !html.includes('id="de-scene3d-spec"')) throw new Error("compileScene3D did not return scene HTML");
  return html;
}

function tamperSpec(html) {
  const needle = 'id="de-scene3d-spec">';
  const at = html.indexOf(needle);
  if (at < 0) throw new Error("compiled HTML has no spec script");
  return html.slice(0, at + needle.length) + " " + html.slice(at + needle.length);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const playwright = loadPlaywright();
  const executable = electronExecutable();
  if (!playwright?._electron || !executable) {
    console.log("COUNTS studio-scene3d=0/1");
    process.exit(1);
  }
  mkdirSync(evidenceRoot, {recursive: true});
  const folder = await mkdtemp(join(evidenceRoot, "studio-scene3d-"));
  const results = [];
  const ok = (name, pass, detail = "") => {
    results.push({name, pass: !!pass, detail});
    console.log((pass ? "PASS  " : "FAIL  ") + name + (detail ? "  — " + detail : ""));
  };
  const titles = {};
  for (const name of ["fourbar", "single", "ls1"]) {
    titles[name] = JSON.parse(readFileSync(join(FIXTURES, name + ".scene3d.json"), "utf8")).meta.title;
  }
  const compiledPath = join(folder, "fourbar.html");
  const tamperedPath = join(folder, "fourbar-tampered.html");
  const foreignPath = join(folder, "notes.html");
  const livePath = join(folder, "live.scene3d.json");
  writeFileSync(compiledPath, compileScene(JSON.parse(readFileSync(join(FIXTURES, "fourbar.scene3d.json"), "utf8"))));
  writeFileSync(tamperedPath, tamperSpec(readFileSync(compiledPath, "utf8")));
  writeFileSync(foreignPath, "<!doctype html><html><head><title>Notes</title></head><body><p>Hello</p></body></html>\n");
  writeFileSync(livePath, readFileSync(join(FIXTURES, "fourbar.scene3d.json")));

  let app;
  try {
    app = await playwright._electron.launch({
      executablePath: executable,
      args: [...(packaged ? [] : [resolve(__dirname)]), "--studio-background", "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows", ...(hardware ? [] : SWIFTSHADER)],
      cwd: folder,
      timeout: 30000,
      env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")},
    });
  } catch (error) {
    console.log("UNAVAILABLE " + (error.stack || error.message));
    console.log("COUNTS studio-scene3d=0/1");
    process.exit(1);
  }
  const watchdog = setTimeout(() => { try { app.process().kill(); } catch { /* already gone */ } }, 420000);
  watchdog.unref();
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  async function installDialogs() {
    await app.evaluate(({dialog}) => {
      global.__files = [];
      global.__boxes = 0;
      dialog.showOpenDialog = async () => {
        const file = global.__files.shift();
        return file ? {canceled: false, filePaths: [file]} : {canceled: true, filePaths: []};
      };
      dialog.showMessageBox = async () => { global.__boxes += 1; return {response: 0}; };
      dialog.showSaveDialog = async () => ({canceled: true, filePath: ""});
    });
  }
  async function queueFile(file) {
    await app.evaluate((_electron, path) => { global.__files.push(path); }, file);
  }
  async function messageBoxes() {
    return app.evaluate(() => global.__boxes || 0);
  }
  async function sceneEval(code) {
    return app.evaluate(async ({webContents}, source) => {
      const view = webContents.getAllWebContents().find(contents =>
        !contents.isDestroyed() && (contents.getURL() || "").includes("scene3d.html"));
      if (!view) return {missing: true};
      view.setBackgroundThrottling(false);
      try { return await view.executeJavaScript(source, true); }
      catch (error) { return {error: String(error && error.message || error)}; }
    }, code);
  }
  async function sceneShot(name, canvasOnly) {
    const box = canvasOnly ? await sceneEval(`(() => {
      const rect = document.getElementById("gl").getBoundingClientRect();
      return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
    })()`) : null;
    const shot = await app.evaluate(async ({webContents}, rect) => {
      const view = webContents.getAllWebContents().find(contents =>
        !contents.isDestroyed() && (contents.getURL() || "").includes("scene3d.html"));
      if (!view) return {missing: true};
      view.setBackgroundThrottling(false);
      const image = await view.capturePage(rect && rect.width > 1 ? rect : undefined, {stayHidden: true});
      if (!image || image.isEmpty()) return {empty: true};
      const size = image.getSize();
      const bitmap = image.toBitmap();
      let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
      const colors = new Set();
      const pixels = Math.floor(bitmap.length / 4);
      const step = Math.max(1, Math.floor(pixels / 5000));
      for (let index = 0; index < bitmap.length; index += step * 4) {
        const b = bitmap[index], g = bitmap[index + 1], r = bitmap[index + 2];
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
        if (b < minB) minB = b;
        if (b > maxB) maxB = b;
        colors.add((r >> 4) * 256 + (g >> 4) * 16 + (b >> 4));
      }
      return {
        width: size.width, height: size.height, colors: colors.size,
        span: (maxR - minR) + (maxG - minG) + (maxB - minB),
        png: image.toPNG().toString("base64"),
      };
    }, box);
    if (shot && shot.png) await writeFile(join(folder, name), Buffer.from(shot.png, "base64"));
    return shot || {missing: true};
  }
  async function clickMenu(label) {
    await app.evaluate(({Menu}, name) => {
      const walk = items => {
        for (const item of items || []) {
          if (item.label === name) { item.click(); return true; }
          if (item.submenu && walk(item.submenu.items)) return true;
        }
        return false;
      };
      if (!walk(Menu.getApplicationMenu().items)) throw new Error("Menu item missing: " + name);
    }, label);
  }
  async function waitScene(title, ms = 90000, previousFirst = null) {
    const start = Date.now();
    let last = "not started";
    while (Date.now() - start < ms) {
      const info = await sceneEval(`(() => {
        const canvas = document.getElementById("gl");
        const text = (document.body && document.body.innerText || "").slice(0, 240);
        if (!window.DE3D || DE3D.firstFrameMs == null) return {ready: false, text, width: canvas ? canvas.width : 0};
        return {
          ready: true,
          title: document.getElementById("t1").textContent,
          subtitle: document.getElementById("t2").textContent,
          width: canvas.width,
          height: canvas.height,
          firstFrameMs: DE3D.firstFrameMs,
          tris: DE3D.tris,
          view: DE3D.state().view,
        };
      })()`);
      last = JSON.stringify(info);
      const fresh = previousFirst == null || (info && info.firstFrameMs !== previousFirst);
      if (info && info.ready && info.width > 32 && info.height > 32 && fresh && (!title || info.title === title)) return info;
      if (info && info.text && info.text.includes("WebGL2 is not available")) {
        console.log("UNAVAILABLE " + info.text);
        return info;
      }
      const alert = ((await page.textContent("#workspace-alert")) || "").trim();
      if (alert) throw new Error("workspace alert while opening " + (title || "scene") + ": " + alert);
      await sleep(250);
    }
    throw new Error("scene was not ready (" + (title || "any") + "): " + last);
  }
  async function proveCanvas(label) {
    const info = await sceneEval(`(() => {
      const canvas = document.getElementById("gl");
      const gl = canvas.getContext("webgl2");
      if (!gl) return {webgl2: false, text: (document.body.innerText || "").slice(0, 240), width: canvas.width, height: canvas.height};
      if (window.DE3D) DE3D.renderOnce();
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      return {
        webgl2: true,
        width: canvas.width,
        height: canvas.height,
        renderer,
        vendor: debug ? String(gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR)),
        tris: window.DE3D ? DE3D.tris : 0,
      };
    })()`);
    const shot = await sceneShot(label + ".png", true);
    const varied = shot && !shot.empty && !shot.missing && shot.width > 32 && shot.height > 32 && shot.colors >= 8 && shot.span >= 24;
    const software = info && /swiftshader|llvmpipe|softpipe|warp|software/i.test(info.renderer || "");
    const detail = info && info.webgl2
      ? (software ? "software-rendering " : "renderer ") + info.renderer + " " + info.width + "x" + info.height + " tris=" + info.tris + " colors=" + (shot && shot.colors) + " span=" + (shot && shot.span)
      : JSON.stringify(info);
    if (info && info.text && String(info.text).includes("WebGL2 is not available")) console.log("UNAVAILABLE " + info.text);
    ok(label + " WebGL2 canvas is non-blank", !!(info && info.webgl2 && info.width > 0 && info.height > 0 && info.tris > 0 && varied), detail);
    if(hardware) ok(label+" native GPU",!!info?.renderer && !software && !/basic render|virtual|microsoft basic/i.test(info.renderer),info?.renderer);
    return {info, shot};
  }
  async function openFileButton() {
    await page.locator("#project-more").click();
    await page.locator("#openScene3D").click();
  }
  async function remember(file) {
    await page.waitForFunction(path => [...document.querySelectorAll("#recent option")].some(option => option.value === path), file);
  }

  try {
    await app.evaluate(({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw new Error("Verification window is visible");
      window.setContentSize(1440, 900);
      window.webContents.setBackgroundThrottling(false);
    });
    await installDialogs();
    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine);
    const projectBefore = await page.$eval("#diagram", root => JSON.stringify(root.diagramEngine.Save()));
    const titleBefore = await page.textContent("#title");
    ok("Close 3D view button text", (await page.locator("#closeScene3D").textContent()) === "Close 3D view");
    ok("initial project is untitled", (titleBefore || "").trim() === "Untitled project");

    await queueFile(join(FIXTURES, "fourbar.scene3d.json"));
    await clickMenu("Open 3D Scene…");
    const fourbar = await waitScene(titles.fourbar);
    ok("File menu opens fourbar", fourbar.title === titles.fourbar, fourbar.title + " firstFrameMs=" + fourbar.firstFrameMs);
    await proveCanvas("fourbar-file");
    await sceneShot("fourbar-3d-window.png", false);
    const kinds = await sceneEval(`DE3D.drillTargets("crank")`);
    ok("crank drill kinds", Array.isArray(kinds) && kinds.join(",") === "section2d,exploded,focus", JSON.stringify(kinds));
    const want = {section2d: "2d", exploded: "exploded", focus: "focus"};
    if (Array.isArray(kinds)) {
      for (let index = 0; index < kinds.length; index++) {
        const kind = kinds[index];
        const opened = await sceneEval(`(() => {
          const li = document.querySelector('#tree [data-id="crank"]');
          if (!li) return {error: "crank row missing"};
          let parent = li.parentElement.closest("[role=treeitem]");
          while (parent) { parent.setAttribute("aria-expanded", "true"); parent = parent.parentElement.closest("[role=treeitem]"); }
          li.querySelector(":scope > .row").click();
          li.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
          return {sel: DE3D.state().sel, chooser: DE3D.chooser()};
        })()`);
        await sleep(200);
        const chooser = opened && opened.chooser || await sceneEval("DE3D.chooser()");
        await sceneEval(`window.dispatchEvent(new KeyboardEvent("keydown", {key: ${JSON.stringify(String(index + 1))}, bubbles: true}))`);
        const start = Date.now();
        let state = null;
        while (Date.now() - start < 8000) {
          state = await sceneEval("(() => ({view: DE3D.state().view, busy: DE3D.busy(), chooser: DE3D.chooser()}))()");
          if (state && state.view === want[kind] && !state.busy) break;
          await sleep(150);
        }
        ok("crank " + kind + " via tree, Enter, and key " + (index + 1),
          !!(chooser && chooser.kinds && chooser.kinds[index] === kind && state && state.view === want[kind]),
          JSON.stringify({chooser, state}));
        if (kind === "section2d") {
          const sheet = await sceneEval("(() => { const page = document.getElementById('page2d'); return {hidden: page.hidden, nodes: document.querySelectorAll('#sheet [data-node]').length, hi: document.querySelectorAll('#sheet [data-node].hi').length, shown: page.classList.contains('show')}; })()");
          ok("crank section2d sheet is drawn and highlighted", !!(sheet && sheet.hidden === false && sheet.nodes > 0 && sheet.hi > 0 && sheet.shown === true), JSON.stringify(sheet));
        }
        await sceneShot("fourbar-" + kind + ".png", false);
        await sceneEval("DE3D.back()");
        const backStart = Date.now();
        let back = null;
        while (Date.now() - backStart < 8000) {
          back = await sceneEval("(() => ({view: DE3D.state().view, busy: DE3D.busy()}))()");
          if (back && back.view === "3d" && !back.busy) break;
          await sleep(150);
        }
        ok("crank " + kind + " Back returns to 3d", !!(back && back.view === "3d" && !back.busy), JSON.stringify(back));
      }
    }

    await queueFile(join(FIXTURES, "single.scene3d.json"));
    await openFileButton();
    const single = await waitScene(titles.single);
    ok("File button opens single", single.title === titles.single, "firstFrameMs=" + single.firstFrameMs);
    await proveCanvas("single-file");
    await remember(join(FIXTURES, "fourbar.scene3d.json"));
    await remember(join(FIXTURES, "single.scene3d.json"));

    const queuedBefore = await app.evaluate(() => global.__files.length);
    await queueFile(join(FIXTURES, "ls1.scene3d.json"));
    await page.keyboard.press("Control+o");
    await sleep(600);
    const queuedAfterKey = await app.evaluate(() => global.__files.length);
    if (queuedAfterKey === queuedBefore + 1) await clickMenu("Open Project");
    const ls1 = await waitScene(titles.ls1, 120000);
    ok("Ctrl+O or its Open Project command opens ls1", ls1.title === titles.ls1,
      "firstFrameMs=" + ls1.firstFrameMs + " tris=" + ls1.tris + (queuedAfterKey === queuedBefore ? " via Ctrl+O" : " via Open Project menu"));
    const ls1Canvas = await proveCanvas("ls1-file");
    if(hardware) {
      const sample=await sceneEval(`new Promise(resolve=>{
        const frames=[],canvas=document.getElementById("gl"),gl=canvas.getContext("webgl2");
        let start,last;
        function draw(t){
          if(last!==undefined)frames.push(t-last);
          else start=t;
          last=t;
          DE3D.renderOnce();
          if(t-start<5000)return requestAnimationFrame(draw);
          frames.sort((a,b)=>a-b);
          const pct=q=>frames[Math.ceil(frames.length*q)-1];
          resolve({frames:frames.length,elapsedMs:t-start,median:pct(.5),p95:pct(.95),
            worst:pct(1),over50:frames.filter(v=>v>50).length,contextLost:gl.isContextLost()});
        }
        requestAnimationFrame(draw);
      })`);
      ok("V8 sustained redraw",sample.frames>0&&sample.contextLost===false,JSON.stringify(sample));
    }
    console.log("LS1 studio renderer " + JSON.stringify({
      firstFrameMs: ls1.firstFrameMs, tris: ls1.tris, renderer: ls1Canvas.info && ls1Canvas.info.renderer,
      software: !!(ls1Canvas.info && /swiftshader|llvmpipe|softpipe|warp|software/i.test(ls1Canvas.info.renderer || "")),
    }));
    await remember(join(FIXTURES, "ls1.scene3d.json"));
    const copy=join(folder,"Copy.scene3d.json");
    await app.evaluate(({dialog},path)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:path});},copy);
    await page.locator("#copyScene").click();
    await page.waitForFunction(()=>document.querySelector("#status").textContent.includes("Saved Copy.scene3d.json"));
    assert.deepEqual(JSON.parse(readFileSync(copy,"utf8")),JSON.parse(readFileSync(join(FIXTURES,"ls1.scene3d.json"),"utf8")));
    ok("Scene copy matches source and leaves the open scene active",
       await page.locator("#scene-name").textContent()==="ls1.scene3d.json" && await page.locator("#save").isHidden());
    await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>({canceled:true,filePath:""});});

    for (const name of ["fourbar", "single", "ls1"]) {
      await page.locator("#project-more").click();
      await page.locator("#recent").selectOption(join(FIXTURES, name + ".scene3d.json"));
      const opened = await waitScene(titles[name], name === "ls1" ? 120000 : 90000);
      ok("Recent opens " + name, opened.title === titles[name], opened.title);
      if (name !== "ls1") await proveCanvas(name + "-recent");
      else {
        const info = await sceneEval("(() => ({width: document.getElementById('gl').width, tris: DE3D.tris, webgl: !!document.getElementById('gl').getContext('webgl2')}))()");
        ok("Recent ls1 keeps a WebGL2 canvas", !!(info && info.webgl && info.width > 0 && info.tris > 0), JSON.stringify(info));
      }
    }

    await queueFile(compiledPath);
    await openFileButton();
    const htmlScene = await waitScene(titles.fourbar);
    ok("compiled HTML opens", htmlScene.title === titles.fourbar && htmlScene.view === "3d", htmlScene.title);
    await proveCanvas("compiled-html");
    const specFormat = await sceneEval("DE3D.spec().format");
    ok("compiled HTML spec is DiagramEngineScene3D", specFormat === "DiagramEngineScene3D", String(specFormat));
    const htmlEdit = await sceneEval(`(() => {
      const before = JSON.stringify(DE3D.spec());
      const nudged = DE3D.nudge ? DE3D.nudge(0, 5) : false;
      return {
        editable: !!(DE3D.editState && DE3D.editState().editable),
        hasMove: !!document.getElementById("btnEditMove"),
        nudged,
        same: JSON.stringify(DE3D.spec()) === before,
      };
    })()`);
    ok("compiled HTML stays read-only", !!(htmlEdit && htmlEdit.editable === false && htmlEdit.hasMove === false && htmlEdit.nudged === false && htmlEdit.same === true), JSON.stringify(htmlEdit));

    await queueFile(tamperedPath);
    await openFileButton();
    const hashAlert = await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent.includes("hash mismatch"))
      .then(() => page.textContent("#workspace-alert")).catch(() => page.textContent("#workspace-alert"));
    const stillCompiled = await sceneEval("(() => DE3D.spec().meta.title)()");
    ok("tampered HTML is rejected", String(hashAlert).includes("hash mismatch") && stillCompiled === titles.fourbar, String(hashAlert));

    await queueFile(foreignPath);
    await openFileButton();
    const foreignAlert = await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent.includes("not a DiagramEngine scene3d HTML file"))
      .then(() => page.textContent("#workspace-alert")).catch(() => page.textContent("#workspace-alert"));
    ok("non-DiagramEngine HTML is rejected", String(foreignAlert).includes("not a DiagramEngine scene3d HTML file"), String(foreignAlert));

    const beforeLive = await sceneEval("window.DE3D ? DE3D.firstFrameMs : null");
    await queueFile(livePath);
    await clickMenu("Open 3D Scene…");
    await waitScene(titles.fourbar, 90000, beforeLive);
    const marked = await sceneEval(`(() => {
      const state = DE3D.state();
      const cam = Object.assign({}, state.cam, {az: state.cam.az + 0.35});
      DE3D.applyState({sel: "crank", cam});
      return DE3D.state();
    })()`);
    ok("live scene accepts a camera and selection", !!(marked && marked.sel === "crank"), JSON.stringify(marked && {sel: marked.sel, az: marked.cam && marked.cam.az}));
    const live = JSON.parse(readFileSync(livePath, "utf8"));
    live.meta.subtitle = "studio-reload-marker";
    writeFileSync(livePath, JSON.stringify(live));
    let afterReload = null;
    const reloadStart = Date.now();
    while (Date.now() - reloadStart < 15000) {
      afterReload = await sceneEval("(() => window.DE3D ? {subtitle: document.getElementById('t2').textContent, state: DE3D.state(), first: DE3D.firstFrameMs} : {missing:true})()");
      if (afterReload && afterReload.subtitle && afterReload.subtitle.includes("studio-reload-marker") && afterReload.state && afterReload.state.sel === "crank") break;
      await sleep(200);
    }
    const azDelta = afterReload && afterReload.state ? Math.abs(afterReload.state.cam.az - marked.cam.az) : Infinity;
    ok("valid edit reloads and keeps camera and selection",
      !!(afterReload && afterReload.subtitle && afterReload.subtitle.includes("studio-reload-marker") && afterReload.state.sel === "crank" && azDelta <= 1e-9),
      JSON.stringify(afterReload && {subtitle: afterReload.subtitle, sel: afterReload.state.sel, azDelta}));
    await sceneShot("live-reload.png", false);
    delete live.parts[0].label;
    writeFileSync(livePath, JSON.stringify(live));
    let invalidAlert = "";
    const invalidStart = Date.now();
    while (Date.now() - invalidStart < 10000) {
      invalidAlert = (await page.textContent("#workspace-alert")) || "";
      if (invalidAlert.includes("SCHEMA_REQUIRED") || invalidAlert.includes("E_SCENE")) break;
      await sleep(200);
    }
    const kept = await sceneEval("(() => ({subtitle: document.getElementById('t2').textContent, title: DE3D.spec().meta.title, label: DE3D.spec().parts[0].label}))()");
    const keptShot = await sceneShot("live-invalid.png", true);
    ok("invalid edit shows a code and keeps the last render",
      !!((invalidAlert.includes("SCHEMA_REQUIRED") || invalidAlert.includes("E_SCENE")) && kept && kept.subtitle.includes("studio-reload-marker") && kept.label && keptShot && keptShot.colors >= 8),
      invalidAlert + " " + JSON.stringify(kept));

    const editPath = join(folder, "edit.scene3d.json");
    writeFileSync(editPath, readFileSync(join(FIXTURES, "fourbar.scene3d.json")));
    const beforeEditFrame = await sceneEval("window.DE3D ? DE3D.firstFrameMs : null");
    await queueFile(editPath);
    await clickMenu("Open 3D Scene…");
    await waitScene(titles.fourbar, 90000, beforeEditFrame);
    const moved = await sceneEval(`(() => {
      if (!DE3D.editState || !DE3D.editState().editable) return {editable: false};
      DE3D.applyState({sel: "base"});
      DE3D.editTool("move");
      const part = () => DE3D.spec().parts.find(p => p.id === "base");
      const before = part().geometry.map(g => (g.transform && g.transform.translate && g.transform.translate[0]) || 0);
      const label = part().label;
      const nudged = DE3D.nudge(0, 15);
      const after = part().geometry.map(g => g.transform && g.transform.translate && g.transform.translate[0]);
      return {editable: true, nudged, before, after, label, tool: DE3D.editState().tool, handles: document.querySelectorAll("#edithandles .eh-knob").length};
    })()`);
    const movedOk = !!(moved && moved.editable && moved.nudged === true && moved.tool === "move" && moved.handles === 3
      && Array.isArray(moved.after) && moved.after.length > 0 && moved.after.every((v, i) => Math.abs(v - moved.before[i] - 15) < 1e-6));
    ok("json scene enables move handles", movedOk, JSON.stringify(moved));
    const translateOf = parsed => {
      const part = parsed.parts.find(p => p.id === "base");
      return part && part.geometry[0] && part.geometry[0].transform && part.geometry[0].transform.translate
        ? part.geometry[0].transform.translate[0] : null;
    };
    let savedTranslate = null;
    const saveStart = Date.now();
    while (Date.now() - saveStart < 8000) {
      savedTranslate = translateOf(JSON.parse(readFileSync(editPath, "utf8")));
      if (typeof savedTranslate === "number" && Math.abs(savedTranslate - ((moved && moved.before && moved.before[0]) || 0) - 15) < 1e-6) break;
      savedTranslate = null;
      await sleep(200);
    }
    ok("move is saved into the scene3d json", typeof savedTranslate === "number", "translate " + savedTranslate);
    const labeled = await sceneEval(`DE3D.setPart({label: "Ground link"})`);
    let labeledOk = false;
    const labelStart = Date.now();
    while (Date.now() - labelStart < 8000) {
      const parsed = JSON.parse(readFileSync(editPath, "utf8"));
      if (parsed.parts.find(p => p.id === "base").label === "Ground link" && Math.abs(translateOf(parsed) - savedTranslate) < 1e-6) { labeledOk = true; break; }
      await sleep(200);
    }
    ok("part label is saved into the scene3d json", labeled === true && labeledOk, "setPart " + labeled);
    await sceneEval("DE3D.undoEdit()");
    let undoneLabel = "";
    const undoStart = Date.now();
    while (Date.now() - undoStart < 8000) {
      const parsed = JSON.parse(readFileSync(editPath, "utf8"));
      const label = parsed.parts.find(p => p.id === "base").label;
      if (label !== "Ground link" && Math.abs(translateOf(parsed) - savedTranslate) < 1e-6) { undoneLabel = label; break; }
      await sleep(200);
    }
    ok("undo writes the previous part label", undoneLabel === (moved && moved.label), undoneLabel || "label stayed edited");
    await sceneEval("DE3D.redoEdit()");
    let redone = false;
    const redoStart = Date.now();
    while (Date.now() - redoStart < 8000) {
      const parsed = JSON.parse(readFileSync(editPath, "utf8"));
      if (parsed.parts.find(p => p.id === "base").label === "Ground link") { redone = true; break; }
      await sleep(200);
    }
    ok("redo writes the edited part label", redone, redone ? "Ground link" : "label was not restored");

    await page.locator("#closeScene3D").click();
    await page.waitForFunction(() => document.querySelector("#closeScene3D").hidden);
    const projectAfter = await page.$eval("#diagram", root => JSON.stringify(root.diagramEngine.Save()));
    const titleAfter = ((await page.textContent("#title")) || "").trim();
    const sceneGone = await sceneEval("1");
    const boxes = await messageBoxes();
    ok("Close 3D view leaves the project untouched",
      projectAfter === projectBefore && titleAfter === "Untitled project" && sceneGone && sceneGone.missing === true && boxes === 0,
      "title=" + titleAfter + " boxes=" + boxes + " scene=" + JSON.stringify(sceneGone) + " same=" + (projectAfter === projectBefore));
    await queueFile(join(FIXTURES,"single.scene3d.json"));
    await openFileButton();
    await waitScene(titles.single,30000);
    await app.evaluate(({webContents})=>webContents.getAllWebContents().find(w=>w.getURL().includes("scene3d.html")).close());
    await page.locator("#scene-file").waitFor({state:"hidden",timeout:6000});
    ok("Unexpected viewer exit restores the editor",await page.locator("#save").isVisible() && (await page.locator("#workspace-alert").textContent()).includes("Reopen"));
    await queueFile(join(FIXTURES,"single.scene3d.json"));
    await openFileButton();
    const recovered=await waitScene(titles.single,30000);
    ok("Recovered scene fits its original pane",recovered.width===single.width && recovered.height===single.height,
      JSON.stringify([single.width,single.height,recovered.width,recovered.height]));
    await proveCanvas("recovered-viewer");
    await page.locator("#closeScene3D").click();
    ok("main window stayed free of page errors", pageErrors.length === 0, pageErrors.join(" | "));
    const hidden = await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isVisible());
    ok("verification window stayed hidden", hidden === false);
  } catch (error) {
    ok("studio scene3d harness", false, error.stack || error.message);
    if (String(error && error.message || error).includes("WebGL2 is not available")) console.log("UNAVAILABLE " + error.message);
  } finally {
    clearTimeout(watchdog);
    writeFileSync(join(folder, "summary.json"), JSON.stringify({
      passed: results.filter(item => item.pass).length,
      total: results.length,
      results,
    }, null, 2));
    console.log("EVIDENCE " + folder);
    if (app) await app.close().catch(() => {});
  }
  const passed = results.filter(item => item.pass).length;
  console.log("COUNTS studio-scene3d=" + passed + "/" + results.length);
  process.exit(passed === results.length && results.length > 0 ? 0 : 1);
})().catch(error => {
  console.log("UNAVAILABLE " + (error.stack || error.message));
  console.log("COUNTS studio-scene3d=0/1");
  process.exit(1);
});
