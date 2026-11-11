import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [input,output]=process.argv.slice(2).map(value=>path.resolve(value));
const document=JSON.parse(await readFile(input,'utf8'));
const entry=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ReactFlow, Controls} from '@xyflow/react';
const diagram=JSON.parse(document.querySelector('#native').textContent);
const nodes=diagram.nodes.map(n=>({
 id:String(n.id),data:{label:n.label},position:{x:n.NodeParams.x,y:n.NodeParams.y},
 width:n.NodeParams.width,height:n.NodeParams.height,
 style:{width:n.NodeParams.width,height:n.NodeParams.height}
}));
const edges=diagram.edges.map(e=>({id:String(e.id),source:String(e.source),target:String(e.target)}));
createRoot(document.querySelector('#root')).render(
 React.createElement(ReactFlow,{defaultNodes:nodes,defaultEdges:edges,defaultViewport:diagram.ViewportParams,
 onlyRenderVisibleElements:true,onInit:flow=>{window.reference91=flow;}},React.createElement(Controls))
);
`;
await mkdir(output,{recursive:true});
const runtime=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,format:'iife',write:false,minify:true});
const stylesheet=await readFile('node_modules/@xyflow/react/dist/style.css','utf8');
const payload=JSON.stringify(document).replaceAll('<','\\u003c');
await writeFile(path.join(output,'hub.html'),
 '<!doctype html><meta charset="utf-8"><title>React Flow hub reference</title><style>'+stylesheet+
 '</style><div id="root" style="width:100%;height:800px"></div><script type="application/json" id="native">'+payload+
 '</script><script>'+runtime.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>');
