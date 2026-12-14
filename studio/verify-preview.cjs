const {_electron}=require(process.env.DIAGRAMENGINE_PLAYWRIGHT||"playwright");
const {join,resolve}=require("node:path");
const {mkdir,mkdtemp,writeFile}=require("node:fs/promises");
const assert=require("node:assert/strict");
const [, ,dir,out]=process.argv;
(async()=>{
 await mkdir(out,{recursive:true});
 for(const name of ["Approval flow","Team map","Services","V8 in 3D"]){
  const start=Date.now(),profile=await mkdtemp(join(resolve(out),"fresh-"));
  const app=await _electron.launch({executablePath:resolve(dir,"DiagramEngine Studio.exe"),
   cwd:profile,args:["--studio-background",...(process.argv.includes("--hardware")?[]:["--use-angle=swiftshader","--enable-unsafe-swiftshader"])],
   env:{...process.env,DIAGRAMENGINE_STUDIO_PROFILE:profile}});
  try {
   const page=await app.firstWindow(),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1366,768));
   const button=page.getByRole("button",{name,exact:true});
   await button.waitFor({timeout:10000});
   const ready=Date.now()-start;
   if(name==="Team map")await page.getByRole("button",{name:"Night mode",exact:true}).click();
   await button.click({timeout:5000});
   if(name==="V8 in 3D"){
    await page.locator("#closeScene3D").waitFor({timeout:10000});
    for(let i=0;i<100;i++){
     const tris=await app.evaluate(({webContents})=>webContents.getAllWebContents().find(v=>v.getURL().includes("scene3d.html"))?.executeJavaScript("window.DE3D?.tris"));
     if(tris>0)break;
     assert.ok(i<99);
     await page.waitForTimeout(100);
    }
   }else{
    await page.locator(".react-flow__node").first().waitFor({timeout:5000});
    const d=await page.$eval("#diagram",el=>el.diagramEngine.Save());
    assert.ok(d.nodes.length>2&&d.edges.length>1);
    console.log(name,d.title,d.nodes.length);
   }
   console.log(name,ready,Date.now()-start);
   await page.waitForTimeout(500);
   const png=await app.evaluate(async({BrowserWindow,webContents})=>(await (webContents.getAllWebContents().find(v=>v.getURL().includes("scene3d.html"))??BrowserWindow.getAllWindows()[0].webContents).capturePage(undefined,{stayHidden:true})).toPNG().toString("base64"));
   await writeFile(join(out,name.replaceAll(" ","-")+".png"),Buffer.from(png,"base64"));
   assert.deepEqual(errors,[]);
  }finally{
   await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.destroy()));
   await app.close();
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
