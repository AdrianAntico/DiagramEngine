const assert = require("node:assert/strict");
const {readFile,writeFile} = require("node:fs/promises");
const {createServer} = require("node:http");
const {once} = require("node:events");
const {dirname,join,resolve} = require("node:path");
const {chromium} = require(process.env.DIAGRAMENGINE_PLAYWRIGHT || "playwright");

const [runtime, fixture, modelPlan] = process.argv.slice(2);
if (!runtime || !fixture) throw Error("Use RUNTIME NATIVE_FIXTURE [LOCAL_MODEL_PLAN]");

(async () => {
  const initial = JSON.parse(await readFile(resolve(fixture), "utf8"));
  initial.metadata.operatorExactness = {zero: -0, next: 1.0000000000000002};
  const model = modelPlan ? JSON.parse(await readFile(resolve(modelPlan), "utf8")) : null;
  const renameOnly = process.env.DIAGRAMENGINE_OPERATOR_MODEL_SCENARIO === "rename";
  const browser = await chromium.launch({
    channel: "chrome", args: ["--disable-gpu"], headless: true, timeout: 10000,
  });
  try {
    const page = await browser.newPage({viewport: {width: 1180, height: 800}});
    const failures = [];
    page.on("pageerror", error => failures.push(error.message));
    const local = createServer((_request, response) => {
      response.writeHead(200, {"Content-Type":"text/html"});
      response.end('<div id="diagram"></div><div id="reopened"></div>');
    }).listen(0,"127.0.0.1");
    try {
      await once(local,"listening");
      await page.goto("http://127.0.0.1:"+local.address().port);
    } finally {
      local.closeAllConnections();
      local.close();
    }
    await page.addScriptTag({path: resolve(runtime)});
    await page.addStyleTag({path: join(dirname(resolve(runtime)),"style.css")});
    await page.evaluate(initial => {
      const root = document.querySelector("#diagram");
      DiagramEngineRuntime.mount(root, initial, {desktopWorkspace:true});
    }, initial);
    const numeric = page.locator('#diagram .react-flow__node[data-id="n-0031"]');
    await numeric.waitFor({state:"visible"});

    const tested = await page.evaluate(({model,renameOnly}) => {
      const {mount, parseJSON} = DiagramEngineRuntime;
      const diagram = document.querySelector("#diagram");
      const api = diagram.diagramEngine;
      const numeric = () => diagram.querySelector('.react-flow__node[data-id="n-0031"]');
      const originalElement = numeric();
      const earlier = [];
      diagram.addEventListener("diagramengine:change", event => earlier.push(event.detail.reason));
      const op = request => api.Operator(request);
      const context = () => op({operation: "inspect"}).context;
      const preview = (actions, expected = context()) => op({operation: "preview", expected, actions});
      const apply = proposal => op({
        operation: "apply", expected: proposal.context, preview_id: proposal.result.preview_id,
      });
      const refuses = operation => {
        try { operation(); return ""; } catch (error) { return error.message; }
      };
      const save = () => op({operation: "save"}).result.content;
      const base = save();
      const discover = op({operation: "discover"});
      const search = op({operation: "find", query: "Read observations"});
      const renameWitness = op({operation:"find", query:"observations", kind:"node"}).result.matches;
      api.Select([1, "1"], ["first"]);
      const selected = op({operation: "inspect_selection"}).result;
      const actions = [
        {action_type: "set_label", kind: "node", id: 1, label: "Read validated observations"},
        {action_type: "set_style", kind: "node", ids: ["1"], style: {fill: "#f1c232"}},
        {action_type: "add_node", id: "cache", label: "Cache", x: 980, y: 100, width: 130},
        {action_type: "add_node", id: "queue", label: "Queue", x: 1190, y: 160},
        {action_type: "add_connection", id: "downstream", source: "cache", target: "queue", routing: "orthogonal"},
        {action_type: "group", ids: ["cache", "queue"], id: "storage", label: "Storage"},
        {action_type: "move_section", ids: ["storage"], parent: null, x: 960, y: 350},
        {action_type: "arrange", ids: ["cache", "queue"], fixed: ["cache"]},
      ];
      const malformed = refuses(() => preview([actions[0], {...actions[0], id: "unknown"}]));
      const afterInvalid = save();
      const invalidField = refuses(() => preview([{...actions[0], style: {}}]));
      const ambiguous = refuses(() => preview([{action_type: "set_label", kind: "node", id: ["Read observations"], label: "No"}]));
      const invalidPort = refuses(() => preview([{
        action_type:"add_connection",id:"blocked-port",source:1,target:"1",source_port:"input",target_port:"input",
      }]));
      const proposed = preview(actions);
      const whilePreviewed = save();
      const applied = apply(proposed);
      const changed = save();
      const retainedElement = numeric() === originalElement && !!originalElement &&
        originalElement.getBoundingClientRect().width>0 &&
        originalElement.querySelector(".de-node-label")?.textContent==="Read validated observations";
      const consumed = refuses(() => apply({...proposed, context: context()}));
      const stale = refuses(() => preview(actions, proposed.context));
      const undo = op({operation: "undo", expected: context()});
      const undone = save();
      const redo = op({operation: "redo", expected: context()});
      const redone = save();
      const publication = op({operation: "export", format: "svg"}).result.content;
      const figure = new DOMParser().parseFromString(publication,"image/svg+xml");
      const publishedLabel = [...figure.querySelectorAll('g[data-node-id="1"] tspan')].map(span=>span.textContent).join(" ");
      const editEvents = [...earlier];
      const reopened = mount(document.querySelector("#reopened"), redone, {desktopWorkspace: true});
      const reopenedExact = reopened.Operator({operation: "save"}).result.content === redone;
      const crossMount = refuses(() => reopened.Operator({operation: "preview", expected: context(), actions:[actions[0]]}));
      const sameValues = preview([actions[0]]);
      api.Open(redone);
      const reopenedStale = refuses(() => apply(sameValues));
      api.Mode("reader");
      const readOnly = refuses(() => preview([actions[0]]));
      api.Mode("author");
      let locked = parseJSON(redone);
      locked.metadata.diagramStudioLayers = [
        {id:"base",name:"Base",visible:true,locked:false},
        {id:"protected",name:"Protected",visible:true,locked:true},
      ];
      locked.nodes.find(node => node.id === 1).metadata.diagramStudioLayer = "protected";
      api.Open(locked);
      const lockedBase = save();
      const lockedRefusal = refuses(() => preview([actions[0], {...actions[0],label:"Protected rename"}]));
      const lockedAttachment = refuses(() => preview([
        {action_type:"add_connection",id:"blocked",source:"cache",target:1},
      ]));
      const lockedExempt = save() === lockedBase;
      let modelResult = null;
      if (model) {
        api.Open(base);
        const start = performance.now();
        let plan;
        const refusal=Array.isArray(model.actions) ? refuses(()=>{plan=preview(model.actions);}) :
          "Model response omitted the required actions array";
        if (refusal) {
          modelResult={refused:refusal, unchanged:save()===base, operation_ms:performance.now()-start};
        } else {
          const {changes}=plan.result;
          const changedNode=id=>changes.find(change=>change.kind==="node"&&change.id===id)?.after;
          const cache=changedNode("cache"),link=changes.find(change=>change.kind==="edge"&&change.id==="review-to-cache")?.after;
          const matchesTask=renameOnly ? changes.length===1 && changedNode(1)?.label==="Validate observations" :
            changes.length===4 && changedNode(1)?.label==="Validate observations" &&
            changedNode("1")?.NodeStyleParams?.fill==="#d0e8fd" && cache?.label==="Cache" &&
            cache?.NodeParams?.x===1000 && cache?.NodeParams?.y===250 &&
            link?.source==="write-right" && link?.target==="cache";
          if (!matchesTask) {
            modelResult={refused:"Preview disagreed with the requested typed changes",plan,
              unchanged:save()===base,operation_ms:performance.now()-start};
          } else {
            const application = apply(plan), end = performance.now(), documentValue=save();
            reopened.Open(documentValue);
            modelResult = {plan,application,document:documentValue,operation_ms:end-start,
              exact_reopen:reopened.Operator({operation:"save"}).result.content===documentValue};
          }
        }
      }
      api.Destroy();
      reopened.Destroy();
      return {discover,search,renameWitness,selected,malformed,afterInvalid,invalidField,ambiguous,invalidPort,
        proposed,whilePreviewed,base,applied,changed,consumed,stale,undone,redone,undo,redo,
        publication,publishedLabel,reopenedExact,crossMount,reopenedStale,readOnly,lockedRefusal,lockedAttachment,lockedExempt,editEvents,modelResult,retainedElement};
    }, {model,renameOnly});
    assert.equal(tested.discover.schema_version, "1.0.0");
    assert.equal(tested.discover.result.operations.apply.execution_class, "edit");
    assert.deepEqual(tested.search.result.matches.map(entry => [entry.kind,entry.id]), [["node",1],["edge","first"]]);
    assert.deepEqual(tested.selected.matches.map(entry => [entry.kind,entry.id]), [["node",1],["node","1"],["edge","first"]]);
    assert.match(tested.malformed, /Action 2: Unknown target/);
    assert.match(tested.invalidField, /Unsupported operator field/);
    assert.match(tested.ambiguous, /typed ASCII/);
    assert.match(tested.invalidPort, /incompatible endpoint port/);
    assert.equal(tested.afterInvalid, tested.base);
    assert.equal(tested.whilePreviewed, tested.base);
    assert.equal(tested.applied.status, "model_applied");
    assert.equal(tested.redo.status, "model_applied");
    assert.equal(tested.undo.status, "model_applied");
    assert.equal(tested.undone, tested.base);
    assert.equal(tested.redone, tested.changed);
    assert.equal(tested.reopenedExact, true);
    assert.equal(tested.retainedElement,true);
    assert.deepEqual(tested.editEvents, ["operator plan","undo","redo"]);
    assert.match(tested.consumed, /Missing or stale operator preview/);
    for (const value of [tested.stale,tested.crossMount,tested.reopenedStale]) assert.match(value, /Stale operator revision/);
    assert.match(tested.readOnly, /requires author mode/);
    assert.match(tested.lockedRefusal, /unlock the affected layers/);
    assert.match(tested.lockedAttachment, /unlock both endpoint layers/);
    assert.equal(tested.lockedExempt, true);
    const base = JSON.parse(tested.base), candidate = JSON.parse(tested.changed);
    assert.deepEqual(candidate.metadata, base.metadata);
    assert.ok(Object.is(candidate.metadata.operatorExactness.zero, -0));
    const node = (diagram,id) => diagram.nodes.find(item=>item.id===id);
    assert.deepEqual(node(candidate,1), {...node(base,1),label:"Read validated observations"});
    const original = node(base,"1");
    assert.deepEqual(node(candidate,"1"), {...original,NodeStyleParams:{...original.NodeStyleParams,fill:"#f1c232"}});
    assert.deepEqual(candidate.nodes.filter(item=>["left","right","read-right","write-right"].includes(item.id)),
      base.nodes.filter(item=>["left","right","read-right","write-right"].includes(item.id)));
    assert.deepEqual(candidate.edges.slice(0,base.edges.length), base.edges);
    assert.deepEqual(candidate.edges.find(edge=>edge.id==="downstream").source, "cache");
    assert.equal(node(candidate,"cache").NodeParams.parent, "storage");
    assert.equal(node(candidate,"queue").NodeParams.parent, "storage");
    assert.equal(node(candidate,"storage").NodeParams.x, 960);
    assert.equal(tested.publishedLabel, "Read validated observations");
    assert.match(tested.publication, /STORAGE/);
    assert.deepEqual(failures, []);
    const discoveryPath=process.env.DIAGRAMENGINE_OPERATOR_DISCOVERY;
    if (discoveryPath) {
      await writeFile(discoveryPath,JSON.stringify({schema_version:tested.discover.schema_version,
        identity:tested.discover.result.types.identity, action_type:"set_label",
        action:tested.discover.result.actions.set_label,matches:tested.renameWitness},null,2));
    }
    let modelResult=null;
    if (tested.modelResult) {
      const result=tested.modelResult;
      await writeFile(join(dirname(resolve(modelPlan)),"browser-application.json"),JSON.stringify(result,null,2));
      if (result.refused) {
        assert.equal(result.unchanged,true);
        modelResult={actions:Array.isArray(model.actions)?model.actions.length:0,applied:0,refused:result.refused,
          unintended_changes:0,operation_ms:result.operation_ms};
      } else {
        const actual=JSON.parse(result.document),expected=structuredClone(base);
        node(expected,1).label="Validate observations";
        if (!renameOnly) node(expected,"1").NodeStyleParams.fill="#d0e8fd";
        assert.deepEqual(actual.nodes.slice(0,expected.nodes.length),expected.nodes);
        assert.deepEqual(actual.edges.slice(0,expected.edges.length),expected.edges);
        assert.deepEqual(actual.metadata,expected.metadata);
        assert.equal(actual.nodes.length,expected.nodes.length+(renameOnly?0:1));
        assert.equal(actual.edges.length,expected.edges.length+(renameOnly?0:1));
        if (!renameOnly) assert.equal(actual.edges.find(edge=>edge.id==="review-to-cache").EdgeParams.direction,"directed");
        assert.equal(result.application.status,"model_applied");
        assert.equal(result.exact_reopen,true);
        modelResult={actions:model.actions.length,changed:result.plan.result.changes.length,unintended_changes:0,
          operation_ms:result.operation_ms,exact_reopen:result.exact_reopen};
      }
    }
    console.log(JSON.stringify({
      browser:"Chrome headless", version:browser.version(), actions:8, changed:tested.proposed.result.changes.length,
      exactReopen:true, signedZero:true, retainedTypedNode:true, history:"one commit, undo, redo", scopedRefusals:11,
      model:modelResult,
    }));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
