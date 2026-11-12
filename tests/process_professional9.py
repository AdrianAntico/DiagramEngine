"""Installed professional editing fixtures and regression checks."""
from copy import deepcopy
import math
from pathlib import Path
import sys
from diagramengine import (Code, Diagram, Edge, EdgeParams, EditorParams, Export, InsertStep,
                           LayoutParams, Node, NodeParams, NodeStyleParams, Open, Port,
                           ReplaceShape, Save, ThemeParams)

def ports(vertical=False):
    return [Port('in',direction='input',side='top' if vertical else 'left',value_type='Observation'),
            Port('out',direction='output',side='bottom' if vertical else 'right',value_type='Observation')]

def edge(id,source,target,label='',metadata=None):
    return Edge(id,source,target,label,EdgeParams(routing='orthogonal',source_port='out',target_port='in'),
                metadata=metadata)

def fixture():
    lane=Node('lane','REVIEW AND RELEASE',NodeParams(x=24,y=25,width=1520,height=196,shape='group'),
              NodeStyleParams(fill='#eaf3f9'))
    steps=[Node(id,label,NodeParams(x=x,y=58,width=180,height=90,parent='lane'),ports=ports(),
                metadata={'ulp':1.0000000000000002,'zero':-0.0})
           for id,label,x in [(1,'Receive observations',40),('1','Validate schema',246),
                              ('inspect','Review exceptions',452),('approve','Approve release',658),
                              ('publish','Publish results',1240)]]
    companion=Node('archive','Archive prior releases',NodeParams(x=682,y=330),ports=ports(),
                   metadata={'unrelated':True})
    edges=[edge(2,1,'1','',{'ulp':1.0000000000000002,'zero':-0.0}),
           edge('2','1','inspect'),edge('approval','inspect','approve'),edge('publish','approve','publish')]
    return Diagram([lane,*steps,companion],edges,id='review-release',
                   title='Observation review and release',EditorParams=EditorParams(inspector=False,height=635),
                   ThemeParams=ThemeParams())

def step():
    return Node('audit','Record audit',ports=ports(),metadata={'zero':-0.0})

def check_refusal(operation,source,message):
    original=deepcopy(source)
    try:
        operation(source)
    except ValueError as error:
        assert message in str(error),error
    else:
        raise AssertionError(message)
    assert source==original

def main(out):
    before=fixture()
    insert=lambda d:InsertStep(d,2,step(),'audit-out','in','out',make_room=True)
    check_refusal(lambda d:InsertStep(d,2,step(),'audit-out','in','out'),before,'No clear position')
    after=insert(before)
    nodes={n['id']:n for n in after['nodes']}
    assert [nodes[i]['NodeParams']['x'] for i in (1,'audit','1','inspect','approve','publish')]==[40,240,440,640,840,1240]
    assert [nodes[i] for i in ('lane',1,'publish','archive')]==[before['nodes'][j] for j in (0,1,5,6)]
    for old in before['nodes'][2:5]:
        revised=nodes[old['id']]
        assert all(revised[k]==old[k] for k in old if k!='NodeParams')
        assert revised['NodeParams']['y']==old['NodeParams']['y']
    assert after['edges'][1:4]==before['edges'][1:4]
    assert [(e['id'],e['source'],e['target']) for e in after['edges'][:1]+after['edges'][-1:]]==[(2,1,'audit'),('audit-out','audit','1')]
    assert math.copysign(1,after['edges'][0]['metadata']['zero'])==-1
    assert after['edges'][0]['metadata']['ulp']==1.0000000000000002
    branch=deepcopy(before)
    branch['edges'].append(edge('branch','1','archive','Archive supplied branch',
                                {'ulp':1.0000000000000002,'zero':-0.0}))
    with_branch=insert(branch)
    assert with_branch['nodes']==after['nodes']
    assert with_branch['edges'][-2]==branch['edges'][-1]
    assert math.copysign(1,with_branch['edges'][-2]['metadata']['zero'])==-1
    ambiguous=deepcopy(branch)
    ambiguous['nodes'][-1]['NodeParams'].update(x=1010,y=58,parent='lane')
    check_refusal(insert,ambiguous,'ambiguous aligned branch')
    shared=deepcopy(branch)
    shared['edges'].append(edge('shared','archive','1'))
    check_refusal(insert,shared,'shared node')
    blocked=deepcopy(before)
    blocked['nodes'][-1]['NodeParams'].update(x=1010,y=58,parent='lane')
    check_refusal(insert,blocked,'obstacle or container')
    narrow=deepcopy(before)
    narrow['nodes'][0]['NodeParams']['width']=1000
    check_refusal(insert,narrow,'container boundary')
    diagonal=deepcopy(before)
    diagonal['nodes'][2]['NodeParams']['y']+=10
    check_refusal(insert,diagonal,'aligned row or column')
    reverse=deepcopy(before)
    for n in reverse['nodes'][1:6]:
        n['NodeParams']['x']=1520-n['NodeParams']['x']-n['NodeParams']['width']
    reversed_edit=insert(reverse)
    assert reversed_edit['nodes'][-1]['NodeParams']['x']==1520-240-180
    vertical=Diagram([Node('first',NodeParams=NodeParams(x=40,y=40),ports=ports(True)),
                      Node('second',NodeParams=NodeParams(x=40,y=150),ports=ports(True))],
                     [edge('e','first','second')],LayoutParams=LayoutParams(snap=True,grid=20))
    v=InsertStep(vertical,'e',Node('new',ports=ports(True)),'second-edge','in','out',make_room=True)
    assert [n['NodeParams']['y'] for n in v['nodes']]==[40,280,160]
    replaced=ReplaceShape(after,'1','diamond')
    assert replaced['edges']==after['edges']
    for first,second in zip(after['nodes'],replaced['nodes']):
        if first['id']=='1':
            assert second=={**first,'NodeParams':{**first['NodeParams'],'shape':'diamond'}}
        else:
            assert first==second
    check_refusal(lambda d:ReplaceShape(d,'lane','ellipse'),after,'supports basic shapes')
    for name,value in [('crowded',before),('spaced',after),('replaced',replaced),('branched',branch),('branched-spaced',with_branch)]:
        path=out/(name+'.json')
        Save(value,path)
        assert Open(path)==value
        scope={}
        exec(Code(value),scope)
        assert scope['diagram']==value
        Export(value,out/(name+'.html'))
    Export(replaced,out/'replacement-python.pptx')
    print('Installed process room-making, replacement, exact persistence, off-lane branch preservation and bounded refusals passed')

if __name__=='__main__':
    main(Path(sys.argv[1]))
