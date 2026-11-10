from diagramengine import *

diagram = Diagram(
  nodes=[
    Node(
      id='domain',
      label='Authored domain model',
      NodeParams=NodeParams(x=0, y=0, width=80, height=120, shape='group')
    ),
    Node(
      id='document',
      label='Diagram',
      NodeParams=NodeParams(x=220, y=0, width=300, height=210, shape='rectangle', parent='domain'),
      NodeContentParams=NodeContentParams(kind='uml-class', details='+ id: supplied identity\n+ metadata: finite JSON', footer='+ inspect()\n+ save()', stereotype='aggregate'),
      metadata={'supplied_id': 'document'}
    ),
    Node(
      id='component',
      label='Component',
      NodeParams=NodeParams(x=440, y=0, width=300, height=210, shape='rectangle', parent='domain'),
      NodeContentParams=NodeContentParams(kind='uml-class', details='+ id: integer | string\n+ position: binary64', footer='+ update()'),
      metadata={'supplied_id': 'component'}
    ),
    Node(
      id='node',
      label='Node',
      NodeParams=NodeParams(x=0, y=150, width=300, height=210, shape='rectangle', parent='domain'),
      NodeContentParams=NodeContentParams(kind='uml-class', details='+ parent: group identity\n+ ports: supplied declarations', footer='+ move() / resize()'),
      metadata={'supplied_id': 'node'}
    ),
    Node(
      id='edge',
      label='Connection',
      NodeParams=NodeParams(x=220, y=150, width=300, height=210, shape='rectangle', parent='domain'),
      NodeContentParams=NodeContentParams(kind='uml-class', details='+ source: stable identity\n+ target: stable identity', footer='+ reconnect()'),
      metadata={'supplied_id': 'edge'}
    ),
    Node(
      id='source',
      label='Code artifact',
      NodeParams=NodeParams(x=440, y=150, width=300, height=210, shape='rectangle'),
      NodeContentParams=NodeContentParams(kind='uml-class', details='+ language: R | Python\n+ source: literal text', footer='+ reconstruct()'),
      metadata={'supplied_id': 'source'}
    )
  ],
  edges=[
    Edge(
      id='owns',
      source='document',
      target='component',
      label='owns supplied components',
      EdgeParams=EdgeParams(routing='orthogonal')
    ),
    Edge(
      id='node-type',
      source='component',
      target='node',
      label='declared node role',
      EdgeParams=EdgeParams(routing='orthogonal'),
      EdgeStyleParams=EdgeStyleParams(dash='dashed')
    ),
    Edge(
      id='edge-type',
      source='component',
      target='edge',
      label='declared connection role',
      EdgeParams=EdgeParams(routing='orthogonal'),
      EdgeStyleParams=EdgeStyleParams(dash='dashed')
    ),
    Edge(
      id='code',
      source='document',
      target='source',
      label='readable reconstruction',
      EdgeParams=EdgeParams(routing='orthogonal')
    )
  ],
  id='hierarchy-60',
  title='UML classes and declared dependencies',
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
Save(diagram,output/'hierarchy.json')
Export(diagram,output/'hierarchy.html',mode='reader')
Export(diagram,output/'hierarchy-author.html')
Export(diagram,output/'hierarchy.pptx')
Export(diagram,output/'hierarchy.drawio')
Export(diagram,output/'hierarchy.mmd')
Export(diagram,output/'hierarchy.dot')
