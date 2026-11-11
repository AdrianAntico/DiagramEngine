async page=>{
 await page.setViewportSize({width:768,height:900});
 await page.goto(new URL('/publication/1000-1.html',page.url()).href);
 await page.locator('[data-de-node]').first().waitFor();
 await page.evaluate(()=>{
  const root=document.querySelector('[data-de-mount]'),a=root.diagramEngine;
  a.Update({LayoutParams:{...a.Save().LayoutParams,algorithm:'elk-layered'}});
  window.cancelCheck={a,flow:a.flow,doc:a.Save(),revision:a.Inspect().revision,history:a.Inspect().history};
 });
 const arrange=page.getByRole('button',{name:'Arrange',exact:true});
 const cancel=page.getByRole('button',{name:'Cancel arrangement',exact:true});
 await arrange.click();
 await cancel.waitFor();
 if(!await arrange.isDisabled())throw Error('Arrange was available during a worker job');
 await cancel.focus();
 await page.keyboard.press('Enter');
 await cancel.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.textContent==='Arrange');
 const check=await page.evaluate(async()=>{
  const {a,flow,doc,revision,history}=window.cancelCheck;
  const same=()=>JSON.stringify(a.Save())===JSON.stringify(doc)&&a.flow===flow&&a.Inspect().revision===revision&&JSON.stringify(a.Inspect().history)===JSON.stringify(history);
  if(!same())throw Error('Cancellation changed native state');
  let cancelled=false;
  const next=a.Layout();
  if(!a.CancelLayout())throw Error('New job could not be cancelled');
  try{await next;}catch(e){cancelled=e.message.includes('cancelled');}
  if(!cancelled||!same()||a.CancelLayout())throw Error('Cancellation could not be repeated');
  return {sameFlow:true,exactDocument:true,sameRevision:true,sameUndoRedo:true,keyboardCancel:true,focusRestored:true,retryReleased:true};
 });
 await page.screenshot({path:'layout9-cancelled.png'});
 return check;
}
