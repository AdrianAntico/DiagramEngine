from diagramengine import *

diagram = Diagram(
  nodes=[
    Node(id='prepare', label='Preparation', NodeParams=NodeParams(x=0, y=0, width=80, height=120, shape='group')),
    Node(id='approve', label='Review', NodeParams=NodeParams(x=220, y=0, width=80, height=120, shape='group')),
    Node(
      id='start',
      label='Start',
      NodeParams=NodeParams(x=440, y=0, width=90, shape='ellipse', parent='prepare'),
      NodeContentParams=NodeContentParams(kind='bpmn-start'),
      metadata={'supplied_id': 'start'}
    ),
    Node(
      id='collect',
      label='Collect supplied rows',
      NodeParams=NodeParams(x=0, y=150, width=300, height=210, parent='prepare'),
      NodeContentParams=NodeContentParams(kind='bpmn-task', details='Prepare identifiers\nRetain numeric values'),
      metadata={'supplied_id': 'collect'}
    ),
    Node(
      id='check',
      label='Check the contract',
      NodeParams=NodeParams(x=220, y=150, width=300, height=210, parent='approve'),
      NodeContentParams=NodeContentParams(kind='bpmn-task', details='Inspect source-specific claims\nDo not infer missing facts'),
      metadata={'supplied_id': 'check'}
    ),
    Node(
      id='decision',
      label='Approved?',
      NodeParams=NodeParams(x=440, y=150, width=300, height=210, shape='diamond', parent='approve'),
      NodeContentParams=NodeContentParams(kind='bpmn-gateway'),
      metadata={'supplied_id': 'decision'}
    ),
    Node(
      id='revise',
      label='Revise presentation',
      NodeParams=NodeParams(x=0, y=300, width=300, height=210, parent='prepare'),
      NodeContentParams=NodeContentParams(kind='bpmn-task', details='Preserve scientific meaning'),
      metadata={'supplied_id': 'revise'}
    ),
    Node(
      id='publish',
      label='Publish artifact',
      NodeParams=NodeParams(x=220, y=300, width=300, height=210, parent='approve'),
      NodeContentParams=NodeContentParams(kind='bpmn-task', details='Save native source\nExport editable objects'),
      metadata={'supplied_id': 'publish'}
    ),
    Node(
      id='end',
      label='End',
      NodeParams=NodeParams(x=440, y=300, width=90, shape='ellipse', parent='approve'),
      NodeContentParams=NodeContentParams(kind='bpmn-end'),
      metadata={'supplied_id': 'end'}
    )
  ],
  edges=[
    Edge(id='s', source='start', target='collect', EdgeParams=EdgeParams(routing='orthogonal')),
    Edge(
      id='c',
      source='collect',
      target='check',
      label='prepared input',
      EdgeParams=EdgeParams(routing='orthogonal')
    ),
    Edge(id='d', source='check', target='decision', EdgeParams=EdgeParams(routing='orthogonal')),
    Edge(id='yes', source='decision', target='publish', label='yes', EdgeParams=EdgeParams(routing='orthogonal')),
    Edge(id='no', source='decision', target='revise', label='no', EdgeParams=EdgeParams(routing='orthogonal')),
    Edge(
      id='again',
      source='revise',
      target='check',
      label='explicit review cycle',
      EdgeParams=EdgeParams(routing='orthogonal')
    ),
    Edge(id='finish', source='publish', target='end', EdgeParams=EdgeParams(routing='orthogonal'))
  ],
  id='process-60',
  title='Review and publication process',
  LayoutParams=LayoutParams(algorithm='elk-layered', direction='TB', gap=48, rank_gap=100),
  EditorParams=EditorParams(inspector=False, height=900),
  metadata={'scope': 'Illustrative supplied technical structure, not analytical findings or executable workflow', 'precision': 'Exact supplied values and identities; no inferred relationships'}
)

import sys
from pathlib import Path
output=Path(sys.argv[1]) if len(sys.argv)>1 else Path('.')
output.mkdir(parents=True,exist_ok=True)
diagram=Arrange(diagram)
print(Inspect(diagram)['nodes'])
Save(diagram,output/'process.json')
Export(diagram,output/'process.html',mode='reader')
Export(diagram,output/'process-author.html')
Export(diagram,output/'process.pptx')
Export(diagram,output/'process.drawio')
Export(diagram,output/'process.mmd')
Export(diagram,output/'process.dot')
