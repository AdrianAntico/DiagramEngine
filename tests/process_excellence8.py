"""Installed process editing, refusals, precision and cross-container placement."""
from copy import deepcopy
import math
from pathlib import Path
import sys

from diagramengine import (Code, Diagram, Edge, EdgeParams, Export, InsertStep,
                           Node, NodeParams, NodeStyleParams, Open, Port, RemoveStep, Save,
                           ThemeParams)

def ports(input_type='Observation', output_type='Observation'):
    return [Port('in', direction='input', side='left', value_type=input_type),
            Port('out', direction='output', side='right', value_type=output_type)]

def edge(id, source, target, label='', metadata=None):
    return Edge(id, source, target, label,
                EdgeParams(routing='orthogonal', source_port='out', target_port='in'),
                metadata=metadata)

def linear():
    return Diagram(
        [Node(id,label,NodeParams(x=x,y=90),ports=ports(),metadata={'source_value':1.0000000000000002})
         for id,label,x in [(1,'Receive observations',40),('1','Manual review',370),('publish','Publish',740)]],
        [edge(2,1,'1','Prepared observations',{'ulp':1.0000000000000002,'zero':-0.0}),
         edge('2','1','publish','',{'scope':'supplied'})],
        id='review-pipeline',title='Observation review pipeline')

def cross():
    group=lambda id,label,x,y,w,h,parent=None: Node(id,label,NodeParams(
        x=x,y=y,width=w,height=h,parent=parent,shape='group'),
        NodeStyleParams(fill='#203645' if parent is None else '#29495a'))
    return Diagram([
        group('system','Observation delivery',30,30,1320,450),
        group('intake','Intake',45,80,320,300,'system'),
        group('report','Reporting',950,80,320,300,'system'),
        Node('extract','Prepared observations',NodeParams(x=60,y=110,parent='intake'),ports=ports()),
        Node('publish','Publish dataset',NodeParams(x=75,y=110,parent='report'),ports=ports())],
        [edge('delivery','extract','publish','Declared delivery',{'zero':-0.0})],
        id='grouped-pipeline',title='Observation delivery across teams',
        ThemeParams=ThemeParams(mode='ink'))

def refused(operation, value, phrase):
    before=deepcopy(value)
    try:
        operation(value)
    except ValueError as error:
        assert phrase in str(error), error
    else:
        raise AssertionError('Expected refusal: '+phrase)
    assert before==value

def main(out):
    document=linear()
    removed=RemoveStep(document,'1')
    assert removed['nodes']==[document['nodes'][0],document['nodes'][2]]
    assert len(removed['edges'])==1
    joined=removed['edges'][0]
    assert (joined['id'],joined['source'],joined['target'])==(2,1,'publish')
    assert joined['label']=='Prepared observations' and joined['metadata']['scope']=='supplied'
    assert math.copysign(1,joined['metadata']['zero'])==-1 and joined['metadata']['ulp']==1.0000000000000002
    for mutation,phrase in [
      (lambda d:d['edges'][1].update(label='Other observations'),'conflicting connection captions'),
      (lambda d:d['edges'][1]['metadata'].update(zero=0.0),'conflicting connection metadata'),
      (lambda d:d['edges'].append(edge('duplicate',1,'publish')),'already share'),
      (lambda d:d['edges'].append(edge('branch','1',1)),'exactly one')]:
        variant=deepcopy(document)
        mutation(variant)
        refused(lambda d:RemoveStep(d,'1'),variant,phrase)
    variant=deepcopy(document)
    variant['nodes'][1]['ports'][1]['value_type']='Report'
    variant['nodes'][2]['ports'][0]['value_type']='Report'
    refused(lambda d:RemoveStep(d,'1'),variant,'same declared type')
    grouped=cross()
    step=Node('review','Validate delivery',ports=ports())
    inserted=InsertStep(grouped,'delivery',step,'after-review','in','out')
    assert inserted['nodes'][:-1]==grouped['nodes']
    g=inserted['nodes'][-1]['NodeParams']
    assert g['parent']=='system' and 365+16 <= g['x'] <= 950-16-g['width']
    refused(lambda d:RemoveStep(d,'review'),inserted,'across containers')
    blocked=deepcopy(grouped)
    blocked['nodes'][2]['NodeParams']['x']=395
    refused(lambda d:InsertStep(d,'delivery',step,'after-review','in','out'),blocked,'No clear position')
    for name,value in [('linear',document),('reconnected',removed),('lanes',grouped),('crossed',inserted)]:
        path=out/(name+'.json')
        Save(value,path)
        assert Open(path)==value
        scope={}
        exec(Code(value),scope)
        assert scope['diagram']==value
        Export(value,out/(name+'.html'))
    Export(removed,out/'reconnected-python.pptx')
    Export(inserted,out/'crossed-python.pptx')
    print('Installed Python process edits: exact companions, six refusals, cross-container placement, code and PPTX')

if __name__=='__main__':
    main(Path(sys.argv[1]))
