const assert=require('node:assert/strict');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile,stat}=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const [release,evidence,fixture,workflowCount,kind="workflow"]=process.argv.slice(2);
if(!release||!evidence||!fixture)throw Error('Use PORTABLE EVIDENCE tests/fixtures/shared-channels.json');
const publication=process.env.DIAGRAMENGINE_TEST_PUBLICATION_VIEW||'overview';
if(!['overview','multiscale'].includes(publication))throw Error('Choose overview or multiscale');
const multiscale=publication==='multiscale';
(async()=>{
 const folder=await mkdtemp(join(resolve(evidence),'group-publication-'));
 const app=await _electron.launch({executablePath:resolve(release,'DiagramEngine Studio.exe'),args:['--studio-background'],cwd:folder,
  env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:join(folder,'profile')},timeout:15000});
 const watchdog=setTimeout(()=>app.process().kill(),65000);watchdog.unref();
 try{
  const page=await app.firstWindow();page.setDefaultTimeout(12000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const isBackground=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().every(window=>!window.isVisible()));
  assert.ok(await isBackground());
  await page.waitForFunction(()=>document.querySelector('#diagram')?.diagramEngine?.flow);
  const prepared=JSON.parse(await readFile(fixture,'utf8'));
  const source=Array.isArray(prepared)?prepared[0].document:prepared;
  await page.evaluate(doc=>{
   const api=document.querySelector('#diagram').diagramEngine;
   const {id,format,version,...fields}=doc;api.Update(fields);window.publicationFlow=api.flow;
  },source);
  const save=()=>page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Save());
  const before=await save(),output=join(folder,'overview.pptx'),blocked=join(folder,'hidden.pptx');
  const pages=(workflowCount?Number(workflowCount):before.nodes.filter(node=>node.NodeParams.parent===null).length)+2;
  const choiceMessage=workflowCount?`Choose the ${kind} publication view`:'Choose the grouped publication view';
  const {stringifyData}=await import(pathToFileURL(resolve(release,'resources/app/dist/project.mjs')).href);
  const nativeSource=stringifyData(await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.Export('json')));
  await app.evaluate(({dialog},[path,message,useMultiscale])=>{
   globalThis.publicationViewChoices=0;
   dialog.showSaveDialog=async()=>({canceled:false,filePath:path});
   dialog.showMessageBox=async(_window,options)=>{
    if(options.message!==message)return {response:2};
    globalThis.publicationViewChoices++;
    globalThis.publicationButtons=options.buttons;
    if(useMultiscale)return {response:options.buttons.indexOf('Multi-scale publication')};
    return {response:options.buttons.findIndex(value=>value.startsWith('Overview and '))};
   };
  },[output,choiceMessage,multiscale]);
  const exportButton=page.getByRole('button',{name:'Export diagram',exact:true});
  await exportButton.click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Diagram exported.'||
   document.querySelector('#workspace-alert').textContent.trim(),null,{timeout:30000});
  assert.equal(await page.locator('#workspace-alert').innerText(),'');
  const native=JSON.parse(await readFile(join(folder,'overview.diagram.json'),'utf8'));
  assert.equal(native.format,'DiagramEngineDocument');
  const buttons=await app.evaluate(()=>globalThis.publicationButtons);
  assert.equal(buttons[1],'Single diagram');
  assert.ok(buttons.some(label=>label.startsWith('Overview and ')));
  assert.ok(buttons.includes('Multi-scale publication'));
  if(multiscale){
   const source=native.pages[0].metadata.publicationIndex;
   assert.equal(source.version,1);assert.equal(source.source,before.id);
   const byPage=new Map(native.pages.map(page=>[page.id,page]));
   for(const scope of ['nodes','edges']){
    assert.deepEqual(new Set(source[scope].map(({id})=>id)),new Set(before[scope].map(({id})=>id)));
    for(const {id,page} of source[scope])assert.ok(byPage.get(page)?.[scope].some(item=>item.id===id));
   }
   assert.ok(native.pages.length>2);
  }else assert.equal(native.pages.length,pages);
  assert.deepEqual(native.pages.at(-1),before);
  assert.deepEqual(await save(),before);
  assert.ok(await page.evaluate(()=>document.querySelector('#diagram').diagramEngine.flow===window.publicationFlow));
  const suffixes=['.pptx','.diagram.json','.slides.json','.html'];
  const hashes={};
  for(const suffix of suffixes){
   const path=join(folder,'overview'+suffix),bytes=await readFile(path);
   assert.ok(bytes.length>0);hashes[suffix]=createHash('sha256').update(bytes).digest('hex');
   if(suffix==='.pptx')assert.equal(bytes.subarray(0,2).toString(),'PK');
   if(suffix==='.html')assert.match(bytes.toString(),/<title>[^<]+/);
  }
  await exportButton.click();
  await page.waitForFunction(()=>document.querySelector('#workspace-alert').textContent.includes('already exists'));
  for(const suffix of suffixes){
   const bytes=await readFile(join(folder,'overview'+suffix));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),hashes[suffix]);
  }
  await app.evaluate(({dialog},path)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:path});},blocked);
  await page.evaluate(()=>{
   const api=document.querySelector('#diagram').diagramEngine;
   api.Update({metadata:{...api.Save().metadata,diagramStudioLayers:[{id:'base',name:'Base',visible:false,locked:false}]}});
  });
  const hidden=await save();
  await exportButton.click();
  await page.waitForFunction(()=>document.querySelector('#workspace-alert').textContent.includes('Show every declared Studio layer'));
  for(const suffix of suffixes)await assert.rejects(stat(join(folder,'hidden'+suffix)),{code:'ENOENT'});
  assert.deepEqual(await save(),hidden);
  await page.evaluate(metadata=>document.querySelector('#diagram').diagramEngine.Update({metadata}),before.metadata);
  const single=join(folder,'single.pptx');
  await app.evaluate(({dialog},[path,message])=>{
   dialog.showSaveDialog=async()=>({canceled:false,filePath:path});
   dialog.showMessageBox=async(_window,options)=>{
    if(options.message===message){
     globalThis.publicationViewChoices++;
     globalThis.publicationDefault=options.defaultId;return {response:options.defaultId};
    }
    return {response:2};
   };
  },[single,choiceMessage]);
  await page.evaluate(()=>document.querySelector('#status').textContent='');
  await exportButton.click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent==='Diagram exported.');
  assert.deepEqual(JSON.parse(await readFile(join(folder,'single.diagram.json'),'utf8')),before);
  await assert.rejects(stat(join(folder,'single.html')),{code:'ENOENT'});
  assert.equal(await app.evaluate(()=>globalThis.publicationDefault),1);
  assert.deepEqual(await save(),before);
  const choices=await app.evaluate(()=>globalThis.publicationViewChoices);
  assert.equal(choices,4);assert.deepEqual(errors,[]);assert.ok(await isBackground());
  await writeFile(join(folder,'source.json'),nativeSource);
  const receipt={folder,publication,pages:native.pages.length,buttons,sourceAppendixExact:true,projectUnchanged:true,
   flowRetained:true,powerPointWritten:true,companionHashes:hashes,existingFilesPreserved:true,
   hiddenLayersRefused:true,singleDiagramDefault:true,viewChoices:choices,hidden:true};
  await writeFile(join(folder,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
 }finally{try{await app.close();}finally{clearTimeout(watchdog);}}
})().catch(error=>{console.error(error);process.exitCode=1;});
