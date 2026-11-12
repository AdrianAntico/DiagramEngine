import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {zipSync,unzipSync,strFromU8,strToU8} from 'fflate';

const root=new URL('fixtures/vsdx/',import.meta.url);
const simple=readFileSync(new URL('upstream-simple-connector.vsdx',root));
const connected=readFileSync(new URL('upstream-attached-connectors.vsdx',root));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(simple),'92e8ad6155c95a3e9f94e62215a3ba7c7b0739ac870deadb63cab5d6b2dd30bc');
assert.equal(sha(connected),'6c0f92fe2ba10e2323609ee97391dd17f5e1fd3cefdcdfb726a5ef7d5ca6a566');
const invoke=(bytes,page=null)=>spawnSync(process.execPath,['inst/assets/kernel.mjs'],{
 input:JSON.stringify({operation:'import',format:'vsdx',text:Buffer.from(bytes).toString('base64'),page}),encoding:'utf8'
});
function imported(bytes,page=null){
 const result=invoke(bytes,page);
 assert.equal(result.status,0,result.stderr);
 return JSON.parse(result.stdout);
}
function refuses(bytes,page,diagnostic){
 const result=invoke(bytes,page);
 assert.equal(result.status,1);
 assert.match(result.stderr,diagnostic);
}
function edit(bytes,part,fn){
 const files=unzipSync(bytes),before=strFromU8(files[part]),after=fn(before);
 assert.notEqual(before,after);
 files[part]=strToU8(after);
 return zipSync(files);
}
const simpleDoc=imported(simple);
assert.deepEqual(simpleDoc.nodes.map(n=>[n.id,n.label]),[['1','Shape A\n'],['5','Shape B\n']]);
assert.equal(simpleDoc.nodes[0].metadata.visio.pinInches[0],1.332677148526936);
assert.equal(simpleDoc.nodes[0].NodeParams.x,24);
const originalData=simpleDoc.nodes[0].metadata.visio.shapeData;
assert.equal(originalData[0].name,'my_property_name');
assert.equal(originalData[0].value,'property value');
assert.equal(originalData[0].cells.find(cell=>cell.name==='Label').raw,'my_property_label');
const typed=edit(simple,'visio/pages/page1.xml',t=>t
 .replace("<Cell N='Value' V='property value' U='STR'/>","<Cell N='Value' V='-0' U='NUM' F='-0'/>")
 .replace("<Cell N='Type' V='0'/>","<Cell N='Type' V='2'/>"));
const typedData=imported(typed).nodes[0].metadata.visio.shapeData[0];
assert(Object.is(typedData.value,-0));
assert.equal(typedData.cells.find(cell=>cell.name==='Value').formula,'-0');
const d=imported(connected,'Page-1');
assert.deepEqual(d.edges.map(e=>[e.id,e.source,e.target]),[['6','1','2'],['7','2','5']]);
assert.deepEqual(d.edges.map(e=>e.EdgeParams.direction),['undirected','undirected']);
assert.equal(d.edges[1].metadata.visio.begin[0],3.444881779822796);
assert.equal(d.nodes[1].ports[1].side,'bottom');
assert.equal(d.nodes[1].ports[1].offset,0.18181818702742414);
assert.equal(imported(connected,'Page-2').metadata.interchange.pageId,'4');
refuses(connected,null,/Choose page by name: Page-1, Page-2, Page-3/);
refuses(connected,'absent',/Expected one page named absent/);
refuses(connected,'Page-3',/unsupported master or foreign object/);
refuses(Buffer.from('not a zip'),null,/Expected a ZIP drawing/);
const page='visio/pages/page1.xml';
const derived=edit(simple,page,t=>t.replace('<Shapes>',"<Shapes><Shape ID='91' Type='Group' LineStyle='0' FillStyle='0' TextStyle='0'>"+
 "<Cell N='PinX' V='0'/><Cell N='PinY' V='0'/><Cell N='LocPinX' V='0'/><Cell N='LocPinY' V='0'/>"+
 "<Cell N='Width' V='8.26771653543307'/><Cell N='Height' V='11.69291338582677'/><Shapes>")
 .replace('</Shapes></PageContents>','</Shapes></Shape></Shapes></PageContents>'));
assert.deepEqual(imported(derived).nodes.map(n=>[n.id,n.NodeParams.shape,n.NodeParams.parent]),[
 ['91','group',null],['1','rectangle','91'],['5','rectangle','91']
]);
const styled=edit(simple,page,t=>t.replace("<Cell N='Angle' V='0'/>","<Cell N='Angle' V='0'/><Cell N='FillForegnd' V='#AA5533'/><Cell N='LineColor' V='#004466'/>"));
assert.equal(imported(styled).nodes[0].NodeStyleParams.fill,'#AA5533');
assert.equal(imported(styled).nodes[0].NodeStyleParams.border_color,'#004466');
refuses(edit(simple,page,t=>t.replace("<Cell N='Angle' V='0'/>","<Cell N='Angle' V='0.1'/>")),null,/rotation or reflection/);
refuses(edit(simple,page,t=>t.replace('<PageContents','<!DOCTYPE PageContents><PageContents')),null,/Invalid or unsafe XML/);
refuses(edit(connected,page,t=>t.replace("FromCell='EndX'","FromCell='PinX'")),'Page-1',/Unsupported attachment/);
refuses(edit(simple,'[Content_Types].xml',t=>t.replace('visio.drawing.main','visio.drawing.macroEnabled.main')),null,/non-macro VSDX/);
const route=edit(connected,page,t=>{
 const start=t.indexOf("<Shape ID='6'"),section=t.indexOf("<Section N='Geometry'",start),end=t.indexOf('</Section>',section)+10;
 const row=(type,index,x,y)=>"<Row T='"+type+"' IX='"+index+"'><Cell N='X' V='"+x+"'/><Cell N='Y' V='"+y+"'/></Row>";
 return t.slice(0,section)+"<Section N='Geometry' IX='0'>"+row('MoveTo',1,0,0)+row('LineTo',2,.2,.25)+
  row('LineTo',3,.6358267353988465,.25)+row('LineTo',4,.6358267353988465,0)+'</Section>'+t.slice(end);
});
const e=imported(route,'Page-1').edges[0];
assert.equal(e.EdgeParams.waypoints.length,2);
assert.equal(e.EdgeParams.waypoints[0][0],(2.415354251861572+.2)*96);
assert.deepEqual(e.metadata.visio.localPoints[1],[.2,.25]);
const external=spawnSync(process.execPath,['inst/assets/kernel.mjs'],{
 input:JSON.stringify({operation:'export',format:'drawio',document:d}),encoding:'utf8'
});
assert.equal(external.status,0,external.stderr);
const xml=JSON.parse(external.stdout);
assert.match(xml,/exitX=0\.18181818702742414;exitY=1;exitPerimeter=0;/);
assert.match(xml,/entryX=0\.8181818129725763;entryY=0;entryPerimeter=0;/);
const literal=(text,preserve=false)=>spawnSync(process.execPath,['inst/assets/kernel.mjs'],{
 input:JSON.stringify({operation:'import',format:'drawio',text,preserve}),encoding:'utf8'
});
const restored=literal(xml);
assert.equal(restored.status,0,restored.stderr);
const l=JSON.parse(restored.stdout);
assert.deepEqual(l.nodes[1].ports.map(p=>[p.side,p.offset]),[['left',.5],['bottom',.18181818702742414]]);
assert.deepEqual(l.nodes[2].ports.map(p=>[p.side,p.offset]),[['top',.8181818129725763]]);
assert.deepEqual(JSON.parse(literal(xml,true).stdout),d);
const unsupported=literal(xml.replace('exitPerimeter=0;','exitPerimeter=0;exitDx=2;'));
assert.equal(unsupported.status,1);
assert.match(unsupported.stderr,/Perimeter=0 and zero offsets/);
const groupedTarget=readFileSync(new URL('fixtures/drawio/grouped-target-reexport.drawio',import.meta.url),'utf8');
const targetResult=literal(groupedTarget);
assert.equal(targetResult.status,0,targetResult.stderr);
const group=JSON.parse(targetResult.stdout);
assert.deepEqual(group.nodes.map(n=>[n.label,n.NodeParams.shape,n.NodeParams.parent]),[
 ['Review lane','group',null],['Intake','rectangle','n0'],['Reviewed','rectangle','n0'],['Archive','database',null]
]);
assert.equal(group.nodes[1].NodeStyleParams.fill,'#DFEFF9');
assert.equal(group.nodes[2].NodeStyleParams.border_color,'#8D571F');
assert.equal(group.nodes[1].ports[0].offset,.3125);
assert.equal(group.nodes[2].ports[0].offset,.625);
assert.deepEqual(group.edges.map(edge=>[edge.source,edge.target,edge.EdgeParams.direction]),[
 ['n1','n2','directed'],['n2','n3','directed']
]);
assert.deepEqual(group.edges[0].EdgeParams.waypoints,[[310,105],[310,271.375]]);
const wrap=(id,x,y,width,height)=>"<Shape ID='"+id+"' Type='Group' LineStyle='0' FillStyle='0' TextStyle='0'>"+
 "<Cell N='PinX' V='"+x+"'/><Cell N='PinY' V='"+y+"'/><Cell N='LocPinX' V='0'/><Cell N='LocPinY' V='0'/>"+
 "<Cell N='Width' V='"+width+"'/><Cell N='Height' V='"+height+"'/><Shapes>";
const nested=edit(route,page,text=>text.replace('<Shapes>','<Shapes>'+wrap(91,.5,.2,9,12)+wrap(92,1,.3,8.3,11.7))
 .replace('</Shapes><Connects>','</Shapes></Shape></Shapes></Shape></Shapes><Connects>'));
const nestedDoc=imported(nested,'Page-1');
assert.deepEqual(nestedDoc.nodes.slice(0,3).map(n=>[n.id,n.NodeParams.parent]),[['91',null],['92','91'],['1','92']]);
assert.deepEqual(nestedDoc.edges.map(edge=>[edge.id,edge.source,edge.target]),[['6','1','2'],['7','2','5']]);
assert.equal(nestedDoc.edges[0].metadata.visio.parent,'92');
assert.deepEqual(nestedDoc.edges[0].metadata.visio.begin,[2.415354251861572,10.65551182326173]);
assert.equal(nestedDoc.edges[0].metadata.visio.worldBegin[0],2.415354251861572+1.5);
assert.equal(nestedDoc.edges[0].EdgeParams.waypoints[0][0],(2.415354251861572+1.5+.2)*96);
const actualNested=readFileSync(new URL('fixtures/drawio/nested-authored.drawio',import.meta.url),'utf8');
const nestedTarget=literal(actualNested);
assert.equal(nestedTarget.status,0,nestedTarget.stderr);
const targetNested=JSON.parse(nestedTarget.stdout),containers=targetNested.nodes.filter(n=>n.NodeParams.shape==='group');
assert.equal(containers.length,2);
assert.equal(containers[1].NodeParams.parent,containers[0].id);
assert(containers.every(n=>n.label===''&&n.NodeStyleParams.opacity===0&&n.NodeStyleParams.border_width===0));
assert.deepEqual(targetNested.edges[0].EdgeParams.waypoints,[[200,74],[200,175]]);
assert.deepEqual(targetNested.nodes.find(n=>n.id==='a').ports[0].offset,.25);
assert.deepEqual(targetNested.nodes.find(n=>n.id==='b').ports[0].offset,.625);
const nestedExport=spawnSync(process.execPath,['inst/assets/kernel.mjs'],{
 input:JSON.stringify({operation:'export',format:'drawio',document:targetNested}),encoding:'utf8'
});
assert.equal(nestedExport.status,0,nestedExport.stderr);
assert.equal((JSON.parse(nestedExport.stdout).match(/style="group" connectable="0"/g)||[]).length,2);
assert.deepEqual(JSON.parse(literal(JSON.parse(nestedExport.stdout),true).stdout),targetNested);
console.log('VSDX: two public files, distinct pages, cached geometry, editable named attachments, derived groups/styles/waypoints and refusal cases passed.');
