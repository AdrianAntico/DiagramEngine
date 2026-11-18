// Use the installed nested-python.html fixture on loopback in headless Chrome.
async page=>{
 await page.setViewportSize({width:1300,height:1000});
 await page.goto(new URL('nested-python.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
 await page.evaluate(()=>{const root=document.querySelector('[data-de-mount]'),native=root.diagramEngine.Save();root.diagramEngine.Destroy();DiagramEngineRuntime.mount(root,native,{mode:'author',desktopWorkspace:true});});
 await page.getByText('Align & layers',{exact:true}).click();
 await page.getByRole('button',{name:'Preview slide layout',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Slide layout preview',exact:true});
 const ready=()=>page.waitForFunction(()=>document.querySelector('.de-slide-layout-dialog .de-authoring-fields')?.getAttribute('aria-busy')==='false');
 await ready();await modal.getByRole('combobox',{name:'Target viewing frame',exact:true}).selectOption('portrait');await ready();
 await modal.getByRole('checkbox',{name:'Reflow contents and rebuild routes',exact:true}).check();await ready();
 await modal.getByRole('combobox',{name:'Proposal text sizes',exact:true}).selectOption('24');await ready();
 await page.waitForFunction(()=>[...document.querySelectorAll('.de-slide-layout-dialog img')].every(i=>i.complete&&i.naturalWidth));
 return {captions:await modal.locator('figcaption').allTextContents(),source:'Installed native Python fixture; actual public desktop host preview'};
}
