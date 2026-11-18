// Load the same native purchase statement from installed R and Python in each
// version. Serve the four named HTML files from one loopback directory.
async page => {
 const base = new URL(page.url()).origin, evidence = [];
 let baseline;
 for (const version of ['baseline','candidate']) for (const language of ['python','r']) {
  await page.setViewportSize({width:1280,height:760});
  await page.goto(base+'/'+version+'-'+language+'.html');
  await page.waitForFunction(() => document.querySelector('[data-de-mount]')?.diagramEngine?.flow);
  await page.getByRole('button',{name:'Fit',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('[data-canvas-state=complete][data-route-state=settled]'));
  const observed = await page.evaluate(() => {
   const api = document.querySelector('[data-de-mount]').diagramEngine;
   const source = api.Save();
   const edge = source.edges[0];
   const inspect = api.Routing()[0];
   const path = document.querySelector('.react-flow__edge-path').getAttribute('d');
   const points = [...path.matchAll(/[ML]\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi)]
    .map(match => ({x:Number(match[1]),y:Number(match[2])}));
   if (points.length<2 || points.some((p,i) => i && p.x!==points[i-1].x && p.y!==points[i-1].y)) {
    throw Error('Expected the actual orthogonal SVG path');
   }
   const obstacles = source.nodes.filter(node => node.id!==edge.source && node.id!==edge.target);
   const intrusions = [];
   for (const node of obstacles) {
    const {x,y,width,height} = node.NodeParams;
    for (let i=1;i<points.length;i++) {
     const a=points[i-1], b=points[i];
     const hit=a.x===b.x
      ? a.x>x && a.x<x+width && Math.max(a.y,b.y)>y && Math.min(a.y,b.y)<y+height
      : a.y>y && a.y<y+height && Math.max(a.x,b.x)>x && Math.min(a.x,b.x)<x+width;
     if (hit) intrusions.push({object:node.id,segment:i});
    }
   }
   const length=points.reduce((n,p,i) => n+(i?Math.abs(p.x-points[i-1].x)+Math.abs(p.y-points[i-1].y):0),0);
   const {ViewportParams,...nativeFields} = source;
   return {length,intrusions,obstacleCount:inspect.collisions,path,nativeFields};
  });
  if (version==='candidate' && (observed.intrusions.length || observed.obstacleCount)) {
   throw Error('Candidate must clear both rendered and native obstacles');
  }
  if (version==='baseline' && !observed.obstacleCount) throw Error('Baseline no longer reproduces crowded exits');
  const {nativeFields,...measurements}=observed;
  const exact=(a,b)=>Object.is(a,b)||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&
   Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&exact(a[k],b[k])));
  if (evidence.length && !exact(nativeFields,baseline)) throw Error('Native fields changed between packages');
  if (!evidence.length) baseline=nativeFields;
  evidence.push({version,language,...measurements});
 }
 return evidence;
}
