async page => {
  const source=new URL('.',page.url()).href;
  const snapshot=()=>page.evaluate(()=>document.querySelector('[data-de-mount]').diagramEngine.Save());
  const widths=[1440,900,390], results=[];
  for(const host of ['python','r'])for(const width of widths){
    await page.setViewportSize({width,height:800});
    await page.goto(source+'placement-'+host+'.html');
    const button=page.getByRole('button',{name:'Add node',exact:true});
    const nodes=page.locator('.react-flow__node');
    await button.focus();
    await page.keyboard.press('Enter');
    await nodes.first().waitFor();
    const first=await snapshot();
    await page.keyboard.press('Enter');
    await nodes.nth(1).waitFor();
    const second=await snapshot();
    const [a,b]=await Promise.all([nodes.nth(0).boundingBox(),nodes.nth(1).boundingBox()]);
    if(!(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y))throw Error('Overlapping rectangles at '+width);
    if(JSON.stringify(first.nodes[0])!==JSON.stringify(second.nodes[0]))throw Error('First node moved');
    const canvas=await page.getByRole('region',{name:'Diagram canvas'}).boundingBox();
    for(const box of [a,b])if(box.x<canvas.x||box.y<canvas.y||box.x+box.width>canvas.x+canvas.width||box.y+box.height>canvas.y+canvas.height)throw Error('Node outside canvas at '+width);
    const link=page.getByRole('button',{name:'Add connection',exact:true});
    await link.press('Enter');
    const dialog=page.getByRole('dialog',{name:'Create connection'});
    const from=dialog.getByLabel('Connection source',{exact:true});
    const target=dialog.getByLabel('Connection target',{exact:true});
    if(await from.inputValue()===await target.inputValue())throw Error('Default connection is a self-loop');
    await dialog.getByRole('button',{name:'Create connection',exact:true}).press('Enter');
    await page.locator('.react-flow__edge').waitFor();
    const linked=await snapshot(),edge=linked.edges[0];
    if(linked.edges.length!==1||edge.source!==second.nodes[1].id||edge.target!==second.nodes[0].id)
      throw Error('Wrong selected source or default target');
    await link.press('Control+z');
    if(JSON.stringify(second)!==JSON.stringify(await snapshot()))throw Error('Connection Undo lost node records');
    await link.press('Enter');
    await target.selectOption(await from.inputValue());
    await dialog.getByRole('button',{name:'Create connection',exact:true}).press('Enter');
    const loop=(await snapshot()).edges[0];
    if(loop.source!==loop.target)throw Error('Explicit self-loop refused');
    await link.press('Control+z');
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    if(JSON.stringify(first)!==JSON.stringify(await snapshot()))throw Error('Undo failed');
    await page.getByRole('button',{name:'Redo',exact:true}).click();
    if(JSON.stringify(second)!==JSON.stringify(await snapshot()))throw Error('Redo failed');
    await page.evaluate(()=>{const api=document.querySelector('[data-de-mount]').diagramEngine;api.Open(api.Save());});
    if(JSON.stringify(second)!==JSON.stringify(await snapshot()))throw Error('Reopen failed');
    await page.screenshot({path:'keyboard-'+host+'-'+width+'.png'});
    results.push({host,width,a,b,canvas,distinctDefault:true,explicitLoop:true});
  }
  return results;
}