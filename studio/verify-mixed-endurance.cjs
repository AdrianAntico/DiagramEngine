const assert = require("node:assert/strict");
const {execFile} = require("node:child_process");
const {createHash} = require("node:crypto");
const {openSync, writeSync, closeSync, unlinkSync} = require("node:fs");
const {mkdir, mkdtemp, readFile, stat, writeFile} = require("node:fs/promises");
const {createServer} = require("node:http");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {promisify} = require("node:util");

const model = "studio-endurance-witness:1";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const native = page => page.$eval("#diagram", root => root.diagramEngine.Save());
const button = (page, name) => page.getByRole("button", {name, exact:typeof name === "string"});
const wait = (page, test, value) => page.waitForFunction(test, value, {polling:40});
const ms = value => Math.round(value * 10) / 10;

async function hiddenSession(executable, folder, profile, providerURL, files, exercise) {
  const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
  const app = await _electron.launch({
    executablePath:executable, cwd:folder, timeout:15000,
    args:["--studio-background", "--disable-renderer-backgrounding", "--enable-precise-memory-info"],
    env:{...process.env, DIAGRAMENGINE_STUDIO_PROFILE:profile,
      AWGENAI_LOCAL_BASE_URL:providerURL, AWGENAI_LM_STUDIO_BASE_URL:""},
  });
  const guard = setTimeout(() => app.process().kill(), 75000);
  guard.unref();
  try {
    const page = await app.firstWindow(), errors = [];
    page.setDefaultTimeout(7500);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, targets) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Mixed workflow requires hidden Studio");
      window.setContentSize(1380, 920);
      window.webContents.setBackgroundThrottling(false);
      // Hidden Electron windows can deliver one frame per second without a compositor consumer.
      window.webContents.beginFrameSubscription(true,()=>{});
      globalThis.nextEnduranceOpen = targets.input;
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[globalThis.nextEnduranceOpen]});
      dialog.showSaveDialog = async (_window, options) => ({
        canceled:false, filePath:options.title === "Export diagram" && options.filters.some(f=>f.extensions.includes("json")) ? targets.output : targets.project,
      });
      dialog.showMessageBox = async (_window, options) => {
        throw Error("Unexpected native dialog: " + options.message);
      };
    },files);
    await wait(page, () => document.querySelector("#diagram")?.diagramEngine?.flow);
    const result = await exercise(page, app);
    assert.deepEqual(errors, []);
    assert.ok(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window=>!window.isVisible())));
    return result;
  } finally {
    // Exiting only this dedicated process leaves the explicit recovery checkpoint intact.
    await app.evaluate(({app:owned}) => {setTimeout(() => owned.exit(0), 0);}).catch(() => {});
    await app.close().catch(() => {});
    clearTimeout(guard);
  }
}

function controlledProvider() {
  const journal = [];
  let online = true, receiveRequest, receiveAbort;
  const requested = new Promise(resolve => {receiveRequest = resolve;});
  const aborted = new Promise(resolve => {receiveAbort = resolve;});
  const server = createServer(async (request, response) => {
    const send = (code, result) => {
      if (!response.destroyed) response.writeHead(code, {"Content-Type":"application/json"}).end(JSON.stringify(result));
    };
    if (request.url === "/api/tags") {
      journal.push({route:"models", available:online});
      return online ? send(200, {models:[{name:model,size:1024,details:{families:["llama"]}}]})
                    : send(503, {error:"fixture offline"});
    }
    if (request.url === "/api/show") return send(200, {capabilities:["completion"]});
    if (request.url !== "/api/generate") return send(404, {});
    try {
      let raw = "", bytes = 0;
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > 3_800_000) throw Error("Provider input exceeded test limit");
        raw += chunk;
      }
      const generation = JSON.parse(raw);
      assert.equal(generation.model, model);
      assert.equal(generation.stream, false);
      assert.match(generation.prompt, /Hold this endurance request/);
      const record = {route:"generation", disconnected:false, replied:false};
      assert.equal(journal.filter(entry => entry.route === "generation").length, 0);
      journal.push(record);
      receiveRequest();
      const limit = setTimeout(() => {
        record.replied = true;
        send(503, {error:"fixture timeout"});
      },10000);
      response.once("close", () => {
        clearTimeout(limit);
        record.disconnected = true;
        receiveAbort();
      });
    } catch (error) {
      journal.push({route:"failed", error:error.message});
      send(400, {error:error.message});
    }
  });
  return {server, journal, requested, aborted, offline:() => {online = false;}};
}

async function within(promise, message) {
  let timeout;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error(message)), 9000);
    })]);
  } finally {clearTimeout(timeout);}
}

async function quiescentHeap(page, directory, checkpoint, capture) {
  const session = await page.context().newCDPSession(page);
  try {
    // Use the same idle interval, garbage collection, and CDP session per sample.
    await new Promise(resolve => setTimeout(resolve, 250));
    await session.send("HeapProfiler.collectGarbage");
    const heap = await session.send("Runtime.getHeapUsage");
    const dom = await session.send("Memory.getDOMCounters");
    if (!capture) return {heap, dom};
    const file = join(directory, checkpoint + ".heapsnapshot");
    const fd = openSync(file, "wx"), digest = createHash("sha256");
    let bytes = 0, complete = false;
    const receive = ({chunk}) => {
      const data = Buffer.from(chunk);
      bytes += data.length;
      if (bytes <= 128 * 1024 * 1024) {
        writeSync(fd, data);
        digest.update(data);
      }
    };
    try {
      session.on("HeapProfiler.addHeapSnapshotChunk", receive);
      await session.send("HeapProfiler.takeHeapSnapshot", {reportProgress:false});
      assert.ok(bytes > 0 && bytes <= 128 * 1024 * 1024, "Renderer heap snapshot outside bounded fixture size");
      complete = true;
    } finally {
      session.off("HeapProfiler.addHeapSnapshotChunk", receive);
      closeSync(fd);
      if (!complete) unlinkSync(file);
    }
    return {heap, dom, snapshot:{file, bytes, sha256:digest.digest("hex")}};
  } finally {
    await session.detach();
  }
}

async function memory(page, app, checkpoint, directory, capture = false) {
  const quiescent = process.env.DIAGRAMENGINE_TEST_HEAP === "1"
    ? await quiescentHeap(page, directory, checkpoint, capture) : null;
  const processes = await app.evaluate(({app:owned, BrowserWindow}) => {
    const renderer = BrowserWindow.getAllWindows()[0].webContents.getOSProcessId();
    return Object.fromEntries(owned.getAppMetrics()
      .filter(({pid}) => pid === renderer || pid === process.pid)
      .map(({pid,memory}) => [pid === renderer ? "renderer" : "main",
        {workingSetKiB:memory.workingSetSize, privateKiB:memory.privateBytes ?? null}]));
  });
  return {checkpoint, processes, quiescent, heap:await page.evaluate(() => {
    const value = performance.memory;
    return value ? {usedBytes:value.usedJSHeapSize, committedBytes:value.totalJSHeapSize} : null;
  })};
}

async function modelKey(page, control, keystroke) {
  // Start inside the renderer's input capture phase. End at the native model
  // event and measure two subsequent frame opportunities on a separate clock.
  await control.evaluate(node => {
    window.mixedEnduranceTiming = null;
    const begin = event => {
      if (event.key !== "Enter") return;
      node.removeEventListener("keydown", begin, true);
      const start = performance.now(), mount = document.querySelector("#diagram");
      const committed = ({detail}) => {
        if (detail.reason === "viewport") return;
        mount.removeEventListener("diagramengine:change", committed);
        const commit = performance.now();
        window.mixedEnduranceTiming = {model:commit-start, reason:detail.reason};
        requestAnimationFrame(() => requestAnimationFrame(() => {
          window.mixedEnduranceTiming.afterModelToTwoFrames = performance.now()-commit;
        }));
      };
      mount.addEventListener("diagramengine:change", committed);
    };
    node.addEventListener("keydown", begin, true);
  });
  await control.press(keystroke);
  await wait(page, () => Number.isFinite(window.mixedEnduranceTiming?.afterModelToTwoFrames));
  return page.evaluate(() => window.mixedEnduranceTiming);
}

async function controllerRoundTrip(page, provider) {
  await button(page,"Assistant").press("Enter");
  await page.selectOption("#assistant-route","local");
  await button(page,"List local operator models").click();
  const picker = page.locator("#operator-model");
  await picker.locator(`option[value="${model}"]`).waitFor({state:"attached"});
  await picker.selectOption(model);
  await page.locator("#operator-request").fill("Hold this endurance request. Review the selected diagram.");
  await button(page,"Run agent").click();
  try {
    await within(provider.requested, "The real Studio transport did not reach the test provider.");
  } catch (error) {
    const status = await page.locator("#operator-status").textContent();
    throw Error(error.message + " Status: " + status + " Transport: " + JSON.stringify(provider.journal));
  }
  const cancel = performance.now();
  await button(page,"Cancel request").click();
  try {
    await within(provider.aborted, "The in-flight request did not disconnect from the test provider.");
    await page.getByText("Agent run canceled.",{exact:true}).waitFor();
  } catch (error) {
    const status = await page.locator("#operator-status").textContent();
    throw Error(error.message + " Status: " + status + " Transport: " + JSON.stringify(provider.journal));
  }
  const cancellation = ms(performance.now()-cancel);
  provider.offline();
  const refused = performance.now();
  await button(page,"List local operator models").click();
  await page.getByText("The selected local provider is unavailable.",{exact:true}).waitFor();
  const unavailable = ms(performance.now()-refused);
  await button(page.getByRole("navigation",{name:"Workspace"}),"Diagram").press("Enter");
  return {cancellation, unavailable};
}

async function recover(checkpoint, project, output) {
  const projectModule = resolve(process.env.DIAGRAMENGINE_TEST_PROJECT_BUNDLE || join(__dirname,"dist/project.mjs"));
  const {applyRevision, effective, load, loadRecovery, projectHistory, recoveryTarget, save} =
    await import(pathToFileURL(projectModule).href);
  const record = await loadRecovery(checkpoint), target = await recoveryTarget(record);
  const saved = await load(project);
  assert.equal(record.file, project);
  assert.deepEqual(target, {file:project,token:saved.token});
  assert.notDeepEqual(effective(record.project), effective(saved.value));
  const history = projectHistory(record.project);
  if (saved.value.history?.version === 2) {
    assert.ok(history?.cursor > 0, "Recovered revision must include durable Undo");
    const step = history.entries[history.cursor - 1];
    const undone = applyRevision(record.project, step.next, step.previous);
    assert.deepEqual(effective(undone), effective(saved.value));
    assert.deepEqual(effective(applyRevision(undone, step.previous, step.next)), effective(record.project));
  }
  await save(output,record.project);
  assert.deepEqual(effective((await load(output)).value),effective(record.project));
  process.stdout.write(JSON.stringify({checkpointBytes:(await stat(checkpoint)).size,
    matchedDurableToken:target.token, recoveryCopy:output, exactRecoveryCopy:true,
    journalVersion:saved.value.history?.version, recoveredUndoSteps:history?.cursor ?? 0,
    projectModule, projectModuleSHA256:hash(await readFile(projectModule))}));
}

async function verify(executable, evidence, fixture, count = "6") {
  const cycles = Number(count);
  assert.ok(Number.isInteger(cycles) && cycles >= 4 && cycles <= 10,"Use 4 to 10 cycles");
  executable = resolve(executable);
  fixture = resolve(fixture);
  const fixtureBytes = await readFile(fixture), original = JSON.parse(fixtureBytes);
  assert.ok(original.nodes.length >= 50 && original.nodes.length <= 200,"Use a bounded telemetry fixture");
  assert.equal(original.nodes.find(node => node.id === "1")?.label, "Normalize");
  assert.equal(original.nodes.find(node => node.id === 1)?.label, "Intake");
  assert.ok(Object.is(original.nodes.find(node => node.id === "1").metadata.precision[0], -0));
  await mkdir(evidence,{recursive:true});
  const folder = await mkdtemp(join(resolve(evidence),"mixed-endurance-"));
  const project = join(folder,"telemetry.destudio"), output = join(folder,"native.diagram.json");
  const profile = join(folder,"author"), recoveryCopy = join(folder,"restored.destudio");
  const provider = controlledProvider();
  await new Promise((done, reject) => provider.server.once("error",reject).listen(0,"127.0.0.1",done));
  const providerURL = "http://127.0.0.1:" + provider.server.address().port;
  try {
    let durable, recovered;
    const samples = [], memorySamples = [];
    const authored = await hiddenSession(executable,folder,profile,providerURL,{input:fixture, project, output},
      async (page, app) => {
        await button(page,"File").press("Enter");
        await button(page,/Import diagram as new project/).press("Enter");
        await wait(page,id=>document.querySelector("#diagram").diagramEngine.Save().id===id,original.id);
        assert.deepEqual(await native(page),original);
        await page.evaluate(() => {window.mixedFlow = document.querySelector("#diagram").diagramEngine.flow;});
        const panel = page.getByRole("region",{name:"Navigate diagram",exact:true});
        const field = page.getByRole("complementary",{name:"Diagram inspector"})
          .getByRole("textbox",{name:"Label",exact:true});
        let expected = structuredClone(original);
        const save = async () => {
          const start = performance.now();
          await button(page,"Save project").press("Enter");
          await wait(page, () => document.querySelector("#project-save-state").textContent === "Saved");
          return ms(performance.now()-start);
        };
        const locate = async label => {
          const start = performance.now();
          await button(page,"Explore groups").press("Enter");
          await button(panel,"North region").press("Enter");
          await button(panel,"Validation").press("Enter");
          await button(panel,"Edit " + label).press("Enter");
          await field.waitFor();
          assert.deepEqual(await page.$eval("#diagram",root=>root.diagramEngine.Inspect().selection.nodes),["1"]);
          return ms(performance.now()-start);
        };
        memorySamples.push(await memory(page,app,"baseline",folder));
        for (let cycle = 1; cycle <= cycles; cycle++) {
          const before = structuredClone(expected), label = before.nodes.find(node=>node.id==="1").label;
          const navigation = await locate(label);
          assert.deepEqual(await native(page),before);
          const newLabel = "Normalize — review " + cycle;
          await field.fill(newLabel);
          const edit = await modelKey(page,field,"Control+Enter");
          expected.nodes.find(node=>node.id==="1").label = newLabel;
          assert.deepEqual(await native(page),expected);
          await button(page,"Full diagram").press("Enter");
          const undo = await modelKey(page,button(page,"Undo project edit"),"Enter");
          assert.deepEqual(await native(page),before);
          const redo = await modelKey(page,button(page,"Redo project edit"),"Enter");
          assert.deepEqual(await native(page),expected);
          samples.push({cycle,navigation,edit,undo,redo,
            save:cycle === 1 || cycle === Math.ceil(cycles/2) || cycle === cycles ? await save() : null});
          if (samples.at(-1).save !== null)
            memorySamples.push(await memory(page,app,"saved-" + cycle,folder,cycle === 1 || cycle === cycles));
        }
        await locate(expected.nodes.find(node=>node.id==="1").label);
        const assistant = await controllerRoundTrip(page,provider);
        assert.deepEqual(await native(page),expected);
        assert.ok(provider.journal.some(entry=>entry.route==="models"&&!entry.available));
        assert.deepEqual(provider.journal.filter(entry=>entry.route==="generation"),
          [{route:"generation",disconnected:true,replied:false}]);
        assert.ok(!provider.journal.some(entry=>entry.route==="failed"));
        const started = performance.now();
        await button(page,"Export diagram").press("Enter");
        await page.getByText("Diagram exported.",{exact:true}).waitFor();
        const exportMs = ms(performance.now()-started);
        assert.deepEqual(JSON.parse(await readFile(output,"utf8")),expected);
        assert.deepEqual(await native(page),expected);
        durable = structuredClone(expected);
        const projectHash = hash(await readFile(project));
        const full = button(page,"Full diagram");
        if (await full.isVisible()) await full.press("Enter");
        await locate(expected.nodes.find(node=>node.id==="1").label);
        await field.fill("Normalize — unsaved recovered label");
        const recoveryEdit = await modelKey(page,field,"Control+Enter");
        expected.nodes.find(node=>node.id==="1").label = "Normalize — unsaved recovered label";
        await page.getByText("Visual changes saved to recovery",{exact:true}).waitFor();
        assert.deepEqual(await native(page),expected);
        assert.equal(hash(await readFile(project)),projectHash);
        assert.ok(await page.evaluate(() => window.mixedFlow === document.querySelector("#diagram").diagramEngine.flow));
        recovered = expected;
        memorySamples.push(await memory(page,app,"after-recovery-checkpoint",folder));
        return {assistant,exportMs,recoveryEdit,projectHash};
      });
    // Validate the application-written recovery in a fresh non-GUI process.
    // Open its actual restored project in another hidden app with a clean profile.
    const startRecovery = performance.now();
    const {stdout} = await promisify(execFile)(process.execPath,
      [__filename,"--inspect-recovery",join(profile,"recovery.json"),project,recoveryCopy],
      {cwd:folder,timeout:10000,windowsHide:true});
    const recovery = {...JSON.parse(stdout),verifyAndSaveCopyMs:ms(performance.now()-startRecovery)};
    assert.equal(hash(await readFile(project)),authored.projectHash);
    const reopen = await hiddenSession(executable,folder,join(folder,"fresh"),providerURL,{input:project,project,output},
      async (page,app) => {
        const openChecked = async expected => {
          const start = performance.now();
          await button(page,"Open project").press("Enter");
          await wait(page,label=>document.querySelector("#diagram").diagramEngine.Save()
            .nodes.some(node=>node.id==="1"&&node.label===label),expected.nodes.find(node=>node.id==="1").label);
          assert.deepEqual(await native(page),expected);
          return ms(performance.now()-start);
        };
        const saved = await openChecked(durable);
        await app.evaluate((_electron,input)=>{globalThis.nextEnduranceOpen=input;},recoveryCopy);
        const restored = await openChecked(recovered);
        let exactUndoRedo = false;
        if (recovery.recoveredUndoSteps) {
          const labelIs = (page,expected) => wait(page, label => document.querySelector("#diagram").diagramEngine.Save()
            .nodes.some(node=>node.id==="1" && node.label===label), expected.nodes.find(node=>node.id==="1").label);
          await button(page,"Undo project edit").press("Enter");
          await labelIs(page,durable);
          assert.deepEqual(await native(page),durable);
          await button(page,"Redo project edit").press("Enter");
          await labelIs(page,recovered);
          assert.deepEqual(await native(page),recovered);
          exactUndoRedo = true;
        }
        return {saved,restored,exactRecoveredUndoRedo:exactUndoRedo};
      });
    const receipt = {folder,executable,fixture,fixtureSHA256:hash(fixtureBytes),nodes:original.nodes.length,
      edges:original.edges.length,cycles, samples, authored, reopen, recovery, memory:memorySamples,
      provider:provider.journal, nativeExact:true, sourceGraphRetained:true, hidden:true,
      scope:"Renderer input-to-model and frame opportunities, wall-clock UI flows, process and heap snapshots. Recovery startup dialog and actual painting are outside this run."};
    await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
  } finally {
    provider.server.closeAllConnections();
    await new Promise(done=>provider.server.close(done));
  }
}

const [first,second,third,fourth] = process.argv.slice(2);
if (!third) throw Error("Use ELECTRON_EXE EVIDENCE_DIRECTORY telemetry-50.diagram.json [4..10 cycles]");
(first === "--inspect-recovery" ? recover(second,third,fourth) : verify(first,second,third,fourth))
  .catch(error=>{console.error(error);process.exitCode=1;});
