import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const contents = "export {defaults,newEdge,newNode,validate} from './js/model';export {captionReview} from './js/caption-review';export {arrangeDependencyLanes} from './js/dependency-lanes';";
const bundle = await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const folder = await mkdtemp(join(tmpdir(),'de-dependency-lanes-'));
let engine;
try {
 const file = join(folder,'engine.mjs');
 await writeFile(file,bundle.outputFiles[0].text);
 engine = await import(pathToFileURL(file));
} finally {
 await rm(folder,{recursive:true});
}

const {defaults,newEdge,newNode,validate,captionReview,arrangeDependencyLanes} = engine;
const hub = newNode(1,'Native hub');
hub.ports.push({...defaults('Port'),id:'dependencies',side:'right',offset:.45,direction:'output'});
const leaves = ['1','beta','gamma','delta','epsilon','zeta','eta','theta'].map(id => newNode(id,'Bound dependency '+id));
leaves[1].ports.push({...defaults('Port'),id:'in',side:'left',offset:.35,direction:'input'});
const next = newNode('next','More relationships');
next.metadata.publicationRole = 'relationship-link';
const nodes = [hub,...leaves,next];
for (const node of nodes) {
 node.NodeParams.height = 75;
 node.NodeStyleParams.font_size = 18;
}
const edges = leaves.map((leaf,index) => {
 const edge = newEdge(index === 0 ? 1 : String(index),hub.id,leaf.id,'dependencies',index === 1 ? 'in' : null);
 edge.label = index === 1 ? 'v0.0.0-20231105174938-2b5cbb29f3e2' : 'Version '+index;
 edge.EdgeStyleParams.font_size = 17;
 edge.metadata = {precision:index === 1 ? -0 : index};
 return edge;
});
edges[2].EdgeParams.direction = 'bidirectional';
const page = validate({format:'DiagramEngine',version:6,id:'page',title:'Dependencies',nodes,edges,metadata:{},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name => [name,defaults(name)])),
});
const source = structuredClone(page);
const frame = {width:1440,height:900,minimum_label:16};
const stableEdge = ({id,source,target,label,metadata,EdgeParams:p,EdgeStyleParams}) =>
 [id,source,target,label,metadata,p.direction,p.source_port,p.target_port,EdgeStyleParams];
const stableNode = ({id,label,ports,metadata,NodeStyleParams,NodeContentParams}) =>
 [id,label,ports,metadata,NodeStyleParams,NodeContentParams];

const proposals = ['lanes','columns'].map(variant => arrangeDependencyLanes(page,frame,{variant}));
for (const proposal of proposals) {
 assert.ok(proposal,'a moderate witnessed star should support a dependency layout');
 assert.equal(proposal.edges.length,edges.length);
 assert.deepEqual(proposal.edges.map(stableEdge),source.edges.map(stableEdge));
 assert.deepEqual(proposal.nodes.map(stableNode),source.nodes.map(stableNode));
 assert.ok(proposal.edges.every(edge => edge.EdgeParams.routing === 'orthogonal' && edge.EdgeParams.waypoints.length));
 assert.deepEqual(captionReview(proposal).problems,[]);
 assert.ok(proposal.nodes.at(-1).NodeParams.y < Math.max(...proposal.nodes.slice(1,-1).map(node => node.NodeParams.y)));
}
assert.notDeepEqual(proposals[0].nodes.map(node => node.NodeParams),proposals[1].nodes.map(node => node.NodeParams));
assert.deepEqual(page,source,'candidate generation must never mutate the current page');
assert.equal(arrangeDependencyLanes({...page,EditorParams:{...page.EditorParams,editable:false}},frame),null);
assert.equal(arrangeDependencyLanes(proposals[0],frame),null,'retain explicitly authored waypoints');
const incompatible = structuredClone(page);
incompatible.nodes[2].ports[0].side = 'top';
assert.equal(arrangeDependencyLanes(incompatible,frame),null,'keep declared attachment sides rather than manufacture a new port');
console.log('Dependency lanes preserve typed publication content and clear the captions in both layouts.');
