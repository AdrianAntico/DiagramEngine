import test from "node:test";
import assert from "node:assert/strict";
import {localInference,cloudProposal,inspectNativeGoals} from "./assistant-transport.mjs";
import {extractDiagramGoal} from "./operator-goals.mjs";

test("cloud preview sends exactly one confirmed text request and refuses redirects",async()=>{
  const config={endpoint:"https://example.invalid/v1/chat/completions",key:"dummy"};
  const request={operation:"generate",model:"chat",prompt:"Rename selected step"};
  let sent=0;
  const send=async(url,options)=>{
    sent++;
    assert.equal(url,config.endpoint);
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer dummy");
    assert.deepEqual(JSON.parse(options.body).messages,[{role:"user",content:request.prompt}]);
    return Response.json({choices:[{message:{content:'{"question":"Which step?"}'},finish_reason:"stop"}]});
  };
  await assert.rejects(cloudProposal(config,()=>false,send)(request),/Nothing sent/);
  for(const endpoint of ["http://example.invalid/chat/completions","https://me@example.invalid/chat/completions",
    "https://example.invalid/chat/completions?key=abc"])
    await assert.rejects(cloudProposal({...config,endpoint},()=>true,send)(request),/HTTPS/);
  await assert.rejects(cloudProposal(config,()=>true,send)({...request,images:["png"]}),/text/);
  assert.equal(sent,0);
  const infer=cloudProposal(config,()=>true,send);
  const result=await infer(request);
  assert.equal(result.local,false);
  assert.equal(result.provider,"cloud");
  assert.ok(!JSON.stringify(result).includes(config.key));
  await assert.rejects(infer(request),/one text/);
  assert.equal(sent,1);
});

test("loopback excludes remote models and detects installed vision support",async()=>{
  const send=async url=>{
    assert.ok(url.startsWith("http://127.0.0.1:11434/api/"));
    if(url.endsWith("tags"))return Response.json({models:[{name:"local",size:100},{name:"remote",size:100,remote_host:"outside"}]});
    assert.ok(url.endsWith("show"));
    return Response.json({details:{families:["llama","clip"]}});
  };
  const result=await localInference({operation:"models"},{send});
  assert.deepEqual(result.models.map(m=>[m.id,m.vision]),[["local",true]]);
  await assert.rejects(localInference({operation:"generate",model:"remote"},{send}),/installed/);
});

test("movement uses current coordinates and fails verification when observed geometry changes",()=>{
  const {actions,goal}=extractDiagramGoal('Move "Read" 50 pixels down.',[{id:1,label:"Read",kind:"node",x:10,y:5}]);
  assert.deepEqual(actions,[{action_type:"set_geometry",id:1,geometry:{y:55}}]);
  const evidence=goal.requirements.map(({predicate,args,expect})=>({kind:"inspection",predicate,args,value:expect}));
  const data={goal,plan:{actions:[{preconditions:[]}]},initial:{evidence:[]},predicted:{evidence}};
  assert.equal(inspectNativeGoals(data).status,"satisfied");
  assert.equal(inspectNativeGoals({...data,observed:{evidence:[]}}).status,"contradicted");
  assert.equal(inspectNativeGoals({...data,observed:{evidence:[{...evidence[0],value:23},evidence[1]]}}).status,"contradicted");
});

test("prior requests are opt-in, bounded and excluded from cloud prompts",async()=>{
 const {build}=await import("esbuild");
 const bundle=await build({entryPoints:[(await import("node:url")).fileURLToPath(new URL("./diagram-ai.mjs",import.meta.url))],bundle:true,write:false,format:"esm",platform:"node"});
 const {requestDiagramProposal}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].contents).toString("base64"));
 const payload={request:"Draw a plan",model:"test",context:{actions:{},records:[]},previous:["first detail","second detail"]};
 let prompt;
 const infer=async input=>{prompt=input.prompt;return {ok:false}};
 await requestDiagramProposal(infer,payload);
 assert.match(prompt,/first detail.*second detail/);
 await requestDiagramProposal(infer,{...payload,provider:"cloud"});
 assert.doesNotMatch(prompt,/first detail|second detail/);
 await assert.rejects(requestDiagramProposal(infer,{...payload,previous:Array(7).fill("x")}),/Clear recent/);
});
