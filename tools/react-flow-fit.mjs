import {readFile} from 'node:fs/promises';

function replaceOnce(source,before,after){
 if(source.indexOf(before)<0||source.indexOf(before)!==source.lastIndexOf(before))
  throw Error('React Flow Fit adapter no longer matches the pinned dependency: '+before.slice(0,70));
 return source.replace(before,after);
}

// The pinned renderer owns every node, edge, event, and accessibility object.
// Only its viewport visibility selectors gain a temporary, private prewarm set.
export const reactFlowFit={
 name:'diagramengine-react-flow-fit',
 setup(build){
  let applied=false;
  build.onEnd(result=>{
   if(!applied&&!result.errors.length)
    return {errors:[{text:'The pinned React Flow Fit adapter did not load the expected renderer entry point.'}]};
  });
  build.onLoad({filter:/[\\/]@xyflow[\\/]react[\\/]dist[\\/]esm[\\/]index\.js$/},async ({path})=>{
   let source=await readFile(path,'utf8');
   const edit=(a,b)=>{source=replaceOnce(source,a,b);};
   edit('const selector$c = (onlyRenderVisible) => (s) => {', `const deOriginMatches = (s) => {
    const stage = s.deFitStage;
    return stage && s.nodes === stage.baseNodes && s.edges === stage.baseEdges &&
        s.width === stage.width && s.height === stage.height &&
        stage.origin.every((value, index) => value === s.transform[index]);
};
const selector$c = (onlyRenderVisible) => (s) => {`);
   edit(
    'return onlyRenderVisible\n        ? getNodesInside(s.nodeLookup, { x: 0, y: 0, width: s.width, height: s.height }, s.transform, true).map((node) => node.id)\n        : Array.from(s.nodeLookup.keys());',
    `if (!onlyRenderVisible) return Array.from(s.nodeLookup.keys());
    if (deOriginMatches(s)) return s.deFitStage.nodeIds;
    const visible = getNodesInside(s.nodeLookup, { x: 0, y: 0, width: s.width, height: s.height }, s.transform, true).map((node) => node.id);
    if (!s.deFitStage?.nodes.size) return visible;
    const ids = new Set(visible);
    return Array.from(s.nodeLookup.keys()).filter(id => ids.has(id) || s.deFitStage.nodes.has(id));`
   );
   edit('const updateNodeInternals = useStore(selector$b);', 'const updateNodeInternals = useStore(selector$b);\n    const deStore = useStoreApi();');
   edit("const id = entry.target.getAttribute('data-id');", "const id = entry.target.getAttribute('data-id');\n                if (deOriginMatches(deStore.getState()) && deStore.getState().deFitStage.nodes.has(id)) return;");
   edit('updateNodeInternals(updates);\n        });', 'if (updates.size) updateNodeInternals(updates);\n        });');
   edit('const store = useStoreApi();\n    const hasDimensions = nodeHasDimensions(node);',
    'const store = useStoreApi();\n    const deFitToken = useRef(store.getState().deFitStage?.nodes.has(id) ? store.getState().deFitStage.token : undefined).current;\n    const hasDimensions = nodeHasDimensions(node);');
   edit('"data-testid": `rf__node-${id}`, onMouseEnter:', '"data-testid": `rf__node-${id}`, "data-de-fit-stage": deFitToken, onMouseEnter:');
   edit('const visibleEdgeIds = [];', 'if (deOriginMatches(s)) return s.deFitStage.edgeIds;\n        const visibleEdgeIds = [];');
   edit('if (sourceNode &&\n                    targetNode &&\n                    isEdgeVisible({',
    'if (s.deFitStage?.edges.has(edge.id) || (sourceNode &&\n                    targetNode &&\n                    isEdgeVisible({');
   edit('transform: s.transform,\n                    })) {\n                    visibleEdgeIds.push(edge.id);',
    'transform: s.transform,\n                    }))) {\n                    visibleEdgeIds.push(edge.id);');
   edit('const store = useStoreApi();\n    const { zIndex = edge.zIndex,',
    'const store = useStoreApi();\n    const deFitToken = useRef(store.getState().deFitStage?.edges.has(id) ? store.getState().deFitStage.token : undefined).current;\n    const { zIndex = edge.zIndex,');
   edit('const edgePosition = getEdgePosition({\n            id,',
    'const edgePosition = store.deFitStage?.edges.get(id) ?? getEdgePosition({\n            id,');
   edit('"data-testid": `rf__edge-${id}`, "aria-label":','"data-testid": `rf__edge-${id}`, "data-de-fit-stage": deFitToken, "aria-label":');
   edit('jsx(EdgeComponent, { id: id, source:','jsx(EdgeComponent, { id: id, deFitToken, source:');
   applied=true;
   return {contents:source,loader:'js'};
  });
 }
};
