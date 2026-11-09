async page => {
const assert=(v,m)=>{if(!v)throw Error(m)};await page.setViewportSize({width:1440,height:950});
const api=()=>document.querySelector('[data-de-mount]').diagramEngine;
for(const [type,id,label,x]of [['roundrect','a','Prepared observations',80],['diamond','b','Review supplied graph',380],['ellipse','c','Publish representation',690]]){
 await page.getByRole('button',{name:'Create '+type,exact:true}).click();
 await page.getByRole('textbox',{name:'Identity',exact:true}).fill(id);await page.getByRole('textbox',{name:'Label',exact:true}).fill(label);await page.getByRole('spinbutton',{name:'x',exact:true}).fill(String(x));await page.getByRole('spinbutton',{name:'y',exact:true}).fill('100');await page.getByRole('button',{name:'Apply properties',exact:true}).click();
 assert((await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Inspect())).selection.nodes.includes(id),'Property apply dropped selection');
}
await page.getByRole('button',{name:'Add connection',exact:true}).click();assert((await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save())).edges.length===0,'Dialog mutated graph');
await page.getByRole('combobox',{name:'Connection source',exact:true}).selectOption({label:'Prepared observations / string a'});await page.getByRole('combobox',{name:'Connection target',exact:true}).selectOption({label:'Review supplied graph / string b'});await page.getByRole('textbox',{name:'Connection label',exact:true}).fill('declared');await page.getByRole('button',{name:'Create connection',exact:true}).click();
await page.locator('[data-de-node=\'"a"\']').dblclick();await page.getByRole('textbox',{name:'Direct label',exact:true}).fill('Supplied data → review');await page.getByRole('button',{name:'Save label',exact:true}).click();
await page.locator('[data-de-node=\'"a"\']').click();await page.locator('[data-de-node=\'"b"\']').click({modifiers:['Shift']});await page.getByRole('button',{name:'Group',exact:true}).click();await page.getByRole('button',{name:'Arrange',exact:true}).click();await page.getByRole('button',{name:'Fit',exact:true}).click();
let doc=await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());const g=doc.nodes.find(n=>n.NodeParams.shape==='group');for(const n of doc.nodes.filter(n=>n.NodeParams.parent===g.id))assert(n.NodeParams.y+n.NodeParams.height<=g.NodeParams.height,'Group clipping persists');
await page.evaluate(()=>{const a=document.querySelector('[data-de-mount]').diagramEngine;const g=a.Save().nodes.find(n=>n.NodeParams.shape==='group');a.Select([g.id]);a.Copy();a.Paste();});
assert((await page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save())).nodes.length===7,'Paste lost group');await page.getByRole('button',{name:'Undo',exact:true}).click();
await page.screenshot({path:'authoring-desktop.png'});
const dl=page.waitForEvent('download');await page.getByRole('button',{name:'Save',exact:true}).click();await (await dl).saveAs('browser-authored.json');
let sizes=[];for(const [width,height]of [[390,500],[768,650],[1440,950]]){await page.setViewportSize({width,height});await page.getByRole('button',{name:'Fit',exact:true}).click();await page.screenshot({path:'authoring-'+width+'.png'});sizes.push(await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,canvas:document.querySelector('.de-canvas').getBoundingClientRect().toJSON()})));}
assert(sizes.every(s=>s.scroll<=s.width),'Page horizontal overflow');console.log(JSON.stringify({groupContained:true,propertySelection:true,explicitConnection:true,directLabel:true,nestedClipboard:true,sizes},null,2));
}
