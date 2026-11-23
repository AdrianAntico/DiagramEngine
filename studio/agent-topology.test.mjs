import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {mkdtemp,rmdir,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {recoveryRegions} from "../tests/fixtures/prepared-recovery-regions.mjs";
import {studioLiveAuthoring} from "../tests/fixtures/studio-live-authoring.mjs";

const packed=await build({stdin:{contents:`
  export {compileAgentTopology,compilePreparedTopology,parsePreparedTopology,preparedTopologyFormat,preparedTopologyLimits,
    knownStagedLinks,mergeStagedTopology,recoverClosedInventory,splitStagedRelationshipWork,stagedInventory,stagedLinkBatches,
    stagedLinks,stagedLinksPrompt,stagedSourceReview,stagedTopologySource,topologyPlanningPrompt} from "./studio/agent-topology.mjs";
  export {makeTemplate} from "./js/templates.js";
  export {parseData,stringifyData} from "./js/model.js";
`,resolveDir:fileURLToPath(new URL("../",import.meta.url))},
  platform:"node",format:"esm",bundle:true,write:false});
const work=await mkdtemp(join(tmpdir(),"diagramengine-topology-test-"));
const file=join(work,"agent-topology.mjs");
await writeFile(file,packed.outputFiles[0].text);
const {compileAgentTopology,compilePreparedTopology,parsePreparedTopology,preparedTopologyFormat,preparedTopologyLimits,
  knownStagedLinks,mergeStagedTopology,recoverClosedInventory,splitStagedRelationshipWork,stagedInventory,stagedLinkBatches,
  stagedLinks,stagedLinksPrompt,stagedSourceReview,stagedTopologySource,topologyPlanningPrompt,makeTemplate,parseData,stringifyData}
  =await import(pathToFileURL(file));
await unlink(file);
await rmdir(work);

const blank=()=>({...makeTemplate("approval","Source title"),nodes:[],edges:[],metadata:{
  authored:"keep this", exact:[-0,Number.MIN_VALUE,1.2345678901234567],
}});

test("live inventory errors recover type-identifiable rows and omissions from complete literal group lists",()=>{
  const {request,groups}=studioLiveAuthoring[0];
  const title="Partner orders";
  const source=stagedTopologySource(request,{title});
  const groupRows=[title,...groups.map(({name})=>[name,1])];
  const nodes=groups.flatMap(({contents},i)=>contents.map(name=>[name,i+2]));
  const membership=new Map(groups.flatMap(({contents,name})=>contents.map(child=>[child,name])));
  const all=nodes.map(([name,group])=>[name,group,"document"]);
  const incomplete=nodes.filter(([name])=>name!=="Incident desk");
  for (const [nodeRows,corrections] of [[all,0],[incomplete,1]]) {
    const inventory=stagedInventory(source,{groups:groupRows,nodes:nodeRows});
    assert.equal(inventory.dropTitle,true);
    assert.equal(inventory.listedComponentRepairs,corrections);
    assert.deepEqual(inventory.groups.map(({name,parent})=>[name,parent]),groups.map(({name})=>[name,null]));
    assert.deepEqual(new Map(inventory.nodes.map(({name,group})=>[name,inventory.groups[group-1].name])),membership);
    assert.equal(inventory.nodes.find(({name})=>name==="Incident desk").shape,corrections ? "roundrect" : "document");
  }
  const undeclared=stagedTopologySource(request.replace("Incident desk, Metrics", "an incident tool or team, Metrics"),{title});
  assert.throws(()=>stagedInventory(undeclared,{groups:groupRows,nodes:incomplete}),/exactly 21 components/);
  assert.throws(()=>stagedInventory(source,{groups:groupRows,nodes:[...incomplete,["Duplicate server",5]]}),/was not found/);
});

test("closed source recovery requires exact counts and flat, unambiguous membership",()=>{
  const request=[
    'Draw a diagram titled "Color routing". Include exactly 4 shapes and exactly 2 groups.',
    "Review contains Shape monitor and Archive.",
    "Intake contains Color sample and Source register.",
    "Use a top-to-bottom layout.",
  ].join("\n");
  const source=text=>stagedTopologySource(text,{title:"Color routing"});
  const result=recoverClosedInventory(source(request));
  assert.deepEqual(result.proposal,{groups:["Review","Intake"],direction:"TB",
    nodes:[["Shape monitor","roundrect",1],["Archive","roundrect",1],["Color sample","roundrect",2],["Source register","roundrect",2]]});
  for (const invalid of [
    request.replace("exactly 4 shapes","4 shapes"),
    request.replace("Shape monitor and Archive","Shape monitor and Intake"),
    request.replace("Color sample and Source register","Color sample and Archive"),
    request.replace("Shape monitor and Archive","Shape monitor and a blue Archive"),
    request.replace("Review contains","The Review contains"),
    request.replace("Review contains","Do not assume Review contains"),
    request+"\nRender Archive as a cylinder.",
    request+"\nUse squares for Archive.",
    request+"\nUse red for Archive.",
    request+"\nMake the Archive heading bold.",
    request+"\nUse a left-to-right layout.",
    request+"\nUse a night theme.",
  ]) assert.equal(recoverClosedInventory(source(invalid)),null);
});

test("a counted container outline uses exact native membership without treating other colon lists as groups",()=>{
  const request=[
    'Draw a diagram titled "Equipment reporting".',
    "The two named work areas below are containers.",
    "Signals: Edge meter, Hourly table, Queue index.",
    "Records: Filing desk, Review inbox, Archive tray.",
    "Edge meter forwards its value to Hourly table.",
  ].join("\n");
  const source=text=>stagedTopologySource(text,{title:"Equipment reporting"});
  const inventory=recoverClosedInventory(source(request),{outlineOnly:true});
  assert.equal(inventory.outline,true);
  assert.deepEqual(inventory.proposal,{groups:["Signals","Records"],nodes:[
    ["Edge meter","roundrect",1],["Hourly table","roundrect",1],["Queue index","roundrect",1],
    ["Filing desk","roundrect",2],["Review inbox","roundrect",2],["Archive tray","roundrect",2],
  ]});
  const batches=stagedLinkBatches(source(request),inventory);
  assert.deepEqual(batches.flat().map(({id})=>id),[5]);
  assert.deepEqual([...inventory.memberLists.values()],[[1,2,3],[4,5,6]]);
  const sentences=request.replace("Signals:", "Signals comprises").replace("Records:", "Records houses");
  const fromSentences=recoverClosedInventory(source(sentences),{outlineOnly:true});
  assert.deepEqual(fromSentences.proposal,inventory.proposal);
  assert.deepEqual(stagedLinkBatches(source(sentences),fromSentences).flat().map(({id})=>id),[5]);
  const described=sentences.replace("named work areas","named sections")
    .replace("Signals comprises","The Signals section comprises").replace("Records houses","The Records section houses");
  assert.deepEqual(recoverClosedInventory(source(described),{outlineOnly:true}).proposal,inventory.proposal);
  const titled=described.replace("Records section houses","Records Section houses");
  assert.deepEqual(recoverClosedInventory(source(titled),{outlineOnly:true}).proposal.groups,["Signals","Records Section"]);
  for (const text of [
    request.replace("The two named work areas below are containers.\n",""),
    request.replace("two named","three named"),
    request.replace("two named","up to two named"),
    request.replace("Signals:","Signals hold"),
    request.replace("Archive tray","Queue index"),
    request.replace("Archive tray","Signals"),
    request.replace("Review inbox","Review inbox or New tray"),
    request+"\nChange Edge meter to a diamond.",
    request+"\nAdd one separate component.",
    request.replace("Records:","Keep the condition from the original brief.\nRecords:"),
    sentences.replace("Records houses","Records sometimes houses"),
    sentences.replace("Records houses","Records may house"),
  ]) assert.equal(recoverClosedInventory(source(text),{outlineOnly:true}),null);
});

test("a counted container directive preserves declared ownership and refuses approximate or mismatched outlines",()=>{
  const outline="Metrology contains Bench meter, Probe set, and Monitor.\nCalibration contains Standards, Records, and Certificates.";
  const scope=heading=>recoverClosedInventory(stagedTopologySource(heading+"\n"+outline),{outlineOnly:true});
  for (const heading of ["Use two labeled groups.","Please draw exactly 2 separate swimlanes."]) {
    const inventory=scope(heading);
    assert.deepEqual(inventory.proposal.groups,["Metrology","Calibration"]);
    assert.deepEqual(inventory.nodes.map(node=>node.group),[1,1,1,2,2,2]);
  }
  for (const heading of ["Use three labeled groups.","Use up to two groups.","Use two labeled groups if necessary."])
    assert.equal(scope(heading),null);
});

test("unstated participants in handoffs need confirmation before they can contribute a link",()=>{
  const names=["Bench","Left probe","Right probe","Operator","IT"];
  const units=(text,nodes=names)=>{
    const source=stagedTopologySource("Named objects: "+nodes.join(", ")+".\n\n"+text);
    const inventory=stagedInventory(source,{nodes});
    return stagedLinkBatches(source,inventory).flat();
  };
  const pair="Bench supplies the left probe and the right probe. Operator needs both of those probes.";
  const [work]=units(pair).filter(unit=>unit.unresolvedReference);
  assert.deepEqual(work.suggestion,{requirement:2,labels:["Left probe","Right probe"],
    replacement:"Operator needs Left probe and Right probe."});
  assert.deepEqual(work.arrows,[]);
  const handoff="Work starts with Bench. It sends a memo to Operator.";
  const selected=units(handoff,names.slice(0,-1)).at(-1);
  assert.equal(selected.suggestion.replacement,"Bench sends a memo to Operator.");
  assert.deepEqual(units(handoff.replace("Bench. It","Bench.\n\nIt"),names.slice(0,-1)).at(-1).suggestion,undefined);
  assert.ok(units("IT sends a memo to Operator.").every(unit=>!unit.unresolvedReference));
});

test("a dense unresolved relationship batch splits on clause boundaries",()=>{
  const origins=Array.from({length:16},(_,index)=>"Station "+(index+1));
  const makeRequest=labels=>labels.map(name=>name+" routes reports to Review desk via Transfer log.").join("\n");
  const checkWork=labels=>{
    const source=stagedTopologySource(makeRequest(labels));
    const inventory=stagedInventory(source,{nodes:[...labels,"Review desk","Transfer log"]});
    const batches=stagedLinkBatches(source,inventory);
    assert.equal(batches.length,1);
    const {fixed,open}=splitStagedRelationshipWork(source,inventory,batches);
    assert.equal(fixed,null);
    assert.deepEqual(open.flat(),batches.flat());
    return open.map(batch=>batch.length);
  };
  assert.deepEqual(checkWork(origins.slice(0,10)),[10]);
  assert.deepEqual(checkWork(origins),[8,8]);
});

test("qualified clauses cannot warrant extra arrows in the exact source relationship path",()=>{
  const request=[
    "Intake sends to Review and has no connection to Archive.",
    "Intake sends a copy to Archive and another to Review.",
    "Intake sends to Review via Archive.",
    "Review receives the approved document from Intake.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Intake","Archive","Review"]});
  const units=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(units.map(({arrows})=>arrows),[[],[[1,2,"directed"],[1,3,"directed"]],[],[[1,3,"directed"]]]);
  assert.throws(()=>stagedLinks(inventory,units,{connections:[[1,2,2],[1,3,2],[2,3,2],[1,3,4]]}),
    /adds a relationship absent/);
});

test("relative subjects cannot be misread as recipients of the original sender",()=>{
  const source=stagedTopologySource([
    "Intake sends a copy to Review, which records it at Archive.",
    "Intake forwards a file to Review, which sends its summary to Archive.",
    "Intake sends the report to Review, and the courier hands it to Archive.",
    "Intake sends its findings to Review, which can send a question to Archive.",
    "Intake sends a note to Review and its receipt to Archive.",
  ].join("\n"));
  const inventory=stagedInventory(source,{nodes:["Intake","Review","Archive"]});
  const units=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(units.map(({arrows})=>arrows),[
    [[1,2,"directed"]],
    [[1,2,"directed"],[2,3,"directed"]],
    [],
    [[1,2,"directed"]],
    [[1,2,"directed"],[1,3,"directed"]],
  ]);
  assert.deepEqual(units.map(({closed})=>closed),[false,true,false,false,true]);
});

test("coordinated and relative clauses restrict semantic interpretation to independently cited endpoints",()=>{
  const source=stagedTopologySource([
    "Hydrometer feeds Reading, and Balance depends on Reference.",
    "Reading sends an alert to Operator, which returns it to Technician.",
    "Balance depends on Reading, and Technician depends on Reference.",
    "Hydrometer feeds Reading and Balance, which returns it to Technician.",
  ].join("\n"));
  const inventory=stagedInventory(source,{nodes:["Hydrometer","Reading","Balance","Reference","Operator","Technician"]});
  const [mixed,relative,independent,ambiguous]=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(mixed.frames.map(frame=>mixed.sentence.slice(...frame.span)),["Hydrometer feeds Reading","Balance depends on Reference."]);
  assert.deepEqual(mixed.arrows,[[1,2,"directed"]]);
  assert.deepEqual(relative.arrows,[[2,5,"directed"],[5,6,"directed"]]);
  assert.equal(relative.closed,true);
  assert.equal(ambiguous.frames,undefined);
  assert.ok(!ambiguous.arrows.some(([a,b])=>a===3 && b===6));
  const validate=(unit,connections)=>stagedLinks(inventory,[unit],{connections},{retained:true,named:true});
  assert.throws(()=>validate(mixed,[["Reference","Hydrometer",1]]),/crosses separately named clauses/);
  assert.deepEqual(validate(mixed,[["Reference","Balance",1]]).rows,[[4,3]]);
  assert.throws(()=>validate(independent,[["Reading","Balance",3]]),/named relationship.*Technician depends on Reference/);
  assert.deepEqual(validate(independent,[["Reading","Balance",3],["Reference","Technician",3]]).rows,[[2,3],[4,6]]);
});

test("counted role membership requires both exact names and paragraph evidence",()=>{
  const names=["Heater","East coil","West coil","Upper coil","Relay","Gauge","Service line"];
  const statements=["Heater feeds East coil and West coil.","Gauge feeds Upper coil."];
  const claim="All three coils and Relay feed Service line.";
  const build=(prose,nodes=names)=>{
    const source=stagedTopologySource(prose);
    const inventory=stagedInventory(source,{nodes});
    return stagedLinkBatches(source,inventory).flat().at(-1);
  };
  const unit=build([...statements,claim].join(" "));
  assert.deepEqual(unit.arrows,[[2,7],[3,7],[4,7],[5,7]].map(pair=>[...pair,"directed"]));
  assert.equal(unit.closed,true);
  assert.deepEqual(unit.roleEvidence.antecedents.map(row=>[row.requirement,
    statements[row.requirement-1].slice(...row.span)]),[[1,"East coil"],[1,"West coil"],[2,"Upper coil"]]);
  for (const wording of [[...statements,claim.replace("three","four")].join(" "),
    statements.join(" ")+"\n\n"+claim,statements[0]+" Gauge might feed Upper coil. "+claim]) {
    const unresolved=build(wording);
    assert.ok(unresolved.unresolvedReference);
    assert.deepEqual(unresolved.arrows,[]);
  }
  const names2=["Header","Ballast","Gauge","Ray trace","Verifier"];
  const explicit="Header feeds Ballast, Gauge and Ray trace.";
  const uncertain="All three measurements feed Verifier.";
  const review=build(explicit+" "+uncertain,names2);
  assert.equal(review.unresolvedReference,true);
  assert.deepEqual(review.suggestion,{requirement:1,labels:["Ballast","Gauge","Ray trace"],
    replacement:"Ballast, Gauge and Ray trace feed Verifier."});
  assert.deepEqual(review.arrows,[]);
  assert.equal(build(explicit+"\n\n"+uncertain,names2).suggestion,undefined);
  assert.equal(build(explicit+" "+uncertain.replace("three","four"),names2).suggestion,undefined);
  assert.deepEqual(build(explicit+" "+review.suggestion.replacement,names2).arrows,
    [[2,5],[3,5],[4,5]].map(pair=>[...pair,"directed"]));
});

test("an explicit document-wide direction constrains every model row and tolerates an empty JSON caption",()=>{
  const source=stagedTopologySource("All relationships must be directed. Pump depends on Relay.");
  const inventory=stagedInventory(source,{nodes:["Pump","Relay"]});
  const batch=stagedLinkBatches(source,inventory).flat(), parse=connections=>stagedLinks(inventory,batch,{connections},{named:true});
  assert.equal(inventory.directionRequirement,1);
  assert.match(stagedLinksPrompt(inventory,batch),/exactly three values/);
  assert.deepEqual(parse([["Relay","Pump",2,null,"directed"]]).rows,[[2,1,"","directed"]]);
  for (const row of [["Relay","Pump",2,"undirected"],["Relay","Pump",2,null,"bidirectional"]])
    assert.throws(()=>parse([row]),/specifies one-way/);
  assert.throws(()=>mergeStagedTopology(source,inventory,[{rows:[[2,1,"","undirected"]],evidence:new Set([2])}]),
    /specifies one-way/);
  const variant=stagedTopologySource("Use only directed links except the test connection. Pump and Relay have a bidirectional link.");
  assert.equal(variant.directionRequirement,undefined);
  const mixed=stagedTopologySource("The dispatch notes list every directed handoff. Draw a bidirectional link between Pump and Relay.");
  assert.equal(mixed.directionRequirement,undefined);
});

test("prose can change a title's case while exact and ambiguous case-sensitive identities remain distinct",()=>{
  const source=stagedTopologySource("Oscilloscope feeds North Trace. The north trace feeds Data Port. Data Port feeds Sensor and SENSOR. The sensor feeds North Trace.");
  const inventory=stagedInventory(source,{nodes:["Oscilloscope","North Trace","Data Port","Sensor","SENSOR"]});
  const units=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(units.map(unit=>unit.arrows),[[[1,2,"directed"]],[[2,3,"directed"]],[[3,4,"directed"],[3,5,"directed"]],[]]);
  assert.ok(units.at(-1).unresolvedReference);
  assert.match(units.at(-1).explanation,/exact capitalization/);
  const groups=stagedTopologySource("The two named departments are groups. Thermal owns Warm Probe, Cold Probe and Field Meter. Delivery owns Data Hub, Index Gate and Log Book. The cold probe feeds the index gate. The field meter feeds the log book.");
  const explicit=recoverClosedInventory(groups);
  assert.deepEqual(explicit.nodes.map(({name,group})=>[name,group]),[["Warm Probe",1],["Cold Probe",1],["Field Meter",1],
    ["Data Hub",2],["Index Gate",2],["Log Book",2]]);
});

test("non-default connector semantics need source evidence outside component titles",()=>{
  const evaluate=(wording,connection)=>{
    const source=stagedTopologySource(wording);
    const inventory=stagedInventory(source,{nodes:["Undirected","Station"]});
    const unit=stagedLinkBatches(source,inventory).flat().at(-1);
    return stagedLinks(inventory,[unit],{connections:[["Undirected","Station",unit.id,null,connection]]},{named:true});
  };
  for (const mode of ["undirected","bidirectional"])
    assert.throws(()=>evaluate("Station depends on Undirected.",mode),/does not establish/);
  assert.equal(evaluate("Undirected and Station have a connection without arrowheads.","undirected").rows[0].at(-1),"undirected");
  assert.equal(evaluate("Use only two-way links. Undirected shares status with Station.","bidirectional").rows[0].at(-1),"bidirectional");
});

test("literal inverse handoffs recover named dependencies from exact held-out prose",()=>{
  const request=[
    "Risk review needs the synopsis from Case screening, the numbers from Usage estimates, and the comments from Maintainer input.",
    "Maintenance crew draws its work instructions from Restore plan, its staffing from Crew roster, and permission to proceed from Change record.",
    "Crew roster, Change record, and Restore plan all get their initial assignment from Work coordinator.",
    "Impact register takes a copy of Risk review and separate data from Service corridor.",
  ].join("\n");
  const names=[
    "Risk review","Case screening","Usage estimates","Maintainer input","Maintenance crew","Restore plan",
    "Crew roster","Change record","Work coordinator","Impact register","Service corridor",
  ];
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:names});
  const batches=stagedLinkBatches(source,inventory), units=batches.flat();
  const expected=[
    [[2,1],[3,1],[4,1]],
    [[6,5],[7,5],[8,5]],
    [[9,7],[9,8],[9,6]],
    [[11,10]],
  ];
  assert.deepEqual(units.map(({closed})=>closed),[true,true,true,false]);
  assert.deepEqual(units.map(({arrows})=>arrows),expected.map(pairs=>pairs.map(pair=>[...pair,"directed"])));
  const rows=units.flatMap(({id,arrows})=>arrows.map(([from,to])=>[from,to,id]));
  assert.equal(stagedLinks(inventory,units,{connections:rows}).rows.length,10);
  assert.equal(knownStagedLinks(source,inventory,batches),null);
  for (const [row, error] of [
    [[2,3,1],/adds a relationship absent/],
    [[1,2,1],/reverses or changes/],
    [[2,1,1,"synopsis"],/adds a caption absent/],
  ]) assert.throws(()=>stagedLinks(inventory,units,{connections:[row,...rows]}),error);
});

test("inverse lists keep explicit sources and decline competing subjects and qualifiers",()=>{
  const request=[
    "Console receives a signal from Gate and from Owner.",
    "Console receives data from both Gate and Owner.",
    "Console receives a signal from Gate or Owner.",
    "Console reads a signal from Gate and may request a signal from Owner.",
    "Console reads a signal from Gate and the scheduler writes a report from Owner.",
    "Console reads a signal from Gate and the dispatcher approves a request from Owner.",
    "Console reads a signal from Gate, except permission from Owner.",
    "Console reads a signal from Gate through Owner.",
    "Console receives a file from Gate while the clerk reads status from Owner.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Console","Gate","Owner"]});
  const units=stagedLinkBatches(source,inventory).flat();
  const arrows=[[2,1,"directed"],[3,1,"directed"]];
  assert.deepEqual(units.map(unit=>unit.arrows),[arrows,arrows,[],[],[],[],[],[],[]]);
});

test("named producer and consumer roles preserve direction and declared cardinality",()=>{
  const request=[
    "Telemetry spool has the following direct recipients: Trace monitor, Trend index and Signal pager.",
    "Trace monitor and Trend index are the two final recipients of Telemetry spool.",
    "Trace monitor and Trend index are the 2 inputs Signal pager reads.",
    "Acquisition records originate from Sensor rack and are received by Telemetry spool.",
    "The Trace monitor alone assigns Signal pager.",
    "Trend index reports its counts to Authorization desk.",
    "Signal pager reads Trend index.",
    "Trace monitor and Trend index are the three final recipients of Telemetry spool.",
    "Telemetry spool has a single recipient: Signal pager and Trend index.",
    "Acquisition records may originate from Sensor rack and are received by Telemetry spool.",
    "Telemetry packets originate from Sensor rack and are compared with Telemetry spool.",
    "Signal pager does not report counts to Authorization desk.",
    "Trend index and Authorization desk are the two inputs Signal pager may read.",
    "A report in Trend index belongs in Authorization desk.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Telemetry spool","Trace monitor","Trend index","Signal pager","Sensor rack","Authorization desk"]});
  const arrows=stagedLinkBatches(source,inventory).flat().map(unit=>unit.arrows);
  assert.deepEqual(arrows,[
    [[1,2],[1,3],[1,4]],[[1,2],[1,3]],[[2,4],[3,4]],[[5,1]],[[2,4]],[[3,6]],[[3,4]],
    [],[],[],[],[],[],[],
  ].map(pairs=>pairs.map(pair=>[...pair,"directed"])));
});

test("explicit adjacent ordinal references bind named roles without choosing a generic pronoun",()=>{
  const request=[
    "Gateway sends measurements to Sample desk.",
    "The latter forwards its receipt to Day log.",
    "Day log receives the readings from Gateway.",
    "The former writes to Quarantine queue.",
    "Gateway sends measurements to Sample desk.",
    "Day log is available after lunch.",
    "The latter sends a flag to Quarantine queue.",
    "Gateway sends results to Sample desk and Day log.",
    "The former sends its report to Quarantine queue.",
    "Quarantine queue receives from Day log.",
    "The latter may write to Sample desk.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Gateway","Sample desk","Day log","Quarantine queue"]});
  const units=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(units.map(({arrows})=>arrows),[
    [[1,2]],[[2,3]],[[1,3]],[[3,4]],[[1,2]],[],[[1,2],[1,3]],[],[[3,4]],[],
  ].map(pairs=>pairs.map(pair=>[...pair,"directed"])));
  assert.deepEqual([...units[1].endpoints].sort(),[2,3]);
  assert.deepEqual(stagedSourceReview(inventory,[units]).unresolved.map(({id})=>id),[7,9,11]);
});

test("adjacent counted lists ground direct and inverse demonstrative references",()=>{
  const clauses=[
    "The three named records are Access ticket, Proof log, and Revision sheet.",
    "Each of these records sends a receipt to Central vault.",
    "Status dock names Access ticket and Proof log as two distinct outputs.",
    "Both of those outputs write to Revision sheet.",
    "Access ticket and Proof log are the two viewers.",
    "All two of those viewers read input from Central vault.",
  ];
  const source=stagedTopologySource(clauses.join(" "));
  const inventory=stagedInventory(source,{nodes:["Access ticket","Proof log","Revision sheet","Central vault","Status dock"]});
  const units=stagedLinkBatches(source,inventory).flat();
  const references=units.filter(({closed,id})=>closed && id%2===0);
  assert.deepEqual(references.map(({id,arrows})=>[id,arrows]),[
    [2,[[1,4,"directed"],[2,4,"directed"],[3,4,"directed"]]],
    [4,[[1,3,"directed"],[2,3,"directed"]]],
    [6,[[4,1,"directed"],[4,2,"directed"]]],
  ]);
  assert.deepEqual(references.map(unit=>[...unit.endpoints].sort()),[[1,2,3,4],[1,2,3],[1,2,4]]);
  assert.throws(()=>stagedLinks(inventory,[references[0]],{connections:[["Central vault","Access ticket",2]]},{named:true}),
    /reverses or changes/);
});

test("unresolved demonstrative relationships require clarification and cannot ground self-loops",()=>{
  const list="The two records are Access ticket and Proof log.";
  const direct="Both of those records send a copy to Central vault.";
  for (const clauses of [
    ["Access ticket and Proof log appear in the diagram.",direct],
    ["The two records are Access ticket or Proof log.",direct],
    ["The two records are Access ticket, Proof log, and Central vault.",direct],
    ["Status dock does not designate Access ticket and Proof log as two records.",direct],
    ["Status dock excludes Access ticket and Proof log as two records.",direct],
    ["The two records are Access ticket and Secured area.",direct],
    ["Access ticket and Proof log and Central vault as two named records.",direct],
    [list,"Status dock is on level two.",direct],
    [list,"\n\n",direct],
    [list,"Each of those outputs sends a copy to Central vault."],
    [list,"All three of those records send a copy to Central vault."],
    [list,"Both of those records do not send a copy to Central vault."],
    [list,"Both of those records send a copy to Secured area."],
    [list,"Both of those records send a copy to Access ticket."],
    [list,"Both of those records may send a copy to Central vault."],
    [list,"Both of those records send a copy to an unnamed location."],
  ]) {
    const source=stagedTopologySource([
      "Secured area contains Access ticket, Proof log, Central vault and Status dock.",...clauses,
    ].join(" "));
    const inventory=stagedInventory(source,{groups:["Secured area"],nodes:
      ["Access ticket","Proof log","Central vault","Status dock"].map(name=>[name,1])});
    const batches=stagedLinkBatches(source,inventory);
    const witness=source.units.at(-1)[0];
    const unit=batches.flat().find(({id})=>id===witness);
    assert.ok(unit?.unresolvedReference,clauses.join(" "));
    assert.deepEqual(unit.arrows,[]);
    assert.ok(stagedSourceReview(inventory,batches).unresolved.some(({id})=>id===witness));
    assert.throws(()=>stagedLinks(inventory,[unit],{connections:[["Central vault","Central vault",witness]]},{named:true}),
      /Clarify the referenced components/);
    assert.throws(()=>mergeStagedTopology(source,inventory,[],batches),/Clarify the referenced components/);
  }

  const source=stagedTopologySource(list+" Both of those records remain available for a month.");
  const inventory=stagedInventory(source,{nodes:["Access ticket","Proof log"]});
  assert.ok(!stagedLinkBatches(source,inventory).flat().some(({id})=>id===2));
});

test("plain adjacent recipient roles preserve groundable fan-in, inverse direction and relative handoffs",()=>{
  const clauses=[
    "For delayed packets, Harbor broker distributes a copy to Wave relay, Wind relay, and Survey relay.",
    "Each relay contributes a status line to Incident digest, which delivers an alert to Dispatch board.",
    "Harbor broker routes one header to Wave relay, Wind relay, or Survey relay as specified in the approved schedule.",
    "Each of the three relays logs its acknowledgment in Dispatch board.",
    "Harbor broker sends results to the two policies: Release policy and Hold policy.",
    "Each of the two policies reads its threshold from Incident digest.",
  ];
  const source=stagedTopologySource(clauses.join(" "));
  const inventory=stagedInventory(source,{nodes:["Harbor broker","Wave relay","Wind relay","Survey relay",
    "Incident digest","Dispatch board","Release policy","Hold policy"]});
  const units=stagedLinkBatches(source,inventory).flat();
  const unit=id=>units.find(record=>record.id===id);
  assert.deepEqual(unit(2).arrows,[[2,5],[3,5],[4,5],[5,6]].map(pair=>[...pair,"directed"]));
  assert.deepEqual(unit(3).arrows,[]);
  assert.equal(unit(3).closed,false);
  assert.deepEqual(unit(4).arrows,[[2,6],[3,6],[4,6]].map(pair=>[...pair,"directed"]));
  assert.deepEqual(unit(6).arrows,[[5,7,"directed"],[5,8,"directed"]]);
  assert.ok([2,4,6].every(id=>unit(id).closed));
  assert.deepEqual([...unit(4).endpoints].sort(),[2,3,4,6]);
  assert.throws(()=>stagedLinks(inventory,[unit(4)],{connections:[["Dispatch board","Wave relay",4]]},{named:true}),
    /reverses or changes/);
  assert.throws(()=>stagedLinks(inventory,[unit(4)],{connections:[["Harbor broker","Dispatch board",4]]},{named:true}),
    /endpoint missing/);
});

test("plain role references decline ambiguous lists, intervening facts and qualified directions",()=>{
  const list="Harbor broker sends a copy to Wave relay and Wind relay.";
  const direct="Each relay writes a report to Incident digest.";
  for (const clauses of [
    ["Harbor broker reads from Wave relay and Wind relay.",direct],
    ["Harbor broker does not send anything to Wave relay and Wind relay.",direct],
    ["Harbor broker sends copies to Wave relay and Wind relay or Survey relay.",direct],
    ["Harbor broker sends copies to Wave relay or Wind relay, Survey relay.",direct],
    ["Harbor broker sends data to Wave relay and Wind relay, among others.",direct],
    ["Harbor broker sends data to Wave relay and Wind relay as described by another policy.",direct],
    ["For delayed packets except sealed samples, Harbor broker sends data to Wave relay and Wind relay.",direct],
    ["Harbor broker sends copies to Wave relay and Protected relay.",direct],
    ["Harbor broker sends the note to Wave relay and Wave relay.",direct],
    ["Harbor broker sends details to three relays: Wave relay and Wind relay.",direct],
    ["Harbor broker sends outputs to Wave relay, Wind relay and Incident digest.",direct],
    [list,"Harbor broker is available all week.",direct],
    [list,"\n\n",direct],
    [list,"Each of the three relays sends a copy to Incident digest."],
    [list,"Each monitor sends a copy to Incident digest."],
    [list,"Each relay does not send its status to Incident digest."],
    [list,"Each relay reads possibly from Incident digest."],
    [list,"Each relay writes its form to Incident digest, which might send it to Survey relay."],
    [list,"Each relay files a receipt in an unidentified area."],
  ]) {
    const source=stagedTopologySource([
      "Protected relay contains Harbor broker, Wave relay, Wind relay, Survey relay and Incident digest.",...clauses,
    ].join(" "));
    const inventory=stagedInventory(source,{groups:["Protected relay"],nodes:
      ["Harbor broker","Wave relay","Wind relay","Survey relay","Incident digest"].map(name=>[name,1])});
    const batches=stagedLinkBatches(source,inventory), witness=source.units.at(-1)[0];
    const unit=batches.flat().find(({id})=>id===witness);
    assert.ok(unit?.unresolvedReference,clauses.join(" "));
    assert.deepEqual(unit.arrows,[]);
    assert.ok(stagedSourceReview(inventory,batches).unresolved.some(({id})=>id===witness));
    assert.throws(()=>stagedLinks(inventory,[unit],{connections:[["Wave relay","Incident digest",witness]]},{named:true}),
      /Clarify the referenced components/);
  }
});

test("object-position both carries exact pair witnesses and requires both independently directed rows",()=>{
  const source=stagedTopologySource([
    "Dispatch board schedules Reserve pump and Delivery pump.",
    "Asset register identifies a replacement for both pumps.",
    "Dispatch board authorizes Alarm panel and Manual override.",
    "Shift record annotates both with the day shift supervisor.",
  ].join(" "));
  const names=["Dispatch board","Reserve pump","Delivery pump","Asset register","Alarm panel","Manual override","Shift record"];
  const inventory=stagedInventory(source,{nodes:names});
  const batches=stagedLinkBatches(source,inventory), units=batches.flat();
  const pair=units.find(({id})=>id===2), explicit=units.find(({id})=>id===4);
  assert.deepEqual(pair.paired,{anchor:4,members:[2,3]});
  assert.deepEqual([...pair.endpoints],[4,2,3]);
  assert.equal(pair.closed,false);
  assert.deepEqual(pair.arrows,[]);
  assert.deepEqual(explicit.arrows,[[7,5,"directed"],[7,6,"directed"]]);
  assert.equal(explicit.closed,true);
  const prompt=JSON.parse(stagedLinksPrompt(inventory,[pair]).split("\n").at(-1));
  assert.deepEqual(prompt.pairedReferences,[[2,"Asset register",["Reserve pump","Delivery pump"]]]);
  const plan=[["Asset register","Reserve pump",2],["Asset register","Delivery pump",2]];
  assert.deepEqual(stagedLinks(inventory,[pair],{connections:plan},{named:true}).rows,[[4,2],[4,3]]);
  for (const [connections,error] of [
    [[plan[0]],/Include both named members/],
    [[plan[0],["Delivery pump","Asset register",2]],/consistently directed/],
    [[["Reserve pump","Delivery pump",2],plan[1]],/consistently directed/],
    [[["Asset register","Reserve pump",2,"","undirected"],plan[1]],/consistently directed/],
    [[["Asset register","Alarm panel",2],plan[1]],/endpoint missing/],
  ]) assert.throws(()=>stagedLinks(inventory,[pair],{connections},{named:true}),error);
  assert.ok(stagedSourceReview(inventory,batches).unresolved.some(({id})=>id===2));
  assert.throws(()=>mergeStagedTopology(source,inventory,[],[[pair]]),/requirement 2/);
});

test("counted passive destinations resolve a unique same-paragraph pair",()=>{
  const list=[
    "Gate scan is recorded in Access ledger.",
    "Batch log and Audit photo are recorded in Archive ledger.",
    "Both ledgers are listed in Review index.",
  ];
  const source=stagedTopologySource(list.join(" "));
  const inventory=stagedInventory(source,{nodes:["Gate scan","Access ledger","Batch log","Audit photo","Archive ledger","Review index"]});
  const batches=stagedLinkBatches(source,inventory);
  const {fixed}=splitStagedRelationshipWork(source,inventory,batches);
  assert.deepEqual(fixed.rows,[[2,6,"","directed"],[5,6,"","directed"]]);
  assert.equal(batches.flat().find(({id})=>id===3).closed,true);
});

test("an explicitly named relative subject can introduce a pair",()=>{
  const members=["Shift register","Review dispatch","Weekend route","Night route","Crew packet"];
  const resolve=clause=>{
    const source=stagedTopologySource(clause+" Both routes feed Crew packet.");
    const inventory=stagedInventory(source,{nodes:members});
    return stagedLinkBatches(source,inventory).flat().find(({id})=>id===2);
  };
  const matched=resolve("Shift register feeds Review dispatch, which schedules Weekend route and Night route.");
  assert.deepEqual(matched.arrows,[[3,5,"directed"],[4,5,"directed"]]);
  for (const ambiguous of [
    "Shift register might feed Review dispatch, which schedules Weekend route and Night route.",
    "Shift register feeds Review dispatch, which can schedule Weekend route and Night route.",
    "Shift register feeds Review dispatch, which schedules Weekend route or Night route.",
  ]) {
    const unit=resolve(ambiguous);
    assert.ok(unit.unresolvedReference,ambiguous);
    assert.deepEqual(unit.arrows,[]);
  }
});

test("unproved both references preserve ambiguity and refuse invented members",()=>{
  const requirePair="Asset register identifies a replacement for both pumps.";
  const archivedPair=[
    "Gate scan is recorded in Access ledger.",
    "Batch log and Audit photo are recorded in Archive ledger.",
  ], passive="Both ledgers are listed in Review index.";
  for (const clauses of [
    ["Dispatch board schedules Reserve pump or Delivery pump.",requirePair],
    ["Dispatch board compares Reserve pump, which feeds Delivery pump.",requirePair],
    ["Dispatch board schedules Reserve pump and Alarm panel.",requirePair],
    ["Dispatch board schedules Reserve pump and Delivery pump.","\n\n",requirePair],
    ["Dispatch board schedules Reserve pump and Delivery pump.","Shift record covers weekends.",requirePair],
    ["Dispatch board schedules Reserve pump and Pump cabinet.",requirePair],
    ["Dispatch board schedules Reserve pump and Reserve pump.",requirePair],
    ["Dispatch board schedules Reserve pump and Delivery pump.","Asset register may identify a replacement for both pumps."],
    ["Dispatch board schedules Reserve pump and Delivery pump.","Asset register does not annotate both."],
    [...archivedPair,"Both ledgers are not listed in Review index."],
    [archivedPair[0],"Batch log and Audit photo are registered in Archive ledger.",passive],
    ["Delivery pump is recorded in Shift ledger.",...archivedPair,passive],
    [archivedPair[0],"\n\n",archivedPair[1],passive],
    [archivedPair[0],"Shift record is available today.",archivedPair[1],passive],
  ]) {
    const names=["Dispatch board","Reserve pump","Delivery pump","Alarm panel","Asset register","Shift record","Gate scan",
      "Access ledger","Batch log","Audit photo","Archive ledger","Review index","Shift ledger"];
    const source=stagedTopologySource(["Pump cabinet contains "+names.join(", ")+".",...clauses].join(" "));
    const inventory=stagedInventory(source,{groups:["Pump cabinet"],nodes:names.map(name=>[name,1])});
    const batches=stagedLinkBatches(source,inventory), id=source.units.at(-1)[0];
    const unit=batches.flat().find(record=>record.id===id);
    assert.ok(unit?.unresolvedReference,clauses.join(" "));
    assert.deepEqual(unit.arrows,[]);
    assert.throws(()=>stagedLinks(inventory,[unit],{connections:[["Asset register","Reserve pump",id]]},{named:true}),
      /Clarify the referenced components/);
    assert.throws(()=>mergeStagedTopology(source,inventory,[],[[unit]]),/Clarify the referenced components/);
  }
});

test("coordinated roles use verified destinations and retain independent relative evidence",()=>{
  const source=stagedTopologySource([
    "Queue register and Bay camera go to Access audit.",
    "Issue sheet and Bay camera go to Safety audit.",
    "Clearance note and both audits go to Shift decision, which issues Crew notice.",
    "Initial sample feeds Sample log.",
    "Both audits and Checklist go to Quality docket.",
  ].join(" "));
  const names=["Queue register","Bay camera","Access audit","Issue sheet","Safety audit","Clearance note",
    "Shift decision","Crew notice","Initial sample","Sample log","Checklist","Quality docket"];
  const inventory=stagedInventory(source,{nodes:names});
  const units=stagedLinkBatches(source,inventory).flat();
  const witness=units.find(({id})=>id===3), unsupported=units.find(({id})=>id===5);
  assert.equal(witness.closed,true);
  assert.deepEqual(witness.arrows,[[6,7],[3,7],[5,7],[7,8]].map(edge=>[...edge,"directed"]));
  assert.deepEqual(witness.roleEvidence.antecedents,[{requirement:1,node:3},{requirement:2,node:5}]);
  assert.deepEqual(witness.roleEvidence.subject.arrows,[[6,7],[3,7],[5,7]].map(edge=>[...edge,"directed"]));
  assert.deepEqual(witness.roleEvidence.relative.arrows,[[7,8,"directed"]]);
  assert.equal(witness.roleEvidence.subject.end,witness.roleEvidence.relative.start);
  assert.ok(unsupported.unresolvedReference);
  const review=stagedSourceReview(inventory,[units]);
  assert.deepEqual(review.roleEvidence[0].antecedents,[{requirement:1,node:"Access audit"},{requirement:2,node:"Safety audit"}]);
  assert.deepEqual(review.roleEvidence[0].relative.arrows,[{source:"Shift decision",target:"Crew notice",direction:"directed"}]);
  assert.throws(()=>stagedLinks(inventory,[witness],{connections:[["Access audit","Crew notice",3]]},{named:true}),
    /adds a relationship absent/);

  const inverse=stagedTopologySource([
    "Valve counter feeds North reader.",
    "Pipe counter feeds South reader.",
    "Status lamp shows its color.",
    "Both readers and North panel read measurements from Record hub.",
  ].join(" "));
  const inverseInventory=stagedInventory(inverse,{nodes:["Valve counter","North reader","Pipe counter","South reader",
    "Status lamp","North panel","Record hub"]});
  const result=stagedLinkBatches(inverse,inverseInventory).flat().at(-1);
  assert.deepEqual(result.arrows,[[7,6],[7,2],[7,4]].map(edge=>[...edge,"directed"]));
});

test("opposite coordination can use the verified targets of an otherwise open relative sentence",()=>{
  const sentences=[
    "Load summary clears Replay job, which starts Cache refresh, Index refresh and Status publish.",
    "Input monitor saves Trace snapshot.",
    "Both refreshes and Status publish write a note to Review feed.",
  ];
  const nodes=["Load summary","Replay job","Cache refresh","Index refresh","Status publish","Input monitor","Trace snapshot","Review feed"];
  const assess=clauses=>{
    const source=stagedTopologySource(clauses.join(" "));
    return stagedLinkBatches(source,stagedInventory(source,{nodes})).flat();
  };
  const [prior,,witness]=assess(sentences);
  assert.equal(prior.closed,false);
  assert.deepEqual(prior.arrows,[]);
  assert.deepEqual(witness.arrows,[[5,8],[3,8],[4,8]].map(edge=>[...edge,"directed"]));
  assert.deepEqual(witness.roleEvidence.antecedents.map(({requirement,node})=>[requirement,node]),[[1,3],[1,4]]);
  for (const {span} of witness.roleEvidence.antecedents)
    assert.equal(sentences[0].slice(...span),", which starts Cache refresh, Index refresh and Status publish");
  for (const opening of [
    sentences[0].replace("which starts","which might start"),
    sentences[0].replace("and Status publish","or Status publish"),
    sentences[0].replace("clears Replay job","might clear Replay job"),
  ]) {
    const unit=assess([opening,...sentences.slice(1)]).at(-1);
    assert.ok(unit.unresolvedReference,opening);
    assert.deepEqual(unit.arrows,[]);
  }
});

test("a coordinated role cannot grant connector scope to a group named as a relative destination",()=>{
  const source=stagedTopologySource([
    "Cache refresh contains Opening note.",
    "Load summary clears Replay job, which starts Cache refresh and Index refresh.",
    "Both refreshes and Opening note write to Review feed.",
  ].join(" "));
  const inventory=stagedInventory(source,{groups:["Cache refresh"],nodes:["Load summary","Replay job",
    "Index refresh",["Opening note",1],"Review feed"]});
  const unit=stagedLinkBatches(source,inventory).flat().at(-1);
  assert.ok(unit.unresolvedReference);
  assert.deepEqual(unit.arrows,[]);
});

test("coordinated role scope stops at conflicts, paragraph boundaries and unproved predicates",()=>{
  const evidence=[
    "Raw form feeds Crane brief.",
    "Crew memo feeds Yard brief.",
  ];
  const claim="Incident record and both briefs go to Shift gate, which releases Handset notice.";
  const names=["Raw form","Crane brief","Crew memo","Yard brief","Third brief","Incident record","Shift gate","Handset notice"];
  for (const clauses of [
    [evidence[0],"\\n\\n",evidence[1],claim],
    [...evidence,"Raw form feeds Third brief.",claim],
    [...evidence,"Raw form might lead to Third brief.",claim],
    ["Crane brief feeds Raw form.",evidence[1],claim],
    [...evidence,claim.replace("go to","might go to")],
    [...evidence,claim.replace("which releases","which could release")],
    [...evidence,"Incident record or both briefs go to Shift gate."],
  ]) {
    const source=stagedTopologySource(["Labels in the brief are "+names.join(", ")+".",...clauses].join(" ").replace("\\n\\n","\n\n"));
    const inventory=stagedInventory(source,{nodes:names});
    const batches=stagedLinkBatches(source,inventory), id=source.units.at(-1)[0];
    const unit=batches.flat().find(record=>record.id===id);
    assert.ok(!unit?.arrows.length,clauses.join(" "));
    if (!clauses.at(-1).startsWith("Incident record or"))
      assert.ok(unit?.unresolvedReference,clauses.join(" "));
  }
});

test("a mixed copy requirement keeps verified supply separate from model proposals",()=>{
  const request=[
    "Show exactly 2 connections between the named components.",
    "Data vault feeds Processor.",
    "Processor takes a copy of Manifest and raw data from Telemetry stream.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Data vault","Processor","Manifest","Telemetry stream"]});
  const batches=stagedLinkBatches(source,inventory);
  const {fixed,open}=splitStagedRelationshipWork(source,inventory,batches);
  assert.deepEqual(fixed.rows,[[1,2,"","directed"],[4,2,"","directed"]]);
  assert.deepEqual([...fixed.evidence],[2]);
  assert.deepEqual(open.flat().map(({id})=>id),[3]);
  assert.equal(knownStagedLinks(source,inventory,batches),null);
  const prompt=JSON.parse(stagedLinksPrompt(inventory,open[0],{retained:true}).split("\n").at(-1));
  assert.deepEqual(prompt.verified,[["Telemetry stream","Processor",3,"directed"]]);
  assert.deepEqual(prompt.requirements,[[3,"Processor takes a copy of Manifest and raw data from Telemetry stream.",
    ["Processor","Manifest","Telemetry stream"]]]);
  const echo=stagedLinks(inventory,open[0],{connections:[[4,2,3]]},{retained:true});
  assert.deepEqual(echo.rows,[]);
  assert.throws(()=>mergeStagedTopology(source,inventory,[fixed,echo],batches),/Clarify.*requirement 3/);
  assert.throws(()=>stagedLinks(inventory,open[0],{connections:[[2,4,3]]},{retained:true}),/reverses or changes/);
  assert.throws(()=>stagedLinks(inventory,open[0],{connections:[[4,2,3,"raw data"]]},{retained:true}),/adds a caption/);
  const separate=splitStagedRelationshipWork(stagedTopologySource(request+"\nLabel the connector for Processor and Manifest."),
    inventory,batches);
  assert.equal(separate.fixed,null);
  assert.equal(separate.open,batches);
});

test("explicit forbidden endpoints refuse contradictions without reversing a directed prohibition",()=>{
  const analyze=request=>{
    const source=stagedTopologySource(request);
    const inventory=stagedInventory(source,{nodes:["Desk","Archive"]});
    const batches=stagedLinkBatches(source,inventory);
    return ()=>splitStagedRelationshipWork(source,inventory,batches);
  };
  assert.throws(analyze("Desk sends its report to Archive. Do not connect Desk to Archive."),/prohibited by requirement 2/);
  assert.throws(analyze("Archive feeds Desk. Never link Desk and Archive."),/prohibited by requirement 2/);
  assert.throws(analyze("Archive ↔ Desk. Do not connect Desk to Archive."),/prohibited by requirement 2/);
  assert.throws(analyze("Connect Desk -> Archive. Never draw Desk -> Archive."),/prohibited by requirement 2/);
  assert.deepEqual(analyze("Archive feeds Desk. Do not connect Desk to Archive.")().fixed.rows,[[2,1,"","directed"]]);
});

test("named arrow commands are closed declarations and optional arrows stay open",()=>{
  const request=[
    "Connect: Sink <- Sensor, Sensor -> Audit.",
    "Link Sink ↔ Audit.",
    "Consider Sensor -> Sink if Audit fails.",
    "Potential connection: Audit -> Sensor.",
  ].join("\n");
  const source=stagedTopologySource(request);
  const inventory=stagedInventory(source,{nodes:["Sensor","Audit","Sink"]});
  const units=stagedLinkBatches(source,inventory).flat();
  assert.deepEqual(units.map(({arrows,closed})=>[arrows,closed]),[
    [[[1,3,"directed"],[1,2,"directed"]],true],
    [[[3,2,"bidirectional"]],true],
    [[],false],[[],false],
  ]);
  assert.deepEqual(stagedSourceReview(inventory,[units]).unresolved.map(({id})=>id),[3,4]);
});

test("provider endpoint names are exact and remain bound to a single source requirement",()=>{
  const source=stagedTopologySource("The event lands in Intake from Queue. The report passes through Archive from Intake.");
  const inventory=stagedInventory(source,{nodes:["Queue","Intake","Archive"]});
  const batch=stagedLinkBatches(source,inventory).flat();
  const prompt=JSON.parse(stagedLinksPrompt(inventory,batch).split("\n").at(-1));
  assert.deepEqual(prompt.requirements.map(([, ,eligible])=>eligible),[["Intake","Queue"],["Archive","Intake"]]);
  assert.deepEqual(stagedLinks(inventory,batch,{connections:[["Queue","Intake",1]]},{named:true}).rows,[[1,2]]);
  assert.deepEqual(stagedLinks(inventory,batch,{connections:[["Queue","Intake","1"]]},{named:true}).rows,[[1,2]]);
  assert.deepEqual(stagedLinks(inventory,batch,{connections:[["Queue","Intake",1,"directed"]]},{named:true}).rows,[[1,2]]);
  for (const unsupported of ["bidirectional","undirected"])
    assert.throws(()=>stagedLinks(inventory,batch,{connections:[["Queue","Intake",1,unsupported]]},{named:true}),
      /caption absent from its source requirement/);
  const captioned=[{...batch[0],sentence:batch[0].sentence+" Caption this connection directed."}];
  assert.deepEqual(stagedLinks(inventory,captioned,{connections:[["Queue","Intake",1,"directed"]]},{named:true}).rows,
    [[1,2,"directed"]]);
  for (const wrong of ["01","1.0"," 1",true,"2"])
    assert.throws(()=>stagedLinks(inventory,batch,{connections:[["Queue","Intake",wrong]]},{named:true}),
      /missing from its source requirement/);
  assert.throws(()=>stagedLinks(inventory,batch,{connections:[["Queue","Archive","1"]]},{named:true}),
    /missing from its source requirement/);
  assert.throws(()=>stagedLinks(inventory,batch,{connections:[["Queue","Archive",1]]},{named:true}),/missing from its source requirement/);
  assert.throws(()=>stagedLinks(inventory,batch,{connections:[["Queue","Intake",2]]},{named:true}),/missing from its source requirement/);
  for (const endpoint of ["queue","Queue ","Queue reader",1])
    assert.throws(()=>stagedLinks(inventory,batch,{connections:[[endpoint,"Intake",1]]},{named:true}),/copy an exact source and target name/);
});

test("group workflow lists have consecutive links only when the author explicitly requests them",()=>{
  const task=studioLiveAuthoring[2];
  const groups=task.groups.map(({name})=>name);
  const nodes=task.groups.flatMap(({contents},i)=>contents.map(name=>[name,i+1]));
  const source=stagedTopologySource(task.request);
  const inventory=stagedInventory(source,{groups,nodes});
  const actual=knownStagedLinks(source,inventory,stagedLinkBatches(source,inventory));
  assert.ok(actual);
  assert.deepEqual(actual.proposal.connections.map(([from,to])=>[nodes[from-1][0],nodes[to-1][0]]).sort(),
    [...task.links].sort());
  const {document}=compilePreparedTopology(blank(),{...actual.proposal,format:preparedTopologyFormat});
  assert.equal(document.nodes.length,100);
  assert.equal(document.edges.length,89);
  const omitted=stagedTopologySource(task.request.replace(/Connect every member[^.]+\.\s*/, ""));
  const withoutDirective=stagedInventory(omitted,{groups,nodes});
  assert.equal(knownStagedLinks(omitted,withoutDirective,stagedLinkBatches(omitted,withoutDirective)),null);
  const contradicted=stagedTopologySource(task.request+"\nDo not connect any two members inside the same group.");
  assert.equal(knownStagedLinks(contradicted,inventory,stagedLinkBatches(contradicted,inventory)),null);
});

test("the compact single-group planner preserves nested native topology, captions, directions and precision",()=>{
  const original=blank(), prior=structuredClone(original);
  const proposal={title:"Field assay quality gates",direction:"TB",publication:true,
    groups:[["Laboratory"],["Assay",1],"Reporting"],
    nodes:[["Sample intake","terminator",1],["Control wells",2],["QC decision","diamond",2],
      ["Results store","database",3],["Batch released","note",3]],
    connections:[[1,2,"register"],[2,3],[3,4,"Pass"],[3,2,"Repeat"],[4,5,"approved","bidirectional"]]};
  const {document,objectives}=compileAgentTopology(original,proposal);
  assert.deepEqual(original,prior);
  assert.deepEqual(objectives,{nodes:5,groups:3,connections:5,direction:"TB",publicationRequested:true});
  assert.equal(document.title,proposal.title);
  assert.equal(document.id,prior.id);
  assert.deepEqual(document.metadata,prior.metadata);
  assert.equal(document.LayoutParams.direction,"TB");
  assert.deepEqual(document.nodes.map(({label,NodeParams:p})=>[label,p.shape,p.parent]),[
    ["Laboratory","group",null],["Assay","group","generated-group-1"],["Reporting","group",null],
    ["Sample intake","terminator","generated-group-1"],["Control wells","roundrect","generated-group-2"],
    ["QC decision","diamond","generated-group-2"],["Results store","database","generated-group-3"],
    ["Batch released","note","generated-group-3"],
  ]);
  assert.deepEqual(document.edges.map(({source,target,label,EdgeParams:p})=>[
    source,target,label,p.direction,p.routing,
  ]),proposal.connections.map(([source,target,caption="",direction="directed"])=>[
    "generated-node-"+source,"generated-node-"+target,caption,direction,"orthogonal",
  ]));
  const byId=new Map(document.nodes.map(node=>[node.id,node.NodeParams]));
  for (const {NodeParams:p} of document.nodes) {
    if (p.parent===null) continue;
    const parent=byId.get(p.parent);
    assert.ok(p.x>=0 && p.y>=document.LayoutParams.header);
    assert.ok(p.x+p.width<=parent.width && p.y+p.height<=parent.height);
  }
  assert.deepEqual(parseData(stringifyData(document)),document);
  assert.deepEqual(compileAgentTopology(original,proposal).document,document);
});

test("the compact ungrouped response retains stable ordinal identities and explicit publication intent",()=>{
  const original=blank();
  const {document,objectives}=compileAgentTopology(original,{nodes:["Collect","Review"],connections:[[1,2]]});
  assert.deepEqual(document.nodes.map(node=>[node.id,node.label]),[["generated-node-1","Collect"],["generated-node-2","Review"]]);
  assert.equal(document.edges[0].id,"generated-edge-1");
  assert.equal(document.title,original.title);
  assert.equal(objectives.publicationRequested,false);
  assert.ok(document.nodes[1].NodeParams.x>document.nodes[0].NodeParams.x);
  assert.throws(()=>compileAgentTopology(document,{nodes:["Replacement"],connections:[]}),/blank editable/);
  const prompt=topologyPlanningPrompt("Show the publications database.");
  assert.match(prompt,/true only when the user expressly asks/);
  assert.match(prompt,/"request":"Show the publications database\."/);
});

test("native batching admits more than twenty actions while preserving every declared relationship",()=>{
  const nodes=Array.from({length:24},(_,i)=>"Station "+(i+1));
  const connections=nodes.slice(1).map((_,i)=>[i+1,i+2]);
  const {document}=compileAgentTopology(blank(),{nodes,connections});
  assert.equal(document.nodes.length,24);
  assert.equal(document.edges.length,23);
  assert.deepEqual(document.edges.map(edge=>[edge.source,edge.target]),
    connections.map(([from,to])=>["generated-node-"+from,"generated-node-"+to]));
  assert.throws(()=>compileAgentTopology(blank(),{nodes:Array(51).fill("Station"),connections:[]}),/50 total nodes/);
});

test("a wide multi-stage plan remains contained at the interactive node bound",()=>{
  const stages=["Collection","Normalization","Verification","Archival","Delivery"];
  const groups=stages.map((stage,i)=>i>0 ? [stage,1] : stage);
  const nodes=stages.flatMap((stage,i)=>Array.from({length:9},(_,j)=>[stage+" "+(j+1),i+1]));
  const connections=nodes.slice(1).map((_,i)=>[i+1,i+2]);
  const {document,objectives}=compileAgentTopology(blank(),{groups,nodes,connections,direction:"TB"});
  assert.equal(document.nodes.length,50);
  assert.equal(objectives.connections,44);
  assert.equal(objectives.nestedDirection,"LR");
  assert.equal(document.LayoutParams.direction,"TB");
  const lab=new Map(document.nodes.map(node=>[node.id,node]));
  for (const {NodeParams:child} of document.nodes) {
    if (child.parent===null) continue;
    const parent=lab.get(child.parent).NodeParams;
    assert.ok(child.x>=0 && child.x+child.width<=parent.width);
    assert.ok(child.y>=0 && child.y+child.height<=parent.height);
  }
});

test("a malformed plan refuses before constructing a native candidate",()=>{
  const base={nodes:["Entry","Review"],connections:[[1,2]]};
  for (const [change,expected] of [
    [{command:"run"},/listed optional fields/],
    [{direction:"right"},/supported layout direction/],
    [{publication:"yes"},/boolean publication/],
    [{groups:[["Parent",2],["Child",1]],nodes:[["Entry","roundrect",1],"Review"]},/cyclic parent chain/],
    [{groups:["Empty"]},/no declared members/],
    [{nodes:[["Entry","rectangle",2],"Review"],groups:["One"]},/unknown group/],
    [{nodes:[["Entry","group"],"Review"]},/unsupported shape/],
    [{connections:[[1,"2"]]},/unknown node number/],
    [{connections:[[1,3]]},/unknown node number/],
    [{connections:[[1,2,"Pass","sideways"]]},/invalid caption or direction/],
    [{connections:[[1,2],[1,2,"","directed"]]},/duplicates/],
    [{connections:[[1,2,"both","bidirectional"],[2,1,"both","bidirectional"]]},/duplicates/],
  ]) assert.throws(()=>compileAgentTopology(blank(),{...base,...change}),expected);
  const original=blank();
  original.InteractionParams.connectable=false;
  assert.throws(()=>compileAgentTopology(original,base),/Connection editing is disabled/);
});

for (const size of [50,100,200]) test(`explicit prepared recovery authoring preserves ${size} declared native shapes`,t=>{
  const initial=blank(), before=stringifyData(initial);
  const proposal=recoveryRegions(size,preparedTopologyFormat);
  const prepared=parsePreparedTopology(JSON.stringify(proposal));
  const start=performance.now();
  const {document,objectives}=compilePreparedTopology(initial,prepared);
  const compileMs=performance.now()-start;
  assert.equal(stringifyData(initial),before);
  assert.deepEqual(prepared,proposal);
  assert.equal(document.nodes.length,size);
  assert.equal(objectives.connections,proposal.connections.length);
  assert.equal(objectives.groups,proposal.groups.length);
  assert.equal(document.LayoutParams.direction,"TB");
  assert.equal(document.title,proposal.title);
  assert.equal(document.id,initial.id);
  assert.deepEqual(document.metadata,initial.metadata);
  const groupId=i=>i===null?null:"generated-group-"+i;
  const nodeId=i=>"generated-node-"+i;
  assert.deepEqual(document.nodes.map(item=>[item.id,item.label,item.NodeParams.parent]),[
    ...proposal.groups.map((group,i)=>[groupId(i+1),typeof group==="string"?group:group[0],
      groupId(typeof group==="string"?null:group[1])]),
    ...proposal.nodes.map(([label,parent],i)=>[nodeId(i+1),label,groupId(parent)]),
  ]);
  assert.deepEqual(document.edges.map(edge=>[edge.source,edge.target,edge.label,edge.EdgeParams.direction]),proposal.connections.map(
    ([source,target,caption="",direction="directed"])=>[nodeId(source),nodeId(target),caption,direction],
  ));
  const parents=new Map(document.nodes.map(item=>[item.id,item.NodeParams]));
  for (const {NodeParams:child} of document.nodes) if (child.parent!==null) {
    const parent=parents.get(child.parent);
    assert.ok(child.x>=0 && child.x+child.width<=parent.width);
    assert.ok(child.y>=document.LayoutParams.header && child.y+child.height<=parent.height);
  }
  const serialized=stringifyData(document);
  assert.deepEqual(parseData(serialized),document);
  t.diagnostic(JSON.stringify({shapes:size,connectors:document.edges.length,groups:objectives.groups,
    compile_ms:Number(compileMs.toFixed(1)),native_bytes:Buffer.byteLength(serialized)}));
});

test("prepared data is explicit and keeps the model's graph limit and native refusal behavior",()=>{
  assert.equal(parsePreparedTopology("Build a recovery network."),null);
  assert.equal(parsePreparedTopology('{"title":"Ordinary data"}'),null);
  assert.throws(()=>parsePreparedTopology('{"format":"'+preparedTopologyFormat+'","nodes":[],"nodes":[]}'),/Duplicate JSON key/);
  assert.throws(()=>parsePreparedTopology('{"format":"'+preparedTopologyFormat+'","title":"'+
    '長'.repeat(preparedTopologyLimits.bytes/3+1)+'"}'),/128 KiB/);
  const prepared=recoveryRegions(100,preparedTopologyFormat);
  assert.throws(()=>compileAgentTopology(blank(),prepared),/listed optional fields/);
  const {format,...inferred}=prepared;
  assert.throws(()=>compileAgentTopology(blank(),inferred),/50 total nodes/);
  assert.throws(()=>compilePreparedTopology(blank(),inferred),/explicit user request/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,connections:[[1,"2"]]}),/unknown node number/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,connections:Array(401).fill([1,2])}),/400 connections/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,groups:Array(25).fill("Region")}),/24 groups/);
  assert.throws(()=>compilePreparedTopology(blank(),{...prepared,nodes:Array(201).fill("Station")}),/200 total nodes/);
});
