"""Installed template gallery, lane transfer, and interchange witnesses."""
from copy import deepcopy
import json
import math
from pathlib import Path
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as XML
from diagramengine import (Code, Diagram, Edge, Export, Import, MoveStep, Node, NodeParams,
                           NodeStyleParams, Open, Port, Save, Template, ThemeParams)

NAMES=('approval','pipeline','experiment','incident','onboarding','organization','eligibility',
       'service','cloud','release','dependencies','handoff')

def typed_handoff():
    d=Template('handoff')
    for n in d['nodes']:
        if n['NodeParams']['shape']!='group':
            typed=Node(n['id'],ports=[Port('in',side='left',direction='input',value_type='Request'),
                                     Port('out',side='right',direction='output',value_type='Request')])
            n['ports']=typed['ports']
    for e in d['edges']:
        e['EdgeParams'].update(source_port='out',target_port='in')
    d['nodes'][3]['metadata']={'zero':-0.0,'ulp':1.0000000000000002}
    return Open(d)

def verify_move(before, after):
    assert len(after['nodes'])==len(before['nodes']) and len(after['edges'])==len(before['edges'])
    assert [(e['id'],e['source'],e['target']) for e in after['edges'][:3]]==[
        ('flow-1','receive','record'),('flow-2','review','publish'),('flow-3','plan','review')]
    for old,new in zip(before['nodes'],after['nodes']):
        if old['id']=='review':
            assert new['NodeParams']['parent']=='delivery'
            assert math.copysign(1,new['metadata']['zero'])==-1
            assert new['metadata']['ulp']==1.0000000000000002
        else:
            assert old==new
    assert all(e['EdgeParams']['source_port']=='out' and e['EdgeParams']['target_port']=='in'
               for e in after['edges'][:3])

def workload(size):
    d=typed_handoff()
    extra=size-len(d['nodes'])-len(d['edges'])
    for i in range((extra+1)//2):
        row,col=divmod(i,8)
        ident=f'background-{i}'
        d['nodes'].append(Node(ident,['Receive','Record','Analyze','Review','Prepare','Publish','Archive','Report'][col],
            NodeParams(x=30+240*col,y=620+140*row),NodeStyleParams(fill='#eff5ed')))
        if i and len(d['nodes'])+len(d['edges'])<size:
            d['edges'].append(Edge(f'extra-{i}',f'background-{i-1}',ident))
    if len(d['nodes'])+len(d['edges'])<size:
        d['edges'].append(Edge('extra-link','background-0','background-2'))
    assert len(d['nodes'])+len(d['edges'])==size
    return Open(d)

def main(out):
    shapes={}
    for name in NAMES:
        d=Template(name)
        Save(d,out/'gallery'/f'{name}.json')
        assert Open(out/'gallery'/f'{name}.json')==d
        scope={}
        exec(Code(d),scope)
        assert scope['diagram']==d
        Export(d,out/'gallery'/f'{name}.html')
        path=out/'gallery'/f'{name}.pptx'
        Export(d,path)
        with ZipFile(path) as file:
            slide=XML.fromstring(file.read('ppt/slides/slide1.xml'))
        connectors=slide.findall('.//{*}cxnSp')
        assert len(connectors)==len(d['edges'])
        assert all(e.find('.//{*}stCxn') is not None and e.find('.//{*}endCxn') is not None for e in connectors)
        shapes[name]=dict(nodes=len(d['nodes']),edges=len(d['edges']),presets=[x.attrib['prst'] for x in slide.findall('.//{*}prstGeom')])
    assert len(shapes)==12 and len({(k,len(Template(k)['nodes']),len(Template(k)['edges'])) for k in NAMES})==12
    assert Template('cloud',title='Network review',ThemeParams=ThemeParams(mode='ink'),id=10)['id']==10
    before=typed_handoff()
    after=MoveStep(before,'review','flow-3')
    verify_move(before,after)
    for target in ('flow-2','missing'):
        try:
            MoveStep(before,'review',target)
        except ValueError:
            pass
        else:
            raise AssertionError('Invalid move accepted')
    variant=deepcopy(before)
    variant['edges'][2]['metadata']={'declared':'protected'}
    try:
        MoveStep(variant,'review','flow-3')
    except ValueError as error:
        assert 'authored connector' in str(error)
    else:
        raise AssertionError('Authored connector was silently rewritten')
    for name,d in [('transfer-before',before),('transfer-after',after)]:
        Save(d,out/f'{name}.json')
        Export(d,out/f'{name}.html')
    Export(after,out/'transfer-python.pptx')
    Export(Diagram(),out/'blank.html')
    for size in (25,60,100,250,500,1000):
        Export(workload(size),out/f'move-{size}.html')
    (out/'gallery-structure.json').write_text(json.dumps(shapes,indent=2),encoding='utf8')
    print('12 installed templates, native connectors, exact reconstruction and typed lane transfer passed')

if __name__=='__main__':
    main(Path(sys.argv[1]))
