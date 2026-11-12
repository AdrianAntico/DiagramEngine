import {build} from 'esbuild';
import {writeFile,readFile} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
const result=await build({entryPoints:['js/model.js'],bundle:true,platform:'node',format:'esm',write:false});const temp=path.join(os.tmpdir(),'diagramengine-model-'+process.pid+'.mjs');await writeFile(temp,result.outputFiles[0].text);const m=await import('file:///'+temp.replaceAll('\\','/'));
// Self-contained current-schema witness; optional external native input remains supported.
const fixture={format:'DiagramEngine',version:6,id:'model-regression',title:'Supplied nested identities',nodes:[m.newNode('system','System',0,0,'group'),m.newNode('nested','Nested',30,70,'group'),m.newNode(1,'Numeric identity',30,70),m.newNode('1','String identity',270,70)],edges:[m.newEdge('supplied',1,'1')],metadata:{ulp:1.0000000000000002,quantity:'-0'},...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,m.defaults(n)]))};fixture.nodes[1].NodeParams.parent='system';fixture.nodes[2].NodeParams.parent='nested';fixture.nodes[3].NodeParams.parent='nested';
const d=process.argv[2]?m.parseJSON(await readFile(process.argv[2],'utf8')):m.validate(fixture);assert.throws(()=>m.parseData('{"supplied":1,"supplied":2}'));assert.deepEqual(m.parseJSON(JSON.stringify(d)),d);
assert.throws(()=>m.parseJSON(JSON.stringify(d).replace(/"version":\d+/,value=>value+','+value)));
const grouped=m.group(d,[1,'1'],'newgroup');m.validate(grouped);const world=m.positions(d),other=m.positions(grouped);for(const id of [1,'1'])assert.deepEqual(world.get(m.key(id)),other.get(m.key(id)));
const ungrouped=m.ungroup(grouped,['newgroup']);for(const id of [1,'1'])assert.deepEqual(world.get(m.key(id)),m.positions(ungrouped).get(m.key(id)));
const doubled=m.duplicate(d,['system']);assert.equal(doubled.nodes.length,d.nodes.length+4);assert.equal(doubled.edges.length,d.edges.length*2);
const laid=m.arrange(d);assert.equal(laid.nodes.length,d.nodes.length);assert.deepEqual(laid.nodes.map(n=>n.metadata),d.nodes.map(n=>n.metadata));
assert.throws(()=>m.align(d,[1,'1'],'diagonal'));assert.throws(()=>m.update(d,{target:1,typo:2}));
console.log(JSON.stringify({nativeValidation:true,duplicateKeyRefusal:true,groupUngroupWorldCoordinatesExact:true,nestedDuplicate:true,explicitLayout:true,unknownAlignmentRefusal:true}));

// Authoring 2: migration, bottom-up containment, partial layout, clipboard.
assert.equal(d.version,6);
for(const n of laid.nodes.filter(n=>n.NodeParams.parent!==null)){
 const parent=laid.nodes.find(g=>m.key(g.id)===m.key(n.NodeParams.parent));
 assert.ok(n.NodeParams.x>=0&&n.NodeParams.y>=0);
 assert.ok(n.NodeParams.x+n.NodeParams.width<=parent.NodeParams.width);
 assert.ok(n.NodeParams.y+n.NodeParams.height<=parent.NodeParams.height);
}
assert.deepEqual(m.arrange(laid),laid);
const fitted=m.fitContainers(d);for(const n of d.nodes)if(n.NodeParams.shape!=='group')assert.deepEqual(m.positions(fitted).get(m.key(n.id)),world.get(m.key(n.id)));
assert.throws(()=>m.fitContainers(d,[1]));
const fragment=m.copyFragment(d,['system']);assert.equal(fragment.nodes.length,4);
const pasted=m.pasteFragment(d,fragment);assert.equal(pasted.document.nodes.length,d.nodes.length+4);assert.equal(pasted.document.edges.length,d.edges.length*2);
const retained=m.immutableSnapshot(d),section=m.copyFragment(retained,['system']);
const inserted=m.pasteFragment(retained,section);
assert.equal(inserted.document.nodes[0],retained.nodes[0]);
assert.equal(inserted.document.edges[0],retained.edges[0]);
assert(Object.isFrozen(inserted.document.nodes[0]));
assert.notEqual(pasted.document.nodes[0],d.nodes[0]);
assert.notEqual(section.nodes[0],retained.nodes[0]);
assert.deepEqual(m.copyFragment(retained,['system']),fragment);

for(const n of pasted.document.nodes.slice(d.nodes.length))assert.ok(!d.nodes.some(old=>m.key(old.id)===m.key(n.id)));
assert.deepEqual(d.nodes.map(n=>n.metadata),pasted.document.nodes.slice(0,d.nodes.length).map(n=>n.metadata));
assert.deepEqual(m.defaultSides('TB'),['bottom','top']);
console.log(JSON.stringify({groupContainment:true,repeatLayoutStable:true,fitPreservesLeafWorldPositions:true,clipboardFreshIds:true}));

assert.throws(()=>m.code(d,'python','typo'));assert.ok(m.code(d,'python','concise').length<m.code(d,'python','complete').length);
