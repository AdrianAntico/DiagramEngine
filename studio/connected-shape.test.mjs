import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {fileURLToPath} from "node:url";

const bundle=await build({stdin:{contents:
 "export {connectedShape} from './js/connected-shape'; export {newNode, validate} from './js/model'; export {makeTemplate} from './js/templates';",
 resolveDir:fileURLToPath(new URL("../",import.meta.url))},bundle:true,format:"esm",platform:"node",write:false});
const {connectedShape,newNode,validate,makeTemplate}=await import("data:text/javascript;base64,"+
 Buffer.from(bundle.outputFiles[0].contents).toString("base64"));

function fixture(direction,port=null){
 const document=makeTemplate("approval"),container=newNode("lane","Lane",0,0,"group");
 Object.assign(container.NodeParams,{width:1300,height:1200});
 const source=newNode(7,"Source",560,540),neighbor=newNode("7","Hidden obstruction",560,540);
 source.NodeParams.parent=neighbor.NodeParams.parent="lane";
 if(port)source.ports=[port];
 const signed={negativeZero:-0,precision:1.0000000000000002};
 source.metadata=signed;
 neighbor.metadata={diagramStudioLayer:"hidden"};
 const views={LR:["x",1],RL:["x",-1],TB:["y",1],BT:["y",-1]};
 const [axis,sign]=views[direction];
 neighbor.NodeParams[axis]+=sign*200;
 return {...document,nodes:[container,source,neighbor],edges:[],metadata:{diagramStudioLayers:[
  {id:"base",name:"Base",visible:true,locked:false},{id:"hidden",name:"Hidden",visible:false,locked:false},
  {id:"active",name:"Active",visible:true,locked:false}]},LayoutParams:{...document.LayoutParams,direction}};
}

test("connected shapes stay in the selected directional lane and avoid authored siblings",()=>{
 for(const [direction,axis,sign] of [["LR","x",1],["RL","x",-1],["TB","y",1],["BT","y",-1]]){
  const document=fixture(direction);
  const result=validate(connectedShape(document,7,null,newNode("target"),"link","active"));
  const [,,peer,target]=result.nodes;
  assert.equal(target.NodeParams.parent,"lane");
  assert.deepEqual(result.nodes.slice(0,3),document.nodes);
  const size=axis==="x"?"width":"height",a=peer.NodeParams,b=target.NodeParams;
  assert.ok(sign>0?b[axis]>=a[axis]+a[size]+28:b[axis]+b[size]+28<=a[axis],direction);
  assert.equal(result.edges[0].source,7);
  assert.equal(result.edges[0].EdgeParams.source_port,null);
 }
});

test("named output creates a matching layer-local target and refuses a full port",()=>{
 const port={id:"telemetry",label:"Telemetry",side:"top",offset:.5,direction:"both",
  value_type:"measurement",max_connections:1};
 const document=fixture("LR",port);
 const result=validate(connectedShape(document,7,"telemetry",newNode("target"),"link","active"));
 const target=result.nodes.at(-1),edge=result.edges[0];
 assert.deepEqual(target.ports.map(p=>[p.id,p.side,p.direction,p.value_type]),
  [["input","bottom","input","measurement"]]);
 assert.ok(target.NodeParams.y<document.nodes[1].NodeParams.y);
 assert.equal(target.metadata.diagramStudioLayer,"active");
 assert.equal(edge.metadata.diagramStudioLayer,"active");
 assert.equal(edge.EdgeParams.source_port,"telemetry");
 assert.equal(edge.EdgeParams.target_port,"input");
 assert.ok(Object.is(result.nodes[1].metadata.negativeZero,-0));
 assert.equal(result.nodes[1].metadata.precision,1.0000000000000002);
 assert.throws(()=>connectedShape(result,7,"telemetry",newNode("extra"),"extra-link","active"),/Port capacity exceeded/);
 assert.equal(result.edges.length,1);
});

test("a missing output or an occupied lane refuses without altering the source",()=>{
 const document=fixture("BT",{id:"incoming",label:"Inbound",side:"top",offset:.5,direction:"input",
  value_type:"measurement",max_connections:1});
 assert.throws(()=>connectedShape(document,7,null,newNode("target"),"link","active"),/available output port/);
 assert.throws(()=>connectedShape(document,7,"incoming",newNode("target"),"link","active"),/output port/);
 const plain=fixture("BT");
 plain.nodes[1].NodeParams.y=70;
 assert.throws(()=>connectedShape(plain,7,null,newNode("target"),"link","active"),/No room/);
 assert.equal(plain.nodes.length,3);
 assert.equal(plain.edges.length,0);
});
