async page=>{
 const base=new URL('.',page.url()).href,records=[];
 const button=name=>page.getByRole('button',{name,exact:true});
 const state=()=>page.evaluate(()=>study.api.Save());
 const ready=()=>page.waitForFunction(()=>document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
 const pair=async action=>{
  await action('Select source',()=>page.getByRole('group',{name:'Source signal',exact:true}).click({position:{x:20,y:18}}));
  await action('Extend selection',()=>page.getByRole('group',{name:'Filtered signal',exact:true}).click({position:{x:20,y:18},modifiers:['Shift']}));
  await page.waitForFunction(()=>study.api.Inspect().selection.nodes.length===2);
 };
 const tasks=[
  ['find cloud','candidate-paper',390,async(action,source)=>{
   const cloud=button('Create cloud');
   if(source==='candidate')await action('Enter Cloud in Find a shape',()=>page.getByRole('searchbox',{name:'Find a shape'}).fill('Cloud'));
   else await action('Scroll palette to Cloud',()=>cloud.scrollIntoViewIfNeeded());
   await action('Create Cloud',()=>cloud.click());
   await page.locator('[data-stencil=cloud]').waitFor({state:'visible'});
   return (await state()).nodes.at(-1).NodeParams.shape==='cloud';
  }],
  ['start from template','empty',820,async action=>{
   await action('Open starter chooser',()=>button('Start from template').click());
   await action('Choose pipeline',()=>page.getByRole('combobox',{name:'Template',exact:true}).selectOption('pipeline'));
   await page.getByRole('img',{name:'Prepared data pipeline',exact:true}).evaluate(image=>image.decode());
   await action('Apply pipeline',()=>button('Use template').click());
   await page.waitForFunction(()=>study.api.Save().nodes.length===4);
   const d=await state();
   return d.metadata.template==='pipeline'&&d.edges.length===3;
  }],
  ['copy a connected pair','editor-python',1440,async action=>{
   await pair(action);
   await action('Copy selection',()=>button('Copy').click());
   await action('Paste selection',()=>button('Paste').click());
   await page.waitForFunction(()=>study.api.Save().nodes.length===6);
   const d=await state();
   return d.edges.length===2&&d.edges[1].source===d.nodes[4].id&&d.edges[1].target===d.nodes[5].id;
  }],
  ['group and ungroup','editor-python',1440,async action=>{
   await pair(action);
   await action('Group selection',()=>button('Group').click());
   await page.waitForFunction(()=>study.api.Save().nodes.length===5);
   await action('Ungroup selection',()=>button('Ungroup').click());
   await page.waitForFunction(()=>study.api.Save().nodes.length===4);
   return await page.evaluate(()=>study.exact(study.before,study.api.Save()));
  }],
  ['resize through the inspector','editor-python',1440,async action=>{
   await action('Select source',()=>page.getByRole('group',{name:'Source signal',exact:true}).click({position:{x:20,y:18}}));
   await action('Show Properties',()=>button('Properties').click());
   const inspector=page.locator('aside.de-inspector');
   await action('Enter width 150',()=>inspector.getByRole('spinbutton',{name:'width',exact:true}).fill('150'));
   await action('Apply properties',()=>inspector.getByRole('button',{name:'Apply properties',exact:true}).click());
   await page.waitForFunction(()=>study.api.Save().nodes[0].NodeParams.width===150);
   return await page.evaluate(()=>Object.is(study.api.Save().nodes[0].metadata.zero,-0));
  }],
  ['change connector arrowhead','editor-python',1440,async action=>{
   await action('Select connector caption',()=>button('Connection caption: Signal trace').click());
   await action('Show Properties',()=>button('Properties').click());
   const inspector=page.locator('aside.de-inspector');
   await action('Choose circle arrowhead',()=>inspector.getByRole('combobox',{name:'arrowhead',exact:true}).selectOption('circle'));
   await action('Apply properties',()=>inspector.getByRole('button',{name:'Apply properties',exact:true}).click());
   await page.waitForFunction(()=>study.api.Save().edges[0].EdgeParams.arrowhead==='circle');
   return await page.evaluate(()=>!!new DOMParser().parseFromString(study.api.Export('svg'),'image/svg+xml').querySelector('marker circle'));
  }],
  ['arrange around a fixed input','candidate-source',1440,async action=>{
   await action('Fit workspace',()=>button('Fit').click());
   await page.waitForFunction(()=>study.api.Inspect().revision>0);
   await action('Select fixed input',()=>page.getByRole('group',{name:'anchor',exact:true}).click());
   await action('Open layout actions',()=>page.getByText('Align & layers',{exact:true}).click());
   await action('Arrange around selection',()=>button('Arrange around selection').click());
   await page.waitForFunction(()=>study.api.Save().nodes[2].NodeParams.y!==study.before.nodes[2].NodeParams.y);
   return await page.evaluate(()=>{
    const d=study.api.Save(),before=study.before,a=before.nodes[2].NodeParams,b=d.nodes[2].NodeParams;
    const dx=b.x-a.x,dy=b.y-a.y;
    const pins=before.edges[0].EdgeParams.waypoints.map(([x,y])=>[dx?x+dx:x,dy?y+dy:y]);
    return study.exact(d.nodes[1],before.nodes[1])&&study.exact(d.edges[0].EdgeParams.waypoints,pins);
   });
  }],
  ['save and reopen the typed graph','editor-python',820,async(action,source)=>{
   const download=page.waitForEvent('download');
   await action('Save diagram',()=>button('Save').click());
   const path='study-'+source+'.json';
   await (await download).saveAs(path);
   await action('Change the current view',()=>button('Fit').click());
   await page.waitForFunction(()=>study.api.Inspect().revision>0);
   await action('Choose saved file',()=>page.getByLabel('Open diagram file',{exact:true}).setInputFiles(path));
   await page.waitForFunction(()=>study.exact(study.api.Save().ViewportParams,study.before.ViewportParams));
   return await page.evaluate(()=>study.exact(study.before,study.api.Save()));
  }]
 ];
 for(const [task,file,width,workflow] of tasks)for(const source of ['parent','candidate']){
  await page.setViewportSize({width,height:width===390?520:940});
  await page.goto(base+'studies/'+source+'/'+file+'.html');
  await ready();
  await page.evaluate(()=>{
   const api=document.querySelector('[data-de-mount]').diagramEngine;
   const exact=(a,b)=>Object.is(a,b)||(a&&b&&typeof a==='object'&&typeof b==='object'&&
    Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
   window.study={api,before:api.Save(),flow:api.flow,exact};
  });
  const actions=[],started=Date.now();
  const action=async(name,run)=>{const at=Date.now();await run();actions.push({name,ms:Date.now()-at});};
  const success=await workflow(action,source);
  const wall=Date.now()-started;
  if(!await page.evaluate(()=>study.flow===study.api.flow))throw Error('Remounted during '+task);
  if(!success&&!(source==='parent'&&task==='arrange around a fixed input'))throw Error('Task outcome differed: '+task+' '+source);
  records.push({task,source,width,actions,wall,success,corrections:0});
 }
 return records;
}
