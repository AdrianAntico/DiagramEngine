import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const bundle=await build({entryPoints:['js/model.js'],bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-crowded-ports-'));
const modulePath=join(temp,'model.mjs');
await writeFile(modulePath,bundle.outputFiles[0].text);
const m=await import(pathToFileURL(modulePath));
await rm(modulePath);await rm(temp,{recursive:true});

function fixture(direction,spacing,grouped){
 const node=(id,label,x,y,width,height)=>{
  const n=m.newNode(id,label,x,y);
  Object.assign(n.NodeParams,{width,height});
  return n;
 };
 const nodes=[
  node(1,'Review contract',0,0,120,76),node('1','Release order',420,180,128,84),
  node('verify','Verify invoice',120+spacing,0,120,76),
  node('archive','Archive record',300-spacing,180,120,84),
 ];
 for(const n of nodes){
  const p=n.NodeParams;
  if(direction==='RL'||direction==='BT')p.x=548-p.x-p.width;
  if(direction==='TB'||direction==='BT')[p.x,p.y,p.width,p.height]=[p.y,p.x,p.height,p.width];
 }
 const [outSide,inSide]=m.defaultSides(direction);
 nodes[0].ports=[{...m.defaults('Port'),id:'approved',side:outSide,offset:.4,direction:'output'}];
 nodes[1].ports=[{...m.defaults('Port'),id:'order',side:inSide,offset:.65,direction:'input'}];
 if(grouped){
  const enclosure=node('ops','Operations',-60,-80,720,720);
  enclosure.NodeParams.shape='group';
  for(const n of nodes){n.NodeParams.parent=enclosure.id;n.NodeParams.x+=60;n.NodeParams.y+=80;}
  nodes.unshift(enclosure);
 }
 const edge=m.newEdge('approval',1,'1','approved','order');
 edge.EdgeParams.routing='orthogonal';
 const d={format:'DiagramEngine',version:6,id:'port-clearance',title:'Purchase approval',nodes,edges:[edge],
  metadata:{zero:-0,ulp:1.0000000000000002},
  ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))};
 d.LayoutParams.direction=direction;
 return m.validate(d);
}

function wire(d,context=m.routeContext(d)){
 const edge=d.edges[0],world=m.positions(d),at=id=>world.get(m.key(id)),find=id=>context.index.get(m.key(id));
 const ports=m.edgePorts(edge,find(edge.source),at(edge.source),find(edge.target),at(edge.target),d.LayoutParams);
 const [path,x,y,route]=m.edgePath(edge,...ports,false,context);
 assert.deepEqual(route.points[0],ports[0]);assert.deepEqual(route.points.at(-1),ports[1]);
 assert.ok(route.points.every((p,i,ps)=>!i||p.x===ps[i-1].x||p.y===ps[i-1].y));
 return {path,x,y,route,context};
}

function physicalIntersections(d,points){
 const world=m.positions(d),edge=d.edges[0];
 let count=0;
 for(const n of d.nodes){
  if(n.id===edge.source||n.id===edge.target||n.NodeParams.shape==='group')continue;
  const {x,y}=world.get(m.key(n.id)),right=x+n.NodeParams.width,bottom=y+n.NodeParams.height;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];
   if(a.x===b.x){
    if(x<a.x&&a.x<right&&Math.min(a.y,b.y)<bottom&&Math.max(a.y,b.y)>y)count++;
   }else if(y<a.y&&a.y<bottom&&Math.min(a.x,b.x)<right&&Math.max(a.x,b.x)>x)count++;
  }
 }
 return count;
}

const measurements=[];
const out=process.argv[2];
if(out)await mkdir(out,{recursive:true});
for(const direction of ['LR','RL','TB','BT'])for(const spacing of [18,24,32])for(const grouped of [false,true]){
 const d=fixture(direction,spacing,grouped),before=m.clone(d),{route,context}=wire(d);
 const length=route.points.slice(1).reduce((sum,p,i)=>sum+Math.abs(p.x-route.points[i].x)+Math.abs(p.y-route.points[i].y),0);
 measurements.push({direction,spacing,grouped,collisions:route.collisions,physical:physicalIntersections(d,route.points),length});
 assert.deepEqual(wire(d).route,route);
 assert.deepEqual(d,before);
 const freed={...d,nodes:d.nodes.filter(n=>n.id!=='verify'&&n.id!=='archive')};
 assert.deepEqual(wire(freed,m.routeContext(freed,context)).route,wire(freed).route);
 const changed={...d,nodes:d.nodes.map(n=>n.id==='verify'?{...n,NodeParams:{...n.NodeParams,y:n.NodeParams.y+160}}:n)};
 assert.deepEqual(wire(changed,m.routeContext(changed,context)).route,wire(changed).route);
 if(out&&direction==='LR'&&spacing===24&&!grouped){
  await writeFile(join(out,'purchase.json'),m.stringifyData(d,2));
  await writeFile(join(out,'purchase.route.json'),JSON.stringify(route,null,2));
 }
}
if(out)await writeFile(join(out,'routes.json'),JSON.stringify(measurements,null,2));
const enclosure=m.parseData(await readFile('tests/fixtures/staggered-corridors.json','utf8'));
for(const [id,x,y,width,height] of [
 ['upper',-120,240,1970,60],['lower',-120,800,1970,60],
 ['left',-120,300,60,500],['right',1790,300,60,500],
]){
 const n=m.newNode(id,'Reserved area',x,y);Object.assign(n.NodeParams,{width,height});enclosure.nodes.push(n);
}
m.validate(enclosure);
const enclosed=wire(enclosure).route;
console.log(JSON.stringify({enclosedCollisions:enclosed.collisions,physical:physicalIntersections(enclosure,enclosed.points),points:enclosed.points.length}));
if(out)await writeFile(join(out,'enclosed.route.json'),JSON.stringify(enclosed,null,2));
console.log(JSON.stringify({cases:measurements.length,clear:measurements.filter(row=>!row.collisions).length,
 physical:measurements.reduce((sum,row)=>sum+row.physical,0),collisions:measurements.reduce((sum,row)=>sum+row.collisions,0)}));
assert.equal(enclosed.collisions,0,'An enclosed staggered corridor needs multiple unobstructed turns');
assert.ok(measurements.every(row=>row.collisions===0),'Both named port exits should fit the existing aisle');

const terminal=fixture('LR',24,false);
terminal.nodes=[
 [1,0,0,120,56],['1',325,299,128,60],['aisle',52,95,182,87],
 ['cabinet',263,-51,156,90],['platform',147,188,112,76],['station',308,111,170,75],
].map(([id,x,y,width,height])=>{
 const node=m.newNode(id,String(id),x,y);
 Object.assign(node.NodeParams,{width,height});
 return node;
});
terminal.nodes[0].ports=[{...m.defaults('Port'),id:'source',side:'left'}];
terminal.nodes[1].ports=[{...m.defaults('Port'),id:'target',side:'top'}];
const terminalEdge=m.newEdge(19,1,'1','source','target');
terminalEdge.EdgeParams.routing='orthogonal';
terminal.edges=[terminalEdge];
m.validate(terminal);
const terminalBefore=m.clone(terminal);
const expected=[[0,28],[-28,28],[-84,28],[-84,287],[389,287],[389,299]];
for(const reverse of [false,true]){
 const doc=m.clone(terminal),edge=doc.edges[0];
 if(reverse){
  [edge.source,edge.target]=[edge.target,edge.source];
  [edge.EdgeParams.source_port,edge.EdgeParams.target_port]=[edge.EdgeParams.target_port,edge.EdgeParams.source_port];
 }
 const {route,x,y}=wire(doc);
 assert.deepEqual(route.points.map(point=>[point.x,point.y]),reverse?expected.toReversed():expected);
 assert.equal(route.collisions,0);
 assert.equal(physicalIntersections(doc,route.points),0);
 assert.deepEqual([x,y],[-13,287],'Caption anchor follows the actual route midpoint');
}
assert.deepEqual(terminal,terminalBefore);
assert.ok(Object.is(terminal.metadata.zero,-0));
const manual=m.clone(terminal);
manual.edges[0].EdgeParams.waypoints=[[-84,287],[389,287]];
assert.equal(wire(manual).path,'M 0,28 L -16,28 L -84,28 L -84,287 L 389,287 L 389,291 L 389,299');
console.log('Clear source and target leads omit doubled-back ink and retain authored waypoints');
