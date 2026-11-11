async page=>{
 const rows=[];
 for(const build of ['baseline','qualified']){
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(new URL('/'+build+'/5000-2.html',page.url()).href);
  await page.bringToFront();
  await page.getByRole('button',{name:'Properties',exact:true}).click();
  const node=page.locator('.react-flow__node').filter({hasText:'Supplied 0'}).first();
  await node.click();
  const panel=page.getByRole('complementary',{name:'Diagram inspector'});
  await panel.getByText('NodeStyleParams',{exact:true}).click();
  const field=panel.getByRole('spinbutton',{name:'font_size',exact:true});
  const apply=panel.getByRole('button',{name:'Apply properties',exact:true});
  const samples=[];
  await page.evaluate(()=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine;
   window.style91={a,flow:a.flow,before:a.Save()};
  });
  for(let i=-2;i<12;i++){
   const size=i%2===0?21:16;
   await field.fill(String(size));
   await page.evaluate(size=>{
    const item=[...document.querySelectorAll('[data-de-node]')].find(n=>n.dataset.deNode===JSON.stringify('n0'));
    window.style91.sample=new Promise(resolve=>{
     const click=e=>{
      if(e.target.closest('button')?.textContent!=='Apply properties')return;
      document.removeEventListener('click',click,true);
      const started=performance.now(),observer=new MutationObserver(()=>{
       if(item.style.fontSize!==size+'px')return;
       observer.disconnect();
       const dom=performance.now()-started;
       requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({dom,frames:performance.now()-started})));
      });
      observer.observe(item,{attributes:true,attributeFilter:['style']});
     };
     document.addEventListener('click',click,true);
    });
   },size);
   await apply.click();
   const result=await page.evaluate(()=>style91.sample);
   if(i>=0)samples.push(result);
  }
  const exact=await page.evaluate(()=>{
   const {a,flow,before}=window.style91,after=a.Save();
   const font=after.nodes[0].NodeStyleParams.font_size;
   after.nodes[0].NodeStyleParams.font_size=before.nodes[0].NodeStyleParams.font_size;
   return font===16&&JSON.stringify(after.nodes)===JSON.stringify(before.nodes)&&JSON.stringify(after.edges)===JSON.stringify(before.edges)&&a.flow===flow;
  });
  if(!exact)throw Error('Properties edit changed unrelated values');
  const percentile=key=>samples.map(s=>s[key]).toSorted((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
  rows.push({build,samples,domP95:percentile('dom'),twoFrameP95:percentile('frames'),exact});
 }
 return rows;
}
