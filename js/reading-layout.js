// Compare against the actual Dagre result. Only bend a single directed
// spine with optional terminal leaves. Never infer a new relationship.
export function readingLayout(doc, width, height) {
  const {nodes, edges, LayoutParams:p} = doc;
  if (!(width>0 && height>0) || p.algorithm!=='dagre' || p.direction!=='LR' ||
      nodes.length<6 || nodes.length>500 || edges.length!==nodes.length-1 ||
      nodes.some(n=>n.NodeParams.parent!=null || n.NodeParams.shape==='group') ||
      edges.some(({EdgeParams:e,label})=>e.direction!=='directed'||label||e.waypoints.length)) return doc;
  const children=new Map(nodes.map(n=>[n.id,[]])), seen=new Set();
  for (const e of edges) {
    if (seen.has(e.target)) return doc;
    seen.add(e.target);
    children.get(e.source).push(e.target);
  }
  const spine=[], leaves=new Map();
  let id=nodes.find(n=>!seen.has(n.id))?.id;
  while(id!=null) {
    spine.push(id);
    const next=children.get(id);
    if (!next.length) break;
    if (next.length>2) return doc;
    if (next.length===2) {
      const through=next.filter(k=>children.get(k).length);
      if (through.length!==1) return doc;
      leaves.set(id,next.find(k=>k!==through[0]));
      id=through[0];
    } else id=next[0];
  }
  if (spine.length+leaves.size!==nodes.length) return doc;
  const dims=nodes.map(n=>n.NodeParams);
  const W=Math.max(...dims.map(n=>n.width)), H=Math.max(...dims.map(n=>n.height));
  const pitch=v=>p.snap && p.grid>0 ? Math.ceil(v/p.grid)*p.grid : v;
  const dx=pitch(W+Math.max(48,p.rank_gap)), dy=pitch(H+Math.max(52,p.gap));
  const scale=(w,h)=>Math.min(width/w,height/h);
  let best=1.15*scale(Math.max(...dims.map(n=>n.x+n.width))-Math.min(...dims.map(n=>n.x)),
                       Math.max(...dims.map(n=>n.y+n.height))-Math.min(...dims.map(n=>n.y)));
  let plan;
  for(let cols=2;cols<spine.length;cols++) {
    const rows=Math.ceil(spine.length/cols);
    if(leaves.size && rows>2) continue;
    const cells=new Map();
    let min=0,max=rows-1;
    for(const [i,k] of spine.entries()) {
      const row=Math.floor(i/cols), col=row%2?cols-1-i%cols:i%cols;
      cells.set(k,[col,row]);
      if(leaves.has(k)) {
        const y=row===0?-1:2;
        cells.set(leaves.get(k),[col,y]);
        min=Math.min(min,y); max=Math.max(max,y);
      }
    }
    const score=scale((cols-1)*dx+W,(max-min)*dy+H);
    if(score>best) {best=score;plan={cells,min};}
  }
  if(!plan)return doc;
  // Persist bends using ordinary editable ports so SVG and the editor agree.
  const ports=new Map(nodes.map(n=>[n.id,[...n.ports]]));
  function attach(id,side,direction) {
    const list=ports.get(id);
    let name='turn-'+side;
    while(list.some(p=>p.id===name))name+='-1';
    list.push({id:name,side,offset:0.5,label:'',direction,value_type:'',max_connections:null});
    return name;
  }
  const byId=new Map(nodes.map(n=>[n.id,n]));
  let incompatible=false;
  const routed=edges.map(e=>{
    const [x,y]=plan.cells.get(e.source),[u,v]=plan.cells.get(e.target);
    const {source_port:s,target_port:t}=e.EdgeParams;
    if(u>x) {
      if(s!=null||t!=null) incompatible=true;
      return e;
    }
    const [a,b]=u<x?['left','right']:v>y?['bottom','top']:['top','bottom'];
    if(s!=null||t!=null) {
      const matches=(node,id,side)=>byId.get(node).ports.some(p=>p.id===id&&p.side===side&&p.offset===.5);
      if(!matches(e.source,s,a)||!matches(e.target,t,b)) incompatible=true;
      return e;
    }
    return {...e,EdgeParams:{...e.EdgeParams,source_port:attach(e.source,a,'output'),
      target_port:attach(e.target,b,'input')}};
  });
  if(incompatible)return doc;
  return {...doc,edges:routed,nodes:nodes.map(n=>{
    const [col,row]=plan.cells.get(n.id), s=n.NodeParams;
    return {...n,ports:ports.get(n.id),NodeParams:{...s,x:col*dx+(W-s.width)/2,y:(row-plan.min)*dy+(H-s.height)/2}};
  })};
}
