"""Export matching, illustrative workflow fixtures using an installed DiagramEngine."""
from pathlib import Path
import sys
from diagramengine import (Diagram, Edge, EdgeParams, EditorParams, Export, Node,
                           NodeParams, NodeStyleParams, Port, ThemeParams)

def build(size):
    labels = ['Receive observations','Check source','Record revision','Validate schema',
              'Assign reviewer','Prepare comparison','Check exceptions','Confirm units',
              'Record disposition','Approve publication','Assemble report','Publish results']
    count = (size+1)//2
    nodes, edges = [], []
    for i in range(count):
        row, col = divmod(i,5)
        col = col if row%2==0 else 4-col
        x = 24 + col * 412
        y = 60 + row * 170
        nodes.append(Node(f'step-{i}', labels[i%len(labels)],
                         NodeParams(x=x,y=y,width=176,height=65),
                         NodeStyleParams(fill='#eef5fc' if row%2==0 else '#f0f6ef'),
                         ports=[Port('in',direction='input',side='left',value_type='Observation'),
                                Port('out',direction='output',side='right',value_type='Observation')],
                         metadata={'ulp':1.0000000000000002,'signed_zero':-0.0}))
        if i:
            edges.append(Edge(f'flow-{i}',f'step-{i-1}',f'step-{i}',
                             'Prepared rows' if i==1 else '',
                             EdgeParams(routing='orthogonal',source_port='out',target_port='in')))
    if len(nodes)+len(edges)<size:
        edges.append(Edge('manual-review','step-2','step-0'))
    return Diagram(nodes,edges,id='observation-review',title='Observation review and publication',
                   EditorParams=EditorParams(height=720,inspector=False),ThemeParams=ThemeParams())

if __name__ == '__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    for size in map(int,sys.argv[2:]):
        Export(build(size),out/f'process-{size}.html')
