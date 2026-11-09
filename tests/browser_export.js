async page => {
 const assert=(v,m)=>{if(!v)throw Error(m);};await page.setViewportSize({width:1280,height:900});
 await page.goto(new URL('all-properties-from-r.html',page.url()).href);
 await page.locator('[data-de-node="0"]').waitFor();
 const native=await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine,d=a.Save();return {nodes:d.nodes.length,edges:d.edges.length,ulp:d.metadata.ulp,unicode:d.nodes[1].label,objects:d.metadata.objects,idTypes:d.nodes.map(n=>typeof n.id)};});assert(native.ulp===1+Number.EPSILON,'ULP lost');assert(native.unicode.includes(String.fromCodePoint(955))&&native.unicode.includes(String.fromCodePoint(128512)),'Unicode lost');assert(!Array.isArray(native.objects[0])&&Array.isArray(native.objects[1]),'Empty structures changed');
 await page.locator('[data-de-node="0"]').click();
 for(const name of ['NodeStyleParams','ImageParams','Ports and connection points'])await page.locator('summary').filter({hasText:new RegExp('^'+name+'$')}).click();
 const coverage=await page.evaluate(()=>{const inspector=document.querySelector('.de-inspector');return [...inspector.querySelectorAll('[aria-label]')].map(x=>x.getAttribute('aria-label'));});for(const field of ['x','y','width','height','shape','parent','z_index','fill','color','border_color','border_width','border_style','font_size','font_family','font_weight','opacity','shadow','src','alt','fit','side','offset','direction'])assert(coverage.includes(field),'Missing visual field '+field);
 for(const [format,name]of [['r','browser-all-properties.R'],['python','browser-all-properties.py'],['json','browser-all-properties.json']]){await page.getByRole('combobox',{name:'Export format',exact:true}).selectOption(format);const event=page.waitForEvent('download');await page.getByRole('button',{name:'Export',exact:true}).click();await(await event).saveAs(name);}
 await page.screenshot({path:'all-properties-browser.png'});
 await page.goto(new URL('architecture-final.html',page.url()).href);
 await page.locator('input[type="file"]').setInputFiles('browser-edited.json');
 await page.locator('[data-de-node="1"]').getByText('Reviewed supplied observations',{exact:true}).waitFor();
 for(const [format,name]of [['svg','corrected-export.svg'],['png','corrected-export.png'],['html','corrected-standalone.html']]){await page.getByRole('combobox',{name:'Export format',exact:true}).selectOption(format);const event=page.waitForEvent('download');await page.getByRole('button',{name:'Export',exact:true}).click();await(await event).saveAs(name);}
 const expected=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
 await page.goto(new URL('corrected-standalone.html',page.url()).href);await page.locator('[data-de-node="1"]').getByText('Reviewed supplied observations',{exact:true}).waitFor();const reopened=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());assert(JSON.stringify(reopened)===JSON.stringify(expected),'Standalone changed native state');
 return {native,visualFieldControls:coverage.length,propertyCoverage:true,actualNativeFileOpen:true,standaloneReopenExact:true,svgAndPngExport:true};
}
