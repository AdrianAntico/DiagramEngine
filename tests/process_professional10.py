"""Installed editing, templates and native interchange checks."""
from copy import deepcopy
import math
from pathlib import Path
import sys
from diagramengine import Code, Diagram, Export, Import, Open, ReorderStep, Save, Template, ThemeParams
from process_professional9 import fixture,edge

def refusal(source, node, reason):
    original=deepcopy(source)
    try:
        ReorderStep(source,node,'earlier')
    except ValueError as error:
        assert reason in str(error),error
    else:
        raise AssertionError('Expected refusal: '+reason)
    assert source==original

def main(out):
    before=fixture()
    after=ReorderStep(before,'approve','earlier')
    assert [n['NodeParams']['x'] for n in after['nodes']]==[24,40,246,658,452,1240,682]
    assert [(e['id'],e['source'],e['target']) for e in after['edges']]==[
        (2,1,'1'),('2','1','approve'),('approval','approve','inspect'),('publish','inspect','publish')]
    assert after['edges'][0]==before['edges'][0] and math.copysign(1,after['edges'][0]['metadata']['zero'])==-1
    for a,b in zip(before['nodes'],after['nodes']):
        assert all(a[k]==b[k] for k in a if k!='NodeParams')
    assert ReorderStep(after,'approve','later')==before
    refusal(before,'inspect','authored connector')
    branch=deepcopy(before)
    branch['edges'].append(edge('branch','inspect','archive'))
    refusal(branch,'approve','linear path')
    offaxis=deepcopy(before)
    offaxis['nodes'][3]['NodeParams']['y']+=20
    refusal(offaxis,'approve','four aligned')
    pipeline=Template('pipeline','Evidence pipeline',ThemeParams(mode='ink'))
    assert pipeline['ThemeParams']['mode']=='ink' and pipeline['title']=='Evidence pipeline'
    assert [node['NodeParams']['shape'] for node in pipeline['nodes']]==['database','roundrect','database','document']
    for name,value in [('approval',Template('approval')),('pipeline',pipeline),('experiment',Template('experiment')),
                       ('sequence',before),('reordered',after)]:
        path=out/(name+'.json')
        Save(value,path)
        assert Open(path)==value
        scope={}
        exec(Code(value),scope)
        assert scope['diagram']==value
        Export(value,out/(name+'.html'))
    Export(Diagram(),out/'empty.html')
    Export(pipeline,out/'pipeline-python.pptx')
    Export(after,out/'reordered-python.pptx')
    file=out/'pipeline.drawio'
    Export(pipeline,file)
    assert Import(file)==pipeline
    assert [node['NodeParams']['shape'] for node in Import(file,preserve=False)['nodes']]==[
        'database','roundrect','database','document']
    print('Installed Python templates, reorder, refusals, reconstruction and draw.io round trip passed')

if __name__=='__main__':
    main(Path(sys.argv[1]))
