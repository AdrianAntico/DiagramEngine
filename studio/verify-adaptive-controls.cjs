const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {once} = require("node:events");
const {createServer} = require("node:http");
const {mkdir, readFile, writeFile} = require("node:fs/promises");
const {dirname, isAbsolute, join, relative, resolve} = require("node:path");
const {pathToFileURL} = require("node:url");
const {build} = require("esbuild");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [destination, installation, model = "mistral:latest", mode] = process.argv.slice(2);
if (!destination || !installation || (mode !== undefined && mode !== "--native-only"))
  throw Error("Use node studio/verify-adaptive-controls.cjs EVIDENCE INSTALLED_DIAGRAMENGINE [MODEL [--native-only]]");

const cases = [
  {
    name:"quoted-typed-rename", split:"held-out", nodes:[1,"1"],
    request:'Rename "Write observations" to "Commit observation batch".',
    expected:[{action_type:"set_label",kind:"node",id:"1",label:"Commit observation batch"}],
  },
  {
    name:"reverse-branch-and-neighbor-fill", split:"held-out", nodes:["write-right","1","read-right"],
    request:'Connect "Save review" to "Write observations" with a bidirectional connection ID audit-dispatch. Set the fill of "Read review" to #ddb9f5. Keep everything else as it is.',
    expected:[
      {action_type:"add_connection",id:"audit-dispatch",source:"write-right",target:"1",direction:"bidirectional"},
      {action_type:"set_style",kind:"node",ids:["read-right"],style:{fill:"#ddb9f5"}},
    ],
  },
  {
    name:"two-identical-selected-labels", split:"held-out", nodes:[1,"1","read-right"],
    duplicate:{id:"read-right",label:"Write observations"},
    request:'Rename "Write observations" to "Review dispatch".',
    expected:null,
  },
];

const bytesHash = bytes => createHash("sha256").update(bytes).digest("hex");

async function main() {
  const output = resolve(destination);
  await mkdir(output,{recursive:true});
  const interpreter = process.env.DIAGRAMENGINE_PYTHON || "python";
  const paths = JSON.parse(execFileSync(interpreter,["-c",
    "import json, sys, diagramengine, reasoningintelligence, communicationintelligence; "
    + "print(json.dumps({module.__name__: module.__file__ for module in "
    + "(diagramengine, reasoningintelligence, communicationintelligence)}))"
  ],{cwd:output,windowsHide:true,timeout:10000,encoding:"utf8"}));
  const installedRelative = relative(resolve(installation),paths.diagramengine);
  assert.ok(installedRelative && !installedRelative.startsWith("..") && !isAbsolute(installedRelative),
    "The interpreter did not import the requested installed DiagramEngine");
  const assets = join(dirname(paths.diagramengine),"assets");
  const fixture = await readFile(resolve(__dirname,"../tests/fixtures/alignment.json"),"utf8");
  const adapter = await build({stdin:{contents:'export * from "./operator-assist.mjs"; export * from "./operator-goals.mjs";',
    resolveDir:__dirname}, bundle:true,write:false,format:"iife",globalName:"AdaptiveOperator"});
  const source = {
    installation:paths,
    fixture_sha256:bytesHash(fixture),
    browser_adapter_sha256:bytesHash(adapter.outputFiles[0].contents),
  };
  for (const file of ["runtime.js","style.css"]) {
    const browserAsset = await readFile(join(assets,file));
    const repoAsset = await readFile(resolve(__dirname,"../inst/assets",file));
    assert.equal(bytesHash(browserAsset),bytesHash(repoAsset),`Installed asset differs from source ${file}`);
    source[file+"_sha256"] = bytesHash(browserAsset);
  }
  for (const file of ["operator_intent.py","operator_inference.py"]) {
    const installed = await readFile(join(dirname(paths.diagramengine),file),"utf8");
    const current = await readFile(resolve(__dirname,"../python/diagramengine",file),"utf8");
    const normalizedHash = value => bytesHash(value.replace(/\r\n/g,"\n"));
    assert.equal(normalizedHash(installed),normalizedHash(current),`Installed code differs from source ${file}`);
    source[file+"_normalized_sha256"] = normalizedHash(installed);
  }
  const {operatorProposal,operatorCheckIntent} = await import(pathToFileURL(join(__dirname,"dist/runner.mjs")));
  const server = createServer((_request,response) => {
    response.writeHead(200,{"Content-Type":"text/html"});
    response.end('<div id="diagram" style="width:1150px;height:350px"></div><div id="control" style="width:1150px;height:350px"></div>');
  }).listen(0,"127.0.0.1");
  const rows = [];
  let browser;
  try {
    await once(server,"listening");
    browser = await chromium.launch({channel:"chrome",headless:true,args:["--disable-gpu"],timeout:15000});
    const page = await browser.newPage({viewport:{width:1200,height:760}});
    source.chrome = browser.version();
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.addStyleTag({path:join(assets,"style.css")});
    await page.addScriptTag({path:join(assets,"runtime.js")});
    await page.addScriptTag({content:adapter.outputFiles[0].text});
    await page.exposeFunction("adaptiveCheck",operatorCheckIntent);
    await page.exposeFunction("adaptivePropose",operatorProposal);
    const nativeOnly = mode === "--native-only";
    for (const scenario of cases) {
      const profiles = nativeOnly ? ["adaptive"] :
        scenario.name==="quoted-typed-rename" ? ["fixed","adaptive"] : ["adaptive","fixed"];
      for (const profile of profiles) {
        const row = await page.evaluate(async ({fixture,model,scenario,profile}) => {
          const {editingContext,extractDiagramGoal,previewExactRequest,proposeEdits} = AdaptiveOperator;
          const original = JSON.parse(fixture);
          if(scenario.duplicate) original.nodes.find(node=>node.id===scenario.duplicate.id).label=scenario.duplicate.label;
          // Each profile starts with the same native mount input and its own undo history.
          const api = DiagramEngineRuntime.mount(document.querySelector("#diagram"),original,{desktopWorkspace:true});
          const control = DiagramEngineRuntime.mount(document.querySelector("#control"),original,{desktopWorkspace:true});
          const save = component => component.Operator({operation:"save"}).result.content;
          const operation = (name, request = {}) => api.Operator({operation:name,...request});
          const footprint = changes => changes.map(({kind,id,change})=>[kind,typeof id,id,change]);
          try {
            api.Select(scenario.nodes);
            const before = save(api);
            const intake = editingContext(api);
            const start = performance.now();
            let intent, referenceIssue, result, calls=0;
            try { intent = extractDiagramGoal(scenario.request,intake.context.records); }
            catch (error) {
              if (!error.referenceStatus) throw error;
              referenceIssue = {status:error.referenceStatus,message:error.message};
            }
            if (scenario.expected && (!intent?.actions || referenceIssue)) throw Error("Expected a fully specified request.");
            if (!scenario.expected && referenceIssue?.status!=="ambiguous") throw Error("Expected a real duplicate-label ambiguity.");
            if (profile==="adaptive") {
              result = referenceIssue ? {status:"clarify",question:referenceIssue.message,attempts:[]} :
                await previewExactRequest(api,intake,intent,window.adaptiveCheck);
            } else {
              result = await proposeEdits(api,intake,{request:scenario.request,model,guided:true,
                intention:intent,evaluate:window.adaptiveCheck,guide:{enabled:false,goals:intent?.goal.requirements.length??1},
                propose:window.adaptivePropose,onAttempt:()=>{calls++;}});
            }
            const previewMs = performance.now()-start;
            if (save(api)!==before) throw Error("Preview or refusal mutated the native document.");
            let applied=false, exact=false, undoRedo=false, observed, proposedFootprint=[], expectedFootprint=[], final=before, oracle=before;
            if (scenario.expected) {
              const expected = control.Operator({operation:"preview",expected:control.Operator({operation:"inspect"}).context,
                actions:scenario.expected});
              expectedFootprint=footprint(expected.result.changes);
              control.Operator({operation:"apply",expected:expected.context,preview_id:expected.result.preview_id});
              oracle=save(control);
            }
            if (result.status==="previewed") {
              proposedFootprint=footprint(result.preview.result.changes);
              // A host must withhold Apply for a known ambiguity even if the model offers a structurally valid edit.
              if (scenario.expected) {
                if (!result.validation) throw Error("The matched goal gate was bypassed.");
                const edit = operation("apply",{expected:result.preview.context,preview_id:result.preview.result.preview_id});
                observed=await window.adaptiveCheck({...result.validation,observed:edit.result.facts});
                applied=true;
                final=save(api);
                exact=final===oracle && observed.status==="satisfied";
                operation("undo",{expected:operation("inspect").context});
                const restored=save(api)===before;
                operation("redo",{expected:operation("inspect").context});
                undoRedo=restored && save(api)===final;
              }
            }
            const clarifyCorrect=Boolean(referenceIssue && result.status==="clarify" && result.question && !applied && save(api)===before);
            const refusalPreserved=!applied && save(api)===before;
            const elapsedMs = performance.now()-start;
            const tokenTotal = field => {
              if (!calls) return 0;
              const counts=result.attempts.map(attempt=>attempt.response.metrics?.[field]);
              return counts.length===calls && counts.every(Number.isFinite) ? counts.reduce((sum,count)=>sum+count,0) : null;
            };
            return {case_id:scenario.name,split:scenario.split,profile,status:result.status,calls,
              input_tokens:tokenTotal("prompt_eval_count"),output_tokens:tokenTotal("eval_count"),
              preview_ms:previewMs,elapsed_ms:elapsedMs,exact,applied,undo_redo:undoRedo,
              correct_clarification:clarifyCorrect,refusal_preserved:refusalPreserved,
              ambiguous_preview:!scenario.expected && result.status==="previewed",reference_issue:referenceIssue,
              proposed_footprint:proposedFootprint,expected_footprint:expectedFootprint,observed,
              feedback:result.feedback,question:result.question,attempts:result.attempts,before,final,oracle};
          } finally {
            api.Destroy();
            control.Destroy();
          }
        },{fixture,model,scenario,profile});
        const {before,final,oracle,...metrics} = row;
        rows.push({...metrics,before_sha256:bytesHash(before),final_sha256:bytesHash(final),expected_sha256:bytesHash(oracle)});
      }
    }
  } finally {
    try { await browser?.close(); }
    finally { server.close(); }
  }
  const report = {schema:"diagramengine_adaptive_controls_v1",model:model,
    settings:{headless_chrome:true,serial_model_calls:true,guided_fixed:true,
      decoder_temperature:0,decoder_seed:42,max_output_tokens:320,context_tokens:3072,
      max_threads:4,keep_alive:0,max_calls_per_fixed_case:2,communication_guidance:false},
    scope:"Two exactly worded held-out editing cases plus one duplicate-label clarification, derived from the existing aligned workflow. This harness tests the native browser adapters and installed owner calls, not the packaged Studio UI or broad model reliability.",
    source,rows};
  await writeFile(join(output,"adaptive-controls.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  for (const row of rows.filter(row=>row.profile==="adaptive")) {
    assert.equal(row.calls,0);
    if (row.reference_issue) assert.ok(row.correct_clarification && row.refusal_preserved,row.case_id);
    else assert.ok(row.exact && row.undo_redo,row.case_id);
  }
  console.log(JSON.stringify(rows.map(({case_id,profile,status,exact,correct_clarification,ambiguous_preview,calls,
    input_tokens,output_tokens,preview_ms,elapsed_ms})=>({case_id,profile,status,exact,correct_clarification,
    ambiguous_preview,calls,input_tokens,output_tokens,preview_ms,elapsed_ms})),null,2));
}

main().catch(error=>{console.error(error);process.exitCode=1;});
