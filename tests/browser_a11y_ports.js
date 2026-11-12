async page => {
 const assert=(value,message)=>{if(!value)throw Error(message);};
 const version=await page.evaluate(()=>window.axe?.version||'');
 assert(version==='4.10.3','axe-core 4.10.3 must be loaded before this driver, found '+version);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 const expected={
  'Prepared source':['Input port __target (untyped)','Output port __source (untyped)','Output port readings : Observation'],
  'Validate':['Input port __target (untyped)','Output port __source (untyped)','Input port sample : Observation','Output port result : Validated','Bidirectional port note (untyped)'],
  'Report':['Input port __target (untyped)','Output port __source (untyped)','Input port finding (untyped)']
 };
 const themes=[
  {name:'paper',patch:{mode:'paper',muted:null,node_background:null,background:null,foreground:null,accent:null,grid_color:null,selection_color:null,font_family:'Inter,system-ui,sans-serif'}},
  {name:'ink',patch:{mode:'ink',muted:null,node_background:null,background:null,foreground:null,accent:null,grid_color:null,selection_color:null,font_family:'Inter,system-ui,sans-serif'}},
  {name:'host',patch:{mode:'paper',muted:'#627580',node_background:'#ffffff',background:'#f4f7fb',foreground:'#183442',accent:'#087f8c',grid_color:'#d8e1e8',selection_color:'#087f8c',font_family:'Georgia, serif'}}
 ];
 const scans=[];
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:width===390?800:900});
  for(const mode of ['author','reader']){
   for(const theme of themes){
    let shown=0;
    for(let attempt=0;attempt<8&&shown!==3;attempt++){
     await page.evaluate(({mode,patch,width})=>{
      const api=document.querySelector('[data-de-mount]').diagramEngine;
      api.Update({ThemeParams:{...api.Save().ThemeParams,...patch}});
      api.Mode(mode);
      api.flow.setViewport({x:8,y:8,zoom:width>=800?1:.6});
     },{mode,patch:theme.patch,width});
     shown=await page.evaluate(()=>[...document.querySelectorAll('[data-de-node]')].filter(node=>node.getBoundingClientRect().width>0).length);
     if(shown!==3)await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    }
    if(shown!==3)throw Error('Visible nodes '+shown+' at '+width+' '+mode+' '+theme.name);
    const scan=await page.evaluate(async expected=>{
     const app=document.querySelector('.de-app');
     const run=await window.axe.run(app,{resultTypes:['violations']});
     const violations=run.violations.map(item=>({id:item.id,impact:item.impact,nodes:item.nodes.length,targets:item.nodes.slice(0,4).map(node=>node.target.join(' '))}));
     const handles=[...app.querySelectorAll('.react-flow__handle')];
     const handleIds=handles.map(handle=>handle.getAttribute('data-nodeid')+':'+handle.getAttribute('data-handleid'));
     const articles=[...app.querySelectorAll('article[data-de-node]')].map(article=>{
      const described=document.getElementById(article.getAttribute('aria-describedby'));
      return {name:article.getAttribute('aria-label'),description:[...described.querySelectorAll('span')].map(span=>span.textContent),titles:[...article.querySelectorAll('.react-flow__handle')].map(handle=>handle.getAttribute('title'))};
     });
     const link=app.querySelector('.react-flow__attribution a');
     const box=app.querySelector('.react-flow__attribution');
     const status=app.querySelector('.de-status');
     const color=getComputedStyle(link),paint=getComputedStyle(box),root=getComputedStyle(app);
     const channel=value=>{const match=value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);return match?match.slice(1,5).map(Number):null;};
     const linear=value=>{const channelValue=value/255;return channelValue<=0.04045?channelValue/12.92:((channelValue+0.055)/1.055)**2.4;};
     const luminance=rgb=>0.2126*linear(rgb[0])+0.7152*linear(rgb[1])+0.0722*linear(rgb[2]);
     const fg=channel(color.color),bg=channel(paint.backgroundColor);
     const opaque=bg[3]===undefined||Number.isNaN(bg[3])?1:bg[3];
     const ratio=(Math.max(luminance(fg),luminance(bg))+0.05)/(Math.min(luminance(fg),luminance(bg))+0.05);
     return {
      violations,
      handles:handles.length,handleIds,
      labelledHandles:handles.filter(handle=>handle.hasAttribute('aria-label')).length,
      articles,
      attribution:{text:link.textContent,name:link.getAttribute('aria-label'),visible:link.getClientRects().length>0&&color.display!=='none'&&color.visibility!=='hidden',color:color.color,background:paint.backgroundColor,opacity:opaque,ratio,muted:root.getPropertyValue('--de-muted').trim(),node:root.getPropertyValue('--de-node').trim(),font:root.fontFamily},
      status:{tag:status.tagName,role:status.getAttribute('role'),live:status.getAttribute('aria-live'),text:status.textContent}
     };
    },expected);
    assert(!scan.violations.length,'axe violations at '+width+' '+mode+' '+theme.name+': '+JSON.stringify(scan.violations));
    assert(scan.labelledHandles===0,'Handle kept aria-label at '+width+' '+mode+' '+theme.name);
    assert(scan.handles>=11,'Missing port handles at '+width+' '+mode+' '+theme.name+': '+scan.handles+' '+scan.handleIds.join(','));
    assert(scan.attribution.visible&&scan.attribution.text==='React Flow'&&scan.attribution.name.includes('React Flow'),'Attribution lost its visible React Flow name');
    assert(scan.attribution.opacity===1&&scan.attribution.ratio>=4.5,'Attribution contrast '+scan.attribution.ratio+' on '+theme.name);
    assert(scan.status.tag==='DIV'&&scan.status.role==='status'&&scan.status.live==='polite'&&scan.status.text.includes('3 nodes'),'Status region is not a polite status');
    for(const article of scan.articles){
     const ports=expected[article.name];
     assert(ports,'Unexpected node '+article.name);
     for(const text of ports)assert(article.description.includes(text),'Missing port description '+text+' on '+article.name);
    }
    scans.push({width,mode,theme:theme.name,violations:scan.violations.length,ratio:scan.attribution.ratio,color:scan.attribution.color,background:scan.attribution.background,muted:scan.attribution.muted,node:scan.attribution.node,font:scan.attribution.font,handles:scan.handles});
   }
  }
 }
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;api.Mode('author');api.Update({ThemeParams:{...api.Save().ThemeParams,mode:'paper',muted:null,node_background:null,background:null,foreground:null,accent:null,grid_color:null,selection_color:null,font_family:'Inter,system-ui,sans-serif'}});return api.Fit();});
 await page.waitForFunction(()=>document.querySelector('article[aria-label="Validate"]'));
 const session=await page.context().newCDPSession(page);
 await session.send('Accessibility.enable');
 const tree=await session.send('Accessibility.getFullAXTree');
 await session.detach();
 const node=tree.nodes.find(item=>item.role?.value==='article'&&item.name?.value==='Validate');
 const description=node?.description?.value||'';
 const byId=new Map(tree.nodes.map(item=>[item.nodeId,item]));
 const textOf=item=>[item?.name?.value||'',...(item?.childIds||[]).flatMap(id=>textOf(byId.get(id)))].join(' ');
 const status=tree.nodes.find(item=>item.role?.value==='status'&&textOf(item).includes('revision'));
 assert(description.includes('Input port sample : Observation')&&description.includes('Output port result : Validated')&&description.includes('Bidirectional port note (untyped)'),'Accessibility tree lost the port description: '+description);
 assert(status?.role?.value==='status','Status was not exposed');
 const live=status.properties?.find(item=>item.name==='live')?.value?.value;
 assert(live==='polite','Status live is '+JSON.stringify(status.properties));
 return {axe:'4.10.3',scans,tree:{name:node.name.value,description,statusRole:status.role.value,statusLive:live,statusText:textOf(status)}};
}
