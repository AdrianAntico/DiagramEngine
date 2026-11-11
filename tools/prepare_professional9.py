"""Export crowded process benchmarks with unrelated typed process rows."""
from pathlib import Path
import sys
from diagramengine import Diagram, Edge, Export, Node, NodeParams, NodeStyleParams, EditorParams
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from process_professional9 import fixture,edge,ports

def build(size):
    base=fixture()
    nodes,edges=list(base['nodes']),list(base['edges'])
    extra=size-len(nodes)-len(edges)
    for i in range((extra+1)//2):
        row,col=divmod(i,7)
        node_id=f'background-{i}'
        nodes.append(Node(node_id,['Acquire','Verify','Normalize','Summarize','Review','Record','Archive'][col],
            NodeParams(x=30+240*col,y=530+140*row),
            NodeStyleParams(fill='#eff5ed'),ports=ports()))
        if i and len(nodes)+len(edges)<size:
            edges.append(edge(f'background-edge-{i}',f'background-{i-1}',node_id))
    if len(nodes)+len(edges)<size:
        edges.append(Edge('background-correction','background-0','archive'))
    assert len(nodes)+len(edges)==size
    return Diagram(nodes,edges,id='room-workload',title='Observation review and release',
                   EditorParams=EditorParams(inspector=False,height=750))

if __name__=='__main__':
    folder=Path(sys.argv[1])
    folder.mkdir(parents=True,exist_ok=True)
    for size in [25,60,100,250,500,1000]:
        Export(build(size),folder/f'room-{size}.html')
