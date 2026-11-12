
from pathlib import Path
import os
from diagramengine import Diagram,EditorParams,Edge,EdgeParams,Export,MoveSection,Node,NodeParams,Open,Port,Save,ViewportParams
root=Path(os.environ['DIAGRAMENGINE_EVIDENCE'])
def node(id,label,x,y,width,height,parent=None,shape='roundrect',ports=()):
    return Node(id,label,NodeParams=NodeParams(x=x,y=y,width=width,height=height,parent=parent,shape=shape),ports=ports)
def output(): return Port('out',side='right',direction='output',value_type='record')
def input(): return Port('in',side='left',direction='input',value_type='record')
def edge(id,src,dst,points,metadata=None):
    return Edge(id.lower().replace(" ","-"),src,dst,id,EdgeParams=EdgeParams(routing='orthogonal',source_port='out',target_port='in',waypoints=points),metadata=metadata)
d=Diagram([
 node('origin','Intake lane',40,55,430,300,shape='group'),
 node('destination','Review lane',510,102,450,300,shape='group'),
 node('subset','Review section',35,62,332,172,parent='origin',shape='group'),
 node(1,'Prepared rows',20,62,108,54,parent='subset',ports=[output()]),
 node('1','Review rows',210,62,108,54,parent='subset',ports=[input(),output()]),
 node('archive','Retained archive',925,435,144,62,ports=[input()])],
 [edge('Internal supplied route',1,'1',[(241.25,181.0),(257.75,181.0)],{'zero':-0.0,'ulp':1.0000000000000002}),
  edge('External authored route','1','archive',[(444.0,350.0),(815.0,350.0)])],
 id='section-route-witness',title='Nested section route transfer',EditorParams=EditorParams(height=730,inspector=False),ViewportParams=ViewportParams(zoom=1))
path=root/'section.json'
Save(d,path)
assert Open(path)==d
after=MoveSection(d,['subset'],parent='destination',x=40,y=68)
import math
assert after['nodes'][2]['NodeParams']['parent']=='destination'
assert after['nodes'][3:]==d['nodes'][3:]
assert after['edges'][1]==d['edges'][1]
internal=after['edges'][0]
assert internal['source']==1 and internal['target']=='1'
assert internal['EdgeParams']['waypoints']==[[716.25,234],[732.75,234]]
assert math.copysign(1,internal['metadata']['zero'])==-1
assert internal['metadata']['ulp']==1.0000000000000002
assert MoveSection(after,['subset'],parent='origin',x=35,y=62)==d
Save(after,root/'candidate-after.json')
assert Open(root/'candidate-after.json')==after
Export(d,root/'candidate-author.html')
Export(after,root/'candidate-after.html')
print('Nested section routes, exact return, typed ports and persistence passed')
