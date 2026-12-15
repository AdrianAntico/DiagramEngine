const { _electron } = require(
  process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright",
);
const fs = require("node:fs/promises"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const [portable, out] = process.argv.slice(2);
  const dir = await fs.mkdtemp(path.join(path.resolve(out), "gallery-"));
  console.log(dir);
  const { fromNativeDiagram, save, load, effective } = await import(
    require("node:url").pathToFileURL(
      path.resolve(portable, "resources/app/dist/project.mjs"),
    ).href
  );
  const app = await _electron.launch({
    executablePath: path.resolve(portable, "DiagramEngine Studio.exe"),
    cwd: dir,
    args: ["--studio-background", "--disable-renderer-backgrounding"],
    env: {
      ...process.env,
      DIAGRAMENGINE_STUDIO_PROFILE: path.join(dir, "profile"),
    },
  });
  try {
    const p = await app.firstWindow(),
      errors = [],
      report = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(12000);
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setContentSize(1440, 940);
      win.webContents.setBackgroundThrottling(false);
      win.webContents.beginFrameSubscription(true, () => {});
    });
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const capture = async (name) => {
      await p.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
      );
      await p.waitForTimeout(120);
      const data = await app.evaluate(async ({ BrowserWindow }) =>
        (
          await BrowserWindow.getAllWindows()[0].webContents.capturePage(
            undefined,
            { stayHidden: true },
          )
        )
          .toPNG()
          .toString("base64"),
      );
      await fs.writeFile(
        path.join(dir, name + ".png"),
        Buffer.from(data, "base64"),
      );
    };
    const begin = async () => {
      await btn("Start from template").click();
      await p.waitForSelector(".de-template-cards button");
    };
    await begin();
    const names = await p
      .locator(".de-template-dialog optgroup option")
      .evaluateAll((es) => es.map((e) => e.value));
    assert.equal(new Set(names).size, 20);
    const modes = await p
      .locator(".de-template-designs button")
      .allTextContents();
    assert.equal(modes.length, 10);
    for (const [i, name] of names.entries()) {
      if (i) await begin();
      const mode = modes[i % modes.length];
      await p
        .locator(".de-template-designs button")
        .nth(i % modes.length)
        .click();
      const cards = p.locator(".de-template-cards button");
      assert.equal(await cards.count(), 20);
      await p.waitForFunction(() =>
        Array.from(document.querySelectorAll(".de-template-cards img")).every(
          (e) => e.complete && e.naturalWidth,
        ),
      );
      if (i === 2) {
        await p
          .locator(".de-template-designs button[aria-pressed=true]")
          .filter({ hasText: mode })
          .waitFor();
        await capture("gallery");
      }
      await cards.nth(i).click();
      const label = await p
        .locator(".de-template-preview img")
        .getAttribute("alt");
      await btn("Use template").click();
      await p.waitForFunction(
        (n) =>
          document.querySelector("#diagram").diagramEngine.Save().metadata
            .template === n,
        name,
      );
      await p.waitForSelector(".de-template-dialog", { state: "hidden" });
      await p.waitForSelector("#diagram .react-flow__node");
      await p.waitForFunction(
        () =>
          document.querySelector("#diagram .de-app").dataset.routeState ===
          "settled",
      );
      const contrast = await p
        .locator("#diagram .de-primary:visible")
        .first()
        .evaluate((el) => {
          const L = (rgb) => {
            const [r, g, b] = rgb
              .match(/\d+/g)
              .map((n) => n / 255)
              .map((x) =>
                x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
              );
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const style = getComputedStyle(el),
            a = L(style.color),
            b = L(style.backgroundColor);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
      assert.ok(contrast >= 4.5, mode + ": " + contrast);
      const d = await p.evaluate(() =>
        document.querySelector("#diagram").diagramEngine.Save(),
      );
      assert.equal(d.title, label);
      assert.equal(d.ThemeParams.mode, mode.replaceAll(" ", "-"));
      const file = path.join(dir, name + ".destudio");
      await save(file, fromNativeDiagram(d));
      assert.deepEqual(effective((await load(file)).value), d);
      const seen = new Set(d.nodes.map((n) => n.id));
      assert.equal(seen.size, d.nodes.length);
      for (const e of d.edges)
        assert.ok(seen.has(e.source) && seen.has(e.target));
      const issues = [];
      for (const [idx, n] of d.nodes.entries()) {
        const a = n.NodeParams;
        for (const other of d.nodes.slice(idx + 1)) {
          const b = other.NodeParams;
          if (
            a.parent === b.parent &&
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
          )
            issues.push([n.label, other.label]);
        }
      }
      const clips = await p
        .locator("#diagram .react-flow__node")
        .evaluateAll((es) =>
          es
            .filter((e) =>
              [...e.querySelectorAll("div,span")].some(
                (t) =>
                  t.children.length === 0 &&
                  t.textContent &&
                  t.clientWidth > 0 &&
                  (t.scrollWidth > t.clientWidth + 2 ||
                    t.scrollHeight > t.clientHeight + 2),
              ),
            )
            .map((e) => e.dataset.id),
        );
      const result = {
        name,
        mode,
        contrast,
        nodes: d.nodes.length,
        edges: d.edges.length,
        issues,
        clips,
      };
      console.log(result);
      report.push(result);
      await capture(name);
      await btn("Undo project edit").press("Enter");
      await p.waitForFunction(
        () =>
          !document.querySelector("#diagram").diagramEngine.Save().nodes.length,
      );
    }
    await fs.writeFile(
      path.join(dir, "results.json"),
      JSON.stringify(report, null, 2),
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(
      report.filter((r) => r.issues.length || r.clips.length),
      [],
    );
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
