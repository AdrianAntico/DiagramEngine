const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {basename, join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");
const [executable, evidence, raster, blank, proposal] = process.argv.slice(2);
if (!proposal)
  throw Error("Use node studio/verify-proposal-reference.cjs ELECTRON EVIDENCE REFERENCE_PNG BLANK_PNG PROPOSAL_JSON");

(async () => {
  await mkdir(evidence, {recursive: true});
  const folder = await mkdtemp(join(resolve(evidence), "reference-check-"));
  const bytes = await readFile(proposal);
  const original = JSON.parse(bytes);
  const paths = {raster: resolve(raster), blank: resolve(blank), proposal: resolve(proposal)};
  const app = await _electron.launch({executablePath: resolve(executable),
    args: [resolve(__dirname), "--studio-background", "--disable-renderer-backgrounding"],
    cwd: folder, timeout: 15000,
    env: {...process.env, DIAGRAMENGINE_STUDIO_PROFILE: join(folder, "profile")}});
  const ceiling = setTimeout(() => app.process().kill(), 55000);
  ceiling.unref();
  let page;
  try {
    page = await app.firstWindow();
    const errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await app.evaluate(({BrowserWindow, dialog}, paths) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (window.isVisible()) throw Error("Verification window is visible");
      window.setContentSize(1440, 920);
      window.webContents.setBackgroundThrottling(false);
      dialog.showOpenDialog = async (_, options) => ({canceled: false,
        filePaths: /reconstruction proposal/i.test(options.filters?.[0]?.name) ? [paths.proposal] : [paths.raster, paths.blank]});
    }, paths);
    const button = name => page.getByRole("button", {name, exact: true});
    const preview = page.locator("#reconstruction-preview-diagram");
    const save = root => root.diagramEngine.Save();
    const readProject = () => page.evaluate(async () => (await window.studio.state()).project);
    const capture = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const image = await app.evaluate(async ({BrowserWindow}) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window.isVisible()) throw Error("Verification window is visible");
        const image = await window.webContents.capturePage(undefined, {stayHidden: true});
        return image.isEmpty() ? null : image.toPNG().toString("base64");
      });
      assert.ok(image);
      await writeFile(join(folder, name), Buffer.from(image, "base64"));
    };
    const hash = async file => createHash("sha256").update(await readFile(file)).digest("hex");

    await page.waitForFunction(() => document.querySelector("#diagram").diagramEngine?.flow);
    await page.locator('.tabs [data-mode="reference"]').click();
    await button("Add files").click();
    const reference = page.locator("#reference-list");
    await reference.selectOption({label: basename(raster)});
    await page.locator("#reference-preview img").waitFor();
    const before = await readProject(), active = await page.locator("#diagram").evaluate(save);
    if (!await page.locator("#reference-advanced").evaluate(details => details.open))
      await page.locator("#reference-advanced > summary").click();
    await page.getByText("Reconstruct from image", {exact: true}).click();
    const check = page.getByRole("checkbox", {name: "Check against reference"});
    assert.ok(await check.isHidden());
    await page.locator("#reconstruction-provider").selectOption("proposal");
    assert.ok(!(await check.isChecked()));
    await check.check();
    await button("Generate preview").click();

    const status = page.locator("#proposal-reference-status");
    const result = page.locator("#proposal-reference-result");
    const issue = result.locator("li").filter({hasText: 'Connection differs from the observed arrow (Connection "reversed").'});
    await issue.waitFor();
    assert.match(await status.textContent(), /Matched 4 image regions and 1 connection/);
    const referenceHash = await hash(raster), blankHash = await hash(blank);
    assert.equal(await result.getAttribute("title"), "Reference SHA-256 " + referenceHash);
    await result.getByRole("button", {name: 'Locate Connection "reversed"'}).click();
    assert.deepEqual(await preview.evaluate(root => root.diagramEngine.Inspect().selection.edges), ["reversed"]);
    const candidate = await preview.evaluate(save);
    const endpoints = candidate.edges.map(edge => [edge.id, edge.source, edge.target]);
    assert.deepEqual(endpoints, original.connections.map(edge => [edge.id, edge.source, edge.target]));
    await button("Edit preview").click();
    assert.equal(await preview.evaluate(root => root.diagramEngine.Inspect().mode), "author");
    assert.deepEqual(await page.locator("#diagram").evaluate(save), active);
    assert.equal(await readProject(), before);
    await issue.scrollIntoViewIfNeeded();
    await capture("mismatch.png");

    await reference.selectOption({label: basename(blank)});
    assert.ok(await result.isHidden());
    await button("Generate preview").click();
    await result.getByText(/Reference check abstained.*No supported/).waitFor();
    assert.equal(await result.getAttribute("title"), "Reference SHA-256 " + blankHash);
    await preview.locator(".react-flow__node").first().waitFor();
    const withoutView = ({ViewportParams, ...diagram}) => diagram;
    assert.deepEqual(withoutView(await preview.evaluate(save)), withoutView(candidate));
    assert.equal(await readProject(), before);
    assert.deepEqual(await readFile(proposal), bytes);
    assert.deepEqual(errors, []);
    await status.scrollIntoViewIfNeeded();
    await capture("abstention.png");
    await writeFile(join(folder, "receipt.json"), JSON.stringify({
      referenceHash, blankHash, candidateEnds: endpoints, incorrectEdgeLocated: true, visibleAbstention: true,
      editsAvailable: true, originalProjectAndSourceUnchanged: true, untouchedProposal: true, hiddenWindow: true,
    }, null, 2));
    console.log(folder);
  } catch (error) {
    const observed = await page?.evaluate(() => Object.fromEntries(
      ["status", "proposal-reference-result", "reconstruction-edit-status"].map(id => {
        const item = document.getElementById(id);
        return [id, {text: item?.textContent, hidden: item?.hidden}];
      })
    )).catch(() => null);
    await writeFile(join(folder, "failure.txt"), error.stack + "\n" + JSON.stringify(observed), "utf8");
    throw error;
  } finally {
    clearTimeout(ceiling);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(window => window.destroy())).catch(() => {});
    await app.close().catch(() => app.process().kill());
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
