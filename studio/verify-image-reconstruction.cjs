const assert = require("node:assert/strict");
const {selectFinding, openReconstructionTools} = require("./verify-review-navigation.cjs");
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
        filePath: options.title==="Export diagram" && options.filters.some(f=>f.extensions.includes("pptx")) ? paths.powerpoint : paths.project});
      dialog.showMessageBox = async () => ({response: 1});
    }, {reference: resolve(reference), project: path, powerpoint});
    const button = name => page.getByRole("button", {name, exact: true});
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    await page.locator("#reference-preview img").waitFor();
    await openReconstructionTools(page);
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
      }).catch(async error => {
        const layout = await page.evaluate(() => {
          const root = document.querySelector("#reconstruction-preview-diagram .react-flow");
          return {frame:root?.getBoundingClientRect().toJSON(),nodes:[...root?.querySelectorAll(".react-flow__node")??[]]
            .map(node=>node.getBoundingClientRect().toJSON()),status:document.querySelector("#status").textContent};
        });
        await writeFile(join(folder,name+"-failed-geometry.json"),JSON.stringify(layout,null,2));
        throw error;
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
    await selectFinding(page, "labels", "Collect requests");
    await button("Focus in diagram for Collect requests").press("Enter");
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
    await selectFinding(page, "labels", "Collect requests");
    await button("Resolve note for Collect requests").press("Enter");
    await page.waitForFunction(() => !document.querySelector("#diagram").diagramEngine.Save().nodes[0].metadata.reconstructionUncertainty);
    const corrected = await read("#diagram");
    const endpoint = corrected.nodes.find(node => node.label === "Review rejects");
    const addedId = "audit-review";
    const edgeId = "rejects-to-audit";
    const x = endpoint.NodeParams.x + endpoint.NodeParams.width + 75;
    const y = endpoint.NodeParams.y;
    await page.$eval("#diagram", (element,id) => element.diagramEngine.Select([id]), endpoint.id);
    await button("Code").click();
    await page.getByText("Assistant edits",{exact:true}).click();
    await page.getByText("Describe an edit",{exact:true}).click();
    const request = `Add a roundrect labeled Audit review with ID ${addedId} at root x=${x}, y=${y}. ` +
      `Connect Review rejects to Audit review with a directed connection ID ${edgeId}. Keep everything else as it is.`;
    await page.getByLabel("What should change?",{exact:true}).fill(request);
    await button("Preview request").click();
    await page.getByText("The staged native diagram satisfies the declared requirements.",{exact:true}).waitFor();
    assert.deepEqual(await read("#diagram"), corrected);
    assert.equal(await page.locator("#operator-attempts pre").count(),0);
    await button("Apply edits").click();
    await page.getByText("Verified the declared requirements after Apply.",{exact:true}).waitFor();
    const edited = await read("#diagram");
    const added = edited.nodes.find(node=>node.id===addedId);
    assert.deepEqual([added.label,added.NodeParams.parent ?? null,added.NodeParams.x,added.NodeParams.y],
      ["Audit review",null,x,y]);
    const connected = edited.edges.find(edge=>edge.id===edgeId);
    assert.deepEqual([connected.source,connected.target,connected.EdgeParams.direction],[endpoint.id,addedId,"directed"]);
    assert.deepEqual(edited.nodes.filter(node=>node.id!==addedId),corrected.nodes);
    assert.deepEqual(edited.edges.filter(edge=>edge.id!==edgeId),corrected.edges);
    assert.deepEqual(edited.metadata,corrected.metadata);
    await button("Undo project edit").click();
    await page.waitForFunction(id=>!document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id===id),addedId);
    assert.deepEqual(await read("#diagram"), corrected);
    await button("Redo project edit").click();
    await page.waitForFunction(id=>document.querySelector("#diagram").diagramEngine.Save().nodes.some(node=>node.id===id),addedId);
    assert.deepEqual(await read("#diagram"), edited);
    await writeFile(join(folder,"confirmed-edit.json"),JSON.stringify({request,before:corrected,after:edited},null,2));
    await page.getByRole("navigation",{name:"Workspace"}).getByRole("button",{name:"Diagram",exact:true}).click();
    await button("Save project").click();
    await page.getByText("Saved", {exact: true}).waitFor();
    await page.evaluate(() => window.studio.onProject(() => { window.reconstructionReopened = true; }));
    await button("Open project").click();
    await page.waitForFunction(() => window.reconstructionReopened);
    const reopened = await read("#diagram");
    assert.deepEqual(reopened, edited);
    const svg = await page.$eval("#diagram", element => element.diagramEngine.Export("svg"));
    assert.match(svg, /<svg[\s>]/);
    assert.match(svg, /Collect requests/);
    assert.match(svg, /Review rejects/);
    assert.match(svg, /Audit review/);
    await writeFile(join(folder, "reconstruction.svg"), svg);
    await button("Export diagram").click();
    await page.getByRole("button",{name:/One editable slide/}).click();
    await page.getByText("Diagram exported.", {exact: true}).waitFor();
    assert.equal((await readFile(powerpoint)).subarray(0, 2).toString(), "PK");
    console.log(JSON.stringify({folder, labels: expected.length, connections: faithful.edges.length,
      faithful: true, redesign: true, uncertaintyFocus: true, undoRedo: true, resolvedNote: true,
      exactImageEdit: true, originalGraphPreserved: true, modelCalls: 0, saveReopen: true, svg: true, powerpoint: true, hidden: true}, null, 2));
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => { for (const window of BrowserWindow.getAllWindows()) window.destroy(); }).catch(() => {});
    await app.close().catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
