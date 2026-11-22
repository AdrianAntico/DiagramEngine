const assert = require("node:assert/strict");
const {execFile} = require("node:child_process");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {createServer} = require("node:http");
const {join, resolve} = require("node:path");
const {promisify} = require("node:util");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [assets, python, evidence] = process.argv.slice(2).map(path => resolve(path));
if (!evidence) throw Error("Use node studio/verify-host-reconstruction.cjs STUDIO_DIST INSTALLED_PYTHON EVIDENCE_DIRECTORY");
const fixture = resolve(__dirname, "../tests/fixtures/reconstruction-flowchart.png");
const channel = process.env.DIAGRAMENGINE_PREVIEW_CHANNEL || "chrome";
const shell = `<!doctype html><meta charset="utf-8"><title>Embedded reconstruction</title>
<link rel="stylesheet" href="/style.css"><script src="/runtime.js"></script>
<script type="module" src="/witness.js"></script><main id="diagram"></main>`;
const client = `
import {attachDiagramHost, encodeDiagram} from '/diagram-host.js';
const progress = [], requests = [];
const root = document.querySelector('#diagram');
root.addEventListener('diagramstudio:reconstruction-progress', event => progress.push(event.detail));
let cached, next, replacement;
const host = attachDiagramHost(root, {
  async onReconstructionRequest(request, context) {
    requests.push(request);
    if (next) {
      const hold = next;
      next = undefined;
      hold.started(context.signal);
      await hold.release;
      context.onProgress({phase:'accepted', iteration:3});
      return cached;
    }
    if (replacement) return replacement;
    if (cached) return cached;
    context.onProgress({phase:'observing'});
    const response = await fetch('/reconstruct', {method:'POST', body:JSON.stringify(request), signal:context.signal});
    if (!response.ok) throw Error('Worker refused reference');
    const {result, stages} = await response.json();
    for (const stage of stages) context.onProgress(stage);
    cached = result;
    return result;
  },
});
const image = {mime:'image/png', base64:await (await fetch('/fixture')).text()};
const snapshot = () => host.execute({type:'snapshot'});
const invoke = async (type, options={}) => {
  const {artifactId, revision} = await snapshot();
  return host.execute({type, artifactId, expectedRevision:revision, ...options});
};
const reconstruct = (options={}) => invoke('reconstruction_preview', {image,...options});
const hold = () => {
  let started, release;
  const waiting = new Promise(resolve => { started = resolve; });
  next = {started, release:new Promise(resolve => { release = resolve; })};
  return {waiting, release};
};
const replaceResponse = value => { replacement = value; };
await host.execute({type:'create', artifactId:'current', hostRevision:'saved-1', title:'Current authored workflow'});
window.demo = {host, snapshot, invoke, reconstruct, progress, requests, hold, image, encodeDiagram, replaceResponse};`;

async function run() {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(evidence,"host-reconstruction-"));
  const reference = join(folder,"reference.png"), output = join(folder,"worker-result.json");
  const timeline = join(folder,"worker-progress.ndjson");
  const original = await readFile(fixture);
  const files = new Map([["/",["text/html; charset=utf-8",shell]], ["/witness.js",["text/javascript",client]],
    ["/fixture",["text/plain",original.toString("base64")]]]);
  for (const file of ["runtime.js", "diagram-host.js", "style.css"])
    files.set("/" + file, [file.endsWith(".css") ? "text/css" : "text/javascript", await readFile(join(assets,file))]);

  let runs = 0, problem;
  const server = createServer(async (request,response) => {
    try {
      if (files.has(request.url)) {
        const [kind,content] = files.get(request.url);
        return response.writeHead(200,{"Content-Type":kind}).end(content);
      }
      if (request.method !== "POST" || request.url !== "/reconstruct") return response.writeHead(404).end();
      assert.equal(++runs,1);
      let body = "";
      for await (const part of request) {
        body += part;
        if (body.length > 30000) throw Error("Witness request exceeded its fixture bound");
      }
      const packet = JSON.parse(body);
      assert.deepEqual(Object.keys(packet).sort(), ["image","normalizeLighting"]);
      assert.equal(packet.normalizeLighting,false);
      assert.equal(packet.image.mime,"image/png");
      const bytes = Buffer.from(packet.image.base64,"base64");
      assert.deepEqual(bytes,original);
      await writeFile(reference,bytes,{flag:"wx"});
      await promisify(execFile)(python,["-m","diagramengine.vision","optimize",reference,output,
        "--progress",timeline,"--max-trials","1","--max-seconds","10","--browser",channel,"--node",process.execPath],
      {cwd:folder,timeout:25000,windowsHide:true,env:{...process.env,PYTHONPATH:"",PYTHONNOUSERSITE:"1"}});
      const stages = (await readFile(timeline,"utf8")).trim().split("\n").map(line => {
        const {phase,iteration} = JSON.parse(line);
        return {phase,iteration};
      });
      const result = await readFile(output,"utf8");
      response.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({result,stages}));
    } catch (error) {
      problem = error;
      response.writeHead(500).end();
    }
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
    browser = await chromium.launch({channel,headless:true});
    const page = await browser.newPage({viewport:{width:1240,height:820}});
    page.setDefaultTimeout(12000);
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    await page.goto(origin);
    await page.waitForFunction(() => window.demo);
    await page.locator(".react-flow__node").first().waitFor();
    const before = await page.evaluate(() => demo.snapshot());
    const results = await page.evaluate(async () => {
      const preview = await demo.reconstruct();
      return {preview, after:await demo.snapshot(), progress:demo.progress};
    });
    if (problem) throw problem;
    assert.deepEqual(results.after,before);
    assert.equal(results.preview.status,"previewed");
    assert.equal(results.preview.artifactId,before.artifactId);
    assert.equal(results.preview.hostRevision,before.hostRevision);
    assert.equal(results.preview.revision,before.revision);
    assert.equal(results.preview.document.nodes.length,4);
    assert.equal(results.preview.document.edges.length,3);
    assert.ok(results.progress.some(stage => stage.phase === "initial"));
    assert.ok(results.progress.some(stage => stage.phase === "finished"));
    assert.ok(results.progress.every(stage => stage.revision === before.revision && stage.artifactId === before.artifactId));

    const refused = await page.evaluate(async () => {
      const {image,reconstruct,requests} = demo;
      const list = [
        {image:{mime:'image/png',base64:'***='}}, {image:{...image,mime:'image/jpeg'}},
        {image:{...image,path:'C:/reference.png'}}, {image:{...image,url:'https://reference.example/image.png'}},
        {image:{...image,base64:image.base64.slice(0,-1) + '\n'}},
        {ai:{model:'local:1',endpoint:'http://example.invalid'}}, {ai:{model:'local:1\n'}},
        {type:'reconstruction_preview',expectedRevision:-1},
      ];
      const responses = [];
      for (const options of list) responses.push((await reconstruct(options)).code);
      return {responses,calls:requests.length};
    });
    assert.deepEqual(refused.responses,[...Array(7).fill("invalid_reconstruction_request"),"stale_revision"]);
    assert.equal(refused.calls,1);

    for (const mode of ["cancel", "edit", "destroy"]) {
      const state = await page.evaluate(async mode => {
        const {host,hold,progress,reconstruct,invoke,snapshot,requests} = demo;
        const held = hold();
        const pending = reconstruct({ai:{model:'fixture:1',critique:true}});
        const signal = await held.waiting;
        const overlapping = await reconstruct();
        const count = progress.length;
        if (mode === 'cancel') await host.execute({type:'reconstruction_cancel'});
        else if (mode === 'edit') await invoke('edit',{patch:{title:'Manual change during reconstruction'}});
        else host.destroy();
        const result = await pending;
        held.release();
        await Promise.resolve();
        await Promise.resolve();
        return {result, overlapping, aborted:signal.aborted, lateProgress:progress.length > count,
          ai:requests.at(-1).ai, after:await snapshot()};
      },mode);
      assert.equal(state.overlapping.code,"reconstruction_pending");
      assert.equal(state.result.code,{cancel:"reconstruction_canceled", edit:"stale_revision", destroy:"disposed"}[mode]);
      assert.equal(state.aborted,true);
      assert.equal(state.lateProgress,false);
      assert.deepEqual(state.ai,{model:"fixture:1",critique:true});
      if (mode === "edit") assert.equal(state.after.document.title,"Manual change during reconstruction");
    }

    await page.reload();
    await page.waitForFunction(() => window.demo);
    const reviews = await page.evaluate(async candidate => {
      const {host,reconstruct,encodeDiagram,snapshot,replaceResponse} = demo;
      replaceResponse({faithful:{diagram:{format:'DiagramEngine'}}});
      const invalid = await reconstruct();
      candidate.metadata.witness = [-0,Number.MIN_VALUE,Number.MAX_SAFE_INTEGER,'审批'];
      const response = {faithful:{diagram:candidate}};
      replaceResponse(response);
      const accepted = await reconstruct();
      response.faithful.diagram.metadata.witness[1] = 0;
      const current = await snapshot();
      const opened = await host.execute({type:'open',artifactId:'reconstructed',hostRevision:'unsaved-1',
        expectedArtifactId:current.artifactId,expectedRevision:current.revision,document:encodeDiagram(accepted.document)});
      const exact = opened.ok && Object.is(opened.document.metadata.witness[0],-0) &&
        opened.document.metadata.witness[1] === Number.MIN_VALUE && opened.document.metadata.witness[2] === Number.MAX_SAFE_INTEGER &&
        opened.document.metadata.witness[3] === '审批';
      const svg = await host.execute({type:'export',format:'svg'});
      return {invalid, exact, opened, svg};
    },results.preview.document);
    assert.equal(reviews.invalid.code,"reconstruction_failed");
    assert.equal(reviews.exact,true);
    assert.equal(reviews.opened.artifactId,"reconstructed");
    assert.equal(reviews.svg.ok,true);
    assert.match(reviews.svg.output,/<svg[ >]/);
    await page.getByRole("button",{name:"Fit",exact:true}).click();
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".react-flow").getBoundingClientRect();
      const visible = [...document.querySelectorAll(".react-flow__node")];
      return visible.length === 4 && visible.every(node => {
        const bounds = node.getBoundingClientRect();
        return bounds.left >= canvas.left && bounds.right <= canvas.right &&
          bounds.top >= canvas.top && bounds.bottom <= canvas.bottom;
      });
    });
    await page.screenshot({path:join(folder,"adopted-preview.png"),animations:"disabled"});
    await writeFile(join(folder,"native.svg"),reviews.svg.output);
    await writeFile(join(folder,"witness.json"),JSON.stringify({installedPython:python, runs, browser:browser.version(),
      nodes:results.preview.document.nodes.length,edges:results.preview.document.edges.length,
      progress:results.progress,invalidInputRefusals:refused.responses,lateProgressRefused:true,
      stalePreviewRefused:true,invalidNativeCandidateRefused:true,preciseDetachedCandidate:true,svgExport:true},null,2));
    console.log(folder);
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
