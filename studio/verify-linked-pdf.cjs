const assert = require("node:assert/strict");
const {mkdtemp, readFile, writeFile, access} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

async function verify() {
  const [release, evidence, input] = process.argv.slice(2);
  if (!input) throw Error("Supply the Studio installation, evidence directory and a dense native diagram.");
  const folder = await mkdtemp(join(resolve(evidence), "linked-pdf-"));
  const {project, save, parseData} = await import(pathToFileURL(resolve(__dirname, "dist/project.mjs")).href);
  const source = parseData(await readFile(input, "utf8"));
  const snapshot = project(source.title);
  snapshot.base = source;
  const file = join(folder, "original.destudio");
  await save(file, snapshot);
  const expected = await readFile(file);
  const outputs = ["cancelled", "authored", "linked"].map(name => join(folder, name + ".pdf"));
  const dev = release.endsWith(".mjs");
  const env = {...process.env, DIAGRAMENGINE_STUDIO_PROFILE:join(folder, "profile")};
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await _electron.launch({executablePath:dev ? require("electron") : resolve(release, "DiagramEngine Studio.exe"),
    cwd:folder, env, args:[...(dev ? [resolve(release)] : []), "--studio-project=" + file, "--studio-background",
      "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]});
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(title => document.querySelector("#diagram")?.diagramEngine?.Save().title === title, source.title);
    const original = await page.evaluate(() => document.querySelector("#diagram").diagramEngine.Save());
    await app.evaluate(({dialog}, paths) => {
      let pass = 0;
      globalThis.pdfChoices = [];
      dialog.showSaveDialog = async () => ({canceled:false, filePath:paths[pass]});
      dialog.showMessageBox = async (_owner, options) => {
        globalThis.pdfChoices.push({message:options.message, detail:options.detail, buttons:options.buttons});
        if (!options.buttons.includes("Create linked pages")) throw Error("Expected the readability choice");
        return {response:pass++};
      };
    }, outputs);
    const warnings = [];
    for (let i = 0; i < outputs.length; i++) {
      await page.getByRole("button", {name:"Export diagram", exact:true}).click();
      if (i === 0) {
        await page.waitForFunction(() => document.querySelector("#status").textContent === "Export cancelled.");
        await assert.rejects(access(outputs[i]), {code:"ENOENT"});
      } else {
        // Wait for this particular atomic output, even when a previous share produced the same status.
        await require("node:timers/promises").setTimeout(50);
        const deadline = Date.now() + 145000;
        while (true) {
          try { await access(outputs[i]); break; }
          catch (error) {
            if (error.code !== "ENOENT" || Date.now() > deadline) throw Error(await page.locator("#workspace-alert").textContent() || error.message);
            await require("node:timers/promises").setTimeout(150);
          }
        }
        await page.waitForFunction(() => document.querySelector("#status").textContent === "Diagram exported.");
        assert.equal((await readFile(outputs[i])).subarray(0,5).toString(), "%PDF-");
        warnings.push(await page.locator("#workspace-alert").textContent());
      }
    }
    assert.deepEqual(await page.evaluate(() => document.querySelector("#diagram").diagramEngine.Save()), original);
    assert.deepEqual(await readFile(file), expected);
    const choices = await app.evaluate(() => globalThis.pdfChoices);
    assert.equal(choices.length, 3);
    const receipt = {folder, title:source.title, nodes:source.nodes.length, edges:source.edges.length,
      sourceUnchanged:true, cancelledFileAbsent:true, choices, warnings, files:outputs.slice(1)};
    await writeFile(join(folder, "receipt.json"), JSON.stringify(receipt, null, 2));
    console.log(JSON.stringify(receipt));
  } finally { await app.close(); }
}
verify().catch(error => {console.error(error); process.exitCode = 1;});
