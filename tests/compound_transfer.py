
from pathlib import Path
import os
from diagramengine import Diagram,EditorParams,Edge,EdgeParams,Export,MoveStep,Node,NodeParams,Port,Save,ViewportParams
root=Path(os.environ['DIAGRAMENGINE_EVIDENCE'])
ports=[Port('out',side='right',direction='output',value_type='record'),
       Port('in',side='left',direction='input',value_type='record')]
def lane(id,label,y):
    return Node(id,label,NodeParams=NodeParams(x=40,y=y,width=850,height=188,shape='group'))
def task(id,label,x,parent):
    return Node(id,label,NodeParams=NodeParams(x=x,y=62,width=106,height=56,parent=parent),ports=ports)
def link(id,a,b,pins=(),metadata=None):
    return Edge(id,a,b,EdgeParams=EdgeParams(routing='orthogonal',source_port='out',target_port='in',waypoints=pins),metadata=metadata)
d=Diagram([lane('origin','Intake lane',35),lane('destination','Review lane',265),
    task('start','Receive data',20,'origin'),task(1,'Inspect rows',160,'origin'),
    task('approve','Approve rows',300,'origin'),task('end','Release data',440,'origin'),
    task('receive','Receive review',20,'destination'),task('publish','Publish review',160,'destination'),
    task('close','Close review',300,'destination'),task('archive','Archive record',950,None)],
 [link('intake','start',1),link('inspection',1,'approve'),link('release','approve','end'),
  link('review','receive','publish'),link('publication','publish','close'),
  link('external','approve','archive',[(560.25,192),(915.75,192)],{'zero':-0.0,'ulp':1.0000000000000002})],
 id='compound-transfer',title='Transfer a supplied review step',EditorParams=EditorParams(height=760,inspector=False),ViewportParams=ViewportParams(zoom=.9))
Save(d,root/'transfer.json')
import math
from diagramengine import Open
default=MoveStep(d,1,'review',make_room=True)
assert default['nodes'][4]['NodeParams']['x']==300
assert default['nodes'][5]['NodeParams']['x']==440
assert default['nodes'][7]['NodeParams']['x']==300
assert default['nodes'][8]['NodeParams']['x']==440
try:
    MoveStep(d,1,'review',compact_origin=True)
except ValueError as error:
    assert 'room' in str(error).lower(), error
else:
    raise AssertionError('Tight destination should refuse without room-making')
after=MoveStep(d,1,'review',make_room=True,compact_origin=True)
assert [(n['id'],n['NodeParams']['x']) for n in after['nodes'][2:]]==[
    ('start',20),(1,160),('approve',160),('end',300),
    ('receive',20),('publish',300),('close',440),('archive',950)]
assert after['nodes'][3]['NodeParams']['parent']=='destination'
assert [(e['id'],e['source'],e['target']) for e in after['edges']]==[
    ('intake','start','approve'),('inspection',1,'publish'),('release','approve','end'),
    ('review','receive',1),('publication','publish','close'),('external','approve','archive')]
assert after['edges'][-1]==d['edges'][-1]
assert math.copysign(1,after['edges'][-1]['metadata']['zero'])==-1
assert after['edges'][-1]['metadata']['ulp']==1.0000000000000002
assert Open(root/'transfer.json')==d
Save(after,root/'candidate-after.json')
Export(d,root/'candidate-author.html')
Export(after,root/'candidate-after.html')
print('Compound transfer with exact identity, ports, external pins and source rollback passed')
