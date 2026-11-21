const assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const {mkdtemp,writeFile}=require('node:fs/promises');
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const [release,evidence]=process.argv.slice(2);
if(!release||!evidence)throw Error('Use PORTABLE EXTERNAL_EVIDENCE');
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),'night-mode-')),profile=join(folder,'profile');
 const launch=()=>_electron.launch({executablePath:resolve(release,'DiagramEngine Studio.exe'),args:['--studio-background'],cwd:folder,env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:profile},timeout:15000});
 let app=await launch();let guard=setTimeout(()=>app.process().kill(),65000);guard.unref();
 const hidden=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(w=>!w.isVisible()));
 try{
  let page=await app.firstWindow();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);assert.ok(await hidden());
  await page.evaluate(()=>{window.confirm=()=>true;});
  await app.evaluate(({BrowserWindow,dialog},file)=>{BrowserWindow.getAllWindows()[0].setContentSize(1300,900);dialog.showMessageBox=async()=>({response:1});dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},join(folder,'night-mode.destudio'));
  const night=page.getByRole('button',{name:'Night mode',exact:true});assert.ok(await night.isVisible());assert.equal(await night.evaluate(el=>el.closest('#project-menu')),null);
  await page.getByRole('button',{name:'Code',exact:true}).click();
  await page.getByRole('button',{name:'Generate from diagram',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('Diagram('));
  if(await night.getAttribute('aria-pressed')==='true')await night.click();
  await page.getByRole('button',{name:'Save project',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#project-save-state').textContent==='Saved');
  const hostBefore=await page.evaluate(()=>window.studio.state());assert.equal(hostBefore.dirty,false);
  const before=await page.evaluate(()=>({native:document.querySelector('#diagram').diagramEngine.Code('python'),source:document.querySelector('.cm-content').textContent}));
  await night.focus();await night.press('Space');await page.waitForFunction(()=>document.documentElement.dataset.appearance==='dark');
  const nativeAppearance=await app.evaluate(({nativeTheme})=>new Promise(resolve=>{
   if(nativeTheme.themeSource==='dark')resolve('dark');else nativeTheme.once('updated',()=>resolve(nativeTheme.themeSource));
  }));assert.equal(nativeAppearance,'dark');
  assert.equal(await night.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await page.evaluate(()=>({native:document.querySelector('#diagram').diagramEngine.Code('python'),source:document.querySelector('.cm-content').textContent})),before);
  const hostAfter=await page.evaluate(()=>window.studio.state());assert.equal(hostAfter.dirty,false);assert.equal(hostAfter.token,hostBefore.token);assert.equal(hostAfter.project,hostBefore.project);
  const refusal=await page.evaluate(async()=>{try{await window.studio.appearance('unrecognized');return null;}catch(e){return e.message;}});assert.match(refusal,/dark or light/);
  assert.equal(await app.evaluate(({nativeTheme})=>nativeTheme.themeSource),'dark');
  const colors=await page.evaluate(()=>{
   const lum=rgb=>{const v=rgb.match(/[\d.]+/g).slice(0,3).map(x=>{x=Number(x)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
   const selectors=['.project','#code-pane','.cm-editor','.cm-gutters','#diagram .de-tools','#diagram .de-properties'];
   return selectors.map(selector=>{const style=getComputedStyle(document.querySelector(selector)),a=lum(style.color),b=lum(style.backgroundColor);return {selector,foreground:style.color,background:style.backgroundColor,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),dark:lum(style.backgroundColor)<.1};});
  });
  for(const row of colors){assert.ok(row.dark,row.selector+' remains light');assert.ok(row.contrast>=4.5,JSON.stringify(row));}
  await night.hover();const hover=await night.evaluate(el=>({color:getComputedStyle(el).color,background:getComputedStyle(el).backgroundColor}));assert.notEqual(hover.color,hover.background);
  await page.getByRole('button',{name:'Commands',exact:true}).click();const search=page.getByRole('combobox',{name:'Find an available command'});await search.fill('Night mode');assert.equal(await page.locator('#commands-dialog').getByRole('option').count(),1);await search.press('Escape');
  assert.ok(await hidden());assert.deepEqual(errors,[]);await app.close();clearTimeout(guard);
  app=await launch();guard=setTimeout(()=>app.process().kill(),45000);guard.unref();page=await app.firstWindow();page.setDefaultTimeout(12000);
  await app.evaluate(({dialog},file)=>{dialog.showMessageBox=async()=>({response:1});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},join(folder,'night-mode.destudio'));
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
  assert.ok(await hidden());assert.equal(await page.locator('html').getAttribute('data-appearance'),'dark');assert.equal(await page.getByRole('button',{name:'Night mode',exact:true}).getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>window.studio.onProject(()=>window.nightProjectOpened=true));
  await page.getByRole('button',{name:'Open project',exact:true}).click();await page.waitForFunction(()=>window.nightProjectOpened);
  assert.deepEqual(await page.evaluate(()=>({native:document.querySelector('#diagram').diagramEngine.Code('python'),source:document.querySelector('.cm-content').textContent})),before);
  const early=await page.evaluate(()=>Boolean(document.querySelector('script[src="appearance-init.js"]').compareDocumentPosition(document.querySelector('link[rel=stylesheet]'))&Node.DOCUMENT_POSITION_FOLLOWING));assert.ok(early);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(420,650));
  await page.waitForFunction(()=>Math.abs(innerWidth-420)<=2);
  const narrow=await page.evaluate(()=>{const b=document.querySelector('#theme').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth-innerWidth,buttonVisible:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight};});
  assert.ok(narrow.overflow<=1&&narrow.buttonVisible,JSON.stringify(narrow));
  const receipt={folder,topBar:true,keyboardToggle:true,commandDiscovery:true,nativeAppearance,invalidAppearanceRefused:true,sourceAndNativeUnchanged:true,projectRevisionUnchanged:true,projectStaysClean:true,persistedAcrossProcess:true,earlyInitialization:true,colors,hover,narrow,allWindowsHidden:await hidden()};
  await writeFile(join(folder,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
 }finally{try{await app.close();}finally{clearTimeout(guard);}}
})().catch(e=>{console.error(e);process.exitCode=1;});
