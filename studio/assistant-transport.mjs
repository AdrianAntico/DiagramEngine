// Text and image requests stay in the main process. Only a confirmed,
// single-turn text proposal may leave loopback.
const local="http://127.0.0.1:11434/api/";
async function json(url,body,signal,key,send){
  const stop=AbortSignal.any([signal,AbortSignal.timeout(90000)].filter(Boolean));
  try{
    const response=await send(url,{signal:stop,redirect:"error",method:body?"POST":"GET",
      headers:{"Content-Type":"application/json",...(key&&{Authorization:"Bearer "+key})},
      ...(body&&{body:JSON.stringify(body)})});
    if(!response.ok){
      await response.body?.cancel();
      throw Error("HTTP "+response.status);
    }
    let bytes=0;
    const chunks=[];
    for await(const chunk of response.body){
      if((bytes+=chunk.length)>1048576)throw Error("oversized response");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString());
  }catch(error){
    if(stop.aborted)throw Error(signal?.aborted?"Request canceled.":"Model timed out. Try a smaller model.");
    const code=/^HTTP \d{3}$/.test(error.message)?error.message+". ":"";
    throw Error(code+(key?"Check the HTTPS endpoint, model and key. No redirects are allowed.":
      "Start Ollama on 127.0.0.1:11434 and choose an installed model."));
  }
}
export async function localInference(request,{signal,send=fetch}={}){
  const {operation,model,prompt,images}=request;
  // Refuse hosted Ollama routes. Only names from the installed catalog qualify.
  const data=await json(local+"tags",null,signal,null,send);
  const models=data.models.filter(m=>typeof m.name==="string"&&!m.remote_host&&!m.remote_model&&
    !/(?:-cloud|:cloud)$/i.test(m.name)&&m.size>0).slice(0,250);
  const base={ok:true,provider:"ollama",local:true};
  if(operation==="models"){
    const catalog=[];
    for(let i=0;i<models.length;i+=4){
      catalog.push(...await Promise.all(models.slice(i,i+4).map(async m=>{
        const info=await json(local+"show",{model:m.name},signal,null,send);
        return {id:m.name,vision:(info.capabilities?.includes("vision")??info.details?.families?.includes("clip"))===true,remote:!!(info.remote_host||info.remote_model)};
      })));
    }
    return {...base,models:catalog.filter(m=>!m.remote)};
  }
  if(operation!=="generate"||!models.some(m=>m.name===model))throw Error("Choose an installed local Ollama model.");
  const info=await json(local+"show",{model},signal,null,send);
  if(info.remote_host||info.remote_model)throw Error("Choose a local model, not a hosted route.");
  const result=await json(local+"generate",{model,prompt,stream:false,format:"json",think:false,
    ...(images&&{images}),options:{temperature:0,num_ctx:Math.max(request.context_window_tokens||0,8192),
      num_predict:request.max_tokens||1600}},signal,null,send);
  return {...base,ok:result.done===true,model:result.model,text:result.response,finish_reason:result.done_reason,
    usage:{input_tokens:result.prompt_eval_count,output_tokens:result.eval_count,total_duration_ns:result.total_duration}};
}

export function cloudProposal(config,confirm,send=fetch){
  let used=false;
  return async ({model,prompt,operation,images},{signal}={})=>{
    if(used||operation!=="generate"||images||typeof prompt!=="string"||Buffer.byteLength(prompt)>16000)
      throw Error("Cloud preview allows one text request only.");
    used=true;
    let url;
    try{url=new URL(config.endpoint);}catch{throw Error("Enter a complete HTTPS chat completions URL.");}
    if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!url.pathname.endsWith("/chat/completions"))
      throw Error("Use an HTTPS /chat/completions endpoint without embedded credentials or query parameters.");
    if(typeof config.key!=="string"||!/^\S{1,1024}$/.test(config.key))throw Error("Enter a one-time API key.");
    if(!await confirm(url.href,model,prompt))throw Error("Cloud request canceled. Nothing sent.");
    signal?.throwIfAborted();
    const result=await json(url.href,{model,messages:[{role:"user",content:prompt}],
      response_format:{type:"json_object"},max_tokens:1600},signal,config.key,send);
    const choice=result.choices?.[0];
    if(choice?.finish_reason!=="stop"||!choice.message?.content)throw Error("Incomplete cloud reply. Review the request and model.");
    return {ok:true,provider:"cloud",local:false,model,text:choice.message.content,finish_reason:"stop",
      usage:{input_tokens:result.usage?.prompt_tokens,output_tokens:result.usage?.completion_tokens}};
  };
}

// Exact Studio predicates have already been inspected by the native operator.
// Require every value, including negative existence and changed-only checks.
export function inspectNativeGoals({goal,plan,initial,predicted,observed}){
  const check=(facts,checks)=>checks.map(({predicate,args,expect})=>{
    const matches=facts.evidence.filter(f=>f.kind==="inspection"&&f.predicate===predicate&&
      JSON.stringify(f.args)===JSON.stringify(args));
    return {predicate,args,expected:expect,status:matches.length===1&&Object.is(matches[0].value,expect)?"satisfied":"contradicted"};
  });
  const preconditions=check(initial,plan.actions.flatMap(a=>a.preconditions));
  const preview=check(predicted,goal.requirements);
  const actual=observed?check(observed,goal.requirements):[];
  const conflict=[...preconditions,...preview,...actual].find(r=>r.status!=="satisfied");
  const ok=preview.length>0&&!conflict;
  return {status:ok?"satisfied":"contradicted",evaluator:"native inspection",preconditions,predicted:preview,observed:actual,
    diagnostics:ok?[]:[{message:"Inspect the conflicting value for "+(conflict?.predicate??"the missing goal")+". Restore the requested value and preview again."}]};
}
