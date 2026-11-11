async page=>{
 const rows=[];
 for(const language of ['r','python']){
  await page.goto(new URL('/precision-'+language+'.html',page.url()).href);
  await page.waitForFunction(()=>!!document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  rows.push(await page.evaluate(async language=>{
   const a=document.querySelector('[data-de-mount]').diagramEngine,flow=a.flow,initial=a.Save();
   const precision=d=>{
    const m=d.metadata;
    if(!Object.is(m.negative,-0)||!Object.is(m.positive,0)||m.adjacent!==1.0000000000000002||
       m.small!==Number.MIN_VALUE||m.large!==Number.MAX_SAFE_INTEGER||m.literal!=='1e308'||
       d.edges[0].source!==1||d.edges[0].target!=='1')throw Error('Native precision or typed endpoint changed');
   };
   precision(initial);
   a.Update({ThemeParams:{...initial.ThemeParams,mode:'paper'}});
   await a.Layout();
   const arranged=a.Save();precision(arranged);
   a.Undo();precision(a.Save());a.Redo();precision(a.Save());
   const native=a.Save();
   for(const format of ['drawio','mermaid','dot']){await a.Import(await a.Export(format),format);precision(a.Save());}
   const xml=new DOMParser().parseFromString(a.Export('svg'),'image/svg+xml');
   precision(JSON.parse(xml.querySelector('metadata').textContent));
   a.Open(initial);precision(a.Save());
   if(a.flow!==flow)throw Error('Native operations replaced the flow');
   return {language,negativeZero:true,positiveZero:true,subnormal:true,maxSafe:true,adjacent:true,literal:true,
     themedLayoutUndoRedo:true,interchange:3,svgCompanion:true,exactReopen:true,sameFlow:true};
  },language));
 }
 return rows;
}
