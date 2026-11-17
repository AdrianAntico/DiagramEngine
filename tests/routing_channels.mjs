import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clone,key,parseSnapshot,positions,routeContext,edgePorts,edgePath} from '../js/model';

if(!process.argv[2])throw Error('Pass tests/fixtures/shared-channels.json to the bundled test');
const fixtures=JSON.parse(readFileSync(process.argv[2],'utf8'));
function sharedLength(a,b,c,d){
 if(a.x===b.x&&c.x===d.x&&a.x===c.x)
  return Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y))-Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y));
 if(a.y===b.y&&c.y===d.y&&a.y===c.y)
  return Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))-Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x));
 return 0;
}
for(const {name,document} of fixtures){
 const value=parseSnapshot(JSON.stringify(document)),before=clone(value);
 const context=routeContext(value),world=positions(value);
 const route=edge=>{
  const a=context.index.get(key(edge.source)),b=context.index.get(key(edge.target));
  return edgePath(edge,...edgePorts(edge,a,world.get(key(a.id)),b,world.get(key(b.id)),value.LayoutParams),key(a.id)===key(b.id),context);
 };
 const paths=value.edges.map(route);
 for(let i=0;i<paths.length;i++){
  if(!value.edges[i].EdgeParams.waypoints.length)assert.equal(paths[i][3].collisions,0,name);
  for(let j=0;j<i;j++){
   const endpoints=[value.edges[i].source,value.edges[i].target,value.edges[j].source,value.edges[j].target].map(key);
   if(new Set(endpoints).size!==4)continue;
   const p=paths[i][3].points,q=paths[j][3].points;
   for(let k=1;k<p.length;k++)for(let l=1;l<q.length;l++)
    assert.ok(sharedLength(p[k-1],p[k],q[l-1],q[l])<=8,name+' has ambiguous disjoint connection channels');
  }
 }
 // Cached reads and caller order must preserve the same geometric result.
 for(let i=value.edges.length-1;i>=0;i--)assert.deepEqual(route(value.edges[i]),paths[i]);
 assert.deepEqual(value,before);
}
console.log('Both original professional fixtures preserve source and avoid disjoint shared channels');
