async page=>{
 const base=new URL(page.url()).origin,results=[];
 await page.setViewportSize({width:1440,height:940});
 for(const file of ['split-merge-baseline','split-merge']){
  await page.goto(base+'/phase2/'+file+'.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  const trigger=page.getByRole('button',{name:'Add connection',exact:true});
  await trigger.focus();
  const start=Date.now();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog',{name:'Create connection',exact:true}).waitFor();
  const focus=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent);
  results.push({file,keyboardActions:1,focus,dialogVisibleMs:Date.now()-start});
 }
 if(results[0].focus!=='Add connection'||results[1].focus!=='Connection source')
  throw Error(JSON.stringify(results));
 for(const name of ['onboarding','service']){
  await page.goto(base+'/phase2/'+name+'-arranged.html');
  await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Fit());
  await page.locator('[data-de-mount]').screenshot({path:name+'-arranged.png'});
 }
 return results;
}
