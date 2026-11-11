async page=>{
 const rows=[];
 for(const name of ['sparse','dense','nested','hub']){
  await page.setViewportSize({width:1440,height:1000});
  const start=Date.now();
  await page.goto(new URL('/scale91/'+name+'.html',page.url()).href);
  await page.bringToFront();
  await page.locator('[data-de-node]').first().waitFor({timeout:60000});
  const wall=Date.now()-start;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const heap=(await cdp.send('Runtime.getHeapUsage')).usedSize;
  await cdp.detach();
  const initial=await page.evaluate(()=>{
   const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine,before=a.Save();
   window.scale91={a,flow:a.flow,before};
   return {nodes:before.nodes.length,edges:before.edges.length,visibleNodes:root.querySelectorAll('[data-de-node]').length,visibleEdges:root.querySelectorAll('.react-flow__edge-path').length,last:before.nodes.at(-1).label};
  });
  if(initial.nodes!==10000||initial.visibleNodes>=initial.nodes)throw Error('Native counts or viewport culling');
  const startInteraction=Date.now();
  await page.locator('.de-reader-content > summary').click();
  await page.getByRole('searchbox',{name:'Find diagram content'}).fill(initial.last);
  await page.getByRole('button',{name:initial.last,exact:true}).click();
  const target=page.locator('.react-flow__node').filter({hasText:initial.last});
  await target.waitFor();
  await target.focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem',{name:'Edit label',exact:true}).click();
  const field=page.getByRole('dialog').getByRole('textbox');
  if(await field.inputValue()!==initial.last)throw Error('Wrong focused record');
  await field.fill('Reviewed distant node');
  await field.press('Control+Enter');
  await page.locator('[data-de-node]').filter({hasText:'Reviewed distant node'}).waitFor();
  const interactionDriverWallMs=Date.now()-startInteraction;
  const result=await page.evaluate(()=>{
   const {a,flow,before}=window.scale91,after=a.Save(),target=after.nodes.at(-1);
   const exact=(x,y)=>Object.is(x,y)||(x&&y&&typeof x==='object'&&typeof y==='object'&&Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&exact(x[k],y[k])));
   if(a.flow!==flow||target.label!=='Reviewed distant node'||!exact(before.nodes.slice(0,-1),after.nodes.slice(0,-1))||!exact(before.edges,after.edges)||!exact(before.nodes.at(-1).metadata,target.metadata))throw Error('Unrelated native values changed');
   if(!Object.is(target.metadata.zero,-0)||target.metadata.ulp!==1.0000000000000002)throw Error('Supplied binary64 drift');
   a.Undo();if(a.Save().nodes.at(-1).label!==before.nodes.at(-1).label)throw Error('Undo failed');
   a.Redo();const saved=a.Save();a.Open(saved);
   if(!exact(saved,a.Save())||a.flow!==flow)throw Error('Reopen changed native values or instance');
   return {nativeExact:true,allCompanions:true,signedZero:true,ulp:true,keyboardEdit:true,undoRedo:true,reopen:true,sameFlow:true};
  });
  await page.screenshot({path:'scale91-'+name+'-focused.png'});
  rows.push({name,...initial,openDriverWallMs:wall,heapAfterGC:heap,interactionDriverWallMs,...result});
 }
 return rows;
}
