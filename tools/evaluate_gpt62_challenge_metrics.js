// Executed in Chrome on each engine's actual exported SVG at the same contain-fit size.
(spec) => {
  const svg = document.querySelector('svg');
  const box = el => {
    const {x,y,width,height} = el.getBoundingClientRect();
    return {x,y,width,height};
  };
  const overlap = (a,b) => Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>0.25 &&
    Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>0.25;
  const de = !!svg.querySelector('[data-node-id]');
  const text = [...svg.querySelectorAll('text')].filter(el=>el.textContent.trim());
  const label = (el) => el.children.length ? [...el.children].map(t=>t.textContent).join(' ') : el.textContent;
  const nodes = new Map();
  for (const item of svg.querySelectorAll(de ? '[data-node-id]' : 'g.node')) {
    const id = de ? JSON.parse(item.dataset.nodeId) : item.querySelector('title').textContent;
    const shape = item.querySelector('rect,polygon,path');
    if (spec.nodes.some(n=>n[0]===id)) nodes.set(id,box(shape));
  }
  const paths = new Map();
  function orientation(p,q,r) { return (q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x); }
  for (const el of svg.querySelectorAll(de ? '[data-edge-id]' : 'g.edge path')) {
    const id = de ? JSON.parse(el.dataset.edgeId) : el.closest('.edge').id;
    const segments=[], matrix=el.getScreenCTM(), coords=[];
    // Both engines emit axis-parallel paths. Graphviz encodes straight spans as
    // collinear monotone cubics. Collapse those exactly, retaining every turn.
    const tokens=el.getAttribute('d').match(/[MLC]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if(el.getAttribute('d').replace(/[MLC,\s\d+.eE-]/g,'')) throw Error('Unsupported path command: '+id);
    let k=0, command, last;
    const pair=()=>({x:Number(tokens[k++]),y:Number(tokens[k++])});
    while(k<tokens.length) {
      if(['M','L','C'].includes(tokens[k])) command=tokens[k++];
      if(command==='M' || command==='L') {
        last=pair(); coords.push(last); command='L';
      } else if(command==='C') {
        const c1=pair(),c2=pair(),end=pair(),group=[last,c1,c2,end];
        if(!['x','y'].some(axis=>group.every(p=>Math.abs(p[axis]-last[axis])<.001)))
          throw Error('Nonlinear cubic outside orthogonal contract: '+id);
        for(const axis of ['x','y']) {
          const span=end[axis]-last[axis];
          if(group.slice(1).some((p,j)=>(p[axis]-group[j][axis])*span<-.001))
            throw Error('Backtracking cubic: '+id);
        }
        last=end;coords.push(last);
      } else throw Error('Unsupported path: '+id);
    }
    for(let j=1;j<coords.length;j++) {
      const a=coords[j-1],b=coords[j];
      if(a.x===b.x && a.y===b.y) continue;
      const screen=p=>new DOMPoint(p.x,p.y).matrixTransform(matrix);
      const p=screen(a),q=screen(b),prior=segments.at(-1);
      if(prior && Math.abs(orientation(prior[0],p,q))<1e-6 &&
        (p.x-prior[0].x)*(q.x-p.x)+(p.y-prior[0].y)*(q.y-p.y)>0) prior[1]=q;
      else segments.push([p,q]);
    }
    paths.set(id,segments);
  }
  const crossings=[],intrusions=[],captionOverlaps=[],captionNodeOverlaps=[],fonts=[];
  const labels=new Map(text.map(el=>[label(el),el]));
  const missing=spec.groups.map(n=>de?n[1].toUpperCase():n[1]).concat(spec.nodes.map(n=>n[1])).concat(spec.edges.map(e=>e[2]).filter(Boolean)).filter(l=>!labels.has(l));
  if(missing.length || nodes.size!==spec.nodes.length || paths.size!==spec.edges.length)
    throw Error('Incomplete rendered structure '+JSON.stringify({missing,nodes:nodes.size,paths:paths.size}));
  for(const el of text){
    const m=el.getScreenCTM();
    fonts.push(parseFloat(getComputedStyle(el).fontSize)*Math.hypot(m.a,m.b));
  }
  const captions=spec.edges.filter(e=>e[2]).map(e=>[e[2],box(labels.get(e[2]))]);
  for(let i=0;i<captions.length;i++){
    const [name,b]=captions[i];
    for(const [other,c] of captions.slice(i+1)) if(overlap(b,c))captionOverlaps.push([name,other]);
    for(const [id,c] of nodes) if(overlap(b,c))captionNodeOverlaps.push([name,id]);
  }
  function enters(p,q,b) {
    let lo=0,hi=1;
    for(const [v,d,a,z] of [[p.x,q.x-p.x,b.x+.5,b.x+b.width-.5],[p.y,q.y-p.y,b.y+.5,b.y+b.height-.5]]){
      if(Math.abs(d)<1e-8){if(v<=a||v>=z)return false;continue;}
      const u=(a-v)/d,w=(z-v)/d;lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w));
    }
    return hi-lo>1e-6;
  }
  spec.edges.forEach(([s,t],i)=>{
    const id='e'+i,segments=paths.get(id);
    for(const [node,b] of nodes)if(node!==s&&node!==t&&segments.some(([p,q])=>enters(p,q,b)))intrusions.push([id,node]);
    for(let j=i+1;j<spec.edges.length;j++){
      const [u,v]=spec.edges[j];if([s,t].includes(u)||[s,t].includes(v))continue;
      const other='e'+j;
      if(segments.some(([a,b])=>paths.get(other).some(([c,d])=>
        orientation(a,b,c)*orientation(a,b,d)<-1e-6 && orientation(c,d,a)*orientation(c,d,b)<-1e-6)))crossings.push([id,other]);
    }
  });
  return {nonincidentCrossingPairs:crossings,unrelatedNodeIntrusions:intrusions,captionOverlaps,captionNodeOverlaps,
    minimumFittedFontPx:Math.min(...fonts),leafNodes:nodes.size,paths:paths.size,captions:captions.length};
}
