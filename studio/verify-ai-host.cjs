const assert = require("node:assert/strict");
const {spawn} = require("node:child_process");
const {createHash} = require("node:crypto");
const {mkdir, mkdtemp, readFile, writeFile} = require("node:fs/promises");
const {createServer} = require("node:http");
const {join, resolve} = require("node:path");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [assetFolder, evidence] = process.argv.slice(2);
if (!evidence) throw Error("Use node studio/verify-ai-host.cjs STUDIO_DIST EVIDENCE_DIRECTORY");
const rscript = process.env.AWGENAI_WITNESS_RSCRIPT, bridge = process.env.AWGENAI_WITNESS_CLI;
if (Boolean(rscript) !== Boolean(bridge)) throw Error("Supply both AWGenAI CLI and Rscript paths.");
const model = "diagram-host-fixture:1";
const rename = 'Rename the selected node to "Reviewed by the host".';
const creation = "Create a two-step intake workflow from new records.";
const renamed = {actions:[{action_type:"set_label",kind:"node",id:"@n1",label:"Reviewed by the host"}]};
const created = {actions:[
  {action_type:"add_node",id:"intake",label:"Intake",x:80,y:90},
  {action_type:"add_node",id:"review",label:"Review",x:300,y:90},
  {action_type:"add_connection",id:"intake-review",source:"intake",target:"review",direction:"directed"},
]};
const loopback = server => "http://127.0.0.1:" + server.address().port;
const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const send = (response, value) => {
  if (!response.destroyed) response.writeHead(200, {"Content-Type":"application/json"}).end(JSON.stringify(value));
};
async function body(request) {
  let text = "";
  for await (const part of request) {
    text += part;
    if (text.length > 65536) throw Error("Witness request exceeds its bound");
  }
  return JSON.parse(text);
}
function answer(prompt) {
  if (prompt.includes("untestably slow") || prompt.includes("pending stale"))
    return JSON.stringify(renamed);
  if (prompt.includes("unsupported operation")) return '{"actions":[{"action_type":"execute_script","source":"process.exit(1)"}]}';
  if (prompt.includes(creation)) return JSON.stringify(created);
  return JSON.stringify(renamed);
}

function requestAW(packet, base, signal) {
  const args = ["--vanilla", bridge];
  return new Promise((resolve, reject) => {
    const child = spawn(rscript, args, {
      stdio:["pipe","pipe","pipe"], windowsHide:true, signal,
      env:{...process.env, AWGENAI_LOCAL_BASE_URL:base},
    });
    const limit = setTimeout(() => child.kill(), 15000);
    let output = "", errorOutput = "";
    child.stdout.setEncoding("utf8").on("data", chunk => {
      output += chunk;
      if (output.length > 65536) child.kill();
    });
    child.on("error", reject);
    child.stderr.setEncoding("utf8").on("data", chunk => { errorOutput = (errorOutput + chunk).slice(-1000); });
    child.stdin.on("error", reject);
    child.on("close", code => {
      clearTimeout(limit);
      if (code !== 0) reject(Error("AWGenAI witness request failed. " + errorOutput.trim()));
      else {
        try { resolve(JSON.parse(output)); }
        catch (error) { reject(error); }
      }
    });
    child.stdin.end(JSON.stringify(packet) + "\n");
  });
}

const shell = `<!doctype html><html><head><meta charset="utf-8"><title>AW-compatible diagram host</title>
<link rel="stylesheet" href="/style.css"><script src="/runtime.js"></script>
<script type="module" src="/host.js"></script><style>
 body { font: 16px system-ui; margin: 24px; color: #21374a; background: #eef3f7; }
 h1 { margin: 0 0 16px; } #actions { display: flex; gap: 10px; align-items: center; }
 label { display: flex; align-items: center; gap: 8px; } input { width: 365px; } #diagram { background: white; }
 input, select, button { font: inherit; } #status { min-height: 28px; }
 #proposal { padding: 10px 14px; background: white; border: 1px solid #c2d2dc; }
</style></head><body><h1>AW-compatible diagram host</h1><div id="actions">
<label>Model <select id="model"></select></label>
<label>Diagram request <input id="request"></label><button id="preview">Preview</button>
<button id="apply" disabled>Apply</button><button id="save">Save</button></div>
<p id="status" role="status"></p><ul id="proposal" aria-label="Proposed native edits" hidden></ul>
<main id="diagram"></main></body></html>`;
const moduleSource = `import {attachDiagramHost,encodeDiagram} from "/diagram-host.js";
const root = document.querySelector("#diagram");
const status = document.querySelector("#status");
const review = document.querySelector("#proposal");
const changes = [];
const host = attachDiagramHost(root,{
  onChange: change => changes.push(change),
  onAIRequest: async (request,{signal}) => (await fetch("/ai", {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(request), signal,
  })).json(),
  onSaveRequest: async ({artifactId,hostRevision,document}) => (await fetch("/save", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({artifactId,hostRevision,document:encodeDiagram(document)}),
  })).json(),
});
const invoke = async (type,data={}) => {
  const snapshot = await host.execute({type:"snapshot"});
  return host.execute({type, artifactId:snapshot.artifactId, expectedRevision:snapshot.revision, ...data});
};
const handle = (button,work) => document.querySelector("#"+button).onclick = async () => {
  status.textContent = "Working";
  const result = await work();
  status.textContent = result.ok ? (result.status || "Saved") : result.code;
};
let previewId;
handle("preview",async () => {
  const response = await invoke("ai_preview",{
    model:document.querySelector("#model").value, request:document.querySelector("#request").value,
  });
  previewId = response.previewId;
  document.querySelector("#apply").disabled = !previewId;
  review.hidden = !previewId;
  review.replaceChildren(...(response.changes || []).map(change => {
    const item = document.createElement("li");
    const after = change.after.label;
    item.textContent = [change.kind, change.id, after].filter(value => value != null).join(" · ");
    return item;
  }));
  return response;
});
handle("apply",async () => {
  document.querySelector("#apply").disabled = true;
  const result = await invoke("ai_apply",{previewId});
  if (result.ok) review.hidden = true;
  return result.ok ? {...result,status:"Applied"} : result;
});
handle("save",async () => {
  const {hostRevision} = await host.execute({type:"snapshot"});
  return invoke("save",{hostRevision});
});
window.demo = {host,invoke,changes,root};
const models = await host.execute({type:"ai_models"});
if (models.ok) {
  document.querySelector("#model").replaceChildren(...models.models.map(item => new Option(item.id)));
  await host.execute({type:"create",artifactId:"artifact-1",hostRevision:"r1"});
  window.demo.ready = true;
} else window.demo.error = models.code;`;

async function verify() {
  await mkdir(evidence, {recursive:true});
  const folder = await mkdtemp(join(resolve(evidence), "browser-ai-host-"));
  const calls = [], providerCalls = [], file = join(folder, "saved.diagram.json");
  let durableRevision = "r1";
  const provider = createServer(async (request,response) => {
    try {
      providerCalls.push(request.url);
      if (request.url === "/api/tags")
        return send(response, {models:[{name:model, size:12345678, capabilities:["completion"]}]});
      if (request.url === "/api/generate") {
        const packet = await body(request);
        assert.equal(packet.model, model);
        assert.equal(packet.stream, false);
        assert.equal(packet.format, "json");
        assert.equal(packet.keep_alive, 0);
        return send(response,{model,response:answer(packet.prompt),done:true,done_reason:"stop",
          prompt_eval_count:128,eval_count:40,total_duration:1000});
      }
      response.writeHead(404).end();
    } catch { response.writeHead(400).end(); }
  });
  const server = createServer(async (request,response) => {
    try {
      if (request.url === "/") return response.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(shell);
      if (request.url === "/host.js")
        return response.writeHead(200,{"Content-Type":"text/javascript"}).end(moduleSource);
      if (["/runtime.js","/style.css","/diagram-host.js"].includes(request.url)) {
        const kind = request.url.endsWith(".css") ? "text/css" : "text/javascript";
        return response.writeHead(200,{"Content-Type":kind}).end(await readFile(resolve(assetFolder,request.url.slice(1))));
      }
      if (request.method === "POST" && request.url === "/ai") {
        const packet = await body(request);
        calls.push(packet.operation);
        const controller = new AbortController();
        response.once("close", () => { if (!response.writableFinished) controller.abort(); });
        const result = rscript ? await requestAW(packet,loopback(provider),controller.signal) :
          packet.operation === "models" ? {ok:true,provider:"ollama",local:true,models:[{id:model,vision:false}]} :
            {ok:true,model,provider:"ollama",local:true,text:answer(packet.prompt),finish_reason:"stop",
              usage:{input_tokens:128,output_tokens:40,total_duration_ns:1000}};
        if (packet.prompt?.match(/untestably slow|pending stale/))
          await new Promise(resolve => setTimeout(resolve, 500));
        return send(response,result);
      }
      if (request.method === "POST" && request.url === "/save") {
        const value = await body(request);
        if (value.artifactId !== "artifact-1" || value.hostRevision !== durableRevision)
          return send(response,{ok:false,message:"Stored revision changed"});
        await writeFile(file,value.document,{encoding:"utf8",flag:"wx"});
        durableRevision = "r2";
        return send(response,{ok:true,hostRevision:durableRevision});
      }
      if (request.url === "/saved") return send(response,{
        hostRevision:durableRevision, document:await readFile(file,"utf8"),
      });
      response.writeHead(404).end();
    } catch (error) {
      if (!response.destroyed) {
        console.error(error.message);
        response.writeHead(500).end();
      }
    }
  });
  let browser;
  try {
    await listen(provider);
    await listen(server);
    browser = await chromium.launch({channel:process.env.DIAGRAMENGINE_PREVIEW_CHANNEL || "chrome",headless:true});
    const page = await browser.newPage({viewport:{width:1360,height:900}});
    page.setDefaultTimeout(18000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(loopback(server));
    await page.waitForFunction(() => window.demo?.ready || window.demo?.error);
    assert.equal(await page.evaluate(() => window.demo.error),undefined,"Model discovery failed");
    await page.locator("#model").selectOption(model);
    await page.locator("#diagram .react-flow__node").filter({hasText:"Submit request"}).click();
    const selected = await page.evaluate(() => demo.host.execute({type:"selection"}));
    assert.deepEqual(selected.selection.nodes, ["request"]);
    const snapshot = () => page.evaluate(() => demo.host.execute({type:"snapshot"}));
    const before = await snapshot();
    await page.locator("#request").fill(rename);
    await page.getByRole("button",{name:"Preview",exact:true}).click();
    await page.getByRole("status").filter({hasText:/^previewed$/}).waitFor();
    assert.deepEqual(await snapshot(), before);
    await page.screenshot({path:join(folder,"preview.png"),animations:"disabled"});
    await page.getByRole("button",{name:"Apply",exact:true}).click();
    await page.getByRole("status").filter({hasText:/^Applied$/}).waitFor();
    const applied = await snapshot();
    const label = record => record.document.nodes.find(node => node.id === "request").label;
    assert.equal(label(applied),"Reviewed by the host");
    await page.evaluate(() => demo.invoke("undo"));
    assert.equal(label(await snapshot()),label(before));
    await page.evaluate(() => demo.invoke("redo"));
    assert.equal(label(await snapshot()),label(applied));
    await page.getByRole("button",{name:"Save",exact:true}).first().click();
    await page.getByRole("status").filter({hasText:/^Saved$/}).waitFor();
    const svg = await page.evaluate(async () => {
      const persisted = await (await fetch("/saved")).json();
      const reopened = await demo.host.execute({type:"open",artifactId:"artifact-1",
        expectedArtifactId:"artifact-1",expectedRevision:(await demo.host.execute({type:"snapshot"})).revision,
        ...persisted});
      if (!reopened.ok) throw Error(reopened.code);
      return (await demo.host.execute({type:"export",format:"svg"})).output;
    });
    assert.deepEqual((await snapshot()).document,applied.document);
    await writeFile(join(folder,"saved.svg"),svg,"utf8");
    await page.screenshot({path:join(folder,"embedded.png"),animations:"disabled"});
    assert.equal(await page.locator("#diagram .react-flow").count(),1);

    const guards = await page.evaluate(async model => {
      const {host,invoke,root} = demo;
      root.diagramEngine.Select(["request"]);
      const base = await host.execute({type:"snapshot"});
      const unavailable = await invoke("ai_preview",{model:"missing-fixture-model:1",request:"Rename the selected node"});
      const refused = await invoke("ai_preview",{model,request:"unsupported operation"});
      const untouched = (await host.execute({type:"snapshot"})).revision === base.revision;
      const canceled = invoke("ai_preview",{model,request:"untestably slow"});
      await new Promise(resolve => setTimeout(resolve,80));
      await host.execute({type:"ai_cancel"});
      const canceledCode = (await canceled).code;
      const stale = invoke("ai_preview",{model,request:"pending stale"});
      await new Promise(resolve => setTimeout(resolve,80));
      await invoke("edit",{patch:{title:"Concurrent manual title"}});
      const staleCode = (await stale).code;
      const reader = await host.execute({type:"render",mode:"reader"});
      const readOnly = await invoke("ai_preview",{model,request:"Set the selected label"});
      return {unavailable:unavailable.code,refused:refused.code,untouched,canceled:canceledCode,stale:staleCode,
        readOnly:readOnly.code,reader:reader.mode};
    },model);
    assert.deepEqual(guards,{unavailable:"ai_preview_refused",refused:"ai_preview_refused",untouched:true,canceled:"ai_canceled",
      stale:"stale_revision",readOnly:"read_only",reader:"reader"});
    const generated = await page.evaluate(async ({model,creation}) => {
      const {host,invoke} = demo;
      const current = await host.execute({type:"snapshot"});
      await host.execute({type:"open",artifactId:"artifact-blank",hostRevision:"r1",
        expectedArtifactId:current.artifactId,expectedRevision:current.revision,
        document:{...current.document,id:"blank-authoring",title:"Intake workflow",nodes:[],edges:[]}});
      const proposal = await invoke("ai_preview",{model,request:creation});
      if (proposal.status !== "previewed") throw Error(JSON.stringify(proposal));
      const apply = await invoke("ai_apply",{previewId:proposal.previewId});
      if (!apply.ok) throw Error(JSON.stringify(apply));
      document.querySelector("#request").value = creation;
      document.querySelector("#status").textContent = "New native workflow applied";
      const {document:generatedDiagram} = await host.execute({type:"snapshot"});
      return {nodes:generatedDiagram.nodes.map(n=>n.id),
        edges:generatedDiagram.edges.map(e=>[e.id,e.source,e.target,e.EdgeParams.direction]),receipt:proposal.receipt};
    },{model,creation});
    assert.deepEqual(generated.nodes,["intake","review"]);
    assert.deepEqual(generated.edges,[["intake-review","intake","review","directed"]]);
    assert.equal(await page.locator("#diagram .react-flow").count(),1);
    await page.screenshot({path:join(folder,"generated.png"),animations:"disabled"});
    await page.evaluate(() => demo.host.destroy());
    assert.equal(await page.locator("#diagram .react-flow").count(),0);
    const fallback = await page.evaluate(async () => {
      const {attachDiagramHost} = await import("/diagram-host.js");
      const host = attachDiagramHost(demo.root);
      const unavailable = await host.execute({type:"ai_models"});
      const opened = await host.execute({type:"create",artifactId:"offline-artifact",hostRevision:"r1"});
      const edited = await host.execute({type:"edit",artifactId:opened.artifactId,expectedRevision:opened.revision,
        patch:{title:"Offline authoring"}});
      const svg = await host.execute({type:"export",format:"svg"});
      host.destroy();
      return {unavailable:unavailable.code, opened:opened.ok, edited:edited.ok,
        exported:svg.ok && svg.output.includes("Offline authoring")};
    });
    assert.deepEqual(fallback,{unavailable:"ai_unavailable",opened:true,edited:true,exported:true});
    assert.deepEqual(errors,[]);
    if (rscript) assert.ok(providerCalls.includes("/api/tags") && providerCalls.includes("/api/generate"));
    const hash = async filename => createHash("sha256").update(await readFile(filename)).digest("hex");
    const assetHashes = {};
    for (const filename of ["runtime.js","style.css","diagram-host.js"])
      assetHashes[filename] = await hash(resolve(assetFolder,filename));
    const receipt = {folder, kind:rscript ? "AWGenAI installed R CLI + deterministic local Ollama fixture" :
      "Deterministic AW response contract fixture", singleEditor:true, projectSaveReopen:true, nativeUndoRedo:true,
      guards, generated, fallback, calls, providerCalls, assetHashes,
      nativeSha256:await hash(file), ...(bridge && {awGenaiCliSha256:await hash(bridge)})};
    await writeFile(join(folder,"receipt.json"),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
  } finally {
    await browser?.close();
    server.close();
    provider.close();
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
