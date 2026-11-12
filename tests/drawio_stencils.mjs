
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
console.log(JSON.stringify({sixLiteralStencils:true,typedNativeCompanion:true,waypointSignedZero:true,unsafeStyleRefusals:4}));
