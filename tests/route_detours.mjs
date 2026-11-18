import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
const compiled=await build({entryPoints:['js/model.js'],bundle:true,platform:'node',format:'esm',write:false});
const file=join(tmpdir(),'diagramengine-detours-'+process.pid+'.mjs');await writeFile(file,compiled.outputFiles[0].text);
const m=await import(pathToFileURL(file));
const fixture=m.parseData(await readFile('tests/fixtures/staggered-corridors.json','utf8'));
const route=(d,context=m.routeContext(d))=>{
 const world=m.positions(d),edge=d.edges[0],a=context.index.get(m.key(edge.source)),b=context.index.get(m.key(edge.target));
 const ports=m.edgePorts(edge,a,world.get(m.key(a.id)),b,world.get(m.key(b.id)),d.LayoutParams);
 return {geometry:m.edgePath(edge,...ports,false,context),ports,context};
};
const length=g=>g[3].points.reduce((sum,p,i,ps)=>sum+(i?Math.abs(p.x-ps[i-1].x)+Math.abs(p.y-ps[i-1].y):0),0);
for(const direction of ['LR','RL','TB','BT']){
 const d=m.clone(fixture);d.LayoutParams.direction=direction;
 if(direction==='RL')for(const n of d.nodes)n.NodeParams.x=1680-n.NodeParams.x-n.NodeParams.width;
 if(direction==='TB'||direction==='BT')for(const n of d.nodes){const p=n.NodeParams;[p.x,p.y,p.width,p.height]=[p.y,p.x,p.height,p.width];if(direction==='BT')p.y=1680-p.y-p.height;}
 m.validate(d);const before=m.clone(d),r=route(d);
 assert.equal(r.geometry[3].collisions,0);assert.ok(length(r.geometry)<2300,`${direction}: ${length(r.geometry)}`);
 assert.deepEqual(r.geometry[3].points[0],r.ports[0]);assert.deepEqual(r.geometry[3].points.at(-1),r.ports[1]);
 assert.deepEqual(route(d).geometry,r.geometry);assert.deepEqual(d,before);assert.ok(Object.is(d.metadata.zero,-0));
}
const initial=route(fixture),changed={...fixture,nodes:fixture.nodes.map(n=>n.id==='protected-1'?{...n,NodeParams:{...n.NodeParams,y:250}}:n)};
const incremental=route(changed,m.routeContext(changed,initial.context)),fresh=route(changed);
assert.deepEqual(incremental.geometry,fresh.geometry,'Alternate route queries must participate in cache invalidation');
const authored=m.clone(fixture);authored.edges[0].EdgeParams.waypoints=[[240,-1100],[1450,-1100]];
const pinned=route(authored);assert.ok(pinned.geometry[0].includes('-1100'));assert.deepEqual(authored.edges[0].EdgeParams.waypoints,[[240,-1100],[1450,-1100]]);
const simple=m.clone(fixture);simple.nodes=simple.nodes.slice(0,2);const direct=route(simple);assert.equal(length(direct.geometry),1320);assert.equal(direct.geometry[3].points.length,2);
const grouped=m.clone(fixture),group=m.newNode('boundary','Declared infrastructure boundary',-100,-1200);
Object.assign(group.NodeParams,{shape:'group',width:1900,height:3700});
for(const node of grouped.nodes){node.NodeParams.parent=group.id;node.NodeParams.x+=100;node.NodeParams.y+=1200;}
grouped.nodes.unshift(group);const groupBefore=m.clone(grouped);m.validate(grouped);
const groupedRoute=route(grouped);assert.equal(groupedRoute.geometry[3].collisions,0);assert.equal(length(groupedRoute.geometry),length(initial.geometry));assert.deepEqual(grouped,groupBefore);
const named=m.clone(fixture);
named.nodes[0].ports=[{...m.defaults('Port'),id:'out',side:'right',direction:'output',offset:.5}];
named.nodes[1].ports=[{...m.defaults('Port'),id:'in',side:'left',direction:'input',offset:.5}];
Object.assign(named.edges[0].EdgeParams,{source_port:'out',target_port:'in'});m.validate(named);
assert.deepEqual(route(named).geometry,initial.geometry);
console.log(JSON.stringify({directions:4,clearCorridors:true,length:length(initial.geometry),parentLength:4550,portsExact:true,nativeUnchanged:true,manualPinsPreserved:true,incrementalCache:true,straightFastPathUnchanged:true}));
