async page=>{
 const base=new URL(page.url()).origin,results=[];
 await page.setViewportSize({width:1440,height:940});
 const state=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
 for(const variant of ['baseline','candidate']){
  for(const task of ['add-shape','change-shape','duplicate','group','align','connect','save-open','export-svg']){
   await page.goto(base+'/phase2/ux-'+variant+'.html');
   await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
   await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
   const before=await state(),button=name=>page.getByRole('button',{name,exact:true});
   const node=label=>page.locator('.react-flow__node').filter({hasText:label});
   let actions=0,focus=null,file=null;
   const start=Date.now();
   const click=async(target,opts)=>{await target.click(opts);actions++;};
   const choose=async(target,value)=>{await target.selectOption(value);actions++;};
   if(task==='add-shape'){
    await click(button('Create document'));
   }else if(task==='change-shape'){
    await click(node('Review request'));
    await choose(page.getByLabel('Change shape',{exact:true}),'diamond');
   }else if(task==='duplicate'){
    await click(node('Review request'));
    await click(button('Duplicate'));
   }else if(task==='group'||task==='align'){
    await click(node('Submit request'));
    await click(node('Review request'),{modifiers:['Shift']});
    if(task==='group')await click(button('Group'));
    else {
     await click(page.locator('summary').filter({hasText:/^Align & layers$/}));
     await click(button('Align left'));
    }
   }else if(task==='connect'){
    await click(button('Add connection'));
    focus=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent);
    await choose(page.getByLabel('Connection source',{exact:true}),{label:'Submit request / string request'});
    await choose(page.getByLabel('Connection target',{exact:true}),{label:'Record approval / string approved'});
    await choose(page.getByLabel('Connection routing',{exact:true}),'orthogonal');
    await click(button('Create connection'));
   }else if(task==='save-open'){
    const dl=page.waitForEvent('download');
    await click(button('Save'));
    const download=await dl;
    const name='ux-'+variant+'-saved.json';
    await download.saveAs(name);
    await click(button('Add node'));
    await page.getByLabel('Open diagram file',{exact:true}).setInputFiles(name);actions++;
    await page.waitForFunction(count=>document.querySelector('[data-de-mount]').diagramEngine.Save().nodes.length===count,before.nodes.length);
    file=download.suggestedFilename();
   }else{
    await choose(page.getByLabel('Export format',{exact:true}),'svg');
    const dl=page.waitForEvent('download');
    await click(button('Export'));
    const download=await dl;
    await download.saveAs('ux-'+variant+'.svg');
    file=download.suggestedFilename();
   }
   const elapsed=Date.now()-start,after=await state();
   const nodesAdded=after.nodes.length-before.nodes.length,edgesAdded=after.edges.length-before.edges.length;
   const positionChanges=before.nodes.filter(n=>{
    const p=after.nodes.find(item=>item.id===n.id)?.NodeParams;
    return !p||p.x!==n.NodeParams.x||p.y!==n.NodeParams.y||p.parent!==n.NodeParams.parent;
   }).length;
   const guards={
    'add-shape':()=>nodesAdded===1&&after.nodes.at(-1).NodeParams.shape==='document',
    'change-shape':()=>after.nodes.find(n=>n.id==='review').NodeParams.shape==='diamond'&&edgesAdded===0,
    duplicate:()=>nodesAdded===1,
    group:()=>nodesAdded===1&&after.nodes.filter(n=>n.NodeParams.parent===after.nodes.find(item=>item.NodeParams.shape==='group').id).length===2,
    align:()=>after.nodes.find(n=>n.id==='request').NodeParams.x===after.nodes.find(n=>n.id==='review').NodeParams.x,
    connect:()=>edgesAdded===1&&after.edges.at(-1).source==='request'&&after.edges.at(-1).target==='approved',
    'save-open':()=>file?.endsWith('.json')&&JSON.stringify(after)===JSON.stringify(before),
    'export-svg':()=>file?.endsWith('.svg')&&JSON.stringify(after)===JSON.stringify(before)
   };
   if(!guards[task]())throw Error(JSON.stringify({variant,task,nodesAdded,edgesAdded,file}));
   results.push({variant,task,actions,wallMs:elapsed,nodesAdded,edgesAdded,positionChanges,focus,file,corrections:0,errors:0});
  }
 }
 return results;
}
