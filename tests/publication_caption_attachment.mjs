import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const compiled=await build({stdin:{contents:"export * from './js/model';export * from './js/caption-review';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const temp=await mkdtemp(join(tmpdir(),'de-caption-attach-')),file=join(temp,'model.mjs');
await writeFile(file,compiled.outputFiles[0].text);const m=await import(pathToFileURL(file));await rm(temp,{recursive:true});
const nodes=[m.newNode(1,'Prepare',0,0),m.newNode('1','Publish',650,0),m.newNode('a','Collect',0,250),m.newNode('b','Retain',650,250)];
const edges=[m.newEdge(1,1,'1'),m.newEdge('1','a','b')];
for(const e of edges){e.EdgeParams.routing='orthogonal';e.label='Prepared observations';}
edges[0].EdgeParams.label_offset_y=130;
const d=m.validate({format:'DiagramEngine',version:6,id:'caption-association',title:'Publication',nodes,edges,metadata:{zero:-0},
 ...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(name=>[name,m.defaults(name)]))});
const original=m.clone(d),before=m.captionGeometry(d).captions;
assert.equal(m.separateCaptions(d).moved,0,'Ordinary separation keeps a clear authored caption');
const result=m.separateCaptions(d,null,{attachToRoute:true});
assert.equal(result.remaining,0);assert.equal(result.moved,1);
const after=m.captionGeometry(result.document).captions;
assert.ok(Math.abs(after[0].y-before[0].y)>100,'The isolated caption returns to the owning connector');
assert.deepEqual(after[1],before[1],'A caption already on its own wire stays put');
assert.deepEqual(m.captionReview(result.document).problems,[]);
assert.deepEqual(result.document.nodes,d.nodes);assert.deepEqual(result.document.edges[1],d.edges[1]);
assert.deepEqual(d,original);assert.ok(Object.is(result.document.metadata.zero,-0));
assert.equal(m.separateCaptions(result.document,null,{attachToRoute:true}).moved,0);
console.log('Detached label returned to connector; clear authored default, unaffected label, identities and numeric metadata preserved');
