// A lease belongs to one operator preview in one uninterrupted turn.
export function liveEditor({getApi,blocked,settle,fit,notice,reference}) {
  let paused=false, turn=0, inspected=null, draft=null, count=0;
  const pause=()=>{paused=true;turn++;inspected=draft=null;notice('Your turn');};
  const resume=()=>{paused=false;turn++;inspected=draft=null;notice('Agent · inspect again');};
  const status=()=>({paused,turn,batches:count});
  async function run(request,expires) {
    const op=request?.operation;
    if(op==='status')return status();
    if(op==='pause'){pause();return status();}
    if(paused)throw Error('Paused. Only the person at Studio can resume.');
    if(blocked()||Date.now()>expires)throw Error('Editor busy. Finish the current edit and inspect again.');
    const api=getApi(),call=q=>api.Operator(q);
    if(op==='reference'){
      const selected=reference();
      if(!selected)throw Error('Import and select an image, then connect with image sharing enabled.');
      const {id,name,type,content}=selected;
      return {id,name,type,content};
    }
    if(op==='render')return call({operation:'export',format:'svg'}).result;
    if(op==='discover'){
      const {actions,limits,types}=call({operation:'discover'}).result;
      return {operations:['status','discover','reference','render','inspect','inspect_selection','find','preview','apply','fit','pause'],actions,limits,types:{...types,exportFormats:['svg']},
        usage:'Inspect, then preview with expected = inspect.expected and actions (each with action_type). Apply with expected and preview_id. After pause wait for user resume, inspect and replan. Fit adjusts the camera. reference reads the explicitly shared image as base64. render returns diagram-only SVG. Paths use space-separated M L C Z with coordinates from 0 to 1. Sectors use clockwise degrees from right.'};
    }
    if(op==='inspect_selection'||op==='find'||(op==='inspect'&&request.kind))return call(request);
    const {context,result}=call({operation:'inspect'});
    const expected={...context,turn};
    if(op==='inspect'){
      inspected=JSON.stringify(expected);
      const doc=api.Save();
      return {expected,...result,nodes:doc.nodes.map(({id,label,NodeParams:p})=>({id,label,shape:p.shape,x:p.x,y:p.y,width:p.width,height:p.height,parent:p.parent})),
        edges:doc.edges.map(({id,label,source,target})=>({id,label,source,target}))};
    }
    if(op==='fit'){await fit();return status();}
    if(!['preview','apply'].includes(op))throw Error('Unsupported operation. Use discover.');
    if(!inspected||inspected!==JSON.stringify(expected)||Object.keys(request.expected||{}).length!==Object.keys(expected).length||
        Object.keys(expected).some(k=>expected[k]!==request.expected[k]))throw Error('Stale turn or revision. Inspect again and preserve manual edits.');
    if(op==='preview'){
      draft=null;
      const {result}=call({operation:op,expected:context,actions:request.actions});
      draft={id:result.preview_id,revision:inspected,size:request.actions.length};
      notice('Preview · '+draft.size+' actions');
      return {...result,expected};
    }
    if(!draft||draft.id!==request.preview_id||draft.revision!==inspected)throw Error('Preview again before applying.');
    const size=draft.size;
    draft=inspected=null;
    const applied=call({operation:op,expected:context,preview_id:request.preview_id});
    count++;
    notice('Agent · '+size+' actions applied');
    try{await settle();}
    catch(error){pause();throw Error('Canvas changed but recovery failed. Check the project before resuming. '+error.message);}
    return {...applied,...status()};
  }
  return {run,status,pause,resume};
}
