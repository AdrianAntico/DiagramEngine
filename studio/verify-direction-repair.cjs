const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {createHash} = require("node:crypto");
const {once} = require("node:events");
const {createServer} = require("node:http");
const {mkdir, readFile, writeFile} = require("node:fs/promises");
const {dirname, isAbsolute, join, relative, resolve} = require("node:path");
const {build} = require("esbuild");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [destination, installation] = process.argv.slice(2);
if (!destination || !installation)
  throw Error("Use node studio/verify-direction-repair.cjs EVIDENCE INSTALLED_DIAGRAMENGINE");

const python = `
import json, sys
from unittest.mock import patch
import diagramengine, reasoningintelligence
from diagramengine.operator_intent import check_intent
from diagramengine.operator_inference import propose

mode = sys.argv[1]
value = json.load(sys.stdin)
if mode == "identify":
    result = {"diagramengine": diagramengine.__file__, "reasoningintelligence": reasoningintelligence.__file__}
elif mode == "check":
    result = check_intent(value)
else:
    body = {"response": json.dumps(value["response"]), "done": True, "done_reason": "stop"}
    with patch("diagramengine.operator_inference.ollama_models", return_value=["fixture"]), \\
         patch("diagramengine.operator_inference._ollama", return_value=body) as mocked:
        result = propose(value["request"])
        assert mocked.call_count == 1
        result["fixture_prompt"] = mocked.call_args.args[1]["prompt"]
print(json.dumps(result, ensure_ascii=True, allow_nan=False))
`;

const hash = data => createHash("sha256").update(data).digest("hex");
const normalizedHash = data => hash(data.replace(/\r\n/g,"\n"));

async function main() {
  const output = resolve(destination);
  await mkdir(output,{recursive:true});
  const call = (mode,value) => JSON.parse(execFileSync(
    process.env.DIAGRAMENGINE_PYTHON || "python",["-c",python,mode],
    {cwd:output,input:JSON.stringify(value),encoding:"utf8",windowsHide:true,timeout:8000}));
  const paths = call("identify",null);
  const installedRelative = relative(resolve(installation),paths.diagramengine);
  assert(installedRelative && !installedRelative.startsWith("..") && !isAbsolute(installedRelative),
    "The interpreter must load the declared installed DiagramEngine");
  const assets = join(dirname(paths.diagramengine),"assets");
  const inference = "operator_inference.py";
  const installedSource = await readFile(join(dirname(paths.diagramengine),inference),"utf8");
  const repoSource = await readFile(resolve(__dirname,"../python/diagramengine",inference),"utf8");
  assert.equal(normalizedHash(installedSource),normalizedHash(repoSource));
  const runtime = await readFile(join(assets,"runtime.js"));
  assert.equal(hash(runtime),hash(await readFile(resolve(__dirname,"../inst/assets/runtime.js"))));
  const fixture = await readFile(resolve(__dirname,"../tests/fixtures/alignment.json"),"utf8");
  const adapter = await build({stdin:{contents:'export * from "./operator-assist.mjs"; export * from "./operator-goals.mjs";',
    resolveDir:__dirname},bundle:true,write:false,format:"iife",globalName:"DirectionRepair"});

  const server = createServer((_request,response) => {
    response.writeHead(200,{"Content-Type":"text/html"});
    response.end('<div id="diagram" style="height:340px"></div><div id="control" style="height:340px"></div>');
  }).listen(0,"127.0.0.1");
  let browser;
  try {
    await once(server,"listening");
    browser = await chromium.launch({channel:"chrome",headless:true,args:["--disable-gpu"],timeout:15000});
    const page = await browser.newPage({viewport:{width:1200,height:760}});
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.addStyleTag({path:join(assets,"style.css")});
    await page.addScriptTag({content:runtime.toString("utf8")});
    await page.addScriptTag({content:adapter.outputFiles[0].text});
    await page.exposeFunction("directionCheck",value=>call("check",value));
    await page.exposeFunction("directionPropose",(request,response)=>call("propose",{request,response}));
    const cases = await page.evaluate(async source => {
      const {editingContext,extractDiagramGoal,proposeEdits} = DirectionRepair;
      const api = DiagramEngineRuntime.mount(document.querySelector("#diagram"),JSON.parse(source),{desktopWorkspace:true});
      const control = DiagramEngineRuntime.mount(document.querySelector("#control"),JSON.parse(source),{desktopWorkspace:true});
      const save = component => component.Operator({operation:"save"}).result.content;
      const request = 'Set the fill of "Read review" to #ddb9f5. Connect "Save review" to "Write observations" with a bidirectional connection ID audit-dispatch. Keep everything else as it is.';
      const selection = ["read-right","write-right","1"];
      const results = [];
      for (const name of ["exact_direction","overbroad_reply","another_failed_goal"]) {
        api.Open(JSON.parse(source));
        api.Select(selection);
        const before = save(api), intake = editingContext(api);
        const intention = extractDiagramGoal(request,intake.context.records);
        const edge = intention.actions[1];
        const handle = id => [...intake.references].find(([,record])=>Object.is(record.id,id))[0];
        const first = [
          {action_type:"set_style",kind:"node",ids:[handle("read-right")],
            style:{fill:name==="another_failed_goal"?"#000000":"#ddb9f5"}},
          {action_type:"add_connection",id:edge.id,source:handle(edge.source),target:handle(edge.target)},
        ];
        const draft = JSON.stringify(first);
        const proposed = [];
        const result = await proposeEdits(api,intake,{request,model:"fixture",intention,
          guide:{enabled:false,goals:intention.goal.requirements.length},evaluate:window.directionCheck,
          propose:async payload => {
            const response = proposed.length===0 ? {actions:first} :
              name==="overbroad_reply" ? {direction:"bidirectional",target:"@n1"} : {direction:"bidirectional"};
            const receipt = await window.directionPropose(payload,response);
            proposed.push({feedback:payload.feedback,receipt});
            return receipt;
          }});
        const unchangedBeforeApproval = save(api)===before && JSON.stringify(first)===draft;
        let observed = null, exact = false, undoRedo = false, reopened = false;
        if (name==="exact_direction" && result.status==="previewed") {
          const preview = result.preview;
          const applied = api.Operator({operation:"apply",expected:preview.context,preview_id:preview.result.preview_id});
          observed = await window.directionCheck({...result.validation,observed:applied.result.facts});
          const oracle = control.Operator({operation:"preview",expected:control.Operator({operation:"inspect"}).context,
            actions:intention.actions});
          control.Operator({operation:"apply",expected:oracle.context,preview_id:oracle.result.preview_id});
          const after = save(api);
          exact = after===save(control);
          const mutate = operation => api.Operator({operation,expected:api.Operator({operation:"inspect"}).context});
          mutate("undo");
          const undoExact = save(api)===before;
          mutate("redo");
          undoRedo = undoExact && save(api)===after;
          api.Open(after);
          reopened = save(api)===after;
        }
        results.push({name,status:result.status,attempts:result.attempts,proposed,unchangedBeforeApproval,
          observed,exact,undoRedo,reopened});
      }
      api.Destroy();
      control.Destroy();
      return results;
    },fixture);
    const [exact,overbroad,multi] = cases;
    for (const item of cases) {
      assert.equal(item.proposed.length,2);
      assert.equal(item.unchangedBeforeApproval,true);
      assert.equal(item.attempts[0].native,"accepted");
      assert.equal(item.attempts[0].intent.status,"contradicted");
    }
    const firstFeedback = exact.proposed[1].feedback;
    assert.equal(firstFeedback.code,"goal_edge_direction_mismatch");
    assert.deepEqual([firstFeedback.action_index,firstFeedback.edge_id,firstFeedback.actual_direction,firstFeedback.expected_direction],
      [1,"audit-dispatch","directed","bidirectional"]);
    const corrected = exact.proposed[1].receipt;
    assert.deepEqual(corrected.correction,{field:"direction",action_index:1});
    assert.deepEqual(corrected.actions,[firstFeedback.candidate[0],{...firstFeedback.candidate[1],direction:"bidirectional"}]);
    assert.equal(exact.status,"previewed");
    assert.equal(exact.observed.status,"satisfied");
    assert.ok(exact.exact && exact.undoRedo && exact.reopened);
    assert.equal(overbroad.status,"refused");
    assert.match(overbroad.proposed[1].receipt.error,/only the exact connection direction/);
    assert.equal(multi.status,"refused");
    assert.equal(multi.proposed[1].feedback.code,"goal_mismatch");
    assert.equal(multi.proposed[1].feedback.unmet.length,2);
    assert.equal(multi.proposed[1].receipt.correction,null);
    const evidence = {
      source:{installation:paths,fixture_sha256:hash(fixture),inference_sha256:normalizedHash(installedSource),
        adapter_sha256:hash(adapter.outputFiles[0].contents),runtime_sha256:hash(runtime),chrome:browser.version()},
      provider:"fixed test replies injected at the installed Python transport boundary", live_model_calls:0, cases,
    };
    await writeFile(join(output,"direction-repair.json"),JSON.stringify(evidence,null,2),{flag:"wx"});
    console.log(JSON.stringify({cases:cases.map(({name,status})=>({name,status})),
      exact:exact.exact,undoRedo:exact.undoRedo,reopened:exact.reopened,live_model_calls:0},null,2));
  } finally {
    await browser?.close();
    await new Promise(done=>server.close(done));
  }
}

main().catch(error=>{console.error(error);process.exitCode=1;});
