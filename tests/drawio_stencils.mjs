
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const module=await build({stdin:{contents:"export * from './js/model.js'; export * from './js/interchange.js';",resolveDir:process.cwd()},
 bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-drawio-stencils-')),file=join(temp,'model.mjs');
await writeFile(file,module.outputFiles[0].text);
const model=await import(pathToFileURL(file));
await rm(temp,{recursive:true,force:true});

const styles=[
 ['terminator','mxgraph.flowchart.terminator'],
 ['input-output','parallelogram;size=0.23;perimeter=parallelogramPerimeter;arcSize=12'],
 ['subprocess','process;size=0.14'],
 ['internal-storage','internalStorage;dx=15;dy=15;arcSize=8'],
 ['preparation','hexagon;perimeter=hexagonPerimeter2;size=0.27'],
 ['off-page','offPageConnector;size=0.5']
];
const cells=styles.map(([,style],i)=>'<mxCell id="v'+i+'" vertex="1" parent="1" value="Literal '+i+
 '" style="html=0;whiteSpace=wrap;shape='+style+';"><mxGeometry x="'+(25+220*i)+'" y="65" width="180" height="90" as="geometry"/></mxCell>');
const edge='<mxCell id="link" parent="1" edge="1" source="v0" target="v1" style="edgeStyle=orthogonalEdgeStyle;endArrow=classic;"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="205" y="-0.0"/></Array></mxGeometry></mxCell>';
const xml='<mxfile><diagram name="Independently authored literal flowchart"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+cells.join('')+edge+'</root></mxGraphModel></diagram></mxfile>';
const literal=await model.importInterchange(xml,'drawio',false);
assert.deepEqual(literal.nodes.map(n=>n.NodeParams.shape),styles.map(([shape])=>shape));
assert.equal(literal.edges[0].source,'v0');
assert.equal(literal.edges[0].target,'v1');
assert(Object.is(literal.edges[0].EdgeParams.waypoints[0][1],-0));
const exported=await model.exportInterchange(literal,'drawio');
for(const [,style] of styles)assert(exported.includes('shape='+style.split(';')[0]+';'));
assert.deepEqual(await model.importInterchange(exported,'drawio'),literal);
const readback=await model.importInterchange(exported,'drawio',false);
assert.deepEqual(readback.nodes.map(n=>n.NodeParams),literal.nodes.map(n=>n.NodeParams));
for(const [changed,match] of [
 [xml.replace('html=0','html=1').replace(/value="[^"]*"/,'value="&lt;b&gt;unsafe&lt;/b&gt;"'),/Rich HTML/],
 [xml.replace('hexagonPerimeter2','userCallback'),/Unsupported drawio flowchart perimeter/],
 [xml.replace('size=0.23','size=Infinity'),/Unsupported drawio flowchart geometry/],
 [xml.replace('y="-0.0"','y=""'),/waypoints need both/]
]){
 await assert.rejects(model.importInterchange(changed,'drawio',false),match);
}
const fixedDrawing=(anchors,source='rhombus;',target='rounded=1;')=>`<mxGraphModel><root>
 <mxCell id="0"/><mxCell id="1" parent="0"/>
 <mxCell id="decision" vertex="1" parent="1" value="Approved?" style="${source}">
  <mxGeometry x="385" y="145" width="132" height="104" as="geometry"/>
 </mxCell>
 <mxCell id="action" vertex="1" parent="1" value="Issue approval" style="${target}">
  <mxGeometry x="640" y="130" width="160" height="80" as="geometry"/>
 </mxCell>
 <mxCell id="result" edge="1" parent="1" source="decision" target="action" value="Yes" style="edgeStyle=orthogonalEdgeStyle;${anchors}">
  <mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="570" y="-0.0"/><mxPoint x="590" y="170"/></Array></mxGeometry>
 </mxCell>
</root></mxGraphModel>`;
const attachment=(d,role)=>{
 const e=d.edges[0],n=d.nodes.find(n=>n.id===e[role]),g=n.NodeParams;
 const p=n.ports.find(p=>p.id===e.EdgeParams[role+'_port']);
 const {x,y}=model.portPoint(g,p.side,p.offset);
 return [n.id,p.side,p.offset,g.x+x,g.y+y];
};
const fixed=await model.importInterchange(fixedDrawing('exitX=.75;exitY=.25;entryX=0;entryY=.5;'),'drawio');
assert.deepEqual(attachment(fixed,'source'),['decision','right',.25,484,171]);
assert.deepEqual(attachment(fixed,'target'),['action','left',.5,640,170]);
assert.equal(fixed.nodes[0].NodeParams.shape,'diamond');
assert.equal(fixed.nodes[1].NodeParams.shape,'roundrect');
const decision=fixed.nodes[0],decisionBefore=model.clone(decision);
const textMetrics={textAlign:'center',measureText(text){return {width:text.length*8,
 actualBoundingBoxAscent:11,actualBoundingBoxDescent:3};}};
assert.equal(model.diamondSingleLineWidth(decision,'Inter',textMetrics),87.5);
assert.deepEqual(model.nodeSVGLabel(decision,'Inter',textMetrics).lines,['Approved?']);
assert.equal(textMetrics.textAlign,'center');
for(const variation of [
 {label:'No'},{label:'Approval requirements satisfied?'},{label:'Approved?\nConfirm'},
 {NodeParams:{...decision.NodeParams,height:52}},
 {NodeStyleParams:{...decision.NodeStyleParams,label_angle:15}},
 {NodeStyleParams:{...decision.NodeStyleParams,border_width:14}},
]){
 assert.equal(model.diamondSingleLineWidth({...decision,...variation},'Inter',textMetrics),null);
}
const overhang={measureText:()=>({width:72,actualBoundingBoxRight:90})};
assert.equal(model.diamondSingleLineWidth(decision,'Inter',overhang),null);
assert.deepEqual(decision,decisionBefore);
assert.equal(fixed.edges[0].id,'result');
assert.equal(fixed.edges[0].label,'Yes');
assert.deepEqual(fixed.edges[0].EdgeParams.waypoints,[[570,-0],[590,170]]);
const [from,to]=fixed.nodes,positions=model.positions(fixed),connection=fixed.edges[0];
const endpoints=model.edgePorts(connection,from,positions.get(model.key(from.id)),
 to,positions.get(model.key(to.id)),fixed.LayoutParams);
assert.match(model.edgePath(connection,...endpoints,false,model.routeContext(fixed))[0],/^M\s*484[, ]+171\b/);

const otherAnchors=await model.importInterchange(fixedDrawing(
 'exitX=.75;exitY=.75;exitPerimeter=0;entryX=.75;entryY=.625;entryPerimeter=1;entryDx=0e4;entryDy=-.0;',
 'shape=rhombus;perimeter=rhombusPerimeter;','shape=rectangle;perimeter=rectanglePerimeter;'),'drawio');
assert.deepEqual(attachment(otherAnchors,'source'),['decision','right',.75,484,223]);
assert.deepEqual(attachment(otherAnchors,'target'),['action','right',.75,800,190]);
const reversed=await model.importInterchange(fixedDrawing(
 'exitX=.125;exitY=.5;entryX=0;entryY=.625;startArrow=block;endArrow=none;'),'drawio');
assert.deepEqual(attachment(reversed,'source'),['action','left',.625,640,180]);
assert.deepEqual(attachment(reversed,'target'),['decision','left',.5,385,197]);
assert.deepEqual(reversed.edges[0].EdgeParams.waypoints,[[590,170],[570,-0]]);

const g=fixed.nodes[0].NodeParams;
assert.deepEqual(['top','right','bottom','left'].map(side=>model.portPoint(g,side,.5)),
 [{x:66,y:0},{x:132,y:52},{x:66,y:104},{x:0,y:52}]);
assert.deepEqual(['top','right','bottom','left'].map(side=>model.portPoint(g,side,.25)),
 [{x:33,y:26},{x:99,y:26},{x:33,y:78},{x:33,y:26}]);
const exportedFixed=await model.exportInterchange(fixed,'drawio');
assert.match(exportedFixed,/exitX=0\.75;exitY=0\.25;exitPerimeter=0;/);
assert.match(exportedFixed,/entryX=0;entryY=0\.5;entryPerimeter=0;/);
assert.deepEqual(await model.importInterchange(exportedFixed,'drawio'),fixed);
const literalFixed=await model.importInterchange(exportedFixed,'drawio',false);
for(const role of ['source','target'])assert.deepEqual(attachment(literalFixed,role).slice(1),attachment(fixed,role).slice(1));
assert(Object.is(literalFixed.edges[0].EdgeParams.waypoints[0][1],-0));
await assert.rejects(model.importInterchange(exportedFixed.replace('exitX=0.75','exitX=0.7'),'drawio'),/companion is stale/);

const defaultPerimeter=await model.importInterchange(fixedDrawing('exitX=.75;exitY=.5;entryX=.5;entryY=.5;','shape=rhombus;'),'drawio');
assert.deepEqual(attachment(defaultPerimeter,'source'),['decision','right',.5,517,197]);
assert.deepEqual(attachment(defaultPerimeter,'target'),['action','right',.5,800,170]);
const outerDiamond=await model.importInterchange(fixedDrawing('exitX=1;exitY=0;'),'drawio');
assert.deepEqual(attachment(outerDiamond,'source'),['decision','right',.25,484,171]);
const diamondCenter=await model.importInterchange(fixedDrawing('exitX=.5;exitY=.5;'),'drawio');
assert.deepEqual(attachment(diamondCenter,'source'),['decision','bottom',.5,451,249]);

const badAttachments=[
 ['exitX=.75;',/Missing or invalid exitY/],
 ['exitX=NaN;exitY=.25;',/Missing or invalid exitX/],
 ['exitX=1.01;exitY=.25;',/must be between 0 and 1/],
 ['exitX=.75;exitY=.25;exitDx=1e-999;',/requires zero offsets/],
 ['exitX=.75;exitY=.25;exitDy=2;',/requires zero offsets/],
 ['exitX=.75;exitY=.25;exitPerimeter=3;',/requires Perimeter=0 or 1/],
 ['exitX=.75;exitY=.30;',/resolves inside the diamond/],
 ['exitX=1;exitY=0;exitPerimeter=0;',/cannot be represented/],
 ['entryX=.9999999999999999;entryY=.5;entryPerimeter=0;',/cannot be represented/]
];
for(const [constraints,error] of badAttachments)await assert.rejects(model.importInterchange(fixedDrawing(constraints),'drawio'),error);
await assert.rejects(model.importInterchange(fixedDrawing('exitX=.75;exitY=.25;','shape=rhombus;'),'drawio'),/cannot be represented/);
await assert.rejects(model.importInterchange(fixedDrawing('exitX=.75;exitY=.25;','shape=ellipse;'),'drawio'),/requires a rectangle/);
console.log(JSON.stringify({sixLiteralStencils:true,typedNativeCompanion:true,waypointSignedZero:true,
 unsafeStyleRefusals:4,drawioFixedAttachments:true,invalidFixedAttachmentRefusals:badAttachments.length+2}));
