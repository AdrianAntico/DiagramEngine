
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const entry={contents:"export * from './js/model.js';export * from './js/interchange.js';",resolveDir:process.cwd()};
const compiled=await build({stdin:entry,bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-waypoints-')),file=join(temp,'model.mjs');
await writeFile(file,compiled.outputFiles[0].text);
const model=await import(pathToFileURL(file));
await rm(temp,{recursive:true,force:true});

const params=Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,model.defaults(name)]));
const nodes=[model.newNode(1,'Source',0,0),model.newNode('1','Target',740,0),model.newNode('obstacle','Obstacle',340,-45)];
const edge=model.newEdge('route',1,'1');
Object.assign(edge.EdgeParams,{routing:'orthogonal',waypoints:[[280,-0.0],[620,0]]});
const diagram=model.validate({format:'DiagramEngine',version:6,id:'waypoint-check',title:'Routing around a prepared obstacle',nodes,edges:[edge],metadata:{ulp:1.0000000000000002},...params});
function geometry(d) {
 const world=model.positions(d),e=d.edges[0];
 return model.edgePath(e,model.port(d.nodes[0],world.get(model.key(e.source)),null,'source'),
  model.port(d.nodes[1],world.get(model.key(e.target)),null,'target'),false,model.routeContext(d));
}
const [path,,,route]=geometry(diagram);
assert.equal(route.collisions,0);
assert(route.points.some(p=>p.x===280&&Object.is(p.y,-0)));
assert(route.points.some(p=>p.x===620&&p.y===0));
assert(route.points.some(p=>p.y<0||p.y>45));
assert.equal((path.match(/M /g)||[]).length,1);
const moved=model.update(diagram,{target:'obstacle',kind:'node',NodeParams:{...diagram.nodes[2].NodeParams,y:240}});
assert.notEqual(geometry(moved)[0],path);
assert.deepEqual(moved.edges[0],diagram.edges[0]);
const again=model.parseJSON(model.stringifyData(diagram));
assert.deepEqual(again.edges[0],diagram.edges[0]);

const copied=model.copyFragment(diagram,[1,'1']);
const pasted=model.pasteFragment(diagram,copied,{x:0,y:0});
assert.deepEqual(pasted.document.edges.at(-1).EdgeParams.waypoints,edge.EdgeParams.waypoints);
const xml=await model.exportInterchange(diagram,'drawio');
assert.match(xml,/<Array as="points"><mxPoint x="280" y="-0\.0"/);
const external=await model.importInterchange(xml,'drawio',false);
assert.deepEqual(external.edges[0].EdgeParams.waypoints,edge.EdgeParams.waypoints);
const exact=await model.importInterchange(xml,'drawio');
assert.deepEqual(exact.edges[0],edge);
console.log(JSON.stringify({pinsPreserved:true,obstacleReroutes:true,signedZero:true,pasteTranslation:true,drawioLiteralAndCompanion:true,continuousSVGPath:true}));
