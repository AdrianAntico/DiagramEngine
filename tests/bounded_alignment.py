from pathlib import Path
import math,sys
from diagramengine import Align,Diagram,Discover,Export,Node,NodeParams,Open,Save
e=Path(sys.argv[1])
d=Open(e/'alignment.json')
assert 'mode' in Discover('Align')['Align']
try:
    Align(d,[1,'read-right'],'left')
except ValueError as error:
    assert 'outside its group' in str(error)
else:
    raise AssertionError('Cross-lane alignment moved a contained node out of its group')
assert Open(e/'alignment.json')==d
valid=Align(d,[1,'1'],'left')
assert valid['nodes'][3]['NodeParams']['x']==25 and valid['edges']==d['edges']
groups=Align(d,['left','right'],'top')
assert groups['nodes'][1]['NodeParams']['y']==45 and groups['nodes'][2:]==d['nodes'][2:]
assert groups['edges'][1]['EdgeParams']['waypoints']==[[644.25,180],[668.75,180]]
assert groups['edges'][2]==d['edges'][2]
assert groups['edges'][1]['metadata']['ulp']==1.0000000000000002
assert math.copysign(1,groups['edges'][1]['metadata']['zero'])==-1
spread=Diagram([Node(i,NodeParams=NodeParams(x=x,y=30,width=100)) for i,x in enumerate([-0.0,300,700],1)])
placed=Align(spread,[1,2,3],'distribute-x')
assert [n['NodeParams']['x'] for n in placed['nodes']]==[0,350,700]
assert math.copysign(1,placed['nodes'][0]['NodeParams']['x'])==-1
Save(valid,e/'aligned-siblings.json')
Save(groups,e/'aligned-groups.json')
Export(d,e/'candidate-python.html')
print('Alignment distribution, bounded refusal, typed routes and numeric fidelity passed in installed Python')
