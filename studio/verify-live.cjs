const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright');
const {join,resolve}=require('node:path');
const {mkdtemp,readFile,writeFile}=require('node:fs/promises');
const assert=require('node:assert/strict');
const release=resolve(process.argv[2]), client=require(join(release,'resources/app/dist/live-client.cjs'));
(async()=>{
 const dir=await mkdtemp(join(resolve(process.argv[3]),'interrupt-'));
 console.log(dir);
 const file=join(dir,'live-session.json'),project=join(dir,'workflow.destudio');
 const send=async(operation,args={})=>{
  const start=Date.now(),result=await client(file,{operation,...args});
  console.log(operation,Date.now()-start,result.error||'ok');
  return result;
 };
 const launch=()=>_electron.launch({executablePath:join(release,'DiagramEngine Studio.exe'),
   args:['--studio-background','--disable-renderer-backgrounding'],cwd:dir,
   env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:dir}});
 let app=await launch();
 const close=async()=>{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy()));await app.close();};
 try{
  const errors=[];
  let p=await app.firstWindow();
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(10000);
  const click=name=>p.getByRole('button',{name,exact:true}).click();
  const inspect=()=>send('inspect');
  await assert.rejects(readFile(file),{code:'ENOENT'});
  await p.waitForSelector('#live-start:enabled');
  const reference=resolve(__dirname,'../docs/visual-references/hud.png');
  await app.evaluate(({dialog},filePath)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[filePath]});},reference);
  await click('File');await click('Import reference');
  await p.locator('#reference-preview img').waitFor({state:'attached'});
  await click('Diagram');
  await click('Live agent');await click('Allow live edits');await p.locator('#live-toggle').waitFor();
  assert.match((await send('reference')).error,/Import/);
  await click('Stop');
  await click('Live agent');await p.locator('#live-share').check();await click('Allow live edits');
  await p.locator('#live-toggle').waitFor();
  const shared=await send('reference');
  assert.deepEqual(Buffer.from(shared.content,'base64'),await readFile(reference));
  await click('Pause agent');
  assert.match((await send('reference')).error,/Paused/);
  assert.match((await inspect()).error,/Paused/);
  assert.match((await send('resume')).error,/Paused/);
  await click('Resume agent');
  assert.ok((await send('discover')).actions.add_node);
  const preview=async actions=>{
    const {expected}=await inspect();
    const plan=await send('preview',{actions,expected});
    assert.ok(plan.preview_id,JSON.stringify(plan));
    return {expected,preview_id:plan.preview_id};
  };
  const node=(id,label,x)=>({action_type:'add_node',id,label,x,y:100,width:180,height:76});
  const edge=(id,source,target)=>({action_type:'add_connection',id,source,target});
  const bad=await send('preview',{expected:(await inspect()).expected,actions:[
    {...node('invalid','',5),shape:'path',path:'M 0 0 L 300 500'}]});
  assert.ok(bad.error);
  const vectors=await preview([
    {...node('arc','',40),shape:'sector',sector_inner:.6,sector_start:15,sector_sweep:210,style:{fill:'#229988'}},
    {...node('trace','',250),shape:'path',path:'M 0 0 L 1 1',z_index:3},
    {...node('plate','',460),shape:'polygon',vertices:[[0,0],[1,0],[1,1]]}
  ]);
  assert.equal((await send('apply',vectors)).batches,1);
  const rendered=await send('render');
  assert.match(rendered.content,/#229988/i);
  const withoutScope=svg=>svg.replace(/de-svg-[a-f0-9-]{36}/g,'de-svg-scope');
  assert.ok(withoutScope((await send('render')).content)===withoutScope(rendered.content));
  assert.doesNotMatch(rendered.content,/<image|data:image/i);
  await p.locator('#project-undo').click();
  await p.waitForFunction(()=>document.querySelector('#diagram').diagramEngine.Save().nodes.length===0);
  await click('Stop');await click('Live agent');await click('Allow live edits');await p.locator('#live-toggle').waitFor();
  assert.ok((await send('reference')).error);
  const first=await preview([node('start','Request',50),node('end','Review',340),edge('link','start','end')]);
  assert.equal((await send('apply',first)).batches,1);
  await send('fit');
  const more=[node('done','Issue order',630),edge('finish','end','done')];
  const stale=await preview(more);
  await click('Pause agent');
  assert.match((await send('apply',stale)).error,/Paused/);
  await p.locator('.react-flow__node').filter({hasText:'Review'}).first().click();
  await click('Edit label');
  await p.getByRole('textbox',{name:'Direct label'}).fill('Finance review');
  await p.keyboard.press('Control+Enter');
  await click('Resume agent');
  assert.match((await send('apply',stale)).error,/Stale/);
  assert.equal((await inspect()).nodes[1].label,'Finance review');
  const current=await preview(more);
  assert.equal((await send('apply',current)).batches,2);
  await send('fit');
  assert.equal((await inspect()).nodes[1].label,'Finance review');
  await p.locator('#project-undo').click();
  await p.locator('.react-flow__node').filter({hasText:'Issue order'}).waitFor({state:'detached'});
  assert.deepEqual((await inspect()).nodes.map(n=>n.label),['Request','Finance review']);
  await p.locator('#project-redo').click();
  await p.locator('.react-flow__node').filter({hasText:'Issue order'}).waitFor();
  await app.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath});},project);
  await click('Save project');
  await p.waitForFunction(()=>document.querySelector('#path').textContent==='workflow.destudio');
  await click('Stop');
  await p.locator('#live-start').waitFor();
  await assert.rejects(readFile(file),{code:'ENOENT'});
  await close();app=await launch();p=await app.firstWindow();
  await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path]});},project);
  await click('Open project');
  await p.locator('.react-flow__node').filter({hasText:'Issue order'}).waitFor();
  const doc=await p.$eval('#diagram',e=>e.diagramEngine.Save());
  assert.deepEqual(doc.nodes.map(n=>n.label),['Request','Finance review','Issue order']);
  assert.equal(doc.edges.length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS pause, refusal, manual edit, stale refusal, replan, undo, redo, disconnect and fresh reopen');
 }finally{await close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
