import assert from 'node:assert/strict';
import {build} from 'esbuild';

const compiled=await build({entryPoints:['js/model.js'],bundle:true,platform:'node',format:'esm',write:false});
const model=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const owner=model.newNode(1,'Supplied observations',400,300);
Object.assign(owner.NodeParams,{shape:'rectangle',width:180,height:90});
const origin={x:400,y:300},layout=model.defaults('LayoutParams');
const vectors={top:[0,-1],right:[1,0],bottom:[0,1],left:[-1,0]};
const port=(id,side,offset)=>({...model.defaults('Port'),id,side,offset});
const point=({x,y})=>({x,y});
const inside=({x,y})=>x>400&&x<580&&y>300&&y<390;
const outerStep=(a,b,[dx,dy])=>{
 assert.ok((b.x-a.x)*dx+(b.y-a.y)*dy>0);
 assert.equal((b.x-a.x)*dy-(b.y-a.y)*dx,0);
};

let cases=0;
for(const routing of ['curve','orthogonal','straight']){
 for(const start of Object.keys(vectors))for(const end of Object.keys(vectors)){
  for(const offset of [0,.5,1]){
   owner.ports=[port('out',start,.5),port('return',end,offset)];
   const edge=model.newEdge('review',1,1,'Repeat supplied verification');
   Object.assign(edge.EdgeParams,{routing,source_port:'out',target_port:'return'});
   const old=model.clone(edge);
   const ports=model.edgePorts(edge,owner,origin,owner,origin,layout);
   const [path,x,y,{points}]=model.edgePath(edge,...ports,true);
   assert.deepEqual(points[0],point(ports[0]));
   assert.deepEqual(points.at(-1),point(ports[1]));
   outerStep(points[0],points[1],vectors[start]);
   outerStep(points.at(-1),points.at(-2),vectors[end]);
   for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    assert.equal(a.x===b.x||a.y===b.y,true);
    assert.equal(inside({x:(a.x+b.x)/2,y:(a.y+b.y)/2}),false);
   }
   assert.equal(inside({x,y}),false);
   assert.ok((routing==='curve')===path.includes(' Q '));
   assert.deepEqual(edge,old);
   assert.deepEqual(model.edgePath(edge,...ports,true),[path,x,y,{points}]);
   cases++;
  }
 }
}
owner.ports=[port('out','top',.5),port('return','left',.5)];
const edge=model.newEdge('authored',1,1,'Manual review');
Object.assign(edge.EdgeParams,{source_port:'out',target_port:'return',waypoints:[[380,552],[325,568]]});
const anchors=model.edgePorts(edge,owner,origin,owner,origin,layout);
assert.deepEqual(model.edgePath(edge,...anchors,true),model.edgePath(edge,...anchors,false));
assert.deepEqual(edge.EdgeParams.waypoints,[[380,552],[325,568]]);
console.log(JSON.stringify({automaticCases:cases,manualPrecedence:true}));
