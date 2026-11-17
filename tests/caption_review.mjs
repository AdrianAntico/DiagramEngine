import assert from 'node:assert/strict';
import {newNode,newEdge,defaults,validate,separateCaptions,key} from '../js/model';
import {captionGeometry,captionReview} from '../js/caption-review';

const node=(id,x,y)=>newNode(id,String(id),x,y);
const document=()=>validate({format:'DiagramEngine',version:6,id:'caption-workflow',title:'Supplied process',
 nodes:[node(1,0,100),node('1',500,100)],edges:[{...newEdge('caption',1,'1'),label:'Supplied relationship'}],
 metadata:{zero:-0,value:1.0000000000000002},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,defaults(name)]))});
const d=document();d.edges[0].EdgeParams.routing='straight';
const footprints=new Map([[key('caption'),{width:130,height:26}]]);
const initial=captionGeometry(d,footprints).captions[0];
const obstacle=node('block',initial.x+initial.width-3,initial.y);
obstacle.NodeParams.width=110;obstacle.NodeParams.height=60;
d.nodes.push(obstacle);validate(d);
const before=structuredClone(d),review=captionReview(d,{footprints});
assert.equal(review.complete,true);assert.equal(review.problems.length,1);
assert.deepEqual(review.problems[0].nodes,['block']);assert.deepEqual(d,before);
const separated=separateCaptions(d,null,{footprints});
assert.equal(separated.moved,1);assert.equal(separated.remaining,0);
assert.deepEqual(separated.document.nodes,d.nodes);assert.deepEqual(separated.document.metadata,d.metadata);
assert.equal(Object.is(separated.document.metadata.zero,-0),true);
const changed=separated.document.edges[0],original=d.edges[0];
const distance=Math.hypot(changed.EdgeParams.label_offset_x-original.EdgeParams.label_offset_x,changed.EdgeParams.label_offset_y-original.EdgeParams.label_offset_y);
assert.ok(distance<=12,'Nearest boundary needs only 11 units, not one full label-width jump');
assert.equal(captionReview(separated.document,{footprints}).problems.length,0);
assert.deepEqual(separateCaptions(separated.document,null,{footprints}).document,separated.document);

const pairs=document();pairs.edges=[{...pairs.edges[0],id:1},{...structuredClone(pairs.edges[0]),id:'1'}];
const conflict=captionReview(pairs);
assert.deepEqual(conflict.problems.map(problem=>problem.id),['1',1]);
assert.deepEqual(conflict.problems[0].captions,[1]);assert.deepEqual(conflict.problems[1].captions,['1']);
assert.equal(captionReview(pairs,{workLimit:0}).complete,false);
const many=document();many.edges=Array.from({length:520},(_,i)=>({...structuredClone(many.edges[0]),id:'e'+i}));
const bounded=captionReview(many,{limit:10,workLimit:300});
assert.equal(bounded.count,520);assert.equal(bounded.assessed,10);assert.equal(bounded.complete,false);
assert.throws(()=>separateCaptions(d,['missing']));
console.log(JSON.stringify({nearestDisplacement:distance,typedPairs:true,sourceIsolation:true,signedZero:true,idempotent:true,workBounds:true}));
