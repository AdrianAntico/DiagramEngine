const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||'playwright'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
const release=path.resolve(process.argv[2]),dir=fs.mkdtempSync(path.join(path.resolve(process.argv[3]),'trace-')),exe=path.join(release,'DiagramEngine Studio.exe'),ref=path.resolve('docs/visual-references/hud.png'),proj=path.join(dir,'Instrument.destudio');
fs.mkdirSync(dir,{recursive:true});
const launch=()=>_electron.launch({executablePath:exe,cwd:dir,args:['--disable-gpu','--studio-background','--disable-renderer-backgrounding'],env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:dir}});
let app=await launch(),p=await app.firstWindow();
const close=async()=>{await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy()));await app.close()};
const errors=[];
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
const click=name=>p.getByRole('button',{name,exact:true}).click({timeout:10000});
const send=operation=>require(path.join(release,'resources/app/dist/live-client.cjs'))(dir+'/live-session.json',{operation});
const shot=async name=>fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true})).toPNG().toString('base64')),'base64'));
try{
await app.evaluate(({dialog},{ref,proj})=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[ref]});dialog.showSaveDialog=async()=>({canceled:false,filePath:proj});},{ref,proj});
await p.waitForSelector('#live-start:enabled');await click('File');await click('Import reference');
await p.waitForTimeout(1200);console.log(await p.locator('#conversion-error').textContent());await p.locator('#reference-preview img').waitFor({state:'attached',timeout:7000});
await click('Diagram');await click('Live agent');await click('Allow live edits');await p.locator('#live-toggle').waitFor();
assert.match((await send('reference')).error,/Import/);
await click('Stop');await click('Live agent');await p.locator('#live-share').check();await click('Allow live edits');await p.locator('#live-toggle').waitFor();
const image=await send('reference');
assert.deepEqual(Buffer.from(image.content,'base64'),fs.readFileSync(ref)); console.log('Verified image, private until shared',image.name);

await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]});},dir);
await click('Reconstruct image');
assert.equal(await p.locator('#trace-mode').inputValue(),'standard');
await p.selectOption('#trace-mode','cloud');
await p.locator('#trace-cloud').waitFor({state:'visible'});
await p.waitForTimeout(1400);await shot('cloud');
assert.equal(await p.locator('#trace-dialog form').evaluate(form=>form.checkValidity()),false);
assert.equal(await p.locator('#trace-consent').isChecked(),false);
await p.selectOption('#trace-mode','ollama');
await p.selectOption('#trace-mode','standard');
await p.locator('#trace-cloud').waitFor({state:'hidden'});
await p.waitForTimeout(1400);await shot('standard');
if(process.argv[4]==='--ollama'){await p.selectOption('#trace-mode','ollama');await p.locator('#trace-labels').check();}
if(process.argv[4]==='--parts')await p.locator('#trace-parts').check();
if(process.argv[4]==='--vision')await p.selectOption('#trace-mode','vision');
await click('Choose folder and trace');
await p.waitForFunction(()=>/ready|Stopped|cancelled/.test(document.getElementById('live-state').textContent),null,{timeout:240000});
console.log(await p.locator('#live-state').textContent(),await p.locator('#status').textContent(),await p.locator('#workspace-alert').textContent());
assert.match(await p.locator('#live-state').textContent(),/ready/);

const before=await send('inspect'),svg=(await send('render')).content;
assert.ok(!/<image|data:image/i.test(svg));fs.writeFileSync(dir+'/diagram.svg',svg);
await click('Stop');await click('Save project');await p.waitForFunction(()=>document.querySelector('#path').textContent==='Instrument.destudio');
await p.waitForTimeout(750);await shot('canvas');await close();
app=await launch();p=await app.firstWindow();
await app.evaluate(({dialog},proj)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[proj]})},proj);await click('Open project');
await p.locator('.react-flow__node').first().waitFor();
await click('Live agent');await click('Allow live edits');await p.locator('#live-toggle').waitFor();
const after=await send('inspect');assert.deepEqual(after.nodes,before.nodes);
const norm=s=>s.replace(/de-svg-[a-f0-9-]{36}/g,'de-svg-namespace');assert.ok(norm((await send('render')).content)===norm(svg));assert.deepEqual(errors,[]);
if(['--parts','--vision'].includes(process.argv[4])){
 const results=path.join(dir,fs.readdirSync(dir).find(n=>n.startsWith('Studio-')));
 const objects=JSON.parse(fs.readFileSync(path.join(results,'objects.json')));
 if(process.argv[4]==='--vision'){
   assert.ok(objects.parts.length>20);
   assert.ok(fs.readdirSync(path.join(results,'cache')).some(n=>n.endsWith('.json')));
 }
 const dial=objects.parts.find(n=>n.kind==='disc'&&n.box[2]>300);
 assert.ok(dial.children.length>1);
 assert.deepEqual(after.nodes.filter(n=>n.parent===dial.id).map(n=>n.id).sort(),dial.children.sort());
 assert.ok(fs.readFileSync(path.join(results,'index.html'),'utf8').includes(dial.id));
}
console.log('PASS saved, reopened and matched SVG',after.counts);
}finally{await close();}
})().catch(e=>{console.error(e);process.exitCode=1});
