import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir,mkdtemp,readFile,writeFile} from "node:fs/promises";
import {isAbsolute,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";
import {studioLiveAuthoring} from "../tests/fixtures/studio-live-authoring.mjs";

const [id,evidenceRoot,python,model="qwen2.5:14b"]=process.argv.slice(2);
const task=studioLiveAuthoring.find(item=>item.id===id);
if (!task || !evidenceRoot || !isAbsolute(evidenceRoot) || !python || !isAbsolute(python))
  throw Error("Pass a frozen task ID, an absolute external evidence directory, and an installed Studio Python executable.");

const root=fileURLToPath(new URL("../",import.meta.url));
await mkdir(evidenceRoot,{recursive:true});
const folder=await mkdtemp(join(evidenceRoot,id+"-"));
const save=(name,value)=>writeFile(join(folder,name),JSON.stringify(value,null,2)+"\n","utf8");
const wanted=[...task.groups.flatMap(({name,contents,parent})=>[[name,parent,true],...contents.map(child=>[child,name,false])])];
const names=new Set(wanted.map(([name])=>name));
const links=task.links.map(([from,to])=>[from,to,"directed",""]);
if (names.size!==wanted.length || links.some(([from,to])=>from===to || !names.has(from) || !names.has(to)) ||
    new Set(links.map(item=>JSON.stringify(item))).size!==links.length)
  throw Error("The frozen expectations contain repeated names, repeated links, or unknown endpoints.");

console.log("Evidence directory",folder);
const bundle=join(folder,"studio-authoring.mjs");
const settings={bundle:true,platform:"node",format:"esm",logLevel:"warning"};
await build({...settings,outfile:bundle,stdin:{resolveDir:root,contents:`
  export {runStudioAgent} from "./studio/agent-job.mjs";
  export {compilePreparedAuthoring,inspectAgentRender,requestAWInference} from "./studio/runner.mjs";
  export {makeTemplate} from "./js/templates.js";
  export {stringifyData} from "./js/model.js";
`}});
await build({...settings,entryPoints:[join(root,"studio/prepared-authoring-worker.mjs")],
  outfile:join(folder,"prepared-authoring-worker.mjs")});
const {compilePreparedAuthoring,inspectAgentRender,makeTemplate,requestAWInference,runStudioAgent,stringifyData}
  =await import(pathToFileURL(bundle));
process.env.DIAGRAMENGINE_PYTHON=python;
const sha=async filename=>createHash("sha256").update(await readFile(filename)).digest("hex");
const source=Object.fromEntries(await Promise.all(["studio/agent-job.mjs","studio/agent-topology.mjs",
  "tests/fixtures/studio-live-authoring.mjs"].map(async name=>[name,await sha(join(root,name))])));
await save("configuration.json",{id,request:task.request,expected:{objects:wanted,links},
  model,provider:"ollama",python,timeout_ms:105000,max_turns:4,
  commit:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8",windowsHide:true}).trim(),
  source,bundle_sha256:await sha(bundle)});

const missing=(expected,actual)=>{
  const available=new Map();
  for (const item of actual) {
    const encoded=JSON.stringify(item);
    available.set(encoded,(available.get(encoded)??0)+1);
  }
  return expected.filter(item=>{
    const encoded=JSON.stringify(item), count=available.get(encoded)??0;
    if (count) available.set(encoded,count-1);
    return !count;
  });
};
let calls=0;
const progress=[], start=performance.now();
try {
  const result=await runStudioAgent({
    document:{...makeTemplate("approval","Untitled"),nodes:[],edges:[]},
    request:task.request,model,provider:"ollama",selection:{nodes:[],edges:[]},whole:true,vision:false,
    maxTurns:4,timeout:105000,compilePrepared:compilePreparedAuthoring,capture:inspectAgentRender,
    onProgress:event=>progress.push({...event,elapsed_ms:Math.round(performance.now()-start)}),
    infer:async (request,options)=>{
      const index=++calls, at=performance.now();
      await save("provider-request-"+index+".json",request);
      try {
        const value=await requestAWInference(request,options);
        await save("provider-response-"+index+".json",{value,elapsed_ms:Math.round(performance.now()-at)});
        return value;
      } catch(error) {
        await save("provider-response-"+index+".json",{message:error.message,elapsed_ms:Math.round(performance.now()-at)});
        throw error;
      }
    },
  });
  const chart=result.document;
  const labels=new Map(chart.nodes.map(node=>[node.id,node.label]));
  const entries=chart.nodes.map(node=>[node.label,labels.get(node.NodeParams.parent)??null,node.NodeParams.shape==="group"]);
  const actual=chart.edges.map(edge=>[labels.get(edge.source),labels.get(edge.target),edge.EdgeParams.direction,edge.label??""]);
  const score={expectedObjects:wanted.length,actualObjects:entries.length,
    missingNames:missing(wanted.map(([name])=>name),entries.map(([name])=>name)),
    unexpectedNames:missing(entries.map(([name])=>name),wanted.map(([name])=>name)),
    missingMembership:missing(wanted,entries),unexpectedMembership:missing(entries,wanted),
    expectedLinks:links.length,actualLinks:actual.length,missingLinks:missing(links,actual),unexpectedLinks:missing(actual,links)};
  const matched=Object.values(score).filter(Array.isArray).every(values=>!values.length);
  const rendered=Boolean(result.after);
  const status=matched && rendered ? "exact-rendered" : matched ? "exact-unrendered" : "different";
  await writeFile(join(folder,"draft.diagram.json"),stringifyData(chart),"utf8");
  if (rendered) await writeFile(join(folder,"draft.png"),Buffer.from(result.after,"base64"));
  await save("result.json",{status,calls,progress,score,receipt:result.receipt});
  console.log(JSON.stringify({id,status,calls,score}));
  if (status!=="exact-rendered") process.exitCode=1;
} catch(error) {
  const status=calls ? "refused-after-inference" : "refused-before-inference";
  const outcome={status,calls,progress,message:error.message,elapsed_ms:Math.round(performance.now()-start)};
  await save("result.json",outcome);
  console.error(JSON.stringify(outcome));
  process.exitCode=1;
}
