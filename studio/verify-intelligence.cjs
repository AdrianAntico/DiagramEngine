const assert = require("node:assert/strict");
const {readFile, writeFile, mkdir} = require("node:fs/promises");
const {join, resolve} = require("node:path");
const {createServer} = require("node:http");
const {once} = require("node:events");
const {pathToFileURL} = require("node:url");
const {build} = require("esbuild");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [destination, model, mode] = process.argv.slice(2);
if (!destination) throw Error("Use node studio/verify-intelligence.cjs EVIDENCE [MODEL [--guided-only | --repair-branch | --held-out-group | --goal-controls | --goal-contract | --compact-goal]]");
const reference = resolve(__dirname, "../tests/fixtures/alignment.json");
const studio = resolve(__dirname, "dist");
const cases = [
  {
    name: "typed-renames", split: "development", nodes: [1, "1"],
    request: "Rename Read observations to Validate observations and Write observations to Persist observations. Change only those two labels.",
    actions: [
      {action_type: "set_label", kind: "node", id: 1, label: "Validate observations"},
      {action_type: "set_label", kind: "node", id: "1", label: "Persist observations"},
    ],
  },
  {
    name: "connected-component", split: "development", nodes: ["right", "write-right"],
    request: "Add a roundrect labeled Cache review with ID cache-review inside Review lane at local x=165, y=75. Connect Save review to Cache review with a directed connection ID review-to-cache. Keep everything else as it is.",
    actions: [
      {action_type:"add_node", id:"cache-review", label:"Cache review", shape:"roundrect", x:165, y:75, parent:"right"},
      {action_type:"add_connection", id:"review-to-cache", source:"write-right", target:"cache-review", direction:"directed"},
    ],
  },
  {
    name: "branch-and-style", split: "held-out", nodes: [1, "read-right"],
    request: "Add a directed branch ID observation-review from Read observations to Read review. Set the fill of Read observations to #c5ecff, and leave everything else as it is.",
    actions: [
      {action_type:"add_connection", id:"observation-review", source:1, target:"read-right", direction:"directed"},
      {action_type:"set_style", kind:"node", ids:[1], style:{fill:"#c5ecff"}},
    ],
  },
];
const heldOutGroup = {
  name: "group-and-style", split: "held-out", nodes: ["left", 1, "1"],
  request: "Group Read observations and Write observations into a new group titled Observations with ID observation-group. Set the fill of the new group to #e8f3ff. Preserve the existing connections and all other objects.",
  actions: [
    {action_type:"group",ids:[1,"1"],id:"observation-group",label:"Observations"},
    {action_type:"set_style",kind:"node",ids:["observation-group"],style:{fill:"#e8f3ff"}},
  ],
};
const freshGoal = {
  name:"new-component-in-group",split:"held-out",nodes:["right","read-right"],
  request:"Add a rectangle labeled Review index with ID review-index inside Review lane at local x=160, y=65. Connect Read review to Review index with a directed connection ID read-to-index. Keep everything else as it is.",
  actions:[
    {action_type:"add_node",id:"review-index",label:"Review index",shape:"rectangle",x:160,y:65,parent:"right"},
    {action_type:"add_connection",id:"read-to-index",source:"read-right",target:"review-index",direction:"directed"},
  ],
};
const compactHeldOut = {
  name:"quarantine-in-ingest",split:"held-out",nodes:["left","1"],
  request:"Add a roundrect labeled Quarantine record with ID quarantine inside Ingest lane at local x=160, y=76. Connect Write observations to Quarantine record with a directed connection ID write-to-quarantine. Keep everything else as it is.",
  actions:[
    {action_type:"add_node",id:"quarantine",label:"Quarantine record",shape:"roundrect",x:160,y:76,parent:"left"},
    {action_type:"add_connection",id:"write-to-quarantine",source:"1",target:"quarantine",direction:"directed"},
  ],
};

async function main() {
  const output = resolve(destination);
  await mkdir(output, {recursive: true});
  const goalMode = ["--goal-controls","--goal-contract","--compact-goal"].includes(mode);
  const {operatorProposal,operatorCheckIntent} = model || goalMode ? await import(pathToFileURL(join(studio, "runner.mjs"))) : {};
  const adapter = await build({stdin:{contents:'export * from "./operator-assist.mjs"; export * from "./operator-goals.mjs";',
    resolveDir:__dirname},
    bundle: true, write: false, format: "iife", globalName: "DiagramOperatorAssist"});
  const initial = JSON.parse(await readFile(reference, "utf8"));
  const server = createServer((_request, response) => {
    response.writeHead(200, {"Content-Type": "text/html"});
    response.end('<div id="diagram" style="height:610px"></div><div id="control" style="height:610px"></div>');
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({channel:"chrome", headless:true, args:["--disable-gpu"], timeout:15000});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:800}});
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.addStyleTag({path:join(studio,"style.css")});
    await page.addScriptTag({path:join(studio,"runtime.js")});
    await page.addScriptTag({content:adapter.outputFiles[0].text});
    if (model && mode !== "--goal-contract") await page.exposeFunction("getOperatorProposal", operatorProposal);
    if (goalMode) await page.exposeFunction("checkGoal",operatorCheckIntent);
    const population = mode === "--compact-goal" ? [{...freshGoal,split:"development"},compactHeldOut] :
      goalMode ? [cases[1],freshGoal] : mode === "--held-out-group" ? [heldOutGroup] :
      mode === "--repair-branch" ? cases.filter(item => item.name === "branch-and-style") : cases;
    const outcome = await page.evaluate(async ({initial,cases,model,mode,goalMode}) => {
      const mount = document.querySelector("#diagram");
      const control = document.querySelector("#control");
      const api = DiagramEngineRuntime.mount(mount, initial, {desktopWorkspace:true});
      const expected = DiagramEngineRuntime.mount(control, initial);
      const op = (name, extra = {}) => api.Operator({operation:name,...extra});
      const saved = component => component.Operator({operation:"save"}).result.content;
      const caught = async callback => {
        try { await callback(); } catch (error) { return {message:error.message,code:error.operator?.code}; }
        throw Error("Expected refusal");
      };
      const {editingContext,proposeEdits,extractDiagramGoal} = DiagramOperatorAssist;
      const summary = [];
      for (const scenario of cases) {
        expected.Open(initial);
        const check = expected.Operator({operation:"preview", expected:expected.Operator({operation:"inspect"}).context,
          actions:scenario.actions});
        expected.Operator({operation:"apply", expected:check.context, preview_id:check.result.preview_id});
        const oracle = saved(expected);
        const profiles = mode==="--compact-goal" ? [
          {name:"goal-full",guided:true,communication:false,goal:true},
          {name:"goal-compact",guided:true,communication:false,goal:true,compact:true},
        ] : mode==="--goal-controls" ? [
          {name:"baseline",guided:false,communication:false,goal:false},
          {name:"structured",guided:true,communication:false,goal:false},
          {name:"communication",guided:true,communication:true,goal:false},
          {name:"reasoning",guided:true,communication:false,goal:true},
          {name:"combined",guided:true,communication:true,goal:true},
        ] : (model && !mode ? [false,true] : [true]).map(guided => ({guided,goal:mode==="--goal-contract"}));
        for (const profile of profiles) {
          const {guided} = profile;
          api.Open(initial);
          api.Select(scenario.nodes);
          const before = saved(api);
          const intake = editingContext(api);
          const intent = goalMode ? extractDiagramGoal(scenario.request,intake.context.records) : null;
          if (goalMode && !intent) throw Error("The goal was not extracted from the request");
          if(profile.compact) {
            const {style,...choices}=intake.adapted.choices;
            const {add_node,add_connection}=intake.adapted.actions;
            intake.adapted={...intake.adapted,choices,actions:{add_node,add_connection}};
          }
          const groupHandle = [...intake.references].find(([,record])=>record.id===scenario.actions[0].parent)?.[0];
          const sourceHandle = [...intake.references].find(([,record])=>record.id===scenario.actions[1].source)?.[0];
          let calls = 0;
          const start = performance.now();
          const result = await proposeEdits(api,intake,{request:scenario.request,model,guided,useReferences:Boolean(model)&&guided,
            intention:profile.goal ? intent : null,evaluate:window.checkGoal,
            ...(["--goal-controls","--compact-goal"].includes(mode)&&{guide:{enabled:profile.communication,goals:intent.goal.requirements.length}}),
            propose:mode==="--goal-contract" ? async ({feedback}) => {
              const next = structuredClone(scenario.actions);
              next[1].source=sourceHandle;
              if (++calls===1) delete next[0].parent;
              else {
                if(feedback?.code!=="goal_parent_mismatch"||feedback.expected_handle!==groupHandle)
                  throw Error("The reasoner did not identify the exact failed parent predicate");
                next[0].parent=groupHandle;
              }
              return {actions:next};
            } : model ? window.getOperatorProposal : async () => ++calls === 1
              ? {actions:[{action_type:"rename"}],error:null,question:null}
              : {actions:scenario.actions,error:null,question:null}});
          if (saved(api) !== before) throw Error("Preview committed a plan");
          let applied = false, exact = false, history = false, correctSelection = false, topology = false, differences = [], observed, dependencies;
          if(result.status==="previewed") {
            const {context,result:preview} = result.preview;
            const edit=op("apply",{expected:context,preview_id:preview.preview_id});
            if(result.validation) {
              dependencies = result.validation.plan.actions.map(action=>action.depends_on);
              observed=await window.checkGoal({...result.validation,observed:edit.result.facts});
            }
            applied=true;
            const after=saved(api);
            exact=after===oracle;
            const actual=JSON.parse(after), wanted=JSON.parse(oracle);
            const id = value => typeof value + ":" + value;
            const footprint = rows => rows.map(({kind,id:value}) => kind + ":" + id(value)).sort().join();
            const edgeSignature = document => document.edges.map(edge =>
              [id(edge.id),id(edge.source),id(edge.target),edge.EdgeParams.direction].join("|")).sort().join();
            correctSelection=footprint(preview.changes)===footprint(check.result.changes);
            topology=edgeSignature(actual)===edgeSignature(wanted);
            for(const kind of ["nodes","edges"]) {
              const observed=new Map(actual[kind].map(item=>[id(item.id),item]));
              for(const item of wanted[kind]) {
                if(JSON.stringify(observed.get(id(item.id)))!==JSON.stringify(item)) differences.push([kind,item.id]);
                observed.delete(id(item.id));
              }
              for (const item of observed.values()) differences.push([kind,item.id]);
            }
            op("undo",{expected:op("inspect").context});
            const reverted = saved(api)===before;
            op("redo",{expected:op("inspect").context});
            const replayed = saved(api)===after;
            api.Open(after);
            history=reverted&&replayed&&saved(api)===after;
          }
          summary.push({name:scenario.name,split:scenario.split,profile:profile.name,guided,applied,exact,correctSelection,topology,history,differences,observed,dependencies,
            elapsed_ms:performance.now()-start,status:result.status,attempts:result.attempts});
        }
      }
      api.Open(initial);
      api.Select([1]);
      const scope = editingContext(api);
      const before = saved(api);
      const refuseScope = await caught(() => op("preview",{expected:scope.expected,scope:scope.scope,
        actions:[{action_type:"set_label",kind:"node",id:"1",label:"Outside target"}]}));
      const refuseEndpoint = await caught(() => op("preview",{expected:scope.expected,scope:scope.scope,
        actions:[{action_type:"add_connection",id:"escape",source:1,target:"read-right"}]}));
      if(saved(api)!==before) throw Error("A scope refusal changed the document");
      let referenceCalls = 0;
      const reference = await proposeEdits(api,scope,{request:"Rename numeric record",model,guided:true,propose:async () => ({
        actions:[{action_type:"set_label",kind:"node",id:++referenceCalls===1?"@n20":"@n1",label:"Referenced"}],
      })});
      if(reference.attempts[0].feedback.code!=="invalid_reference"||reference.actions[0].id!==1||saved(api)!==before)
        throw Error("Reference correction failed or changed the diagram");
      let repairCalls = 0;
      api.Select([1,"read-right"]);
      const branch = editingContext(api);
      const repaired = await proposeEdits(api,branch,{request:"Add branch fixed-branch",model,guided:true,propose:async ({feedback}) => {
        const action = {action_type:"add_connection",id:++repairCalls===1?"@e1":"fixed-branch",source:"@n1",target:"@n2"};
        if (repairCalls===2&&(feedback?.code!=="new_identity_required"||feedback.candidate[0].id!=="@e1"))
          throw Error("The replacement request did not preserve the refused candidate or the exact identity error");
        return {actions:[action]};
      }});
      if(repaired.status!=="previewed"||saved(api)!==before) throw Error("Branch repair committed before approval");
      let staleCalls = 0;
      const stale = await caught(() => proposeEdits(api,scope,{request:"Rename",model,guided:true,propose:async () => {
        staleCalls++;
        api.Update({target:1,kind:"node",label:"Manual edit"});
        return {error:"invalid"};
      }}));
      return {model:model||null,summary,refuseScope,refuseEndpoint,typedReferenceRecovery:reference.status==="previewed",stale,staleCalls};
    },{initial,cases:population,model,mode,goalMode});
    await writeFile(join(output,"operator-evaluation.json"),JSON.stringify(outcome,null,2),{flag:"wx"});
    assert.equal(outcome.refuseScope.code,"out_of_scope");
    assert.equal(outcome.refuseEndpoint.code,"out_of_scope");
    assert.equal(outcome.typedReferenceRecovery,true);
    assert.equal(outcome.staleCalls,1);
    assert.match(outcome.stale.message,/diagram changed/i);
    if(!model) for(const task of outcome.summary) {
      assert.equal(task.attempts.length,2);
      assert.equal(task.attempts[0].feedback.code,"unknown_action");
      assert.ok(task.exact && task.history && task.topology, task.name);
    }
    if(mode==="--goal-contract") for(const task of outcome.summary) {
      assert.equal(task.attempts.length,2);
      assert.equal(task.attempts[0].intent.status,"contradicted");
      assert.equal(task.attempts[0].feedback.code,"goal_parent_mismatch");
      assert.equal(task.attempts[1].intent.status,"satisfied");
      assert.equal(task.observed.status,"satisfied");
      assert.deepEqual(task.dependencies,[[],["step-1"]]);
      assert.ok(task.exact && task.history && task.topology,task.name);
    }
    console.log(JSON.stringify(outcome.summary.map(({attempts,...item}) => ({...item,calls:attempts.length,
      invalid:attempts.filter(attempt=>attempt.feedback).length,
      outputTokens:attempts.map(attempt=>attempt.response.metrics?.eval_count),
      owners:attempts.map(attempt=>[attempt.response.communication?.status,attempt.response.reasoning?.status])})),null,2));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error=>{console.error(error);process.exitCode=1});
