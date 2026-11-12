import {build}from'esbuild';import fs from'node:fs';import os from'node:os';import path from'node:path';import assert from'node:assert/strict';
const out=await build({stdin:{contents:"export * from './js/model.js';export * from './js/interchange.js';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});const f=path.join(os.tmpdir(),'de-precision8-'+process.pid+'.mjs');fs.writeFileSync(f,out.outputFiles[0].text);const m=await import('file:///'+f.replaceAll('\\','/'));
const d={format:'DiagramEngine',version:6,id:'precision8',title:'Exact supplied values',nodes:[m.newNode(1,'Numeric',-0,0),m.newNode('1','Text',250,0)],edges:[m.newEdge('e',1,'1')],metadata:{zero:-0,positive:0,ulp:1.0000000000000002,text:'-0.0'},...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,m.defaults(n)]))};m.validate(d);
for(const space of [0,2]){const back=m.parseJSON(m.stringifyData(d,space));assert(m.equalNative(d,back));assert(Object.is(back.metadata.zero,-0));assert.equal(back.metadata.text,'-0.0');}
for(const format of ['mermaid','dot','drawio'])assert(m.equalNative(await m.importInterchange(await m.exportInterchange(d,format),format),d));
for(const language of ['python','r'])for(const mode of ['concise','complete']){const code=m.code(d,language,mode);assert(code.includes('x'+(language==='r'?' = ':'=')+'-0.0'));assert(code.includes('-0.0'));}
let reads=0;const hostile={};Object.defineProperty(hostile,'bad',{get(){reads++;return 1;},enumerable:true});assert.throws(()=>m.stringifyData(hostile),/data-only/);assert.equal(reads,0);
console.log(JSON.stringify({numericSignedZero:true,positiveZero:true,ULP:true,literalStrings:true,interchange:3,codeModes:4,gettersNotExecuted:true,svgCompanion:"requires browser"}));

const big=m.clone(d);big.nodes=Array.from({length:150},(_,i)=>m.newNode('n'+i,'Node '+i,i*200,0));big.edges=[];for(const mode of ['concise','complete']){const source=m.code(big,'r',mode);assert(source.includes('diagram_nodes <- vector("list", 150)'));assert.equal((source.match(/diagram_nodes\[\[/g)||[]).length,150);}console.log('Large browser R code uses explicit incremental constructors PASS');

let arrayCallbacks=0;class CustomArray extends Array{map(){arrayCallbacks++;return [];}}const custom=new CustomArray();custom.push(1);assert.throws(()=>m.stringifyData(custom),/plain JSON arrays/);assert.equal(arrayCallbacks,0);for(const bad of [Array(2),Object.assign([1],{extra:2})])assert.throws(()=>m.stringifyData(bad),/plain JSON arrays/);assert(m.equalNative(JSON.parse(m.stringifyData([-0,0,1.0000000000000002])),[-0,0,1.0000000000000002]));console.log(JSON.stringify({arraySubclassCodeNeverExecuted:true,sparseArraysRefuse:true,customArrayPropertiesRefuse:true,denseArraysExact:true}));

const literalKeys=String.raw`{"meta":[{"a":[-0,0,1.0000000000000002,5e-324,9007199254740991]}],"}{":":,[]","quoted\"key":"backslash\\"}`;
assert.deepEqual(m.parseData(literalKeys),JSON.parse(literalKeys));
for(const duplicate of [
 '{"a":1,"a":2}',
 String.raw`{"a":1,"\u0061":2}`,
 String.raw`{"inside":[{"a":1,"\u0061":2}]}`,
 String.raw`{"quoted\"key":1,"quoted\u0022key":2}`,
 '{"__proto__":1,"__proto__":2}'
])assert.throws(()=>m.parseData(duplicate),/Duplicate JSON key/);
let coercions=0;
assert.throws(()=>m.parseData({toString(){coercions++;return '{}';}}),/must be text/);
assert.equal(coercions,0);
assert.throws(()=>m.parseData('{"a":'),SyntaxError);
console.log('Exact native numbers, escaped duplicate keys and text-only parsing PASS');

const extreme=[-0,0,1.0000000000000002,Number.MIN_VALUE,-Number.MIN_VALUE,2**-1022,
               9007199254740992,1e100,Number.MAX_VALUE,-Number.MAX_VALUE];
assert.deepEqual(m.parseData(m.stringifyData(extreme)),extreme);
assert(m.stringifyData(extreme).includes('9007199254740992.0'));
for(const token of ['9007199254740992','-9007199254740992','9007199254740993','123456789012345678901234567890']){
 assert.throws(()=>m.parseData('{"metadata":{"v":'+token+'}}'),/exact integer/);
}
assert.equal(m.parseData('{"text":"9007199254740993","number":9007199254740992.0}').number,9007199254740992);
assert.equal(m.parseData('[-1.7976931348623157e+308]')[0],-Number.MAX_VALUE);
