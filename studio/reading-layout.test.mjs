import test from 'node:test';
import assert from 'node:assert/strict';
import {readingLayout} from '../js/reading-layout.js';
function sample(n=8) {
  const nodes=Array.from({length:n},(_,i)=>({id:i,ports:[],NodeParams:{x:i*260,y:0,width:180,height:90}}));
  const edges=nodes.slice(1).map(({id})=>({source:id-1,target:id,EdgeParams:{waypoints:[],direction:'directed'}}));
  return {nodes,edges,LayoutParams:{algorithm:'dagre',direction:'LR',rank_gap:80,gap:40}};
}
test('turns route through facing ports and are stable on repeated arrangement',()=>{
 const doc=sample(), next=readingLayout(doc,1024,320);
 assert.equal(new Set(next.nodes.map(n=>n.NodeParams.y)).size,2);
 assert.equal(next.nodes[3].ports[0].side,'bottom');
 assert.equal(next.nodes[4].ports[0].side,'top');
 assert.equal(next.nodes[4].ports[1].side,'left');
 assert.deepEqual(doc,sample());
 assert.deepEqual(readingLayout({...doc,nodes:doc.nodes.map((n,i)=>({...n,ports:next.nodes[i].ports})),edges:next.edges},1024,320),next);
});
test('mixed typed identities and branch direction survive folding',()=>{
 const doc=sample(9);
 doc.nodes[8].id='1';doc.edges[7].target='1';doc.edges[7].source=3;
 const next=readingLayout(doc,1024,652);
 assert.equal(next.nodes[8].NodeParams.x,next.nodes[3].NodeParams.x);
 assert.equal(next.nodes[8].ports[0].side,'bottom');
 assert.deepEqual(next.edges.map(e=>[e.source,e.target]),doc.edges.map(e=>[e.source,e.target]));
});
test('small gains, unsupported directions, fixed paths and joins keep standard layout',()=>{
 for(const change of [d=>d.edges[0].EdgeParams.waypoints.push([30,20]),d=>d.edges[1].target=1,
  d=>d.LayoutParams.direction='TB',d=>d.nodes[0].NodeParams.parent=1,d=>d.edges[0].label='approve',d=>d.edges[0].EdgeParams.source_port='out']){
  const d=sample();change(d);assert.equal(readingLayout(d,1024,652),d);
 }
 const d=sample();assert.equal(readingLayout(d,3000,150),d);
});
