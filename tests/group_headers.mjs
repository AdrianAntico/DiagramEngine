import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseSnapshot,clone,key,defaults,positions,routeContext,edgePorts,edgePath,validate,immutableSnapshot,update,projectionKey} from '../js/model';

if(!process.argv[2])throw Error('Pass tests/fixtures/group-headers.json to the bundled test');
const document=parseSnapshot(readFileSync(process.argv[2],'utf8'));
const fingerprint=clone(document);
const routes=(value,previous=null)=>{
 const context=routeContext(value,previous),world=positions(value);
 const paths=value.edges.map(edge=>{
  const source=context.index.get(key(edge.source)),target=context.index.get(key(edge.target));
  const ends=edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),value.LayoutParams);
  return edgePath(edge,...ends,key(edge.source)===key(edge.target),context);
 });
 return {context,paths};
};
const first=routes(document);
assert.equal(first.context.headers.size,3);
assert.deepEqual(document,fingerprint);
const hits=(a,b,r)=>a.x===b.x?a.x>r.x&&a.x<r.right&&Math.max(a.y,b.y)>r.y&&Math.min(a.y,b.y)<r.bottom:
 a.y>r.y&&a.y<r.bottom&&Math.max(a.x,b.x)>r.x&&Math.min(a.x,b.x)<r.right;
for(const path of first.paths){
 assert.equal(path[3].collisions,0);
 for(const header of first.context.headers.values())
  assert.equal(path[3].points.slice(1).some((point,i)=>hits(path[3].points[i],point,header)),false);
}

const change=(edit)=>{const value=clone(document);edit(value);value.edges=document.edges;return value;};
const group=value=>value.nodes.find(n=>n.id==='lane-1');
const variants=[
 change(d=>{group(d).label='Long revised architecture heading / recovery region';}),
 change(d=>{group(d).label='First line\nSecond line';}),
 change(d=>{group(d).label='';}),
 change(d=>{group(d).NodeStyleParams.font_size=27;}),
 change(d=>{group(d).NodeStyleParams.font_family='Courier New';}),
 change(d=>{group(d).NodeStyleParams.font_weight=700;}),
 change(d=>{d.ThemeParams.font_family='Courier New';}),
 change(d=>{group(d).NodeParams.x+=37;group(d).NodeParams.y+=9;}),
 change(d=>{d.nodes.push({...clone(group(d)),id:'empty-group',label:'Other region',NodeParams:{...group(d).NodeParams,x:10000}});}),
 change(d=>{group(d).metadata={note:'Unrelated metadata edit'};}),
];
for(const value of variants){
 validate(value);
 const before=clone(value),incremental=routes(value,first.context),fresh=routes(value);
 assert.deepEqual(incremental.paths,fresh.paths);
 assert.deepEqual(value,before);
}
const noHeading=variants[2],removed=routes(noHeading,first.context);
assert.equal(removed.context.headers.has(key('lane-1')),false);
assert.deepEqual(routes(document,removed.context).paths,first.paths);
const same=routes(variants.at(-1),first.context);
assert.equal(same.context.headers.get(key('lane-1')),first.context.headers.get(key('lane-1')));

const nested=clone(document),outer=clone(nested.nodes[0]);
outer.id='outer';outer.label='Container';outer.NodeParams={...outer.NodeParams,x:40,y:20,width:1200,height:650};
nested.nodes.push(outer);nested.nodes[0].NodeParams.parent='outer';
const nestedBefore=routes(nested),moved=clone(nested);
moved.nodes.at(-1).NodeParams.x+=50;
assert.deepEqual(routes(moved,nestedBefore.context).paths,routes(moved).paths);

const manual=clone(document);
manual.edges[0].EdgeParams.waypoints=[[100,170],[250,170]];
const preserved=routes(manual);
const edge=manual.edges[0],world=positions(manual),source=preserved.context.index.get(key(edge.source)),target=preserved.context.index.get(key(edge.target));
const ends=edgePorts(edge,source,world.get(key(source.id)),target,world.get(key(target.id)),manual.LayoutParams);
assert.deepEqual(edgePath(edge,...ends,false,preserved.context),
 edgePath(edge,...ends,false,{...preserved.context,headers:new Map()}));

const named=clone(document);
named.nodes[0].ports=[{...defaults('Port'),id:'named',side:'right',offset:.5,direction:'output'}];
named.edges[0].source=named.nodes[0].id;named.edges[0].EdgeParams.source_port='named';
assert.equal(routes(named).paths[0][3].collisions,0);
const retained=immutableSnapshot(document);
for(const patch of [{label:'A revised group heading'},
 {NodeStyleParams:{...retained.nodes[0].NodeStyleParams,font_size:27}},
 {NodeStyleParams:{...retained.nodes[0].NodeStyleParams,font_family:'Courier New'}},
 {NodeStyleParams:{...retained.nodes[0].NodeStyleParams,font_weight:700}}]){
 const changed=update(retained,{target:retained.nodes[0].id,...patch});
 assert.notEqual(projectionKey(changed.nodes),projectionKey(retained.nodes));
}
const fill=update(retained,{target:retained.nodes[0].id,NodeStyleParams:{...retained.nodes[0].NodeStyleParams,fill:'#123456'}});
assert.equal(projectionKey(fill.nodes),projectionKey(retained.nodes));
console.log('Group-heading clearance, ten cache variants, nested moves, manual pins and named group ports passed');
