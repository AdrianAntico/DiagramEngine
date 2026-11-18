const assert = require("node:assert/strict");
const {join, resolve} = require("node:path");
const {mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, reference] = process.argv.slice(2);
if (!reference) throw Error("Use node studio/verify-image-reconstruction.cjs PORTABLE EVIDENCE FLOWCHART_PNG");

(async () => {
  const folder = await mkdtemp(join(resolve(evidence), "image-"));
  const path = join(folder, "reconstruction.destudio");
  const powerpoint = join(folder, "reconstruction.pptx");
  const app = await _electron.launch({executablePath: resolve(release, "DiagramEngine Studio.exe"),
    args: ["--studio-background"], cwd: folder, timeout: 15000,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), 65000);
  ceiling.unref();
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    await page.waitForFunction(() => !!document.querySelector("#diagram").diagramEngine);
    const read = selector => page.$eval(selector, element => element.diagramEngine.Save());
    const previous = await read("#diagram");
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.setContentSize(1440, 930);
      dialog.showOpenDialog = async (_, options) => ({canceled: false,
        filePaths: [/reference/i.test(options.filters?.[0]?.name) ? paths.reference : paths.project]});
      dialog.showSaveDialog = async (_, options) => ({canceled: false,
        filePath: options.defaultPath === "diagram.json" ? paths.powerpoint : paths.project});
      dialog.showMessageBox = async () => ({response: 1});
    }, {reference: resolve(reference), project: path, powerpoint});
    const button = name => page.getByRole("button", {name, exact: true});
    await button("Compare").click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    await page.getByText("Reconstruct from image", {exact: true}).click();
    await button("Generate preview").click();
    const reader = "#reconstruction-preview-diagram";
    await page.waitForFunction(selector => Boolean(document.querySelector(selector).diagramEngine), reader);
    await page.locator(reader + " .react-flow__node").first().waitFor();
    const faithful = await read(reader);
    const expected = ["Collect requests", "Validate records", "Publish queue", "Review rejects"];
    assert.deepEqual(faithful.nodes.map(node => node.label), expected);
    assert.deepEqual(faithful.edges.map(edge => {
      const byId = id => faithful.nodes.find(node => node.id === id).label;
      return [byId(edge.source), byId(edge.target), edge.EdgeParams.direction];
    }), [[expected[0], expected[1], "directed"], [expected[1], expected[2], "directed"], [expected[1], expected[3], "directed"]]);
    assert.deepEqual(await read("#diagram"), previous);
    const capture = async name => {
      await page.waitForFunction(() => {
        const root = document.querySelector("#reconstruction-preview-diagram .react-flow");
        const nodes = root && [...root.querySelectorAll(".react-flow__node")];
        if (nodes?.length !== 4) return false;
        const frame = root.getBoundingClientRect();
        return nodes.every(node => {
          const box = node.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && box.x >= frame.x && box.y >= frame.y &&
            box.right <= frame.right && box.bottom <= frame.bottom;
        });
      });
      const encoded = await app.evaluate(async ({BrowserWindow}) => {
      const window = BrowserWindow.getAllWindows()[0];
      assertHidden(window);
      const screenshot = await window.webContents.capturePage(undefined, {stayHidden: true, stayAwake: false});
      assertHidden(window);
      return screenshot.toPNG().toString("base64");
      function assertHidden(window) { if (window.isVisible()) throw Error("Studio became visible"); }
      });
      await writeFile(join(folder, name + ".png"), Buffer.from(encoded, "base64"));
    };
    await capture("faithful-preview");
    await page.getByLabel("Reconstruction mode").selectOption("redesign");
    await page.getByRole("heading", {name: "Professional Redesign preview"}).waitFor();
    const redesign = await read(reader);
    assert.deepEqual(redesign.nodes.map(node => [node.id, node.label]), faithful.nodes.map(node => [node.id, node.label]));
    assert.deepEqual(redesign.edges.map(edge => [edge.id, edge.source, edge.target]),
      faithful.edges.map(edge => [edge.id, edge.source, edge.target]));
    assert.notDeepEqual(redesign.nodes.map(node => node.NodeParams), faithful.nodes.map(node => node.NodeParams));
    const attachmentSide = (diagram, edge, role) => {
      const port = edge.EdgeParams[role + "_port"];
      return diagram.nodes.find(node => node.id === edge[role]).ports.find(item => item.id === port).side;
    };
    assert.equal(attachmentSide(faithful, faithful.edges[2], "source"), "bottom");
    assert.equal(attachmentSide(faithful, faithful.edges[2], "target"), "top");
    assert.equal(attachmentSide(redesign, redesign.edges[2], "source"), "right");
    assert.equal(attachmentSide(redesign, redesign.edges[2], "target"), "left");
    const routes = await page.$eval(reader, element => element.diagramEngine.Routing());
    const branch = routes.find(route => route.id === redesign.edges[2].id);
    assert.equal(branch.collisions, 0);
    await capture("redesign-preview");
    await page.getByText("Review uncertain objects", {exact: true}).click();
    await button("Node: Collect requests").press("Enter");
    assert.deepEqual(await page.$eval(reader, element => element.diagramEngine.Inspect().selection.nodes), [redesign.nodes[0].id]);
    await button("Apply preview").click();
    await page.waitForFunction(() => document.querySelector("#workspace-alert").textContent ||
      document.querySelector("#status").textContent.startsWith("Reconstruction applied"));
    assert.equal(await page.locator("#workspace-alert").textContent(), "");
    assert.deepEqual((await read("#diagram")).nodes, redesign.nodes);
    await button("Undo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, previous.id);
    assert.deepEqual(await read("#diagram"), previous);
    await button("Redo project edit").click();
    await page.waitForFunction(id => document.querySelector("#diagram").diagramEngine.Save().id === id, redesign.id);
    await button("Resolve note for Collect requests").press("Enter");
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().nodes[0].metadata.reconstructionUncertainty);
    const corrected = await read("#diagram");
    await button("Save project").click();
    await page.getByText("Saved", {exact: true}).waitFor();
    await page.evaluate(() => window.studio.onProject(() => { window.reconstructionReopened = true; }));
    await button("Open project").click();
    await page.waitForFunction(() => window.reconstructionReopened);
    const reopened = await read("#diagram");
    assert.deepEqual(reopened, corrected);
    const svg = await page.$eval("#diagram", element => element.diagramEngine.Export("svg"));
    assert.match(svg, /<svg[\s>]/);
    assert.match(svg, /Collect requests/);
    assert.match(svg, /Review rejects/);
    await writeFile(join(folder, "reconstruction.svg"), svg);
    await button("Export diagram").click();
    await page.getByText("Diagram exported.", {exact: true}).waitFor();
    assert.equal((await readFile(powerpoint)).subarray(0, 2).toString(), "PK");
    console.log(JSON.stringify({folder, labels: expected.length, connections: faithful.edges.length,
      faithful: true, redesign: true, uncertaintyFocus: true, undoRedo: true, resolvedNote: true,
      saveReopen: true, svg: true, powerpoint: true, hidden: true}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => { for (const window of BrowserWindow.getAllWindows()) window.destroy(); }).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
