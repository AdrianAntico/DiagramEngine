import {build} from 'esbuild';import {writeFile}from'node:fs/promises';import os from'node:os';import path from'node:path';import assert from'node:assert/strict';
const built=await build({stdin:{contents:"export * from './js/model.js';export {makeStore} from './js/store.js';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false}),file=path.join(os.tmpdir(),'de-retained7-'+process.pid+'.mjs');await writeFile(file,built.outputFiles[0].text);const m=await import('file:///'+file.replaceAll('\\','/'));
class TestRoot extends EventTarget { hasAttribute(){return false;} }
const source={format:'DiagramEngine',version:6,id:'retained7',title:'Supplied records',nodes:[m.newNode(1,'One',0,0),m.newNode('1','String one',250,0)],edges:[m.newEdge('edge',1,'1')],metadata:{ulp:1.0000000000000002,zero:'-0'},...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,m.defaults(n)]))};
const native=m.clone(source),owned=m.immutableSnapshot(source);source.nodes[0].label='Caller mutation';assert.equal(owned.nodes[0].label,'One');assert(Object.isFrozen(owned.nodes[0].NodeParams));assert.throws(()=>{owned.nodes[0].label='mutate'});assert.equal(m.validate(owned),owned);
const fromText=m.parseSnapshot(m.stringifyData(native));
assert(m.equalNative(fromText,native));assert(Object.isFrozen(fromText.nodes[0].NodeParams));
// Project Undo/Redo can send a complete decoded native diagram as an Update.
// The retained editor must preserve selection and history without duplicating
// every unchanged node, attachment, port and parameter for each project step.
const replayStore=m.makeStore(new TestRoot(),native,'author',true);
const original=replayStore.get();
replayStore.select(['1'],['edge']);
for(let iteration=0;iteration<8;iteration++){
 const {format,version,id,...incoming}=m.parseData(m.stringifyData(replayStore.get()));
 incoming.nodes[1].label='Full host replay '+iteration;
 incoming.nodes[1].metadata={value:-0,iteration};
 const previous=replayStore.get();
 replayStore.commit(m.update(previous,incoming),'update');
 const result=replayStore.get();
 assert.equal(result.nodes[0],original.nodes[0]);
 assert.equal(result.edges,original.edges);
 assert.equal(result.nodes[1].ports,original.nodes[1].ports);
 assert.equal(result.nodes[1].NodeStyleParams,original.nodes[1].NodeStyleParams);
 assert.ok(Object.is(result.nodes[1].metadata.value,-0));
 incoming.nodes[1].metadata.value=1;
 assert.ok(Object.is(result.nodes[1].metadata.value,-0));
 assert.deepEqual(replayStore.snapshot().selection,{nodes:['1'],edges:['edge']});
 replayStore.history('undo');assert.equal(replayStore.get(),previous);
 replayStore.history('redo');assert.equal(replayStore.get(),result);
}
assert.equal(replayStore.snapshot().undo,8);
replayStore.destroy();
assert(m.equalNative(m.parseSnapshot(m.stringifyData(native),owned),owned));
assert.throws(()=>m.parseSnapshot(m.stringifyData(native).replace('"version":6','"version":6,"ver'+String.fromCharCode(92)+'u0073ion":6')),/Duplicate JSON key/);
for(const bad of ['1e999','"'+String.fromCharCode(92)+'ud800"']){
 assert.throws(()=>m.parseSnapshot(m.stringifyData(native).replace('"zero":"-0"','"zero":'+bad)));
}
assert.equal(m.key('9A-'+String.fromCodePoint(0x1f310)),'s-00390041002dd83cdf10');

const legacy=m.clone(native);legacy.version=3;for(const n of legacy.nodes)delete n.NodeContentParams;const upgraded=m.immutableSnapshot(legacy);assert.equal(upgraded.version,6);assert.equal(upgraded.nodes[0].NodeContentParams.kind,'plain');assert.equal(legacy.version,3);assert.equal(upgraded.metadata.ulp,native.metadata.ulp);
const patch={target:1,metadata:{ulp:1.0000000000000002,items:[1,'1',null]}};const next=m.update(owned,patch);patch.metadata.items[0]='Changed outside';assert.equal(next.nodes[0].metadata.items[0],1);assert.equal(next.nodes[1],owned.nodes[1]);assert.equal(next.edges,owned.edges);assert.equal(next.nodes[0].NodeParams,owned.nodes[0].NodeParams);assert.equal(m.update(next,{target:1,label:next.nodes[0].label}),next);assert.equal(owned.metadata.ulp,1.0000000000000002);
assert.throws(()=>m.update(next,{target:1,metadata:{date:new Date()}}),/plain JSON/);assert.throws(()=>m.update(next,{target:1,metadata:{map:new Map()}}),/plain JSON/);assert.throws(()=>m.update(next,{target:1,metadata:{bad:undefined}}),/JSON/);assert.throws(()=>m.update(next,{target:1,metadata:{bad:Infinity}}));assert.throws(()=>m.update(next,{target:1,unsupported:1}));assert.throws(()=>m.update(next,{target:'edge',kind:'edge',target_id:'absent'}),/Dangling/);
let getterCalls=0;const accessor={get value(){getterCalls++;return ()=>1;}};assert.throws(()=>m.update(next,{target:1,metadata:accessor}),/data-only JSON/);assert.equal(getterCalls,0);assert.throws(()=>m.update(next,{target:1,metadata:{[Symbol('hidden')]:1}}),/data-only JSON/);assert.throws(()=>m.update(next,{target:1,kind:'bad',label:'bad'}),/kind/);
for(const version of [1,2,3,4]){const legacy=m.clone(native);legacy.version=version;let calls=0;Object.defineProperty(legacy.metadata,'accessor',{enumerable:true,get(){calls++;return 1;}});assert.throws(()=>m.validate(legacy),/data-only JSON/);assert.equal(calls,0);}const rootAccessor=m.clone(native);let rootReads=0;Object.defineProperty(rootAccessor,'format',{enumerable:true,get(){rootReads++;return 'DiagramEngine';}});assert.throws(()=>m.validate(rootAccessor),/data-only JSON/);assert.equal(rootReads,0);
let deep=next.nodes[0].metadata;for(let i=0;i<31;i++)deep={nested:deep};assert.throws(()=>m.update(next,{target:1,metadata:deep}),/nesting/);
const technical=m.newNode('technical','Service',0,0);technical.NodeContentParams={...m.defaults('NodeContentParams'),kind:'service',stereotype:'component'};assert.equal(m.contentSections(technical,m.theme(native))[0].lines[0],String.fromCharCode(171)+'component'+String.fromCharCode(187));
const root=new TestRoot(),events=[];root.addEventListener('diagramengine:change',e=>events.push(e.detail));const store=m.makeStore(root,native,'author'),first=store.get();store.commit(m.update(first,{target:1,label:'Updated'}));const second=store.get();assert.equal(second.nodes[1],first.nodes[1]);assert.equal(store.inspect().history.undo,1);store.history('undo');assert.equal(store.get(),first);store.history('redo');assert.equal(store.get(),second);const detached=store.inspect();detached.document.nodes[0].metadata.changed=true;assert.equal(store.get().nodes[0].metadata.changed,undefined);const callerSelection=[1];store.select(callerSelection);callerSelection.push('unknown');assert.deepEqual(store.inspect().selection.nodes,[1]);store.open(store.get());assert.equal(store.snapshot().undo,0);assert.equal(store.snapshot().selection.nodes.length,0);assert.equal(store.inspect().history.undo,0);
for(let i=0;i<70;i++)store.commit(m.update(store.get(),{target:1,label:'Revision '+i}));assert.equal(store.inspect().history.undo,64);assert.equal(store.get().metadata.ulp,native.metadata.ulp);assert.equal(store.get().metadata.zero,'-0');store.destroy();assert.throws(()=>store.get(),/destroyed/);assert.equal(store.snapshot(),null);store.say('Late completion');assert.equal(store.snapshot(),null);
// A validated whole-result replacement must retain equal records/configuration.
const reconciler=m.makeStore(new TestRoot(),native,'author'),prior=reconciler.get(),replacement=m.clone(prior);replacement.nodes[0].NodeParams.x+=100;reconciler.commit(replacement,'partial layout');const reconciled=reconciler.get();assert.equal(reconciled.nodes[1],prior.nodes[1]);assert.equal(reconciled.edges,prior.edges);assert.equal(reconciled.ThemeParams,prior.ThemeParams);assert.equal(reconciled.nodes[0].NodeStyleParams,prior.nodes[0].NodeStyleParams);assert.notEqual(reconciled.nodes[0].NodeParams,prior.nodes[0].NodeParams);replacement.nodes[0].metadata.ulp=0;assert.equal(reconciled.nodes[0].metadata.ulp,prior.nodes[0].metadata.ulp);reconciler.history('undo');assert.equal(reconciler.get(),prior);reconciler.history('redo');assert.equal(reconciler.get(),reconciled);
const malicious=m.clone(reconciled);let replacementGetterCalls=0;Object.defineProperty(malicious.nodes[0].metadata,'attack',{enumerable:true,get(){replacementGetterCalls++;return 1;}});assert.throws(()=>m.immutableSnapshot(malicious,reconciled),/data-only JSON/);assert.equal(replacementGetterCalls,0);let prototypeReads=0;Object.defineProperty(Object.prototype,'deSnapshotProbe',{configurable:true,get(){prototypeReads++;return {bad:true};}});try{const supplied=m.clone(reconciled);Object.defineProperty(supplied.nodes[0].metadata,'deSnapshotProbe',{value:{value:1},enumerable:true,configurable:true,writable:true});m.immutableSnapshot(supplied,reconciled);assert.equal(prototypeReads,0);}finally{delete Object.prototype.deSnapshotProbe;}reconciler.destroy();
// Background raster refinements preserve authored history and typed selection.
const draft=m.makeStore(new TestRoot(),native,'author',true);
const textOf=id=>draft.get().nodes.find(node=>node.id===id).label;
draft.select([1],['edge']);
draft.commit(m.update(draft.get(),{target:1,label:'Author label'}));
draft.commit(m.update(draft.get(),{target:'edge',kind:'edge',label:'Author caption'}));
draft.history('undo');
const recovered=m.clone(native);
recovered.nodes.push(m.newNode('recovered','Worker recovery',450,0));
recovered.edges.push(m.newEdge('new-link','1','recovered'));
const packet=value=>m.stringifyData(value);
assert.equal(draft.refreshReconstruction(packet(native),packet(recovered)).status,'model_applied');
assert.deepEqual(draft.inspect().selection,{nodes:[1],edges:['edge']});
assert.deepEqual(draft.inspect().history,{undo:1,redo:1});
assert.equal(textOf(1),'Author label');
assert.equal(textOf('1'),'String one');
assert.equal(textOf('recovered'),'Worker recovery');
draft.history('redo');assert.equal(draft.get().edges[0].label,'Author caption');
draft.history('undo');draft.history('undo');
assert.equal(textOf(1),'One');
assert.equal(textOf('recovered'),'Worker recovery');
const conflict=m.update(recovered,{target:1,label:'Worker label'});
const previousDraft=draft.inspect();
assert.throws(()=>draft.refreshReconstruction(packet(recovered),packet(conflict)),/Visual override conflicts/);
assert.deepEqual(draft.inspect(),previousDraft);
draft.history('redo');
assert.equal(textOf(1),'Author label');
draft.live(m.update(draft.get(),{target:1,label:'Pending gesture'}));
assert.equal(draft.refreshReconstruction(packet(recovered),packet(conflict)).status,'editing');
assert.equal(textOf(1),'Pending gesture');
draft.destroy();
const labelDocument=m.immutableSnapshot(native),edgeLabel=m.update(labelDocument,{target:'edge',kind:'edge',label:'Reviewed ??'});
assert.equal(edgeLabel.nodes,labelDocument.nodes);assert.equal(edgeLabel.edges[0].EdgeParams,labelDocument.edges[0].EdgeParams);
assert(m.equalNative(edgeLabel,m.parseJSON(m.stringifyData(edgeLabel))));
for(const label of [null,2,'\0','\uD800'])assert.throws(()=>m.update(labelDocument,{target:1,label}));
const maxLength=m.schema.limits.native_json_units;const limit=m.clone(native);limit.metadata.filler='';limit.metadata.filler='x'.repeat(maxLength-JSON.stringify(limit).length-3);
const nearLimit=m.immutableSnapshot(limit);
const escaped=m.update(nearLimit,{target:1,label:'\nA"Z'});
assert.equal(JSON.stringify(escaped).length,maxLength);
assert.throws(()=>m.update(escaped,{target:1,label:'\nA"Z!'}),/size limit/);
assert.equal(m.update(escaped,{target:1,label:'One'}).nodes[0].label,'One');
assert.equal(m.update(labelDocument,{target:1,label:'Typed numeric'}).nodes[1],labelDocument.nodes[1]);

const moves=new Map([[m.key(1),{x:-0,y:18}],[m.key('1'),{x:321,y:2}]]);
const moved=m.moveOwnedNodes(labelDocument,moves);
assert(Object.is(moved.nodes[0].NodeParams.x,-0));
assert.equal(moved.nodes[1].NodeParams.x,321);
assert.equal(moved.nodes[0].metadata,labelDocument.nodes[0].metadata);
assert.equal(moved.edges,labelDocument.edges);
assert.equal(m.projectionKey(edgeLabel.edges),m.projectionKey(labelDocument.edges));
const style={...labelDocument.nodes[0].NodeStyleParams,fill:'#123456'};
const styled=m.update(labelDocument,{target:1,label:'Styled',NodeStyleParams:style});
style.fill='#abcdef';
assert.equal(styled.nodes[0].NodeStyleParams.fill,'#123456');
assert.equal(styled.nodes[0].label,'Styled');
assert.equal(m.projectionKey(styled.nodes),m.projectionKey(labelDocument.nodes));
assert.throws(()=>m.update(labelDocument,{target:1,NodeStyleParams:{...style,fill:'invalid'}}),/Invalid/);
assert.notEqual(m.projectionKey(moved.nodes),m.projectionKey(labelDocument.nodes));
assert(m.equalNative(moved,m.parseJSON(m.stringifyData(moved))));
assert.equal(m.moveOwnedNodes(moved,moves),moved);
assert.throws(()=>m.moveOwnedNodes(labelDocument,new Map([[m.key(1),{x:Infinity,y:0}]])),/Invalid/);
assert.throws(()=>m.moveOwnedNodes(labelDocument,new Map([[m.key(1),{x:null,y:null}]])),/Unresolved/);
assert.throws(()=>m.moveOwnedNodes(escaped,new Map([[m.key(1),{x:111,y:0}]])),/size limit/);

const resized=m.moveOwnedNodes(labelDocument,new Map([[m.key(1),{x:12,y:18,width:220,height:130}]]));
assert.equal(resized.nodes[0].NodeParams.width,220);
assert.equal(resized.nodes[0].NodeParams.height,130);
assert.equal(resized.nodes[1],labelDocument.nodes[1]);
assert.equal(m.nodeOrderKey(resized.nodes),m.nodeOrderKey(labelDocument.nodes));
assert.throws(()=>m.moveOwnedNodes(labelDocument,new Map([[m.key(1),{x:12,y:18,width:0}]])),/Invalid/);
const bulkPatch={NodeStyleParams:{fill:'#123456',border_width:4}};
const bulk=m.editSelection(labelDocument,[1,'1'],'node',bulkPatch);
assert.throws(()=>m.editSelection(labelDocument,[1,'1',1],'node',bulkPatch),/distinct selection identities/);
assert(m.equalNative(bulk,m.editSelection(m.clone(labelDocument),[1,'1'],'node',bulkPatch)));
assert.equal(bulk.edges,labelDocument.edges);
assert.equal(bulk.nodes[0].NodeParams,labelDocument.nodes[0].NodeParams);
assert.equal(bulk.nodes[1].metadata,labelDocument.nodes[1].metadata);
assert.equal(m.projectionKey(bulk.nodes),m.projectionKey(labelDocument.nodes));
assert.equal(m.nodeOrderKey(bulk.nodes),m.nodeOrderKey(labelDocument.nodes));
assert.equal(m.editSelection(bulk,[1,'1'],'node',bulkPatch),bulk);
bulkPatch.NodeStyleParams.fill='#abcdef';
assert.equal(bulk.nodes[0].NodeStyleParams.fill,'#123456');
const edgePatch={EdgeStyleParams:{color:'#456789'}};
const bulkEdge=m.editSelection(labelDocument,['edge'],'edge',edgePatch);
assert(m.equalNative(bulkEdge,m.editSelection(m.clone(labelDocument),['edge'],'edge',edgePatch)));
assert.equal(bulkEdge.nodes,labelDocument.nodes);
assert.equal(bulkEdge.edges[0].EdgeParams,labelDocument.edges[0].EdgeParams);
assert.equal(m.projectionKey(bulkEdge.edges),m.projectionKey(labelDocument.edges));
assert(m.equalNative(bulkEdge,m.parseJSON(m.stringifyData(bulkEdge))));
assert.throws(()=>m.editSelection(labelDocument,[1,'absent'],'node',bulkPatch),/Unknown selection identity/);
assert.throws(()=>m.editSelection(labelDocument,[1,'1'],'node',{NodeStyleParams:{fill:'invalid'}}),/Invalid/);
assert.throws(()=>m.editSelection(labelDocument,[1,'1'],'node',{NodeStyleParams:{border_width:Infinity}}),/exact strings/);
assert.throws(()=>m.editSelection(labelDocument,['edge'],'edge',{EdgeStyleParams:{color:null,invalid:true}}),/Unsupported selection property/);

const reader=m.makeStore(root,m.stringifyData(labelDocument),'reader');
assert.deepEqual(reader.snapshot().viewport,labelDocument.ViewportParams);

console.log(JSON.stringify({replacementReconciliation:true,replacementStillValidates:true,immutableOwnership:true,callerIsolation:true,structuralSharing:true,typedIds:true,exactValues:true,invalidRequestsRefuse:true,cachedDepthGuard:true,historySnapshotsExact:true,unchangedOpenClearsSession:true,boundedHistory:true,events:events.length}));
