import {build}from'esbuild';import fs from'node:fs';import os from'node:os';import path from'node:path';import assert from'node:assert/strict';import {deflateRawSync} from 'node:zlib';
const built=await build({stdin:{contents:"export * from './js/model.js';export * from './js/interchange.js';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});const file=path.join(os.tmpdir(),'de6-interchange-'+process.pid+'.mjs');fs.writeFileSync(file,built.outputFiles[0].text);const m=await import('file:///'+file.replaceAll('\\','/'));
const d={format:'DiagramEngine',version:6,id:'interop',title:'Supplied \u03bb < > & "',nodes:[m.newNode('group','Group',0,0,'group'),m.newNode(1,'Input \u03bb < > & "\nSecond',30,80),m.newNode('1','Review',250,80)],edges:[m.newEdge('e',1,'1')],metadata:{ulp:1.0000000000000002,quantity:'12345678901234567890'},...Object.fromEntries(['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'].map(n=>[n,m.defaults(n)]))};d.nodes[1].NodeParams.parent='group';d.nodes[2].NodeParams.parent='group';d.edges[0].label='Exact " link';const before=m.clone(d);let assertions=0;const check=x=>{assert(x);assertions++;},refuse=async f=>{await assert.rejects(f);assertions++;};
for(const format of ['mermaid','dot','drawio']){const text=await m.exportInterchange(d,format);assert.deepEqual(await m.importInterchange(text,format),d);assertions++;const external=await m.importInterchange(text,format,false);check(external.nodes.length===3&&external.edges.length===1);assert(external.nodes.some(n=>n.label===d.nodes[1].label),JSON.stringify({format,labels:external.nodes.map(n=>n.label),expected:d.nodes[1].label}));assertions++;check(external.edges[0].label===d.edges[0].label);await refuse(()=>m.importInterchange(text.replace('Review','Edited'),format));await refuse(()=>m.importInterchange(text,format,'yes'));}
assert.deepEqual(d,before);assertions++;
const component=m.clone(d);component.nodes[2].NodeContentParams.kind='uml-component';for(const format of ['mermaid','dot','drawio']){const text=await m.exportInterchange(component,format),external=await m.importInterchange(text,format,false);check(external.nodes.some(n=>n.label.includes(String.fromCharCode(171)+'component'+String.fromCharCode(187))));assert.deepEqual(await m.importInterchange(text,format),component);assertions++;}
const dot=await m.importInterchange('digraph G {rankdir=TB;subgraph cluster_a {label="Lane";a [shape=diamond]; b [label="Task"];} a -> b [label="link",dir=back];}','dot');check(dot.nodes[1].NodeParams.shape==='diamond');check(dot.edges[0].source==='b'&&dot.edges[0].target==='a');check(dot.nodes.find(n=>n.id==='a').NodeParams.parent==='cluster_a');
for(const text of ['digraph {a [URL="https://invalid"];}', 'graph {a -- b;}', 'digraph {a [shape=plaintext];}', 'digraph {a -> b [unknown=1];}'])await refuse(()=>m.importInterchange(text,'dot'));
const mermaid=await m.importInterchange('flowchart TD\na["Input"]\nb{"Decision"}\na -->|"Prepared"| b','mermaid');check(mermaid.LayoutParams.direction==='TB');check(mermaid.edges[0].label==='Prepared');
for(const text of ['flowchart LR\nclick a "https://invalid"','sequenceDiagram\nA->>B: Message','flowchart LR\nsubgraph x["Open"]','flowchart LR\na["duplicate"]\na["again"]'])await refuse(()=>m.importInterchange(text,'mermaid'));
for(const text of ['<!DOCTYPE x [<!ENTITY e SYSTEM "file:///private">]><mxGraphModel/>','<mxfile><diagram>compressed</diagram></mxfile>','<mxGraphModel><root><mxCell id="0"/><mxCell id="a" vertex="1" style="html=1" value="&lt;b&gt;x&lt;/b&gt;"><mxGeometry width="100" height="50"/></mxCell></root></mxGraphModel>'])await refuse(()=>m.importInterchange(text,'drawio'));
await refuse(()=>m.importInterchange('%% DiagramEngine-native-v1 broken\nflowchart LR','mermaid'));
await refuse(()=>m.importInterchange('flowchart LR\n%%{init: {}}','mermaid'));
for(const text of ['<mxGraphModel><script>ignored</script><root><mxCell id="0"/></root></mxGraphModel>','<mxGraphModel><root><script>ignored</script><mxCell id="0"/></root></mxGraphModel>','<mxGraphModel><root><mxCell id="0"/><mxCell id="extra" parent="0"/></root></mxGraphModel>'])await refuse(()=>m.importInterchange(text,'drawio'));
const inline=await m.importInterchange('flowchart LR\nsource["Exact &quot; observations"] -->|"prepared"| model{"Validate"} --> result(["Report"])\nsource --> result','mermaid');check(inline.nodes.length===3&&inline.edges.length===3);check(inline.nodes[0].label==='Exact " observations');check(inline.nodes[1].NodeParams.shape==='diamond');check(inline.nodes[2].NodeParams.shape==='ellipse');check(inline.edges[0].label==='prepared');const implicit=await m.importInterchange('flowchart LR\na --> b','mermaid');check(implicit.nodes.map(n=>n.label).join(',')==='a,b');
for(const text of ['flowchart LR\na["one"] --> b\na["different"] --> b','flowchart LR\na["safe"] --> b; click a "https://invalid"','flowchart LR\na -->|bad| b','flowchart LR\na["unfinished" --> b'])await refuse(()=>m.importInterchange(text,'mermaid'));
const nestedMermaid=[
 'flowchart LR',
 'A --> TOP --> B',
 'subgraph TOP [Assembly]',
 ' direction TB',
 ' subgraph B1',
 '  direction RL',
 '  i1 --> f1',
 ' end',
 ' subgraph B2["Branch two"]',
 '  direction BT',
 '  i2 --> f2',
 ' end',
 'end',
 'B1 --> B2',
].join('\n');
const nested=await m.importInterchange(nestedMermaid,'mermaid',false);
const nestedById=new Map(nested.nodes.map(node=>[node.id,node]));
const bounds=id=>nestedById.get(id).NodeParams;
const direction=id=>nestedById.get(id).metadata.interchange.mermaidDirection;
assert.deepEqual(nested.edges.map(edge=>[edge.source,edge.target]),[
 ['A','TOP'],['TOP','B'],['i1','f1'],['i2','f2'],['B1','B2'],
]);assertions++;
check(nested.nodes.filter(node=>node.NodeParams.shape==='group').length===3);
check(nestedById.get('TOP').label==='Assembly'&&nestedById.get('B2').label==='Branch two');
check(bounds('B1').parent==='TOP'&&bounds('B2').parent==='TOP'&&bounds('i1').parent==='B1'&&bounds('f2').parent==='B2');
check(bounds('A').x<bounds('TOP').x&&bounds('TOP').x<bounds('B').x&&bounds('B1').y<bounds('B2').y);
check(bounds('i1').x>bounds('f1').x&&bounds('i2').y>bounds('f2').y);
for(const id of ['B1','B2','i1','f1','i2','f2']){
 const child=bounds(id),parent=bounds(child.parent);
 check(child.x>=0&&child.y>=0&&child.x+child.width<=parent.width&&child.y+child.height<=parent.height);
}
assert.deepEqual(['TOP','B1','B2'].map(id=>direction(id).effective),['TB','RL','BT']);assertions++;
check(nested.edges[4].EdgeParams.source_port==='mermaid-bottom'&&nested.edges[4].EdgeParams.target_port==='mermaid-top');
const groupPacket=await m.exportInterchange(nested,'mermaid');
assert.deepEqual(await m.importInterchange(groupPacket,'mermaid'),nested);assertions++;
const literalGroups=await m.importInterchange(groupPacket,'mermaid',false);
check(literalGroups.nodes.find(node=>node.label==='Assembly').metadata.interchange.mermaidDirection.effective==='TB');
const exposed=await m.importInterchange(nestedMermaid+'\nA --> f1','mermaid',false);
const exposedById=new Map(exposed.nodes.map(node=>[node.id,node]));
check(exposedById.get('TOP').metadata.interchange.mermaidDirection.effective==='LR');
check(exposedById.get('B1').metadata.interchange.mermaidDirection.effective==='LR');
check(exposedById.get('i1').NodeParams.x<exposedById.get('f1').NodeParams.x);
check(exposedById.get('B2').metadata.interchange.mermaidDirection.effective==='BT');
for(const source of ['direction TB\na --> b','subgraph a\ndirection UP\nb\nend',
 'subgraph a\ndirection TB\ndirection LR\nb\nend','subgraph a\na["conflict"]\nend',
 'subgraph a\nb\nend\nsubgraph a\nc\nend'])
 await refuse(()=>m.importInterchange('flowchart LR\n'+source,'mermaid'));
const rawPage=fs.readFileSync('tests/external-pipeline.drawio','utf8').replace('Incoming records','Incoming records \u03bb');
const compressed=xml=>deflateRawSync(encodeURIComponent(xml)).toString('base64');
const drawioPage=body=>'<mxfile><diagram id="intake" name="Review">'+body+'</diagram></mxfile>';
assert.deepEqual(await m.importInterchange(drawioPage(compressed(rawPage)),'drawio'),
 await m.importInterchange(drawioPage(rawPage),'drawio'));assertions++;
check((await m.importInterchange(drawioPage(rawPage),'drawio')).title==='Review');
check((await m.importInterchange('<mxfile><diagram>'+compressed(rawPage)+'</diagram></mxfile>','drawio')).nodes[0].label.endsWith('\u03bb'));
for(const payload of [
 compressed('<!DOCTYPE mxGraphModel><mxGraphModel/>'),
 compressed(rawPage.replace('html=0','html=1').replace('Incoming records','&lt;b&gt;Incoming records&lt;/b&gt;')),
 compressed('x'.repeat(10000001)),
 deflateRawSync('%XY').toString('base64'),
 compressed(rawPage).slice(0,-4)
])await refuse(()=>m.importInterchange(drawioPage(payload),'drawio'));
await refuse(()=>m.importInterchange(drawioPage(compressed(rawPage)).replace('</mxfile>','<diagram>'+compressed(rawPage)+'</diagram></mxfile>'),'drawio'));
const editorPage=drawioPage('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'+
 '<mxCell id="decision" parent="1" style="rhombus;whiteSpace=wrap;html=1;shapeInside=1;" value="Review" vertex="1"><mxGeometry x="360" y="270" width="80" height="80" as="geometry"/></mxCell></root></mxGraphModel>');
const editorDiagram=await m.importInterchange(editorPage,'drawio');
check(editorDiagram.nodes[0].NodeParams.shape==='diamond'&&editorDiagram.nodes[0].label==='Review');
for(const unsupported of [editorPage.replace('rhombus;','unknown;'),editorPage.replace('shapeInside=1','shapeInside=0'),
 editorPage.replace('rhombus;','rhombus;shape=rectangle;'),editorPage.replace('value="Review"','value="&amp;nbsp;"')])
 {await assert.rejects(()=>m.importInterchange(unsupported,'drawio'),undefined,unsupported);assertions++;}
const authored=await m.importInterchange(fs.readFileSync('tests/editor-authored-process.drawio','utf8'),'drawio');
const [intake,review]=authored.nodes,[connector]=authored.edges;
check(authored.nodes.length===2&&authored.edges.length===1&&intake.label==='Intake'&&review.label==='Review');
check(intake.NodeParams.x===340&&review.NodeParams.x===580&&review.NodeParams.shape==='diamond');
check(connector.source===intake.id&&connector.target===review.id&&connector.EdgeParams.routing==='orthogonal'&&connector.EdgeParams.direction==='directed');
const flowchart=m.clone(d);
flowchart.ThemeParams.mode='ink';
flowchart.nodes=['terminator','input-output','subprocess','internal-storage','preparation','off-page','document','database']
 .map((shape,i)=>m.newNode(i,'Supplied "label" & value\n'+shape,i*100,40,shape));
flowchart.nodes[0].NodeStyleParams.color='#faeab0';
flowchart.edges=[m.newEdge('binary64',0,1)];
flowchart.edges[0].metadata={zero:-0,ulp:1.0000000000000002};
for(const [format,expected] of [
 ['mermaid',['terminator','input-output','subprocess','internal-storage','preparation','rectangle','document','database']],
 ['dot',['roundrect','input-output','rectangle','rectangle','preparation','off-page','rectangle','database']]
]){
 const packet=await m.exportInterchange(flowchart,format);
 assert.deepEqual(await m.importInterchange(packet,format),flowchart);assertions++;
 const literal=await m.importInterchange(packet,format,false);
 assert.deepEqual(literal.nodes.map(n=>n.NodeParams.shape),expected);assertions++;
 assert.deepEqual(literal.nodes.map(n=>n.label),flowchart.nodes.map(n=>n.label));assertions++;
 check(literal.edges.length===1&&literal.edges[0].source==='n0'&&literal.edges[0].target==='n1');
 if(format==='dot'){
  check(literal.nodes[0].NodeStyleParams.color==='#faeab0');
  check(literal.nodes[1].NodeStyleParams.color==='#e8f1f7');
 }
}
const externalShape=await m.importInterchange('flowchart LR\na@{ shape: win-pane, label: "Cold &quot;store&quot;" } --> b@{ shape: hex, label: "Check" }','mermaid');
check(externalShape.nodes[0].label==='Cold "store"'&&externalShape.nodes[0].NodeParams.shape==='internal-storage');
check(externalShape.nodes[1].NodeParams.shape==='preparation'&&externalShape.edges.length===1);
for(const declaration of ['shape: image, label: "external"','shape: hex, label: "x", url: "https://invalid"','label: "x", shape: hex']){
 await refuse(()=>m.importInterchange('flowchart LR\na@{ '+declaration+' }','mermaid'));
}
await refuse(()=>m.importInterchange('x','svg'));console.log(JSON.stringify({assertions,formats:3,typedIdentityExact:true,binary64:true,labelsLiteral:true,staleCompanionRefuses:true,unsupportedSyntaxRefuses:true,sourceImmutable:true}));
