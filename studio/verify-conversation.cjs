const { _electron } = require(
    process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright",
  ),
  fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict");
(async () => {
  if (!process.argv[3])
    throw Error(
      "Use PORTABLE_DIRECTORY EVIDENCE_DIRECTORY with local qwen2.5:14b installed.",
    );
  fs.mkdirSync(process.argv[3], { recursive: true });
  const dir = fs.mkdtempSync(path.join(path.resolve(process.argv[3]), "talk-")),
    exe = path.resolve(process.argv[2], "DiagramEngine Studio.exe");
  console.log(dir);
  const app = await _electron.launch({
    executablePath: exe,
    cwd: dir,
    args: [
      "--disable-gpu",
      "--studio-background",
      "--disable-renderer-backgrounding",
    ],
    env: { ...process.env, DIAGRAMENGINE_STUDIO_PROFILE: dir },
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.waitForSelector("#live-start:enabled");
    await p.locator("#assistant").evaluate((el) => el.click());
    const shot = async (name) =>
      fs.writeFileSync(
        dir + "/" + name + ".png",
        Buffer.from(
          await app.evaluate(async ({ BrowserWindow }) =>
            (
              await BrowserWindow.getAllWindows()[0].webContents.capturePage(
                undefined,
                { stayHidden: true },
              )
            )
              .toPNG()
              .toString("base64"),
          ),
          "base64",
        ),
      );
    const state = () =>
      p.evaluate(() => {
        let d = document.querySelector("#diagram").diagramEngine.Save();
        return [
          d.nodes.map((n) => [n.label, n.NodeStyleParams.fill, n.NodeParams.x]),
          d.edges.map((e) => [e.source, e.target]),
        ];
      });
    const request = async (text) => {
      const before = await state();
      await p.fill("#operator-request", text);
      await p.click("#operator-propose");
      await p.waitForFunction(
        () => !document.querySelector("#operator-propose").disabled,
        null,
        { timeout: 140000 },
      );
      console.log(
        await p.textContent("#operator-status"),
        await p.textContent("#operator-receipt"),
      );
      assert.deepEqual(before, await state());
      if (await p.isDisabled("#operator-apply"))
        throw Error((await p.textContent("#operator-attempts")).slice(0, 750));
      await shot("preview");
      await p.click("#agent-inspect");
      await p.waitForSelector("#agent-draft-dialog[open] .react-flow__node");
      await p.waitForTimeout(600);
      await shot("draft");
      await p.getByRole("button", { name: "Close draft" }).click();
      assert.deepEqual(before, await state());
      await p.click("#operator-apply");
      await p.waitForTimeout(1100);
      console.log(await state(), await p.textContent("#operator-status"));
    };
    await p.selectOption("#assistant-route", "local");
    await p.waitForSelector("#operator-model:enabled");
    await p.selectOption("#operator-model", "qwen2.5:14b");
    await request(
      "Draw a straight three-step workflow. Use the labels Intake, Review, Approved in that order, each connected to the next.",
    );
    assert.equal((await state())[0].length, 3);
    assert.equal((await state())[1].length, 2);
    const pick = async (name) => {
      await p
        .locator("#diagram .react-flow__node")
        .filter({ hasText: name })
        .first()
        .click();
    };
    await pick("Review");
    await p.selectOption("#assistant-route", "native");
    await request('Rename "Review" to "Manual review".');
    assert.equal((await state())[0][1][0], "Manual review");
    await pick("Manual review");
    await p.selectOption("#assistant-route", "local");
    await p.locator("#assistant-followup summary").click();
    await p.check("#assistant-continue");
    await request(
      "Change the selected step to a deep blue fill using #2345AA and keep its label.",
    );
    assert.equal((await state())[0][1][1].toLowerCase(), "#2345aa");
    await p.locator("#project-undo").evaluate((e) => e.click());
    await p.waitForTimeout(950);
    assert.notEqual((await state())[0][1][1]?.toLowerCase(), "#2345aa");
    await p.locator("#project-redo").evaluate((e) => e.click());
    await p.waitForTimeout(950);
    assert.equal((await state())[0][1][1].toLowerCase(), "#2345aa");
    assert.equal(
      await p.evaluate(
        () =>
          document.querySelector("#diagram").diagramEngine.Save().nodes[1]
            .NodeStyleParams.color,
      ),
      "#FFFFFF",
    );
    await shot("done");
    await pick("Manual review");
    await p.selectOption("#assistant-route", "native");
    await request('Move "Manual review" 50 pixels down.');
    assert.equal(
      await p.evaluate(
        () =>
          document.querySelector("#diagram").diagramEngine.Save().nodes[1]
            .NodeParams.y,
      ),
      130,
    );
    await app.evaluate(
      ({ dialog }, path) =>
        (dialog.showSaveDialog = async () => ({
          canceled: false,
          filePath: path,
        })),
      dir + "/Steps.destudio",
    );
    await p.getByRole("button", { name: "Save project", exact: true }).click();
    await p.waitForFunction(
      () => document.querySelector("#path").textContent === "Steps.destudio",
    );

    await pick("Manual review");
    await p.selectOption("#assistant-route", "cloud");
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async (w, opts) => {
        globalThis.prompt = opts.detail;
        return { response: 0 };
      };
    });
    await p.fill(
      "#assistant-endpoint",
      "https://example.invalid/v1/chat/completions",
    );
    await p.fill("#assistant-model", "example");
    await p.fill("#assistant-key", "local-example-only");
    await p.fill("#operator-request", "Change this step to a diamond");
    await p.click("#operator-propose");
    await p.waitForFunction(() =>
      document
        .querySelector("#operator-status")
        .textContent.includes("Nothing sent"),
    );
    assert.equal(await p.inputValue("#assistant-key"), "");
    assert.ok(await p.isDisabled("#operator-apply"));
    const prompt = await app.evaluate(() => globalThis.prompt);
    assert.ok(
      prompt.includes("Manual review") &&
        !prompt.includes("local-example-only") &&
        !prompt.includes("Intake"),
    );
    assert.deepEqual(errors, []);
    console.log("PASS cloud consent and scope");
    console.log("PASS");
  } finally {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().forEach((w) => w.destroy()),
    );
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
