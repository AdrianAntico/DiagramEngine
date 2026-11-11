async page => {
 const rows = [];
 for (const host of ['candidate','rcandidate']) {
  for (const mode of ['reader','author']) {
   for (const width of [1440,768,390]) {
    await page.setViewportSize({width,height:850});
    await page.goto(new URL('/'+host+'/'+mode+'.html',page.url()).href);
    await page.waitForFunction(() => document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
    await page.evaluate(() => {
     const api = document.querySelector('[data-de-mount]').diagramEngine;
     window.focusWitness = {api,flow:api.flow,before:api.Save(),trusted:0};
     document.addEventListener('keydown', e => {
      if (e.isTrusted && e.key==='Enter' && e.target.closest('.de-reader-list')) focusWitness.trusted++;
     });
    });
    await page.locator('.de-reader-content > summary').press('Enter');
    const search = page.getByRole('searchbox',{name:'Find diagram content'});
    for (const [label,kind,id] of [['Measured input','node',1],['Reviewed output','node','1'],['Verification','edge','reviewed']]) {
     await search.fill(label);
     await page.locator('.de-reader-list').getByRole('button',{name:label,exact:true}).press('Enter');
     await page.waitForFunction(({kind,id}) => {
      const active = document.activeElement, chosen = focusWitness.api.Inspect().selection[kind+'s'];
      return active.matches('.react-flow__'+kind) && chosen.length===1 && Object.is(chosen[0],id);
     },{kind,id},{timeout:5000});
    }
    if (JSON.stringify(await page.locator('.de-explorer-endpoints small').allTextContents())!==JSON.stringify(['number 1','string 1']))
     throw Error('Explorer must distinguish typed endpoints');
    const result = await page.evaluate(() => {
     const {api,flow,before,trusted}=focusWitness,after=api.Save(),target=document.activeElement;
     const exact=(a,b)=>Object.is(a,b)||(a&&b&&typeof a==='object'&&typeof b==='object'&&
       Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
     return {trusted,sameInstance:api.flow===flow,records:exact(before.nodes,after.nodes)&&exact(before.edges,after.edges),
      readerExact:api.Inspect().mode!=='reader'||exact(before,after),
      overflow:document.documentElement.scrollWidth>innerWidth,
      name:document.getElementById(target.getAttribute('aria-labelledby'))?.textContent};
    });
    if(result.trusted!==3||!result.sameInstance||!result.records||!result.readerExact||result.overflow||result.name!=='Verification')
     throw Error(JSON.stringify({host,mode,width,result}));
    if(mode==='reader'&&width===390) await page.screenshot({path:host+'-explorer-phone.png'});
    rows.push({host,mode,width,...result});
   }
  }
 }
 return rows;
}
