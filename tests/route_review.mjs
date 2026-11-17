import assert from 'node:assert/strict';
import {routeOverlaps} from '../js/route-review';
const edges=[{id:1,source:1,target:'1'},{id:'1',source:2,target:'2'}];
const routes=[{id:1,path:'M 0,0 L 100,0',selfLoop:false},{id:'1',path:'M 20,0 L 120,0',selfLoop:false}];
const before=structuredClone({edges,routes});
assert.deepEqual(routeOverlaps({edges},routes),{pairs:[[1,'1']],complete:true,unassessed:0});
assert.deepEqual(routeOverlaps({edges},[...routes].reverse()).pairs,[[1,'1']]);
assert.deepEqual({edges,routes},before);
assert.equal(routeOverlaps({edges:[edges[0],{...edges[1],source:1}]},routes).pairs.length,0);
for(const path of ['M 92,0 L 120,0','M 20,4 L 120,4','M 50,-10 L 50,10'])
 assert.equal(routeOverlaps({edges},[routes[0],{...routes[1],path}]).pairs.length,0);
assert.equal(routeOverlaps({edges},[{...routes[0],selfLoop:true},routes[1]]).unassessed,1);
assert.equal(routeOverlaps({edges},[{...routes[0],path:'M 0,0 Q 20,20 100,0'},routes[1]]).unassessed,1);
const crowded=Array.from({length:1000},(_,i)=>({id:i,source:'hub',target:'target-'+i}));
const crowdedRoutes=crowded.map(edge=>({id:edge.id,path:'M 0,0 L 100,0',selfLoop:false}));
const bounded=routeOverlaps({edges:crowded},crowdedRoutes);
assert.equal(bounded.complete,false);assert.deepEqual(bounded.pairs,[]);
console.log('Typed identities, exact overlap boundaries, shared endpoints, curved exclusions, source isolation and crowded-channel bounds passed');
