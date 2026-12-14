const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
(async()=>{
 const dir=await mkdtemp(join(resolve(process.argv[3]),'share-'));
 const app=await _electron.launch({executablePath:resolve(process.argv[2],'DiagramEngine Studio.exe'),
  args:['--studio-background','--disable-renderer-backgrounding'],cwd:dir,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(dir,'profile')}});
 try {
  const p=await app.firstWindow(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(9000);
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  await app.evaluate(({dialog},folder)=>{
   global.saves=[];
   dialog.showSaveDialog=async(_,o)=>{
    global.saves.push(o.defaultPath);
    return {canceled:false,filePath:folder+'/'+(global.next||o.defaultPath)};
   };
  },dir);
  await click('Approval flow');
  await p.locator('.react-flow__node').filter({hasText:'Record approval'}).first().click();
  await click('Add connected shape');
  await click('Edit label');
  await p.getByRole('textbox',{name:'Direct label'}).fill('Notify finance');
  await p.keyboard.press('Control+Enter');
  await p.getByRole('group',{name:'Connection from Record approval to Notify finance',exact:true}).waitFor();
  const graph=await p.$eval('#diagram',e=>e.diagramEngine.Save());
  assert.equal(graph.nodes.at(-1).NodeParams.y,graph.nodes.find(n=>n.label==='Record approval').NodeParams.y);
  for(const ext of ['svg','png','json','python','r']){
   if(!await p.getByLabel('Export format',{exact:true}).isVisible())await click('Canvas tools');
   await p.getByLabel('Export format',{exact:true}).selectOption(ext);
   await p.evaluate(()=>document.querySelector('#status').textContent='');
   await click('Export');
   await p.waitForFunction(()=>document.querySelector('#status').textContent==='Diagram exported.'||document.querySelector('#workspace-alert').textContent);
   assert.equal(await p.locator('#workspace-alert').textContent(),'');
   const name=await app.evaluate(()=>global.saves.at(-1));
   assert.equal(name,'diagram.'+(ext==='python'?'py':ext));
   const bytes=await readFile(join(dir,name));
   if(ext==='png')assert.equal(bytes.readUInt32BE(0),0x89504e47);
   else assert.match(bytes.toString(),/Notify finance/);
   console.log(name,bytes.length);
  }
  await p.keyboard.press('Escape');
  await app.evaluate(()=>global.next='check.pptx');
  await click('Export diagram');
  await p.locator('#slide-choice[open]').waitFor();
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await p.waitForTimeout(250);
  const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true})).toPNG().toString('base64'));
  await writeFile(join(dir,'slides.png'),Buffer.from(png,'base64'));
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Export cancelled.');
  await p.waitForFunction(()=>!document.querySelector('#workspace').inert);
  await app.evaluate(()=>global.next=null);
  await click('PowerPoint');
  await p.locator('#slide-choice[open]').waitFor();
  assert.equal(await app.evaluate(()=>global.saves.at(-1)),'diagram.pptx');
  await p.keyboard.press('Enter');
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Diagram exported.'||document.querySelector('#workspace-alert').textContent,null,{timeout:30000});
  assert.equal(await p.locator('#workspace-alert').textContent(),'');
  assert.equal((await readFile(join(dir,'diagram.pptx'))).readUInt32BE(0),0x504b0304);
  assert.deepEqual(errors,[]);
  console.log('PASS',dir);
 }finally{
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy()));
  await app.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
