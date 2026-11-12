async page=>{
 const base=new URL('.',page.url()).href,rows=[];
 for(const [host,width] of [['python',1440],['r',900]]){
  await page.setViewportSize({width,height:940});
  await page.goto(base+'editor-'+host+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(x,y)=>Object.is(x,y)||(x!==null&&y!==null&&typeof x==='object'&&typeof y==='object'&&
    Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   window.editorProof={a,flow:a.flow,original:a.Save(),exact};
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const source=page.locator('.react-flow__node').filter({hasText:'Source signal'});
  const target=page.locator('.react-flow__node').filter({hasText:'Filtered signal'});
  const independent=page.locator('.react-flow__node').filter({hasText:'Independent note'});
  const choosePair=async()=>{
   await page.evaluate(()=>editorProof.a.Select([],[]));
   await page.waitForFunction(()=>!document.querySelector('.react-flow__node.selected'));
   await source.click({position:{x:20,y:18}});
   await target.click({position:{x:20,y:18},modifiers:['Shift']});
   await page.waitForFunction(()=>editorProof.exact(editorProof.a.Inspect().selection.nodes,[7,'7']));
  };
  const original=()=>page.evaluate(()=>editorProof.exact(editorProof.a.Save(),editorProof.original));
  const undoOriginal=async()=>{
   await button('Undo').click();
   if(!await original())throw Error('Undo changed the original record');
  };
  const copyProof=()=>page.evaluate(()=>{
   const {a,flow,original,exact}=editorProof,d=a.Save();
   if(!exact({...d,nodes:d.nodes.slice(0,4),edges:d.edges.slice(0,1)},original)||a.flow!==flow||
      d.nodes.length!==6||d.edges.length!==2)throw Error('Copy changed the original graph');
   const [s,t]=d.nodes.slice(4),e=d.edges[1],first=original.nodes[0].NodeParams;
   const dx=s.NodeParams.x-first.x,dy=s.NodeParams.y-first.y;
   const normalized=(node,index)=>({...node,id:original.nodes[index].id,
    NodeParams:{...node.NodeParams,x:node.NodeParams.x-dx,y:node.NodeParams.y-dy}});
   if(e.source!==s.id||e.target!==t.id||!exact(normalized(s,0),original.nodes[0])||!exact(normalized(t,1),original.nodes[1]))
    throw Error('Copied identities or positions are inconsistent');
   const {waypoints,...settings}=e.EdgeParams;
   if(!exact({...e,id:'supplied',source:7,target:'7',EdgeParams:{...settings,waypoints:waypoints.map(([x,y])=>[x-dx,y-dy])}},original.edges[0]))
    throw Error('Copied connection altered typed fields or route pins');
   return [dx,dy];
  });
  await choosePair();
  await page.keyboard.press('Control+c');
  if(!await original())throw Error('Copy edited the native document');
  await button('Paste').click();
  await page.waitForFunction(()=>editorProof.a.Save().nodes.length===6);
  const pasted=await copyProof();
  await undoOriginal();
  await choosePair();
  await button('Duplicate').click();
  await page.waitForFunction(()=>editorProof.a.Save().nodes.length===6);
  const duplicated=await copyProof();
  await undoOriginal();
  await choosePair();
  await button('Group').click();
  await page.waitForFunction(()=>editorProof.a.Save().nodes.length===5);
  const grouped=await page.evaluate(()=>{
   const {a,original,exact}=editorProof,d=a.Save(),group=d.nodes.find(n=>n.NodeParams.shape==='group');
   if(!group||!exact(d.edges,original.edges))throw Error('Grouping changed the supplied route');
   const world=(node,index)=>{
    const g=node.NodeParams,p=group.NodeParams;
    if(g.parent!==group.id)throw Error('Selected object did not enter the group');
    return {...node,NodeParams:{...g,parent:null,x:g.x+p.x,y:g.y+p.y}};
   };
   if(!exact(world(d.nodes.find(n=>n.id===7),0),original.nodes[0])||!exact(world(d.nodes.find(n=>n.id==='7'),1),original.nodes[1]))
    throw Error('Grouping changed the world positions');
   if(!exact(d.nodes.filter(n=>n.id==='peer'||n.id==='outside'),original.nodes.slice(2)))
    throw Error('Grouping changed an unrelated node');
   editorProof.grouped=d;
   return group.id;
  });
  await button('Ungroup').click();
  if(!await original())throw Error('Ungroup did not restore the original records');
  await button('Undo').click();
  if(!await page.evaluate(()=>editorProof.exact(editorProof.grouped,editorProof.a.Save())))throw Error('Grouped undo drift');
  await button('Redo').click();
  if(!await original())throw Error('Ungroup redo drift');

  await source.click({position:{x:20,y:18}});
  const sourceBox=await source.boundingBox();
  await page.mouse.move(sourceBox.x+20,sourceBox.y+18);
  await page.mouse.down();
  await page.mouse.move(sourceBox.x+60,sourceBox.y+18,{steps:8});
  await page.locator('.de-guide-y').first().waitFor({state:'visible'});
  await page.locator('[data-de-mount]').screenshot({path:'guide-'+host+'.png'});
  await page.mouse.up();
  await page.waitForFunction(()=>editorProof.a.Save().nodes[0].NodeParams.x===100);
  const snapped=await page.evaluate(()=>{
   const {a,original,exact}=editorProof,d=a.Save();
   return exact({...d,nodes:[{...d.nodes[0],NodeParams:{...d.nodes[0].NodeParams,x:60}},...d.nodes.slice(1)]},original);
  });
  if(!snapped)throw Error('Snapped move changed another supplied record');
  await undoOriginal();

  await target.click({position:{x:20,y:18}});
  await page.getByText('Align & layers',{exact:true}).click();
  await button('Bring selection to front').click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>editorProof.a.Save().nodes[1].NodeParams.z_index===3);
  const front=await page.evaluate(()=>{
   const nodes=[...document.querySelectorAll('.react-flow__node')];
   const a=nodes.find(n=>n.textContent.includes('Filtered signal')).getBoundingClientRect();
   const b=nodes.find(n=>n.textContent.includes('Independent note')).getBoundingClientRect();
   const x=(Math.max(a.left,b.left)+Math.min(a.right,b.right))/2;
   const y=(Math.max(a.top,b.top)+Math.min(a.bottom,b.bottom))/2;
   return document.elementFromPoint(x,y)?.closest('.react-flow__node')?.textContent.includes('Filtered signal');
  });
  if(!front)throw Error('The new authored layer did not affect the visible overlap');
  await undoOriginal();
  await page.getByText('Align & layers',{exact:true}).click();

  await independent.click({position:{x:125,y:45}});
  await page.getByRole('combobox',{name:'Change shape',exact:true}).selectOption('input-output');
  await page.waitForFunction(()=>document.querySelector('[data-stencil="input-output"]'));
  const shape=await page.evaluate(()=>{
   const {a,original,exact}=editorProof,d=a.Save();
   return exact({...d,nodes:d.nodes.map((n,i)=>i===2?{...n,NodeParams:{...n.NodeParams,shape:original.nodes[i].NodeParams.shape}}:n)},original);
  });
  if(!shape)throw Error('Shape replacement changed unrelated geometry');
  await undoOriginal();

  await button('Connection caption: Signal trace').click();
  await button('Properties').click();
  const inspector=page.locator('aside.de-inspector');
  await inspector.getByRole('combobox',{name:'arrowhead',exact:true}).selectOption('circle');
  await inspector.getByRole('button',{name:'Apply properties',exact:true}).click();
  await page.waitForFunction(()=>editorProof.a.Save().edges[0].EdgeParams.arrowhead==='circle');
  const arrow=await page.evaluate(()=>{
   const {a,original,exact}=editorProof,d=a.Save(),e=d.edges[0];
   const expected={...original,EditorParams:{...original.EditorParams,inspector:true},edges:[{...original.edges[0],EdgeParams:{...original.edges[0].EdgeParams,arrowhead:'circle'}}]};
   if(!exact(d,expected))throw Error('Changing arrowhead damaged the native connector');
   const svg=new DOMParser().parseFromString(a.Export('svg'),'image/svg+xml');
   return !!svg.querySelector('marker circle')&&!!svg.querySelector('[data-node-id="7"]');
  });
  if(!arrow)throw Error('Native SVG lost its arrowhead or typed object');
  await button('Properties').click();
  await page.waitForFunction(()=>editorProof.a.Save().EditorParams.inspector===false);
  await choosePair();
  await button('Group').click();
  await page.waitForFunction(()=>editorProof.a.Save().nodes.length===5);
  await page.evaluate(()=>{editorProof.final=editorProof.a.Save();});
  await page.locator('[data-de-mount]').screenshot({path:'editor-final-'+host+'.png'});
  const download=page.waitForEvent('download');
  await button('Save').click();
  const name='editor-browser-'+host+'.json';
  await (await download).saveAs(name);
  await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(name);
  await page.waitForFunction(()=>editorProof.a.Inspect().history.undo===0);
  if(!await page.evaluate(()=>editorProof.a.flow===editorProof.flow&&editorProof.exact(editorProof.a.Save(),editorProof.final)))
   throw Error('Professional edit did not reopen exactly');
  rows.push({host,width,pasted,duplicated,grouped:true,ungrouped:true,guide:true,snapped:true,front,shape,arrow,exactReopen:true});
 }
 return rows;
}
