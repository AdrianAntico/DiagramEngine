const assert = require("node:assert/strict");
const {mkdir, mkdtemp, writeFile} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {_electron} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [release, evidence, variant] = process.argv.slice(2);
if (!evidence || !["baseline", "candidate"].includes(variant))
  throw Error("Use node studio/verify-start-experience.cjs PORTABLE EVIDENCE baseline|candidate");

(async () => {
  await mkdir(resolve(evidence), {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), variant + "-start-"));
  const traces = [];
  for (const workflow of ["manual", "template", "image"]) {
    const started = performance.now();
    const app = await _electron.launch({executablePath:resolve(release,"DiagramEngine Studio.exe"),
      timeout:15000,cwd:folder,args:["--studio-background","--disable-renderer-backgrounding"],
      env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,workflow+"-profile")}});
    const watchdog = setTimeout(() => app.process().kill(), 28000);
    watchdog.unref();
    const actions = [], errors = [];
    let page;
    const hidden = () => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().every(window=>!window.isVisible()));
    const frame = async (name) => {
      await page.evaluate(() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      assert.ok(await hidden());
      const data = await app.evaluate(async ({BrowserWindow}) => (await BrowserWindow.getAllWindows()[0]
        .webContents.capturePage(undefined,{stayHidden:true,stayAwake:false})).toPNG().toString("base64"));
      await writeFile(join(folder, workflow+"-"+name+".png"), Buffer.from(data, "base64"));
    };
    try {
      page = await app.firstWindow();
      page.on("pageerror", error=>errors.push(error.message));
      page.setDefaultTimeout(5000);
      const button = name => page.getByRole("button",{name,exact:true});
      const count = () => page.evaluate(()=>document.getElementById("diagram").diagramEngine.Save().nodes.length);
      const click = async name => {await button(name).click();actions.push(name);};
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1366,768));
      await page.waitForFunction(()=>innerWidth===1366 &&
        !!document.getElementById("diagram").diagramEngine?.flow);
      const startupMs = Math.round(performance.now()-started);
      const initialNodes = await count();
      assert.equal(initialNodes, variant==="candidate"?0:5);
      if (workflow==="manual") await frame("launch");
      const available = await Promise.all(["Add first shape","Start from template","From image","Open project"]
        .map(async name=>[name,await button(name).isVisible()]));
      const task = performance.now();
      const controls = {manual:"Add first shape",template:"Start from template"};
      if (workflow==="image") {
        if (variant==="baseline") {
          await click("Image");
          await page.locator("#paste-reference").focus();
          actions.push("Focus Paste image");
        } else await click("From image");
        assert.ok(await button("Paste image").evaluate(el=>el===document.activeElement));
        assert.equal(await button("From image").isVisible(), false);
      } else {
        if (variant==="baseline") await click("New blank project");
        await click(controls[workflow]);
        const dialog = page.getByRole("dialog",{name:controls[workflow],exact:true});
        if (workflow==="manual") {
          await dialog.getByRole("textbox",{name:"First shape label",exact:true}).fill("Receive purchase order");
          actions.push("Enter shape label");
          await dialog.getByRole("button",{name:"Add shape",exact:true}).click();
          actions.push("Add shape");
          await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().nodes
            .some(node=>node.label==="Receive purchase order"));
        } else {
          await dialog.getByRole("combobox").selectOption("pipeline");
          actions.push("Choose prepared data pipeline");
          await dialog.getByRole("button",{name:"Use template",exact:true}).click();
          actions.push("Use template");
          await page.waitForFunction(()=>document.getElementById("diagram").diagramEngine.Save().nodes.length===4);
        }
      }
      const taskMs = Math.round(performance.now()-task);
      assert.deepEqual(errors,[]);
      await frame("result");
      traces.push({workflow, initialNodes, readyAtLaunch:Object.fromEntries(available), startupMs, taskMs,
        modeChanges:workflow==="image"?1:0, actions, visibleWindow:false, errors});
    } catch (error) {
      if (page) await frame("failed").catch(()=>{});
      await writeFile(join(folder,"failed.json"),JSON.stringify({workflow,actions,errors,error:error.message},null,2));
      throw error;
    } finally {
      await app.evaluate(({BrowserWindow})=>{for(const window of BrowserWindow.getAllWindows()) window.destroy();}).catch(()=>{});
      await app.close().catch(()=>{});
      clearTimeout(watchdog);
    }
  }
  const path=join(folder,"result.json");
  await writeFile(path, JSON.stringify({variant,viewport:[1366,768],traces},null,2));
  console.log(path);
})().catch(error=>{console.error(error);process.exitCode=1;});
