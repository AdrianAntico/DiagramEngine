
from pathlib import Path
from copy import deepcopy
import math
import sys
from diagramengine import Edge, EdgeParams, Export, Open, RemoveStep, Save, Update

def fixture(source):
    d=Open(source)
    edge=Edge('release-audit','approve','archive','Recorded handoff',
              EdgeParams=EdgeParams(routing='orthogonal',source_port='out',target_port='in'),
              metadata={'zero':-0.0,'ulp':1.0000000000000002})
    return Update(d,edges=[edge])

def main(out,source):
    d=fixture(source)
    unchanged=deepcopy(d)
    plain=RemoveStep(d,'inspect')
    after=RemoveStep(d,'inspect',compact=True)
    index={n['id']:n for n in after['nodes']}
    assert [index[n]['NodeParams']['x'] for n in ('1','approve','publish','archive')]==[246,458,1040,682]
    assert plain['edges']==after['edges'] and d==unchanged
    assert index['archive']==d['nodes'][-1]
    assert math.copysign(1,after['edges'][-1]['metadata']['zero'])<0
    assert next(e for e in after['edges'] if e['id']=='2')['target']=='approve'
    obstruction=deepcopy(d)
    obstruction['edges'].pop()
    obstruction['nodes'][-1]['NodeParams'].update(parent='lane',x=960,y=58)
    try:
        RemoveStep(obstruction,'inspect',compact=True)
    except ValueError as exc:
        assert 'cross a fixed shape' in str(exc),exc
    else:
        raise AssertionError('Compacting should refuse to cross an authored shape')
    Save(d,out/'compact-before.json')
    Save(after,out/'compact-after.json')
    assert Open(out/'compact-after.json')==after
    Export(d,out/'compact-python.html')
    print('Lane compaction moved only the aligned run and retained exact branch data')

if __name__=='__main__':
    main(Path(sys.argv[1]),Path(sys.argv[2]))
